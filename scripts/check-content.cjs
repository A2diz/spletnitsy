const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname,'..');
const read = name => require(path.join(root,'_data',name+'.json'));
const registry=read('id-registry'), books=read('books'), members=read('members'),
  {timezone,meetings,unresolved}=read('meetings'), legacy=read('legacy-ratings'),
  challenges=read('challenges'), tasks=read('challenge-tasks'), sources=read('rating-sources'),
  recommendations=read('recommendations'), ratings=read('ratings');
const types = {book:books,member:members,meeting:meetings,challenge:challenges,task:tasks,recommendation:recommendations};
const ids = new Map();
const unique = (values,label) => assert.equal(new Set(values).size,values.length,label);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
for(const [type,rows] of Object.entries(types)){
  for(const row of rows){
    const id=row[type+'_id'];
    assert.match(id,uuid);
    assert(!ids.has(id),'Duplicate '+id);
    assert.equal(registry[id],type,'Unknown or retired '+id);
    ids.set(id,type);
  }
}
function ref(type,id){assert.equal(ids.get(id),type,'Broken reference: '+id)}
function text(s){assert(typeof s==='string' && s.trim(),'Expected non-empty text')}
for(const b of books){
  if('archived' in b)assert.equal(typeof b.archived,'boolean');
  text(b.title);text(b.author);
  assert(['planned','current','discussed'].includes(b.status));
  if(b.status==='discussed')assert(/ \d{4}$/.test(b.catalog_date));
  for(const key of ['genres','tropes','formats'])if(key in b)assert(Array.isArray(b[key])&&b[key].every(x=>typeof x==='string'));
  for(const key of ['genres','tropes'])if(b[key])assert(b[key].length<=3,b.title+' '+key);
  if('readers_count' in b)assert(Number.isInteger(b.readers_count)&&b.readers_count>=0);
  for(const key of ['print_pages','ebook_pages','audio_minutes','publication_year'])if(key in b)assert(Number.isInteger(b[key])&&b[key]>0);
  for(const key of ['original_title','original_language','publication_date','author_country','series','description'])if(key in b)text(b[key]);
  if(b.series){
    assert(Number.isInteger(b.series_number) && b.series_number>0);
    assert.equal(b.series_books?.[b.series_number-1]?.title,b.title);
    for(const volume of b.series_books){
      text(volume.title);
      assert(fs.existsSync(path.join(root,volume.cover)),volume.cover);
    }
  }
  if(b.adaptations) assert(Array.isArray(b.adaptations)&&b.adaptations.length);
  for(const item of [...(b.adaptations||[]),...(b.related_film?[b.related_film]:[])]){
    text(item.title);text(item.original_title);
    assert(Array.isArray(item.countries)&&item.countries.length);
    item.countries.forEach(text);
    unique(item.countries,'Duplicate country: '+item.title);
    assert(['Фильм','Сериал'].includes(item.type));
    assert(Number.isInteger(item.year)&&item.year>=1895);
  }
  if('has_adaptation' in b)assert.equal(typeof b.has_adaptation,'boolean');
  for(const cover of b.covers||[]){text(cover.alt);text(cover.label);assert(fs.existsSync(path.join(root,cover.src)),cover.src)}
}
assert(books.some(b=>b.status==='current'));
unique(members.map(m=>m.name.toLowerCase()),'members');
for(const m of members){text(m.name);text(m.display_name)}
ref('book',sources.current_book_id);
const names=new Map();
for(const m of members)for(const label of [m.name,m.display_name,...(m.aliases||[])]){
  const key=label.trim().toLowerCase();
  assert(!names.has(key)||names.get(key)===m.member_id,'Ambiguous member alias');
  names.set(key,m.member_id);
}
assert.equal(timezone,'Asia/Omsk');
unique(meetings.map(m=>m.number).filter(n=>n!=null),'meeting numbers');
const covered=[];
for(const m of meetings){
  assert(m.book_ids.length);
  unique(m.book_ids,'meeting books');
  assert(['day','month'].includes(m.precision));
  if(m.precision==='day')assert.equal(new Date(m.date).toISOString().slice(0,10),m.date);
  else {assert(/^\d{4}-\d{2}$/.test(m.date));text(m.date_label)}
  for(const id of m.book_ids){ref('book',id);if(m.status==='past')covered.push(id)}
}
for(const row of unresolved){ref('book',row.book_id);text(row.source_date);covered.push(row.book_id)}
assert.deepEqual(covered.sort(),books.filter(b=>b.status==='discussed').map(b=>b.book_id).sort());
unique(legacy.map(r=>r.book_id),'legacy ratings');
for(const r of legacy){ref('book',r.book_id);assert(r.rating>=1&&r.rating<=10)}
for(const [key,id] of Object.entries(sources.archive_keys)){ref('book',id);assert(ratings.archive[key])}
for(const label of Object.values(sources.labels)){
  if(['aggregate','unresolved'].includes(label.kind))assert.equal(label.member_id,null);
  else ref('member',label.member_id);
}
for(const r of recommendations){
  text(r.title);text(r.author);text(r.cover);
  if('comment' in r)text(r.comment);
  assert(Object.keys(r).every(k=>['recommendation_id','title','author','cover','comment'].includes(k)));
}
assert.equal(challenges.filter(c=>c.challenge_type==='bingo' && c.status==='active').length<=1,true);
unique(challenges.filter(c=>c.challenge_type==='alphabet').map(c=>c.year),'one alphabet per year');
for(const t of tasks){ref('challenge',t.challenge_id);text(t.title);assert(Number.isInteger(t.order))}
for(const c of challenges){
  text(c.challenge_type);
  if(c.rules && 'public_results' in c.rules)assert.equal(typeof c.rules.public_results,'boolean');
  assert(Number.isInteger(c.year)&&c.year>=1000&&c.year<=9999);
  assert(['planned','active','closed','archived'].includes(c.status));
  const rows=tasks.filter(t=>t.challenge_id===c.challenge_id);
  unique(rows.map(t=>t.order),'task order');
  unique(rows.map(t=>t.legacy_index).filter(i=>i!=null),'old task index');
  if(c.challenge_type==='alphabet'){
    unique(rows.map(t=>t.rules.letter),'duplicate letter');
    for(const t of rows)assert.match(t.rules.letter,/^[А-ЯЁ]$/);
  }else if(c.challenge_type!=='bingo')continue;
  assert.equal(rows.length,c.rules.tasks_to_finish);
  const file=path.join(root,'..','bingo-'+c.challenge_id+'.json');
  if(!fs.existsSync(file)){console.warn('No local results file',file);continue}
  const state=require(file);
  assert.equal(state.challenge_id,c.challenge_id);
  if(c.challenge_type==='alphabet')unique(state.players.flatMap(p=>p.marks),'one book per letter across the club');
  unique(state.players.map(p=>p.member_id).filter(Boolean),'bingo members');
  for(const p of state.players){
    if(p.member_id)ref('member',p.member_id);
    else console.warn('Unmatched bingo player',p.name);
    unique(p.marks,'duplicate marks');
    for(const id of p.marks)assert(rows.some(t=>t.task_id===id),'foreign task '+id);
    for(const id of Object.keys(p.books||{}))assert(p.marks.includes(id));
  }
  console.log(state.players.length,'players,',state.players.flatMap(p=>p.marks).length,'marks');
}
console.log(ids.size,'UUIDs,',covered.length,'history rows,',legacy.length,'ratings. OK');
