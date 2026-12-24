const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {randomUUID,randomBytes}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const {gateway}=require('../lib/club-gateway.cjs');
const {prepare,credentials,provision,rotate}=require('../lib/credential-admin.cjs');
const {generate,normalize}=require('../lib/club-code.cjs');
test('ASCII mixed four characters only, case insensitive, no ambiguous characters',()=>{
 for(const bad of ['','0000','1234','abcd','аBC2','aB1C','abcO','2IoL','AB2C ',null,22,'ABCDE','K2B3','a2bL','a2bI','a2bO','a2b0'])assert.equal(normalize(bad),null);
 for(let i=0;i<1000;i++){
   const v=generate(new Set());
   assert.ok(v.length===4&&/[A-Z]/.test(v)&&/[2-9]/.test(v)&&!/[O0I1L]/.test(v)&&normalize(v.toLowerCase())===v);
 }
});
test('member-only preview, collision rollback, owner isolation, password rotation preserves existing data',async t=>{
 const db=new PGlite(); t.after(()=>db.close());
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
 const dir=path.join(__dirname,'../supabase/migrations');
 for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync(path.join(dir,f),'utf8'));
 const secret=randomBytes(32).toString('hex');
 const rows=prepare(['Test A','Test B'].map(display_name=>({member_id:randomUUID(),display_name})));
 const [a,b]=rows, prepared=await credentials(rows,secret);
 await db.query('insert into club.members(member_id,name) values($1,$2)',[a.member_id,a.name]);
 assert.deepEqual(await provision(db,prepared),{newMembers:1,existingMembers:1,newCredentials:2});
 const count=async table=>(await db.query('select count(*)::int as n from '+table)).rows[0].n;
 assert.equal(await count('club.members'),1);
 assert.equal(await count('club_private.member_credentials'),0);
 await assert.rejects(provision(db,[prepared[0],{...prepared[1],tag:prepared[0].tag}],true));
 assert.equal(await count('club.members'),1);
 assert.equal(await count('club_private.member_credentials'),0);
 await provision(db,prepared,true);
 await assert.rejects(provision(db,prepared,true));
 assert.equal(await count('club.books'),0);
 const book_id=randomUUID();
 await db.query("insert into club.books(book_id,club_status) values ($1,'current')",[book_id]);
 const send=(password,action='own',data={})=>gateway(new Request('https://example.invalid/',{
   method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password,action,data})
 }),{ip:'192.0.2.7'},db,secret);
 const data={book_id,reading_status:'Прочитала'};
 assert.equal((await send(a.code,'reading',data)).status,200);
 assert.equal((await send(b.code,'reading',{...data,member_id:a.member_id})).status,400);
 await send(b.code,'delete_reading',{book_id});
 const before=await (await send(a.code)).json();
 assert.equal(before.readings.length,1);
 assert.equal((await (await send(b.code)).json()).readings.length,0);
 const next=generate(new Set(rows.map(r=>r.code)));
 assert.equal((await send(next)).status,401);
 await assert.rejects(rotate(db,a,secret,b.code,true));
 await rotate(db,a,secret,next);
 assert.equal((await send(a.code)).status,200);
 await rotate(db,a,secret,next,true);
 assert.equal((await send(a.code)).status,401);
 assert.deepEqual(await (await send(next.toLowerCase())).json(),before);
 assert.equal((await send(b.code)).status,200);
 assert.equal(await count('club.members'),2);
 assert.equal(await count('club_private.member_credentials'),2);
});
