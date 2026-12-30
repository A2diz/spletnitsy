const fail=(status,error)=>[status,{error}];
function track(raw){
 if(typeof raw!=='string'||raw.length>2048)return;
 let u;
 try{u=new URL(raw.trim())}catch{return}
 if(u.protocol!=='https:'||u.port||u.username||u.password)return;
 const path=u.pathname,host=u.hostname;
 let service;
 if(/^music\.yandex\.(ru|com|by|kz|uz)$/.test(host)&&/^\/(album\/\d+\/)?track\/\d+\/?$/.test(path))service='Яндекс Музыка';
 if(host==='open.spotify.com'&&/^\/(intl-[a-z]{2}\/)?track\/[A-Za-z0-9]{22}\/?$/.test(path))service='Spotify';
 if(/^(m\.|www\.)?vk\.(com|ru)$/.test(host)&&(/^\/audio-?\d+_\d+\/?$/.test(path)||/^\/music\/track\/[\w-]+\/?$/.test(path)||(/^\/music\/?$/.test(path)&&/^audio-?\d+_\d+$/.test(u.searchParams.get('z')||''))))service='VK Музыка';
 if(!service)return;
 u.hash='';
 for(const k of [...u.searchParams.keys()])if(k!=='z'||service!=='VK Музыка'||!/^\/music\/?$/.test(path))u.searchParams.delete(k);
 return {service,url:u.href}
}
const publicSongs=(data,members)=>data.songs.map(({title,artist,url,member_id})=>({
 title,artist,...track(url),name:members.find(m=>m.member_id===member_id)?.display_name
}));
async function handle({request,store,authenticate,books,members}){
 if(request.method==='GET'&&new URL(request.url).searchParams.get('songs')==='all'){
  return require('./collections.cjs')(store,books,members,'songs',publicSongs)
 }
 const id=new URL(request.url).searchParams.get('book');
 if(!books.some(b=>b.book_id===id&&!b.hidden_from_catalog&&['current','discussed'].includes(b.status)))return fail(404,'Книга не найдена');
 const key='songs-'+id;
 const read=async()=>await store.getWithMetadata(key,{type:'json'})??{data:{songs:[]}};
 const visible=data=>[200,{songs:publicSongs(data,members)}];
 if(request.method==='GET')return visible((await read()).data);
 if(request.method!=='POST')return fail(405,'Запрос отклонён');
 let body;
 try{
  const raw=await request.text();
  if(raw.length>4096||request.headers.get('content-type')!=='application/json')throw Error();
  body=JSON.parse(raw);
  if(!body||!['artist,member_id,password,title','artist,member_id,password,title,url'].includes(Object.keys(body).sort().join()))throw Error()
 }catch{return fail(400,'Проверь данные песни')}
 const {member_id,password}=body;
 const clean=s=>typeof s==='string'&&s.trim().replace(/\s+/gu,' ');
 const title=clean(body.title),artist=clean(body.artist),link=body.url===undefined||clean(body.url)===''?{}:track(body.url);
 if(!title||!artist||title.length>160||artist.length>120)return fail(400,'Укажи название и исполнителя');
 if(!link)return fail(400,'Вставь прямую HTTPS-ссылку на трек из Яндекс Музыки, VK Музыки или Spotify');
 if(!require('./session.cjs').validCredential(password)||!members.some(m=>m.member_id===member_id&&m.is_active!==false))return fail(400,'Проверь имя и пароль');
 if(!authenticate)return fail(503,'Проверка пароля недоступна');
 const result=await authenticate(password,member_id);
 if(result.status===429)return fail(429,'Слишком много попыток. Попробуй через пять минут');
 if(!result.member||result.member!==member_id)return fail(401,'Проверь имя и пароль');
 for(let i=0;i<3;i++){
  const {data,etag}=await read();
  data.songs??=[];
  if(data.songs.some(s=>s.member_id===member_id&&((link.url&&s.url===link.url)||(s.title.toLowerCase()===title.toLowerCase()&&s.artist.toLowerCase()===artist.toLowerCase()))))return fail(409,'Ты уже добавила эту песню');
  data.songs.push({member_id,title,artist,url:link.url,added:Date.now()});
  const write=await store.setJSON(key,data,etag?{onlyIfMatch:etag}:{onlyIfNew:true});
  if(write.modified)return visible(data)
 }
 return fail(409,'Подборка обновилась. Попробуй ещё раз')
}
module.exports={handle,track};
