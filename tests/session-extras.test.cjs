const test=require('node:test');
const assert=require('node:assert/strict');
const {withSession}=require('../lib/session.cjs');
const {handle}=require('../lib/book-extras.cjs');
const songs=require('../lib/song-store.cjs');
const members=['a','b'].map(member_id=>({member_id,display_name:'name-'+member_id}));
const books=[{status:'current',book_id:'now'},{status:'discussed',book_id:'past'}];
function setup(){
 const values=new Map();
 const store={
  async getWithMetadata(key){return structuredClone(values.get(key))},
  async list(){return {blobs:[...values.keys()].map(key=>({key}))}},
  async setJSON(key,data){values.set(key,{data:structuredClone(data),etag:'1'});return {modified:true}}
 };
 let calls=0;
 async function call(query,body,handler=handle,catalog=books){
  const headers={};
  const authenticate=withSession(async(code,id)=>{
   calls++;
   return code==='1234'&&id==='a'?{member:id}:{status:401}
  },headers);
  const request=new Request('https://example.test/?'+query,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{});
  const [status,data]=await handler({store,request,authenticate,books:catalog,members});
  return {status,data,token:headers['X-Club-Session'],calls}
 }
 return {values,call}
}
test('A question stores only text, verified session works for songs but not another member',async()=>{
 const {values,call}=setup();
 const q={question:'Why?',member_id:'a',password:'1234'};
 assert.equal((await call('book=past',q)).status,400);
 assert.equal((await call('book=now',{...q,password:'0000'})).token,undefined);
 const first=await call('book=now',q);
 assert.equal(first.status,200);
 assert.deepEqual(values.get('extras-now').data,{quotes:[],votes:{},questions:['Why?']});
 const song={member_id:'a',password:first.token,title:'Title',artist:'Artist',url:'https://music.yandex.ru/track/1'};
 const second=await call('book=now',song,songs.handle);
 assert.equal(second.status,200);
 assert.equal(second.calls,first.calls);
 assert.equal((await call('book=now',{...song,member_id:'b'},songs.handle)).status,401);
 const bad=first.token.slice(0,-1)+(first.token.endsWith('x')?'y':'x');
 assert.equal((await call('book=now',{...song,password:bad},songs.handle)).status,401);
});
test('Reading marks are per volume and reversible, archive contains only nonempty groups newest first',async()=>{
 const {call}=setup();
 const mark={member_id:'a',password:'1234',read:true};
 const first=await call('book=side-bear',mark);
 assert.deepEqual(first.data.readers,['name-a']);
 assert.deepEqual((await call('book=side-us')).data.readers,[]);
 assert.equal((await call('book=side-unknown',mark)).status,404);
 assert.deepEqual((await call('book=side-bear',{...mark,password:first.token,read:false})).data.readers,[]);
 for(let i=1;i<=5;i++)await call('book=past',{member_id:'a',password:first.token,text:String(i)});
 const {data}=await call('quotes=all');
 assert.equal(data.groups.length,1);
 assert.deepEqual(data.groups[0].quotes.map(q=>q.text),['5','4','3','2','1']);
});
test('Questions survive a meeting, without exposing other data or allowing late submissions',async()=>{
 const {call}=setup();
 const question={member_id:'a',password:'1234',question:'Which ending?'};
 assert.equal((await call('book=now',question)).status,200);
 await call('book=now',{member_id:'a',password:'1234',text:'Quote'});
 const past=books.map(b=>({...b,status:'discussed'}));
 const archive=await call('questions=all',null,handle,past);
 assert.deepEqual(archive.data,{groups:[{id:'now',questions:['Which ending?']}]});
 assert.equal((await call('book=now',question,handle,past)).status,400);
});
