let historyData = [];
window.setHistory = rows => { historyData = rows; };

function meetingRow(entry) {
  const rating = entry.rating ?? getArchivedRating(entry.title, entry.author) ?? (entry.legacy_key ? getArchivedRating(entry.legacy_key.title,entry.legacy_key.author) : null);
  const score = rating == null ? '—' : Number(rating).toLocaleString('ru-RU', {maximumFractionDigits:2});
  const date = entry.date.replace(/ \d{4}$/, '');
  const number=entry.meeting_number==null ? '' : `<span class="archive-number"${entry.number_estimated?' title="Номер рассчитан по месяцам встреч"':''}>№ ${entry.meeting_number}</span>`;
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
  const years = [...new Set(historyData.map(entry => entry.date.slice(-4)))];
  const nav = document.querySelector('.archive-years');
  if (!nav.childElementCount) {
    nav.innerHTML = years.map(year => `<a href="#year-${year}">${year}</a>`).join('');
  }
  document.getElementById('allMeetings').innerHTML = years.map(year => `
    <section class="meeting-card" id="year-${year}">
      <h2>${year}</h2>
      <ol class="archive-list">${historyData.filter(entry => entry.date.endsWith(year)).map(meetingRow).join('')}</ol>
    </section>`).join('');
}
