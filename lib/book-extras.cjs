const fail=(status,error)=>[status,{error}];
async function handle({request,store,authenticate,books,members}){
 const id=new URL(request.url).searchParams.get('book');
 const book=books.find(b=>b.book_id===id&&!b.hidden_from_catalog&&['current','discussed'].includes(b.status));
 if(!book)return fail(404,'Книга не найдена');
 const key='extras-'+id;
 const read=async()=>await store.getWithMetadata(key,{type:'json'})??{data:{quotes:[],votes:{}}};
 const films=(book.adaptations||[]).map(a=>JSON.stringify([a.title,a.type,a.year]));
 function visible(data){
  const quotes=data.quotes.map(q=>({text:q.text,name:members.find(m=>m.member_id===q.member_id)?.display_name}));
  const results=films.map(film=>{
   const counts={film:0,book:0};
   for(const vote of Object.values(data.votes[film]||{}))counts[vote]++;
   return {filmId:film,...counts}
  });
  return [200,{quotes,results}]
 }
 if(request.method==='GET')return visible((await read()).data);
 if(request.method!=='POST')return fail(405,'Запрос отклонён');
 let body;
 try{
  const raw=await request.text();
  if(raw.length>4096||request.headers.get('content-type')!=='application/json')throw Error();
  body=JSON.parse(raw);
  if(!['member_id,password,text','choice,filmId,member_id,password'].includes(Object.keys(body).sort().join()))throw Error()
 }catch{return fail(400,'Проверь данные')}
 const {member_id,password,choice,filmId}=body;
 const quote=Object.hasOwn(body,'text');
 const text=typeof body.text==='string'?body.text.trim():'';
 if(quote?(!text||text.length>1000):(!films.includes(filmId)||!['book','film'].includes(choice)))return fail(400,'Проверь цитату или выбор');
 if(typeof password!=='string'||password.length!==4||!members.some(m=>m.member_id===member_id&&m.is_active!==false))return fail(400,'Проверь имя и пароль');
 if(!authenticate)return fail(503,'Проверка пароля недоступна');
 const result=await authenticate(password,member_id);
 if(result.status===429)return fail(429,'Слишком много попыток. Попробуй через пять минут');
 if(!result.member||result.member!==member_id)return fail(401,'Проверь имя и пароль');
 for(let i=0;i<4;i++){
  const {data,etag}=await read();
  if(quote){
   if(data.quotes.some(q=>q.member_id===member_id&&q.text===text))return fail(409,'Ты уже добавила эту цитату');
   data.quotes.unshift({member_id,text})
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
