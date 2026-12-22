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
let catalog = window.catalog, catalogVersion = '';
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
const cachedCatalog = load('catalog-v1');
if (cachedCatalog && (!loop || window.murinSupabase?.project || window.murinSupabase?.testPort)) {
  try {
    catalog = MurinRanking.decodeCatalog(cachedCatalog, window.catalog);
    catalogVersion = cachedCatalog.version;
  } catch {}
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
  delete modal.dataset.proxy;
  $('modalName').textContent = title;
  content.innerHTML = html;
  modal.showModal();
  $('close').focus();
}
$('close').onclick = () => modal.close();
modal.onclick = (e) => {
  if (e.target === modal) modal.close();
};
function ratingService() {
  const { project, publishableKey, testPort, renderOrigin } = window.murinSupabase || {};
  if (loop && Number.isInteger(testPort) && testPort > 0 && testPort < 65536) {
    return { base: 'http://127.0.0.1:' + testPort + '/rpc/murin_' };
  }
  if (loop && !project && !publishableKey) return { base: location.origin + '/murin-rating/v1/' };
  const onRender = /^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(renderOrigin) &&
    location.origin === renderOrigin;
  if (!loop && location.origin !== 'https://cuk3.github.io' && !onRender) return null;
  if (!/^[a-z0-9]{20}$/.test(project) || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey))
    return null;
  return { base: 'https://' + project + '.supabase.co/rest/v1/rpc/murin_', apikey: publishableKey };
}
const api = ratingService();
const voteKey = (id) => 'shared-v1:' + id;
const loading = new Map();
let snapshot,
  received = 0,
  unavailable = false,
  reading = false,
  sending = '',
  failed = '';
if (pending && !pending.browser) pending = null;
function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
// Separate from the short-lived per-proxy voting identities. No analytics in local previews.
const analyticsEnabled = !!api && (location.origin === 'https://murin-proxy.onrender.com' ||
  (loop && !!window.murinSupabase?.testPort));
let visitDay = '';
let openingId = '';
let openingDay = '';
function statsAllowed() {
  return analyticsEnabled && !load('stats-off') && navigator.globalPrivacyControl !== true;
}
function track(action, proxy_id = null) {
  if (!statsAllowed()) return;
  try {
    let visitor_id = load('stats-browser');
    if (typeof visitor_id !== 'string' || !/^[0-9a-f]{32}$/.test(visitor_id)) {
      visitor_id = randomId();
      save('stats-browser', visitor_id);
    }
    // Reuse the same ID even if connectivity returns after both requests timed out.
    if (action === 'open' && !openingId) openingId = randomId();
    const payload = { visitor_id, event_id: action === 'open' ? openingId : randomId(), action, proxy_id };
    // Never delay Telegram, copy, QR or voting. A retry reuses the same event ID.
    request('track', payload).catch(() => {
      setTimeout(() => {
        if (!statsAllowed() || load('stats-browser') !== visitor_id) return;
        request('track', payload).catch(() => {
          if ((action === 'visit' || action === 'open') && load('stats-browser') === visitor_id)
            visitDay = '';
        });
      }, 2500);
    });
  } catch {}
}
function countVisit() {
  if (document.hidden || !statsAllowed()) return;
  const today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  if (visitDay !== today) {
    // One opening per visible document. Midnight only refreshes the daily unique.
    if (!openingDay) openingDay = today;
    visitDay = today;
    track(today === openingDay ? 'open' : 'visit');
  }
}
function voter(id) {
  const key = 'voter:' + id;
  const saved = load(key);
  if (saved && saved.until > Date.now()) return saved.id;
  const value = { id: randomId(), until: Date.now() + day + 1800000 };
  save(key, value);
  return value.id;
}
async function request(action, data) {
  if (!api) throw new Error('offline');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(api.base + action, {
      method: data ? 'POST' : 'GET',
      headers: {
        ...(api.apikey && { apikey: api.apikey }),
        ...(data && { 'Content-Type': 'application/json' }),
      },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
      ...(data && {
        body: JSON.stringify(data),
        keepalive: true,
      }),
    });
    if (!res.ok) throw new Error(String(res.status));
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}
function attemptData(a) {
  return { id: a.id, browser: a.browser, ticket: a.ticket };
}
function prepare(a) {
  if (!loading.has(a.ticket)) {
    const job = request('attempt', attemptData(a)).catch(() => {
      loading.delete(a.ticket);
      return null;
    });
    loading.set(a.ticket, job);
  }
  return loading.get(a.ticket);
}
function updateSnapshot(data) {
  if (snapshot && data.at < snapshot.at) return;
  let next = catalog;
  if (data.version && data.version !== catalogVersion) {
    next = MurinRanking.decodeCatalog(data, window.catalog);
  }
  if (!MurinRanking.valid(data, next)) throw new Error('bad response');
  if (next !== catalog) {
    catalog = next;
    if (modal.open && modal.dataset.proxy && !byId(modal.dataset.proxy)) modal.close();
    if (pending && !byId(pending.id)) {
      if (load('pending')?.ticket === pending.ticket) save('pending', null);
      loading.delete(pending.ticket);
      pending = null;
    }
    const selected = byId(current.id);
    current = selected || catalog[0];
    if (!selected) {
      save('selected', current.id);
      toast('Выбранный прокси выбыл из каталога. Сейчас выбран ' + current.name);
    }
    catalogVersion = data.version;
    save('catalog-v1', { version: data.version, entries: data.entries });
  }
  snapshot = { at: data.at, votes: data.votes };
  received = Date.now();
  unavailable = false;
}
function lastVote(id) {
  const r = load(voteKey(id));
  return r && r.time > Date.now() - day ? r : null;
}
function order() {
  return MurinRanking.order(catalog, snapshot);
}
function ballot(p) {
  const votes = snapshot?.votes[p.id];
  if (!votes) return unavailable ? 'Нет данных' : 'Загрузка…';
  const personal = lastVote(p.id)?.value;
  const number = (v) => {
    const count = votes[v];
    const label = v === 'yes' ? 'Получилось' : 'Не получилось';
    const mine = v === personal ? ' mine' : '';
    const caption = label + ' — ' + count + (mine ? ', включая ваш голос' : '');
    return (
      '<span class="' +
      (v === 'yes' ? 'good' : 'bad') +
      mine +
      '" aria-label="' +
      caption +
      '" title="' +
      caption +
      '">' +
      icon(v) +
      count +
      '</span>'
    );
  };
  return number('yes') + number('no');
}
function activity(p) {
  const count = snapshot?.votes[p.id]?.opens7;
  if (!Number.isSafeInteger(count) || count < 0) return '';
  const label = count.toLocaleString('ru-RU');
  return '<span class="activity" title="Браузеры, из которых нажали «Подключить в Telegram» за 7 дней">Переходы за 7 дней · <b>' + label + '</b></span>';
}
function resultText(p) {
  const votes = snapshot?.votes[p.id];
  if (!votes) return 'Нет свежих данных об оценках.';
  const total = votes.yes + votes.no;
  if (!total) return 'За последние сутки оценок пока нет.';
  return (
    'Успешных подключений по отзывам за 24 часа — <b>' +
    votes.yes +
    ' из ' +
    total +
    '</b>.' +
    (total < 5 ? ' Оценок пока мало.' : '') +
    (lastVote(p.id) ? ' Ваш ответ — «' + (lastVote(p.id).value === 'yes' ? 'Да' : 'Нет') + '».' : '')
  );
}
function checkLabel(p) {
  const d = new Date(p.checked);
  return (
    (p.stage && p.stage !== 'seed' ? 'Источник ' : 'Проверка ') +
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
  const focus = document.activeElement;
  const focusedId = focus?.dataset?.detail || focus?.dataset?.select || focus?.dataset?.info;
  $('chosen').textContent = current.name;
  $('protocol').textContent = current.kind;
  // Открываем установленный клиент напрямую. В QR и буфере остаётся HTTPS-вариант.
  $('go').href = current.url.replace('https://t.me/', 'tg://');
  $('count').textContent = catalog.length + ' прокси';
  const total = catalog.reduce((n,p) => {
    const v = snapshot?.votes[p.id];
    return n + (v ? v.yes + v.no : 0);
  }, 0);
  $('rows').innerHTML = order()
    .map((p) => {
      const active = current === p;
      return (
        '<div role="listitem" class="row ' +
        (active ? 'active' : '') +
        '">' +
        '<div class="tile">' +
        icon('server') +
        '</div><div class="details"><div class="line">' +
        p.name +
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
        '</button>' + activity(p) + '</div>' +
        '<div class="badges' + (snapshot && !snapshot.votes[p.id]?.yes && !snapshot.votes[p.id]?.no ? ' empty' : '') + '">' +
        ballot(p) +
        '</div>' +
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
  if (focusedId) {
    const selectors = focus.dataset.detail
      ? '[data-detail="' + focusedId + '"]'
      : '[data-select="' + focusedId + '"],[data-info="' + focusedId + '"]';
    ($('rows').querySelector(selectors) || $('go')).focus({preventScroll:true});
  }
  $('summary').textContent = unavailable
    ? snapshot
      ? 'Показаны последние полученные оценки.'
      : 'Рейтинг недоступен. Выбрать прокси можно как обычно.'
    : !snapshot ? 'Загружаем оценки пользователей…' : '';
  $('summary').hidden = !$('summary').textContent;
  $('rows').classList.toggle('unrated', !!snapshot && !total);
  const updated = snapshot
    ? new Date(snapshot.at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    : '';
  const prefix = unavailable ? 'Сохранено в ' : 'Обновлено в ';
  if ($('mode').textContent !== (updated ? prefix + updated : '')) {
    $('mode').replaceChildren();
    if (updated) {
      const label = document.createElement('span');
      label.className = 'mode-label';
      label.textContent = prefix;
      $('mode').append(label, updated);
    }
  }
  feedback();
}
function feedback() {
  const p = byId(pending?.id),
    node = $('feedback');
  if (!p || !pending.browser || pending.since <= Date.now() - 1800000) {
    node.hidden = true;
    return;
  }
  node.hidden = false;
  const done = lastVote(p.id);
  const busy = sending === pending.ticket;
  const error = failed === pending.ticket;
  node.innerHTML =
    '<div class="qa"><div><strong>' +
    p.name +
    ' · ' +
    (done ? 'Ответ уже учтён' : busy ? 'Отправляем ответ…' : 'Получилось подключиться?') +
    '</strong><div class="sub">' +
    (done
      ? 'Повторная оценка доступна через 24 часа.'
      : error
        ? 'Нет подтверждения. Повторите отправку.'
        : 'Ответ попадёт в общий рейтинг.') +
    '</div></div><div class="voteactions">' +
    (done || busy
      ? ''
      : '<button class="box good" data-vote="yes">' +
        icon('yes') +
        'Да</button><button class="box bad" data-vote="no">' +
        icon('no') +
        'Нет</button>') +
    '<button class="quiet" data-skip="1"' +
    (busy ? ' disabled' : '') +
    '>' +
    (done ? 'Закрыть' : 'Пропустить') +
    '</button></div></div>';
}
function setProxy(p) {
  current = p;
  save('selected', p.id);
  render();
  if ($('go').getBoundingClientRect().top < 0) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    $('go').focus({preventScroll:true});
  }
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
    '<p>' +
      resultText(p) +
      (activity(p) ? '</p><p>' + activity(p) + 'Учитываем одно нажатие «Подключить» на браузер за семь календарных дней по Москве. Успех подтверждают только отзывы.' : '') +
      '</p><p><b>' +
      checkLabel(p) +
      '</b><br>' +
      (p.stage && p.stage !== 'seed'
        ? 'Дата обновления внешнего списка. Murin не проверял это подключение самостоятельно.'
        : 'Получен ответ Telegram через этот прокси. Проверка с одного компьютера через Happ Tunnel.') +
      '</p><p>' +
      p.note +
      '</p><p>Это снимок на момент проверки. Сеть и регион влияют на доступность. В Telegram возможен канал спонсора.</p>',
  );
  modal.dataset.proxy = p.id;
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
function startAttempt() {
  const p = current;
  pending = { id: p.id, since: Date.now(), ticket: randomId(), browser: voter(p.id) };
  save('pending', pending);
  loading.clear();
  if (!lastVote(p.id)) prepare(pending);
  feedback();
}
$('channel')?.addEventListener('click', () => track('channel'));
$('go').onclick = () => {
  track('telegram', current.id);
  startAttempt();
};
$('feedback').onclick = async (e) => {
  const b = e.target.closest('button');
  if (!b || !pending || sending === pending.ticket) return;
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
  sending = a.ticket;
  failed = '';
  feedback();
  try {
    const attempt = await prepare(a);
    if (!attempt || a.since <= Date.now() - 1800000) throw new Error('attempt');
    const result =
      attempt.status === 'recorded' ? attempt : await request('vote', { ...attemptData(a), value: v });
    if (
      result.status !== 'recorded' ||
      !['yes', 'no'].includes(result.value) ||
      !Number.isSafeInteger(result.voted)
    )
      throw new Error('vote');
    // A different address can be replaced while the vote is in flight.
    if (MurinRanking.valid(result, catalog)) updateSnapshot(result);
    else await refresh(true);
    save(voteKey(a.id), { value: result.value, time: Date.now() - (result.at - result.voted) });
    let notice = 'Ответ учтён в общем рейтинге';
    if (pending?.ticket === a.ticket) {
      pending = null;
      save('pending', null);
      if (result.value === 'no' && current.id === a.id && catalog.length > 1) {
        change();
        notice += ' · выбран ' + current.name;
      }
    }
    toast(notice);
  } catch {
    failed = a.ticket;
    toast('Не удалось подтвердить оценку. Попробуйте ещё раз.');
  } finally {
    loading.delete(a.ticket);
    if (sending === a.ticket) sending = '';
  }
  render();
};
async function refresh(report = false) {
  if (reading || (!report && received && Date.now() - received < 30000)) return;
  reading = true;
  $('refresh').setAttribute('aria-busy','true');
  const before = snapshot, beforeId = current.id;
  try {
    const dynamic = api?.apikey || window.murinSupabase?.testPort;
    const data = await request(dynamic ? 'catalog' + (catalogVersion ? '?known=' + catalogVersion : '') : 'ratings');
    if (dynamic && !data.version) throw new Error('missing revision');
    if (before === snapshot) updateSnapshot(data);
    if (report && beforeId === current.id) toast('Рейтинг обновлён');
  } catch {
    if (before === snapshot) unavailable = true;
    if (Date.now() - received > 900000) snapshot = undefined;
    if (report) toast('Рейтинг временно недоступен');
  } finally {
    reading = false;
    $('refresh').removeAttribute('aria-busy');
  }
  render();
}
$('refresh').onclick = () => refresh(true);
window.addEventListener('focus', () => refresh());
window.addEventListener('online', () => refresh(true));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    countVisit();
    refresh();
  }
});
window.addEventListener('storage', (e) => {
  if (e.key === storeKey + 'pending') pending = load('pending');
  if (e.key?.startsWith(storeKey + 'shared-v1:')) refresh(true);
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
    if (s === current.url) modal.dataset.proxy = current.id;
    $('manual').select();
    return false;
  }
}
$('copy').onclick = async () => {
  const p = current;
  if (await copyText(p.url)) {
    track('copy', p.id);
    if (p.id === current.id) startAttempt();
  }
};
$('proxyqr').onclick = () => {
  show(
    'Подключить ' + current.name,
    qrCode(current.url) +
      '<p class="center">Наведите камеру телефона на QR-код и подтвердите подключение в Telegram.</p><button class="box" id="qrDone">Готово</button>',
  );
  $('qrDone').onclick = () => modal.close();
  modal.dataset.proxy = current.id;
  track('qr', current.id);
  startAttempt();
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
    '<ol><li>Выберите прокси.</li><li>Нажмите <b>«Подключить в Telegram»</b>. Подтвердите действие в приложении. Если открыли сайт на компьютере, можно показать QR-код телефону.</li><li>Вернитесь на сайт и укажите, получилось ли подключиться. Можно пропустить вопрос.</li></ol><p>Если ссылка не открылась, скопируйте её кнопкой рядом с QR-кодом. Для другого варианта нажмите «Сменить».</p><p>В Telegram может появиться канал спонсора прокси.</p><button id="history" class="box">Последняя проверка · ' +
      current.name +
      '</button>',
  );
  $('history').onclick = () => detail(current);
  modal.dataset.proxy = current.id;
};
$('about').onclick = () =>
  show(
    'Как устроен каталог',
    '<p>Сейчас в каталоге ' +
      catalog.length +
      ' вариантов. Нажмите на дату, чтобы узнать источник и посмотреть отзывы. В конце списка может появиться новый прокси на пробу.</p><p>После подключения вернитесь сюда и отметьте результат. Учитываем один ответ из одного браузера на каждый прокси за последние 24 часа.</p><p>На порядок влияют доля успешных подключений и число ответов. Если многие сообщают о сбоях, прокси может уступить место другому из резерва. Кнопка «Сменить» перебирает варианты без повторов.</p>',
  );
$('privacy').onclick = () => {
  const disabled = !!load('stats-off');
  const settings = navigator.globalPrivacyControl === true
    ? '<p>Статистика посещений отключена по настройкам браузера.</p>'
    : '<button id="statsToggle" class="box">' + (disabled ? 'Включить' : 'Отключить') +
      ' статистику посещений и нажатий</button>';
  show(
    'О данных',
    '<p>Браузер запоминает ваш выбор. При переходе, копировании ссылки или показе QR-кода в рейтинг передаются код прокси и случайные идентификаторы браузера и попытки. Попытка действует 30 минут. Ответ «Да» или «Нет» учитывается в рейтинге 24 часа и в общей статистике ответов за день.</p>' +
    '<p>Мы считаем открытия сайта, нажатия на ссылку канала и действия с прокси. Для этого браузер создаёт отдельный случайный код. В Supabase сохраняются его хеш, дата, тип действия и, если выбран прокси, его код. В списке показываем, из скольких разных браузеров за семь дней нажали «Подключить в Telegram». Копирование и QR-код в это число не входят. Через 30 дней остаются только суточные итоги. Отключение статистики не мешает голосовать.</p>' +
    '<p>В таблицах статистики нет IP-адресов, телефонов и данных Telegram. Сетевой адрес используется для ограничения частоты запросов. При подключении его может видеть владелец прокси. QR-коды создаются на устройстве.</p>' +
    (analyticsEnabled ? settings : ''),
  );
  const toggle = $('statsToggle');
  if (toggle) toggle.onclick = () => {
    save('stats-off', !disabled);
    save('stats-browser', null);
    openingId = '';
    openingDay = '';
    visitDay = '';
    modal.close();
    if (disabled) countVisit();
    toast(disabled ? 'Статистика включена' : 'Статистика посещений и нажатий отключена');
  };
};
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
refresh();
countVisit();
setInterval(() => {
  countVisit();
  if (!document.hidden) refresh();
}, 60000);
if (!local && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => {});
