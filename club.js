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
   if(button.form.dataset.busy)return;
   selectedCharacter=selectedCharacter===key?null:key;
   updateStarDisplay()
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
  statusEl.style.color = isShared ? 'var(--rose)' : '#7a6a72';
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
  updateBookFeature();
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
  showScore(data.scores[currentId]);
  if(form){

    form.hidden=!(data.open && currentId===data.book_id);
    setRatingStatus(form.hidden?'Голосование закрыто':scoresURL==='/api/club-scores'?'Оценка сохранится только на этом компьютере':'',false);
  }
}

function showScore({count,rating,characters}){
  renderCharacters(document.getElementById('characterResults'),characters);
  if(!document.getElementById('avgRating'))return;
  const plural=new Intl.PluralRules('ru').select(count);
  document.getElementById('voteCount').textContent=count ? count+' '+({one:'оценка',few:'оценки',many:'оценок'})[plural] : 'Оценок пока нет';
  document.getElementById('avgRating').textContent=rating==null?'—':Number(rating).toLocaleString('ru-RU',{maximumFractionDigits:2});
}
function initStars() {
  const box = document.getElementById('starsInput');
  if (!box || box.childElementCount) return;
  document.getElementById('bookRatingForm').addEventListener('submit', event => {
    event.preventDefault();
    submitRating();
  });
  for (let i=1; i<=10; i++) {
    const star = document.createElement('button');
    star.type = 'button';
    star.setAttribute('aria-label', i + ' из 10');
    star.innerHTML = ratingStar();
    star.onclick = () => { if(star.form.dataset.busy)return; currentStarRating = currentStarRating===i?0:i; updateStarDisplay(); };
    star.onpointerenter = e => { if(e.pointerType==='mouse') updateStarDisplay(i); };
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
    star.setAttribute('aria-pressed',String(index+1===currentStarRating));
  });
  for(const button of document.getElementById('characterChoices').children){
    button.setAttribute('aria-pressed',String(button.dataset.character===selectedCharacter))
  }
  document.getElementById('selectedRating').textContent = (preview || '—') + ' / 10';
}


async function submitRating(remove=false){

  const form=document.getElementById('bookRatingForm');
  if(form.hidden || form.dataset.busy)return;

  if(!remove&&!currentStarRating&&!selectedCharacter)return setRatingStatus('Выбери оценку или персонажа');
  if(remove&&!confirm(remove==='character'?'Убрать выбранного персонажа?':'Удалить свою оценку?'))return;
  form.dataset.busy='1';
  const payload={book_id:currentId};
  if(remove)payload[remove]=null;
  else {
    if(currentStarRating)payload.rating=currentStarRating;
    if(selectedCharacter)payload.character=selectedCharacter;
  }
  const body=JSON.stringify(payload);

  setRatingStatus('Сохраняем…');
  try {
    const response=await clubFetch(scoresURL,{method:'POST',headers:{'Content-Type':'application/json'},body});
    if(response.status===400){
      setRatingStatus('Сервер отклонил оценку. Обнови страницу и попробуй ещё раз');
      return;
    }
    if(response.status===401)return setRatingStatus('Проверь имя и пароль');
    if(response.status===429)return setRatingStatus('Много попыток. Попробуй через пять минут');
    if(response.status===409)return setRatingStatus('Обнови страницу и проверь срок голосования');
    if(!response.ok)throw Error();
    showScore((await response.json()).scores[currentId]);
    if(remove!=='rating')selectedCharacter=null;
    if(remove!=='character')currentStarRating=0;
    updateStarDisplay();
    const details=[];
    if(payload.rating)details.push(payload.rating+' из 10');
    if(payload.character)details.push('выбор персонажа');
    const saved=(scoresURL==='/api/club-scores'?'Сохранено на этом компьютере':'Сохранено')+' · '+details.join(' и ');
    setRatingStatus(remove==='character'?'Персонаж убран':remove?'Оценка удалена':saved,true);
  }catch(e){setRatingStatus(e.message==='Вход отменён'?'':'Не удалось подтвердить сохранение. Проверь подключение и повтори отправку')}
  finally{delete form.dataset.busy}
}
document.getElementById('deleteOwn')?.addEventListener('click',()=>submitRating('rating'));
document.getElementById('deleteCharacter')?.addEventListener('click',()=>submitRating('character'));
loadCurrentBookData().catch(error=>{
  if(!currentId)return contentError(error);
  setRatingStatus('Сервис оценок временно недоступен. Обнови страницу позже');
});
