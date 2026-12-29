
const art=[
'<rect x="22" y="12" width="57" height="73" rx="6" fill="#f794b4"/><path d="M75 73H29Q18 76 25 84H78" fill="ivory"/><path d="M31 13V72M53 55Q29 36 45 32Q50 31 53 37Q64 25 68 39Q68 45 53 55" fill="#fff3ef"/>',
'<path d="M68 13A37 37 0 1 0 83 70Q32 73 68 13Z" fill="#ffcc6e"/><path d="M74 24l4 14 12 4-12 3-4 14-4-14-12-3 12-4Z" fill="white"/>',
'<path d="M12 52Q1 11 45 13Q85 13 74 47L44 65 21 78 24 61Z" fill="#ffb5c5"/><path d="M40 69Q20 36 63 35Q95 35 88 64L79 73 83 85 64 77Q49 80 40 69Z" fill="#fffaf4"/><path d="M51 56h21M51 64h12"/>',
'<path d="M13 44 50 14 87 44H79V82H21V44Z" fill="#ffc48e"/><path d="M10 44 50 10 90 44 85 49 50 20 15 49Z" fill="#e97389"/><path d="M39 82V62a11 11 0 0 1 22 0V82Z" fill="ivory"/><circle cx="50" cy="37" r="6" fill="white"/>',
'<path d="M49 85V42M49 78Q20 77 19 56Q38 55 49 78M49 70Q56 49 80 49Q77 68 49 70" fill="#90be95"/><path d="M49 23C68-8 86 31 64 33C88 49 58 66 50 44C37 67 11 42 36 33C12 18 42 1 49 23Z" fill="#ff95ab"/><circle cx="50" cy="33" r="9" fill="#ffe575"/>',
'<rect x="14" y="35" width="72" height="47" rx="5" fill="#879ab9"/><path d="M14 35 10 22 80 8 83 21Z" fill="white"/><path d="M24 19l10 12m7-16 10 12M59 12l10 12M43 47v23l20-12Z" fill="white"/>',
'<path d="M13 55h72M28 66h44M40 42Q22 26 37 13M56 42Q39 29 55 15"/><path d="M14 44H69Q67 82 41 82T14 44Z" fill="#ffa8b4"/><path d="M69 48Q99 43 77 64L64 68M11 83H82"/><path d="M41 69Q24 54 37 54L41 58Q50 49 51 59Z" fill="white"/>',
'<rect x="13" y="30" width="74" height="50" rx="9" fill="#eda870"/><path d="M36 29V17H64V29M26 30V79M74 30V79M26 80V85M73 80V85"/><path d="M37 46l21-5 4 17-21 6Z" fill="#ffeff0"/><circle cx="58" cy="65" r="8" fill="#93bcb1"/>',
'<path d="M9 33Q27 17 50 30Q73 17 91 33L83 61Q65 86 50 57Q31 86 17 61Z" fill="#b69bc6"/><path d="M22 40Q35 37 42 49Q29 56 22 40ZM78 40Q65 37 58 49Q71 56 78 40Z" fill="ivory"/>',
'<circle cx="50" cy="50" r="36" fill="#ffdf92"/><circle cx="50" cy="50" r="28" fill="ivory"/><path d="M66 29 56 56 33 71 44 44Z" fill="#ef829f"/><path d="M44 44 56 56"/>',
'<path d="M28 12H72V86L50 68 28 86Z" fill="#e889a3"/><path d="M50 22l6 11 13 2-10 9 2 13-11-6-11 6 2-13-10-9 13-2Z" fill="#ffe7a4"/>',
'<path d="M50 83C-25 34 31-4 50 32C72-4 125 34 50 83Z" fill="#fd8eaa"/><path d="M24 40Q26 29 34 30" stroke="white" stroke-width="5"/>'
];
async function startChallenge(scope,type,params,page){
 const $=s=>scope.querySelector(s);
 const alphabet=type==='alphabet';
 const [all,tasks,members]=await Promise.all(['challenges','challenge-tasks','members'].map(readContent));
 const challenge=all.find(c=>c.challenge_type===type&&String(c.year)===challengeYear&&c.rules.public_results&&['active','closed','archived'].includes(c.status));
 if(!challenge){$('#status').textContent='Челлендж пока недоступен';$('.controls').hidden=true;return}
 const {challenge_id:id,year,rules}=challenge;
 const rows=tasks.filter(t=>t.challenge_id===id).sort((a,b)=>a.order-b.order);
 const active=challenge.status==='active'&&(!challenge.opens_at||Date.now()>=Date.parse(challenge.opens_at))&&(!challenge.closes_at||Date.now()<Date.parse(challenge.closes_at));
 const local=['127.0.0.1','localhost','[::1]'].includes(location.hostname);
 const api=(local?'/api/bingo':'https://bkspletnitsy.netlify.app/.netlify/functions/bingo')+'?challenge='+encodeURIComponent(id);
 const grid=$('#grid'),task=$('#task'),dialog=$('#panel'),error=$('#error');
 const make=(tag,text,cls='')=>{const el=document.createElement(tag);el.className=cls;el.textContent=text;return el};
 const requestedView=params.get('view');
 let view=['players','books'].includes(requestedView)?requestedView:'tasks';
 let state={version:-1,players:[]},busy=false,rating=null,current,revision;
 const person=value=>members.find(m=>m.member_id===value);
 const player=value=>state.players.find(p=>p.name.toLowerCase()===person(value)?.display_name.toLowerCase());
 const records=t=>state.players.filter(p=>p.marks.includes(t.task_id));
 const goal=rules.tasks_to_finish;
 const bingoArt={
  6:'<path d="M12 30 50 9l38 21Z" fill="#ffce88"/><path d="M16 31h68v7H16zM16 74h68v7H16zM10 81h80v7H10z" fill="#ffc4d8"/><path d="M21 39h10v34H21zM45 39h10v34H45zM69 39h10v34H69z" fill="#fff9dc"/><circle cx="50" cy="22" r="4" fill="#f192aa"/>',
  7:'<path d="M12 15h76v69H12z" fill="#ffe5c4"/><path d="M12 15h76Q66 48 50 29Q34 48 12 15ZM12 17q10 27 21 38L21 84h-9ZM88 17Q78 44 67 55l12 29h9Z" fill="#fa92ad"/><path d="M10 84h80v6H10Z" fill="#af97c9"/><path d="M50 71C23 51 44 44 50 55C56 44 77 51 50 71Z" fill="#ef89ad"/>',
  10:'<rect x="14" y="39" width="72" height="43" rx="8" fill="#ffbdcf"/><path d="M14 54q9 13 18 0 9 13 18 0 9 13 18 0 9 13 18 0V44q0-5-7-5H21q-7 0-7 5Z" fill="#fff3cb"/><path d="M29 39V26h6v13M47 39V26h6v13M65 39V26h6v13" fill="#bdd5e5"/><path d="M32 22q-9-3 0-13 9 10 0 13M50 22q-9-3 0-13 9 10 0 13M68 22q-9-3 0-13 9 10 0 13" fill="#ffd465"/><path d="M9 83h82"/>'
 };
 const taskIcon=(t,i)=>alphabet
  ? '<span aria-hidden="true" class="letter">'+(/^[А-ЯЁ]$/.test(t.rules.letter)?t.rules.letter:'')+'</span>'
  : '<svg viewBox="0 0 100 100" aria-hidden="true">'+(bingoArt[t.legacy_index]??art[t.legacy_index??i%art.length])+'</svg>';
 function score(value){
  const badge=make('span','','player-score');
  badge.innerHTML=ratingStar();
  badge.append(String(value));
  badge.setAttribute('aria-label','Оценка '+value+' из 10');
  return badge
 }
 function showShelf(intro){
  const taken=rows.filter(t=>records(t).length).length;
  const meter=make('div','','shelf-total');
  const label=make('span','Буквы');
  label.append(make('strong',taken+' / '+goal));
  const progress=make('progress','');
  progress.max=goal;progress.value=taken;
  progress.setAttribute('aria-label','Собрали букв');
  meter.append(label,progress);
  intro.replaceChildren(make('span',intro.textContent),meter);
  rows.forEach((t,i)=>{
   const owner=records(t)[0],book=owner?.books[t.task_id];
   const button=make('button','','spine'+(owner?' occupied':''));
   button.type='button';
   button.setAttribute('aria-label',t.title+(owner?' — '+book.title+', '+owner.name:''));
   button.innerHTML=taskIcon(t,i);
   if(owner){
    button.append(make('span',book.title,'spine-title'));
    button.dataset.tip=book.title;
   }else{
    const stamp=make('span','','stamp');
    stamp.setAttribute('aria-hidden','true');
    stamp.innerHTML='<svg viewBox="0 0 40 36" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">'+[
     '<path d="M20 30V12Q10 10 5 5Q2 18 20 17Q35 18 35 5Q30 11 20 12M20 29Q10 29 8 21Q18 20 20 29Q25 21 32 21Q30 28 20 29"/>',
     '<path d="M20 29C15 24 5 19 6 11C7 3 17 4 20 11C25 3 34 4 34 12C34 18 25 25 20 29Z"/>',
     '<path d="M20 3Q21 17 33 18Q21 20 20 33Q18 20 7 18Q18 17 20 3Z"/><circle cx="7" cy="8" r="1"/><circle cx="33" cy="28" r="1"/>'
    ][i%3]+'</svg>';
    button.append(stamp)
   }
   if(owner)button.onclick=()=>{
    current=null;
    const saved=$('#savedBook');
    saved.replaceChildren(make('h3',book.title),make('span',owner.name));
    if(book.rating)saved.append(score(book.rating));
    $('#heading').textContent=t.title;
    $('#editor').hidden=true;saved.hidden=false;
    dialog.showModal();
    dialog.querySelector('.dialog-scroll').scrollTop=0
   };
   else if(active)button.onclick=()=>edit(t);
   else button.disabled=true;
   grid.append(button)
  })
 }
 function show(next){
  view=next;
  if(scope.isConnected){
   rememberView({view:view==='tasks'?null:view,task:view==='books'?task?.value:null});
   page.query=new URLSearchParams(location.search)
  }
  scope.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
  if(filter){filter.hidden=view!=='books';task.dispatchEvent(new Event('refresh'))}
  const expanded=new Set([...grid.querySelectorAll('details[open]')].map(row=>row.dataset.name));
  grid.className=view;grid.replaceChildren();
  const intro=$('#intro');intro.replaceChildren();
  if(view==='tasks'){
   const p=player(clubMember());
   intro.textContent=active?challenge.description:'Архив за '+year+' год';
   if(alphabet)return showShelf(intro);
   rows.forEach((t,i)=>{
    const done=p?.marks.includes(t.task_id),list=records(t);
    const card=make('article','','card'+(done?' done':''));
    const button=make('button','','tile');
    button.innerHTML=taskIcon(t,i);
    button.append(make('span',t.title,'title'),make('span',done?'✓':String(i+1).padStart(2,'0'),'badge'));
    button.setAttribute('aria-label',t.title+(done?', выполнено':''));
    button.onclick=()=>active?edit(t):byTask(t);
    const count=make('button',list.length?'Выполнили · '+list.length+' ↗':'Пока без отметок','count');
    count.disabled=!list.length;count.onclick=()=>byTask(t);
    card.append(button,count);grid.append(card)
   })
  }else if(view==='players'){
   if(!alphabet)intro.textContent='Нажми на имя, чтобы увидеть книги и оценки';
   for(const p of state.players.filter(p=>p.marks.length).sort((a,b)=>b.marks.length-a.marks.length)){
    if(alphabet){
     const card=make('article','','collector'),letters=make('div','','collection');
     const earned=rows.filter(t=>p.marks.includes(t.task_id));
     const n=earned.length;
     const word={one:'буква',few:'буквы',many:'букв'}[new Intl.PluralRules('ru').select(n)];
     for(const t of earned)letters.append(make('span',t.rules.letter,'letter'));
     card.append(make('strong',p.name),make('span',n+' '+word),letters);
     grid.append(card);
     continue
    }
    const row=make('details',''),summary=make('summary','');
    const initial=make('b',p.name.slice(0,1),'initial'),slots=make('div','','slots');
    initial.setAttribute('aria-hidden','true');slots.setAttribute('aria-hidden','true');
    summary.append(initial,make('strong',p.name),make('span',p.marks.length+' из '+goal),slots);
    row.append(summary);
    rows.forEach((t,i)=>{
     const done=p.marks.includes(t.task_id);
     const cell=make('i',String(i+1).padStart(2,'0'),done?'filled':'');
     cell.dataset.tip=t.title;slots.append(cell);
     if(!done)return;
     cell.innerHTML=taskIcon(t,i);
     const book=p.books[t.task_id],line=make('p',''),info=make('span','');
     line.innerHTML=taskIcon(t,i);
     if(book?.title)info.append(make('small',t.title));
     info.append(make('strong',book?.title||t.title));
     line.append(info);
     if(book?.rating)line.append(score(book.rating));
     row.append(line)
    });
    row.dataset.name=p.name;row.open=expanded.has(p.name);
    grid.append(row);
   }
   if(!grid.children.length)intro.textContent=alphabet?'Здесь появятся участницы, заполнившие хотя бы одну букву':'Здесь появятся участницы, выполнившие хотя бы одно задание'
  }else{
   if(alphabet){
    for(const t of rows){
     const owner=records(t)[0],book=owner?.books[t.task_id];
     if(!book?.title)continue;
     const card=make('article','','letter-book');
     const spine=make('span',t.rules.letter,'letter');
     const details=make('div',''),credit=make('p',owner.name);
     if(book.rating)credit.append(score(book.rating));
     details.append(make('h3',book.title),credit);
     card.append(spine,details);
     grid.append(card)
    }
    intro.textContent=grid.children.length?'Книг на полке · '+grid.children.length:'Здесь появятся книги участниц';
    return
   }
   const books=new Map();
   for(const t of rows.filter(t=>!task?.value||task.value===t.task_id)){
    for(const p of records(t)){
     const b=p.books[t.task_id];
     if(!b?.title)continue;
     const key=b.title.trim().toLowerCase();
     if(!books.has(key)){
      const item=make('article','','entry');item.append(make('h3',b.title));books.set(key,{item,groups:new Map()});grid.append(item)
     }
     const {item,groups}=books.get(key);
     if(!groups.has(t.task_id)){
      const group=make('p','');
      group.append(make('small',t.title));
      item.append(group);groups.set(t.task_id,group)
     }
     groups.get(t.task_id).append(make('span',p.name+(b.rating?' · '+b.rating+'/10':'')))
    }
   }
   intro.textContent=books.size?'Книг на полке · '+books.size:'Названий пока нет. Их можно добавить к выполненным заданиям';
   if(task?.value){
    const t=rows.find(t=>t.task_id===task.value);
    const omitted=records(t).filter(p=>!p.books[t.task_id]?.title);
    if(omitted.length)intro.append(make('span','Без названия книги — '+omitted.map(p=>p.name).join(', ')));
   }
  }
 }
 function byTask(t){task.value=t.task_id;show('books')}
 const filter=$('#taskFilter');
 if(task)rows.forEach((t,i)=>{
  const option=new Option(t.title,t.task_id);
  option.icon=taskIcon(t,i);
  task.add(option)
 });
 if(task){
  const selected=params.get('task');
  task.value=view==='books'&&rows.some(t=>t.task_id===selected)?selected:'';
  task.onchange=()=>show('books');
 }
 scope.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{if(view!==b.dataset.view)show(b.dataset.view)});
 page.restore=query=>{
  const next=['players','books'].includes(query.get('view'))?query.get('view'):'tasks';
  const selected=query.get('task')||'';
  if(next===view&&(next!=='books'||!task||task.value===selected))return;
  if(task&&next==='books')task.value=selected;
  show(next)
 };
 const stars=$('#starsInput');
 function drawRating(preview=rating){
  [...stars.children].forEach((el,i)=>{
   el.classList.toggle('inactive',i>=preview);
   el.setAttribute('aria-pressed',String(i+1===rating))
  });
  $('#selectedRating').textContent=(preview||'—')+' / 10'
 }
 function rate(n){rating=n;drawRating()}
 for(let i=1;i<=10;i++){
  const b=make('button','');b.type='button';b.innerHTML=ratingStar();
  b.setAttribute('aria-label',i+' из 10');
  b.onclick=()=>rate(rating===i?null:i);
  b.onpointerenter=e=>{if(e.pointerType==='mouse')drawRating(i)};
  stars.append(b)
 }
 stars.onpointerleave=()=>drawRating();
 function loadEntry(){
  error.textContent='';revision=state.version;
  const p=player(clubMember()),b=p?.books[current],done=p?.marks.includes(current);
  $('#book').value=b?.title||'';rate(b?.rating||null);
  if(alphabet){
   const letter=rows.find(t=>t.task_id===current).rules.letter;
   $('#book').placeholder='Название на «'+letter+'»';
   $('#remove').hidden=true;
   $('#save').textContent='Занять букву';
   return
  }
  $('#remove').hidden=!done;$('#save').textContent=done?'Сохранить изменения':'Отметить выполненным';
 }
 function edit(t){
  current=t.task_id;$('#heading').textContent=t.title;entryMember=clubMember();loadEntry();dialog.showModal();dialog.querySelector(".dialog-scroll").scrollTop=0
 }
 let entryMember='';
 document.addEventListener('club-session-change',()=>{
  if(state.version>=0&&view==='tasks')show(view)
 });
 dialog.onclose=()=>{
  
  if(alphabet){$('#savedBook').hidden=true;$('#editor').hidden=false}
 };
 $('#close').onclick=()=>dialog.close();
 async function sync(body){
  const res=await clubFetch(api,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await res.json();
  if(!res.ok){
   if(res.status===409){
    await refresh();
    if(alphabet&&dialog.open)revision=state.version;
   }
   throw Error(data.error||'Запрос отклонён')
  }
  if(data.challenge_id!==id)throw Error('Обнови страницу');
  if(data.version>state.version){
   for(const p of data.players){
    p.name=members.find(m=>m.display_name.toLowerCase()===p.name.toLowerCase())?.display_name||p.name;
   }
   state=data;show(view);
   if(alphabet&&dialog.open&&state.players.some(p=>p.marks.includes(current))&&!body){
    dialog.close();
    $('#status').textContent='Эту букву уже заняли. Выбери другую'
    return
   }
  }
  $('#status').textContent=''
 }
 async function save(done){
  if(busy||!$('#editor').reportValidity())return;
  const title=$('#book').value.trim();
  if(alphabet){
   if(!done||state.players.some(p=>p.marks.includes(current)))return;
   const letter=rows.find(t=>t.task_id===current).rules.letter;
   if(title.normalize('NFC').replace(/^[\s\p{P}]+/u,'')[0]?.toUpperCase()!==letter){
    error.textContent='Название должно начинаться с буквы «'+letter+'»';$('#book').focus();return
   }
  }
  if(done&&rating&&!title){error.textContent='Для оценки укажи книгу';return}
  if(!done&&!confirm('Удалить отметку, книгу и оценку?'))return;
  busy=true;
  $('#save').disabled=$('#remove').disabled=true;
  try{
   const member_id=clubMember()||(await requestClubLogin())?.id;
   if(!member_id)return;
   if(entryMember&&entryMember!==member_id){error.textContent='Участница изменилась. Открой задание заново';return}
   if(!entryMember&&!alphabet&&player(member_id)?.marks.includes(current)){
    $('#remove').hidden=false;
    if(!title){entryMember=member_id;loadEntry();error.textContent='У тебя уже есть отметка. Проверь её перед сохранением';return}
    if(!confirm('У тебя уже есть отметка. Заменить её новой?'))return
   }
   entryMember=member_id;
   await sync({member_id,task:current,done,title,rating:done?rating:null,version:revision});
   show('tasks');dialog.close();$('#status').textContent=done?'Сохранено':'Отметка снята'
  }catch(e){error.textContent=e instanceof TypeError?'Нет связи с сервером':e.message.replace(/([^.])\.$/,'$1')}
  finally{busy=false;$('#save').disabled=$('#remove').disabled=false}
 }
 $('#editor').onsubmit=e=>{e.preventDefault();save(true)};
 $('#remove').onclick=()=>save(false);
 async function refresh(){try{await sync()}catch{$('#status').textContent='Не удалось загрузить задания. Обнови страницу'}}
 await refresh();
 if(scope.isConnected)revealSections('#grid');
 page.resume=()=>{if(scope.isConnected&&!document.hidden&&!busy)refresh()};
 if(local)setInterval(page.resume,5000);
 document.addEventListener('visibilitychange',page.resume);
}
setupChallenges();
