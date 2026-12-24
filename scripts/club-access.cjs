const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {parseEnv}=require('node:util');
const {prepare,validate,credentials,provision,rotate}=require('../lib/credential-admin.cjs');
const {generate,fingerprint}=require('../lib/club-code.cjs');
const {connection}=require('../lib/db-config.cjs');
const root=path.resolve(__dirname,'..'),dir=path.resolve(root,'../../private-club');
const file=path.join(dir,'passwords.txt'),pending=file+'.pending',env=path.join(dir,'server.env');
const members=require('../_data/members.json'),registry=require('../_data/id-registry.json');
const names='Наташа Даша Алиса Маша Маруся Лена Юля Лиза Ксюша Ксения'.split(' ');
const save=(name,data)=>fs.writeFileSync(name,data,{flag:'wx',mode:0o600,flush:true});
const encode=rows=>rows.map(r=>r.name+'\t'+r.code).join('\n')+'\n';
function secure(name,directory=false){
 const stat=fs.lstatSync(name);
 if(stat.uid!==process.getuid()||(stat.mode&0o077)||!(directory?stat.isDirectory():stat.isFile()))throw Error();
}
function load(){
 secure(dir,true);secure(file);secure(env);
 const rows=fs.readFileSync(file,'utf8').trimEnd().split('\n').map(line=>{
   const [name,code]=line.split('\t');
   return {name,code,member_id:members.find(m=>m.display_name===name)?.member_id};
 });
 validate(rows);
 if(rows.length!==10||members.length!==10||!names.every(name=>rows.some(r=>r.name===name&&registry[r.member_id]==='member')))throw Error();
 const cfg=parseEnv(fs.readFileSync(env,'utf8'));
 if(!cfg.CLUB_PASSWORD_PEPPER||cfg.CLUB_PASSWORD_PEPPER.length<32)throw Error();
 return {rows,cfg};
}
function scan(rows,cfg){
 for(const f of fs.readdirSync(path.join(root,'dist'),{recursive:true})){
  const src=path.join(root,'dist',f);
  if(!fs.statSync(src).isFile())continue;
  const bytes=fs.readFileSync(src);
  if([cfg.CLUB_PASSWORD_PEPPER,cfg.CLUB_SYNC_DATABASE_URL,cfg.CLUB_GATEWAY_DATABASE_URL].some(s=>s&&bytes.includes(s))||
    rows.some(r=>new RegExp('(?<![A-Za-z0-9])'+r.code+'(?![A-Za-z0-9])','i').test(bytes.toString('utf8'))))throw Error();
 }
}
async function local(rows,secret){
 const {PGlite}=require('@electric-sql/pglite');
 const {gateway}=require('../lib/club-gateway.cjs');
 const db=new PGlite();
 try{
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
  const sql=path.join(root,'supabase/migrations');
  for(const name of fs.readdirSync(sql).filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync(path.join(sql,name),'utf8'));
  const ready=await credentials(rows,secret);
  console.log('Isolated dry run',await provision(db,ready));
  await provision(db,ready,true);
  for(const row of rows)for(const password of [row.code,row.code.toLowerCase()]){
    let matched=false;
    const client={query:async(sql,args)=>{
     if(sql.includes('club_private.operate(')){
      const owner=await db.query('select member_id from club_private.member_credentials where password_tag=$1',[args[0]]);
      matched=owner.rows[0]?.member_id===row.member_id;
     }
     return db.query(sql,args);
    }};
    const response=await gateway(new Request('https://example.invalid/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password,action:'own'})}),{ip:'192.0.2.1'},client,secret);
    if(!matched||response.status!==200)throw Error();
  }
  console.log('20/20 case and identity checks OK, unique credentials, no cloud connection');
 }finally{await db.close()}
}
async function main(){
 process.umask(0o077);
 const [mode,name,...flags]=process.argv.slice(2);
 if(mode==='init'&&!name){
   fs.mkdirSync(dir,{mode:0o700});
   const rows=prepare(members);validate(rows);
   save(path.join(dir,'.gitignore'),'*\n');
   save(env,'CLUB_PASSWORD_PEPPER='+crypto.randomBytes(32).toString('hex')+'\nCLUB_SYNC_DATABASE_URL=\nCLUB_GATEWAY_DATABASE_URL=\nCLUB_DB_CA=\nCLUB_GATEWAY_ENABLED=false\n');
   save(file,encode(rows));
 }
 const {rows,cfg}=load(),secret=cfg.CLUB_PASSWORD_PEPPER;
 if(fs.existsSync(pending))throw Error();
 if(['init','local'].includes(mode)&&!name){scan(rows,cfg);return local(rows,secret)}
 if(!['provision','rotate'].includes(mode))throw Error();
 const args=mode==='rotate'?flags:[name,...flags];
 if(args.length!==1||!['--dry-run','--apply-confirmed'].includes(args[0]))throw Error();
 const apply=args[0]==='--apply-confirmed';
 if(!cfg.CLUB_SYNC_DATABASE_URL){console.error('Missing private operator connection');process.exitCode=1;return}
 const url=new URL(cfg.CLUB_SYNC_DATABASE_URL),ref='odgwuicgiaqmyanwvikp';
 if(!(url.hostname==='db.'+ref+'.supabase.co'||(url.hostname.endsWith('.pooler.supabase.com')&&url.username.endsWith('.'+ref)))||url.port!=='5432'||url.pathname!=='/postgres')throw Error();
 if(cfg.CLUB_DB_CA)process.env.CLUB_DB_CA=cfg.CLUB_DB_CA;
 const db=new (require('pg').Client)(connection(cfg.CLUB_SYNC_DATABASE_URL));
 try{
  await db.connect();
  if(mode==='provision'){
    const prepared=await credentials(rows,secret);
    const plan=await provision(db,prepared);
    console.log('Read-only plan',plan);
    if(apply){await provision(db,prepared,true);console.log('Provisioned')}
  }else{
    const row=rows.find(r=>r.name===name);
    if(!row)throw Error();
    const retired=path.join(dir,'retired-tags');
    const tags=new Set(fs.existsSync(retired)?fs.readFileSync(retired,'utf8').split('\n'):[]);
    const used=new Set(rows.map(r=>r.code));
    let code;
    do{code=generate(used)}while(tags.has(fingerprint(secret,'password',code)));
    const next=rows.map(r=>r===row?{...row,code}:r);
    validate(next);scan(next,cfg);
    await rotate(db,row,secret,code);
    console.log('One credential eligible for rotation');
    if(apply){
     save(pending,encode(next));
     fs.appendFileSync(retired,fingerprint(secret,'password',row.code)+'\n',{mode:0o600,flush:true});
     await rotate(db,row,secret,code,true);
     fs.renameSync(pending,file);
     console.log('Rotated one credential');
    }
  }
 }finally{await db.end()}
}
if(require.main===module)main().catch(()=>{console.error('Stopped. Check private files, pending rotation, roster and DB settings. No sensitive details logged.');process.exitCode=1});
