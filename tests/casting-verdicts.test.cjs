const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {handle}=require('../lib/book-extras.cjs');
const {portrait}=require('../lib/casting.cjs');
const books=[{book_id:'id',status:'current',adaptations:[{title:'Title',type:'Film',year:1990}]}];
const members=[{member_id:'test',display_name:'Jane'}];
function setup(){
 const values=new Map();
 const store={
  async getWithMetadata(key){return structuredClone(values.get(key))},
  async list({prefix}){return {blobs:[...values.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))}},
  async setJSON(key,data){values.set(key,{data:structuredClone(data),etag:'1'});return {modified:true}},
  async set(key,bytes){values.set(key,bytes)}
 };
 async function call(data,query='book=id'){
  const request=new Request('https://example.test/?'+query,data?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({member_id:'test',password:'1234',...data})}:{});
  return handle({request,store,books,members,authenticate:async code=>code==='1234'?{member:'test'}:{status:401}})
 }
 return {values,call}
}
test('Verdicts replace previous selection without reinterpreting older votes',async()=>{
 const {call}=setup();
 const filmId=(await call())[1].results[0].filmId;
 await call({filmId,choice:'book'});
 assert.equal((await call({filmId,verdict:'bogus'}))[0],400);
 for(const verdict of ['better','worthy','independent','lost','skip'])assert.equal((await call({filmId,verdict}))[0],200);
 const data=(await call())[1];
 assert.deepEqual(data.verdictResults,[{filmId,counts:[0,0,0,0,1,0]}]);
 assert.equal(data.results[0].book,1);
 assert.equal((await call({filmId,verdict:'notWatching'}))[0],200);
 assert.deepEqual((await call())[1].verdictResults[0].counts,[0,0,0,0,0,1])
});
test('Casting requires a verified member and small JPEG, supports reactions only on club books',async()=>{
 const {values,call}=setup();
 const photo=fs.readFileSync(require.resolve('../images/covers/2c2d7c83-d772-4576-adb2-b7c7d3dc25e4.jpg'),'base64');
 const body={photo,actor:'Actor',hero:'Hero'};
 assert.equal((await call({...body,password:'BAD!'}))[0],401);
 assert.equal((await call({...body,photo:'not a photo'}))[0],400);
 assert.equal(portrait('A'.repeat(65537)),undefined);
 assert.equal(values.size,0);
 assert.equal((await call(body))[0],200);
 assert.equal((await call(body))[0],409);
 assert.equal((await call({...body,actor:''},'book=side-us'))[0],400);
 const {groups}=(await call(null,'casting=all'))[1];
 assert.equal(groups.length,1);
 assert.equal(values.size,2);
 const vote={castId:groups[0].casting[0].id,reaction:'up'};
 assert.equal((await call({...vote,password:'xxxx'}))[0],401);
 assert.equal((await call({...vote,reaction:'bad'}))[0],400);
 assert.equal((await call(vote,'book=side-us'))[0],400);
 assert.equal((await call(vote))[1].casting[0].up,1);
 assert.equal((await call(vote))[1].casting[0].up,1);
 await call({...vote,reaction:'down'});
 const item=(await call(null,'casting=all'))[1].groups[0].casting[0];
 assert.equal(item.up,0);
 assert.equal(item.down,1);
 assert.ok(!JSON.stringify(item).includes('reactions'));
 assert.equal(groups[0].casting[0].name,'Jane');
 assert.ok(!JSON.stringify(groups).includes('member_id'));
 assert.ok(!JSON.stringify(groups).includes(photo))
});
