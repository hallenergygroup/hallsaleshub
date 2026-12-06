/* Opens the week synopsis in Chrome and checks the live Monday–Sunday numbers.
   Needs playwright-core and Google Chrome:
   NODE_PATH=/tmp/pwtest/node_modules node tools/test_manager_browser.mjs http://127.0.0.1:8765 */
import { chromium } from 'playwright-core';
import fs from 'fs';

const base = process.argv[2] || 'http://127.0.0.1:8765';
const shots = '/tmp/hsh-shots';
fs.mkdirSync(shots, { recursive: true });
let failed = 0;
function check(name, cond, info) {
  if (cond) console.log('PASS ' + name + (info ? ' — ' + info : ''));
  else { failed++; console.error('FAIL ' + name + (info ? ' — ' + info : '')); }
}

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage']
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));

await page.goto(base + '/manager.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#lock:not([hidden])');
check('setup passcode on first open', (await page.locator('#lockmsg').innerText()).includes('Create a passcode'));
check('synopsis stays hidden until unlock', await page.locator('#board').isHidden());
await page.fill('#lockin', '2468');
await page.fill('#lockin2', '9999');
await page.click('#lockbtn');
check('mismatched passcode rejected', (await page.locator('#lockerr').innerText()).includes("don't match"));
await page.fill('#lockin', '2468');
await page.fill('#lockin2', '2468');
await page.click('#lockbtn');
await page.waitForSelector('#board:not([hidden])');
await page.waitForSelector('#board[data-ready="1"]');

const seeded = await page.evaluate(() => {
  const week = HallKPI.weekContaining(new Date());
  const today = week.through;
  const before = HallKPI.addDays(week.start, -1);
  const todayStart = HallKPI.midnightUtc(today);
  const store = {
    d1: 'no-answer', 'd1:ts': todayStart + 1000,
    d2: 'appointment', 'd2:ts': todayStart + 2000, 'd2:appt': today + ' 15:00',
    d3: 'sold', 'd3:ts': HallKPI.midnightUtc(before) + 1000,
    d4: 'follow-up', 'd4:ts': HallKPI.midnightUtc(week.start) + 1000, 'd4:fu': today
  };
  const knockLog = {};
  knockLog[before] = 11;
  knockLog[week.start] = 5;
  knockLog[today] = 77;
  localStorage.setItem('hallsaleshub-v1', JSON.stringify(store));
  localStorage.setItem('hallsaleshub-knocklog-v1', JSON.stringify(knockLog));
  localStorage.setItem('hallsaleshub-settings-v1', JSON.stringify({ goal: 40 }));
  return { today, before, start: week.start, end: week.end };
});

await page.click('#refresh');
await page.waitForSelector('#board[data-ready="1"]');
let view = await page.evaluate(() => {
  const fresh = HallKPI.computeSynopsis({
    store: JSON.parse(localStorage.getItem('hallsaleshub-v1')),
    knockLog: JSON.parse(localStorage.getItem('hallsaleshub-knocklog-v1')),
    goal: JSON.parse(localStorage.getItem('hallsaleshub-settings-v1')).goal,
    leadTotal: 204343
  }, new Date(window.__kpi.last.computedAt));
  const num = (id) => Number(document.getElementById(id).textContent.replace(/,/g, ''));
  return {
    domWeek: num('doors-week'),
    domToday: num('doors-today'),
    domAppt: num('appointments'),
    domSold: num('sold'),
    domRate: document.getElementById('rate').textContent,
    synopsis: document.getElementById('synopsis').textContent,
    goal: document.getElementById('goal-line').textContent,
    fresh,
    last: window.__kpi.last,
    renders: window.__kpi.renderCount,
    keys: Object.keys(localStorage),
    newCount: document.querySelector('[data-status="new"] b').textContent
  };
});

check('displayed week doors match a fresh compute', view.domWeek === view.fresh.doorsKnockedWeek, String(view.domWeek));
check('displayed today doors match a fresh compute', view.domToday === view.fresh.doorsKnockedToday, String(view.domToday));
check('today ignores the daily log value 77', view.domToday !== 77 && view.fresh.doorsKnockedToday !== 77);
check('prior Sunday is outside this week', !view.fresh.days.some((d) => d.date === seeded.before));
check('week total leaves out the prior Sunday 11', view.fresh.doorsKnockedWeek < 11 || view.fresh.days.some((d) => d.doors === 11) === false);
check('daily goal 40 is live from settings', view.goal.includes('40'));
check('appointments, sold, and rate match the fresh compute', view.domAppt === view.fresh.appointments && view.domSold === view.fresh.sold && view.domRate === view.fresh.apptSoldRate + '%');
check('synopsis text is the fresh sentence', view.synopsis === view.fresh.synopsis);
check('this week is the current Monday–Sunday', view.fresh.week.start === seeded.start && view.fresh.week.end === seeded.end && view.fresh.week.through === seeded.today);
check('no saved KPI cache key', !view.keys.some((k) => /kpi|synopsis|cache/i.test(k)));
check('New count follows the hub lead total', view.newCount.replace(/,/g, '') === String(view.fresh.newCount));

const rendersBefore = view.renders;
await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('hallsaleshub-v1'));
  const start = HallKPI.midnightUtc(HallKPI.chicagoYmd(new Date()));
  store.d5 = 'sold';
  store['d5:ts'] = start + 3000;
  localStorage.setItem('hallsaleshub-v1', JSON.stringify(store));
  const settings = JSON.parse(localStorage.getItem('hallsaleshub-settings-v1'));
  settings.goal = 15;
  localStorage.setItem('hallsaleshub-settings-v1', JSON.stringify(settings));
});
await page.click('#refresh');
view = await page.evaluate(() => {
  const num = (id) => Number(document.getElementById(id).textContent.replace(/,/g, ''));
  return {
    today: num('doors-today'),
    sold: num('sold'),
    goal: document.getElementById('goal-line').textContent,
    renders: window.__kpi.renderCount,
    lastToday: window.__kpi.last.doorsKnockedToday,
    lastSold: window.__kpi.last.sold
  };
});
check('refresh recomputes without a reload', view.renders > rendersBefore && view.today === view.lastToday && view.sold === view.lastSold && view.sold === 2, JSON.stringify(view));
check('changed daily goal shows up', view.goal.includes('15'));

await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#board:not([hidden])');
await page.waitForSelector('#board[data-ready="1"]');
const afterReload = await page.evaluate(() => ({
  sold: document.getElementById('sold').textContent,
  goal: document.getElementById('goal-line').textContent,
  hidden: document.getElementById('board').hidden
}));
check('reload stays unlocked and keeps the new sold count', afterReload.hidden === false && afterReload.sold === '2' && afterReload.goal.includes('15'), JSON.stringify(afterReload));

await page.screenshot({ path: shots + '/week-synopsis.png', fullPage: true });

await page.goto(base + '/index.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#tweek', { state: 'visible' });
const weekLink = page.locator('#tweek');
check('map toolbar links every unlocked manager to the synopsis', await weekLink.getAttribute('href') === 'manager.html');
check('Today panel links to the synopsis', await page.locator('a[href="manager.html"].btn').count() === 1);
await page.screenshot({ path: shots + '/hub-toolbar.png' });
await weekLink.click();
await page.waitForSelector('#board:not([hidden])');
await page.waitForSelector('#board[data-ready="1"]');
const fromHub = await page.evaluate(() => document.getElementById('sold').textContent);
check('opening Week from the hub shows the live book', fromHub === '2', fromHub);

const swReady = await page.evaluate(async () => {
  const reg = await navigator.serviceWorker.register('sw.js');
  await navigator.serviceWorker.ready;
  return reg.active ? reg.active.scriptURL : '';
});
check('service worker registered', swReady.endsWith('/sw.js'), swReady);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#board[data-ready="1"]');
const underSw = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('hallsaleshub-v1'));
  store.d6 = 'no-answer';
  store['d6:ts'] = HallKPI.midnightUtc(HallKPI.chicagoYmd(new Date())) + 4000;
  localStorage.setItem('hallsaleshub-v1', JSON.stringify(store));
  window.__kpi.render();
  return {
    today: document.getElementById('doors-today').textContent,
    last: String(window.__kpi.last.doorsKnockedToday),
    controlled: navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : ''
  };
});
check('under the service worker, refresh still reads the knock book', underSw.today === underSw.last, JSON.stringify(underSw));

const locked = await browser.newPage({ viewport: { width: 390, height: 844 } });
await locked.addInitScript(() => {
  localStorage.setItem('hallsaleshub-pass-v1', '0'.repeat(64));
});
await locked.goto(base + '/manager.html', { waitUntil: 'domcontentloaded' });
await locked.waitForSelector('#lock:not([hidden])');
check('a different passcode hash still asks to unlock', (await locked.locator('#lockmsg').innerText()) === 'Enter passcode');
await locked.fill('#lockin', '0000');
await locked.click('#lockbtn');
check('wrong passcode keeps the synopsis hidden', await locked.locator('#board').isHidden());
await locked.screenshot({ path: shots + '/week-lock-mobile.png' });
await locked.close();

check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));
await browser.close();
if (failed) {
  console.error(failed + ' browser checks failed');
  process.exit(1);
}
console.log('Browser checks passed.');
