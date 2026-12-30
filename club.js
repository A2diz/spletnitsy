let ratingEdited=false;
let currentBookKey = '', currentStarRating = 0, currentId;
const twilight={bella:'Белла',edward:'Эдвард',jacob:'Джейкоб',rosalie:'Розали',carlisle:'Карлайл',charlie:'Чарли',aro:'Аро',jessica:'Джессика',alice:'Элис',renesmee:'Ренесми'};
const characterScores=new Map();
let selectedCharacter=null;
function portrait(key){
 const img=new Image();
 img.src='images/twilight/'+key+'.png';
 img.alt='';
 img.className='portrait-'+key;
 return img
}
function renderCharacters(group,counts={}){
 if(!group)return;
 group.replaceChildren();
 for(const [key,name] of Object.entries(twilight)){
  const count=counts[key];
  if(!count)continue;
  const item=document.createElement('span');
  item.setAttribute('role','img');
  item.setAttribute('aria-label',name+' · '+count);
  const frame=document.createElement('span');
  frame.append(portrait(key));item.append(frame);
  if(count>1){
   const badge=document.createElement('b');
   badge.textContent=count;item.append(badge)
  }
  group.append(item)
 }
 group.hidden=!group.childElementCount;
 if(group.hidden)return;
 group.setAttribute('role','group');
 group.setAttribute('aria-label','Выбор персонажей из «Сумерек»');
 const moon=document.createElement('div');
 moon.className='character-moon';
 moon.innerHTML='<svg aria-hidden="true" viewBox="0 0 40 40" stroke="var(--icon-ink)" stroke-width="1.7" stroke-linejoin="round"><path fill="#d4b8ff" d="M21 5a15 15 0 1 0 14 21A16 16 0 0 1 21 5Z"/><path fill="var(--icon-gold)" d="M29 3q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8Z"/><path fill="var(--icon-pink)" d="M6 22q1 5 5 6-4 1-5 6-1-5-5-6 4-1 5-6Z"/></svg>';
 group.prepend(moon);
 const total=Object.keys(twilight).reduce((sum,key)=>sum+(counts[key]||0),0);
 const label=document.createElement('small');
 label.textContent=total+' '+({one:'голос',few:'голоса',many:'голосов'})[new Intl.PluralRules('ru').select(total)];
 group.append(label)
}
function initCharacterScale(){
 const picker=document.getElementById('characterChoices');
 for(const [key,name] of Object.entries(twilight)){
  const button=document.createElement('button');
  button.type='button';button.dataset.character=key;
  button.setAttribute('aria-pressed','false');
  const frame=document.createElement('span');
  frame.append(portrait(key));
  button.append(frame);
  button.setAttribute('aria-label',name);
  button.onclick=()=>{
   selectedCharacter=selectedCharacter===key?null:key;
   updateStarDisplay();
   if(currentStarRating||(!selectedCharacter&&clubMember()))scheduleSave('character',{character:selectedCharacter});
   else setRatingStatus('Выбери звёзды для оценки')
  };
  picker.append(button)
 }
}
const scoresURL = 'https://bkspletnitsy.netlify.app/.netlify/functions/club-scores';
function getRatingColor(r) {
  return r >= 8 ? '#ae1852' : r >= 6 ? '#b54c71' : '#8b566d';
}

const SITE_BASE = window.location.hostname.endsWith('github.io')
  ? `/${window.location.pathname.split('/').filter(Boolean)[0] || ''}`.replace(/\/$/, '')
  : '';
function escapeHtml(value = '') {
  const div = document.createElement('div');
  div.textContent = value;
  return div.innerHTML;
}

function setRatingStatus(message, isShared = false) {
  const statusEl = document.getElementById('ratingStatus');
  if (!statusEl) return;

  statusEl.textContent = message;
  statusEl.style.color = isShared ? 'var(--burgundy)' : 'var(--muted)';
  clearTimeout(setRatingStatus.timer);
  if(isShared)setRatingStatus.timer=setTimeout(()=>statusEl.textContent='',3000);
}

function updateBookFeature() {
  const block = document.querySelector('[data-edition]');
  if (block) block.classList.toggle('no-edition', block.dataset.edition !== currentBookKey);
}

async function loadCurrentBookData() {
  const titleElements = document.querySelectorAll('#currentBookTitle');
  const authorElements = document.querySelectorAll('#currentBookAuthor');
  const secondaryTitleElements = document.querySelectorAll('#currentBookTitleSecondary');
  const secondaryAuthorElements = document.querySelectorAll('#currentBookAuthorSecondary');

  const { current, discussed, history } = await loadCatalog();
  const [{title, author}, secondary] = current;
  const secondaryTitle = secondary?.title || '';
  const secondaryAuthor = secondary?.author || '';
  const newBookKey = title + '|' + author;
  const bookChanged = currentBookKey !== newBookKey;
  if (bookChanged) showEdition(current[0]);
  window.setCatalog?.(discussed);
  window.setHistory?.(history);
  window.renderBooks?.();
  window.renderHistory?.();
  if (!currentBookKey && (location.hash.startsWith('#year-') || ['#gallery','#schedule','#books'].includes(location.hash))) {
    document.getElementById(location.hash.slice(1))?.scrollIntoView({behavior:'instant'});
  }
  initStars();

  currentBookKey = newBookKey;
  currentId = current[0].book_id;
  volumeBook=current[0];
  restoreStars();
  updateBookFeature();
  const b=current[0];
  if(document.querySelector('.club-pulse'))loadPulse([...current,...discussed]);
  if(b.upcomingDate&&document.querySelector('.meeting-days')){
    const badge=document.querySelector('.meeting-days');
    const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Omsk'});
    function countdown(){
      const days=(Date.parse(b.upcomingDate)-Date.parse(calendar.format(new Date())))/86400000;
      badge.hidden=!(days>=0);
      const unit={one:'день',few:'дня',many:'дней'}[new Intl.PluralRules('ru').select(days)];
      badge.querySelector('b').textContent=days>1?days:'';
      badge.querySelector('span').textContent=days===0?'Обсуждаем сегодня':days===1?'Обсуждаем завтра':unit+' до встречи'
    }
    countdown();setInterval(countdown,60000)
  }
  titleElements.forEach(el => {
    el.textContent = title;
  });

  authorElements.forEach((el, index) => {
    el.textContent = author;
  });

  secondaryTitleElements.forEach(el => {
    el.textContent = secondaryTitle;
  });

  secondaryAuthorElements.forEach((el, index) => {
    el.textContent = secondaryAuthor;
  });

  updateStarDisplay();
  const form=document.getElementById('bookRatingForm');
  const result = await fetch(scoresURL,{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if (!result.ok) throw Error('Ratings unavailable');
  const data = await result.json();
  if (!data.scores?.[currentId]) throw Error('Unknown book');
  for(const entry of [...discussed,...history]) {
    if(entry.rating == null && data.scores[entry.book_id])entry.rating=data.scores[entry.book_id].rating;
  }
  window.renderBooks?.();
  window.renderHistory?.();
  for(const [id,score] of Object.entries(data.scores))if(score.characters)characterScores.set(id,score.characters);
  clubTotals=data.scores;
  const detail=document.querySelector('#detailBody .book-vote-totals');
  if(detail)paintBookTotals(detail.parentElement,discussed.find(b=>b.book_id===detail.dataset.id));
  showScore(data.scores[currentId]);
  if(form){

    form.hidden=!(data.open && currentId===data.book_id);
    paintComparison();
    setRatingStatus(form.hidden?'Голосование закрыто':'');
  }
}

let clubTotals={};
function paintBookTotals(root,book){
 if(!book||!(book.meeting_number>=40)&&!book.reading_totals)return;
 const data=book.reading_totals||clubTotals[book.book_id];
 if(data)renderTotals(root.querySelector('.book-vote-totals'),root.querySelector('.public-expectations'),data)
}
function renderTotals(row,forecast,data){
 if(!row)return;
 row.replaceChildren();
 for(const [label,n] of [['Оценили',data.count],['Не прочитали',data.unread],['Не дочитали',data.unfinished]]){
  const cell=document.createElement('span'),count=document.createElement('b');
  count.textContent=n??0;cell.append(count,label);row.append(cell)
 }
 paintForecast(forecast,data.predictions)
}
function paintForecast(node,scores=[]){
 node.replaceChildren();
 node.removeAttribute('aria-label');
 if(!scores.length)return;
 const avg=scores.reduce((a,b)=>a+b,0)/scores.length;
 const mean=avg.toLocaleString('ru-RU',{maximumFractionDigits:2});
 node.textContent=(node.id==='currentForecast'?'Клуб · ':'Ожидания клуба · ')+mean;
 node.setAttribute('aria-label','Средние ожидания клуба — '+mean+' из 10')
}
function showScore(data){
  const {count,rating,characters}=data;
  renderTotals(document.querySelector('#currentTotals'),document.querySelector('#currentForecast'),data);
  renderCharacters(document.getElementById('characterResults'),characters);
  if(!document.getElementById('avgRating'))return;
  document.getElementById('avgRating').textContent=rating==null?'—':Number(rating).toLocaleString('ru-RU',{maximumFractionDigits:2});
}
function initStars() {
  const box = document.getElementById('starsInput');
  if (!box || box.childElementCount) return;
  document.getElementById('bookRatingForm').addEventListener('submit', event => {
    event.preventDefault();
    queueRating();
  });
  for (let i=1; i<=10; i++) {
    const star = document.createElement('button');
    star.type = 'button';
    star.setAttribute('aria-label', i + ' из 10');
    star.innerHTML = ratingStar();
    if(i===1)star.querySelector('svg').insertAdjacentHTML('afterbegin','<defs><linearGradient id="halfStar"><stop offset="50%" stop-color="var(--icon-gold)"/><stop offset="50%" stop-color="#fff6ed"/></linearGradient></defs>');
    const valueAt=e=>{
      const rect=star.getBoundingClientRect();
      return e.clientX<rect.left+rect.width/2 ? i-.5 : i
    };
    const choose=value=>{
      const first=!currentStarRating;
      document.querySelector('#unread').hidden=true;
      ratingEdited=true;
      currentStarRating=value;
      updateStarDisplay();queueRating();
      if(first&&selectedCharacter)scheduleSave('character',{character:selectedCharacter});
      if(first&&document.querySelector('#bookRatingForm .book-moods')?.saveMood)scheduleSave('mood',document.querySelector('#bookRatingForm .book-moods'))
    };
    star.onclick=e=>{
      const value=e.detail?valueAt(e):Math.ceil(currentStarRating)===i?currentStarRating:i;
      if(value!==currentStarRating)return choose(value);
      ratingEdited=true;
      currentStarRating=0;
      updateStarDisplay();
      scheduleSave('rating',{rating:null})
    };
    star.onpointermove=e=>{if(e.pointerType==='mouse')updateStarDisplay(valueAt(e))};
    star.onkeydown=e=>{
      const delta={ArrowLeft:-.5,ArrowDown:-.5,ArrowRight:.5,ArrowUp:.5}[e.key];
      if(!delta)return;
      e.preventDefault();
      choose(Math.min(10,Math.max(.5,(currentStarRating||i)+delta)));
      box.children[Math.ceil(currentStarRating)-1]?.focus({preventScroll:true})
    };
    box.append(star);
  }
  initCharacterScale();
  box.onpointerleave = () => updateStarDisplay();
  updateStarDisplay();
}

function updateStarDisplay(preview=currentStarRating) {
  const box = document.getElementById('starsInput');
  if (!box) return;
  [...box.children].forEach((star,index)=>{
    star.classList.toggle('inactive',index>=preview);
    star.classList.toggle('half-star',index+.5===preview);
    const pressed=index+1===Math.ceil(currentStarRating);
    star.setAttribute('aria-pressed',String(pressed));
    star.setAttribute('aria-label',(pressed?currentStarRating:index+1).toLocaleString('ru-RU')+' из 10');
  });
  for(const button of document.getElementById('characterChoices').children){
    button.setAttribute('aria-pressed',String(button.dataset.character===selectedCharacter))
  }
  updateImpressions();
  document.getElementById('selectedRating').textContent = (preview ? preview.toLocaleString('ru-RU') : '—') + ' / 10';
}


// Serialize writes and coalesce repeated edits while a request is in flight.
const pending=new Map();
let saving=false,saveTimer,sessionEpoch=0;
function scheduleSave(kind,value){
 scoreRequest++;
 pending.set(kind,value);
 setRatingStatus('Сохраняем…');
 clearTimeout(saveTimer);
 saveTimer=setTimeout(flushChanges,260)
}
function queueRating(){
 if(!currentStarRating)return setRatingStatus('Выбери звёзды для оценки');
 ratingEdited=true;
 scheduleSave('rating',{rating:currentStarRating,progress:document.querySelector('#unfinished').checked?'unfinished':'finished'})
}
async function flushChanges(){
 if(saving||!pending.size)return;
 saving=true;
 const epoch=sessionEpoch;
 let error='',offerVolume=false;
 try{
  while(pending.size&&epoch===sessionEpoch){
   const [key,value]=pending.entries().next().value;
   pending.delete(key);
   const session=readClubSession()||await requestClubLogin();
   if(!session)throw Error('Вход отменён');
   if(epoch!==sessionEpoch||clubMember()!==session.id)break;
   if(key==='mood'){
    await value.saveMood();
    continue
   }
   const response=await clubFetch(scoresURL,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({book_id:currentId,member_id:session.id,...value})});
   if(epoch!==sessionEpoch)break;
   if(response.status===409)throw Error(key==='expectation'?'Ожидания можно менять до первой оценки':'Проверь статус чтения и срок голосования');
   if(!response.ok)throw Error();
   const data=await response.json();
   if(epoch!==sessionEpoch)break;
   if(key==='expectation'){
    expectations[currentId]=value.expectation;
    if(data.predictions)paintForecast(document.querySelector('#currentForecast'),data.predictions);
    if(!pending.has(key))paintComparison();
    continue
   }
   if(key==='rating'||key==='format')offerVolume=true;
   showScore(data.scores[currentId]);
   if('rating' in value)personal[currentId]=value.rating;
   if(!pending.has('rating')&&!pending.has('progress')&&key!=='character'&&key!=='format'){
    showProgress(value.progress);
    ratingEdited=false;restoreStars();paintComparison()
   }
  }
 }catch(e){
  pending.clear();
  error=e.message==='Вход отменён'?'Вход отменён':e.message.startsWith('Ожидания')||e.message.startsWith('Проверь')?e.message:'Не сохранено · повтори выбор';
  ratingEdited=false;
  const slider=document.querySelector('#prediction input');
  slider.value=expectations[currentId]||7;
  slider.oninput?.();
  if(!clubMember()){showFormat(null);showProgress(null);selectedCharacter=null}
  document.querySelector('#bookRatingForm .book-moods')?.clearDraft?.();
  restoreStars()
 }finally{
  saving=false;
  if(pending.size)flushChanges();
  else if(epoch===sessionEpoch){
   setRatingStatus(error||'✓ Сохранено',!error);
   void refreshScores(offerVolume&&!error)
  }
 }
}
function updateImpressions(){
 const meter=document.getElementById('impressionMeter');
 if(!meter)return;
 const count=[currentStarRating,document.querySelector('.reading-format [aria-pressed=true]'),selectedCharacter,document.querySelector('#bookRatingForm .reaction-list .mine')].filter(Boolean).length;
 meter.hidden=!count;
 meter.setAttribute('aria-label','Впечатления: '+count+' из 4');
 [...meter.children].forEach((dot,i)=>dot.classList.toggle('filled',i<count))
}
function showFormat(format){
 document.querySelectorAll('.reading-format button').forEach(button=>{
  button.setAttribute('aria-pressed',String(button.value===format))
 });updateImpressions()
}
document.querySelectorAll('.reading-format button').forEach(button=>{
 button.onclick=()=>{
  const format=button.getAttribute('aria-pressed')==='true'?null:button.value;
  showFormat(format);
  scheduleSave('format',{format})
 }
});
function showProgress(progress){
 const button=document.querySelector('#unread');
 if(!button)return;
 button.setAttribute('aria-pressed',String(progress==='unread'));
 button.hidden=!!personal[currentId];
 document.querySelector('#unfinished').checked=progress==='unfinished'
}
document.querySelector('#unfinished')?.addEventListener('change',function(){
 if(currentStarRating)queueRating();
 else setRatingStatus(this.checked?'Выбери звёзды для оценки':'')
});
document.querySelector('#unread')?.addEventListener('click',function(){
 if(currentStarRating)return setRatingStatus('Сначала убери оценку');
 const progress=this.getAttribute('aria-pressed')==='true'?null:'unread';
 showProgress(progress);scheduleSave('progress',{progress})
});
let personal={},expectations={},lockedPredictions=[],scoreRequest=0;
function restoreStars(){
  if(!currentId||!document.getElementById('bookRatingForm'))return;
  if(!ratingEdited)currentStarRating=personal[currentId]||0;
  document.querySelector('#unread').hidden=!!currentStarRating;
  document.getElementById('rateTitle').textContent=personal[currentId]?'Оценка':'Поставить оценку';
  updateStarDisplay()
}
function paintScores(){
  paintComparison();
  for(const node of document.querySelectorAll('.own-score')){
    const score=personal[node.dataset.score];
    node.hidden=!Number.isFinite(score);
    node.replaceChildren();
    if(node.hidden)continue;
    node.dataset.tip='Личная оценка · '+score.toLocaleString('ru-RU')+' из 10';
    node.setAttribute('aria-label',node.dataset.tip);
    node.tabIndex=0;
    node.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v18l-7-4-7 4Z" fill="var(--icon-pink)"/><path d="m12 6 1.4 2.8 3 .5-2.2 2.1.5 3-2.7-1.5-2.7 1.5.5-3-2.2-2.1 3-.5Z" fill="var(--paper)"/></svg>';
    node.append(score.toLocaleString('ru-RU'))
  }
}
let volumeBook;
function renderReadingContribution(data,offer=false){
 const link=document.querySelector('#bookVolume'),dialog=document.querySelector('#volumeDialog');
 if(!link)return;
 const {format,reading}=data;
 link.hidden=!(volumeBook&&data.mine?.[currentId]&&data.progress==='finished'&&format);
 if(link.hidden){
  link.onclick=null;
  if(dialog.open)dialog.close();
  return
 }
 const audio=format==='audio',member=clubMember();
 const label={print:'Бумажное издание',ebook:'Электронная книга',audio:'Аудиокнига'}[format];
 const amount=reading?.volume??(audio?volumeBook.audio_minutes:volumeBook.print_pages);
 const units=audio?[Math.floor(amount/60)+' ч',amount%60?amount%60+' мин':''].join(' ').trim():amount+' стр.';
 link.textContent=reading?'Начитали · '+units+' · Изменить':'+ В «Начитали»';
 link.onclick=()=>{
  if(pending.size||saving||member!==clubMember()||dialog.open)return;
  const form=dialog.querySelector('form'),{pages,hours,minutes}=form.elements;
  const error=form.querySelector('[role=alert]'),save=form.querySelector('[type=submit]');
  error.textContent='';
  dialog.querySelector('#volumeBook').textContent='«'+volumeBook.title+'» · '+label;
  dialog.querySelector('#volumePrompt').textContent=audio?'Сколько длилась твоя книга?':'Сколько страниц было в твоём издании?';
  form.dataset.unit=audio?'time':'pages';
  pages.disabled=pages.parentElement.hidden=audio;
  hours.disabled=minutes.disabled=form.querySelector('.audio-volume').hidden=!audio;
  pages.value=audio?'':amount||'';
  hours.value=audio&&amount?Math.floor(amount/60):0;
  minutes.value=audio&&amount?amount%60:0;
  const today=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',timeZone:'Asia/Omsk'}).format(Date.now());
  form.querySelector('small').textContent=today<'2027-01'?'Учтём в январе 2027 года':reading?'Заменим прежнюю запись в счётчике':'Если уже добавила вручную, просто закрой окно';
  save.textContent=reading?'Обновить в «Начитали»':'Добавить в «Начитали»';
  dialog.querySelector('.dialog-close').onclick=()=>dialog.close();
  form.onsubmit=async event=>{
   event.preventDefault();
   const volume=audio?60*Number(hours.value)+Number(minutes.value):Number(pages.value);
   if(!volume||volume>99999){error.textContent=audio?'Проверь длительность записи':'Проверь количество страниц';return}
   if(member!==clubMember()||save.disabled)return;
   save.disabled=true;error.textContent='';
   try{
    const response=await clubFetch(scoresURL,{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({book_id:currentId,member_id:member,format,volume})});
    if(!response.ok)throw Error();
    const result=await response.json();
    if(!result.reading)throw Error();
    if(member!==clubMember())return;
    if(dialog.open)dialog.close();
    renderReadingContribution({...data,reading:result.reading});
    setRatingStatus('✓ Объём сохранён',true)
   }catch{
    error.textContent='Не удалось обновить счётчик. Попробуй ещё раз';
    if(!dialog.open&&member===clubMember())setRatingStatus(error.textContent)
   }finally{save.disabled=false}
  };
  dialog.showModal();dialog.querySelector(':focus')?.blur()
 };
 if(offer&&!reading)link.click()
}
async function refreshScores(offer=false){
  const session=readClubSession(),version=++scoreRequest;
  if(!session||!document.getElementById('bookRatingForm')||saving||pending.size)return;
  try{
    const res=await fetch(scoresURL,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({mine:true,member_id:session.id,password:session.token})});
    if(!res.ok)return;
    const data=await res.json();
    if(version===scoreRequest&&session.token===readClubSession()?.token){personal=data.mine||{};expectations=data.expectations||{};lockedPredictions=data.locked||[];if(!saving&&!pending.size){showProgress(data.progress);showFormat(data.format);selectedCharacter=data.character||null;renderReadingContribution(data,offer)}paintScores();restoreStars()}
  }catch{}
}
let previousMember=clubMember();
document.addEventListener('club-session-change',()=>{
  if(previousMember!==clubMember()){
    if(previousMember){
      sessionEpoch++;pending.clear();showFormat(null);renderReadingContribution({});setRatingStatus('');
      ratingEdited=false;selectedCharacter=null;
      document.querySelector('#bookRatingForm .book-moods')?.clearDraft?.();
      const picker=document.getElementById('prediction');
      if(picker){picker.open=false;picker.querySelector('[role=status]').textContent=''}
    }
    previousMember=clubMember();
    personal={};expectations={};lockedPredictions=[];if(!clubMember())showProgress(null);paintScores();restoreStars()
  }
  refreshScores()
});
loadCurrentBookData().then(()=>refreshScores()).catch(error=>{
  if(!currentId)return contentError(error);
  setRatingStatus('Сервис оценок временно недоступен. Обнови страницу позже');
});

function paintComparison(){
 const picker=document.getElementById('prediction');
 if(!picker)return;
 const score=n=>n.toLocaleString('ru-RU');
 const before=expectations[currentId];
 const closed=document.getElementById('bookRatingForm').hidden;
 const locked=!!personal[currentId]||lockedPredictions.includes(currentId);
 const state=locked?'locked':closed?'closed':before?'saved':'open';
 if(picker.dataset.state!==state){
  picker.dataset.state=state;
  if(state!=='saved')picker.open=true;
  picker.querySelector('input').value=before||7
 }
 picker.querySelector('.before-controls').hidden=closed||locked;
 const slider=picker.querySelector('input'),note=picker.querySelector('[role=status]');
 const comparing=!!(before&&personal[currentId]);
 picker.querySelector('summary span').textContent=comparing?'До и после':'Мои ожидания';
 const output=picker.querySelector('output');
 output.hidden=comparing||(!before&&(closed||locked));
 note.textContent=before?'':locked?'Ожидания можно было записать до первой оценки книги':closed?'Приём оценок закрыт':'';
 if(!picker.open)slider.value=before||7;
 const rounded=()=>Math.round(+slider.value*2)/2;
 slider.oninput=()=>{
  output.textContent=output.hidden?'':score(rounded())+' / 10';
  slider.setAttribute('aria-valuetext',score(rounded())+' из 10')
 };
 slider.onkeydown=e=>{
  const delta={ArrowLeft:-.5,ArrowRight:.5,ArrowUp:.5,ArrowDown:-.5}[e.key];
  if(delta){e.preventDefault();slider.value=rounded()+delta;slider.oninput();slider.onchange()}
 };
 slider.oninput();
 slider.onchange=()=>scheduleSave('expectation',{expectation:rounded()});
 for(const block of document.querySelectorAll('.comparison')){
  const id=block.dataset.id||currentId,a=expectations[id],b=personal[id];
  block.hidden=!(a&&b);
  block.replaceChildren();
  if(block.hidden)continue;
  const delta=b-a;
  for(const label of ['Ждала '+score(a),'→','Поставила '+score(b),delta?(delta>0?'+':'')+score(delta):'Точно в цель']){
   const item=document.createElement('span');item.textContent=label;block.append(item)
  }
 }
}

const impressions={
 love:['Влюбилась','#ffb9cf','hearts','smile'],laugh:['Хохотала','#ffdb78','happy','laugh'],
 warm:['На душе тепло','#ffd6ab','happy','smile'],wow:['Вот это да!','#ffe584','wide','o'],
 cry:['До слёз','#c9ddfa','shut','sad'],fear:['Было страшно','#d6c7f5','wide','o'],
 think:['Задумалась','#bce3d6','side','flat'],angry:['Разозлилась','#ffad9d','angry','sad'],
 sleep:['Клонило в сон','#dfd1fa','shut','o'],meh:['Не зацепило','#e8d9bf','flat','flat'],
 confused:['Запуталась','#f0cdf3','side','wavy'],broken:['Сердце вдребезги','#f5b5c3','shut','wavy'],
 inspired:['Вдохновилась','#ffe197','stars','smile'],tense:['В напряжении','#ffc39c','wide','wavy'],
 disgust:['Не по себе','#c3db9c','flat','wavy'],relief:['Выдохнула','#b9e8e4','shut','smile']
};
function moodFace(key){
 const [,color,eyes,mouth]=impressions[key];
 const eye={happy:'M-2 0q2-4 4 0',shut:'M-2 0q2 3 4 0',flat:'M-2 0h4',angry:'M-2-2 2 0v1',wide:'M0-2a2 2 0 1 1-.01 0',side:'M1-1v2',hearts:'M0 3C-7-2-2-5 0-2 2-5 7-2 0 3Z',stars:'M0-4 1-1 4 0 1 1 0 4-1 1-4 0-1-1Z'}[eyes];
 const lips={smile:'M12 20q4 5 8 0',sad:'M12 23q4-5 8 0',laugh:'M10 19h12q-6 12-12 0Z',o:'M16 19a2 2.5 0 1 1-.01 0',flat:'M13 21h6',wavy:'M11 22q2-4 5-1t5-1'}[mouth];
 const accents={
  cry:'<path d="M8 16q-6 8 0 8t0-8Z" fill="#86cafa"/>',
  laugh:'<path d="M7 15q-6 5-2 6t2-6ZM25 15q6 5 2 6t-2-6Z" fill="#99dfff"/>',
  broken:'<path d="m17 3-3 4 4 1-3 3" stroke="#ad305b"/>',
  sleep:'<path d="M22 4h6l-6 6h6" stroke-width="3" stroke="white"/><path d="M22 4h6l-6 6h6"/>',
  confused:'<path d="M21 5c1-5 9-2 4 2l-1 1m0 2v.2"/>',
  tense:'<path d="M25 5q-5 7 0 7t0-7Z" fill="#acdeff"/>',
  fear:'<path d="m8 9 4-2m8 0 4 2"/>',
  inspired:'<path d="m25 2 1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="#fff"/>',
  angry:'<path d="M14 6q2 0 2 2 0-2 2-2" stroke="#b84249"/>',
  think:'<path d="M20 28q-4 0-4-3h4l3-4q3-1 2 2l-2 4z" fill="#fff2d6"/>'
 };
 const fill={hearts:'#f46592',stars:'#fff',wide:'var(--icon-ink)',side:'var(--icon-ink)'}[eyes]||'none';
 return '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13.5" fill="'+color+'"/>'+
 '<path d="M6 17a12 12 0 0 0 20 7Q13 33 6 17" fill="#94264c" opacity=".14" stroke="none"/>'+
 '<path d="M8 9q2-3 6-3" stroke="#fff" opacity=".68" stroke-width="2.2"/>'+
 '<path d="M7 17h3m12 0h3" stroke="#ec7195" opacity=".62" stroke-width="2.8"/>'+
 [11,21].map(x=>'<path transform="translate('+x+' 13) scale('+(x===21&&eyes==='angry'?-1:1)+' 1)" d="'+eye+'" fill="'+fill+'"/>').join('')+
 '<path d="'+lips+'" fill="'+(['laugh','o'].includes(mouth)?'var(--icon-ink)':'none')+'"/>'+(accents[key]||'')+'</svg>'
}
function bindReaction(node,key){
 const face=document.createElement('b');
 face.className='reaction-face';
 face.innerHTML=moodFace(key);
 node.append(face);
 const play=()=>{
  if(matchMedia('(prefers-reduced-motion: reduce)').matches||node.querySelector('img'))return;
  const image=new Image();
  image.alt='';
  image.onload=()=>{
   node.classList.add('playing');
   setTimeout(()=>{
    node.classList.remove('playing');
    setTimeout(()=>image.remove(),140)
   },1200)
  };
  image.onerror=()=>image.remove();
  face.append(image);
  image.src='images/reactions/'+key+'.gif'
 };
 node.onpointerenter=play;
 node.onfocus=play;
 node.addEventListener('click',play)
}
function mountMoods(root,book,totals,request){
 root.innerHTML='<details><summary><b class="reaction-action"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Добавить реакцию</span></b><span class="reaction-list"></span></summary><div class="mood-grid"></div></details><small role="status"></small>';
 const combined=!!root.closest('#bookRatingForm');
 const panel=root.querySelector('details'),strip=root.querySelector('.reaction-list'),grid=root.querySelector('.mood-grid'),status=root.querySelector('small');
 let mine=null,busy=false,version=0,draft;
 function selection(){
  const value=draft===undefined?mine:draft;
  return Array.isArray(value)?value:value?[value]:[]
 }
 grid.insertAdjacentHTML('beforebegin','<div class="mood-hint">Выбери до двух эмоций</div>');
 if(combined){
  panel.open=false;
  root.clearDraft=()=>{draft=undefined;draw()};
  root.saveMood=async()=>{
   if(draft===undefined)return;
   const mood=draft,member_id=clubMember();
   if(!member_id)throw Error();
   const data=await request(book,{mood,member_id});
   if(!data.moods||member_id!==clubMember())throw Error();
   version++;mine=data.mine;totals=data.moods;if(draft===mood)draft=undefined;draw();
   return mood.length?'эмоции':'эмоции убраны'
  }
 }
 function draw(){
  strip.replaceChildren();
  const chosen=selection();
  const popular=Object.keys(totals).sort((a,b)=>totals[b]-totals[a]);
  const preview=chosen.length?chosen:popular.slice(0,3);
  const action=panel.querySelector('.reaction-action');
  const label=chosen.length?'Изменить реакцию':'Добавить реакцию';
  action.querySelector('span').hidden=!!preview.length;
  panel.querySelector('summary').setAttribute('aria-label',label);
  if(preview.length)action.dataset.tip=label;else delete action.dataset.tip;
  for(const key of preview){
   const badge=document.createElement('span');
   bindReaction(badge,key);
   if(totals[key]>1)badge.append(String(totals[key]));
   badge.dataset.tip=impressions[key][0];badge.setAttribute('aria-label',badge.dataset.tip);
   badge.classList.toggle('mine',chosen.includes(key));strip.append(badge)
  }
  if(combined)updateImpressions();
  for(const button of grid.children){
   button.setAttribute('aria-pressed',String(chosen.includes(button.value)));
   button.dataset.tip=impressions[button.value][0]+(totals[button.value]>1?' · '+totals[button.value]:'')
  }
 }
 for(const [key,[label]] of Object.entries(impressions)){
  const button=document.createElement('button');button.type='button';button.value=key;
  bindReaction(button,key);
  button.dataset.tip=label;button.setAttribute('aria-label',label);
  button.onclick=async()=>{
   if(busy||button.form?.dataset.busy)return;
   const selected=selection();
   status.textContent='';
   if(selected.length>=2&&!selected.includes(key)){status.textContent='Сними одну эмоцию, чтобы выбрать другую';return}
   const mood=selected.includes(key)?selected.filter(v=>v!==key):[...selected,key];
   if(combined){
    draft=mood;draw();
    if(currentStarRating||selected.includes(key))scheduleSave('mood',root);
    else setRatingStatus('Выбери звёзды для оценки');
    return
   }
   busy=true;
   try{
    const data=await request(book,{mood});
    if(!data.moods)throw Error('Не удалось сохранить впечатление');
    version++;mine=clubMember()?data.mine:null;totals=data.moods;draw();panel.open=mood.length<2
   }catch(e){if(e.message!=='Вход отменён')status.textContent=e.message}
   finally{busy=false}
  };
  grid.append(button)
 }
 root.refreshMood=async()=>{
  const token=++version;
  mine=null;draw();
  if(!clubMember()||busy)return;
  try{
   const data=await request(book,{myMood:true,member_id:clubMember()});
   if(token===version&&data.moods){mine=data.mine;totals=data.moods;draw()}
  }catch{}
 };
 root.refreshMood()
}
document.addEventListener('club-session-change',()=>document.querySelectorAll('.book-moods').forEach(el=>el.refreshMood?.()));

async function loadPulse(books){
 const root=document.querySelector('.club-pulse');
 const base=['localhost','127.0.0.1','[::1]'].includes(location.hostname)?'/api/':'https://bkspletnitsy.netlify.app/.netlify/functions/';
 const get=async path=>{
  const response=await fetch(base+path,{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error();
  return response.json()
 };
 const byId=new Map(books.map(b=>[b.book_id,b]));
 const events=[],quotes=[],archive=[];
 const collection=async kind=>{
  const data=await get(kind==='songs'?'book-songs?songs=all':'book-extras?quotes=all');
  for(const group of data.groups){
   const b=byId.get(group.id);
   if(!b)continue;
   for(const entry of group[kind]){
    const link='books.html?tab='+kind+'&book='+encodeURIComponent(group.id)+'#library';
    if(kind==='quotes')quotes.push({...entry,book:b,link});
    (entry.added?events:archive).push({added:entry.added,link,kind,
      action:kind==='songs'?'Новая песня':'Новая цитата',
      title:[entry.name,kind==='songs'?entry.artist+' — '+entry.title:'','«'+b.title+'»'].filter(Boolean).join(' · ')})
   }
  }
 };
 const bingo=async()=>{
  const [challenges,tasks]=await Promise.all(['challenges','challenge-tasks'].map(readContent));
  const game=challenges.filter(c=>c.challenge_type==='bingo'&&c.rules.public_results&&c.status==='active').sort((a,b)=>b.year-a.year)[0];
  if(!game)return;
  const data=await get('bingo?challenge='+encodeURIComponent(game.challenge_id));
  for(const item of data.activity||[]){
   const task=tasks.find(t=>t.task_id===item.task);
   if(task)events.push({added:item.added,kind:'bingo',link:'challenges.html?tab=bingo',action:'Задание выполнено',title:item.name+' · Бинго · '+task.title})
  }
 };
 const results=await Promise.allSettled([collection('quotes'),collection('songs'),bingo()]);
 const daily=root.querySelector('#dailyQuote'),news=root.querySelector('#clubNews');
 const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Omsk'});
 function pick(){
  if(!quotes.length)return;
  const day=calendar.format(new Date());
  // Stable daily draw independent of collection order.
  let best=-1,choice;
  const older=quotes.filter(q=>!q.added||calendar.format(q.added)<day);
  for(const q of older.length?older:quotes){
   let seed=2166136261;
   for(const char of day+q.book.book_id+q.id)seed=Math.imul(seed^char.charCodeAt(0),16777619)>>>0;
   if(seed>best){best=seed;choice=q}
  }
  daily.querySelector('blockquote').textContent=choice.text;
  const source=daily.querySelector('a');
  source.href=choice.link;source.textContent=choice.book.author+' · «'+choice.book.title+'» →';
  daily.hidden=false
 }
 pick();
 let day=calendar.format(new Date());
 setInterval(()=>{const today=calendar.format(new Date());if(today!==day){day=today;pick()}},60000);
 const symbols={
  quotes:'<path d="M10 5Q3 6 3 14v5h7v-7H7q0-3 3-4Zm11 0q-7 1-7 9v5h7v-7h-3q0-3 3-4Z" fill="var(--icon-pink)"/>',
  songs:'<path d="M8 17V6l12-3v12M8 10l12-3"/><g fill="#c6afea"><ellipse cx="5" cy="18" rx="3" ry="2.5"/><ellipse cx="17" cy="16" rx="3" ry="2.5"/></g>',
  bingo:'<rect x="3" y="3" width="18" height="18" rx="5" fill="#bce3d6"/><path d="m7 12 4 4 6-8"/>'
 };
 const list=news.querySelector('ul');
 if(!events.length&&archive.length){
  const tag=document.createElement('small');tag.textContent='Из коллекции';
  list.before(tag);
  const picked=new Set();
  for(const item of archive.sort((a,b)=>a.kind===b.kind?0:a.kind==='songs'?-1:1)){
   if(picked.has(item.link))continue;
   events.push(item);picked.add(item.link);
   if(events.length===3)break
  }
 }
 for(const event of events.sort((a,b)=>b.added-a.added).slice(0,4)){
  const li=document.createElement('li'),a=document.createElement('a');
  a.href=event.link;
  a.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+symbols[event.kind]+'</svg><strong></strong><span></span>';
  a.querySelector('strong').textContent=event.action;
  a.querySelector('span').textContent=event.title;
  li.append(a);list.append(li)
 }
 if(!events.length){
  const li=document.createElement('li'),a=document.createElement('a');
  a.href='books.html?tab=quotes#library';
  a.textContent='Здесь появятся новые цитаты, песни и выполненные задания бинго';
  li.append(a);list.append(li)
 }
 news.hidden=results.every(r=>r.status==='rejected');
 root.hidden=news.hidden&&daily.hidden;
 revealSections(".club-pulse .section-tag, .pulse-grid article:not([hidden])","in-view")
}
