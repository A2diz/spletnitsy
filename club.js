let currentBookKey = '', currentStarRating = 0, currentId;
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
  showScore(data.scores[currentId]);
  if(form){
    if(data.open && currentId===data.book_id){
      const select=document.getElementById('ratingMember');
      const members=await readContent('members');
      select.options.length=1;
      for(const m of members.filter(m=>m.is_active!==false)){
        select.add(new Option(m.display_name || m.name,m.member_id));
      }
      select.onchange=()=>{document.getElementById('nameInput').value='';};
    }
    form.hidden=!(data.open && currentId===data.book_id);
    setRatingStatus(form.hidden?'Голосование закрыто.':scoresURL==='/api/club-scores'?'Оценка сохранится только на этом компьютере.':'Оценку можно изменить до конца дня встречи.',false);
  }
}

function showScore({count,rating}){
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
    star.onclick = () => { currentStarRating = i; updateStarDisplay(); };
    star.onpointerenter = e => { if(e.pointerType==='mouse') updateStarDisplay(i); };
    box.append(star);
  }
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
  document.getElementById('selectedRating').textContent = (preview || '—') + ' / 10';
}


async function submitRating(remove=false){
  const field=document.getElementById('nameInput');
  const form=document.getElementById('bookRatingForm');
  if(form.hidden || form.dataset.busy)return;
  const select=document.getElementById('ratingMember');
  if(!select.reportValidity())return;
  if(!field.reportValidity())return;
  if(!remove && !currentStarRating)return setRatingStatus('Выбери оценку.');
  if(remove && !confirm('Удалить свою оценку?'))return;
  form.dataset.busy='1';
  const body=JSON.stringify({book_id:currentId,member_id:select.value,password:field.value,rating:remove?null:currentStarRating});
  field.value='';
  setRatingStatus('Сохраняем…');
  try {
    const response=await fetch(scoresURL,{method:'POST',headers:{'Content-Type':'application/json'},body,redirect:'error',signal:AbortSignal.timeout(15000)});
    if(response.status===401)return setRatingStatus('Проверь имя и пароль.');
    if(response.status===429)return setRatingStatus('Много попыток. Попробуй через пять минут.');
    if(response.status===409)return setRatingStatus('Обнови страницу и проверь срок голосования.');
    if(!response.ok)throw Error();
    showScore((await response.json()).scores[currentId]);
    select.value='';select.dispatchEvent(new Event('refresh'));
    currentStarRating=0;
    updateStarDisplay();
    setRatingStatus(remove?'Оценка удалена.':scoresURL==='/api/club-scores'?'Оценка сохранена на этом компьютере.':'Оценка сохранена.',true);
  }catch{setRatingStatus('Не удалось подтвердить сохранение. Обнови страницу.')}
  finally{delete form.dataset.busy}
}
document.getElementById('deleteOwn')?.addEventListener('click',()=>submitRating(true));
loadCurrentBookData().catch(error=>{
  if(!currentId)return contentError(error);
  setRatingStatus('Сервис оценок временно недоступен. Обнови страницу позже.');
});
