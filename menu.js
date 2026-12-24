/* HAMBURGER MENU */
const hamburger = document.getElementById('navHamburger');
const navLinks = document.getElementById('navLinks');
if (hamburger && navLinks) {
  hamburger.addEventListener('click', () => {
    hamburger.classList.toggle('open');
    navLinks.classList.toggle('open');
    hamburger.setAttribute('aria-expanded', hamburger.classList.contains('open'));
  });
  // Закрываем меню при клике на ссылку
  navLinks.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => {
      hamburger.classList.remove('open');
      navLinks.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
    });
  });
}


document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&navLinks.classList.contains('open')){hamburger.click();hamburger.focus()}
});
document.addEventListener('click',e=>{
 if(!e.target.closest('.club-nav')&&navLinks.classList.contains('open'))hamburger.click();
});

// Одна форма для всех страниц клуба.
(() => {
  const panel = document.createElement('dialog');
  panel.id = 'joinDialog';
  panel.setAttribute('aria-labelledby', 'joinTitle');
  panel.innerHTML = `
    <div class="join-head">
      <h2 id="joinTitle">Вступить в <em>клуб</em></h2>
      <button type="button" aria-label="Закрыть заявку" autofocus>×</button>
    </div>
    <p>Расскажи, что любишь читать, и оставь контакт. Мы напишем тебе о ближайшей встрече.</p>
    <form id="joinForm">
      <label>Как тебя зовут?
        <input required name="name" autocomplete="given-name" placeholder="Имя" pattern=".*\\S.*">
      </label>
      <label>Telegram или Instagram
        <input required name="contact" placeholder="@username" pattern=".*\\S.*">
      </label>
      <label>Как тебе удобнее участвовать?
        <select required name="format">
          <option value="">Выбери формат</option>
          <option>Приду лично</option>
          <option>Буду онлайн</option>
          <option>Оба варианта</option>
        </select>
      </label>
      <label>Что любишь читать?
        <textarea required name="fav" rows="2" placeholder="Любимая книга или жанр"></textarea>
      </label>
      <label class="consent"><input type="checkbox" required>Я согласна на обработку персональных данных.</label>
      <button type="submit" class="form-submit">Отправить заявку →</button>
    </form>
    <div role="status"></div>`;
  document.body.append(panel);
  const form = panel.querySelector('form');
  const status = panel.querySelector('[role=status]');
  const close = panel.querySelector('.join-head button');
  const open = () => {
    if (panel.open) return;
    panel.showModal();
    panel.scrollTop = 0;
  };
  document.querySelectorAll('a[href="#join"]').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      if (link.closest('.nav-links') && hamburger.offsetWidth) hamburger.focus();
      open();
    });
  });
  const fromHash = () => {
    if (location.hash === '#join') {
      history.replaceState(null, '', location.pathname + location.search);
      open();
    }
  };
  window.addEventListener('hashchange', fromHash);
  fromHash();
  close.onclick = () => panel.close();
  panel.addEventListener('click', e => {
    if (e.target !== panel) return;
    const rect = panel.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) panel.close();
  });
  form.oninput = () => {
    status.textContent = '';
    form.elements.fav.setCustomValidity('');
  };
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    for (const key in fields) fields[key] = fields[key].trim();
    if (!fields.fav) {
      form.elements.fav.setCustomValidity('Укажи название любимой книги или любимый жанр.');
      form.reportValidity();
      return;
    }
    if (['localhost','127.0.0.1','[::1]',''].includes(location.hostname)) {
      status.textContent = 'Локальный просмотр. Заявка не отправлена.';
    } else {
      const submit = form.querySelector('button');
      submit.disabled = true;
      try {
        const response = await fetch('https://bkspletnitsy.netlify.app/.netlify/functions/send', {
          method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(fields)
        });
        if (!response.ok) throw Error();
        form.reset();
        form.hidden = true;
        status.textContent = 'Спасибо за заявку! Скоро напишем тебе. ♡';
      } catch {
        status.textContent = 'Заявку не удалось отправить. Попробуй ещё раз.';
      } finally { submit.disabled = false; }
    }
    status.scrollIntoView({block:'nearest'});
  });
})();
