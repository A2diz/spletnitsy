// Shared JSON loader. Never derive identity from titles or list positions.
async function readContent(name) {
  const res = await fetch('_data/' + name + '.json', {cache:'no-cache'});
  if (!res.ok) throw Error(name + ': HTTP ' + res.status);
  return res.json();
}

function contentError(error) {
  console.error(error);
  const message = document.createElement('p');
  message.setAttribute('role','alert');
  message.textContent = 'Не удалось загрузить данные клуба. Обнови страницу';
  document.querySelector('.club-nav').after(message);
}

async function loadCatalog() {
  const [catalog, archive, ratings] = await Promise.all(
    ['books','meetings','legacy-ratings'].map(readContent)
  );
  const scores = new Map(ratings.map(r => [r.book_id,r.rating]));
  const estimates = new Map(archive.unresolved.map(r=>[r.book_id,r.estimated_number]));
  const dates = new Map(archive.unresolved.map(r => [r.book_id,r.source_date]));
  const formatDate = date => new Intl.DateTimeFormat('ru-RU',{
    timeZone:archive.timezone, day:'numeric', month:'long', year:'numeric'
  }).format(new Date(date + 'T00:00:00Z')).replace(/\s*г\.$/,'');
  for (const meeting of archive.meetings) {
    if (meeting.status !== 'past') continue;
    const label = meeting.precision === 'day' ? formatDate(meeting.date) : meeting.date_label;
    for (const id of meeting.book_ids) dates.set(id,label);
  }
  const month = new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric',timeZone:archive.timezone});
  for (const book of catalog) {
    const m=archive.meetings.find(m=>m.book_ids.includes(book.book_id));
    book.meeting_number=m?.number ?? m?.estimated_number ?? estimates.get(book.book_id);
    book.number_estimated=m?.number==null && book.meeting_number!=null;
    if(m?.precision==='day'){book.discussion_date=formatDate(m.date);if(m.status==='upcoming')book.upcomingDate=m.date}
    book.discussion_month=dates.get(book.book_id) || book.catalog_date;
    if (m?.precision==='day') {
      const label=month.format(new Date(m.date+'T00:00:00Z')).replace(/\s*г\.$/,'');
      book.discussion_month=label[0].toUpperCase()+label.slice(1);
    }
  }
  const discussed = catalog.filter(b => b.status === 'discussed' && !b.hidden_from_catalog).map(b => ({
    ...b, year:Number(b.catalog_date.slice(-4)), date:b.catalog_date,
    rating:scores.get(b.book_id) ?? null
  }));
  const current = catalog.filter(b => b.status === 'current');
  const next = archive.meetings.find(m => m.status === 'upcoming');
  const count = document.querySelector('#bookCountStat');
  if (count) count.textContent = discussed.length;
  const note = document.querySelector('.intro-note');
  if (note && current.length) {
    const {title, author, covers} = current[0];
    const cover = note.querySelector('img');
    cover.hidden = !covers?.[0]?.src;
    if (!cover.hidden) cover.src = covers[0].src;
    note.querySelector('small').textContent = next?.date ? 'Обсуждаем ' + formatDate(next.date) : 'Сейчас читаем';
    note.querySelector('b').textContent = title;
    note.querySelector('span').textContent = author;
    note.hidden = false;
  }
  const time = document.querySelector('.upcoming time');
  if (time && next) {
    time.dateTime = next.date;
    const number = document.getElementById('nextMeetingNumber');
    if(number) number.textContent = next.number == null ? '' : '№ '+next.number+' · ';
    time.textContent = formatDate(next.date)+' года';
  }
  return {current, discussed, history:discussed.map(b => ({...b,date:dates.get(b.book_id)}))};
}

function showEdition(book) {
  const block = document.querySelector('.book-feature');
  if (!block) return;
  block.dataset.edition = book.title + '|' + book.author;
  window.showBookFacts?.(book);
  const fan = block.querySelector('.cover-fan');
  fan.replaceChildren(...(book.covers || []).map(cover => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label',cover.label);
    button.setAttribute('aria-haspopup','dialog');
    const img = new Image();
    img.loading = 'lazy';
    img.alt = cover.alt;
    img.src = cover.src;
    button.append(img);
    return button;
  }));
  block.querySelector('.editions').hidden = !fan.childElementCount;
  if(fan.childElementCount>1&&'IntersectionObserver' in window&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   fan.classList.add('fan-waiting');
   const observer=new IntersectionObserver(entries=>{
    if(!entries.some(entry=>entry.isIntersecting))return;
    observer.disconnect();
    const images=Array.from(fan.querySelectorAll('img'));
    Promise.allSettled(images.map(img=>img.decode?.())).then(()=>fan.classList.remove('fan-waiting'))
   },{threshold:.2});
   observer.observe(fan)
  }
  block.querySelector('.book-blurb').replaceChildren(...(book.description || '').split('\n\n').map(text => {
    const p = document.createElement('p');
    p.textContent = text;
    return p;
  }));
  const toggle=block.querySelector('.expand-blurb');
  if(toggle){
    const text=block.querySelector('.book-blurb');
    function expand(open){
      text.classList.toggle('is-short',!open);
      toggle.setAttribute('aria-expanded',String(open));
      toggle.textContent=open?'Свернуть':'Читать дальше'
    }
    function measure(){
      if(text.classList.contains('is-short'))toggle.hidden=text.scrollHeight<=text.clientHeight+1
    }
    expand(false);
    toggle.onclick=()=>{expand(text.classList.contains('is-short'));measure()};
    measure();
    document.fonts?.ready.then(measure);
    if(window.ResizeObserver){
      toggle.observer?.disconnect();
      toggle.observer=new ResizeObserver(measure);
      toggle.observer.observe(text)
    }
  }
  for (const link of block.querySelectorAll('.book-services a')) {
    const url = book.links?.[link.dataset.tip];
    if (url) link.href = url;
    else link.remove();
  }
}

// One shared rating mark for buttons, averages and individual scores.
function ratingStar(){
  return '<svg class="rating-star" aria-hidden="true" viewBox="0 0 32 32"><path d="M14.4 4.7Q15.6.9 17 4.7L19.6 12 27 13Q30.6 13.5 27.8 16L22 20.3 23.6 27.4Q24.3 30.9 21.3 29L15.6 24.7 9.5 28.7Q6.6 30.4 7.4 27L9.1 20 3.5 15.3Q.7 12.9 4.5 12.5L11.8 11.8Z"/><path d="M12.9 14.5Q14.3 14.5 15.3 10" fill="none" stroke="white" stroke-linecap="round" stroke-width="1.7"/><path d="M25.8 1q.5 4 4 4.5-3.5.5-4 4.5-.5-4-4-4.5 3.5-.5 4-4.5" fill="currentColor" stroke="none"/></svg>';
}

// Анимируем раздел один раз, не трогая положение прокрутки и фокус.
function revealSections(selector, className = 'section-arrived') {
  if (!('IntersectionObserver' in window) || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
  const observer = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting) continue;
      target.classList.add(className);
      observer.unobserve(target);
    }
  });
  document.querySelectorAll(selector).forEach(section => observer.observe(section));
}

// Сохраняем только выбранные разделы в адресе текущей вкладки.
function rememberView(changes) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  if (url.href !== location.href) history.replaceState(history.state, '', url);
}

// Share a temporary token with open tabs on this origin, never the entered code.
const clubSessionKey='club-session-v2';
let fallbackSession=null;
function readClubSession(){
 let value;
 try{value=JSON.parse(sessionStorage.getItem(clubSessionKey))}catch{value=fallbackSession}
 return value?.token&&value.id&&value.name&&Number(value.token.split('.')[1])>Date.now()?value:null
}
const sessionChannel=typeof BroadcastChannel==='function'?new BroadcastChannel(clubSessionKey):null;
function setClubSession(value,notify=true){
 try{
  if(value)sessionStorage.setItem(clubSessionKey,JSON.stringify(value));
  else sessionStorage.removeItem(clubSessionKey);
 }catch{fallbackSession=value}
 updateClubForms();
 if(notify)sessionChannel?.postMessage({type:'change',value})
}
if(sessionChannel){
 sessionChannel.onmessage=({data})=>{
  if(data?.type==='request'){
   const value=readClubSession();
   if(value)sessionChannel.postMessage({type:'reply',value})
  }else if(data?.type==='change'||(data?.type==='reply'&&!clubMember())){
   setClubSession(data.value,false)
  }
 };
 if(!readClubSession())sessionChannel.postMessage({type:'request'})
}
function clubMember(){return readClubSession()?.id||''}
function updateClubForms(){
 document.dispatchEvent(new Event('club-session-change'))
}
async function clubFetch(url,options){
 if(options?.method!=='POST')return fetch(url,options);
 const body=JSON.parse(options.body);
 let session=readClubSession();
 for(let attempt=0;attempt<2;attempt++){
  if(!session)session=await requestClubLogin();
  if(!session)throw Error('Вход отменён');
  if(body.member_id&&body.member_id!==session.id)throw Error('Участница изменилась. Открой форму заново');
  const response=await fetch(url,{...options,signal:AbortSignal.timeout(20000),redirect:'error',
   body:JSON.stringify({...body,member_id:session.id,password:session.token})});
  if(response.status!==401||readClubSession()?.token!==session.token)return response;
  setClubSession(null);
  if(attempt)return response;
  body.member_id=session.id;
  session=null
 }
}

function collectionLink(list,kind,count){
 const [all,prompt]={
  songs:['Весь плейлист','Какая песня у тебя ассоциируется с этой книгой? '],
  quotes:['Все цитаты','К этой книге пока не добавили цитат. '],
  casting:['Весь книжный кастинг','Кто мог бы сыграть героев этой книги? ']
 }[kind];
 const link=document.createElement('a');
 link.href='books.html?tab='+kind+'#library';
 link.textContent=all+' →';
 if(count){
  link.className='all-quotes';
  list.append(link);
 }else{
  const note=document.createElement('span');
  note.className='collection-note';
  note.append(prompt,link);
  list.append(note)
 }
}

function libraryAction(label){
 const action=document.createElement('button');
 action.type='button';
 action.className='library-action';
 action.textContent='+';
 action.setAttribute('aria-label',label);
 action.setAttribute('aria-haspopup','dialog');
 action.dataset.tip=label;
 return action
}
function chooseLibraryBook(select,book){
 select.parentElement.hidden=select.disabled=!book.options;
 if(!book.options)return;
 select.replaceChildren(new Option('Выбери книгу',''),...book.options.map(b=>new Option(b.title,b.book_id)));
 select.value=book.book_id||'';
 select.dispatchEvent(new Event('refresh'))
}

function confirmAction(button,label='Сохранено'){
 if(!button||button.classList.contains('action-done'))return;
 const initial=[...button.childNodes],name=button.getAttribute('aria-label');
 button.classList.add('action-done');
 button.setAttribute('aria-label',label);
 button.dataset.tip=label;
 button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7"/></svg>';
 setTimeout(()=>{
  button.replaceChildren(...initial);
  button.classList.remove('action-done');
  button.setAttribute('aria-label',name);
  button.dataset.tip=name
 },1350)
}
function quoteCard(quote,book){
 const block=document.createElement('blockquote'),cite=document.createElement('cite');
 const copy=document.createElement('button'),status=document.createElement('span');
 copy.type='button';copy.className='copy-quote';
 copy.dataset.tip='Скопировать цитату';
 copy.setAttribute('aria-label',copy.dataset.tip);
 copy.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="3"/><path d="M15 5a2 2 0 0 0-2-2H6a3 3 0 0 0-3 3v7a2 2 0 0 0 2 2"/></svg>';
 status.setAttribute('role','status');
 status.className='copy-status';
 const text=document.createTextNode(quote.text);
 cite.textContent=quote.name||'';
 const footer=document.createElement('div');
 footer.className='quote-signature';footer.append(cite);
 block.append(copy,text,footer,status);
 if(quote.id)bookExtras.attachHeart(block,quote,book,status);
 copy.onclick=async()=>{
  status.textContent='';
  try{
   await navigator.clipboard.writeText(quote.text);
   confirmAction(copy,'Скопировано')
  }catch{
   const selection=window.getSelection(),range=document.createRange();
   range.selectNodeContents(text);
   selection.removeAllRanges();selection.addRange(range);
   status.textContent='Текст выделен. Выбери «Копировать»'
  }
 };
 return block
}
