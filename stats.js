function summarize(books,meetings){
 const ids=new Set(books.map(b=>b.book_id));
 const rated=books.filter(b=>Number.isFinite(b.rating)).sort((a,b)=>b.rating-a.rating);
 const sum=(rows,key)=>rows.reduce((n,b)=>n+(b[key]||0),0);
 const count=key=>{
  const counts=new Map();
  for(const book of books)for(const value of new Set([book[key]].flat().filter(Boolean)))counts.set(value,(counts.get(value)||0)+1);
  return [...counts].sort(([a,x],[b,y])=>y-x||a.localeCompare(b,'ru'))
 };
 return {
  rated,average:rated.length?sum(rated,'rating')/rated.length:null,
  meetings:meetings.filter(m=>m.status==='past'&&m.book_ids.some(id=>ids.has(id))).length,
  pages:sum(books,'print_pages'),minutes:sum(books,'audio_minutes'),
  countries:count('author_country'),genres:count('genres'),tropes:count('tropes'),
  volumes:books.filter(b=>b.print_pages).sort((a,b)=>b.print_pages-a.print_pages),
  editions:books.filter(b=>b.publication_year).sort((a,b)=>a.publication_year-b.publication_year),
  films:books.filter(b=>b.adaptations?.length).length
 }
}
if(typeof module!=='undefined')module.exports={summarize};
else startRecap().catch(e=>{document.querySelector('#report').replaceChildren();contentError(e)});

async function startRecap(){
 const [{discussed},archive]=await Promise.all([loadCatalog(),readContent('meetings')]);
 const past=archive.meetings.filter(m=>m.status==='past');
 const dates=new Map(past.flatMap(m=>m.book_ids.map(id=>[id,m.date])));
 const months=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
 for(const b of discussed){
  const date=dates.get(b.book_id);
  if(date)b.year=Number(date.slice(0,4));
  b.month=date?Number(date.slice(5,7))-1:months.findIndex(m=>m.startsWith(b.catalog_date.slice(0,3)))
 }
 const years=[...new Set(discussed.map(b=>b.year))].sort((a,b)=>b-a);
 const periods=document.querySelector('#periods'),report=document.querySelector('#report');
 const fmt=n=>n==null?'—':n.toLocaleString('ru-RU',{maximumFractionDigits:2});
 const plural=new Intl.PluralRules('ru');
 const unit=(n,a,b,c)=>({one:a,few:b,other:c,many:c}[plural.select(n)]);
 const word=(n,...forms)=>fmt(n)+' '+unit(n,...forms);
 const booksLabel=n=>word(n,'книга','книги','книг');
 const text=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const cover=b=>'<img alt="" src="'+text(b.covers[0].src)+'">';
 const icons={
  book:'<path fill="#ffb5ce" d="M16 27Q10 22 2 24V6Q10 4 16 10Q22 4 30 6V24Q22 22 16 27ZM16 10V27"/><path d="M6 11l6 2m-6 3 6 2m8-5 6-2m-6 7 6-2"/>',
  date:'<rect x="3" y="6" width="26" height="23" rx="5" fill="#ffe5ae"/><path d="M3 13h26M10 3v6m12-6v6"/><path fill="#ff94b7" d="M16 25c-10-6-4-11 0-7 4-4 10 1 0 7Z"/>',
  pages:'<path fill="#c6eadc" d="M4 8h19v21H4z"/><path fill="#fff6eb" d="M9 3h13l6 6v16H9ZM22 3v7h6M14 14h9m-9 5h7"/>',
  audio:'<path d="M3 21v-6a13 13 0 0 1 26 0v6"/><rect x="2" y="15" width="8" height="13" rx="4" fill="#d7c3ff"/><rect x="22" y="15" width="8" height="13" rx="4" fill="#d7c3ff"/>'
 };
 const icon=k=>'<svg class="recap-icon" aria-hidden="true" viewBox="0 0 32 32">'+icons[k]+'</svg>';
 const score=n=>'<span class="recap-score">'+ratingStar()+fmt(n)+'</span>';
 const params=new URLSearchParams(location.search);
 const period=params.get('year');
 const current=years.find(y=>String(y)===period)??(period==='all'?'all':years[0]);
 for(const y of [...years,'all']){
  const a=document.createElement('a');a.textContent=y==='all'?'Все годы':y;a.href='?year='+y;
  if(current===y)a.setAttribute('aria-current','page');
  periods.append(a)
 }
 const all=current==='all',books=discussed.filter(b=>all||b.year===current);
 const s=summarize(books,past);
 const top=s.rated.slice(0,3);
 const heroTitle=all?years.at(-1)+'–'+years[0]:current;
 const metric=(k,n,...forms)=>'<div>'+icon(k)+'<span><strong>'+fmt(n)+'</strong> '+unit(n,...forms)+'</span></div>';
 const bars=(items)=>items.map(([name,n])=>`<li><span>${text(name)}</span><b>${n}</b><i style="--width:${100*n/items[0][1]}%"></i></li>`).join('');
 const record=(label,b,value)=>`<div>${cover(b)}<div><small>${label}</small><strong>${text(b.title)}</strong><span>${value}</span></div></div>`;
 report.innerHTML=`
 <section class="recap-hero">
  <div><h2 class="${all?'range':'year'}">${heroTitle}</h2><strong>${booksLabel(books.length)} на нашей полке</strong>
  </div>
  <div class="podium" aria-hidden="true">${top.map(cover).join('')}</div>
 </section>
 <div class="numbers">
 ${metric('book',books.length,'книга','книги','книг')}${metric('date',s.meetings,'встреча','встречи','встреч')}${metric('pages',s.pages,'страница','страницы','страниц')}${metric('audio',s.minutes,'минута','минуты','минут')}
 </div>
 <div class="recap-grid">
  <section class="tempo"><h2>Ритм чтения</h2>
   <div class="recap-toggle"><button aria-pressed="true">Страницы</button><button aria-pressed="false">Часы</button></div>
   <div id="plot"></div>
  </section>
  <section class="best"><h2>Наш пьедестал</h2><ol>${top.map((b,i)=>`<li><em>${s.rated.findIndex(x=>x.rating===b.rating)+1}</em>${cover(b)}<div><strong>${text(b.title)}</strong><small>${text(b.author)}</small></div>${score(b.rating)}</li>`).join('')}</ol>
  </section>
  <section class="genres"><h2>Что читали чаще</h2><ul>${bars(s.genres.slice(0,5))}</ul></section>
  <section class="motifs"><h2>Любимые тропы</h2><div class="motif-tags"></div><div class="motif-books" aria-live="polite"></div></section>
  <section class="records"><h2>Книжные рекорды</h2>
  ${record('Больше всего страниц',s.volumes[0],fmt(s.volumes[0].print_pages)+' стр.')}
  ${record('Меньше всего страниц',s.volumes.at(-1),fmt(s.volumes.at(-1).print_pages)+' стр.')}
  ${record('Самая ранняя публикация',s.editions[0],s.editions[0].publication_year+' год')}
  </section>
  <section class="places"><h2>Откуда авторы</h2><strong>${word(s.countries.length,'страна','страны','стран')}</strong><div class="passport"></div><div class="country-books" aria-live="polite"></div>
  </section>
  <section class="cinema">
   <h2>С полки на экран</h2>
   <details><summary>Посмотреть экранизации · ${booksLabel(s.films)}</summary>
    <ul></ul>
   </details>
  </section>
 </div>
`;
 report.setAttribute('aria-busy','false');
 revealSections('.recap-hero, .numbers, .recap-grid > section');
 bookExtras.cinema(report.querySelector('.cinema details'),books);
 function explore(key,selector,output,counts,match){
  const selected=params.get(key);
  const initial=counts.some(([label])=>label===selected)?selected:counts[0]?.[0];
  const area=report.querySelector(selector),list=report.querySelector(output);
  counts.forEach(([label,n],i)=>{
   const btn=document.createElement('button');
   btn.type='button';btn.innerHTML=text(label)+' <b>'+n+'</b>';
   function select(){
    for(const child of area.children)child.setAttribute('aria-pressed',String(child===btn));
    list.replaceChildren();
    for(const book of books.filter(b=>match(b,label))){
     const item=document.createElement('div');item.innerHTML=cover(book)+'<span>'+text(book.title)+'<small>'+text(book.author)+'</small></span>';
     list.append(item)
    }
   };
   btn.onclick=()=>{select();rememberView({[key]:i?label:null})};
   area.append(btn);
   if(label===initial)select()
  })
 }
 explore('country','.passport','.country-books',s.countries,(b,label)=>b.author_country===label);
 explore('trope','.motif-tags','.motif-books',s.tropes.slice(0,8),(b,label)=>b.tropes?.includes(label));
 const plot=document.querySelector('#plot');
 const labels=all?[...years].reverse():months;
 const groups=labels.map((label,i)=>books.filter(b=>all?b.year===label:b.month===i));
 const switches=document.querySelectorAll('.recap-toggle button');
 function draw(hours){
  switches.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===hours)));
  const values=groups.map(g=>g.reduce((n,b)=>n+(hours?b.audio_minutes:b.print_pages),0));
  const amount=n=>hours?Math.floor(n/60)+' ч '+n%60+' мин':fmt(n)+' стр.';
  const max=Math.max(...values);
  plot.replaceChildren();
  labels.forEach((label,i)=>{
   const btn=document.createElement('div');
   btn.style.setProperty('--height',values[i]/max*78+'%');
   btn.innerHTML='<b>'+fmt(hours?Math.round(values[i]/6)/10:values[i])+'</b><i></i><span>'+(all?label:label.slice(0,3))+'</span>';
   btn.setAttribute('aria-label',label+': '+amount(values[i]));
   btn.setAttribute('role','img');
   btn.classList.toggle('peak',values[i]===max);plot.append(btn)
  });

 }
 switches.forEach((b,i)=>b.onclick=()=>{
  draw(i);
  rememberView({unit:i?'hours':null});
 });
 draw(params.get('unit')==='hours'?1:0)
}
