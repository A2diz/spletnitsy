// Opt-in only. Use a disposable local cluster with the migrations installed.
// No connection URL from the website or Supabase is ever read.
const {Client}=require('pg');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
async function run(){
 assert.equal(process.argv[2],'--isolated-local');
 const clients=Array.from({length:18},()=>new Client({
   host:'127.0.0.1',port:55432,database:'club_concurrency_test',user:'postgres',
   ssl:false,connectionTimeoutMillis:3000,statement_timeout:10000
 }));
 const key=randomBytes(32).toString('hex');
 try{
   await Promise.all(clients.map(c=>c.connect()));
   const base=clients[0];
   const pids=await Promise.all(clients.map(async c=>(await c.query('select pg_backend_pid() as pid')).rows[0].pid));
   assert.equal(new Set(pids).size,18);
   assert.equal((await base.query('select count(*) from club_private.attempts')).rows[0].count,'0');
   assert.equal((await base.query('select count(*) from club.members')).rows[0].count,'0');
   const result=await Promise.all(clients.map(c=>c.query('select club_private.failed_attempt($1) as ok',[key])));
   assert.equal(result.filter(r=>r.rows[0].ok).length,15);
   assert.deepEqual((await base.query('select hits from club_private.attempts where bucket in ($1,$2)',[key,'global'])).rows,[{hits:18},{hits:18}]);
   console.log('18 separate backends, 15 allowed, both counters = 18');
 }finally{await Promise.allSettled(clients.map(c=>c.end()))}
}
run().catch(e=>{console.error('Local concurrency check failed',e.code||'assertion');process.exitCode=1});
