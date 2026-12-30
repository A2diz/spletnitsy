const bookExtras=(()=>{
 const local=['127.0.0.1','localhost','[::1]'].includes(location.hostname);
 const api=local?'/api/book-extras':'https://bkspletnitsy.netlify.app/.netlify/functions/book-extras';
 const make=(tag,value='')=>{const el=document.createElement(tag);el.textContent=value;return el};
 const verdicts=[
  ['better','Превзошла книгу'],['worthy','Достойная адаптация'],['independent','Понравилась как отдельная история'],
  ['lost','Потеряли всю магию'],['skip','Лучше бы не снимали'],['notWatching','Точно не собираюсь смотреть']
 ];
 const verdictIcons=[
  '<path fill="var(--icon-gold)" d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"/>',
  '<path fill="var(--icon-pink)" d="M12 21C9 18 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-7 10-10 13Z"/>',
  '<rect x="2" y="5" width="20" height="14" rx="4" fill="#bfcee5"/><path fill="white" d="m10 9 5 3-5 3Z"/>',
  '<path fill="#d9c8ef" d="m10 3 2 7 6 2-6 2-2 7-2-7-6-2 6-2Z"/><path d="m17 3 5 5m0-5-5 5"/>',
  '<circle cx="12" cy="12" r="9" fill="#b7dbc6"/><path d="M8 12h8"/>',
  '<path d="M2 12Q12-3 22 12 12 27 2 12Z" fill="#ffc7b1"/><circle cx="12" cy="12" r="3" fill="white"/><path d="M4 3l16 18"/>'
 ];
 const dialog=make('dialog');
 dialog.id='extraDialog';dialog.className='club-form-dialog';dialog.setAttribute('aria-labelledby','extraTitle');
 dialog.innerHTML=`<div class="dialog-scroll">
  <div class="join-head"><h2 id="extraTitle"></h2><button type="button" class="dialog-close detail-close" aria-label="Закрыть окно">×</button></div><div id="extraBook"></div>
  <form autocomplete="off">
   <label hidden>Книга<select required disabled id="castBook"></select></label>
   <label>Цитата<textarea name="text" maxlength="1000" required placeholder="Вставь любимый отрывок"></textarea></label>
   <label hidden>Экранизация<select id="voteFilm" disabled required></select></label>
   <fieldset class="verdict-options"><legend>Твой вердикт</legend>
    ${verdicts.map(([id,label],i)=>'<label><svg viewBox="0 0 24 24" aria-hidden="true">'+verdictIcons[i]+'</svg><span>'+label+'</span><input required type="radio" name="verdict" value="'+id+'"></label>').join('')}
   </fieldset>
   <fieldset class="casting-fields" disabled hidden>
    <label>Имя героя<input required name="hero" maxlength="100"></label>
    <label>Имя актёра или актрисы<input name="actor" placeholder="По желанию" maxlength="100"></label>
    <label>Фото с устройства<input name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/avif"></label>
    <label>Или прямая ссылка на фото<input type="url" id="photoLink" placeholder="https://…" maxlength="2048"></label>
    <div class="portrait-editor" hidden>
     <canvas width="480" height="480" tabindex="0" aria-label="Передвигай фото мышью, пальцем или стрелками"></canvas>
     <small>Передвигай фото внутри круга</small>
     <label>Масштаб<input type="range" min="1" max="4" step="0.01" value="1"></label>
    </div>
   </fieldset>
   <small></small><div role="alert"></div><button type="submit"></button>
  </form></div>`;
 document.body.append(dialog);
 const form=dialog.querySelector('form'),submit=form.querySelector('[type=submit]'),fields=form.elements;
 const error=form.querySelector('[role=alert]');
 const undo=make('button','Снять отметку');
 undo.type='submit';undo.className='undo-read';undo.hidden=true;form.append(undo);
 let current;
 dialog.querySelector('.detail-close').onclick=()=>dialog.close();
 const editor=form.querySelector('.portrait-editor'),preview=editor.querySelector('canvas'),zoom=editor.querySelector('input');
 let portrait,drag;
 function drawPortrait(dx=0,dy=0){
  if(!portrait)return;
  const {img}=portrait;
  const size=Math.min(img.naturalWidth,img.naturalHeight)/zoom.value;
  const clamp=(n,max)=>Math.max(size/2,Math.min(max-size/2,n));
  portrait.x=clamp(portrait.x-dx*size,img.naturalWidth);
  portrait.y=clamp(portrait.y-dy*size,img.naturalHeight);
  const ctx=preview.getContext('2d');
  ctx.fillStyle='#fffafb';ctx.fillRect(0,0,480,480);
  ctx.drawImage(img,portrait.x-size/2,portrait.y-size/2,size,size,0,0,480,480)
 }
 zoom.oninput=()=>drawPortrait();
 preview.onpointerdown=e=>{
  preview.setPointerCapture(e.pointerId);
  drag=e
 };
 preview.onlostpointercapture=()=>{drag=null};
 preview.onpointermove=e=>{
  if(!drag||drag.pointerId!==e.pointerId)return;
  drawPortrait((e.clientX-drag.clientX)/preview.clientWidth,(e.clientY-drag.clientY)/preview.clientHeight);
  drag=e
 };
 preview.onkeydown=e=>{
  const delta={ArrowLeft:[-.03,0],ArrowRight:[.03,0],ArrowUp:[0,-.03],ArrowDown:[0,.03]}[e.key];
  if(delta){e.preventDefault();drawPortrait(...delta)}
 };
 let loadId=0;
 async function loadPhoto(file,link){
  const id=++loadId;
  portrait=null;editor.hidden=true;error.textContent='';
  if(!file&&!link)return;
  if(link&&!/^https:\/\//i.test(link)){error.textContent='Нужна прямая HTTPS-ссылка на фото';return}
  const img=new Image(),url=file?URL.createObjectURL(file):link;
  try{
   if(link){img.crossOrigin='anonymous';img.referrerPolicy='no-referrer'}
   img.src=url;await img.decode();
   if(id!==loadId||!dialog.open)return;
   portrait={img,x:img.naturalWidth/2,y:img.naturalHeight/2};
   zoom.value=1;editor.hidden=false;drawPortrait()
  }catch{if(id===loadId)error.textContent=link?'Сайт не разрешает загрузку или ссылка ведёт не на фото. Выбери файл с устройства':'Не удалось открыть фото'}
  finally{if(file)URL.revokeObjectURL(url)}
 }
 fields.photo.onchange=()=>{fields.photoLink.value='';return loadPhoto(fields.photo.files[0])};
 fields.photoLink.oninput=()=>{
  fields.photo.value='';portrait=null;editor.hidden=true;
  const id=++loadId;
  setTimeout(()=>{if(id===loadId&&dialog.open)loadPhoto(null,fields.photoLink.value.trim())},400)
 };
 dialog.onclose=()=>{loadId++;form.reset();error.textContent='';portrait=null;editor.hidden=true};
 function compress(){
  if(!portrait)throw Error('Дождись предпросмотра или выбери другое фото');
  const canvas=make('canvas'),ctx=canvas.getContext('2d');
  for(const size of [480,384,288,216]){
   canvas.width=canvas.height=size;
   ctx.drawImage(preview,0,0,size,size);
   const encoded=canvas.toDataURL('image/jpeg',.82).split(',')[1];
   if(encoded?.length<=65536)return encoded
  }
  throw Error('Выбери другое фото')
 }
 async function open(book,render,film,filmId,mode='quote'){
  const question=mode==='question',mark=mode==='read',casting=mode==='casting';
  current={book,render,filmId,mode};undo.hidden=!mark;
  dialog.querySelector('h2').textContent=casting?'Книжный кастинг':film?'Как тебе экранизация?':question?'Оставить вопрос':mark?'Уже читала?':'Добавить цитату';
  const sub=dialog.querySelector('#extraBook');
  sub.hidden=!!book.options;
  sub.textContent=book.title||'';
  chooseLibraryBook(fields.castBook,book);
  sub.classList.toggle('film-pair',!!film);
  if(film){
   const source=make('div');
   source.append(make('small','Книга'),make('strong',book.title),make('span',book.author));
   sub.replaceChildren();
   if(book.covers?.[0]?.src){
    const cover=new Image();cover.src=book.covers[0].src;cover.alt='';sub.append(cover)
   }
   sub.append(source);
   if(filmId){
    const screen=make('div');
    screen.className='screen-title';
    screen.append(make('small',film.type+' · '+film.year),make('strong',film.title),make('span',film.countries?.join(' · ')));
    sub.append(screen)
   }
  }
  const cast=form.querySelector('.casting-fields');
  cast.disabled=cast.hidden=!casting;
  const picker=form.querySelector('#voteFilm');
  picker.disabled=picker.parentElement.hidden=!(film&&!filmId);
  if(!picker.disabled){
   picker.replaceChildren(new Option('Выбери экранизацию','',true,true),...book.adaptations.map(f=>
    new Option(f.title+' · '+f.type.toLowerCase()+' · '+f.year,JSON.stringify([f.title,f.type,f.year]))));
   picker.dispatchEvent(new Event('refresh'));
  }
  fields.text.disabled=fields.text.parentElement.hidden=!!film||mark||casting;
  fields.text.parentElement.firstChild.textContent=question?'Вопрос для обсуждения':'Цитата';
  fields.text.placeholder=question?'О чём хочется поговорить на встрече?':'Вставь любимый отрывок';
  fields.text.maxLength=question?500:1000;
  const set=form.querySelector('fieldset');set.disabled=set.hidden=!film;
  submit.textContent=casting?'Добавить в кастинг':film?'Вынести вердикт':question?'Отправить анонимно':mark?'Отметить прочитанной':'Сохранить цитату';
  form.querySelector(':scope > small').textContent=casting?'Фото и имя героя увидят все посетители сайта':film?'Повторное голосование заменит твой выбор':question?'Вопрос появится в списке для обсуждения без твоего имени':mark?'Под обложкой появится значок с твоим именем':'Цитата появится в карточке книги вместе с твоим именем';
  dialog.showModal();dialog.querySelector(':focus')?.blur();dialog.querySelector('.dialog-scroll').scrollTop=0;
 }
 async function request(book,body){
  if(body?.myMood){
   const session=readClubSession();
   if(!session)throw Error();
   const res=await fetch(api+'?book='+encodeURIComponent(book.book_id),{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,password:session.token})});
   if(!res.ok)throw Error();
   return res.json()
  }
  const res=await clubFetch(api+'?book='+encodeURIComponent(book.book_id),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Попробуй ещё раз');
  return data
 }
 form.onsubmit=async e=>{
  e.preventDefault();
  if(submit.disabled)return;
  const target=current;
  const verdict=form.querySelector('.verdict-options:not([disabled]) input:checked');
  const body=verdict?{verdict:verdict.value}:Object.fromEntries(new FormData(form));
  const destination=target.book.options?{book_id:fields.castBook.value}:target.book;
  if(!fields.voteFilm.disabled)body.filmId=fields.voteFilm.value;
  else if(target.filmId)body.filmId=target.filmId;

  if(target.mode==='question'){body.question=body.text;delete body.text}
  if(target.mode==='read')body.read=e.submitter!==undo;
  submit.disabled=true;error.textContent='';
  try{
   if(target.mode==='casting')body.photo=compress();
   const data=await request(destination,body);
   if(body.verdict){
    const result=data.verdictResults?.find(row=>row.filmId===body.filmId);
    if(!result?.counts[verdicts.findIndex(([id])=>id===body.verdict)])throw Error('Не удалось подтвердить вердикт. Обнови страницу и попробуй снова')
   }
   target.render(data,true,destination.book_id);
   if(body.filmId)changes?.postMessage(target.book.book_id);
   if(target===current&&dialog.open)dialog.close()
  }catch(e){if(current===target)error.textContent=e instanceof TypeError?'Нет связи с сервером':e.message}
  finally{submit.disabled=false}
 };
 async function quotes(container,book){
  container.className='quotes';
  const details=make('details'),summary=make('summary','Цитаты'),add=libraryAction('Добавить цитату'),list=make('div');
  add.type='button';add.setAttribute('aria-haspopup','dialog');add.disabled=true;
  details.append(summary,list);container.replaceChildren(details,add);
  function render(data,saved){
   summary.textContent=data.quotes.length?'Цитаты · '+data.quotes.length:'Цитаты';
   list.replaceChildren();
   const preview=!!container.closest('dialog');
   for(const q of preview?data.quotes.slice(0,3):data.quotes){
    list.append(quoteCard(q,book))
   }
   collectionLink(list,'quotes',data.quotes.length);
   if(saved){details.open=true;confirmAction(add)}
  }
  add.onclick=()=>open(book,render);
  try{
   const data=await request(book);
   render(data);add.disabled=false;
   const moods=container.closest('#detailBody,.book-feature')?.querySelector('.book-moods');
   if(moods&&container.isConnected&&!moods.refreshMood)mountMoods(moods,book,data.moods||{},request);
   const cast=container.parentElement.querySelector('.book-casting');
   if(cast)casting(cast,book,data);
   const credits=container.parentElement.querySelector('.screen-credits');
   if(credits&&book.adaptations?.length)bindVotes(credits,book,data)
  }
  catch{list.textContent='Не удалось загрузить цитаты. Обнови страницу'}
 }
 const changes=typeof BroadcastChannel==='function'?new BroadcastChannel('club-film-votes'):null;
 const views=new Map();
 function refresh(id){
  const view=views.get(id);
  if(!view)return;
  if(!view.container.isConnected){views.delete(id);return}
  view.refresh()
 }
 if(changes)changes.onmessage=e=>refresh(e.data);
 function resume(){
  if(!document.hidden)for(const id of views.keys())refresh(id)
 }
 document.addEventListener('visibilitychange',resume);
 window.addEventListener('pageshow',e=>{if(e.persisted)resume()});
 function bindVotes(container,book,initial){
  const tickets=container.querySelectorAll('.film-info');
  const controls=book.adaptations.map((film,i)=>{
   const id=JSON.stringify([film.title,film.type,film.year]);
   const button=make(tickets[i]?'div':'button');
   if(!tickets[i]){button.type='button';button.className='film-vote';button.setAttribute('aria-haspopup','dialog')}
   const name=film.type+' «'+film.title+'» · '+film.year;
   if(tickets[i]){
    button.className='film-result';
    tickets[i].append(button)
   }else{
    container.append(button);
    button.onclick=()=>open(book,render,film,id)
   }
   return {id,button,name,ticket:!!tickets[i]}
  });
  let vote;
  if(tickets.length){
   vote=libraryAction('Вынести вердикт');
   vote.type='button';vote.setAttribute('aria-haspopup','dialog');
   vote.onclick=()=>open(book,render,book.adaptations[0],controls.length===1?controls[0].id:null);
   container.append(vote)
  }
  let revision=0;
  function render(data,saved){
   revision++;
   if(vote){
    vote.disabled=!data.results.length;
    if(saved){container.querySelector('details').open=true;confirmAction(vote)}
   }
   for(const {id,button,name,ticket} of controls){
    const result=data.verdictResults?.find(r=>r.filmId===id);
    button.replaceChildren();
    button.disabled=!result;
    if(!ticket)button.append(make('span',name));
    if(!result){button.append(make('small','Голосование недоступно'));continue}
    const total=result.counts.reduce((sum,n)=>sum+n,0);
    if(total){
     const rows=make('span'),track=make('span');
     rows.className='verdict-breakdown';track.className='verdict-track';
     track.setAttribute('aria-hidden','true');
     rows.append(track);
     const order=verdicts.map((_,i)=>i).sort((a,b)=>result.counts[b]-result.counts[a]);
     for(const i of order){
      const count=result.counts[i];
      if(!count)continue;
      const line=make('span',verdicts[i][1]),segment=make('span');
      line.dataset.tone=segment.dataset.tone=verdicts[i][0];
      segment.style.flexGrow=count;
      track.append(segment);
      line.append(make('b',Math.round(100*count/total)+'%'));
      rows.append(line)
     }
     button.append(rows)
    }
    if(!ticket||!total)button.append(make('small',ticket?'Пока нет вердиктов':'Вынести вердикт'))
   }
  }
  async function reload(){
   const token=++revision;
   try{
    const data=await request(book);
    if(token===revision)render(data)
   }catch{if(token===revision&&!controls[0].button.children.length)render({results:[]})}
  }
  for(const [id,view] of views)if(!view.container.isConnected)views.delete(id);
  views.set(book.book_id,{container,refresh:reload});
  if(initial)render(initial);
  else{
   for(const {button} of controls)button.disabled=true;
   reload()
  }
 }
 function cinema(section,books){
  section.ontoggle=()=>{
   if(!section.open)return;
   section.ontoggle=null;
   const list=section.querySelector('ul');
   for(const book of books.filter(b=>b.adaptations?.length)){
    const row=make('li');
    row.append(make('strong',book.title));list.append(row);
    bindVotes(row,book)
   }
  }
 }
 function questions(book){
  const button=document.getElementById('askQuestion'),status=document.getElementById('questionStatus');
  const start=document.getElementById('startDiscussion');
  start.disabled=false;
  start.onclick=async()=>{
   start.disabled=true;status.textContent='';
   try{
    const {questions}=await request(book);
    if(!questions?.length){status.textContent='Вопросов пока нет. Оставь первый вопрос для обсуждения';return}
    window.startBookDiscussion(book,questions)
   }catch{status.textContent='Не удалось загрузить вопросы. Попробуй ещё раз'}
   finally{start.disabled=false}
  };
  button.disabled=false;
  button.onclick=()=>{
   status.textContent='';
   open(book,()=>{status.textContent='Вопрос добавлен анонимно'},null,null,'question')
  }
 }
 function readerIcon(name){
  const icon=make('span');
  icon.className='reader-icon';icon.tabIndex=0;
  icon.setAttribute('role','img');icon.setAttribute('aria-label',name);
  icon.dataset.tip=name;
  const colors={
   'Наташа':'#ffb6d2','Даша':'#c5e8df','Лена':'#ffe19b','Маша':'#d9cefa',
   'Лиза':'#c6e4ff','Юля':'#ffcead','Алиса':'var(--alice)','Маруся':'#f6d2f3',
   'Ксюша':'#bce9f2','Ксения':'#f7d8b5'
  };
  icon.style.backgroundColor=colors[name]||'var(--wash)';
  icon.innerHTML='<svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+
   '<path d="M12.5 9a4 4 0 1 1 7 0M8 19v-3a8 8 0 0 1 16 0v3M9 17q5 0 8-5 2 4 6 5a7 7 0 0 1-14 0ZM6 28q2-4 6-4m8 0q4 0 6 4"/>'+
   '</svg>';
  return icon
 }
 function castCards(entries,book,refresh){
  const groups=new Map(),wrap=make('div');
  wrap.className='cast-groups';
  for(const item of entries){
   const key=item.hero.trim().toLowerCase().replaceAll('ё','е').replace(/\s+/g,' ');
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(item)
  }
  for(const options of groups.values()){
   const hero=options[0].hero;
   const title=make('div'),add=libraryAction('Ещё вариант для героя «'+hero+'»');
   title.className='cast-group-title';
   title.append(make('strong',hero),add);
   add.onclick=()=>{
    open(book,refresh,null,null,'casting');
    fields.hero.value=hero
   };
   wrap.append(title,actorGrid(options,book))
  }
  return wrap
 }
 function actorGrid(entries,book){
  const grid=make('div');grid.className='cast-cards';
  for(const item of entries){
   const card=make('figure'),img=new Image(),caption=make('figcaption');
   img.loading='lazy';img.alt=item.actor||item.hero;
   img.src=api+'?photo='+encodeURIComponent(item.photo);
   if(item.actor)caption.append(make('strong',item.actor));
   const picture=make('div');picture.className='cast-picture';
   picture.append(img);
   if(item.name){
    const author=readerIcon(item.name);
    author.classList.add('cast-author');
    author.textContent=item.name.slice(0,1).toUpperCase();
    author.dataset.tip='Предложила '+item.name;
    author.setAttribute('aria-label',author.dataset.tip);
    picture.append(author)
   }
   const votes=make('div'),note=make('small');
   note.setAttribute('role','status');
   votes.className='cast-votes';votes.dataset.cast=item.id;votes.dataset.book=book.book_id;
   for(const reaction of ['up','down']){
    const button=make('button'),label=reaction==='up'?'Идеальное попадание':'Вижу иначе';
    button.type='button';button.dataset.reaction=reaction;
    button.setAttribute('aria-label',label+' · '+(item.actor||item.hero));
    button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 10h4v11H3zM7 11c4-3 5-6 5-9 4 0 4 3 3 7h5q2 0 1.5 3l-2 7q-.5 2-3 2H7"/></svg>';
    button.append(make('span',item[reaction]||'0'));
    button.onclick=async()=>{
     const vote={castId:item.id,reaction};
     const update=data=>{
      const next=data.casting.find(c=>c.id===item.id);
      Object.assign(item,next);
      for(const row of document.querySelectorAll('.cast-votes')){
       if(row.dataset.book!==book.book_id||row.dataset.cast!==item.id)continue;
       for(const action of row.children){
        action.querySelector('span').textContent=next[action.dataset.reaction];
        action.setAttribute('aria-pressed',String(action.dataset.reaction===reaction))
       }
      }
      note.textContent=''
     };
     if(votes.dataset.busy)return;
     votes.dataset.busy='1';
     try{update(await request(book,vote))}
     catch(e){note.textContent=e.message==='Вход отменён'?'':e.message}
     finally{delete votes.dataset.busy}
    };
    votes.append(button)
   }
   caption.append(votes,note);
   card.append(picture,caption);grid.append(card)
  }
  return grid
 }
 function casting(container,book,data){
  const details=make('details'),summary=make('summary'),list=make('div'),add=libraryAction('Добавить в кастинг');
  container.className='book-casting quotes';
  details.append(summary,list);container.replaceChildren(details,add);
  function render(value,saved){
   const entries=value.casting||[];
   summary.textContent=entries.length?'Кастинг · '+entries.length:'Кастинг';
   list.replaceChildren();
   if(entries.length)list.append(castCards(entries,book,render));
   collectionLink(list,'casting',entries.length);
   if(saved){details.open=true;confirmAction(add)}
  }
  add.type='button';add.setAttribute('aria-haspopup','dialog');add.setAttribute('aria-label','Добавить в книжный кастинг');
  add.onclick=()=>open(book,render,null,null,'casting');
  render(data)
 }
 async function readers(container,book){
  const icons=make('div'),add=make('button','Я читала');
  icons.className='reader-icons';
  icons.setAttribute('role','group');icons.setAttribute('aria-label','Прочитали');
  add.className='btn-ghost';add.type='button';add.disabled=true;add.setAttribute('aria-haspopup','dialog');
  container.replaceChildren(add,icons);
  function render(data){
   icons.replaceChildren(...data.readers.map(readerIcon));
   add.disabled=false
  }
  add.onclick=()=>open(book,render,null,null,'read');

  try{
   const data=await request(book);
   if(container.contains(icons))render(data)
  }
  catch{icons.textContent='Не удалось загрузить отметки'}
 }
 function addEntry(book,mode,refresh){
  open(book,refresh,null,null,mode)
 }
 const heartReads=new Map();
 function markHeart(button,count,liked){
  button.querySelector('span').textContent=count||'';
  button.dataset.tip=liked?'Убрать сердечко':'Нравится';
  button.setAttribute('aria-label',button.dataset.tip+' · '+count);
  button.setAttribute('aria-pressed',String(liked))
 }
 function checkHeart(button){
  const session=readClubSession(),id=button.dataset.book;
  const count=Number(button.querySelector('span').textContent);
  markHeart(button,count,false);
  if(!session||!count)return;
  if(!heartReads.has(id)){
   const pending=fetch(api+'?book='+encodeURIComponent(id),{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({member_id:session.id,password:session.token,myHearts:true})})
    .then(res=>res.ok?res.json():null).catch(()=>null);
   heartReads.set(id,pending);
   pending.finally(()=>{if(heartReads.get(id)===pending)heartReads.delete(id)})
  }
  const stamp=button.dataset.stamp;
  heartReads.get(id).then(data=>{
   if(session.token===readClubSession()?.token&&stamp===button.dataset.stamp&&data?.liked)
    markHeart(button,count,data.liked.includes(button.dataset.quote))
  })
 }
 document.addEventListener('club-session-change',()=>{
  heartReads.clear();
  document.querySelectorAll('.quote-heart').forEach(checkHeart)
 });
 function attachHeart(block,quote,book,status){
  const button=make('button');
  button.type='button';button.className='quote-heart';
  button.dataset.quote=quote.id;button.dataset.book=book.book_id;
  button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21C9 18 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-7 10-10 13Z"/></svg><span></span>';
  button.quote=quote;
  block.querySelector('.quote-signature').append(button);markHeart(button,quote.hearts,false);checkHeart(button);
  button.onclick=async()=>{
   button.disabled=true;status.textContent='';
   try{
    const data=await request(book,{heart:quote.id});
    for(const node of document.querySelectorAll('.quote-heart')){
     if(node.dataset.book!==book.book_id||node.dataset.quote!==quote.id)continue;
     node.quote.hearts=data.hearts;
     node.dataset.stamp=String(Date.now());
     markHeart(node,data.hearts,data.liked&&!!clubMember())
    }
    heartReads.delete(book.book_id)
   }catch(e){if(e.message!=='Вход отменён')status.textContent=e.message}
   finally{button.disabled=false}
  }
 }
 return {attachHeart,quotes,cinema,readers,questions,castCards,addEntry}
})();
