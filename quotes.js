function revealLibraryPanel(panel){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches||!panel.animate)return;
 panel.animate([{opacity:.35,translate:'0 6px'},{opacity:1,translate:'0 0'}],{duration:190,easing:'ease-out'})
}
(()=>{
 const nav=document.querySelector('.library-nav'),panel=document.querySelector('.quote-library');
 const catalog=document.getElementById('catalogPanel'),filters=panel.querySelector('.quote-filters');
 const titles={books:'Наши книги',songs:'Любимые песни',quotes:'Любимые цитаты',questions:'Вопросы для обсуждения',casting:'Книжный кастинг'};
 const wrap=document.getElementById('library');
 const tab=url=>url.searchParams.get('tab')||'books';
 const saved=new Map();
 let active,revision=0;
 function show(){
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
  if(!main)load(active,revision);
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
 async function load(kind,token){
 filters.hidden=true;
 const heading=panel.querySelector('.collection-heading');
 heading.querySelector('.library-action')?.remove();
 panel.querySelector('.fold-all')?.remove();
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
  const side=casting?outsideBooks.flatMap(b=>b.volumes.map(([title,,image],i)=>({
   title,author:b.author,book_id:'side-'+b.ids[i],covers:[{src:'images/covers/extra/'+image}]
  }))):[];
  const all=[...current,...discussed,...side];
  const add=libraryAction({songs:'Добавить песню',quotes:'Добавить цитату',questions:'Добавить вопрос',casting:'Добавить в кастинг'}[kind]);
  if(!questions||current.length)heading.append(add);
  add.onclick=()=>{
   const selection=questions?current[0]:{options:[...all].sort((a,b)=>a.title.localeCompare(b.title,'ru')),book_id:filters.hidden?'':book.value};
   function refresh(data,saved,id){
    if(id===current[0]?.book_id&&!questions){
     if(music)mountSongs(document.getElementById('currentSongs'),current[0]);
     else bookExtras.quotes(document.getElementById('currentQuotes'),current[0])
    }
    if(token!==revision)return;
    rememberView({year:null,book:null});
    show()
   }
   if(music)mountSongs.open(selection,refresh);
   else bookExtras.addEntry(selection,questions?'question':casting?'casting':'quote',refresh)
  };
  const books=all.filter(b=>groups.get(b.book_id)?.length);
  if(!books.length){shelf.textContent=casting?'Здесь появятся ваши варианты актёров для книжных героев':questions?'Здесь появятся анонимные вопросы к встречам':'Здесь появятся первые '+items+' клуба';return}
  const when=b=>b.discussion_date?.slice(-4)||String(b.year||b.discussion_month?.slice(-4)||'');
  year.replaceChildren(new Option('Все годы',''));
  for(const y of [...new Set(books.map(when))].filter(Boolean).sort().reverse())year.add(new Option(y,y));
  const params=new URLSearchParams(location.search);
  year.value=params.get('year')||'';
  if(year.selectedIndex<0)year.value='';
  const fold=element('button','Свернуть все');
  fold.type='button';fold.className='fold-all';fold.hidden=true;
  if(!casting)shelf.before(fold);
  const expanded=()=>shelf.querySelector('details[open]');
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
     section.append(bookExtras.castCards(groups.get(b.book_id)))
    }else if(music){
     section.className='playlist';
     for(const song of groups.get(b.book_id).slice().reverse())section.append(songRow(song))
    }else if(questions){
     const list=element('ol','');
     for(const question of groups.get(b.book_id))list.append(element('li',question));
     section.append(list)
    }else for(const q of groups.get(b.book_id)){
     const block=element('blockquote',q.text);
     block.append(element('cite',q.name));section.append(block)
    }
    if(!casting&&!book.value){
     const details=element('details',''),summary=element('summary','');
     details.open=true;details.ontoggle=updateFold;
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
