const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const {localScores,localAuth}=require('../lib/local-scores.cjs');

test('local book ratings survive reload and a fresh handler, including session edits',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'club-score-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'_data'));
  const save=(name,data)=>fs.writeFileSync(path.join(dir,'_data',name+'.json'),JSON.stringify(data));
  save('books',[{book_id:'b',status:'current'}]);
  save('meetings',{meetings:[{book_ids:['b'],date:'2099-01-01',precision:'day'}]});
  fs.writeFileSync(path.join(dir,'passwords.txt'),'Test\tABC2\n',{mode:0o600});
  const auth=await localAuth(dir,[{member_id:'test',display_name:'Test'}]);
  let handler=localScores(dir,dir,auth);
  const server=http.createServer((req,res)=>handler(req,res));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/api/club-scores';
  const post=async(password,values)=>{
    const response=await fetch(url,{method:'POST',headers:{origin,'Content-Type':'application/json'},
      body:JSON.stringify({book_id:'b',member_id:'test',password,...values})});
    assert.equal(response.status,200);
    return response.headers.get('X-Club-Session');
  };
  const reload=async()=>{
    handler=localScores(dir,dir,auth);
    return (await (await fetch(url)).json()).scores.b;
  };
  const token=await post('ABC2',{rating:8,character:'charlie'});
  assert.ok(token);
  assert.deepEqual(await reload(),{rating:8,count:1,characters:{charlie:1}});
  await post(token,{character:'alice'});
  assert.deepEqual(await reload(),{rating:8,count:1,characters:{alice:1}});
  await post(token,{rating:6});
  assert.deepEqual(await reload(),{rating:6,count:1,characters:{alice:1}});
});
