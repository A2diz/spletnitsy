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
test('Personal score requires authentication and excludes other votes',async()=>{
 const {store,run,rev}=fixture();
 await run('me',7);
 await run('other',9);
 const mine=member=>handle({store,book,authenticate:async()=>({member}),request:new Request('https://example.org',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mine:true,member_id:'me',password:'fake'})})});
 assert.equal((await mine('other'))[0],401);
 assert.deepEqual(await mine('me'),[200,{mine:{b:7},expectations:{},locked:[]}]);
 assert.equal(rev(),2)
});
test('Half stars count in the club average and personal score',async()=>{
 const {store,run}=fixture();
 for(const score of [0,0.25,8.75,10.5,'8.5'])assert.equal((await run('a',score))[0],400);
 assert.equal((await run('a',.5))[0],200);
 await run('a',8.5);
 const [,data]=await run('b',8);
 assert.deepEqual(data.scores.b,{rating:8.25,count:2});
 const [,privateData]=await handle({store,book,authenticate:async()=>({member:'a'}),request:new Request('https://example.org',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mine:true,member_id:'a',password:'fake'})})});
 assert.equal(privateData.mine.b,8.5)
});
test('Expectations never count as votes and lock with first final vote',async()=>{
 const {run,store}=fixture();
 const predict=expectation=>run('m',undefined,{expectation});
 assert.equal((await predict(5.1))[0],400);
 assert.equal((await predict(6.5))[0],200);
 assert.equal((await predict(7))[0],200);
 assert.deepEqual(summary(await store.get()).b,{rating:null,count:0,predictions:[7]});
 await run('m',9);
 assert.equal((await predict(3))[0],409);
 assert.deepEqual(summary(await store.get()).b,{rating:9,count:1,predictions:[7]});
 await run('m',null);
 assert.equal((await predict(4))[0],409);
 assert.equal((await store.get()).books.b.expectations.m,7)
});
test('Reading progress is explicit, unfinished votes count and unread has no score',async()=>{
 const {run,store}=fixture();
 await run('a',7.5,{progress:'unfinished',character:'alice'});
 await run('b',undefined,{progress:'unread'});
 await run('c',undefined,{expectation:8});
 const score=summary(await store.get()).b;
 assert.equal(score.unread,1);assert.equal(score.unfinished,1);
 assert.equal(score.count,1);assert.equal(score.rating,7.5);
 assert.deepEqual(score.predictions,[8]);
 assert.equal((await run('a',undefined,{progress:'unread'}))[0],409);
 assert.equal((await run('a',9,{progress:'unread'}))[0],400);
 await run('a',8,{progress:'finished'});
 await run('b',9,{progress:'finished'});
 assert.equal(summary(await store.get()).b.unread,0);
 assert.equal(summary(await store.get()).b.unfinished,0)
})

test('reading format is optional, private, replaceable and independent of the score',async()=>{
 const {store,run}=fixture();
 await run('a',8);
 assert.equal((await run('a',undefined,{format:'other'}))[0],400);
 for(const format of ['print','ebook','audio',null]){
  assert.equal((await run('a',undefined,{format}))[0],200);
  assert.equal((await run('a',undefined,{mine:true,book_id:undefined}))[1].format,format??undefined);
  assert.equal((await run('b',undefined,{mine:true,book_id:undefined}))[1].format,undefined);
  assert.deepEqual(summary(await store.get()).b,{rating:8,count:1})
 }
});

test('confirmed editions count once, stay private and leave manual reading intact',async()=>{
 const {run,store}=fixture();
 const ledger=require('../lib/reading.cjs');
 const totals=async()=> (await ledger.handle({
  request:new Request('http://localhost/?year=2027'),scoreStore:store,
  now:()=>new Date('2027-01-02T00:00:00Z'),members:[],
  store:{getWithMetadata:async()=>({data:{months:{'2027-01':{pages:15,minutes:3}}}})}
 }))[1].months[0];
 const add=(volume,format='print')=>run('a',undefined,{volume,format});
 assert.equal((await add(384))[0],409);
 await run('a',8,{progress:'finished'});
 await run('a',undefined,{format:'print'});
 assert.equal((await add(-1))[0],400);
 assert.equal((await add(1.1))[0],400);
 assert.equal((await add(384,'audio'))[0],409);
 await Promise.all([add(384),add(384)]);
 assert.equal((await totals()).pages,399);
 assert.equal((await add(360))[1].reading.date,'2027-01');
 await run('a',7.5,{progress:'finished'});
 assert.equal((await totals()).pages,375);
 assert.equal((await run('b',undefined,{mine:true,book_id:undefined}))[1].reading,undefined);
 assert.ok(!JSON.stringify(summary(await store.get())).includes('volume'));
 await run('a',undefined,{format:'audio'});
 assert.equal((await totals()).pages,15);
 await add(619,'audio');
 assert.equal((await totals()).minutes,622);
 await run('a',7.5,{progress:'unfinished'});
 assert.equal((await totals()).minutes,3);
 assert.equal((await add(619,'audio'))[0],409);
 assert.equal(summary(await store.get()).b.rating,7.5)
});
