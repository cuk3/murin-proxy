'use strict';
(() => {
  const button = document.getElementById('install');
  const label = button.querySelector('span');
  const glyph = button.querySelector('svg:not(.install-guide), i');
  const guideGlyph = button.querySelector('.install-guide');
  const display = window.matchMedia('(display-mode: standalone)');
  const ua = navigator.userAgent;
  const embedded = /Telegram|FBAN|FBAV|Instagram|Line\//i.test(ua);
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let offer = null, installed = false;
  function update() {
    button.hidden = installed || display.matches || navigator.standalone === true;
    const text = embedded ? 'Открыть в браузере' : offer ? 'Установить' : ios ? 'На экран Домой' : 'Как установить';
    label.textContent = text;
    button.setAttribute('aria-label', text);
    button.title = text;
    if (glyph) {
      if (!offer || embedded) glyph.setAttribute('hidden', '');
      else glyph.removeAttribute('hidden');
    }
    if (guideGlyph) {
      if (offer && !embedded) guideGlyph.setAttribute('hidden', '');
      else guideGlyph.removeAttribute('hidden');
    }
  }
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    if (!installed) offer = event;
    update();
  });
  window.addEventListener('appinstalled', () => { installed = true; offer = null; update(); });
  if (display.addEventListener) display.addEventListener('change', update);
  button.addEventListener('click', async () => {
    if (embedded) {
      show('Открыть в браузере', '<p>Откройте страницу во внешнем браузере через меню приложения или скопируйте адрес и вставьте его в браузер.</p><input id="installAddress" readonly aria-label="Адрес страницы"><button id="copyInstallAddress" class="box">Скопировать адрес</button>');
      const address = document.getElementById('installAddress');
      const copy = document.getElementById('copyInstallAddress');
      address.value = location.href;
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(address.value); copy.textContent = 'Адрес скопирован'; }
        catch { address.focus(); address.select(); copy.textContent = 'Выделите и скопируйте адрес'; }
      });
      return;
    }
    if (offer) {
      const prompt = offer;
      offer = null;
      update();
      try {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if (choice && choice.outcome === 'accepted') installed = true;
        update();
        return;
      } catch { update(); }
    }
    let instruction;
    if (ios) instruction = '<p>Откройте страницу в Safari, нажмите «Поделиться» и выберите «На экран Домой».</p>';
    else if (/Android/i.test(ua)) instruction = '<p>Откройте меню Chrome или другого браузера и выберите «Установить приложение» или «Добавить на главный экран».</p>';
    else instruction = '<p>В Chrome или Edge откройте меню браузера или кнопку установки в адресной строке и выберите установку приложения, если она доступна.</p>';
    if (!window.isSecureContext) instruction = '<p class="amber">Для установки откройте сайт по защищённому адресу HTTPS.</p>' + instruction;
    show('Как установить Murin Proxy', instruction);
  });
  update();
  if (window.isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => {});
  }
})();
