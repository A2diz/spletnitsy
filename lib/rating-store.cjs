const key = 'ratings-v1';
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
  if (!payload || Object.keys(payload).sort().join() !== 'book_id,member_id,password,rating') return [400];
  const {book_id,member_id,password,rating}=payload;
  if (book_id !== book.id || !open(book,now())) return [409];
  if (typeof member_id !== 'string' || !member_id || typeof password !== 'string' || (rating !== null && (!Number.isInteger(rating)||rating<1||rating>10))) return [400];
  if (!authenticate) return [503];
  const {member,status}=await authenticate(password,member_id);
  if (!member || member !== member_id) return [status === 429 ? 429 : 401];
  for (let attempt=0;attempt<6;attempt++) {
    const item = await store.getWithMetadata(key,{type:'json'});
    if (!item?.etag || item.data.version !== 1) return [503];
    const row=item.data.books[book.id] ??= {votes:{},historical:null,hidden:false};
    if (!row || row.historical != null || row.hidden || !open(book,now())) return [409];
    if ((row.votes[member] ?? null) === rating) return [200,{scores:summary(item.data)}];
    if (rating===null) delete row.votes[member];
    else row.votes[member]=rating;
    const result = await store.setJSON(key,item.data,{onlyIfMatch:item.etag});
    if (result.modified) return [200,{scores:summary(item.data)}];
  }
  return [409];
}
module.exports={handle,summary,open,key};
