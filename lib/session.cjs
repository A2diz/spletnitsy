const {createHmac,randomBytes,timingSafeEqual}=require('node:crypto');
const localKey=randomBytes(32);
const pattern=/^s1\.\d{13}\.[\w-]{22}\.[\w-]{43}$/;
const validCredential=value=>typeof value==='string'&&(value.length===4||pattern.test(value));
function withSession(verify,headers,key=localKey){
 if(!verify)return null;
 if(!key||key.length<32)throw Error('Missing session key');
 const sign=(payload,id)=>createHmac('sha256',key).update(JSON.stringify(['club-session',payload,id])).digest('base64url');
 return async(value,id)=>{
  if(typeof id!=='string'||!id)return {status:401};
  if(typeof value==='string'&&pattern.test(value)){
   const payload=value.slice(0,-44);
   if(Number(payload.split('.')[1])<=Date.now()||
     !timingSafeEqual(Buffer.from(value.slice(-43)),Buffer.from(sign(payload,id))))return {status:401};
   return {member:id}
  }
  const result=await verify(value,id);
  if(result.member===id){
   const payload='s1.'+(Date.now()+86400000)+'.'+randomBytes(16).toString('base64url');
   const token=payload+'.'+sign(payload,id);
   if(headers.setHeader)headers.setHeader('X-Club-Session',token);
   else{
    headers['Access-Control-Expose-Headers']='X-Club-Session';
    headers['X-Club-Session']=token;
   }
  }
  return result
 }
}
module.exports={withSession,validCredential};
