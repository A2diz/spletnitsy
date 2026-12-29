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

// Только клик, начатый и завершённый на подложке текущего окна.
function backdropDialog(event) {
  const panel=event.target;
  if (!(panel instanceof HTMLDialogElement) || !panel.open) return null;
  const r=panel.getBoundingClientRect();
  return event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom ? panel : null;
}
let pressedBackdrop=null;
document.addEventListener('pointerdown',event=>{pressedBackdrop=backdropDialog(event)},true);
document.addEventListener('click',event=>{
  const panel=backdropDialog(event);
  if(panel && panel===pressedBackdrop)panel.close();
  pressedBackdrop=null;
},true);

// Одна форма для всех страниц клуба.
(() => {
  const panel = document.createElement('dialog');
  panel.id = 'joinDialog';
  panel.setAttribute('aria-labelledby', 'joinTitle');
  panel.innerHTML = `
    <div class="dialog-scroll"><div class="join-head">
      <h2 id="joinTitle">Вступить в <em>клуб</em></h2>
      <button class="dialog-close" type="button" aria-label="Закрыть заявку" autofocus>×</button>
    </div>
    <p>Расскажи, что любишь читать, и оставь контакт. Мы напишем тебе о ближайшей встрече</p>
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
      <label class="consent"><input type="checkbox" required>Я согласна на обработку персональных данных</label>
      <button type="submit" class="form-submit">Отправить заявку →</button>
    </form>
    <div role="status"></div></div>`;
  document.body.append(panel);
  const form = panel.querySelector('form');
  const status = panel.querySelector('[role=status]');
  const close = panel.querySelector('.join-head button');
  const open = () => {
    if (panel.open) return;
    panel.showModal();
    panel.querySelector(".dialog-scroll").scrollTop = 0;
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
  form.oninput = () => {
    status.textContent = '';
    form.elements.fav.setCustomValidity('');
  };
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    for (const key in fields) fields[key] = fields[key].trim();
    if (!fields.fav) {
      form.elements.fav.setCustomValidity('Укажи название любимой книги или любимый жанр');
      form.reportValidity();
      return;
    }
    if (['localhost','127.0.0.1','[::1]',''].includes(location.hostname)) {
      status.textContent = 'Локальный просмотр. Заявка не отправлена';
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
        status.textContent = 'Спасибо за заявку! Скоро напишем тебе ♡';
      } catch {
        status.textContent = 'Заявку не удалось отправить. Попробуй ещё раз';
      } finally { submit.disabled = false; }
    }
    status.scrollIntoView({block:'nearest'});
  });
})();

// Общий список для форм и фильтра. Значение и валидация остаются у select.
function enhanceSelect(select, index) {
  if (!HTMLElement.prototype.showPopover) return;
  const label = select.closest('label');
  const dialog = select.closest('dialog');
  const title = select.getAttribute('aria-label') || label.firstChild.textContent.trim();
  const button = document.createElement('button');
  const caption = document.createElement('span');
  const popup = document.createElement('div');
  const list = document.createElement('div');
  button.type = 'button';
  button.className = 'pick';
  button.setAttribute('role','combobox');
  button.setAttribute('aria-expanded','false');
  button.setAttribute('aria-required',String(select.required));
  button.append(caption);
  popup.popover = 'manual';
  popup.className = 'pick-popup';
  list.id = 'pick-list-' + index;
  list.setAttribute('role','listbox');
  list.setAttribute('aria-label',title);
  button.setAttribute('aria-controls',list.id);
  popup.append(list);
  (dialog || document.body).append(popup);
  select.after(button);
  select.hidden = true;
  if (label) {
    button.id = 'pick-button-' + index;
    label.htmlFor = button.id;
  }

  let active;
  const isOpen = () => popup.matches(':popover-open');
  function close(){
    if (isOpen()) popup.hidePopover();
    button.setAttribute('aria-expanded','false');
    button.removeAttribute('aria-activedescendant');
  }
  function refresh(){
    close();
    button.disabled = select.disabled;
    caption.textContent = select.options[select.selectedIndex]?.textContent || '';
    button.setAttribute('aria-label',title + ', ' + caption.textContent);
    if (select.validity.valid) button.removeAttribute('aria-invalid');
  }
  function highlight(i){
    const choices = list.children;
    active = (i + choices.length) % choices.length;
    const item = choices[active];
    list.querySelector('.highlight')?.classList.remove('highlight');
    item.classList.add('highlight');
    button.setAttribute('aria-activedescendant',item.id);
    const rect=item.getBoundingClientRect(),bounds=list.getBoundingClientRect();
    if(rect.top<bounds.top)list.scrollTop+=rect.top-bounds.top;
    else if(rect.bottom>bounds.bottom)list.scrollTop+=rect.bottom-bounds.bottom;
  }
  function open(){
    list.replaceChildren();
    for (const option of select.options) {
      if (option.disabled || (!option.value && select.required)) continue;
      const item = document.createElement('div');
      item.setAttribute('role','option');
      item.id = list.id + '-' + option.index;
      item.setAttribute('aria-selected',String(option.selected));
      if (option.icon) item.innerHTML = option.icon;
      item.append(document.createTextNode(option.textContent));
      item.onclick = () => {
        select.selectedIndex = option.index;
        select.dispatchEvent(new Event('input',{bubbles:true}));
        select.dispatchEvent(new Event('change',{bubbles:true}));
        button.focus({preventScroll:true});
      };
      list.append(item);
    }
    if (!list.childElementCount) return;
    button.focus({preventScroll:true});
    const rect = button.getBoundingClientRect();
    const bounds = dialog?.getBoundingClientRect();
    const left = (bounds?.left ?? 0) + 12;
    const right = (bounds?.right ?? document.documentElement.clientWidth) - 12;
    const bottom = (bounds?.bottom ?? innerHeight) - 14;
    const top = (bounds?.top ?? 0) + 14;
    const below = bottom - rect.bottom - 6, above = rect.top - top - 6;
    const up = below < Math.min(250,list.childElementCount*44+22) && above > below;
    const width = Math.min(right-left,Math.max(rect.width,202));
    const space = Math.min(372,up ? above : below);
    Object.assign(popup.style,{
      width:width+'px',left:Math.max(left,Math.min(rect.left,right-width))+'px',
      top:up?'auto':rect.bottom+6+'px',bottom:up?innerHeight-rect.top+6+'px':'auto'
    });
    list.style.maxHeight = Math.max(44,Math.floor((space-22)/44)*44)+'px';
    popup.showPopover();
    button.setAttribute('aria-expanded','true');
    highlight(Math.max(0,[...list.children].findIndex(el=>el.getAttribute('aria-selected')==='true')));
  }
  button.onclick = () => isOpen() ? close() : open();
  button.onkeydown = e => {
    if (e.key==='Tab') return close();
    if (['ArrowDown','ArrowUp','Home','End'].includes(e.key)) {
      e.preventDefault();
      if (!isOpen()) {open();return}
      const last = list.childElementCount-1;
      highlight({ArrowDown:active+1,ArrowUp:active-1,Home:0,End:last}[e.key]);
    } else if (isOpen() && ['Escape','Enter',' '].includes(e.key)) {
      e.preventDefault();
      if (e.key==='Escape') close();
      else list.children[active].click();
    }
  };
  document.addEventListener('pointerdown',e=>{
    if (!popup.contains(e.target) && !button.contains(e.target)) close();
  });
  document.addEventListener('scroll',e=>{if(isOpen() && e.target!==list) close()},true);
  window.addEventListener('resize',close);
  dialog?.addEventListener('close',close);
  select.addEventListener('invalid',e=>{
    e.preventDefault();
    button.setAttribute('aria-invalid','true');
    button.focus();
  });
  select.addEventListener('change',refresh);
  select.addEventListener('refresh',refresh);
  select.form?.addEventListener('reset',()=>queueMicrotask(refresh));
  new MutationObserver(refresh).observe(select,{childList:true,attributes:true,attributeFilter:['disabled']});
  refresh();
}
document.querySelectorAll('select').forEach(enhanceSelect);

// A single floating hint, outside scrolling lists and inside the active dialog.
(()=>{
 const tip=document.createElement('div');
 tip.className='club-tip';
 tip.setAttribute('role','tooltip');
 tip.id='clubTip';
 let anchor,timer;
 function hide(){
  clearTimeout(timer);
  if(anchor?.getAttribute('aria-describedby')===tip.id)anchor.removeAttribute('aria-describedby');
  tip.remove();anchor=null
 }
 function show(el){
  if(!el||anchor===el)return;
  hide();anchor=el;
  tip.replaceChildren();
  if(el.matches('.vote-scale')){
   for(const name of ['Книга','Экранизация']){
    const key=document.createElement('span');
    key.textContent=name;tip.append(key)
   }
  }else tip.textContent=el.dataset.tip||el.getAttribute('aria-label');
  if(!el.hasAttribute('aria-describedby')&&!el.hasAttribute('aria-label'))el.setAttribute('aria-describedby',tip.id);
  (el.closest('dialog')||document.body).append(tip);
  const box=el.getBoundingClientRect();
  const x=box.left+(box.width-tip.offsetWidth)/2;
  tip.style.left=Math.max(8,Math.min(x,document.documentElement.clientWidth-tip.offsetWidth-8))+'px';
  const above=box.top-tip.offsetHeight-9;
  tip.style.top=Math.max(8,Math.min(innerHeight-tip.offsetHeight-8,above>8?above:box.bottom+9))+'px'
 }
 const target=e=>e.target.closest('[data-tip], #starsInput button[aria-label], #album button[aria-label]');
 document.addEventListener('pointerover',e=>{if(e.pointerType==='mouse')show(target(e))});
 document.addEventListener('pointerout',e=>{
  if(e.pointerType==='mouse'&&anchor&&!anchor.contains(e.relatedTarget))hide()
 });
 document.addEventListener('focusin',e=>{
  if(e.target.matches(':focus-visible'))show(target(e)||e.target.querySelector('.music-service[data-tip],.vote-scale[data-tip]'))
 });
 document.addEventListener('focusout',hide);
 document.addEventListener('pointerdown',e=>{
  hide();
  if(e.pointerType!=='mouse'&&target(e)){show(target(e));timer=setTimeout(hide,2300)}
 });
 document.addEventListener('scroll',hide,true);
 document.addEventListener('close',hide,true);
 window.addEventListener('resize',hide);
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hide()});
})();
