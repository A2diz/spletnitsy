const {Client}=require('pg');
const {join}=require('node:path');
const assert=require('node:assert/strict');

function fromCode(read){
  const archive=read('meetings'), legacy=new Set(read('legacy-ratings').map(x=>x.book_id));
  const meetings=archive.meetings.map(m=>({
    meeting_id:m.meeting_id, meeting_number:m.number??null,
    meeting_date:m.precision==='day'?m.date:null, meeting_month:m.precision==='month'?m.date:null,
    date_precision:m.precision,timezone:archive.timezone,status:m.status
  }));
  const years=new Map(archive.meetings.flatMap(m=>m.book_ids.map(id=>[id,Number(m.date?.slice(0,4))||null])));
  return {
    members:read('members').map(m=>({member_id:m.member_id,name:m.display_name})),
    books:read('books').map(b=>({is_active:!b.archived,book_id:b.book_id,club_status:b.status,legacy:legacy.has(b.book_id),
      club_year:years.get(b.book_id)??(Number(b.catalog_date?.slice(-4))||null),genres:b.genres??[],tropes:b.tropes??[]})),
    meetings,
    meeting_books:archive.meetings.flatMap(m=>m.book_ids.map(book_id=>({meeting_id:m.meeting_id,book_id}))),
    challenges:read('challenges').map(c=>({challenge_id:c.challenge_id,year:c.year,challenge_type:c.challenge_type,
      status:c.status,rules:c.rules??{},opens_at:c.opens_at??null,closes_at:c.closes_at??null})),
    challenge_tasks:read('challenge-tasks').map(t=>({task_id:t.task_id,challenge_id:t.challenge_id,display_order:t.order,rules:t.rules??{}}))
  };
}

// Fixed names only. The JSON snapshot never contains credentials, votes or results.
const keys={members:'member_id',books:'book_id',meetings:'meeting_id',meeting_books:'meeting_id,book_id',
  challenges:'challenge_id',challenge_tasks:'task_id'};
const fields={
 members:'name',books:'club_status,legacy,club_year,genres,tropes',
 meetings:'meeting_number,meeting_date,meeting_month,date_precision,timezone,status',
 meeting_books:'',challenges:'year,challenge_type,status,rules,opens_at,closes_at',
 challenge_tasks:'challenge_id,display_order,rules'
};
async function sync(db,snapshot,apply=false){
 const report={};
 await db.query('begin');
 try{
  await db.query('select pg_advisory_xact_lock(79463581)');
  for(const [name,key] of Object.entries(keys)){
    const rows=snapshot[name],attrs=fields[name]?fields[name].split(','):[];
    assert(Array.isArray(rows));
    if(['members','books'].includes(name))assert(rows.length,'Missing '+name);
    const bookRows=name==='books';
    if(bookRows)attrs.push('is_active');
    const cols=[...key.split(','),...attrs].join(',');
    const target='club.'+name, temp='incoming_'+name;
    await db.query('create temp table '+temp+' on commit drop as select '+cols+' from '+target+' where false');
    await db.query('insert into '+temp+' select '+cols+' from jsonb_populate_recordset(null::'+target+',$1::jsonb)',[JSON.stringify(rows)]);
    await db.query('alter table '+temp+' add primary key ('+key+')');
    if(name==='books'){
      const changedHistory=await db.query(`select 1 from club.books b join incoming_books i using(book_id)
       where (b.legacy and not i.legacy) or (b.club_year is distinct from i.club_year and exists(
         select from club.meeting_books mb join club.meetings m using(meeting_id)
         where mb.book_id=b.book_id and m.status<>'cancelled' and m.rating_deadline<=clock_timestamp()
       )) limit 1`);
      assert(!changedHistory.rows.length,'Historical score or closed year requires manual review');
    }
    if(name==='meeting_books'){
      const moved=await db.query(`select 1 from club.meeting_books mb join club.meetings m using(meeting_id)
       join incoming_meeting_books i on i.book_id=mb.book_id
       where mb.meeting_id<>i.meeting_id and m.status<>'cancelled' and m.rating_deadline<=clock_timestamp() limit 1`);
      assert(!moved.rows.length,'Closed book cannot move to another meeting');
    }
    const first=key.split(',')[0];
    const changed=[...(bookRows?[]:['not o.is_active']),...attrs.map(a=>'o.'+a+' is distinct from i.'+a)].join(' or ');
    report[name]=(await db.query(`select
      count(*) filter(where o.${first} is null)::int as added,
      count(*) filter(where (i.${first} is null ${bookRows?'or not i.is_active':''}) and o.is_active)::int as archived,
      count(*) filter(where i.${first} is not null and o.${first} is not null and (${changed}) ${bookRows?'and not (o.is_active and not i.is_active)':''})::int as changed
      from ${target} o full join ${temp} i using(${key})`)).rows[0];
    // Temporarily release occupied positions before swaps. Transactional, never delete data.
    const extra=name==='challenge_tasks'?' or exists(select from '+temp+' i where i.task_id=o.task_id and i.display_order<>o.display_order)':'';
    if(name==='challenge_tasks'){
      const moved=await db.query('select 1 from club.challenge_tasks join incoming_challenge_tasks using(task_id) where challenge_tasks.challenge_id<>incoming_challenge_tasks.challenge_id');
      assert(!moved.rows.length,'Task cannot change challenge');
    }
    const match=key.split(',').map(a=>'o.'+a+'=i.'+a).join(' and ');
    await db.query(`update ${target} o set is_active=false where is_active and (not exists(select from ${temp} i where ${match})${extra})`);
    const assignments=[...(bookRows?[]:['is_active=true']),...attrs.map(a=>a+'=excluded.'+a)].join(',');
    await db.query(`insert into ${target} as o (${cols}${bookRows?'':',is_active'})
      select ${cols}${bookRows?'':',true'} from ${temp} where true on conflict(${key}) do update set ${assignments}
      where ${changed.replaceAll('i.','excluded.')}`);
  }
  await db.query(apply?'commit':'rollback');
  return report;
 }catch(e){await db.query('rollback');throw e}
}
const {connection}=require('../lib/db-config.cjs');
async function main(){
 const mode=process.argv[2]||'--offline';
 assert(['--offline','--dry-run','--apply'].includes(mode));
 require('./check-content.cjs');
 const snapshot=fromCode(n=>require(join(__dirname,'../_data/'+n+'.json')));
 if(mode==='--offline')return console.table(Object.fromEntries(Object.entries(snapshot).map(([k,v])=>[k,v.length])));
 const db=new Client(connection(process.env.CLUB_SYNC_DATABASE_URL));
 try{await db.connect();console.table(await sync(db,snapshot,mode==='--apply'))}finally{await db.end()}
}
module.exports={sync,fromCode,connection};
if(require.main===module)main().catch(e=>{console.error('Sync failed',e.code||'check configuration and data');process.exitCode=1});
