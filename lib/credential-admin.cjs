const bcrypt=require('bcryptjs');
const {normalize,generate,fingerprint,verifier}=require('./club-code.cjs');
function validate(rows){
 if(!rows.length||['member_id','name','code'].some(k=>new Set(rows.map(r=>r[k])).size!==rows.length)||
    rows.some(r=>!r.code||normalize(r.code)!==r.code||!r.name||!r.member_id))throw Error('Invalid roster');
}
function prepare(members){
 const used=new Set();
 return members.map(({member_id,display_name:name})=>{
   const code=generate(used);used.add(code);return {member_id,name,code};
 });
}
async function credentials(rows,secret){
 validate(rows);
 if(!secret||Buffer.byteLength(secret)<32)throw Error('Missing pepper');
 const output=[];
 for(const {member_id,name,code} of rows)output.push({
  member_id,name,tag:fingerprint(secret,'password',code),hash:await bcrypt.hash(verifier(secret,code),12)
 });
 return output;
}
// One dedicated connection. Initial provisioning never replaces existing credentials.
async function provision(db,prepared,apply=false){
 await db.query(apply?'begin':'begin read only');
 try{
  if(apply)await db.query('select pg_advisory_xact_lock(79463581)');
  const existing=(await db.query('select member_id,name,is_active from club.members')).rows;
  const ids=new Map(existing.map(m=>[m.member_id,m]));
  if(prepared.some(r=>ids.has(r.member_id)?(ids.get(r.member_id).name!==r.name||!ids.get(r.member_id).is_active):existing.some(m=>m.name===r.name)))throw Error('Roster conflict');
  const current=(await db.query('select member_id from club_private.member_credentials')).rows;
  if(current.some(r=>prepared.some(m=>m.member_id===r.member_id)))throw Error('Already provisioned');
  const missing=prepared.filter(r=>!ids.has(r.member_id));
  if(apply){
   for(const r of missing)await db.query('insert into club.members(member_id,name) values($1,$2)',[r.member_id,r.name]);
   for(const r of prepared)await db.query('insert into club_private.member_credentials(member_id,password_tag,password_hash) values($1,$2,$3)',[r.member_id,r.tag,r.hash]);
  }
  await db.query(apply?'commit':'rollback');
  return {newMembers:missing.length,existingMembers:prepared.length-missing.length,newCredentials:prepared.length};
 }catch(e){await db.query('rollback');throw e}
}
async function rotate(db,row,secret,newCode,apply=false){
 const [next]=await credentials([{...row,code:newCode}],secret);
 const oldTag=fingerprint(secret,'password',row.code);
 if(next.tag===oldTag)throw Error('Unchanged code');
 await db.query(apply?'begin':'begin read only');
 try{
  if(apply)await db.query('select pg_advisory_xact_lock(79463581)');
  const params=[row.member_id,oldTag,next.tag];
  const sql=apply?
   'update club_private.member_credentials set password_tag=$3,password_hash=$4 where member_id=$1 and password_tag=$2 and is_active returning member_id':
   'select member_id from club_private.member_credentials where member_id=$1 and password_tag=$2 and is_active and not exists(select from club_private.member_credentials where password_tag=$3)';
  if((await db.query(sql,apply?[...params,next.hash]:params)).rows.length!==1)throw Error('Rotation conflict');
  await db.query(apply?'commit':'rollback');
 }catch(e){await db.query('rollback');throw e}
}
module.exports={prepare,validate,credentials,provision,rotate};
