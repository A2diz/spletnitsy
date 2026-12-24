const {generate,verifier}=require('../lib/club-code.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {randomUUID:id,randomBytes}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const bcrypt=require('bcryptjs');
const {gateway,fingerprint}=require('../lib/club-gateway.cjs');
const {clubReport}=require('../lib/club-report.cjs');
const {sync,fromCode}=require('../scripts/sync-content.cjs');

test('Preflight: synthetic data only',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 const q=(s,p=[])=>db.query(s,p),scalar=async(s,p)=>Object.values((await q(s,p)).rows[0])[0];
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
 const dir=path.join(__dirname,'../supabase/migrations');
 for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync(path.join(dir,f),'utf8'));
 const codes=new Set();while(codes.size<10)codes.add(generate(codes));
 const people=[...codes].map(pw=>({member_id:id(),pw}));
 const pepper=randomBytes(32).toString('hex');
 const [a,b,h,no,prior,meeting,c,d,x,y,z]=Array.from({length:11},()=>id());
 const totals=[{book_id:h,rating:6.25},{book_id:prior,rating:9}];
 const data={members:people.map(({member_id},i)=>({member_id,display_name:'Test '+i})),
 books:[a,b,h,no,prior].map(book_id=>({book_id,status:'discussed',catalog_date:'Jan 2026'})),
 meetings:{timezone:'Asia/Omsk',meetings:[{meeting_id:meeting,date:'2099-01-02',precision:'day',status:'upcoming',book_ids:[a,b,h,no]}]},
 'legacy-ratings':[],challenges:[c,d].map((challenge_id,i)=>({challenge_id,year:2099,challenge_type:i?'alphabet':'bingo',status:'active',rules:{public_results:!i}})),
 'challenge-tasks':[x,y,z].map((task_id,i)=>({task_id,challenge_id:i===2?d:c,order:i===1?2:1}))};
 const cat=()=>fromCode(n=>data[n]);
 await sync(db,cat(),true);
 for(const person of people){
   person.tag=fingerprint(pepper,'password',person.pw);
   await q('insert into club_private.member_credentials(member_id,password_hash,password_tag) values ($1,$2,$3)',[person.member_id,await bcrypt.hash(verifier(pepper,person.pw),12),person.tag]);
 }
 const operate=(i,action,p)=>scalar('select club_private.operate($1,$2,$3::jsonb)',[people[i].tag,action,JSON.stringify(p)]);
 const read=(i,book_id,value,status='Прочитала')=>operate(i,'reading',{book_id,reading_status:status,...(value===undefined?{}:{numeric_rating:value,rating_type:'numeric'})});
 const asRole=async (role,fn)=>{await q('set role '+role);try{return await fn()}finally{await q('reset role')}};
 const send=(password,ip='192.0.2.111',action='own',data={})=>gateway(new Request('https://example.invalid/',{
   method:'POST',headers:{'content-type':'application/json','x-forwarded-for':id(),'x-real-ip':id(),'x-nf-client-connection-ip':id()},
   body:JSON.stringify({password,action,data})}),{ip},db,pepper);
 await t.test('10 successful concurrent requests on one Wi-Fi do not consume quota',async()=>{
   await asRole('club_gateway',async()=>{
     const results=await Promise.all(people.map(p=>send(p.pw)));
     assert.deepEqual(results.map(r=>r.status),Array(10).fill(200));
   });
   assert.equal(await scalar('select count(*) from club_private.attempts'),0);
 });
 await t.test('bad passwords, forged headers, distributed attempts and recovery',async()=>{
   const batch=await Promise.all(Array.from({length:19},()=>send('wrong-test-input')));
   assert.equal(batch.filter(r=>r.status===401).length,15);
   assert.equal(batch.filter(r=>r.status===429).length,4);
   assert.equal(await scalar("select hits from club_private.attempts where bucket='global'"),15);
   await Promise.all(Array.from({length:85},(_,i)=>send('', '192.0.2.'+(i+1))));
   assert.equal(await scalar("select hits from club_private.attempts where bucket='global'"),100);
   assert.equal((await send('bad','198.51.100.1')).status,429);
   await q("update club_private.attempts set started=clock_timestamp()-interval '6 minutes'");
   assert.equal((await send(people[0].pw)).status,200);
 });
 await t.test('atomic increment under concurrent callers, no lost updates',async()=>{
   const results=await Promise.all(Array.from({length:24},()=>scalar("select club_private.failed_attempt(repeat('e',64))")));
   assert.equal(results.filter(Boolean).length,15);
   assert.equal(await scalar("select hits from club_private.attempts where bucket=repeat('e',64)"),24);
   assert.equal(await scalar("select hits from club_private.attempts where bucket='global'"),24);
 });
 await t.test('equal book weights, yearly totals, no intermediate rounding, legacy wins',async()=>{
   await read(0,a,1);await read(1,a,2);await read(2,a,2);await read(3,a,9,'Бросила');
   await read(0,b,9);await read(0,b,10);
   await read(0,h,1); // retained but excluded when the official historical result is present
   await operate(0,'reading',{book_id:no,reading_status:'Прочитала',rating_type:'custom',custom_rating:'Text'});
   await read(1,no,undefined);
   data['legacy-ratings']=totals;await sync(db,cat(),true);
   const report=await clubReport(db,2099,totals), all=await clubReport(db,null,totals);
   const near=(x,y)=>assert(Math.abs(x-y)<1e-12);
   near(report.average_rating,(5/3+10+6.25)/3);
   near(all.average_rating,(5/3+10+6.25+9)/4);
   near(report.book_averages[a],5/3);
   assert.equal(report.book_averages[h],6.25);
   assert.equal(report.book_averages[no],undefined);
   assert.equal((await clubReport(db,2026,totals)).average_rating,9);
   assert.equal((await clubReport(db,2050,totals)).average_rating,null);
   await assert.rejects(clubReport(db,null,[]));
   await assert.rejects(clubReport(db,null,[...totals,...totals]));
 });
 await t.test('public progress allowlist, private challenge, owner-only edit and removal',async()=>{
   const input={challenge_id:c,task_id:x,book_title:'A',book_author:'B',book_cover:'https://example.invalid/a.png',numeric_rating:7};
   const post=(i,action,p)=>send(people[i].pw,'192.0.2.120',action,p);
   assert.equal((await post(0,'entry',input)).status,200);
   await operate(0,'entry',{...input,task_id:z,challenge_id:d,book_title:'Hidden'});
   assert.equal((await post(1,'entry',{...input,member_id:people[0].member_id})).status,400);
   await post(1,'delete_entry',{challenge_id:c,task_id:x});
   for(const role of ['anon','authenticated'])await asRole(role,async()=>{
     const rows=(await q('select * from public.club_challenge_progress()')).rows;
     assert.equal(rows.length,1);
     assert.equal(rows.filter(r=>r.completed_count===0).length,0);
     assert.deepEqual(rows.find(r=>r.completed_count===1),{challenge_id:c,member_name:'Test 0',completed_count:1,
       completed_tasks:[{task_id:x,display_order:1,book_title:'A',book_author:'B',book_cover:input.book_cover,numeric_rating:7}]});
   });
   await post(0,'entry',{...input,numeric_rating:6});
   assert.equal(await scalar("select (completed_tasks->0->>'numeric_rating')::int from public.club_challenge_progress() where completed_count=1"),6);
   await post(0,'delete_entry',{challenge_id:c,task_id:x});
   assert.equal(await scalar('select count(*) from public.club_challenge_progress()'),0);
   assert.equal((await operate(0,'own',{})).entries.length,1);
 });
 await t.test('privileges: only three public RPCs, no private reads or hash calls',async()=>{
   for (const role of ['anon','authenticated','service_role','club_gateway']){
    const priv=await scalar("select count(*) from pg_class where relnamespace in ('club'::regnamespace,'club_private'::regnamespace) and relkind='r' and has_table_privilege($1::name,oid,'SELECT,INSERT,UPDATE,DELETE')",[role]);
    assert.equal(priv,0);
    const list=(await q("select proname from pg_proc where pronamespace in ('club'::regnamespace,'club_private'::regnamespace,'public'::regnamespace) and has_function_privilege($1::name,oid,'execute') order by 1",[role])).rows.map(r=>r.proname);
    assert.deepEqual(list,role==='club_gateway'?['auth_probe','failed_attempt','operate']:role==='service_role'?[]:['club_book_averages','club_challenge_progress','club_task_counts']);
   }
 });
 await t.test('deadline, post-close status in both directions, retries and sync cannot reopen',async()=>{
   const before=await clubReport(db,null,totals);
   data.meetings.meetings[0].date='2001-02-01';data.meetings.meetings[0].status='past';
   await sync(db,cat(),true);await sync(db,cat(),true);
   await read(0,a,undefined,'Не дочитала');await read(3,a,undefined,'Прочитала');
   await assert.rejects(read(0,a,10));await assert.rejects(operate(0,'delete_reading',{book_id:a}));
   await assert.rejects(read(4,a,7));await read(4,a,undefined);await operate(4,'delete_reading',{book_id:a});await assert.rejects(read(4,a,7));
   const revised=cat();revised.meetings[0].meeting_date='2099-10-10';await assert.rejects(sync(db,revised,true));
   const moved=cat(),next=id();moved.meetings.push({...moved.meetings[0],meeting_id:next,meeting_date:'2099-10-10'});
   moved.meeting_books[0].meeting_id=next;
   await assert.rejects(sync(db,moved,true),/Closed book/);
   const shifted=cat();shifted.books[0].club_year=2099;
   await assert.rejects(sync(db,shifted,true),/closed year/);
   const lost=cat();lost.books.find(b=>b.book_id===h).legacy=false;
   await assert.rejects(sync(db,lost,true),/Historical score/);
   await assert.rejects(read(0,a,8));
   const after=await clubReport(db,null,totals);
   assert.deepEqual(before.book_averages,after.book_averages);
   assert.equal(before.average_rating,after.average_rating);
   assert.equal((await operate(0,'own',{})).readings.find(r=>r.book_id===a).reading_status,'Не дочитала');
 });
 await t.test('owner correction is atomic, audited, scoped to an existing closed score and never reopens voting',async()=>{
   const rid=await scalar('select reading_record_id from club.reading_records where member_id=$1 and book_id=$2',[people[0].member_id,a]);
   const correct=(old,value,reason)=>scalar('select club_private.correct_rating($1,$2::jsonb,$3::jsonb,$4)',[rid,JSON.stringify(old),JSON.stringify(value),reason]);
   for(const role of ['anon','authenticated','service_role','club_gateway'])await asRole(role,async()=>{
     await assert.rejects(correct(1,7,'test'),e=>e.code==='42501');
     await assert.rejects(q('select * from club_private.rating_corrections'),e=>e.code==='42501');
   });
   for(const args of [[1,11,'bad'],[1,7,'  '],[2,7,'stale'],[1,'7','wrong type'],[1,1,'same']])await assert.rejects(correct(...args));
   assert.equal(await scalar('select count(*) from club_private.rating_corrections'),0);
   const cid=await correct(1,7,'fixture');
   assert.equal(await scalar("select applied and corrected_at is not null and corrected_by='postgres' and old_value='1' and new_value='7' and reason='fixture' from club_private.rating_corrections where correction_id=$1",[cid]),true);
   assert.equal((await clubReport(db,null,totals)).book_averages[a],11/3);
   await assert.rejects(read(0,a,1));await assert.rejects(operate(0,'delete_reading',{book_id:a}));
   await correct(7,1,'revert');
   assert.equal(await scalar('select count(*) from club_private.rating_corrections'),2);
 });
 await t.test('archiving new and historical books preserves yearly and all-time Wrapped and averages',async()=>{
   const reports=()=>Promise.all([null,2001,2026].map(yr=>clubReport(db,yr,totals)));
   const before=await reports(), archived=cat();
   archived.books=archived.books.filter(r=>![a,h,prior].includes(r.book_id));
   await sync(db,archived,true);
   assert.equal(await scalar('select count(*) from club.books where not is_active'),3);
   assert.deepEqual(await reports(),before);
   assert.equal(Number(await scalar('select average_rating from public.club_book_averages() where book_id=$1',[a])),5/3);
   for(const book of data.books)book.archived=[a,h,prior].includes(book.book_id);
   await sync(db,cat(),true);
   assert.deepEqual((await sync(db,cat(),true)).books,{added:0,changed:0,archived:0});
   assert.deepEqual(await reports(),before);
 });
 await t.test('optional image links and permanent read-only public archive',async()=>{
   const input={challenge_id:c,task_id:x,book_title:'A',book_author:'B'};
   for(const book_cover of ['http://example.org/a.jpg','javascript:alert(1)','https://example.org/a.html','https://a:b@example.org/x.png','https://example.org:99999/x.png','https://example.org/b%XX.png']){
     await assert.rejects(operate(0,'entry',{...input,book_cover}));
     assert.equal((await send(people[0].pw,'192.0.2.120','entry',{...input,book_cover})).status,400);
   }
   await operate(0,'entry',input);
   assert.equal(await scalar('select book_cover from club.challenge_entries where task_id=$1',[x]),null);
   await operate(0,'entry',{...input,book_cover:'https://example.org/c.WEBP?size=2'});
   for(const status of ['closed','archived']){
     data.challenges[0].status=status;await sync(db,cat(),true);
     assert.equal(await scalar('select count(*) from public.club_challenge_progress()'),1);
     assert.equal(await scalar('select completed from public.club_task_counts() where task_id=$1',[x]),1);
     await assert.rejects(operate(0,'entry',{...input,book_title:'edit'}));
     await assert.rejects(operate(1,'entry',input));
     await assert.rejects(operate(0,'delete_entry',input));
     const reopen=cat();reopen.challenges[0].status='active';await assert.rejects(sync(db,reopen,true));
   }
   data.challenges[1].closes_at='2001-01-01T00:00:00Z';await sync(db,cat(),true);
   await assert.rejects(operate(0,'delete_entry',{challenge_id:d,task_id:z}));
 });
});
