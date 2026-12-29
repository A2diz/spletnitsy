const params=new URLSearchParams(location.search);
const seasons={
 '2027':['counter','bingo','alphabet']
};
const labels={counter:'Начитали',bingo:'Бинго',alphabet:'От А до Я',secret:'Секретное задание'};
const challengeYear=Object.hasOwn(seasons,params.get('year'))?params.get('year'):'2027';
const available=seasons[challengeYear];
const challengeTab=available.includes(params.get('tab'))?params.get('tab'):available[0];
function navItem(parent,year,tab,label,active){
 const a=document.createElement('a');
 a.href='?year='+year+'&tab='+tab;
 a.textContent=label;
 if(parent==='challenges'){
  const paths={
   counter:'M4 20V10h4v10zm6 0V4h4v16zm6 0v-7h4v7z',
   bingo:'M4 4h16v16H4zM4 12h16M12 4v16M6 8l1 1 3-3',
   alphabet:'M3 18 8 6l5 12M5 14h6m10 4V6h-3a3 3 0 0 0 0 6h3m-3 0-4 6'
  };
  if(paths[tab])a.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[tab]+'"/></svg>')
 }
 if(active)a.setAttribute('aria-current','page');
 document.getElementById(parent).append(a)
}
for(const [year,tabs] of Object.entries(seasons)){
 navItem('years',year,tabs.includes(challengeTab)?challengeTab:tabs[0],year,year===challengeYear)
}
for(const tab of available)navItem('challenges',challengeYear,tab,labels[tab],tab===challengeTab);
function setupChallenges(){
 const nav=document.getElementById('challenges'),host=document.getElementById('challengeContent');
 const pages=new Map();
 let active;
 function switchTo(tab,query){
  if(active===tab){
   pages.get(tab).restore?.(query);
   return
  }
  const previous=pages.get(active);
  if(previous){
   previous.scroll=window.scrollY;
   previous.root.querySelector('dialog[open]')?.close()
  }
  active=tab;
  document.body.classList.toggle('alphabet',tab==='alphabet');
  for(const a of nav.children){
   if(new URL(a.href).searchParams.get('tab')===tab)a.setAttribute('aria-current','page');
   else a.removeAttribute('aria-current')
  }
  let page=pages.get(tab);
  if(!page){
   const root=document.getElementById('challengeTemplate').content.firstElementChild.cloneNode(true);
   page={root,query};
   pages.set(tab,page);
   host.replaceChildren(root);
   const $=s=>root.querySelector(s);
   if(tab==='bingo')$('#editor small').remove();
   if(tab==='alphabet'){
    $('#taskFilter').remove();
    $('[data-view=tasks]').textContent='Буквы';
    $('#grid').setAttribute('aria-label','От А до Я');
    $('#book').required=true;
    $('#editor small').textContent='Одна книга на букву для всего клуба. После сохранения изменить запись нельзя'
   }
   const init=['counter','secret'].includes(tab)?startReading:startChallenge;
   init(root,tab,query,page).catch(error=>{
    console.error(error);
    $('#status').textContent='Не удалось загрузить данные. Обнови страницу'
   });
   if(typeof enhanceSelect==='function'){
    root.querySelectorAll('select').forEach((select,i)=>enhanceSelect(select,tab+'-'+i));
    new MutationObserver(updateClubForms).observe($('#who'),{childList:true})
   }
  }else{
   host.replaceChildren(page.root);
   page.restore?.(query);
   page.resume?.()
  }
  page.query=query;
  updateClubForms();
  if(previous){
   const stickyTop=parseFloat(getComputedStyle(nav).top)||0;
   const start=host.offsetTop-nav.offsetHeight-parseFloat(getComputedStyle(nav).marginBottom||0)-stickyTop;
   const top=page.scroll??Math.min(previous.scroll,start);
   window.scrollTo({top:Math.max(0,top),behavior:'instant'});
   if(host.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
    host.animate([{opacity:.4,translate:'0 6px'},{opacity:1,translate:'0 0'}],{duration:190,easing:'ease-out'})
  }
 }
 function navigate(){
  const query=new URLSearchParams(location.search);
  const tab=available.includes(query.get('tab'))?query.get('tab'):available[0];
  switchTo(tab,query)
 }
 nav.addEventListener('click',event=>{
  const a=event.target.closest('a');
  if(!a||event.defaultPrevented||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  const url=new URL(a.href),tab=url.searchParams.get('tab');
  if(tab===active)return;
  const prior=pages.get(tab);
  if(prior)url.search=prior.query.toString();
  url.searchParams.set('tab',tab);
  history.pushState(null,'',url);
  navigate()
 });
 window.addEventListener('popstate',navigate);
 navigate()
}
async function startReading(scope,tab,query,page){
 const $=s=>scope.querySelector(s);
 const secret=tab==='secret';
 const root=$('#reading'),dialog=$('#panel'),form=$('#editor'),pass=$('#pass'),who=$('#who'),error=$('#error');
 $('.controls').remove();$('#grid').remove();$('#intro').remove();

 root.hidden=false;
 const endpoint=['127.0.0.1','localhost','[::1]'].includes(location.hostname)?'/api/reading':'https://bkspletnitsy.netlify.app/.netlify/functions/reading';
 const url=endpoint+'?year='+challengeYear;
 const months=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
 const fmt=n=>n.toLocaleString('ru-RU');
 const duration=n=>fmt(Math.floor(n/60))+' ч'+(n%60?' '+n%60+' мин':'');
 const headphones='<path d="M13 57V46a37 37 0 0 1 74 0v11h-8V46a29 29 0 0 0-58 0v11Z" fill="#ffcc76"/><rect x="9" y="46" width="21" height="37" rx="10" fill="#f794b4"/><rect x="70" y="46" width="21" height="37" rx="10" fill="#f794b4"/><path d="M20 53v22m60-22v22M40 60v9m10-17v25m10-17v9" fill="none" stroke-linecap="round"/>';
 const stamp=(index)=>'<svg aria-hidden="true" viewBox="0 0 100 100">'+(index===1?headphones:art[index])+'</svg>';
 let state,selected,receipt,posting=false;
 async function request(body){
  const res=await clubFetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Обнови страницу');
  return data
 }
 $('.rate-form').remove();$('#remove').remove();
 const title=$('#book');title.parentElement.hidden=!secret;title.required=secret;title.placeholder='Название и автор';
 if(!secret)form.insertAdjacentHTML('afterbegin','<div class="rating-fields reading-inputs"><label>Страницы<input id="pages" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></label><label>Часы<input id="hours" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></label><label>Минуты<input id="minutes" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></label></div>');
 $('#editor small').textContent=secret?'Участницы увидят твоё имя и книгу. Отметку можно поставить только один раз за месяц':'Укажи, сколько прочитала или прослушала с последней отметки';
 $('#save').textContent=secret?'Сохранить отметку':'Сохранить';
 $('#close').onclick=()=>dialog.close();
 dialog.onclose=()=>{pass.value='';error.textContent=''};
 const members=await readContent('members');
 for(const m of members)if(m.is_active!==false)who.add(new Option(m.display_name,m.member_id));
 function open(){
  $('#heading').textContent=secret?'Секретное задание':'Добавить чтение';
  dialog.showModal();dialog.querySelector(':focus')?.blur();$('.dialog-scroll').scrollTop=0
 }
 const instructions='<details class="year-ledger mission-help"><summary>Как выполнить задание?</summary><ol><li>Первого числа открой задание месяца и выбери подходящую книгу</li><li>Прочитай или послушай её до конца месяца</li><li>Нажми «Я выполнила задание», укажи книгу, выбери своё имя и введи пароль</li></ol><p>Доверяем друг другу. Фото и отзыв не нужны. В списке появятся твоё имя и название книги</p></details>';
 const prizes=[
  ['pages',1,'С чистого листа',0],['minutes',60,'Час в наушниках',1],
  ['pages',1000,'Первая тысяча',10],['minutes',1440,'Сутки с рассказчиком',9],
  ['pages',5000,'Полка трещит по швам',4],['minutes',6000,'Сто часов в эфире',2],
  ['pages',15000,'Библиотека сплетниц',11],['minutes',20160,'Две недели в другом мире',7],
  ['pages',30000,'Книжная вселенная',8],['minutes',43200,'Месяц без тишины',6]
 ];
 function awards(totals){
  const earned=prizes.filter(([key,goal])=>totals[key]>=goal).length;
  return '<h2>Награды клуба</h2><p class="earned">Открыто за год · '+earned+' из '+prizes.length+'</p><div class="prizes">'+prizes.map(([key,goal,name,icon],i)=>{
    const amount=totals[key],won=amount>=goal;
    const show=n=>key==='pages'?fmt(n)+' стр.':duration(n);
    const caption=won?'Получено · '+show(goal):show(amount)+' / '+show(goal);
    return '<div class="'+(won?'won':'locked')+'"><div class="medal">'+stamp(icon)+'</div><div class="prize-copy"><span>Уровень '+(1+Math.floor(i/2))+' · '+(won?'Открыто':'Закрыто')+'</span><strong>'+name+'</strong><progress aria-label="'+name+'" max="'+goal+'" value="'+Math.min(goal,amount)+'"></progress><small>'+caption+'</small></div></div>'
  }).join('')+'</div>'
 }
 function draw(){
  const m=state.months[selected],live=!state.pending&&m?.date===state.today;
  const sum=key=>state.months.reduce((n,x)=>n+x[key],0);
  const action=state.pending?'<p class="start-note">Добавлять страницы и время можно с 1 января</p>':live?'<button class="primary" id="mark">'+(secret?'Я выполнила задание':'+ Добавить чтение')+'</button>':'';
  const heading=months[selected]+' '+state.year;
  if(secret){
   root.innerHTML=`<div class="month-strip">${state.months.map((x,i)=>secret&&!x.task?'':'<button aria-pressed="'+(i===selected)+'" aria-label="'+months[i]+'">'+months[i].slice(0,3)+'</button>').join('')}</div>`;
   root.insertAdjacentHTML('beforeend',`<section class="mission">
     ${stamp(8)}<div><small>${heading}</small><h2></h2>${m.task?action:''}</div>
    </section>${instructions}<div class="mission-list"><h2>Справились · ${m.completed.length}</h2></div>
    <p class="next-secret">Новое задание открывается первого числа каждого месяца по омскому времени</p>`);
   $('.mission h2').textContent=m.task||'Задание недоступно';
   for(const p of m.completed){
    const row=document.createElement('div'),name=document.createElement('strong');
    name.textContent=p.name;row.append(name,document.createTextNode(p.title));$('.mission-list').append(row)
   }
  }else{
   const expanded=root.querySelector('.year-ledger')?.open;
   const totals={pages:sum('pages'),minutes:sum('minutes')};
   const total=(key,icon,label)=>'<div>'+stamp(icon)+'<div><b>'+(key==='minutes'?duration(totals[key]):fmt(totals[key]))+'</b> '+label+'</div></div>';
   const rows=months.map((name,i)=>{
    const entry=state.months[i];
    return '<div><strong>'+name+'</strong><span>'+(entry?fmt(entry.pages)+' стр.':'—')+'</span><span>'+(entry?duration(entry.minutes):'—')+'</span></div>'
   }).join('');
   root.innerHTML='<section class="ledger"><h2>Читаем вместе</h2><div class="reading-totals">'+total('pages',0,'Страницы')+total('minutes',1,'Прослушали')+'</div>'+action+'</section>'+awards(totals)+'<details class="year-ledger"'+(expanded?' open':'')+'><summary>По месяцам</summary>'+rows+'</details>'
  }
  root.querySelectorAll('.month-strip button').forEach((b,i)=>b.onclick=()=>{selected=months.indexOf(b.getAttribute('aria-label'));draw()});
  if($('#mark'))$('#mark').onclick=open
 }
 form.oninput=()=>{error.textContent=''};
 form.onsubmit=async e=>{
  e.preventDefault();if(posting)return;
  const body={member_id:who.value,date:state.today};
  if(secret)body.title=title.value.trim();
  else{
   body.pages=Number($('#pages').value);body.minutes=60*Number($('#hours').value)+Number($('#minutes').value);
   if(!body.pages&&!body.minutes){error.textContent='Добавь страницы или время';return}
   const key=JSON.stringify(body);
   if(receipt?.key!==key)receipt={key,id:crypto.randomUUID()};
   body.receipt=receipt.id
  }
  body.password=pass.value;pass.value='';posting=true;$('#save').disabled=true;
  try{
   state=await request(body);receipt=null;dialog.close();form.reset();draw();
   $('#status').textContent=secret?'Задание выполнено':'Добавлено · '+[body.pages?fmt(body.pages)+' стр.':'',body.minutes?duration(body.minutes):''].filter(Boolean).join(' и ')
  }catch(e){error.textContent=e instanceof TypeError?'Нет связи с сервером':e.message}
  finally{posting=false;$('#save').disabled=false}
 };
 state=await request();
 function display(){
  selected=Math.max(0,state.months.length-1);
  if(secret&&state.pending){
   root.innerHTML='<section class="mission opening">'+stamp(8)+'<div><small>Старт 1 января 2027 года · 00:00 по Омску</small><h2>Первое задание пока в секрете</h2></div></section>';
  }else draw()
 }
 display();
 if(scope.isConnected)revealSections('#reading .ledger, .prizes, .year-ledger');
 async function refresh(){
  if(posting||document.hidden||!scope.isConnected)return;
  const before=state;
  try{
   const next=await request();
   if(posting||before!==state)return;
   if(JSON.stringify(state)!==JSON.stringify(next)){
    state=next;
    if(next.today!==before.today||before.pending!==next.pending)display();
    else draw()
   }
  }catch{}
 }
 page.resume=refresh;
 if(state.pending){
  const launch=Date.parse(challengeYear+'-01-01T00:00:00+06:00');
  const delay=launch-Date.now()+1000;
  if(delay>0&&delay<2147483647)setTimeout(refresh,delay)
 }
 document.addEventListener('visibilitychange',refresh);
 setInterval(refresh,60000)
}
