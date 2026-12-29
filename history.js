let historyData = [];
window.setHistory = rows => { historyData = rows; };

function meetingRow(entry) {
  const rating = entry.rating ?? null;
  const score = rating == null ? '—' : Number(rating).toLocaleString('ru-RU', {maximumFractionDigits:2});
  const date = entry.date.replace(/ \d{4}$/, '');
  const number=entry.meeting_number==null ? '' : `<span class="archive-number"${entry.number_estimated?' data-tip="Номер рассчитан по месяцам встреч"':''}>№ ${entry.meeting_number}</span>`;
  return `<li class="archive-row">
    <span class="archive-date">${number}${escapeHtml(date)}</span>
    <div><strong>${escapeHtml(entry.title)}</strong><span class="archive-author">${escapeHtml(entry.author)}</span></div>
    <span class="archive-score" aria-label="${rating == null ? 'Без оценки' : 'Оценка ' + score + ' из 10'}">${rating == null ? '' : ratingStar()}${score}</span>
  </li>`;
}

function renderHistory() {
  const recent = document.getElementById('recentMeetings');
  if (recent) {
    recent.innerHTML = historyData.slice(0, 3).map(meetingRow).join('');
    return;
  }
  const years = [...new Set(historyData.map(entry => entry.date.slice(-4)))].sort();
  const nav = document.querySelector('.archive-years');
  const list = document.getElementById('allMeetings');
  if (!nav.childElementCount) {
    nav.innerHTML = years.map(year => `<a href="#year-${year}">${year}</a>`).join('');
  }
  let photoIndex=0;
  for(const year of years){
    const rows=historyData.filter(entry=>entry.date.endsWith(year)).reverse();
    let section=document.getElementById('year-'+year);
    if(!section){
      section=document.createElement('section');
      section.className='chapter';section.id='year-'+year;
      section.innerHTML=`<h2>${year}</h2>
        ${(memories[year]||[]).map(memoryCard).join('')}
        <details class="year-index"><summary>Все встречи за ${year} год</summary><ol class="archive-list"></ol></details>`;
      list.append(section);
      section.querySelectorAll('.memory').forEach(card=>revealMemories?.observe(card));
    }
    for(const photo of section.querySelectorAll('.snapshot')){
      photo.classList.toggle('lean-left',photoIndex++%2===0);
    }
    section.querySelector('ol').innerHTML=rows.map(meetingRow).join('');
  }
}

const revealMemories=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(!entry.isIntersecting)continue;
    entry.target.classList.add('arrived');
    revealMemories.unobserve(entry.target);
  }
},{rootMargin:'0px 0px -5% 0px'});

const memories={
  2023:[
    ['7 июля','Наша первая встреча',[],['Камень, ножницы, бумага']],
    ['1 ноября','В гостях у фейри',[['2023-11-acotar.jpg','«Королевство шипов и роз» и какао с маршмеллоу',960,1280]]]
  ],
  2024:[
    ['Июль · День рождения','Нам год!',[],['Поющие в терновнике','В чужих туфлях','Искренне твоя']],
    ['16 ноября','Кинг за нашим столом',[[7,'«Долорес Клейборн» на столе',1280,964]]]
  ],
  2025:[
    ['Январь','Новый год со сплетницами',[[6,'Новогодняя встреча',960,1280],[5,'Не осудим, но обсудим',960,1280]]],
    ['Июль · День рождения','Два года вместе',[[4,'Обсуждаем Ричарда Османа',960,1280]]],
    ['24 августа','После «Метро 2033»',[['photo_2025-08-24_14-03-56','Все вместе после встречи',960,1280]]],
    ['18 октября','За круглым столом',[[3,'«Проект „Аве Мария“»',1280,960]]]
  ],
  2026:[
    ['Январь','Все в кадре',[[1,'Зеркальное селфи всей компанией',960,1280]]],
    ['2026 · Поход в кино','С книжной полки на большой экран',[[11,'Прогулка перед сеансом',959,1280]]],
    ['7 июня','На связи',[[8,'«Внучка» на расстоянии',1280,586]]],
    ['Июль · День рождения','Три года и 896 страниц',[],['Волшебная гора']],
    ['23 августа','Встреча в Китае',[[10,'«Океан на двоих» в Китае',960,1280]]],
    ['Сентябрь','Ещё немного лета',[[9,'Книжный клуб под открытым небом',1280,960]]],
    ['26 декабря · Встреча № 40','Задача трёх тел',[['2026-12-gifts.jpg','Новогодние подарки на встрече клуба',2688,3584],['2026-12-three-body.jpg','«Задача трёх тел» на фоне видеовстречи',2688,4032]]]
  ]
};
function memoryCard([date,title,photos,books=[]]){
  const art=books.map(name=>{
    const cover=historyData.find(b=>b.title===name)?.covers?.[0];
    return cover?`<img loading="lazy" src="${escapeHtml(cover.src)}" alt="${escapeHtml(name)}">`:''
  }).join('');
  const pictures=photos.map(([id,label,width,height])=>`<button type="button" class="snapshot${height>width?' portrait':''}" aria-haspopup="dialog">
      <img loading="lazy" width="${width}" height="${height}" src="images/gallery/${typeof id==='number'?'photo'+id+'.webp':id.includes('.')?id:id+'.webp'}" alt="${label}"></button>`).join('');
  return `<div class="memory${date.includes('День рождения')?' birthday':''}">
    <div><div class="memory-date">${date}</div><h3>${title}</h3></div>
    <div class="memory-art">
      ${art?'<div class="memory-covers">'+art+'</div>':''}
      ${pictures?'<div class="snapshots">'+pictures+'</div>':''}
    </div>
  </div>`;
}

const album=document.getElementById('album');
if(album){
  let index=0;
  function showPhoto(n){
    const photos=document.querySelectorAll('.snapshot img');
    index=(n+photos.length)%photos.length;
    const img=album.querySelector('img');
    img.src=photos[index].src;img.alt=photos[index].alt;
    if(!album.open)album.showModal();
  }
  document.getElementById('allMeetings').addEventListener('click',event=>{
    const button=event.target.closest('.snapshot');
    if(button)showPhoto([...document.querySelectorAll('.snapshot')].indexOf(button));
  });
  album.querySelector('.lightbox-close').onclick=()=>album.close();
  album.querySelector('.lightbox-prev').onclick=()=>showPhoto(index-1);
  album.querySelector('.lightbox-next').onclick=()=>showPhoto(index+1);
  album.onclick=e=>{if(e.target===album)album.close()};
  album.onkeydown=e=>{
    if(e.key==='ArrowRight')showPhoto(index+1);
    if(e.key==='ArrowLeft')showPhoto(index-1);
  };
}
