/* Live week math for the Hall Sales Hub synopsis. Run: node tools/test_kpi.js */
var fs = require('fs');
var path = require('path');
var assert = require('assert');
var kpi = require('../kpi.js');
var gate = require('../gate.js');

var failed = 0;
function check(name, cond) {
  if (cond) { console.log('PASS ' + name); return; }
  failed++;
  console.error('FAIL ' + name);
}

function appPassHash() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  var start = src.indexOf('function sha256');
  var end = src.indexOf('window.__sha256');
  assert.ok(start > 0 && end > start, 'app.js passcode functions moved');
  var fn = new Function(src.slice(start, end) + '\nreturn { sha256: sha256, passHash: passHash };');
  return fn();
}

var app = appPassHash();
check('manager passcode hash matches the hub', gate.passHash('2468') === app.passHash('2468') && gate.passHash('ab cd') === app.passHash('ab cd'));
check('passcode hash is 64 hex chars', /^[0-9a-f]{64}$/.test(gate.passHash('2468')));
check('kpi math does not touch storage or caches', !/localStorage|sessionStorage|caches|Cache-Control/.test(kpi.computeSynopsis.toString()));

check('Chicago midnight in December is 06:00 UTC', kpi.midnightUtc('2026-12-06') === Date.parse('2026-12-06T06:00:00.000Z'));
check('Chicago midnight in July is 05:00 UTC', kpi.midnightUtc('2026-07-04') === Date.parse('2026-07-04T05:00:00.000Z'));
check('Chicago midnight after the spring change is 05:00 UTC', kpi.midnightUtc('2026-03-09') === Date.parse('2026-03-09T05:00:00.000Z'));

var sundayNoon = new Date('2026-12-06T18:00:00.000Z');
var sundayLate = new Date('2026-12-07T05:59:00.000Z');
var mondayStart = new Date('2026-12-07T06:00:00.000Z');
check('Dec 6 2026 noon Chicago is Sunday', kpi.chicagoParts(sundayNoon).weekday === 'Sun' && kpi.chicagoYmd(sundayNoon) === '2026-12-06');
check('one minute before Chicago Monday is still Sunday', kpi.chicagoYmd(sundayLate) === '2026-12-06');
check('Chicago Monday midnight starts the next week', kpi.chicagoYmd(mondayStart) === '2026-12-07');

var week = kpi.weekContaining(sundayNoon);
check('Sunday Dec 6 week starts Monday Nov 30', week.start === '2026-11-30' && week.end === '2026-12-06' && week.through === '2026-12-06');
var nextWeek = kpi.weekContaining(mondayStart);
check('Dec 7 week is Monday Dec 7 through Sunday Dec 13', nextWeek.start === '2026-12-07' && nextWeek.end === '2026-12-13' && nextWeek.through === '2026-12-07');

var july4 = new Date('2026-07-04T17:00:00.000Z'); // noon CDT
var julyWeek = kpi.weekContaining(july4);
check('July 4 2026 week is Monday June 29 through Sunday July 5', julyWeek.start === '2026-06-29' && julyWeek.end === '2026-07-05' && julyWeek.through === '2026-07-04');

var todayStart = kpi.midnightUtc('2026-12-06');
var store = {
  p1: 'no-answer', 'p1:ts': todayStart + 1000,
  p2: 'sold', 'p2:ts': todayStart + 5000,
  p3: 'appointment', 'p3:ts': Date.parse('2026-11-01T18:00:00.000Z'), 'p3:appt': '2026-11-02 10:00',
  p4: 'follow-up', 'p4:ts': kpi.midnightUtc('2026-11-30') + 1000, 'p4:fu': '2026-12-06',
  p5: 'dnk', 'p5:ts': todayStart + 2000,
  p6: 'sold', 'p6:ts': Date.parse('2026-10-01T18:00:00.000Z'), 'p6:fu': '2026-12-01',
  'note-only:note': 'ignore'
};
var knockLog = { '2026-11-29': 9, '2026-11-30': 4, '2026-12-05': 2, '2026-12-06': 99 };
var snap = kpi.computeSynopsis({ store: store, knockLog: knockLog, goal: 80, leadTotal: 100 }, sundayNoon);

check('today uses door timestamps, not the daily log entry of 99', snap.doorsKnockedToday === 3);
check('week total is Mon log + Sat log + today, and drops the prior Sunday', snap.doorsKnockedWeek === 9);
check('Monday and Saturday keep the hub daily log', snap.days[0].doors === 4 && snap.days[5].doors === 2 && snap.days[6].doors === 3);
check('no future day on a Sunday', snap.days.every(function (d) { return d.future === false; }));
check('daily goal is the hub setting', snap.dailyGoal === 80);
check('appointments and sold are current book counts', snap.appointments === 1 && snap.sold === 2);
check('worked doors exclude New', snap.worked === 6);
check('appt+sold rate matches the hub rounding', snap.apptSoldRate === Math.round(100 * (1 + 2) / 6));
check('sold and do-not-knock follow-ups stay out of the callback count', snap.followUpsDue === 1 && snap.followUpsTotal === 1);
check('New count uses the hub formula', snap.newCount === 100 - 6);
check('synopsis names this Monday–Sunday week and the live door count', snap.synopsis.indexOf('November 30, 2026–December 6, 2026') >= 0 && snap.synopsis.indexOf('9 doors knocked') >= 0 && snap.synopsis.indexOf('daily goal of 80') >= 0);
check('revenue is named as omitted', snap.omitted.some(function (line) { return line.indexOf('Revenue') >= 0; }));

store.p7 = 'new';
var withExplicitNew = kpi.computeSynopsis({ store: store, knockLog: knockLog, goal: 50, leadTotal: 10 }, sundayNoon);
check('a stored New status is put back into the New total', withExplicitNew.newCount === 10 - 7 + 1);

var empty = kpi.computeSynopsis({ store: {}, knockLog: {}, goal: '', leadTotal: null }, sundayNoon);
check('empty book is zero and omits New', empty.doorsKnockedWeek === 0 && empty.apptSoldRate === 0 && empty.newCount === null && empty.dailyGoal === 50);

var first = kpi.computeSynopsis({ store: { a: 'sold', 'a:ts': todayStart }, knockLog: {}, goal: 50 }, sundayNoon);
store.a = 'no-answer';
var second = kpi.computeSynopsis({ store: { a: 'no-answer', 'a:ts': todayStart }, knockLog: {}, goal: 50 }, sundayNoon);
check('each call recomputes; the first result stays put', first.sold === 1 && second.sold === 0 && second.statuses['no-answer'] === 1);

var liveNow = new Date();
var live = kpi.computeSynopsis({ store: {}, knockLog: {}, goal: 50 }, liveNow);
var liveWeek = kpi.weekContaining(liveNow);
check('live week contains today and runs Monday through Sunday', live.week.through === kpi.chicagoYmd(liveNow) && live.week.start === liveWeek.start && live.week.end === kpi.addDays(live.week.start, 6));
check('live week start is Monday and end is Sunday', kpi.weekContaining(new Date(kpi.midnightUtc(live.week.start) + 15 * 3600000)).weekday === 'Mon' && kpi.weekContaining(new Date(kpi.midnightUtc(live.week.end) + 15 * 3600000)).weekday === 'Sun');
check('live through-date is inside the week', live.week.through >= live.week.start && live.week.through <= live.week.end);

var wed = new Date('2026-12-02T18:00:00.000Z'); // Wednesday Dec 2, 2026 noon CST
var mid = kpi.computeSynopsis({
  store: { a: 'no-answer', 'a:ts': kpi.midnightUtc('2026-12-02') + 10 },
  knockLog: { '2026-11-30': 1, '2026-12-01': 2, '2026-12-08': 7 },
  goal: 50
}, wed);
check('a Wednesday week stops at today and ignores the next Tuesday', mid.week.start === '2026-11-30' && mid.week.end === '2026-12-06' && mid.doorsKnockedWeek === 4 && mid.days[2].today === true && mid.days[3].future === true && mid.days[3].doors === null);

if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('All KPI checks passed. Live Chicago week is ' + live.week.start + ' through ' + live.week.end + ', through ' + live.week.through + '.');
