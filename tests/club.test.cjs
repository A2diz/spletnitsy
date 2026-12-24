const {generate,verifier}=require('../lib/club-code.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {randomUUID:id,randomBytes}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const bcrypt=require('bcryptjs');
const {gateway,fingerprint}=require('../lib/club-gateway.cjs');
const {sync,fromCode}=require('../scripts/sync-content.cjs');
test('Isolated PostgreSQL, synthetic identities only',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 const q=(s,p=[])=>db.query(s,p),scalar=async(s,p)=>Object.values((await q(s,p)).rows[0])[0];
 const reject=(s,p,code)=>assert.rejects(q(s,p),e=>e.code===code);
 await db.exec('create role anon;create role authenticated;create role service_role;');
 const dir=path.join(__dirname,'../supabase/migrations');
 for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync(path.join(dir,f),'utf8'));
 const [a,z,b,u,h,m,c,d,x,y,w]=Array.from({length:11},()=>id());
 const year=2031;
 const data={members:[a,z].map((member_id,i)=>({member_id,display_name:'Fixture '+i})),
 books:[b,u,h].map((book_id,i)=>({book_id,title:'Fixture '+i,status:'discussed',catalog_date:'Jan 2031',genres:['genre'],tropes:['trope']})),
 meetings:{timezone:'Asia/Omsk',meetings:[{meeting_id:m,date:'2099-01-02',precision:'day',status:'upcoming',book_ids:[b,h]}]},
 'legacy-ratings':[{book_id:h,rating:7}],challenges:[c,d].map((challenge_id,i)=>({challenge_id,year,challenge_type:i?'alphabet':'bingo',status:'active',rules:{}})),
 'challenge-tasks':[x,y,w].map((task_id,i)=>({task_id,challenge_id:i===2?d:c,order:i===1?2:1}))};
 const cat=()=>fromCode(n=>data[n]);
 const secrets=randomBytes(32).toString('hex'),password=generate(new Set()),tag=fingerprint(secrets,'password',password),other='b'.repeat(64);
 const call=(action,p,key=tag)=>scalar('select club_private.operate($1,$2,$3::jsonb)',[key,action,JSON.stringify(p)]);
 const read={book_id:b,reading_status:'Прочитала'},rated={...read,rating_type:'numeric',numeric_rating:8};
 const entry={challenge_id:c,task_id:x,book_title:'Ёж — в тумане',book_author:'А. Автор',numeric_rating:8};
 const bad=async(p)=>assert.rejects(call('reading',p));
 await t.test('dry-run rolls back; initial sync uses UUIDs',async()=>{
   assert.equal((await sync(db,cat())).books.added,3);
   assert.equal(await scalar('select count(*) from club.books'),0);
   await sync(db,cat(),true);
   assert.equal(await scalar('select count(*) from club.books'),3);
   const hash=await bcrypt.hash(verifier(secrets,password),12);
   await q('insert into club_private.member_credentials(member_id,password_hash,password_tag) values ($1,$2,$3),($4,$5,$6)',[a,hash,tag,z,await bcrypt.hash(randomBytes(15).toString('hex'),12),other]);
 });
 await t.test('all tables use RLS; anonymous and signed-in roles denied tables and privileged functions',async()=>{
  assert.equal(await scalar("select count(*) from pg_class where relnamespace in ('club'::regnamespace,'club_private'::regnamespace) and relkind='r' and not relrowsecurity"),0);
  for(const role of ['anon','authenticated']){
    await q('set role '+role);
    try{
      for(const sql of ['select password_hash from club_private.member_credentials','select * from club.reading_records','select * from club.meeting_attendance','select * from club.challenge_entries','delete from club.reading_records','update club.reading_records set numeric_rating=1','insert into club.reading_records default values',"select club_private.auth_probe('x','y')","select club_private.operate('x','own','{}')","select club_private.wrapped('[]'::jsonb)"])await reject(sql,[],'42501');
      assert.equal((await q('select * from public.club_book_averages()')).rows.length,0);
    }finally{await q('reset role')}
  }
 });
 await t.test('foreign keys reject invalid member and book',async()=>{
   for(const args of [[id(),b],[a,id()]])await reject("insert into club.reading_records(member_id,book_id,reading_status) values($1,$2,'Прочитала')",args,'23503');
 });
 await t.test('gateway cannot spoof identity; wrong password denied and rate limited',async()=>{
   await q('set role club_gateway');
   try{
    await reject('select * from club_private.member_credentials',[],'42501');
    const send=(body,ip='192.0.2.1')=>gateway(new Request('https://example.invalid/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),{ip},db,secrets);
    const payload={action:'reading',data:rated,password};
    assert.equal((await send({...payload,member_id:z})).status,400);
    assert.equal((await send({...payload,data:{...rated,member_id:z}})).status,400);
    assert.equal((await send({...payload,password:'invalid fixture'})).status,401);
    assert.equal((await send(payload)).status,200);
    assert.equal((await call('own',{},other)).readings.length,0);
    await assert.rejects(call('reading',{...read,member_id:a},other));
    for(let i=0;i<15;i++)assert.equal((await send({...payload,password:''},'192.0.2.2')).status,401);
    assert.equal((await send(payload,'192.0.2.2')).status,429);
   }finally{await q('reset role')}
 });
 await t.test('one eligible vote, upsert, custom, no rating, incomplete and range checks',async()=>{
   const avg=()=>scalar('select average_rating from public.club_book_averages()');
   await call('reading',rated);
   assert.equal(await scalar('select count(*) from club.reading_records'),1);
   await q('set role anon');
   try{assert.deepEqual((await q('select * from public.club_book_averages()')).rows,[{book_id:b,average_rating:'8.0000000000000000'}])}finally{await q('reset role')}
   await call('reading',{...read,rating_type:'custom',custom_rating:'Fixture'},other);
   assert.equal(await avg(),'8.0000000000000000');
   await call('reading',{...rated,reading_status:'Бросила',numeric_rating:2},other);
   assert.equal(await avg(),'8.0000000000000000');
   await call('reading',{...read,rating_type:'none'},other);
   for(const numeric_rating of [0,11,-1,null])await bad({...rated,numeric_rating});
   await bad({...rated,custom_rating:'x'});await bad({...read,reading_status:'invalid'});
   await bad({...rated,book_id:u}); await bad({...rated,book_id:h});
   await call('reading',{...read,book_id:u});
 });
 await t.test('formats distinguish null from zero and enforce units',async()=>{
   const paper={format:'Бумажная книга',pages_read:0},audio={format:'Аудиокнига',minutes_listened:null};
   for(const formats of [[{...paper,pages_read:-1}],[{...audio,minutes_listened:-1}],[paper,paper],[{...audio,pages_read:1}]])await bad({...read,formats});
   await call('reading',{...read,formats:[paper,audio]});
   assert.equal(await scalar('select sum(pages_read) from club.reading_formats'),0);
   assert.equal(await scalar('select sum(minutes_listened) from club.reading_formats'),null);
 });
 await t.test('attendance, task ownership, same-year duplicates, edits',async()=>{
   await call('attendance',{meeting_id:m,attendance_status:'Уточню позже'});
   await call('attendance',{meeting_id:m,attendance_status:'Присутствовала онлайн'});
   await call('entry',entry);await call('entry',{...entry,numeric_rating:9});
   await assert.rejects(call('entry',{...entry,task_id:w,book_title:'another'}));
   for(const [challenge_id,task_id] of [[c,y],[d,w]])await assert.rejects(call('entry',{...entry,challenge_id,task_id,book_title:' еж в ТУМАНЕ ',book_author:'а автор'}),e=>e.code==='23505');
   assert.equal(await scalar('select count(*) from club.challenge_entries'),1);
 });
 await t.test('challenge publication requires explicit opt-in and returns counts only',async()=>{
   assert.equal((await q('select * from public.club_task_counts()')).rows.length,0);
   data.challenges[0].rules.public_results=true;
   await sync(db,cat(),true);
   await q('set role anon');
   try{
     assert.deepEqual((await q('select * from public.club_task_counts() where completed>0')).rows,
       [{challenge_id:c,task_id:x,completed:1}]);
   }finally{await q('reset role')}
 });
 await t.test('reorder, rename, idempotency, deactivation preserve results',async()=>{
   const users=await call('own',{});
   data.books[0].title='Renamed';
   data['challenge-tasks'][0].order=2;data['challenge-tasks'][1].order=1;
   await sync(db,cat(),true);
   const result=await sync(db,cat(),true);
   for(const row of Object.values(result))assert.deepEqual(row,{added:0,archived:0,changed:0});
   const copy=cat();copy.challenge_tasks.shift();await sync(db,copy,true);
   assert.deepEqual(await call('own',{}),users);
   await sync(db,cat(),true);
   assert.deepEqual(await call('own',{}),users);
 });
 await t.test('month only: no deadline or rating, no guessed day',async()=>{
   const snapshot=cat();
   const event={...snapshot.meetings[0],meeting_id:id(),meeting_date:null,meeting_month:'2031-07',date_precision:'month'};
   snapshot.meetings.push(event);
   snapshot.meeting_books.push({meeting_id:event.meeting_id,book_id:u});
   await sync(db,snapshot,true);
   assert.equal(await scalar('select rating_deadline from club.meetings where meeting_id=$1',[event.meeting_id]),null);
   await bad({...rated,book_id:u});
   await sync(db,cat(),true);
 });
 await t.test('authorization scoped to actor, disabled credentials rejected',async()=>{
   const before=await call('own',{});
   await call('delete_reading',{book_id:b},other);
   assert.deepEqual(await call('own',{}),before);
   await q('update club_private.member_credentials set is_active=false where member_id=$1',[z]);
   await assert.rejects(call('own',{},other));
   await q('update club_private.member_credentials set is_active=true where member_id=$1',[z]);
 });
 await t.test('Omsk midnight, locked changes, delete and status bypass, volume remains editable',async()=>{
   assert.equal(await scalar("select rating_deadline=timestamptz '2099-01-02 18:00+00' from club.meetings where is_active"),true);
   await q("update club.meetings set meeting_date='2000-01-01',status='past' where is_active");
   await bad({...rated,numeric_rating:2});await bad({...read,rating_type:'none'});
   await assert.rejects(call('delete_reading',{book_id:b}));
   await assert.rejects(call('reading',rated,other));
   await call('reading',{...read,reading_status:'Не дочитала',formats:[{format:'Аудиокнига',minutes_listened:90}]});
   await bad({...rated,numeric_rating:4});
   await assert.rejects(call('delete_reading',{book_id:b}));
   await call('reading',read);
   assert.equal((await call('own',{})).readings.find(x=>x.book_id===b).numeric_rating,8);
   const wrapped=await require('../lib/club-report.cjs').clubReport(db,null,data['legacy-ratings']);
   assert.equal(wrapped.audio_hours,1.5);assert.equal(wrapped.average_rating,7.5);
   assert.equal((await scalar("select club_private.wrapped('[]'::jsonb,2000)")).meetings,1);
 });
});
