let currentBookKey = '';
let lastSavedBookKey = null;
let currentStarRating = 0;
let allVotes = [];
let sharedArchive = {};
let ratingsStorageMode = 'local';

function getRatingColor(r) {
  return r >= 8 ? '#ae1852' : r >= 6 ? '#b54c71' : '#8b566d';
}

function getArchivedRating(bookTitle, bookAuthor) {
  const bookKey = `${bookTitle}|${bookAuthor}`;
  const sharedArchived = typeof sharedArchive === 'object' ? sharedArchive[bookKey] : null;

  if (sharedArchived && sharedArchived.rating !== null && sharedArchived.rating !== undefined) {
    return sharedArchived.rating;
  }

  const archiveKey = `archive_${bookKey}`;
  const archived = readJsonFromStorage(archiveKey, null);
  return archived ? archived.rating : null;
}

function historyRatingColor(r) { return getRatingColor(r); }

// ---- CURRENT BOOK RATING SYSTEM ----
const SITE_BASE = window.location.hostname.endsWith('github.io')
  ? `/${window.location.pathname.split('/').filter(Boolean)[0] || ''}`.replace(/\/$/, '')
  : '';
const STATIC_RATINGS_URL = `${SITE_BASE}/_data/ratings.json`;
const NETLIFY_FUNCTIONS_BASE = 'https://bkspletnitsy.netlify.app/.netlify/functions';
const SHARED_RATINGS_API = window.RATINGS_API_URL || `${NETLIFY_FUNCTIONS_BASE}/ratings`;

function normalizeAuthorText(authorText = '') {
  return authorText.replace(/^by\s+/i, '').trim();
}

function escapeHtml(value = '') {
  const div = document.createElement('div');
  div.textContent = value;
  return div.innerHTML;
}

function readJsonFromStorage(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (error) {
    console.warn(`Invalid localStorage value for "${key}", resetting it.`, error);
    try {
      localStorage.removeItem(key);
    } catch {}
    return fallback;
  }
}

function readStringFromStorage(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw !== null ? raw : fallback;
  } catch {
    return fallback;
  }
}

function findLegacyBookVoteKey() {
  try {
    const voteKeys = Object.keys(localStorage).filter(key => key.includes('|') && !key.startsWith('archive_') && key !== 'lastSavedBookKey');
    return voteKeys.length === 1 ? voteKeys[0] : null;
  } catch {
    return null;
  }
}

function setRatingStatus(message, isShared = false) {
  const statusEl = document.getElementById('ratingStatus');
  if (!statusEl) return;

  statusEl.textContent = message;
  statusEl.style.color = isShared ? 'var(--rose)' : '#7a6a72';
}

function normalizeStoredRatings(data = {}) {
  return {
    currentBookKey: typeof data.currentBookKey === 'string' ? data.currentBookKey : '',
    currentVotes: Array.isArray(data.currentVotes) ? data.currentVotes : [],
    archive: data.archive && typeof data.archive === 'object' ? data.archive : {}
  };
}

async function loadSharedRatingsFromApi(title, author) {
  if (!SHARED_RATINGS_API) return false;

  const url = `${SHARED_RATINGS_API}?bookKey=${encodeURIComponent(currentBookKey)}&title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}`;
  const response = await fetch(url, { cache: 'no-store' });

  if (!response.ok) {
    throw new Error(`Shared ratings API returned ${response.status}`);
  }

  const payload = await response.json();
  if (!payload.ok) {
    throw new Error(payload.error || 'Shared ratings API error');
  }

  const data = normalizeStoredRatings(payload);
  sharedArchive = data.archive;
  allVotes = data.currentBookKey === currentBookKey ? data.currentVotes : [];
  ratingsStorageMode = payload.storage === 'shared' ? 'shared' : 'readonly';

  if (ratingsStorageMode === 'shared') {
    setRatingStatus('Оценки видны всем участницам.', true);
  } else {
    setRatingStatus('Показаны последние сохранённые оценки клуба.', true);
  }

  try {
    localStorage.setItem(currentBookKey, JSON.stringify(allVotes));
  } catch {}

  return true;
}

async function loadSharedRatingsFromStaticFile() {
  const response = await fetch(`${STATIC_RATINGS_URL}?t=${Date.now()}`, { cache: 'no-store' });

  if (!response.ok) {
    throw new Error(`Static ratings file returned ${response.status}`);
  }

  const data = normalizeStoredRatings(await response.json());
  sharedArchive = data.archive;

  if (data.currentBookKey === currentBookKey) {
    allVotes = data.currentVotes;
    ratingsStorageMode = 'readonly';
    setRatingStatus('Показаны последние сохранённые оценки клуба.', true);
    return true;
  }

  return false;
}

async function loadVotesForCurrentBook(title, author) {
  if (!SHARED_RATINGS_API) {
    allVotes = readJsonFromStorage(currentBookKey, []);
    ratingsStorageMode = 'local';
    setRatingStatus('В локальной версии оценки видны только в этом браузере.');
    return;
  }
  try {
    const sharedLoaded = await loadSharedRatingsFromApi(title, author);
    if (sharedLoaded) return;
  } catch (error) {
    console.warn('Shared ratings API unavailable:', error);
  }

  try {
    const staticLoaded = await loadSharedRatingsFromStaticFile();
    if (staticLoaded) return;
  } catch (error) {
    console.warn('Static shared ratings unavailable:', error);
  }

  allVotes = readJsonFromStorage(currentBookKey, []);
  ratingsStorageMode = 'local';

  if (window.location.hostname.endsWith('github.io')) {
    setRatingStatus('Оценки пока сохраняются только в этом браузере.', false);
  } else {
    setRatingStatus('Сервер недоступен. Пока оценки сохраняются только на этом устройстве.', false);
  }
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
  const persistedLastSavedKey = readStringFromStorage('lastSavedBookKey', null);
  const previousBookKey = persistedLastSavedKey || findLegacyBookVoteKey();

  if (previousBookKey && previousBookKey !== newBookKey) {
    archivePreviousBookRating(previousBookKey);
  }

  lastSavedBookKey = newBookKey;
  currentBookKey = newBookKey;
  updateBookFeature();
  try {
    localStorage.setItem('lastSavedBookKey', newBookKey);
  } catch {}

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

  if (bookChanged) {
    currentStarRating = 0;
    const nameInput = document.getElementById('nameInput');
    if (nameInput) nameInput.value = '';
  }

  await loadVotesForCurrentBook(title, author);
  updateStarDisplay();
  renderVotes();
  window.renderBooks?.();
  window.renderHistory?.();
}

function archivePreviousBookRating(bookKey) {
  const votes = readJsonFromStorage(bookKey, []);

  if (votes.length === 0) return;

  const [title, author] = bookKey.split('|');
  const avgRating = parseFloat((votes.reduce((sum, vote) => sum + vote.rating, 0) / votes.length).toFixed(2));

  const archiveKey = `archive_${bookKey}`;
  const archivedData = {
    title,
    author,
    rating: avgRating,
    voteCount: votes.length,
    votes,
    archivedDate: new Date().toISOString()
  };

  localStorage.setItem(archiveKey, JSON.stringify(archivedData));
  sharedArchive[bookKey] = archivedData;
  localStorage.removeItem(bookKey);

  console.log(`📚 Оценки для "${title}" архивированы с рейтингом ${avgRating}`);
}

function getCurrentBookKey() {
  return currentBookKey;
}

setInterval(() => {
  loadCurrentBookData();
}, 15000);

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

function renderVotes() {
  const votesList = document.getElementById('votesList');
  if (!votesList) return;
  const n = allVotes.length;
  const plural = new Intl.PluralRules('ru').select(n);
  document.getElementById('voteCount').textContent = n ? n+' '+({one:'оценка',few:'оценки',many:'оценок'})[plural] : 'Оценок пока нет';
  document.getElementById('voteDetails').hidden = !n;
  if (!n) {
    votesList.replaceChildren();
    document.getElementById('avgRating').textContent = '—';
    return;
  }

  allVotes.sort((a, b) => b.rating - a.rating);
  votesList.innerHTML = allVotes.map(vote => `
    <div class="vote-item">
      <div class="vote-name-rating">
        <div class="vote-name">${escapeHtml(vote.name)}</div>
        <div class="vote-rating">${ratingStar()}${vote.rating}</div>
      </div>
      <button class="vote-delete" type="button" aria-label="Удалить оценку" onclick="deleteVote(${Number(vote.id)})">✕</button>
    </div>
  `).join('');

  const avg = (allVotes.reduce((sum, vote) => sum + vote.rating, 0) / allVotes.length).toFixed(2);
  document.getElementById('avgRating').textContent = Number(avg).toLocaleString('ru-RU');
}

async function persistSharedVote(action, payload = {}) {
  if (!SHARED_RATINGS_API) {
    localStorage.setItem(currentBookKey, JSON.stringify(allVotes));
    setRatingStatus(action === 'upsertVote' ? 'Оценка сохранена в этом браузере.' : 'Оценка удалена из этого браузера.');
    return true;
  }

  const [title, author] = currentBookKey.split('|');
  const response = await fetch(SHARED_RATINGS_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action,
      bookKey: currentBookKey,
      title,
      author,
      ...payload
    })
  });

  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(result.error || `Shared save failed with status ${response.status}`);
  }

  const data = normalizeStoredRatings(result);
  sharedArchive = data.archive;
  allVotes = data.currentBookKey === currentBookKey ? data.currentVotes : allVotes;
  ratingsStorageMode = 'shared';
  setRatingStatus('Оценки видны всем участницам.', true);
  localStorage.setItem(currentBookKey, JSON.stringify(allVotes));

  return true;
}

async function submitRating() {
  const nameInput = document.getElementById('nameInput');
  const submitButton = document.getElementById('submitRating');
  const name = nameInput?.value.trim();

  if (!name) {
    alert('Пожалуйста, введи имя.');
    return;
  }

  if (!currentStarRating) {
    alert('Пожалуйста, выбери оценку.');
    return;
  }

  const existingIndex = allVotes.findIndex(vote => vote.name.toLowerCase() === name.toLowerCase());
  if (existingIndex >= 0) {
    allVotes[existingIndex].rating = currentStarRating;
  } else {
    allVotes.push({
      id: Date.now(),
      name,
      rating: currentStarRating
    });
  }

  const originalText = submitButton?.textContent;
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = 'Сохраняем…';
    submitButton.style.opacity = '0.8';
  }

  try {
    await persistSharedVote('upsertVote', { name, rating: currentStarRating });
  } catch (error) {
    console.warn('Shared save failed, falling back to local storage:', error);
    localStorage.setItem(currentBookKey, JSON.stringify(allVotes));
    ratingsStorageMode = 'local';
    setRatingStatus('Сервер недоступен. Оценка сохранена только в этом браузере.', false);
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = originalText;
      submitButton.style.opacity = '';
    }
  }

  currentStarRating = 0;
  if (nameInput) nameInput.value = '';
  updateStarDisplay();
  renderVotes();
}

async function deleteVote(id) {
  allVotes = allVotes.filter(vote => vote.id !== id);

  try {
    await persistSharedVote('deleteVote', { id });
  } catch (error) {
    console.warn('Shared delete failed, falling back to local storage:', error);
    localStorage.setItem(currentBookKey, JSON.stringify(allVotes));
    ratingsStorageMode = 'local';
    setRatingStatus('Сервер недоступен. Изменения сохранены только на этом устройстве.', false);
  }

  renderVotes();
}

loadCurrentBookData().catch(error => {
  if (!currentBookKey) return contentError(error);
  console.warn('Current book initialization failed:', error);
  allVotes = readJsonFromStorage(currentBookKey, []);
  ratingsStorageMode = 'local';
  setRatingStatus('Не удалось загрузить оценки. Обнови страницу.', false);
  updateStarDisplay();
  renderVotes();
  window.renderBooks?.('all');
  window.renderHistory?.();
});

/* CHANGE BOOK FUNCTION */
async function changeCurrentBook(newTitle, newAuthor) {
  archivePreviousBookRating(currentBookKey);

  currentBookKey = `${newTitle}|${newAuthor}`;
  updateBookFeature();
  lastSavedBookKey = currentBookKey;

  document.querySelectorAll('#currentBookTitle').forEach(el => {
    el.textContent = newTitle;
  });

  document.querySelectorAll('#currentBookAuthor').forEach((el, index) => {
    el.textContent = newAuthor;
  });

  currentStarRating = 0;
  if(document.getElementById('nameInput')) document.getElementById('nameInput').value = '';

  try {
    await persistSharedVote('syncBook');
  } catch (error) {
    allVotes = readJsonFromStorage(currentBookKey, []);
  }

  await loadVotesForCurrentBook(newTitle, newAuthor);
  updateStarDisplay();
  renderVotes();
  window.renderBooks?.();
  window.renderHistory?.();
}
