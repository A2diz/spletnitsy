const {normalize,verifier,fingerprint}=require('./club-code.cjs');
const bcrypt=require('bcryptjs');
const config=require('./db-config.cjs');
let pool;
function connect(raw,ca){
  const u=new URL(raw);
  if(u.username!=='club_rating_auth.odgwuicgiaqmyanwvikp'||!u.hostname.endsWith('.pooler.supabase.com')||!ca)throw Error('Invalid rating connection');
  const opts=config.connection(raw);
  return {...opts,ssl:{rejectUnauthorized:true,ca:ca.replaceAll('\\n','\n')},max:2,idleTimeoutMillis:10000};
}
async function authenticate(db,secret,ip,password,expected) {
  if(!ip||!secret||secret.length<32)throw Error('Missing config');
  const call=async(sql,params)=>(await db.query(sql,params)).rows[0].result;
  const code=normalize(password);
  const tag=code?fingerprint(secret,'password',code):null;
  const network=fingerprint(secret,'ip',ip);
  const probe=await call('select club_private.auth_probe($1,$2) as result',[network,tag]);
  if(probe.blocked)return {status:429};
  if(!probe.hash){
    if(code)await bcrypt.hash(verifier(secret,code),12);
    return {status:401};
  }
  if(!await bcrypt.compare(verifier(secret,code),probe.hash)){
    const allowed=await call('select club_private.failed_attempt($1) as result',[network]);
    return {status:allowed?401:429};
  }
  const member=await call('select club_private.rating_identity($1) as result',[tag]);
  if(!member || member!==expected){
    const allowed=await call('select club_private.failed_attempt($1) as result',[network]);
    return {status:allowed?401:429};
  }
  return {member};
}
function forRequest(ip) {
  const {RATING_AUTH_URL:url,RATING_AUTH_CA:ca,RATING_AUTH_PEPPER:secret}=process.env;
  if(!ip||!url||!ca||!secret)return null;
  return (password,expected)=>{
    pool??=new (require('pg').Pool)(connect(url,ca));
    return authenticate(pool,secret,ip,password,expected);
  };
}
module.exports={authenticate,connect,forRequest};
