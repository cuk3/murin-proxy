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
let catalog = [], current, timer, expiry;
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

// Never bootstrap a recommendation from an old revision or from a vote.
function discard(key) {
  delete memory[key];
  try { localStorage.removeItem(storeKey + key); } catch {}
}
const retired = new Set(['mt3']);
const legacy = load('catalog-v1');
if (Array.isArray(legacy?.entries)) {
  for (const p of legacy.entries) {
    try {
      if (MurinRanking.blocked(p.id, new URL(p.url).searchParams.get('server'))) retired.add(p.id);
    } catch {}
  }
}
discard('catalog-v1');
for (const id of retired) {
  if (load('selected') === id) discard('selected');
  if (load('pending')?.id === id) discard('pending');
  discard('shared-v1:' + id);
  discard('voter:' + id);
}
function storedAttempt() {
  const a = load('pending');
  if (!a || retired.has(a.id) || !/^[0-9a-f]{32}$/.test(a.ticket) ||
      !/^[0-9a-f]{32}$/.test(a.browser) || !Number.isSafeInteger(a.since) ||
      a.since <= Date.now() - 1800000 || a.since > Date.now()) return null;
  return a;
}
let pending = storedAttempt();
const seen = new Set();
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
function catalogTime() {
  return Math.max(Date.now(), snapshot ? snapshot.at + (performance.now() - snapshot.started) : 0);
}
function active(p) {
  return p && MurinRanking.confirmed(p, catalogTime());
}
function clearPending() {
  if (!pending) return;
  if (load('pending')?.ticket === pending.ticket) discard('pending');
  loading.delete(pending.ticket);
  pending = null;
}
function replaceCatalog(entries) {
  catalog = entries;
  const preferred = current?.id || load('selected');
  if (pending && !byId(pending.id)) clearPending();
  const selected = byId(preferred);
  current = selected || catalog.find(p => !seen.has(p.id)) || catalog[0];
  if (preferred && !selected) discard('selected');
  if (modal.open && modal.dataset.proxy && !byId(modal.dataset.proxy)) {
    modal.close();
    content.replaceChildren();
  }
  clearTimeout(expiry);
  if (catalog.length) {
    const end = Math.min(...catalog.map(p => Date.parse(p.checked))) + MurinRanking.maxAge;
    expiry = setTimeout(expire, Math.max(1, Math.ceil(end - catalogTime())));
  }
}
function expire() {
  replaceCatalog(catalog.filter(active));
  render();
}
function updateSnapshot(data, started) {
  if (snapshot && data.at < snapshot.at) throw new Error('Old snapshot');
  const next = MurinRanking.decodeCatalog(data, window.catalog, Math.max(data.at, Date.now()));
  snapshot = { at: data.at, started, votes: MurinRanking.valid(data, next) ? data.votes : {} };
  received = Date.now();
  unavailable = false;
  replaceCatalog(MurinRanking.order(next.filter(active), snapshot));
}
function lastVote(id) {
  const r = load(voteKey(id));
  return r && r.time > Date.now() - day ? r : null;
}
function ballot(p) {
  const votes = snapshot?.votes[p.id];
  if (!votes) return 'Нет данных';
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
function clockLabel(value) {
  return new Date(value).toLocaleTimeString('ru-RU', {
    timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit',
  }) + ' МСК';
}
function checkedAgo(p) {
  const minutes = Math.floor((catalogTime() - Date.parse(p.checked)) / 60000);
  return minutes > 0 ? minutes + ' мин назад' : 'менее минуты назад';
}
function approval(votes) {
  if (!votes) return '';
  const total = votes.yes + votes.no;
  if (!total) return 'Нет оценок';
  if (total < 5) return 'Мало оценок';
  const percent = Math.round(100 * votes.yes / total);
  return `<progress max="100" value="${percent}" aria-label="Доля успешных подключений по отзывам"></progress>${percent}%`;
}
function telegram(p) {
  return p.url.replace('https://t.me/', 'tg://');
}
function row(p) {
  const chosen = current === p;
  const top = p === catalog[0];
  const votes = snapshot.votes[p.id];
  return `<div role="listitem" class="row${chosen ? ' active' : ''}">
    <button class="details" data-select="${p.id}" aria-pressed="${chosen}">
      <span class="line">${p.name}</span>
      ${top ? '<span class="topMark">Рекомендуем</span>' : ''}
      ${p.isNew ? '<span class="newProxy">Новый</span>' : ''}
      <span class="sub">${chosen ? 'Выбран' : 'Выбрать'}</span>
    </button>
    <button class="verify" data-detail="${p.id}" aria-label="Проверка в РФ, ${p.name}, ${clockLabel(p.checked)}">
      ${icon('info')}РФ · ${clockLabel(p.checked)}
    </button>
    <div class="badges${!votes?.yes && !votes?.no ? ' empty' : ''}">
      <div class="voteCounts">${ballot(p)}</div>
      <div class="approval">${approval(votes)}</div>
    </div>
    <a class="rowSelect box" data-connect="${p.id}" aria-label="Подключить ${p.name} в Telegram"
       href="${telegram(p)}" rel="noopener noreferrer">Подключить</a>
  </div>`;
}
function render() {
  const focus = document.activeElement;
  const key = ['detail','select','connect'].find(k => focus?.dataset?.[k]);
  const waiting = !snapshot && !unavailable;
  $('chosen').textContent = current?.name || (waiting ? 'Идёт подбор…' : 'Нет прокси');
  const top = !!current && current === catalog[0];
  $('protocol').classList.toggle('topMark', top);
  $('protocol').textContent = top ? 'Рекомендуем' : current?.kind || '';
  $('protocol').hidden = !current;
  $('goTarget').hidden = !current;
  $('goTarget').textContent = current
    ? (top ? 'Рекомендуемый прокси №' : 'Выбранный прокси №') + current.position
    : '';
  $('recommend').textContent = current
    ? 'РФ · ' + (Math.min(...current.ru) === Math.max(...current.ru)
      ? current.ru[0] + '/10 в каждой из 3 точек'
      : '9–10/10 в 3 точках') + ' · ' + checkedAgo(current)
    : waiting ? 'Загружаем результаты проверок…'
    : unavailable ? 'Не удалось получить свежие проверки. Обновите список.'
    : 'Свежих проверок из трёх точек РФ пока нет.';
  $('change').disabled = catalog.length < 2;
  $('copy').disabled = $('proxyqr').disabled = !current;
  $('go').setAttribute('aria-disabled', String(!current));
  $('fallback').hidden = $('hint').hidden = !current;
  if (current) {
    $('go').href = telegram(current);
    $('fallback').href = current.url;
  } else {
    $('go').removeAttribute('href');
    $('fallback').removeAttribute('href');
  }
  $('count').textContent = catalog.length + ' прокси';
  $('rows').innerHTML = catalog.map(row).join('');
  if (key) {
    const selector = '[data-' + key + '="' + CSS.escape(focus.dataset[key]) + '"]';
    ($('rows').querySelector(selector) || $('refresh')).focus({ preventScroll: true });
  }
  $('summary').textContent = unavailable
    ? current ? 'Не удалось обновить список. Показаны последние данные за час.' : 'Проверьте сеть и обновите список.'
    : waiting ? 'Загружаем список…' : !current ? 'Проверим снова через минуту.'
    : 'В каждой точке РФ — не менее 9 из 10 успешных проверок.';
  $('summary').hidden = !$('summary').textContent;
  $('mode').textContent = snapshot ? clockLabel(snapshot.at) : '';
  feedback();
}
function nextProxy() {
  return catalog.find(p => p !== current && p.id !== pending?.id && !seen.has(p.id));
}
function feedback() {
  const p = byId(pending?.id), node = $('feedback');
  if (!p || pending.since <= Date.now() - 1800000) {
    node.hidden = true;
    node.replaceChildren();
    return;
  }
  node.hidden = false;
  const done = lastVote(p.id);
  const busy = sending === pending.ticket;
  const error = failed === pending.ticket;
  const next = nextProxy();
  const retry = next
    ? `<a class="box" data-retry="${next.id}" href="${telegram(next)}" rel="noopener noreferrer"
        aria-label="Другой прокси — подключить ${next.name}">Другой прокси</a>`
    : catalog.length > 1 ? '<button class="box" data-reset="1">Начать заново</button>' : '';
  const message = error ? 'Не удалось отправить ответ. Попробуйте ещё раз.'
    : next ? 'Можно сразу попробовать ' + next.name + '.'
    : catalog.length > 1 ? 'Вы перебрали все варианты.' : 'Пока это единственный вариант.';
  node.innerHTML = `<div class="qa"><div>
    <strong>${p.name} · ${done ? 'Ответ учтён' : busy ? 'Отправляем ответ…' : 'Получилось подключиться?'}</strong>
    <div class="sub">${message}</div></div><div class="voteactions">
    ${done || busy ? '' : '<button class="box good" data-vote="yes">' + icon('yes') +
      'Да</button><button class="box bad" data-vote="no">' + icon('no') + 'Нет</button>'}
    ${retry}<button class="quiet" data-skip="1">${done || busy ? 'Закрыть' : 'Пропустить'}</button>
    </div></div>`;
}
function choose(p) {
  current = p;
  save('selected', p.id);
}
function setProxy(p) {
  if (!active(p)) return expire();
  if (pending && pending.id !== p.id) clearPending();
  choose(p);
  render();
  if ($('go').getBoundingClientRect().top < 0) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    $('go').focus({ preventScroll: true });
  }
}
function change() {
  if (catalog.length < 2) return;
  clearPending();
  if (!nextProxy()) {
    seen.clear();
    toast('Все варианты просмотрены. Начинаем заново.');
  }
  seen.add(current.id);
  setProxy(nextProxy());
}
$('change').onclick = change;
function detail(p) {
  if (!active(p)) return expire();
  const date = new Date(p.checked).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' });
  show(p.name + ' · ' + p.kind,
    '<p><b>Проверка в РФ · ' + date + ', ' + clockLabel(p.checked) + '</b></p>' +
    '<p>Успешные попытки в трёх точках по данным внешней проверки</p><ol>' +
    p.ru.map(n => '<li>' + n + ' из 10</li>').join('') + '</ol>' +
    '<p>Результат действует час с момента замера. В вашей сети доступность может отличаться.</p>' +
    '<p><b>Отзывы пользователей</b></p><p>' + resultText(p) + '</p>');
  modal.dataset.proxy = p.id;
}
$('rows').onclick = e => {
  const button = e.target.closest('[data-select],[data-detail],[data-connect]');
  if (!button) return;
  const { select, detail: info, connect } = button.dataset;
  if (connect) return connectProxy(e, byId(connect));
  if (info) return detail(byId(info));
  setProxy(byId(select));
};
function startAttempt() {
  const p = current;
  seen.add(p.id);
  pending = { id: p.id, since: Date.now(), ticket: randomId(), browser: voter(p.id) };
  save('pending', pending);
  loading.clear();
  if (!lastVote(p.id)) prepare(pending);
  feedback();
}
$('channel')?.addEventListener('click', () => track('channel'));
function connectProxy(e, p) {
  if (!active(p)) {
    e.preventDefault();
    expire();
    return;
  }
  choose(p);
  track('telegram', p.id);
  startAttempt();
  render();
  if (e.currentTarget === $('rows')) $('feedback').scrollIntoView({ block: 'center' });
}
$('go').onclick = $('fallback').onclick = e => connectProxy(e, current);
$('feedback').onclick = async e => {
  const b = e.target.closest('button,a');
  if (!b || !pending) return;
  if (b.dataset.retry) return connectProxy(e, byId(b.dataset.retry));
  if (b.dataset.reset) return change();
  if (b.dataset.skip) {
    clearPending();
    feedback();
    return;
  }
  if (sending === pending.ticket) return;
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
    if (!attempt || !active(byId(a.id)) || a.since <= Date.now() - 1800000) throw new Error('attempt');
    const result =
      attempt.status === 'recorded' ? attempt : await request('vote', { ...attemptData(a), value: v });
    if (
      result.status !== 'recorded' ||
      !['yes', 'no'].includes(result.value) ||
      !Number.isSafeInteger(result.voted)
    )
      throw new Error('vote');
    const age = Number.isSafeInteger(result.at) ? Math.max(0, result.at - result.voted) : 0;
    save(voteKey(a.id), { value: result.value, time: Date.now() - age });
    if (pending?.ticket === a.ticket && result.value === 'yes') clearPending();
    toast('Ответ учтён в общем рейтинге');
    refresh(false, true);
  } catch {
    failed = a.ticket;
    toast('Не удалось подтвердить оценку. Попробуйте ещё раз.');
  } finally {
    loading.delete(a.ticket);
    if (sending === a.ticket) sending = '';
  }
  render();
};
let queued = false;
async function refresh(report = false, force = false) {
  if (reading) {
    if (force) queued = true;
    return;
  }
  if (!report && !force && received && Date.now() - received < 30000) return;
  reading = true;
  $('refresh').setAttribute('aria-busy','true');
  try {
    const started = performance.now();
    updateSnapshot(await request('fresh'), started);
    if (report) toast('Список обновлён');
  } catch {
    unavailable = true;
    replaceCatalog(catalog.filter(active));
    if (report) toast('Не удалось обновить список');
  } finally {
    reading = false;
    $('refresh').removeAttribute('aria-busy');
  }
  render();
  if (queued) {
    queued = false;
    refresh(false, true);
  }
}
$('refresh').onclick = () => refresh(true);
window.addEventListener('focus', () => refresh());
window.addEventListener('online', () => refresh(true));
function resume() {
  if (!document.hidden) {
    countVisit();
    if (snapshot) expire();
    refresh();
  }
}
document.addEventListener('visibilitychange', resume);
window.addEventListener('pageshow', resume);
window.addEventListener('storage', e => {
  if (e.key === storeKey + 'pending') pending = storedAttempt();
  if (e.key?.startsWith(storeKey + 'shared-v1:')) refresh(false, true);
  if (e.key === storeKey + 'catalog-v1') discard('catalog-v1');
  render();
});

function qrCode(url) {
  // У длинных ссылок укрупняем ячейки кода на узких экранах.
  const code = qrcode(0, url.length > 160 ? 'L' : 'M');
  code.addData(url);
  code.make();
  return '<div class="qr">' + code.createSvgTag({ cellSize: 5, margin: 20, scalable: true }) + '</div>';
}
async function copyText(s, b, proxy) {
  try {
    await navigator.clipboard.writeText(s);
    if (b && modal.open) b.textContent = 'Скопировано';
    else toast('Ссылка скопирована');
    return true;
  } catch {
    if (proxy && (proxy.id !== current?.id || !active(current))) return false;
    show(
      'Скопируйте ссылку',
      '<p>Выделите ссылку и нажмите «Копировать».</p><input id="manual" readonly aria-label="Ссылка">',
    );
    $('manual').value = s;
    if (s === current?.url) modal.dataset.proxy = current.id;
    $('manual').select();
    return false;
  }
}
$('copy').onclick = async () => {
  const p = current;
  if (!active(p)) return expire();
  if (await copyText(p.url, null, p)) {
    track('copy', p.id);
    if (p.id === current?.id && active(p)) startAttempt();
  }
};
$('proxyqr').onclick = () => {
  if (!active(current)) return expire();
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
    if (!active(current)) return show('Поделиться сайтом', '<p>Это локальная версия каталога.</p>');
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
  show('Как подключиться',
    '<ol><li>Нажмите «Подключить в Telegram» или «Подключить» в строке прокси.</li>' +
    '<li>Подтвердите действие в Telegram. Если приложение не открылось, используйте «Открыть через t.me», QR-код или скопируйте ссылку.</li>' +
    '<li>Вернитесь и отметьте результат. Если не вышло, нажмите «Другой прокси» или «Сменить».</li></ol>' +
    '<p>В Telegram может появиться канал спонсора прокси.</p>' +
    (current ? '<button id="history" class="box">Проверка · ' + current.name + '</button>' : ''));
  if (current) {
    const p = current;
    $('history').onclick = () => detail(byId(p.id));
    modal.dataset.proxy = p.id;
  }
};
$('about').onclick = () =>
  show('Как устроен каталог',
    '<p>В список попадают прокси, у которых за последний час в одном замере из трёх точек РФ прошли минимум 9 из 10 попыток в каждой точке.</p>' +
    '<p>Выше ставим прокси с лучшим результатом в самой слабой точке, затем сравниваем общее число успешных проверок. При равенстве учитываем отзывы с поправкой на число ответов. Если и они совпали, выше будет более свежая проверка.</p>' +
    '<p>Процент показывает долю ответов «Да» за сутки, когда есть хотя бы пять оценок. Метка «Новый» означает, что прокси впервые добавлен за последние 24 часа.</p>' +
    '<p>Кнопка «Подключить в Telegram» открывает прокси с указанным на ней номером. Чтобы вернуться к рекомендации, нажмите на название прокси с меткой «Рекомендуем».</p><p>Нажмите на время проверки, чтобы посмотреть результаты. Нажмите на название, чтобы выбрать прокси для QR-кода или копирования.</p>' +
    '<p>Учитываем один ответ из браузера на каждый прокси за 24 часа. «Другой прокси» открывает следующий вариант без голосования.</p>');
$('privacy').onclick = () => {
  const disabled = !!load('stats-off');
  const settings = navigator.globalPrivacyControl === true
    ? '<p>Статистика посещений отключена по настройкам браузера.</p>'
    : '<button id="statsToggle" class="box">' + (disabled ? 'Включить' : 'Отключить') +
      ' статистику посещений и нажатий</button>';
  show(
    'О данных',
    '<p>Браузер запоминает ваш выбор. При переходе, копировании ссылки или показе QR-кода в рейтинг передаются код прокси и случайные идентификаторы браузера и попытки. Попытка действует 30 минут. Ответ «Да» или «Нет» учитывается в рейтинге 24 часа и в общей статистике ответов за день.</p>' +
    '<p>Мы считаем открытия сайта, нажатия на ссылку канала и действия с прокси. Для этого браузер создаёт отдельный случайный код. В Supabase сохраняются его хеш, дата, тип действия и, если выбран прокси, его код. Через 30 дней остаются только суточные итоги. Отключение статистики не мешает голосовать.</p>' +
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
render();
refresh();
countVisit();
setInterval(() => {
  countVisit();
  if (!document.hidden) refresh();
}, 60000);
