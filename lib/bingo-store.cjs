const failure=(status,error)=>[status,{error}];
const conflict=()=>failure(409,'Данные изменились. Открой задание заново');
const normalize=title=>title.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
async function handle({request,store,authenticate,challenge,tasks,members}){
 if(!challenge || !['bingo','alphabet'].includes(challenge.challenge_type)||challenge.rules.public_results!==true||
    !['active','closed','archived'].includes(challenge.status))return failure(404,'Бинго недоступно');
 const id=challenge.challenge_id,key='bingo-v1/'+id;
 const active=()=>challenge.status==='active'&&(!challenge.opens_at||Date.now()>=Date.parse(challenge.opens_at))
    &&(!challenge.closes_at||Date.now()<Date.parse(challenge.closes_at));
 const allowed=new Set(tasks.filter(t=>t.challenge_id===id).map(t=>t.task_id));
 const visible=data=>{
  const players=[],activity=[];
  for(const m of members){
   const entries=data.entries[m.member_id];
   if(!entries)continue;
   const marks=Object.keys(entries).filter(k=>allowed.has(k));
   if(marks.length)players.push({name:m.display_name,marks,books:Object.fromEntries(marks.map(k=>{
    const {title,rating,added}=entries[k];
    if(added)activity.push({name:m.display_name,task:k,added});return [k,{title,rating}]
   }))});
  }
  return [200,{challenge_id:id,version:data.version,players,activity:activity.sort((a,b)=>b.added-a.added).slice(0,4)}];
 };
 const read=async()=>{
  const item=await store.getWithMetadata(key,{type:'json'});
  if(item===null)return {data:{version:0,entries:{}}};
  if(!item?.etag||!Number.isSafeInteger(item.data?.version)||!item.data.entries)throw Error('Missing bingo metadata');
  return item;
 };
 if(request.method==='GET')return visible((await read()).data);
 if(request.method!=='POST')return failure(405,'Запрос отклонён');
 if(!active())return failure(403,'Бинго закрыто');
 if(!authenticate)return failure(503,'Проверка пароля недоступна');
 let body;
 try{
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json')throw Error();
  const raw=await request.text();
  if(raw.length>4096)throw Error();
  body=JSON.parse(raw);
  if(!body||Object.keys(body).sort().join()!=='done,member_id,password,rating,task,title,version')throw Error();
 }catch{return failure(400,'Проверь данные')}
 const {member_id,password,task,done,title,rating,version}=body;
 if(!allowed.has(task)||typeof done!=='boolean'||typeof title!=='string'||title.length>160||
    !Number.isSafeInteger(version)||!require('./session.cjs').validCredential(password)||
    !members.some(m=>m.member_id===member_id&&m.is_active!==false)||
    (rating!==null&&(!Number.isInteger(rating)||rating<1||rating>10||!title.trim())))
   return failure(400,'Проверь имя, задание, название и оценку');
 const result=await authenticate(password,member_id);
 if(result.status===429)return failure(429,'Слишком много попыток. Попробуй через пять минут');
 if(!result.member||result.member!==member_id)return failure(401,'Проверь имя и пароль');
 const {data,etag}=await read();
 if(data.version!==version)return conflict();
 const entries=data.entries[member_id]||{};
 if(challenge.challenge_type==='alphabet'){
  const issue=require('./alphabet.cjs').checkLetter(tasks.find(t=>t.task_id===task&&t.challenge_id===id),done,title,Object.values(data.entries).some(row=>Object.hasOwn(row,task)));
  if(issue)return failure(...issue);
 }
 if(done){
  if(!data.entries[member_id]&&Object.keys(data.entries).length>=challenge.rules.max_players)return failure(403,'Достигнут лимит участниц');
  const name=normalize(title);
  if(name&&Object.entries(entries).some(([k,v])=>k!==task&&normalize(v.title)===name))
   return failure(400,'Эта книга уже отмечена в другом задании');
  entries[task]={title:title.trim(),rating,added:entries[task]?entries[task].added:Date.now()};
  data.entries[member_id]=entries;
 }else{
  if(!entries[task])return conflict();
  delete entries[task];
  if(!Object.keys(entries).length)delete data.entries[member_id];
 }
 data.version++;
 if(!active())return failure(403,'Бинго закрыто');
 const resultWrite=await store.setJSON(key,data,etag?{onlyIfMatch:etag}:{onlyIfNew:true});
 return resultWrite.modified?visible(data):conflict();
}
module.exports={handle};
