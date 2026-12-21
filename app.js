'use strict';
const $ = (id) => document.getElementById(id);
const paths = {
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.3 9a2.8 2.8 0 0 1 5.5.8c0 2.3-2.8 2.3-2.8 4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/>',
  install: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  share:
    '<circle cx="5" cy="12" r="2.7"/><circle cx="18" cy="5" r="2.7"/><circle cx="18" cy="19" r="2.7"/><path d="M7.5 10.7 15.6 6.4m-8.1 7 8.1 4.2"/>',
  swap: '<path d="M3 8h17l-4-4M21 16H4l4 4"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  plane:
    '<path stroke="none" fill="currentColor" d="M2 10.35 20.48 3.2c1.25-.52 1.99.18 1.62 1.77l-3.18 15.12c-.22 1.05-.97 1.18-1.72.7l-6-4.47-3.02 2.91c-.36.3-.6.48-.98.48l.5-6.12L18.6 6.8c.46-.31.14-.62-.38-.34L6.92 13.5 2 11.99c-1.47-.43-1.49-1.05 0-1.64Z"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2.6"/><path d="M15.5 5V4.8A1.8 1.8 0 0 0 13.7 3H5a2 2 0 0 0-2 2v8.5a2 2 0 0 0 2 2"/>',
  qr: '<path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM14 14h3v3h-3v4m4 0h3v-3m0-4h.01"/>',
  server:
    '<rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/><path d="M6.5 7h.01m0 10h.01"/>',
  globe: '<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><path d="M3 12h18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  refresh: '<path d="M20 5v5h-5M4 19v-5h5M4.6 9a8 8 0 0 1 14.8-1L20 10M4 14l.6 2a8 8 0 0 0 14.8-1"/>',
  yes: '<path d="M7 10v11H3V10zm0 0c2-2 4-5 4-8 3 0 4 1 3 7h5a2 2 0 0 1 2 2.6l-1.8 7A3 3 0 0 1 16 21H7"/>',
};
paths.no = '<g transform="rotate(180 12 12)">' + paths.yes + '</g>';
function icon(key) {
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    paths[key] +
    '</svg>'
  );
}
document.querySelectorAll('[data-i]').forEach((x) => (x.outerHTML = icon(x.dataset.i)));
const catalog = window.catalog;
const day = 86400000,
  local = location.protocol === 'file:',
  loop = ['localhost', '127.0.0.1'].includes(location.hostname);
const storeKey = 'murin-phone:';
const memory = {};
function load(key) {
  try {
    return JSON.parse(localStorage.getItem(storeKey + key));
  } catch {
    return memory[key];
  }
}
function save(key, v) {
  memory[key] = v;
  try {
    localStorage.setItem(storeKey + key, JSON.stringify(v));
  } catch {}
}
function byId(id) {
  return catalog.find((p) => p.id === id);
}
let current = byId(load('selected')) || catalog[0],
  pending = load('pending');
let timer, installPrompt;
const modal = $('modal'),
  content = $('content');
function toast(s) {
  clearTimeout(timer);
  $('toast').textContent = s;
  $('toast').hidden = false;
  timer = setTimeout(() => ($('toast').hidden = true), 3200);
}
function show(title, html) {
  $('modalName').textContent = title;
  content.innerHTML = html;
  modal.showModal();
  $('close').focus();
}
$('close').onclick = () => modal.close();
modal.onclick = (e) => {
  if (e.target === modal) modal.close();
};
const voteKey = (id) => 'vote:' + id;
function lastVote(id) {
  const r = load(voteKey(id));
  return r && r.time > Date.now() - day ? r : null;
}
function order() {
  const weight = (p) => ({ yes: 1, no: -1 })[lastVote(p.id)?.value] || 0;
  return catalog.slice().sort((a, b) => weight(b) - weight(a));
}
function checkLabel(p) {
  const d = new Date(p.checked);
  return (
    'Проверка ' +
    d.toLocaleString('ru-RU', {
      timeZone: 'Europe/Moscow',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }) +
    ' МСК'
  );
}
function render() {
  $('chosen').textContent = current.name;
  $('protocol').textContent = current.kind;
  // Открываем установленный клиент напрямую. В QR и буфере остаётся HTTPS-вариант.
  $('go').href = current.url.replace('https://t.me/', 'tg://');
  $('hint').textContent =
    current.id === 'mt3'
      ? 'Подтвердите подключение в приложении Telegram.'
      : 'Сторонний прокси. В Telegram возможен канал спонсора.';
  $('rows').innerHTML = order()
    .map((p) => {
      const active = current === p;
      const v = lastVote(p.id)?.value;
      const label = v === 'yes' ? 'Получилось' : v === 'no' ? 'Не получилось' : 'Нет оценки';
      const visual = v === 'yes' ? 'good' : v === 'no' ? 'bad' : '';
      return (
        '<div class="row ' +
        (active ? 'active' : '') +
        '">' +
        '<div class="tile ' +
        (p.id === 'mt3' ? '' : 'reserve') +
        '">' +
        icon(p.id === 'mt3' ? 'server' : 'globe') +
        '</div>' +
        '<div class="details"><div class="line">' +
        p.name +
        (p.id === 'mt3' ? '<span class="chip">Murin</span>' : '') +
        '</div><div class="sub">' +
        p.kind +
        '</div></div>' +
        '<div class="score"><button class="verify" data-detail="' +
        p.id +
        '" title="История проверки" aria-label="История проверки, ' +
        p.name +
        '">' +
        icon('info') +
        checkLabel(p) +
        '</button></div>' +
        '<div class="badges"><span class="' +
        visual +
        '">' +
        (v ? icon(v) : '') +
        label +
        '</span></div>' +
        (active
          ? '<button class="selected" data-info="' +
            p.id +
            '" aria-label="Выбран ' +
            p.name +
            '. Подробнее о проверке" title="Подробнее о прокси">' +
            icon('check') +
            'Выбран</button>'
          : '<button class="rowSelect box" data-select="' +
            p.id +
            '" aria-label="Выбрать ' +
            p.name +
            '">Выбрать' +
            icon('right') +
            '</button>') +
        '</div>'
      );
    })
    .join('');
  $('mode').textContent = 'Личные оценки хранятся в этом браузере 24 часа.';
  feedback();
}
function feedback() {
  const p = byId(pending?.id),
    node = $('feedback');
  if (!p || pending.since < Date.now() - 1800000) {
    node.hidden = true;
    return;
  }
  node.hidden = false;
  const done = lastVote(p.id);
  node.innerHTML =
    '<div class="qa"><div><strong>' +
    p.name +
    ' · ' +
    (done ? 'Ответ уже сохранён' : 'Получилось подключиться?') +
    '</strong><div class="sub">' +
    (done ? 'Повторная оценка доступна через 24 часа.' : 'Оценивайте только после проверки в Telegram.') +
    '</div></div><div class="voteactions">' +
    (done
      ? ''
      : '<button class="box good" data-vote="yes">' +
        icon('yes') +
        'Да</button><button class="box bad" data-vote="no">' +
        icon('no') +
        'Нет</button>') +
    '<button class="quiet" data-skip="1">' +
    (done ? 'Закрыть' : 'Пропустить') +
    '</button></div></div>';
}
function setProxy(p) {
  current = p;
  save('selected', p.id);
  render();
  if ($('go').getBoundingClientRect().top < 0) window.scrollTo({ top: 0, behavior: 'instant' });
}
const seen = new Set();
function change() {
  seen.add(current.id);
  const options = order().filter((p) => p !== current);
  let next = options.find((p) => !seen.has(p.id));
  if (!next) {
    seen.clear();
    seen.add(current.id);
    next = options[0];
  }
  if (next) setProxy(next);
}
$('change').onclick = change;
function detail(p) {
  show(
    p.name + ' · ' + p.kind,
    '<p><b>' +
      checkLabel(p) +
      '</b><br>Получен ответ Telegram через этот прокси. Проверка с одного компьютера через Happ Tunnel.</p><p>' +
      p.note +
      '</p><p>Это снимок на момент проверки. Сеть и регион влияют на доступность. В Telegram возможен канал спонсора.</p>',
  );
}
$('rows').onclick = (e) => {
  const detailId = e.target.closest('[data-detail]')?.dataset.detail;
  if (detailId) return detail(byId(detailId));
  const b = e.target.closest('.row')?.querySelector('[data-info],[data-select]');
  if (!b) return;
  if (b.dataset.info) return detail(byId(b.dataset.info));
  seen.add(current.id);
  setProxy(byId(b.dataset.select));
  toast('Выбран ' + current.name);
};
function startAttempt(action) {
  const p = current;
  pending = { id: p.id, since: Date.now(), ticket: 'local' };
  save('pending', pending);
  feedback();
}
$('go').onclick = () => startAttempt('connect');
$('feedback').onclick = async (e) => {
  const b = e.target.closest('button');
  if (!b || !pending) return;
  if (b.dataset.skip) {
    pending = null;
    save('pending', null);
    feedback();
    return;
  }
  const a = pending,
    v = b.dataset.vote;
  if (!['yes', 'no'].includes(v) || lastVote(a.id) || a.since < Date.now() - 1800000) {
    feedback();
    return;
  }
  let notice = 'Оценка сохранена';
  save(voteKey(a.id), { value: v, time: Date.now() });
  if (pending === a) {
    pending = null;
    save('pending', null);
  }
  if (v === 'no' && current.id === a.id && catalog.length > 1) {
    change();
    notice += ' · выбран ' + current.name;
  }
  render();
  toast(notice);
};
function refresh(report = false) {
  render();
  if (report) toast('Личные оценки обновлены');
}
$('refresh').onclick = () => refresh(true);
window.addEventListener('focus', () => refresh());
window.addEventListener('storage', (e) => {
  if (e.key === storeKey + 'pending') pending = load('pending');
  render();
});

function qrCode(url) {
  // У длинных ссылок укрупняем ячейки кода на узких экранах.
  const code = qrcode(0, url.length > 160 ? 'L' : 'M');
  code.addData(url);
  code.make();
  return '<div class="qr">' + code.createSvgTag({ cellSize: 5, margin: 20, scalable: true }) + '</div>';
}
async function copyText(s, b) {
  try {
    await navigator.clipboard.writeText(s);
    if (b && modal.open) b.textContent = 'Скопировано';
    else toast('Ссылка скопирована');
    return true;
  } catch {
    show(
      'Скопируйте ссылку',
      '<p>Выделите ссылку и нажмите «Копировать».</p><input id="manual" readonly aria-label="Ссылка">',
    );
    $('manual').value = s;
    $('manual').select();
    return false;
  }
}
$('copy').onclick = async () => {
  const p = current;
  if ((await copyText(p.url)) && p === current) startAttempt('copy');
};
$('proxyqr').onclick = () => {
  show(
    'Подключить ' + current.name,
    qrCode(current.url) +
      '<p class="center">Наведите камеру телефона на QR-код и подтвердите подключение в Telegram.</p><button class="box" id="qrDone">Готово</button>',
  );
  $('qrDone').onclick = () => modal.close();
  startAttempt('qr');
};
$('share').onclick = () => {
  const link = new URL('./', location.href);
  if (local || loop) {
    show(
      'Поделиться сайтом',
      '<p>Это локальная версия. Адрес этого компьютера не откроется у друзей. После публикации здесь появятся ссылка на каталог и его QR-код.</p><button id="altqr" class="box">' +
        icon('qr') +
        'QR-код подключения ' +
        current.name +
        '</button>',
    );
    $('altqr').onclick = () => $('proxyqr').click();
    return;
  }
  const qr = new URL(link);
  qr.searchParams.set('from', 'qr');
  link.searchParams.set('from', 'share');
  show(
    'Поделиться сайтом',
    qrCode(qr.href) +
      '<p class="center">QR-код открывает каталог Murin Proxy.</p><button id="copySite" class="box">' +
      icon('copy') +
      'Скопировать ссылку на сайт</button>' +
      (navigator.share
        ? '<button id="shareSite" class="primary">' + icon('share') + 'Отправить другу</button>'
        : ''),
  );

  $('copySite').onclick = () => copyText(link.href, $('copySite'));
  if ($('shareSite'))
    $('shareSite').onclick = async () => {
      try {
        await navigator.share({ title: 'Murin Proxy', text: 'Прокси для Telegram', url: link.href });
      } catch (e) {
        if (e.name !== 'AbortError') await copyText(link.href, $('shareSite'));
      }
    };
};
$('help').onclick = () => {
  show(
    'Как подключиться',
    '<ol><li>Выберите прокси. Для первой попытки рекомендуем <b>MT3</b>.</li><li>Нажмите <b>«Подключить в Telegram»</b>. Подтвердите действие в приложении. Если открыли сайт на компьютере, можно показать QR-код телефону.</li><li>Вернитесь на сайт и укажите, получилось ли подключиться. Можно пропустить вопрос.</li></ol><p>Если ссылка не открылась, скопируйте её кнопкой рядом с QR-кодом. Для другого варианта нажмите «Сменить».</p><p>В Telegram может появиться канал спонсора прокси.</p><button id="history" class="box">Последняя проверка · ' +
      current.name +
      '</button>',
  );
  $('history').onclick = () => detail(current);
};
$('about').onclick = () =>
  show(
    'Как устроен каталог',
    '<p>В этом тесте доступны ' +
      catalog.length +
      ' вариантов. Для каждого указано время последней проверки. Нажмите на дату, чтобы узнать подробности.</p><p>После перехода в Telegram вернитесь сюда и отметьте результат. Успешные варианты поднимаются в списке, неудачные опускаются. Кнопка «Сменить» перебирает варианты без повторов.</p><p>Это ваши личные оценки за 24 часа. Общий рейтинг пока не подключён.</p>',
  );
$('privacy').onclick = () =>
  show(
    'О данных',
    '<p>В браузере хранятся выбранный прокси, последняя попытка и ваши оценки. Сайт не запрашивает номер телефона, пароль или код Telegram и не отправляет отзывы на сервер.</p><p>QR-коды создаются на устройстве. GitHub Pages получает обычные запросы страниц. Владелец выбранного прокси может видеть сетевой адрес подключения. Если Telegram покажет спонсорский канал, это настройка владельца прокси.</p>',
  );
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
});
$('install').onclick = async () => {
  if (installPrompt) {
    const ev = installPrompt;
    installPrompt = null;
    await ev.prompt();
    return;
  }
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  show(
    'Установить Murin Proxy',
    installed
      ? '<p>Приложение уже открыто с главного экрана.</p>'
      : (loop || local
          ? '<p class="amber">Для установки на телефоне понадобится опубликованный сайт. Сейчас открыта локальная версия.</p>'
          : '') +
          '<p><b>iPhone</b><br>Откройте страницу в Safari, нажмите «Поделиться» и выберите «На экран Домой».</p><p><b>Android</b><br>Откройте меню браузера и выберите «Установить приложение» или «Добавить на главный экран».</p><p><b>Компьютер</b><br>В Chrome или Edge используйте кнопку установки в адресной строке, если она доступна.</p>',
  );
};
render();
setInterval(() => {
  if (!document.hidden) refresh();
}, 60000);
if (!local && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => {});
