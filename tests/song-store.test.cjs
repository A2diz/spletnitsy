const test=require('node:test'),assert=require('node:assert/strict');
const {handle,track}=require('../lib/song-store.cjs');
const {localStore}=require('../lib/local-scores.cjs');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomUUID}=require('node:crypto');
test('Song links accept only HTTPS track pages and remove tracking',()=>{
 for(const url of ['https://music.yandex.ru/album/11/track/32','https://vk.com/audio-123_45','https://vk.ru/music/track/test','https://open.spotify.com/track/1234567890123456789012'])assert.equal(track(url+'?si=test').url,url);
 for(const url of ['https://music.yandex.ru.evil.test/track/1','http://vk.com/audio1_2','javascript:alert(1)','https://open.spotify.com/playlist/1','https://vk.com/away.php?to=example.com','https://user@vk.com/audio1_2'])assert.equal(track(url),undefined)
});
test('Song permissions, persistence, duplicate protection and concurrent submissions',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'songs-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const members=['A','B'].map(display_name=>({display_name,member_id:randomUUID()}));
 const books=['current','discussed'].map(status=>({status,book_id:randomUUID()}));
 const keys=members.map(()=>randomUUID().slice(0,4));
 const auth=async(password,id)=>({member:members.find((m,i)=>m.member_id===id&&password===keys[i])?.member_id});
 const song=i=>({title:'Song',artist:'Artist',url:'https://music.yandex.ru/track/1',member_id:members[i].member_id,password:keys[i]});
 const call=(body,i=0,authenticate=auth)=>handle({books,members,authenticate,store:localStore(dir,'songs-'+i+'.json',{songs:[]}),request:new Request('http://localhost/?book='+books[i].book_id,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 assert.equal((await call({...song(0),member_id:members[1].member_id}))[0],401);
 assert.equal((await call(song(1),0,async()=>({status:429})))[0],429);
 assert.equal((await call({...song(0),url:'https://example.com/'}))[0],400);
 assert.deepEqual((await call())[1].songs,[]);
 const results=await Promise.all([call(song(0)),call(song(1))]);
 assert.deepEqual(results.map(r=>r[0]),[200,200]);
 assert.equal((await call(song(0)))[0],409);
 assert.equal((await call({...song(0),title:'Other',url:'https://vk.com/audio1_2'}))[0],200);
 const list=(await call())[1].songs;
 assert.equal(list.length,3);
 const noLink={...song(0),title:'Acoustic',url:''};
 assert.equal((await call(noLink))[0],200);
 assert.equal((await call(noLink))[0],409);
 const [status,data]=await call({...noLink,title:'Encore',url:undefined});
 assert.equal(status,200);
 assert.equal(data.songs.at(-1).url,undefined);
 assert.deepEqual(Object.keys(list[0]).sort(),['artist','name','service','title','url']);
 assert.deepEqual((await call(undefined,1))[1].songs,[]);
 assert.equal((await call(song(0),1))[0],200);
 assert.ok(!fs.readFileSync(path.join(dir,'songs-0.json'),'utf8').includes('"password"'));
});

test('Song archive contains only public songs for visible books with tracks',async()=>{
 const data={songs:[{title:'Track',artist:'Artist',member_id:'private-id',url:'https://music.yandex.ru/track/1'}]};
 const store={
  list:async({prefix})=>({blobs:['current','hidden','empty','past'].map(id=>({key:prefix+id}))}),
  getWithMetadata:async key=>({data:key==='songs-empty'?{songs:[]}:data})
 };
 const books=['current','hidden','empty','past','missing'].map(book_id=>({book_id,status:book_id==='current'?'current':'discussed',hidden_from_catalog:book_id==='hidden'}));
 const members=[{member_id:'private-id',display_name:'Test'}];
 const [status,{groups}]=await require('../lib/song-store.cjs').handle({
  request:new Request('https://example.test/?songs=all'),store,books,members
 });
 assert.equal(status,200);
 assert.deepEqual(groups.map(g=>g.id),['current','past']);
 assert.equal(groups[0].songs[0].name,'Test');
 assert.equal(groups[0].songs[0].service,'Яндекс Музыка');
 assert.ok(!JSON.stringify(groups).includes('private-id'))
});
