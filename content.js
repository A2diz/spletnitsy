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
    if(m?.precision==='day')book.discussion_date=formatDate(m.date);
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
  block.querySelector('.book-blurb').replaceChildren(...(book.description || '').split('\n\n').map(text => {
    const p = document.createElement('p');
    p.textContent = text;
    return p;
  }));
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
