const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {localAuth,localStore}=require('../lib/local-scores.cjs');
const {handle}=require('../lib/rating-store.cjs');
const {prepare}=require('../lib/credential-admin.cjs');

test('local votes require matching member and password, persist privately and count only failures',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'club-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const members=['a','b'].map(member_id=>({member_id,display_name:'Test'+member_id}));
  const rows=prepare(members);
  fs.writeFileSync(path.join(dir,'passwords.txt'),rows.map(r=>r.name+'\t'+r.code).join('\n'),{mode:0o600});
  const authenticate=await localAuth(dir,members);
  const book={id:'test',date:'2027-01-23',precision:'day',status:'current'};
  const run=(member_id,password,rating)=>handle({
    book,store:localStore(dir),authenticate,now:()=>new Date('2027-01-23T12:00Z'),
    request:new Request('http://127.0.0.1/',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({book_id:book.id,member_id,password,rating})})
  });
  const [a,b]=rows.map(r=>r.code);
  assert.equal((await run('a',a.toLowerCase(),8))[0],200);
  assert.equal((await run('a',b,4))[0],401);
  assert.equal((await run('a',b,null))[0],401);
  assert.deepEqual((await run('a',a,6))[1].scores.test,{rating:6,count:1});
  assert.deepEqual((await run('b',b,10))[1].scores.test,{rating:8,count:2});
  assert.deepEqual((await run('a',a,null))[1].scores.test,{rating:10,count:1});
  assert.deepEqual(localStore(dir).get().books.test.votes,{b:10});
  const file=path.join(dir,'local-ratings.json');
  assert.equal(fs.statSync(file).mode&0o077,0);
  assert.ok(!rows.some(r=>fs.readFileSync(file,'utf8').includes(r.code)));
  for(let i=0;i<13;i++)assert.equal((await run('a','',8))[0],401);
  assert.equal((await run('a',a,8))[0],429);
});
