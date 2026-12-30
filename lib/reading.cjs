const fail=(status,error)=>[status,{error}];
const period=now=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Omsk',year:'numeric',month:'2-digit'}).format(now);
const initial=()=>({months:{},receipts:{}});
async function handle({request,store,scoreStore,authenticate,members,tasks,now=()=>new Date()}){
 const today=period(now());
 if(today<'2027-01'){
  if(request.method!=='GET')return fail(403,'Старт 1 января 2027 года');
  return [200,{today,year:'2027',pending:true,months:[]}]
 }
 const year=new URL(request.url).searchParams.get('year')??today.slice(0,4);
 if(!/^20\d\d$/.test(year)||+year<2027||+year>+today.slice(0,4))return fail(400,'Недоступный год');
 const key='reading-'+year;
 const read=async()=>await store.getWithMetadata(key,{type:'json'})??{data:initial()};
 async function visible(data){
  // Confirmed editions are keyed by book and member. Never add them to manual receipts.
  const scores=await scoreStore?.get('ratings-v1',{type:'json'});
  const volumes=new Map();
  for(const row of Object.values(scores?.books||{})){
   for(const {date,format,volume} of Object.values(row.reading||{})){
    const total=volumes.get(date)||{pages:0,minutes:0};
    total[format==='audio'?'minutes':'pages']+=volume;
    volumes.set(date,total)
   }
  }
  const months=[];
  for(let i=0;i<12;i++){
   const date=year+'-'+String(i+1).padStart(2,'0');
   if(date>today)break;
   const m=data.months[date]||{};
   const index=(+year-2027)*12+i+1;
   const task=tasks?.length&&index>=0?tasks[index%tasks.length]:null;
   const completed=members.filter(p=>m.done?.[p.member_id]).map(p=>({name:p.display_name,title:m.done[p.member_id]}));
   const extra=volumes.get(date);
   months.push({date,pages:(m.pages||0)+(extra?.pages||0),minutes:(m.minutes||0)+(extra?.minutes||0),task,completed})
  }
  return [200,{today,year,months}]
 }
 if(request.method==='GET')return visible((await read()).data);
 if(request.method!=='POST')return fail(405,'Запрос отклонён');
 let body;
 try{
  const raw=await request.text();
  if(raw.length>2048||request.headers.get('content-type')!=='application/json')throw Error();
  body=JSON.parse(raw);
  if(!['date,member_id,minutes,pages,password,receipt','date,member_id,password,title'].includes(Object.keys(body).sort().join()))throw Error()
 }catch{return fail(400,'Проверь данные')}
 const {member_id,password,pages,minutes,receipt,date}=body;
 if(date!==today||year!==today.slice(0,4))return fail(409,'Месяц закончился. Обнови страницу');
 const secret=Object.hasOwn(body,'title');
 if(secret){
  if(!tasks?.length||typeof body.title!=='string'||!body.title.trim()||body.title.length>160)return fail(400,'Проверь задание и название книги')
 }else if(![pages,minutes].every(n=>Number.isSafeInteger(n)&&n>=0)||!(pages||minutes)||typeof receipt!=='string'||!/^[a-f0-9-]{36}$/.test(receipt))return fail(400,'Укажи страницы или минуты целым числом');
 if(!require('./session.cjs').validCredential(password)||!members.some(m=>m.member_id===member_id&&m.is_active!==false))return fail(400,'Проверь имя и пароль');
 if(!authenticate)return fail(503,'Проверка пароля недоступна');
 const result=await authenticate(password,member_id);
 if(result.status===429)return fail(429,'Слишком много попыток. Попробуй через пять минут');
 if(!result.member||result.member!==member_id)return fail(401,'Проверь имя и пароль');
 for(let i=0;i<6;i++){
  const {data,etag}=await read();
  if(period(now())!==date)return fail(409,'Месяц закончился. Обнови страницу');
  const m=data.months[date]??={pages:0,minutes:0,done:{}};
  if(secret){
   if(m.done[member_id])return fail(409,'Ты уже выполнила задание этого месяца');
   m.done[member_id]=body.title.trim()
  }else{
   if(data.receipts[receipt])return visible(data);
   m.pages+=pages;m.minutes+=minutes;
   if(!Number.isSafeInteger(m.pages)||!Number.isSafeInteger(m.minutes))return fail(400,'Слишком большое число');
   data.receipts[receipt]=true
  }
  const saved=await store.setJSON(key,data,etag?{onlyIfMatch:etag}:{onlyIfNew:true});
  if(saved.modified)return visible(data)
 }
 return fail(409,'Данные обновились. Попробуй ещё раз')
}
module.exports={handle,initial,period};
