const key = 'ratings-v1';
const characters=new Set(['bella','edward','jacob','rosalie','carlisle','charlie','aro','jessica','alice','renesmee']);
function open(book, now) {
  if (!book || book.status !== 'current' || !book.date || book.precision !== 'day') return false;
  const day = new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Asia/Omsk', year:'numeric', month:'2-digit', day:'2-digit'
  }).format(now);
  return day <= book.date;
}
function summary(state) {
  if (!state || state.version !== 1) throw Error('Store not initialized');
  const scores = {};
  for (const [id, row] of Object.entries(state.books)) {
    if (row.hidden) continue;
    const values = Object.values(row.votes);
    const fixed = Number.isFinite(row.historical);
    scores[id] = {
      rating: fixed ? row.historical : values.length ? values.reduce((a,b)=>a+b,0)/values.length : null,
      count: fixed ? null : values.length
    };
    const predictions=Object.values(row.expectations||{}).filter(Number.isFinite).sort((a,b)=>a-b);
    if(predictions.length)scores[id].predictions=predictions;
    if(row.archivedTotals){
      scores[id].unread=row.archivedTotals.unread;
      scores[id].unfinished=row.archivedTotals.unfinished
    }
    if(row.progress){
      const statuses=Object.values(row.progress);
      scores[id].unfinished=statuses.filter(s=>s==='unfinished').length;
      scores[id].unread=statuses.filter(s=>s==='unread').length
    }
    const counts={};
    for(const choice of Object.values(row.characters||{})){
      if(characters.has(choice))counts[choice]=(counts[choice]||0)+1;
    }
    if(Object.keys(counts).length)scores[id].characters=counts;
  }
  return scores;
}
async function handle({request,store,book,authenticate,now=()=>new Date()}) {
  if (request.method === 'GET') {
    const data = await store.get(key,{type:'json'});
    const scores=summary(data);
    if (book.id && !data.books[book.id]) scores[book.id]={rating:null,count:0};
    return [200,{scores,book_id:book.id,open:open(book,now()) && !data.books[book.id]?.hidden && data.books[book.id]?.historical==null && !!authenticate}];
  }
  if (request.method !== 'POST') return [405];
  if (!request.headers.get('content-type')?.startsWith('application/json')) return [400];
  let payload;
  try {
    const body = await request.text();
    if (body.length > 512) return [400];
    payload = JSON.parse(body);
  } catch { return [400]; }
  const keys=payload&&Object.keys(payload).sort().join();
  if(keys==='member_id,mine,password'&&payload.mine===true){
    if(!authenticate)return [503];
    const {member,status}=await authenticate(payload.password,payload.member_id);
    if(!member||member!==payload.member_id)return [status===429?429:401];
    const data=await store.get(key,{type:'json'});
    const mine={},expectations={},locked=[];
    for(const [id,row] of Object.entries(data.books)){
      if(!row.hidden&&row.finalized?.[member])locked.push(id);
      if(!row.hidden&&Number.isFinite(row.expectations?.[member]))expectations[id]=row.expectations[member];
      if(!row.hidden&&Number.isFinite(row.votes?.[member]))mine[id]=row.votes[member];
    }
    const progress=data.books[book.id]?.progress?.[member];
    const character=data.books[book.id]?.characters?.[member];
    const format=data.books[book.id]?.formats?.[member];
    const reading=data.books[book.id]?.reading?.[member];
    return [200,{mine,expectations,locked,...(reading?{reading}:{}),...(format?{format}:{}),...(progress?{progress}:{}),...(character?{character}:{})}];
  }
  const tracking=Object.hasOwn(payload,'progress');
  const progress=payload.progress;
  const statusOnly=keys==='book_id,member_id,password,progress';
  if(tracking&&!(statusOnly?['unread',null].includes(progress):['book_id,member_id,password,progress,rating','book_id,character,member_id,password,progress,rating'].includes(keys)&&['unfinished','finished'].includes(progress)&&payload.rating!=null))return [400];
  const both=keys==='book_id,character,member_id,password,rating';
  const before=keys==='book_id,expectation,member_id,password';
  if(before&&(!Number.isFinite(payload.expectation)||!Number.isInteger(2*payload.expectation)||payload.expectation<.5||payload.expectation>10))return [400];
  const formatOnly=keys==='book_id,format,member_id,password';
  if(formatOnly&&![null,'print','ebook','audio'].includes(payload.format))return [400];
  const confirmReading=keys==='book_id,format,member_id,password,volume';
  if(confirmReading&&(!['print','ebook','audio'].includes(payload.format)||!Number.isSafeInteger(payload.volume)||payload.volume<1||payload.volume>99999))return [400];
  if(!confirmReading&&!formatOnly&&!tracking&&!before&&!both&&keys!=='book_id,character,member_id,password'&&keys!=='book_id,member_id,password,rating')return [400];
  const {book_id,member_id,password,rating,character}=payload;
  if(both&&(rating===null||character===null))return [400];
  if(character!=null&&!characters.has(character))return [400];
  if(rating!=null&&(!Number.isFinite(rating)||!Number.isInteger(rating*2)||rating<0.5||rating>10))return [400];
  if (book_id !== book.id || !open(book,now())) return [409];
  if (typeof member_id !== 'string' || !member_id || typeof password !== 'string') return [400];
  if (!authenticate) return [503];
  const {member,status}=await authenticate(password,member_id);
  if (!member || member !== member_id) return [status === 429 ? 429 : 401];
  for (let attempt=0;attempt<6;attempt++) {
    const item = await store.getWithMetadata(key,{type:'json'});
    if (!item?.etag || item.data.version !== 1) return [503];
    const row=item.data.books[book.id] ??= {votes:{},historical:null,hidden:false};
    if (!row || row.historical != null || row.hidden || !open(book,now())) return [409];
    if(confirmReading){
      if(row.progress?.[member]!=='finished'||!Number.isFinite(row.votes[member])||row.formats?.[member]!==payload.format)return [409];
      const month=require('./reading.cjs').period(now());
      const date=row.reading?.[member]?.date||(month<'2027-01'?'2027-01':month);
      const reading={date,format:payload.format,volume:payload.volume};
      (row.reading??={})[member]=reading;
      const result=await store.setJSON(key,item.data,{onlyIfMatch:item.etag});
      if(result.modified)return [200,{reading}];
      continue
    }
    if(before){
      if(row.votes[member]!=null||row.finalized?.[member])return [409];
      (row.expectations??={})[member]=payload.expectation;
      const result=await store.setJSON(key,item.data,{onlyIfMatch:item.etag});
      if(result.modified)return [200,{expectation:payload.expectation,predictions:summary(item.data)[book.id].predictions}];
      continue
    }
    if(rating!==undefined&&row.votes[member]!=null)(row.finalized??={})[member]=true;
    // Apply only submitted choices, together in one conditional write.
    let changed=false;
    if(statusOnly&&row.votes[member]!=null)return [409];
    if(tracking||rating===null||rating!=null&&row.progress?.[member]==='unread'){
      const next=progress||null;
      if((row.progress?.[member]??null)!==next){
        row.progress??={};
        if(next)row.progress[member]=next;else delete row.progress[member];
        changed=true
      }
    }
    for(const [field,choice] of [['votes',rating],['characters',character],['formats',payload.format]]){
      if(choice===undefined||(row[field]?.[member]??null)===choice)continue;
      if(choice===null)delete row[field][member];
      else (row[field]??={})[member]=choice;
      changed=true;
    }
    const confirmed=row.reading?.[member];
    if(confirmed&&(row.progress?.[member]!=='finished'||row.formats?.[member]!==confirmed.format)){
      delete row.reading[member];
      changed=true
    }
    if(!changed)return [200,{scores:summary(item.data)}];
    const result = await store.setJSON(key,item.data,{onlyIfMatch:item.etag});
    if (result.modified) return [200,{scores:summary(item.data)}];
  }
  return [409];
}
module.exports={handle,summary,open,key};
