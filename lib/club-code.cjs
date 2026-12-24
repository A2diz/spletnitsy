const {createHmac,randomInt}=require('node:crypto');
const alphabet='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function normalize(value){
 if(typeof value!=='string'||value.length!==4||!/^[a-zA-Z0-9]+$/.test(value))return null;
 const code=value.toUpperCase();
 return [...code].every(c=>alphabet.includes(c))&&/[A-Z]/.test(code)&&/[2-9]/.test(code)?code:null;
}
function generate(reserved){
 for(;;){
  const code=Array.from({length:4},()=>alphabet[randomInt(alphabet.length)]).join('');
  if(normalize(code)&&!reserved.has(code))return code;
 }
}
function fingerprint(secret,domain,value){
 return createHmac('sha256',secret).update(domain+'\0'+value).digest('hex');
}
// Separate domains for the lookup and bcrypt input. No raw short PIN in the DB.
function verifier(secret,code){return fingerprint(secret,'bcrypt-v1',code)}
module.exports={generate,normalize,fingerprint,verifier};
