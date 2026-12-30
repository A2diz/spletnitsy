const {test}=require('node:test');
const assert=require('node:assert/strict');
const {handle}=require('../lib/bingo-store.cjs');
function fixture(){
 let snapshot=null;
 const store={
  async getWithMetadata(){return structuredClone(snapshot)},
  async setJSON(key,data,options){
   assert.equal(key,'bingo-v1/c');
   if(snapshot?options.onlyIfMatch!==snapshot.etag:!options.onlyIfNew)return {modified:false};
   snapshot={data:structuredClone(data),etag:String(data.version)};
   return {modified:true}
  }
 };
 const challenge={challenge_id:'c',challenge_type:'bingo',status:'active',rules:{public_results:true,max_players:10}};
 const members=['a','b'].map(member_id=>({member_id,display_name:member_id.toUpperCase()}));
 const tasks=['x','y'].map(task_id=>({task_id,challenge_id:'c'}));
 const authenticate=async password=>password==='mock'?{member:'a'}:{status:429};
 const call=async (patch,extra={})=>{
  const request=new Request('https://example.test/',patch?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({task:'x',version:0,done:true,title:'Test',rating:7,password:'mock',member_id:'a',...patch})}:{});
  return handle({store,request,challenge,members,tasks,authenticate,...extra})
 };
 return {call,challenge,read:()=>snapshot};
}
test('Bingo: empty, add, edit, duplicate, delete, no credentials or ids in response',async()=>{
 const {call,read}=fixture();
 assert.deepEqual((await call())[1].players,[]);
 assert.equal(read(),null);
 const [status,data]=await call({});
 assert.equal(status,200);
 assert.equal(data.activity[0].task,'x');
 assert.ok(data.activity[0].added);
 assert.deepEqual(data.players,[{name:'A',marks:['x'],books:{x:{title:'Test',rating:7}}}]);
 assert.doesNotMatch(JSON.stringify(read()),/mock|password/);
 assert.equal((await call({task:'y',version:1,title:'TEST!'}))[0],400);
 assert.equal((await call({version:1,rating:9}))[1].players[0].books.x.rating,9);
 assert.deepEqual((await call({version:2,done:false}))[1].players,[]);
});
test('Bingo: isolation, throttling, invalid and archived tasks',async()=>{
 const {call,challenge,read}=fixture();
 assert.equal((await call({member_id:'b'}))[0],401);
 assert.equal((await call({password:'nope'}))[0],429);
 assert.equal((await call({task:'foreign'}))[0],400);
 assert.equal((await call({rating:11}))[0],400);
 assert.equal(read(),null);
 await call({});
 challenge.status='archived';
 assert.equal((await call({done:false,version:1}))[0],403);
 assert.equal((await call())[1].players.length,1);
});
test('Bingo: concurrent first write and stale updates cannot overwrite',async()=>{
 const {call}=fixture();
 const results=await Promise.all([call({}),call({task:'y'})]);
 assert.deepEqual(results.map(r=>r[0]).sort(),[200,409]);
 assert.equal((await call({}))[0],409);
 assert.equal((await call())[1].version,1);
});
test('Alphabet: one permanent title per letter for the entire club, ignore opening quotes and case',async()=>{
 const {call,challenge}=fixture();
 challenge.challenge_type='alphabet';
 const tasks=[{task_id:'x',challenge_id:'c',rules:{letter:'Ё'}}];
 assert.equal((await call({title:'Ель'},{tasks}))[0],400);
 assert.equal((await call({title:'',rating:null},{tasks}))[0],400);
 assert.equal((await call({title:'«ёжик в тумане»',rating:null},{tasks}))[0],200);
 assert.equal((await call({title:'Ёлка',version:1},{tasks}))[0],409);
 assert.equal((await call({done:false,version:1},{tasks}))[0],409);
 const [status]=await call({title:'Ёлка',member_id:'b',version:1},{tasks,authenticate:async()=>({member:'b'})});
 assert.equal(status,409);
 const original=(await call(null,{tasks}))[1];
 assert.equal(original.players.length,1);
 assert.equal(original.players[0].books.x.title,'«ёжик в тумане»');
});
test('Alphabet: simultaneous claims by two members leave one winner and one conflict',async()=>{
 const {call,challenge}=fixture();
 challenge.challenge_type='alphabet';
 const tasks=[{task_id:'x',challenge_id:'c',rules:{letter:'А'}}];
 const results=await Promise.all(['a','b'].map(member_id=>call({member_id,title:'Анна '+member_id},{tasks,authenticate:async()=>({member:member_id})})));
 assert.deepEqual(results.map(r=>r[0]).sort(),[200,409]);
 const result=(await call(null,{tasks}))[1];
 assert.equal(result.players.length,1);
 assert.equal(result.players[0].name,results[0][0]===200?'A':'B');
});
