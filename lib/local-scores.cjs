const fs=require('node:fs'),path=require('node:path');
const {randomBytes,randomUUID}=require('node:crypto');
const bcrypt=require('bcryptjs');
const {credentials}=require('./credential-admin.cjs');
const {normalize,verifier,fingerprint}=require('./club-code.cjs');
const {handle}=require('./rating-store.cjs');

async function localAuth(dir,members){
  const file=path.join(dir,'passwords.txt');
  for(const name of [dir,file]){
    const stat=fs.lstatSync(name);
    if(stat.uid!==process.getuid() || (stat.mode&0o077) || stat.isSymbolicLink())throw Error('Private file permissions');
  }
  const rows=fs.readFileSync(file,'utf8').trimEnd().split(/\r?\n/).map(line=>{
    const [name,code]=line.split('\t');
    return {name,code,member_id:members.find(m=>m.display_name===name)?.member_id};
  });
  if(rows.length!==members.length)throw Error('Incomplete roster');
  const secret=randomBytes(32);
  const records=await credentials(rows,secret);
  rows.length=0;
  // Loopback only: all requests share a single limit. Reserve slots during bcrypt.
  let failures=[],pending=0;
  return async(password,expected)=>{
    failures=failures.filter(t=>Date.now()-t<300000);
    if(failures.length+pending>=15)return {status:429};
    pending++;
    try{
      const code=normalize(password);
      const tag=code && fingerprint(secret,'password',code);
      const match=records.find(r=>r.tag===tag);
      const ok=await bcrypt.compare(verifier(secret,code||''), (match||records[0]).hash);
      if(!ok||!match||match.member_id!==expected||!members.some(m=>m.member_id===expected && m.is_active!==false)){
        failures.push(Date.now());
        return {status:401};
      }
      return {member:match.member_id};
    }finally{pending--}
  };
}

function localStore(dir,filename='local-ratings.json',initial={version:1,books:{}}){
  const file=path.join(dir,filename);
  function read(){
    if(!fs.existsSync(file))return {...structuredClone(initial),revision:'initial'};
    return JSON.parse(fs.readFileSync(file,'utf8'));
  }
  return {
    get:read,
    getWithMetadata(){const data=read();return {data,etag:data.revision}},
    setJSON(key,data,{onlyIfMatch}){
      // No awaits between revision check and atomic replacement.
      if(read().revision!==onlyIfMatch)return {modified:false};
      data.revision=randomUUID();
      const tmp=file+'.'+data.revision;
      fs.writeFileSync(tmp,JSON.stringify(data),{mode:0o600,flag:'wx'});
      fs.renameSync(tmp,file);
      return {modified:true};
    }
  };
}

function localScores(root,dir,sharedAuth){
  const read=name=>JSON.parse(fs.readFileSync(path.join(root,'_data',name+'.json'),'utf8'));
  const store=localStore(dir);
  const ready=sharedAuth??localAuth(dir,read('members')).catch(()=>null);
  return async(req,res)=>{
    const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data??{ok:false}))};
    try{
      const host='127.0.0.1:'+req.socket.localPort;
      if(req.headers.host!==host || req.url!=='/api/club-scores')return send(403);
      const method=req.method;
      if(!['GET','POST'].includes(method))return send(405);
      let body;
      if(method==='POST'){
        if(req.headers.origin!=='http://'+host || req.headers['content-type']!=='application/json')return send(403);
        body='';
        for await(const chunk of req){body+=chunk;if(body.length>512)return send(400)}
      }
      const current=read('books').filter(b=>b.status==='current');
      if(current.length!==1)return send(409);
      const id=current[0].book_id;
      const meetings=read('meetings').meetings.filter(m=>m.status!=='cancelled'&&m.book_ids.includes(id));
      const meeting=meetings.length===1?meetings[0]:null;
      const book={id,status:'current',date:meeting?.date,precision:meeting?.precision};
      const authenticate=require('./session.cjs').withSession(await ready,res);
      if(!authenticate)return send(503);
      const request=new Request('http://'+host+req.url,{method,headers:{'Content-Type':'application/json'},body});
      const [status,data]=await handle({request,store,book,authenticate});
      return send(status,data);
    }catch{return send(503)}
  };
}
module.exports={localScores,localAuth,localStore};
