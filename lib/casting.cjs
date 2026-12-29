const {createHash}=require('node:crypto');
function portrait(encoded){
 if(typeof encoded!=='string'||encoded.length>65536||!encoded.startsWith('/9j/'))return;
 const bytes=Buffer.from(encoded,'base64');
 if(bytes.length<32||bytes.readUInt16BE(bytes.length-2)!==0xffd9)return;
 // Accept only small JPEGs with a valid frame header, no EXIF or comments.
 let frame=false;
 for(let pos=2;pos+9<bytes.length;){
  if(bytes[pos]!==255)return;
  const marker=bytes[pos+1],length=bytes.readUInt16BE(pos+2);
  if(length<2||pos+length+2>bytes.length)return;
  if(marker===0xda&&frame)return {bytes,hash:createHash('sha256').update(bytes).digest('hex')};
  if(![0xe0,0xdb,0xc0,0xc2,0xc4,0xdd,0xee,0xe2].includes(marker))return;
  if(marker===0xc0||marker===0xc2){
   const h=bytes.readUInt16BE(pos+5),w=bytes.readUInt16BE(pos+7);
   if(!w||!h||w>480||h>480||frame)return;
   frame=true
  }
  pos+=length+2
 }
}
function castId({hero,photo,member_id}){
 return createHash('sha256').update(JSON.stringify([hero,photo,member_id])).digest('hex')
}
function publicCast(data,members){
 return (data.casting||[]).map(item=>{
  const {hero,actor,photo,member_id}=item;
  const counts={up:0,down:0};
  for(const vote of Object.values(item.reactions||{}))if(vote==='up'||vote==='down')counts[vote]++;
  return {hero,actor,photo,id:castId(item),...counts,name:members.find(m=>m.member_id===member_id)?.display_name}
 })
}
module.exports={portrait,publicCast,castId};
