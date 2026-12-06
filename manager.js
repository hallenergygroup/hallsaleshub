/* Week synopsis page. Re-reads the hub knock book on every paint.
   Does not store the result in localStorage, sessionStorage, or Cache Storage. */
(function () {
  'use strict';
  var CFG = window.HALL_CONFIG || {};
  var lockMode = 'unlock';
  var leadTotal = null;
  var leadState = 'loading';

  function $(id) { return document.getElementById(id); }

  function loadJSON(key, fallback) {
    try {
      var v = JSON.parse(localStorage.getItem(key));
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }

  function readBook() {
    var settings = loadJSON(HallGate.SET_KEY, {});
    if (typeof settings !== 'object' || Array.isArray(settings)) settings = {};
    return {
      store: loadJSON(HallGate.STORE_KEY, {}),
      knockLog: loadJSON(HallGate.LOG_KEY, {}),
      goal: settings.goal
    };
  }

  function showLock(mode) {
    lockMode = mode;
    $('lock').hidden = false;
    $('board').hidden = true;
    $('lockin').value = '';
    $('lockin2').value = '';
    $('lockerr').textContent = '';
    var setup = mode === 'setup';
    $('lockin2').style.display = setup ? '' : 'none';
    $('lockmsg').textContent = setup ? 'Create a passcode for this device (4+ characters)' : 'Enter passcode';
    $('lockbtn').textContent = setup ? 'Save passcode' : 'Unlock';
    $('lockskip').style.display = setup ? '' : 'none';
    setTimeout(function () { $('lockin').focus(); }, 50);
  }

  function showBoard() {
    $('lock').hidden = true;
    $('board').hidden = false;
    try { sessionStorage.setItem(HallGate.SESSION_KEY, '1'); } catch (e) {}
    render();
  }

  function lockSubmit() {
    var a = $('lockin').value, b = $('lockin2').value, err = $('lockerr');
    var known = HallGate.hashes(CFG.passcodeHash);
    if (lockMode === 'unlock') {
      if (known.indexOf(HallGate.passHash(a)) < 0) {
        err.textContent = 'Wrong passcode.';
        $('lockin').value = '';
        return;
      }
      showBoard();
      return;
    }
    if (a.length < 4) { err.textContent = 'Use at least 4 characters.'; return; }
    if (a !== b) { err.textContent = "The two entries don't match."; return; }
    localStorage.setItem(HallGate.PASS_KEY, HallGate.passHash(a));
    localStorage.removeItem(HallGate.SKIP_KEY);
    showBoard();
  }

  function fmt(n) { return Number(n).toLocaleString('en-US'); }

  function chicagoClock(iso) {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: HallKPI.TZ,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short'
    }).format(new Date(iso));
  }

  function paint(snap) {
    $('synopsis').textContent = snap.synopsis;
    $('weeklabel').textContent = HallKPI.pretty(snap.week.start) + ' – ' + HallKPI.pretty(snap.week.end) + ' · Chicago';
    $('doors-week').textContent = fmt(snap.doorsKnockedWeek);
    $('doors-today').textContent = fmt(snap.doorsKnockedToday);
    $('goal-line').textContent = 'Doors today · daily goal ' + fmt(snap.dailyGoal);
    $('appointments').textContent = fmt(snap.appointments);
    $('sold').textContent = fmt(snap.sold);
    $('rate').textContent = snap.apptSoldRate + '%';

    var days = $('days');
    days.textContent = '';
    snap.days.forEach(function (d) {
      var cell = document.createElement('div');
      cell.className = 'day' + (d.today ? ' today' : '');
      cell.setAttribute('data-date', d.date);
      var lab = document.createElement('span');
      lab.textContent = d.label;
      var val = document.createElement('b');
      val.textContent = d.future ? '—' : String(d.doors);
      cell.appendChild(lab);
      cell.appendChild(val);
      days.appendChild(cell);
    });

    var box = $('statuses');
    box.textContent = '';
    snap.statusOrder.forEach(function (key) {
      if (key === 'new' && snap.newCount == null) return;
      var cell = document.createElement('div');
      cell.className = 'stat';
      cell.setAttribute('data-status', key);
      var b = document.createElement('b');
      b.textContent = fmt(key === 'new' ? snap.newCount : snap.statuses[key]);
      cell.appendChild(b);
      cell.appendChild(document.createTextNode(snap.statusLabel[key]));
      box.appendChild(cell);
    });

    $('followups').textContent = snap.followUpsDue + ' due today or overdue · ' + snap.followUpsTotal + ' open follow-ups';
    $('scope').textContent = 'Counted from this browser’s Hall Sales Hub knock book (statuses, the daily knock log, and the daily knock goal). Today’s doors use the same rule as the Today panel: a door counts when its status is no longer New and that status was set today, Chicago time. Earlier days this week use the hub’s daily knock log.';
    var omitted = snap.omitted.slice();
    if (snap.newCount != null) omitted = omitted.filter(function (line) { return line.indexOf('New (never knocked)') !== 0; });
    $('omitted').textContent = 'Left off this page: ' + omitted.join(' ');
    $('computed').textContent = 'Computed from the live knock book at ' + chicagoClock(snap.computedAt) + '. This page does not keep a saved copy of these numbers.';
    $('board').setAttribute('data-ready', leadState === 'loading' ? '0' : '1');
  }

  function render() {
    var book = readBook();
    if (typeof book.store !== 'object' || Array.isArray(book.store)) book.store = {};
    if (typeof book.knockLog !== 'object' || Array.isArray(book.knockLog)) book.knockLog = {};
    var snap = HallKPI.computeSynopsis({
      store: book.store,
      knockLog: book.knockLog,
      goal: book.goal,
      leadTotal: leadState === 'ready' ? leadTotal : null
    }, new Date());
    paint(snap);
    window.__kpi.renderCount += 1;
    window.__kpi.last = snap;
    return snap;
  }

  window.__kpi = { renderCount: 0, last: null, render: render, readBook: readBook };

  $('lockbtn').onclick = lockSubmit;
  $('lockin').onkeydown = $('lockin2').onkeydown = function (e) { if (e.key === 'Enter') lockSubmit(); };
  $('lockskip').onclick = function () {
    localStorage.setItem(HallGate.SKIP_KEY, '1');
    showBoard();
  };
  $('refresh').onclick = function () { render(); };
  window.addEventListener('focus', function () { if (!$('board').hidden) render(); });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && !$('board').hidden) render();
  });
  window.addEventListener('pageshow', function (ev) {
    if (ev.persisted && !$('board').hidden) render();
  });

  fetch('data/index.json', { cache: 'no-store' }).then(function (r) {
    if (!r.ok) throw new Error('index');
    return r.json();
  }).then(function (idx) {
    leadTotal = idx && typeof idx.total === 'number' ? idx.total : null;
    leadState = leadTotal == null ? 'missing' : 'ready';
  }).catch(function () {
    leadTotal = null;
    leadState = 'missing';
  }).then(function () {
    if (!$('board').hidden) render();
  });

  (function startGate() {
    var known = HallGate.hashes(CFG.passcodeHash);
    var skip = false, sess = false;
    try { skip = localStorage.getItem(HallGate.SKIP_KEY) === '1'; } catch (e) {}
    try { sess = sessionStorage.getItem(HallGate.SESSION_KEY) === '1'; } catch (e) {}
    if (known.length && sess) { showBoard(); return; }
    if (known.length) { showLock('unlock'); return; }
    if (skip) { showBoard(); return; }
    showLock('setup');
  })();
})();
