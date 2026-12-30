function revealLibraryPanel(panel){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches||!panel.animate)return;
 panel.animate([{opacity:.35,translate:'0 6px'},{opacity:1,translate:'0 0'}],{duration:190,easing:'ease-out'})
}
(()=>{
 const nav=document.querySelector('.library-nav'),panel=document.querySelector('.quote-library');
 const catalog=document.getElementById('catalogPanel'),filters=panel.querySelector('.quote-filters');
 const titles={books:'Наши книги',songs:'Плейлист',quotes:'Любимые цитаты',questions:'Вопросы для обсуждения',casting:'Книжный кастинг'};
 const wrap=document.getElementById('library');
 const tab=url=>url.searchParams.get('tab')||'books';
 const saved=new Map();
 const decks=new Map();
 function discuss(book,entries){
  const modal=document.createElement('dialog');
  modal.className='club-form-dialog discussion-round';
  modal.setAttribute('aria-labelledby','roundTitle');
  modal.innerHTML=`<div class="dialog-scroll">
    <div class="join-head"><h2 id="roundTitle"></h2><button class="dialog-close" aria-label="Закрыть">×</button></div>
    <div class="round-card" aria-live="polite" aria-atomic="true"><span class="round-count"></span><p></p></div>
    <progress></progress><button class="btn-primary"></button></div>`;
  document.body.append(modal);
  const next=modal.querySelector('.btn-primary'),bar=modal.querySelector('progress');
  modal.querySelector('h2').textContent=book.title;
  modal.querySelector('.dialog-close').onclick=()=>modal.close();

  modal.onclose=()=>modal.remove();
  let deck=decks.get(book.book_id);
  function shuffle(){
   const cards=[...new Set(entries)];
   for(let i=cards.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [cards[i],cards[j]]=[cards[j],cards[i]]
   }
   if(cards.length>1&&cards[0]===deck?.cards.at(-1))cards.reverse();
   deck={cards,index:0,source:JSON.stringify(entries)};
   decks.set(book.book_id,deck)
  }
  if(deck?.source!==JSON.stringify(entries))shuffle();
  function draw(){
   const n=deck.cards.length,i=deck.index+1;
   modal.querySelector('.round-count').textContent=i+' из '+n;
   modal.querySelector('p').textContent=deck.cards[i-1];
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches)modal.querySelector('p').animate?.([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:210,easing:'ease-out'});
   bar.max=n;bar.value=i;bar.setAttribute('aria-label','Вопросы');
   next.textContent=i<n?'Следующий вопрос':n===1?'Завершить':'Начать заново';
   modal.querySelector('.dialog-scroll').scrollTop=0
  }
  next.onclick=()=>{
   if(deck.cards.length===1)return modal.close();
   if(deck.index+1===deck.cards.length)shuffle();else deck.index++;
   draw()
  };
  draw();modal.showModal()
 }
 window.startBookDiscussion=discuss;
 let active,revision=0;
 function show(justSaved=false){
  const target=tab(new URL(location.href));
  active=Object.hasOwn(titles,target)?target:'books';
  document.title=titles[active]+' — Сплетницы читают';
  for(const a of nav.children){
   if(tab(new URL(a.href))===active)a.setAttribute('aria-current','page');
   else a.removeAttribute('aria-current')
  }
  const main=active==='books';
  if(main&&yearPicker.dataset.years){restoreCatalog();renderBooks()}
  panel.hidden=main;catalog.hidden=!main;
  document.getElementById('collectionTitle').textContent=titles[active];
  revision++;
  if(!main)load(active,revision,justSaved===true);
  revealLibraryPanel(main?catalog:panel);
 }
 document.addEventListener('click',event=>{
  const link=event.target.closest('a[href]');
  if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey||link.target)return;
  const url=new URL(link.href),next=tab(url);
  if(url.hash!=='#library'||url.origin!==location.origin||url.pathname!==new URL(nav.firstElementChild.href).pathname||!Object.hasOwn(titles,next))return;
  event.preventDefault();
  url.pathname=location.pathname;
  const here=nav.contains(link);
  const pinned=nav.getBoundingClientRect().top>wrap.getBoundingClientRect().top+1;
  link.closest('dialog')?.close();
  if(next!==active||!here){
   saved.set(active,location.search);
   if(here&&saved.has(next))url.search=saved.get(next);
   if(url.href!==location.href)history.pushState(null,'',url);
   show()
  }
  if(!here||pinned)wrap.scrollIntoView({block:'start',behavior:here||matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
 });
 window.addEventListener('popstate',show);
 show();
 // Keep direct links aligned while the current book above the tabs loads.
 if(location.hash==='#library'&&'ResizeObserver' in window){
  const observer=new ResizeObserver(()=>wrap.scrollIntoView({behavior:'instant'}));
  const stop=()=>observer.disconnect();
  observer.observe(document.querySelector('.book-feature'));
  for(const name of ['wheel','touchstart','keydown','pointerdown'])window.addEventListener(name,stop,{once:true,passive:true});
  setTimeout(stop,3000)
 }
 async function load(kind,token,justSaved){
 filters.hidden=true;
 const heading=panel.querySelector('.collection-heading');
 heading.querySelector('.library-action')?.remove();
 panel.querySelector('.fold-all')?.remove();
 heading.querySelector('.random-quote')?.remove();
 document.getElementById('quoteShelf').textContent='Загружаем…';
 const shelf=document.querySelector('#quoteShelf'),year=document.querySelector('#quoteYear'),book=document.querySelector('#quoteBook');
 const element=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node};
 const music=kind==='songs',questions=kind==='questions',casting=kind==='casting';
 const items=music?'песни':questions?'вопросы':casting?'кастинг':'цитаты';
 const api=(['localhost','127.0.0.1','[::1]'].includes(location.hostname)?'/api/':'https://bkspletnitsy.netlify.app/.netlify/functions/')+(music?'book-songs':'book-extras');
 try{
  const [response,{current,discussed}]=await Promise.all([fetch(api+'?'+kind+'=all',{cache:'no-store'}),loadCatalog()]);
  if(!response.ok)throw Error();
  const groups=new Map((await response.json()).groups.map(g=>[g.id,g[kind]]));
  if(token!==revision)return;
  const all=[...current,...discussed];
  const add=libraryAction({songs:'Добавить песню',quotes:'Добавить цитату',questions:'Добавить вопрос',casting:'Добавить в кастинг'}[kind]);
  if(!questions||current.length)heading.append(add);
  if(justSaved)confirmAction(add);
  add.onclick=()=>{
   const selection=questions?current[0]:{options:[...all].sort((a,b)=>a.title.localeCompare(b.title,'ru')),book_id:filters.hidden?'':book.value};
   function refresh(data,saved,id){
    if(id===current[0]?.book_id&&!questions){
     if(music)mountSongs(document.getElementById('currentSongs'),current[0]);
     else bookExtras.quotes(document.getElementById('currentQuotes'),current[0])
    }
    if(token!==revision)return;
    rememberView({year:null,book:null});
    show(true)
   }
   if(music)mountSongs.open(selection,refresh);
   else bookExtras.addEntry(selection,questions?'question':casting?'casting':'quote',refresh)
  };
  const reading=questions?current[0]:null;
  const books=all.filter(b=>b===reading||groups.get(b.book_id)?.length);
  if(!books.length){shelf.textContent=casting?'Здесь появятся ваши варианты актёров для книжных героев':questions?'Вопросов к встречам пока нет':music?'Здесь появятся песни, которые напоминают нам о книгах':'Здесь появятся первые цитаты клуба';return}
  const when=b=>b.discussion_date?.slice(-4)||String(b.year||b.discussion_month?.slice(-4)||'');
  year.replaceChildren(new Option('Все годы',''));
  for(const y of [...new Set(books.map(when))].filter(Boolean).sort().reverse())year.add(new Option(y,y));
  const params=new URLSearchParams(location.search);
  year.value=params.get('year')||'';
  if(year.selectedIndex<0)year.value='';
  if(kind==='quotes'){
   const random=element('button','');
   random.type='button';random.className='random-quote';
   random.dataset.tip='Случайная цитата';
   random.setAttribute('aria-label',random.dataset.tip);
   random.innerHTML=`<svg viewBox="0 0 32 32" aria-hidden="true">
    <g fill="var(--icon-pink)">
     <path d="M12 9C6 10 2 15 2 21a5 5 0 1 0 6-5c.6-2 2-3.4 4.7-4.8Z"/>
     <path d="M23 11c-5.3 1.5-9 5.3-9 11a5 5 0 1 0 6-5c.5-1.6 1.6-2.7 4-4Z"/>
    </g>
    <path fill="var(--icon-gold)" d="M23 1.5q.8 5.5 6 6.5-5.2 1-6 6.5Q22 9 17 8q5-1 6-6.5Z"/>
   </svg>`;
   heading.insertBefore(random,add);
   let last;
   random.onclick=()=>{
    const cards=[...shelf.querySelectorAll('blockquote')];
    const pool=cards.length>1?cards.filter(card=>card!==last):cards;
    const card=pool[Math.floor(Math.random()*pool.length)];
    if(!card)return;
    last?.classList.remove('quote-pick');
    last=card;
    const details=card.closest('details');
    if(details){
     details.classList.add('instant-open');
     details.open=true
    }
    card.classList.add('quote-pick');
    const move=()=>{if(card.isConnected&&card===last){
     card.querySelector('.copy-quote').focus({preventScroll:true});
     card.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
    }};
    requestAnimationFrame(()=>{move();details?.classList.remove('instant-open')})
   }
  }
  const fold=element('button','Свернуть все');
  fold.type='button';fold.className='fold-all';fold.hidden=true;
  shelf.before(fold);
  const expanded=()=>!shelf.querySelector('details:not([open])');
  function updateFold(){fold.textContent=expanded()?'Свернуть все':'Развернуть все'}
  fold.onclick=()=>{
   const open=!expanded();
   for(const node of shelf.querySelectorAll('details'))node.open=open;
   updateFold()
  };
  function draw(){
   const url=new URL(location.href);
   for(const [key,value] of [['year',year.value],['book',book.value]]){
    if(value)url.searchParams.set(key,value);else url.searchParams.delete(key)
   }
   history.replaceState(null,'',url);
   shelf.replaceChildren();
   for(const b of books){
    if((year.value&&year.value!==when(b))||(book.value&&book.value!==b.book_id))continue;
    const section=element('section',''),head=element('header',''),label=element('div','');
    if(b.covers?.[0]){const img=new Image();img.src=b.covers[0].src;img.alt='';img.loading='lazy';head.append(img)}
    label.append(element('h2',b.title),element('span',[b.author,when(b)].filter(Boolean).join(' · ')));
    head.append(label);section.append(head);
    if(casting){
     const update=data=>{
      groups.set(b.book_id,data.casting);
      section.querySelector('.cast-groups').replaceWith(bookExtras.castCards(data.casting,b,update));
      if(b===current[0])bookExtras.quotes(document.getElementById('currentQuotes'),b)
     };
     section.append(bookExtras.castCards(groups.get(b.book_id),b,update))
    }else if(music){
     section.className='playlist';
     for(const song of groups.get(b.book_id).slice().reverse())section.append(songRow(song))
    }else if(questions){
     section.className='discussion-book';
     const entries=groups.get(b.book_id)||[];
     if(b===reading){
      const tag=element('span','Сейчас читаем');
      tag.className='discussion-tag';
      label.prepend(tag)
     }
     if(entries.length){
      const n=entries.length;
      const ending=n%100>=11&&n%100<=14?'ов':n%10===1?'':[2,3,4].includes(n%10)?'а':'ов';
      const count=element('span',n+' вопрос'+ending);
      count.className='discussion-count';
      label.append(count);
      const list=element('ol','');
      list.className='discussion-list';
      for(const question of entries)list.append(element('li',question));
      if(b===reading){
       const start=element('button','Начать обсуждение');
       start.type='button';start.className='btn-primary discuss-start';
       start.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 32 30" aria-hidden="true"><rect x="4" y="5" width="17" height="21" rx="4" transform="rotate(-13 12 15)" fill="var(--icon-pink)"/><g transform="rotate(10 19 14)"><rect x="10" y="3" width="17" height="22" rx="4" fill="var(--paper)"/><path d="M16 11a3 3 0 1 1 4 3q-1.5.5-1.5 2M18.5 19v.3"/></g></svg>');
       start.setAttribute('aria-haspopup','dialog');
       const labelNode=start.lastChild;
       const updateStart=()=>{
        const deck=decks.get(b.book_id);
        labelNode.textContent=deck?.source===JSON.stringify(entries)&&deck.cards.length>1?'Продолжить обсуждение':'Начать обсуждение'
       };
       updateStart();
       start.onclick=()=>{discuss(b,entries);updateStart()};
       section.append(start)
      }
      section.append(list)
     }else{
      const empty=element('p','Что хочется обсудить на встрече? Нажми «+», чтобы задать первый вопрос анонимно');
      empty.className='discussion-empty';
      section.append(empty)
     }
    }else for(const q of groups.get(b.book_id))section.append(quoteCard(q,b));
    if(casting||!book.value){
     const details=element('details',''),summary=element('summary','');
     details.open=!questions||b===reading;details.ontoggle=updateFold;
     summary.append(head);section.prepend(details);
     details.append(summary,...Array.from(section.children).slice(1))
    }
    shelf.append(section)
   }
   fold.hidden=!!book.value||shelf.childElementCount<2;updateFold()
  }
  function options(selected){
   book.replaceChildren(new Option('Все книги',''));
   for(const b of books.filter(b=>!year.value||year.value===when(b)).sort((a,b)=>a.title.localeCompare(b.title,'ru')))
    book.add(new Option(b.title,b.book_id));
   book.value=selected;
   if(book.selectedIndex<0)book.value='';
   for(const field of [book,year])field.dispatchEvent(new Event('refresh'));
   draw()
  }
  year.onchange=()=>options('');
  book.onchange=draw;
  filters.hidden=false;
  options(params.get('book')||'')
 }catch{if(token===revision)shelf.textContent='Не удалось загрузить '+items+'. Обнови страницу'}
 }
})();
