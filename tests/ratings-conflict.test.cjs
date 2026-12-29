const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {handle,summary,open}=require('../lib/rating-store.cjs');
const book={id:'b',status:'current',date:'2026-12-26',precision:'day'};
function fixture(){
 let state={version:1,books:{b:{votes:{},historical:null},c:{votes:{a:2},historical:8.6}}},rev=0;
 const store={
  async get(){return structuredClone(state)},
  async getWithMetadata(){return {data:structuredClone(state),etag:String(rev)}},
  async setJSON(k,data,options){if(options.onlyIfMatch!==String(rev))return {modified:false};state=data;rev++;return {modified:true}}
 };
 const run=(member,rating,extra={},time='2026-12-26T17:59:59Z')=>handle({
  store,book,now:()=>new Date(time),authenticate:async()=>({member}),
  request:new Request('https://example.org',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({book_id:'b',member_id:member||'m',password:'fake',rating,...extra})})
 });
 return {store,run,rev:()=>rev};
}
test('legacy route is inert and GET cannot switch books or disclose votes',async()=>{
 const {store,rev}=fixture();
 assert.equal((await require('../netlify/functions/ratings.js').handler()).statusCode,410);
 const [status,data]=await handle({book,store,request:{method:'GET'}});
 assert.equal(status,200);assert.equal(rev(),0);
 assert.deepEqual(data.scores.c,{count:null,rating:8.6});
 assert.doesNotMatch(JSON.stringify(data),/votes|member/);
 assert.doesNotMatch(fs.readFileSync(require.resolve('../club.js'),'utf8'),/localStorage|syncBook|ratings.json/);
});
test('concurrent votes, retries, edits and deletion are scoped to one member',async()=>{
 const {store,run,rev}=fixture();
 await Promise.all([run('m1',4),run('m2',10)]);
 assert.deepEqual(summary(await store.get()).b,{count:2,rating:7});
 await run('m1',4);assert.equal(rev(),2);
 await run('m1',2);await run('m1',null);
 assert.deepEqual((await store.get()).books.b.votes,{m2:10});
});
test('identity forgery, invalid score, wrong book, expired and unknown dates rejected',async()=>{
 const {rev,run}=fixture();
 for(const x of [{member_id:'other'},{book_id:'stale'}])assert.ok((await run('m',4,x))[0]>=400);
 assert.equal((await run(null,7))[0],401);
 assert.equal((await run('m',7,{member_id:undefined}))[0],400);
 assert.equal((await run('m',null,{member_id:'other'}))[0],401);
 assert.equal((await run('m',11))[0],400);
 assert.equal((await run('m',7,{},'2026-12-26T18:00:00Z'))[0],409);
 assert.equal(open({...book,precision:'month'},new Date('2026-12-01')),false);
 assert.equal(rev(),0);
});
test('operator database credentials forbidden in rating API',()=>{
 const {connect}=require('../lib/rating-auth.cjs');
 assert.throws(()=>connect('postgres://postgres@db.invalid/postgres','ca'));
});
test('Twilight choices and numeric votes are independently saved, counted and removed',async()=>{
 const {store,run,rev}=fixture();
 const pick=(member,character)=>run(member,undefined,{character});
 await Promise.all([pick('m1','alice'),pick('m2','alice')]);
 const score=async()=>summary(await store.get()).b;
 assert.deepEqual(await score(),{rating:null,count:0,characters:{alice:2}});
 const before=rev();
 await pick('m1','alice');assert.equal(rev(),before);
 await Promise.all([run('m1',8),pick('m1','bella')]);
 assert.deepEqual(await score(),{rating:8,count:1,characters:{bella:1,alice:1}});
 await pick('m1',null);
 assert.deepEqual(await score(),{rating:8,count:1,characters:{alice:1}});
 await run('m1',null);
 assert.deepEqual(await score(),{rating:null,count:0,characters:{alice:1}});
 await pick('m2',null);
 assert.deepEqual(await score(),{rating:null,count:0});
 assert.equal((await pick('m1','unknown'))[0],400);
 const revision=rev();
 assert.equal((await run('m1',9,{character:'unknown'}))[0],400);
 assert.equal((await run('m1',11,{character:'aro'}))[0],400);
 assert.equal(rev(),revision);
 assert.equal((await run('m1',9,{character:'aro'}))[0],200);
 await run('m1',9,{character:'aro'});
 assert.equal(rev(),revision+1);
 assert.deepEqual(await score(),{rating:9,count:1,characters:{aro:1}});
 await run('m1',6);
 assert.deepEqual(await score(),{rating:6,count:1,characters:{aro:1}});
 assert.equal((await pick(null,'jacob'))[0],401);
 assert.equal((await run('m1',undefined,{character:'alice'},'2026-12-27T00:00:00Z'))[0],409);
});
