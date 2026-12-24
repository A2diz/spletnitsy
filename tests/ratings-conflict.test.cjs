const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
process.env.GITHUB_TOKEN = 'fixture';
const {handler} = require('../netlify/functions/ratings.js');
const post = (action, bookKey) => handler({httpMethod:'POST',body:JSON.stringify({action,bookKey,name:'fixture',rating:6})});

test('Polling does not instruct legacy servers to switch books',()=>{
  const js=fs.readFileSync(require.resolve('../club.js'),'utf8');
  assert.doesNotMatch(js,/\?bookKey=|persistSharedVote\('syncBook'/);
});
test('Stale readers cannot switch the book or replace votes',async t=>{
  let state={currentBookKey:'current',currentVotes:[{id:2,name:'other',rating:7}],archive:{}};
  let writes=0, race=false;
  t.mock.method(global,'fetch',async(url,options)=>{
    if(options.method!=='PUT')return Response.json({sha:'abc',content:Buffer.from(JSON.stringify(state)).toString('base64')});
    writes++;
    if(race){state.currentBookKey='different';return new Response('',{status:409})}
    state=JSON.parse(Buffer.from(JSON.parse(options.body).content,'base64'));
    return Response.json({});
  });
  for (const bookKey of ['stale','current','']) {
    const res=await handler({httpMethod:'GET',queryStringParameters:{bookKey}});
    assert.equal(JSON.parse(res.body).currentBookKey,'current');
  }
  assert.equal((await post('syncBook','stale')).statusCode,400);
  assert.equal((await post('upsertVote','stale')).statusCode,409);
  assert.equal((await post('deleteVote','stale')).statusCode,409);
  assert.equal(writes,0);
  assert.equal((await post('upsertVote','current')).statusCode,200);
  assert.deepEqual(state.currentVotes.map(v=>v.rating),[7,6]);
  race=true;
  assert.equal((await post('upsertVote','current')).statusCode,409);
  assert.equal(writes,2);
  assert.equal(state.currentBookKey,'different');
});
