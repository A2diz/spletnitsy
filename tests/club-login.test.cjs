const test=require('node:test');
const assert=require('node:assert/strict');
const login=require('../lib/login.cjs');
const {withSession}=require('../lib/session.cjs');

test('club login issues a reusable member-bound session only after password verification',async()=>{
 const members=[{member_id:'a'},{member_id:'b',is_active:false}],headers={};
 const verify=async(code,id)=>code==='ABC2'?{member:id}:{status:401};
 const attempt=(password,member_id='a')=>login(JSON.stringify({password,member_id}),members,verify,headers);
 assert.equal(await attempt('ABC2','b'),400);
 assert.equal(await attempt('WRNG'),401);
 assert.equal(headers['X-Club-Session'],undefined);
 assert.equal(await attempt('ABC2'),200);
 const token=headers['X-Club-Session'];
 assert.ok(token);
 assert.equal(await attempt(token),400);
 const reuse=withSession(()=>assert.fail(),{});
 assert.equal((await reuse(token,'a')).member,'a');
 assert.equal((await reuse(token,'b')).status,401)
});
