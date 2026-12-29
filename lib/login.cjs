const {withSession}=require('./session.cjs');
async function login(body,members,verify,headers,key){
 if(!verify)return 503;
 let data;
 try{data=JSON.parse(body)}catch{return 400}
 if(!data||Object.keys(data).sort().join()!=='member_id,password')return 400;
 const {member_id,password}=data;
 if(typeof password!=='string'||password.length!==4||!members.some(m=>m.member_id===member_id&&m.is_active!==false))return 400;
 const result=await withSession(verify,headers,key)(password,member_id);
 return result.member===member_id?200:result.status===429?429:401
}
module.exports=login;
