const mountSongs=(()=>{
 const dialog=document.getElementById('songDialog'),form=document.getElementById('songForm');
 const error=document.getElementById('songError'),submit=form.querySelector('[type=submit]');
 const endpoint=location.hostname==='127.0.0.1'?'/api/book-songs':'https://bkspletnitsy.netlify.app/.netlify/functions/book-songs';
 const make=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el};
 const icons=new Map([
  ['Яндекс Музыка','<path fill="var(--icon-gold)" d="M14 2l1.5 7 5-5-2.7 6.7 7-1.6-6 4.1 7 2-7.3.7 4.4 5.9-6.2-3.8.8 7.3-3.8-6.3-3.4 6.3.4-7.2-6 4.2 4-6.2-7.1-.1 6.8-2.6-6.3-3.6 7.1 1-3.1-6.5 5.4 4.8Z"/>'],
  ['VK Музыка','<rect x="2" y="2" width="24" height="24" rx="8" fill="var(--icon-pink)"/><path stroke-width="2.5" d="M6 9c.4 6 3.8 10 8 10V9m0 5c4 0 6-3 7-5m-7 5c4 0 6 2 8 5"/>'],
  ['Spotify','<circle cx="14" cy="14" r="12" fill="#bce6d6"/><path stroke-width="2.1" d="M6 10q8-3 16 1.4M7.5 14q7-2.4 13 1.2M9 18q5-1.8 10 1"/>']
 ]);
 function serviceLabel(service){
  const label=make('span','');
  label.setAttribute('role','img');
  label.setAttribute('aria-label',service);
  label.className='music-service';
  label.dataset.tip=service;
  if(icons.has(service))label.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 28 28">'+icons.get(service)+'</svg>');
  return label
 }
 const help=document.getElementById('songHelp');
 help.replaceChildren(...Array.from(icons.keys(),serviceLabel));
 for(const item of help.children)item.tabIndex=0;
 let selection;
 dialog.querySelector('.detail-close').onclick=()=>dialog.close();
 dialog.onclose=()=>{form.reset();error.textContent=''};
 async function request(url,body){
  const res=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await res.json();
  if(!res.ok||!Array.isArray(data.songs))throw Error(data.error||'Подборка временно недоступна');
  return data.songs
 }
 form.onsubmit=async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  const target=selection,body=Object.fromEntries(new FormData(form));
  form.elements.password.value='';submit.disabled=true;error.textContent='';
  try{
   target.render(await request(target.url,body),true);
   if(selection===target&&dialog.open)dialog.close()
  }catch(e){
   if(selection===target)error.textContent=e instanceof TypeError||e instanceof SyntaxError?'Не удалось сохранить песню. Попробуй ещё раз':e.message
  }finally{submit.disabled=false}
 };
 return async function mount(container,book){
  const url=endpoint+'?book='+encodeURIComponent(book.book_id);
  container.className='playlist quotes';
  const details=make('details',''),title=make('summary','Песни'),add=make('button','+ Добавить песню');
  add.type='button';add.setAttribute('aria-haspopup','dialog');add.disabled=true;
  const list=make('div','Загружаем подборку…');list.setAttribute('aria-live','polite');
  details.append(title,list);container.replaceChildren(details,add);
  function render(songs,saved=false){
   title.textContent='Песни · '+songs.length;
   if(saved)details.open=true;
   list.replaceChildren();
   if(!songs.length)list.textContent='Какая песня у тебя ассоциируется с этой книгой?';
   for(const song of songs){
    const row=make('a',''),info=make('span','');
    row.href=song.url;row.target='_blank';row.rel='noopener noreferrer';
    info.append(make('strong',song.title),make('small',song.artist+' · Добавила '+song.name));
    const service=serviceLabel(song.service);
    row.append(info,service);list.append(row)
   }
  }
  add.onclick=()=>{
   selection={url,render};
   document.getElementById('songBook').textContent=book.title;
   dialog.showModal();
   dialog.querySelector(':focus')?.blur();
   dialog.querySelector('.dialog-scroll').scrollTop=0
  };
  try{
   render(await request(url));
   const select=form.elements.member_id;
   if(select.options.length===1){
    const members=await readContent('members');
    if(select.options.length===1)for(const m of members)if(m.is_active!==false)select.add(new Option(m.display_name,m.member_id))
   }
   add.disabled=false
  }catch{list.textContent='Не удалось загрузить подборку. Обнови страницу'}
 }
})();
