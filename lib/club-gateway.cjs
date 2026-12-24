const {normalize,fingerprint,verifier}=require('./club-code.cjs');
const bcrypt=require('bcryptjs');
const reply=(status,data={error:'Запрос не выполнен.'})=>Response.json(data,{
 status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
});
const actions=new Set(['own','reading','delete_reading','attendance','entry','delete_entry']);
async function gateway(request,context,db,secret){
 if(request.method!=='POST'||!context.ip||new URL(request.url).search||
    request.headers.get('content-type')?.split(';')[0]!=='application/json')return reply(400);
 if(typeof secret!=='string'||Buffer.byteLength(secret)<32)return reply(503);
 try{
  const raw=await request.text();
  if(Buffer.byteLength(raw)>16384)return reply(413);
  const {password,action,data={},...extra}=JSON.parse(raw);
  if(!actions.has(action)||Object.keys(extra).length||!data||Array.isArray(data)||typeof data!=='object'||
     ['member_id','reading_record_id','entry_id','year'].some(k=>k in data))return reply(400);
  if(action==='entry' && data.book_cover!=null){
   if(data.book_cover==='')data.book_cover=null;
   else{
    const cover=data.book_cover;
    if(typeof cover!=='string'||cover.length>2048||!/^https:\/\//i.test(cover)||/[\s\\#<>"]/.test(cover)||/%(?![a-f0-9]{2})/i.test(cover))return reply(400);
    let url;
    try{url=new URL(cover)}catch{return reply(400)}
    if(url.username||url.password||url.port==='0'||!/[.](png|jpe?g|gif|webp|avif)$/i.test(url.pathname))return reply(400);
    data.book_cover=url.href;
   }
  }
  const call=async(sql,params)=>(await db.query(sql,params)).rows[0].result;
  // Trusted Netlify context only. Each probe commits independently of the action.
  const ip=fingerprint(secret,'ip',context.ip);
  const code=normalize(password);
  const tag=code?fingerprint(secret,'password',code):null;
  const probe=await call('select club_private.auth_probe($1,$2) as result',[ip,tag]);
  if(probe.blocked)return reply(429);
  if(!probe.hash){
   if(code)await bcrypt.hash(verifier(secret,code),12);
   return reply(401);
  }
  if(!await bcrypt.compare(verifier(secret,code),probe.hash)){
   const allowed=await call('select club_private.failed_attempt($1) as result',[ip]);
   return reply(allowed?401:429);
  }
  const result=await call('select club_private.operate($1,$2,$3::jsonb) as result',[tag,action,JSON.stringify(data)]);
  return reply(200,result);
 }catch(e){
  return reply(e instanceof SyntaxError?400:/^(22|23|P0)/.test(e.code||'')?422:503);
 }
}
module.exports={gateway,fingerprint,reply};
