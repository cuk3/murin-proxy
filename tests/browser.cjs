const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict');
process.env.MURIN_PORT = '4288';
const site = 'http://127.0.0.1:' + process.env.MURIN_PORT + '/';
const errors = [];
const row = (p, id) => p.locator('.row').filter({ has: p.locator('[data-detail="' + id + '"]') });
async function open(b, w) {
  const p = await b.newPage({ viewport: { width: w, height: 860 }, isMobile: w < 600, hasTouch: w < 600 });
  p.setDefaultTimeout(6500);
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await p.goto(site, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelector('#mode').textContent.includes('Обновлено'));
  assert.equal(await p.locator('.row').count(), 8);
  return p;
}
async function attempt(p, id) {
  if (await row(p, id).locator('.rowSelect').count()) await row(p, id).locator('.rowSelect').click();
  await p.click('#proxyqr');
  await p.click('#qrDone');
}
async function vote(p, res) {
  await p.click('[data-vote="' + res + '"]');
  await p.waitForSelector('#feedback', { state: 'hidden' });
}
const top = async (p) =>
  await p.locator('[data-detail]').evaluateAll((nodes) => nodes.map((el) => el.dataset.detail));
async function browsers() {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const [A, B] = await Promise.all([open(b, 390), open(b, 1366)]);
    await attempt(A, 'ru4a20f9e119');
    assert.equal(await row(A, 'ru4a20f9e119').locator('.badges').textContent(), 'Нет оценок');
    await vote(A, 'yes');
    await B.click('#refresh');
    await row(B, 'ru4a20f9e119').locator('.good').waitFor();
    assert.deepEqual((await top(B)).slice(0, 2), ['mt3', 'ru4a20f9e119']);
    assert.equal(await row(B, 'ru4a20f9e119').locator('.good').innerText(), '1');
    console.log('Vote in mobile browser reached desktop, proxy 07 is now second');
    await attempt(B, 't4619');
    await vote(B, 'no');
    await A.reload();
    await row(A, 't4619').locator('.bad').waitFor();
    assert.equal((await top(A)).at(-1), 't4619');
    await attempt(A, 'ru4a20f9e119');
    assert.equal(await A.locator('[data-vote]').count(), 0);
    await A.click('[data-skip]');
    console.log('Negative vote moved proxy 01 to last place, duplicate UI suppressed');
    await attempt(A, 'mt3');
    await vote(A, 'no');
    assert.equal((await top(A))[0], 'mt3');
    assert.notEqual(await A.locator('#chosen').innerText(), 'MT3');

    const cut = '**/murin-rating/v1/vote';
    await B.route(cut, async (route) => {
      await route.fetch();
      await route.abort();
    });
    await attempt(B, 'ru4a20f9e119');
    await B.click('[data-vote=yes]');
    await B.getByText('Нет подтверждения.', { exact: false }).waitFor();
    await B.unroute(cut);
    await vote(B, 'yes');
    assert.equal(await row(B, 'ru4a20f9e119').locator('.good').innerText(), '2');
    console.log('Lost confirmation and retry counted exactly once');
    for (const w of [320, 375, 768, 820, 1366]) {
      const page = await open(b, w);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), w);
      assert.equal(
        await page.locator('.row').evaluateAll((ns) => ns.every((n) => n.scrollWidth <= n.clientWidth + 1)),
        true,
      );

      await page.close();
    }
    await A.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await A.context().setOffline(true);
    await A.reload({ waitUntil: 'domcontentloaded' });
    await A.getByText('Рейтинг недоступен.', { exact: false }).waitFor();
    assert.equal(await A.locator('.row').count(), 8);
    const chosen = await A.locator('#chosen').innerText();
    await A.click('#change');
    assert.notEqual(chosen, await A.locator('#chosen').innerText());
    assert.ok((await A.locator('#go').getAttribute('href')).startsWith('tg://proxy?'));
    console.log('Responsive layout, offline PWA and proxy selection OK');
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
}

const { spawn } = require('node:child_process'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'murin-vote-test-'));
const demo = spawn(
  process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),
  [path.join(__dirname, 'preview.py')],
  { windowsHide: true, env: { ...process.env, MURIN_DATA: dir }, stdio: ['ignore', 'pipe', 'pipe'] },
);
let started = false;
demo.on('error', (err) => {
  console.error(err.message);
  process.exitCode = 1;
});
demo.once('exit', () => {
  if (!started) {
    process.exitCode = 1;
    console.error('Preview failed to start. Check port 4288 and Python.');
  }
});
demo.stdout.once('data', async () => {
  started = true;
  try {
    await browsers();
  } catch (e) {
    console.error(e.stack);
    process.exitCode = 1;
  } finally {
    demo.kill();
  }
});
