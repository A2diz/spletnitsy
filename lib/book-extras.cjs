const {portrait,publicCast,castId}=require('./casting.cjs');
const moods=['love','laugh','warm','wow','cry','fear','think','angry','sleep','meh','confused','broken','inspired','tense','disgust','relief'];
const choices=value=>Array.isArray(value)?value:value?[value]:[];
function impressions(data){
 const totals={};
 for(const mood of Object.values(data.moods||{}).flatMap(choices))if(moods.includes(mood))totals[mood]=(totals[mood]||0)+1;
 return totals
}
const verdicts=['better','worthy','independent','lost','skip','notWatching'];
function discussionQuestions(book,stored=[]){
 return [...new Set([...(book.discussion_questions||[]),...stored].filter(q=>typeof q==='string'))]
}
const fail=(status,error)=>[status,{error}];
const volumes=new Set(['bear','us','winners','stranger','wing','iron','onyx','threshing','spark','glow','heat','burn'].map(id=>'side-'+id));
const quoteId=q=>require('node:crypto').createHash('sha256').update(JSON.stringify([q.member_id,q.text])).digest('hex');
const publicQuotes=(data,members)=>data.quotes.map(q=>({id:quoteId(q),hearts:q.hearts?.length||0,text:q.text,name:members.find(m=>m.member_id===q.member_id)?.display_name}));
async function handle({request,store,authenticate,books,members}){
 const id=new URL(request.url).searchParams.get('book');
 if(request.method==='GET'&&new URL(request.url).searchParams.get('quotes')==='all'){
  return require('./collections.cjs')(store,books,members,'quotes',publicQuotes)
 }
 if(request.method==='GET'&&new URL(request.url).searchParams.get('questions')==='all'){
  const [,data]=await require('./collections.cjs')(store,books,members,'questions',data=>data.questions);
  const stored=new Map(data.groups.map(group=>[group.id,group.questions]));
  const groups=[];
  for(const book of books){
   if(book.hidden_from_catalog||!['current','discussed'].includes(book.status))continue;
   const questions=discussionQuestions(book,stored.get(book.book_id));
   if(questions.length)groups.push({id:book.book_id,questions})
  }
  return [200,{groups}]
 }
 if(request.method==='GET'&&new URL(request.url).searchParams.get('casting')==='all'){
  return require('./collections.cjs')(store,books,members,'casting',publicCast)
 }
 const outside=volumes.has(id);
 const book=outside?{}:books.find(b=>b.book_id===id&&!b.hidden_from_catalog&&['current','discussed'].includes(b.status));
 if(!book)return fail(404,'Книга не найдена');
 const key='extras-'+id;
 const read=async()=>await store.getWithMetadata(key,{type:'json'})??{data:{quotes:[],votes:{}}};
 const films=(book.adaptations||[]).map(a=>JSON.stringify([a.title,a.type,a.year]));
 function visible(data){
  if(outside)return [200,{readers:members.filter(m=>data.readers?.includes(m.member_id)).map(m=>m.display_name)}];
  const quotes=publicQuotes(data,members);
  const results=films.map(film=>{
   const counts={film:0,book:0};
   for(const vote of Object.values(data.votes[film]||{}))counts[vote]++;
   return {filmId:film,...counts}
  });
  const verdictResults=films.map(filmId=>{
   const counts=verdicts.map(()=>0);
   for(const vote of Object.values(data.verdicts?.[filmId]||{})){
    const index=verdicts.indexOf(vote);
    if(index>=0)counts[index]++
   }
   return {filmId,counts}
  });
  return [200,{moods:impressions(data),quotes,results,verdictResults,casting:publicCast(data,members),questions:discussionQuestions(book,data.questions)}]
 }
 if(request.method==='GET')return visible((await read()).data);
 if(request.method!=='POST')return fail(405,'Запрос отклонён');
 let body;
 try{
  const raw=await request.text();
  if(raw.length>68000||request.headers.get('content-type')!=='application/json')throw Error();
  body=JSON.parse(raw);
  const keys=Object.keys(body).sort().join();
  const allowed=outside?['member_id,password,read']:['member_id,password,text','choice,filmId,member_id,password'];
  if(!outside)allowed.push('actor,hero,member_id,password,photo','castId,member_id,password,reaction');
  if(!outside)allowed.push('member_id,mood,password','member_id,myMood,password','heart,member_id,password','member_id,myHearts,password','filmId,member_id,password,verdict');
  if(book.status==='current')allowed.push('member_id,password,question');
  if(!allowed.includes(keys))throw Error()
 }catch{return fail(400,'Проверь данные')}
 const {member_id,password,choice,filmId}=body;
 const quote=Object.hasOwn(body,'text');
 const text=typeof body.text==='string'?body.text.trim():'';
 const question=Object.hasOwn(body,'question');
 const prompt=typeof body.question==='string'?body.question.trim():'';
 const casting=Object.hasOwn(body,'hero'),verdict=Object.hasOwn(body,'verdict');
 const photo=casting&&portrait(body.photo);
 const reacting=Object.hasOwn(body,'castId');
 const hearts=Object.hasOwn(body,'heart')||Object.hasOwn(body,'myHearts');
 const moodChange=Object.hasOwn(body,'mood');
 if(moodChange||Object.hasOwn(body,'myMood')){
  if(moodChange?!(body.mood===null||moods.includes(body.mood)||Array.isArray(body.mood)&&body.mood.length<=2&&new Set(body.mood).size===body.mood.length&&body.mood.every(m=>moods.includes(m))):body.myMood!==true)return fail(400,'Выбери впечатление')
 }else if(hearts){
  if(body.myHearts!==true&&!(typeof body.heart==='string'&&/^[a-f0-9]{64}$/.test(body.heart)))return fail(400,'Проверь цитату')
 }else if(reacting){
  if(typeof body.castId!=='string'||!['up','down'].includes(body.reaction))return fail(400,'Проверь выбор')
 }else if(casting){
  if(!photo||typeof body.hero!=='string'||!body.hero.trim()||body.hero.length>100||typeof body.actor!=='string'||body.actor.length>100)return fail(400,'Проверь имя героя, актёра и фото')
 }else if(verdict){
  if(!films.includes(filmId)||!verdicts.includes(body.verdict))return fail(400,'Выбери экранизацию и вердикт')
 }else if(outside){
  if(typeof body.read!=='boolean')return fail(400,'Проверь отметку')
 }else if(question){
  if(!prompt||prompt.length>500)return fail(400,'Напиши вопрос до 500 символов')
 }else if(quote?(!text||text.length>1000):(!films.includes(filmId)||!['book','film'].includes(choice)))return fail(400,'Проверь цитату или выбор');
 if(!require('./session.cjs').validCredential(password)||!members.some(m=>m.member_id===member_id&&m.is_active!==false))return fail(400,'Проверь имя и пароль');
 if(!authenticate)return fail(503,'Проверка пароля недоступна');
 const result=await authenticate(password,member_id);
 if(result.status===429)return fail(429,'Слишком много попыток. Попробуй через пять минут');
 if(!result.member||result.member!==member_id)return fail(401,'Проверь имя и пароль');
 for(let i=0;i<4;i++){
  const {data,etag}=await read();
  if(body.myMood===true)return [200,{mine:data.moods?.[member_id]||null,moods:impressions(data)}];
  if(moodChange){
   data.moods??={};
   if(!choices(body.mood).length)delete data.moods[member_id];else data.moods[member_id]=body.mood;
   const write=await store.setJSON(key,data,etag?{onlyIfMatch:etag}:{onlyIfNew:true});
   if(write.modified)return [200,{mine:body.mood,moods:impressions(data)}];
   continue
  }
  if(body.myHearts===true)return [200,{liked:data.quotes.filter(q=>q.hearts?.includes(member_id)).map(quoteId)}];
  if(hearts){
   const q=data.quotes.find(q=>quoteId(q)===body.heart);
   if(!q)return fail(404,'Цитата не найдена');
   const likes=new Set(q.hearts);
   if(!likes.delete(member_id))likes.add(member_id);
   q.hearts=[...likes];
   const write=await store.setJSON(key,data,etag?{onlyIfMatch:etag}:{onlyIfNew:true});
   if(write.modified)return [200,{liked:likes.has(member_id),hearts:likes.size}];
   continue
  }else if(reacting){
   const item=data.casting?.find(c=>castId(c)===body.castId);
   if(!item)return fail(404,'Вариант не найден');
   item.reactions??={};
   item.reactions[member_id]=body.reaction
  }else if(casting){
   data.casting??=[];
   const hero=body.hero.trim(),actor=body.actor.trim();
   if(data.casting.some(c=>c.member_id===member_id&&c.hero===hero&&c.photo===photo.hash))return fail(409,'Этот вариант уже добавлен');
   if(!i)await store.set('portrait-'+photo.hash,Uint8Array.from(photo.bytes).buffer,{onlyIfNew:true});
   data.casting.unshift({hero,actor,photo:photo.hash,member_id})
  }else if(verdict){
   data.verdicts??={};
   data.verdicts[filmId]??={};
   data.verdicts[filmId][member_id]=body.verdict
  }else if(outside){
   const readers=new Set(data.readers||[]);
   if(body.read)readers.add(member_id);else readers.delete(member_id);
   data.readers=[...readers]
  }else if(question){
   data.questions??=[];
   if(data.questions.includes(prompt))return fail(409,'Такой вопрос уже есть');
   data.questions.unshift(prompt)
  }else if(quote){
   if(data.quotes.some(q=>q.member_id===member_id&&q.text===text))return fail(409,'Ты уже добавила эту цитату');
   data.quotes.unshift({member_id,text,added:Date.now()})
  }else{
   data.votes[filmId]??={};
   data.votes[filmId][member_id]=choice
  }
  const write=await store.setJSON(key,data,etag?{onlyIfMatch:etag}:{onlyIfNew:true});
  if(write.modified)return visible(data)
 }
 return fail(409,'Данные изменились. Попробуй ещё раз')
}
module.exports={handle};
