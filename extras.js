const bookExtras=(()=>{
 const local=['127.0.0.1','localhost','[::1]'].includes(location.hostname);
 const api=local?'/api/book-extras':'https://bkspletnitsy.netlify.app/.netlify/functions/book-extras';
 const make=(tag,value='')=>{const el=document.createElement(tag);el.textContent=value;return el};
 const dialog=make('dialog');
 dialog.id='extraDialog';dialog.setAttribute('aria-labelledby','extraTitle');
 dialog.innerHTML=`<div class="dialog-scroll">
  <button type="button" class="detail-close" aria-label="Закрыть окно">×</button>
  <h2 id="extraTitle"></h2><div id="extraBook"></div>
  <form autocomplete="off">
   <label>Цитата<textarea name="text" maxlength="1000" required placeholder="Вставь любимый отрывок"></textarea></label>
   <label hidden>Экранизация<select id="voteFilm" disabled required></select></label>
   <fieldset><legend>Твой выбор</legend>
    <label><input required type="radio" name="choice" value="book"><span><small>Книга</small><strong></strong><span></span></span></label>
    <label><input required type="radio" name="choice" value="film"><span><small>Экранизация</small><strong></strong><span></span></span></label>
   </fieldset>
   <div class="rating-fields">
    <label>Имя<select name="member_id" required><option disabled selected value="">Выбери имя</option></select></label>
    <label>Пароль<input required name="password" type="password" maxlength="4" minlength="4" placeholder="4 символа" autocomplete="off"></label>
   </div>
   <small></small><div role="alert"></div><button type="submit"></button>
  </form></div>`;
 document.body.append(dialog);
 const form=dialog.querySelector('form'),submit=form.querySelector('[type=submit]'),fields=form.elements;
 const error=form.querySelector('[role=alert]');
 let current;
 dialog.querySelector('.detail-close').onclick=()=>dialog.close();
 dialog.onclose=()=>{form.reset();error.textContent=''};
 async function open(book,render,film,filmId){
  current={book,render,filmId};
  dialog.querySelector('h2').textContent=film?'Что понравилось больше?':'Добавить цитату';
  const sub=dialog.querySelector('#extraBook');
  sub.hidden=!!film;sub.textContent=film?'':book.title;
  const bookLabel=fields.choice[0].nextElementSibling,filmLabel=fields.choice[1].nextElementSibling;
  bookLabel.children[1].textContent=book.title;
  bookLabel.children[2].textContent=book.author;
  function showFilm(item){
   filmLabel.children[0].textContent=item?item.type+' · '+item.year:'Экранизация';
   filmLabel.children[1].textContent=item?.title||'Выбери экранизацию выше';
   filmLabel.children[2].textContent=item?.original_title!==item?.title?item.original_title||'':'';
  }
  showFilm(filmId?film:null);
  const picker=form.querySelector('#voteFilm');
  picker.disabled=picker.parentElement.hidden=!(film&&!filmId);
  if(!picker.disabled){
   picker.onchange=()=>showFilm(book.adaptations[picker.selectedIndex-1]);
   picker.replaceChildren(new Option('Выбери экранизацию','',true,true),...book.adaptations.map(f=>
    new Option(f.type+' «'+f.title+'» · '+f.year,JSON.stringify([f.title,f.type,f.year]))));
   picker.dispatchEvent(new Event('refresh'));
  }
  fields.text.disabled=fields.text.parentElement.hidden=!!film;
  const set=form.querySelector('fieldset');set.disabled=set.hidden=!film;
  submit.textContent=film?'Проголосовать':'Сохранить цитату';
  form.querySelector(':scope > small').textContent=film?'Повторное голосование заменит твой выбор':'Цитата появится в карточке книги вместе с твоим именем';
  dialog.showModal();dialog.querySelector(':focus')?.blur();dialog.querySelector('.dialog-scroll').scrollTop=0;
  if(fields.member_id.options.length===1){
   try{
    const members=await readContent('members');
    if(fields.member_id.options.length===1)for(const m of members)if(m.is_active!==false)fields.member_id.add(new Option(m.display_name,m.member_id))
   }catch{error.textContent='Не удалось загрузить список участниц'}
  }
 }
 async function request(book,body){
  const res=await fetch(api+'?book='+encodeURIComponent(book.book_id),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Попробуй ещё раз');
  return data
 }
 form.onsubmit=async e=>{
  e.preventDefault();
  if(submit.disabled)return;
  const target=current,body=Object.fromEntries(new FormData(form));
  if(!fields.voteFilm.disabled)body.filmId=fields.voteFilm.value;
  else if(target.filmId)body.filmId=target.filmId;
  fields.password.value='';submit.disabled=true;error.textContent='';
  try{
   const data=await request(target.book,body);
   target.render(data,true);
   if(body.filmId)changes?.postMessage(target.book.book_id);
   if(target===current&&dialog.open)dialog.close()
  }catch(e){if(current===target)error.textContent=e instanceof TypeError?'Нет связи с сервером':e.message}
  finally{submit.disabled=false}
 };
 async function quotes(container,book){
  container.className='quotes';
  const details=make('details'),summary=make('summary','Цитаты'),add=make('button','+ Добавить цитату'),list=make('div');
  add.type='button';add.setAttribute('aria-haspopup','dialog');add.disabled=true;
  details.append(summary,list);container.replaceChildren(details,add);
  function render(data,saved){
   summary.textContent='Цитаты · '+data.quotes.length;
   list.replaceChildren();
   if(!data.quotes.length)list.textContent='Здесь появятся любимые строки из книги';
   for(const q of data.quotes){
    const block=make('blockquote',q.text);
    block.append(make('cite',q.name));list.append(block)
   }
   if(saved){details.open=true;list.scrollTop=0}
  }
  add.onclick=()=>open(book,render);
  try{
   const data=await request(book);
   render(data);add.disabled=false;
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
   vote=make('button','Проголосовать');
   vote.type='button';vote.setAttribute('aria-haspopup','dialog');
   vote.onclick=()=>open(book,render,book.adaptations[0],controls.length===1?controls[0].id:null);
   container.append(vote)
  }
  let revision=0;
  function render(data,saved){
   revision++;
   if(vote){
    vote.disabled=!data.results.length;
    if(saved)container.querySelector('details').open=true
   }
   for(const {id,button,name,ticket} of controls){
    const result=data.results.find(r=>r.filmId===id);
    button.replaceChildren();
    button.disabled=!result;
    if(!ticket)button.append(make('span',name));
    if(!result){button.append(make('small','Голосование недоступно'));continue}
    const total=result.book+result.film;
    if(total){
     const bar=make('i');
     bar.className='vote-scale';
     bar.style.setProperty('--share',100*result.book/total+'%');
     bar.dataset.tip='Книга и экранизация';
     const outcome=result.book===result.film?'Поровну':result.book>result.film?'Лидирует книга':'Лидирует экранизация';
     bar.setAttribute('role','img');
     bar.setAttribute('aria-label',outcome);
     if(ticket)bar.tabIndex=0;
     else button.setAttribute('aria-label',[name,outcome,'Проголосовать'].join('. '));
     button.append(bar)
    }
    if(ticket){
     if(!total)button.append(make('small','Пока нет голосов'));
     continue
    }
    const label=total?'Проголосовать':'Отдать первый голос';
    button.append(make('small',label));
    if(!total)button.setAttribute('aria-label',name+'. '+label)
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
 return {quotes,cinema}
})();
