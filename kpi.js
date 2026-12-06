/* Hall Sales Hub week synopsis.
   Uses only figures the hub already keeps:
   - hallsaleshub-v1 door statuses and :ts / :fu fields (app.js renderAnalytics, renderStats, renderCallbacks)
   - hallsaleshub-knocklog-v1 daily knock counts for earlier days
   - hallsaleshub-settings-v1 goal (daily knock goal, default 50)
   Reporting week is Monday through Sunday, America/Chicago, through today.
   This function does not read or write storage. Callers pass the current book in and get a new result back. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HallKPI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  var TZ = 'America/Chicago';
  var WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var WD_INDEX = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var STATUS_ORDER = ['new', 'no-answer', 'not-interested', 'follow-up', 'appointment', 'sold', 'dnk'];
  var STATUS_LABEL = {
    'new': 'New',
    'no-answer': 'No Answer',
    'not-interested': 'Not Interested',
    'follow-up': 'Follow-Up',
    'appointment': 'Appointment Set',
    'sold': 'Sold',
    'dnk': 'Do Not Knock'
  };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function chicagoParts(date) {
    var fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
      hourCycle: 'h23'
    });
    var map = {};
    fmt.formatToParts(date).forEach(function (p) {
      if (p.type !== 'literal') map[p.type] = String(p.value).trim();
    });
    var hour = map.hour === '24' ? '00' : map.hour;
    var weekday = (map.weekday || '').replace(/\./g, '').slice(0, 3);
    return {
      year: map.year,
      month: map.month,
      day: map.day,
      hour: hour,
      minute: map.minute,
      second: map.second,
      weekday: weekday,
      ymd: map.year + '-' + map.month + '-' + map.day
    };
  }

  function chicagoYmd(date) { return chicagoParts(date).ymd; }

  function addDays(ymd, n) {
    var p = ymd.split('-').map(Number);
    var t = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
    return t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate());
  }

  function pretty(ymd) {
    var p = ymd.split('-').map(Number);
    return MONTHS[p[1] - 1] + ' ' + p[2] + ', ' + p[0];
  }

  /* UTC instant when the Chicago clock reads ymd at 00:00:00. */
  function midnightUtc(ymd) {
    var p = ymd.split('-').map(Number);
    var utc = Date.UTC(p[0], p[1] - 1, p[2], 6, 0, 0);
    for (var i = 0; i < 4; i++) {
      var got = chicagoParts(new Date(utc));
      var asUtc = Date.UTC(+got.year, +got.month - 1, +got.day, +got.hour, +got.minute, +got.second);
      var target = Date.UTC(p[0], p[1] - 1, p[2], 0, 0, 0);
      var diff = target - asUtc;
      utc += diff;
      if (diff === 0) break;
    }
    return utc;
  }

  function weekContaining(now) {
    var p = chicagoParts(now);
    var offset = WD_INDEX[p.weekday];
    if (offset === undefined) throw new Error('Unrecognized Chicago weekday: ' + p.weekday);
    var start = addDays(p.ymd, -offset);
    return { start: start, end: addDays(start, 6), through: p.ymd, weekday: p.weekday };
  }

  function num(v, d) {
    var n = parseFloat(v);
    return isNaN(n) ? d : n;
  }

  function touchedPins(store) {
    var out = [];
    for (var k in store) {
      if (k.indexOf(':') < 0 && STATUS_LABEL[store[k]]) out.push(k);
    }
    return out;
  }

  function piece(n, one, many) {
    return n + ' ' + (n === 1 ? one : many);
  }

  function computeSynopsis(input, now) {
    input = input || {};
    now = now instanceof Date ? now : new Date();
    var store = input.store || {};
    var knockLog = input.knockLog || {};
    var goal = Math.max(1, Math.round(num(input.goal, 50)));
    var week = weekContaining(now);
    var todayStart = midnightUtc(week.through);
    var pins = touchedPins(store);
    var counts = {};
    STATUS_ORDER.forEach(function (s) { counts[s] = 0; });
    var knockedToday = 0;
    pins.forEach(function (pin) {
      var st = store[pin];
      counts[st]++;
      if (st !== 'new' && (num(store[pin + ':ts'], 0) >= todayStart)) knockedToday++;
    });
    var worked = 0;
    STATUS_ORDER.forEach(function (s) { if (s !== 'new') worked += counts[s]; });
    var apptSoldRate = worked ? Math.round(100 * (counts.appointment + counts.sold) / worked) : 0;

    var days = [];
    var doorsKnockedWeek = 0;
    for (var i = 0; i < 7; i++) {
      var date = addDays(week.start, i);
      var future = date > week.through;
      var doors = null;
      if (!future) {
        doors = date === week.through ? knockedToday : Math.max(0, Math.round(num(knockLog[date], 0)));
        doorsKnockedWeek += doors;
      }
      days.push({ date: date, label: WEEKDAYS[i], doors: doors, future: future, today: date === week.through });
    }

    var leadTotal = input.leadTotal;
    var newCount = null;
    var omitted = [];
    if (leadTotal === null || leadTotal === undefined || leadTotal === '') {
      omitted.push('New (never knocked) needs the hub lead index total, which is not loaded.');
    } else {
      newCount = Math.max(0, Math.round(num(leadTotal, 0)) - pins.length + counts['new']);
      counts['new'] = newCount;
    }
    omitted.push('Revenue, commission, and the dollar value of sold jobs are not recorded by Hall Sales Hub.');
    omitted.push('A combined total across phones is not recorded. Hall Sales Hub keeps each knock book on the device that logged it.');

    var followUpsDue = 0;
    var followUpsTotal = 0;
    for (var key in store) {
      if (key.slice(-3) !== ':fu' || !store[key]) continue;
      var pin = key.slice(0, -3);
      var st = STATUS_LABEL[store[pin]] ? store[pin] : 'new';
      if (st === 'sold' || st === 'dnk' || st === 'not-interested') continue;
      followUpsTotal++;
      if (String(store[key]) <= week.through) followUpsDue++;
    }

    var synopsis = 'This Monday–Sunday week (' + pretty(week.start) + '–' + pretty(week.end) +
      ', Chicago) has ' + piece(doorsKnockedWeek, 'door', 'doors') + ' knocked through ' + pretty(week.through) +
      ', including ' + knockedToday + ' today, against a daily goal of ' + goal + '. The book now shows ' +
      piece(counts.appointment, 'appointment', 'appointments') + ' and ' + counts.sold +
      ' sold, and the appointment-or-sold rate on worked doors is ' + apptSoldRate + '%. ' +
      piece(followUpsDue, 'follow-up is', 'follow-ups are') + ' due or overdue.';

    return {
      timezone: TZ,
      computedAt: now.toISOString(),
      week: week,
      doorsKnockedToday: knockedToday,
      doorsKnockedWeek: doorsKnockedWeek,
      days: days,
      dailyGoal: goal,
      appointments: counts.appointment,
      sold: counts.sold,
      worked: worked,
      apptSoldRate: apptSoldRate,
      statuses: counts,
      newCount: newCount,
      followUpsDue: followUpsDue,
      followUpsTotal: followUpsTotal,
      synopsis: synopsis,
      omitted: omitted,
      statusOrder: STATUS_ORDER.slice(),
      statusLabel: STATUS_LABEL
    };
  }

  return {
    TZ: TZ,
    STATUS_ORDER: STATUS_ORDER,
    STATUS_LABEL: STATUS_LABEL,
    chicagoParts: chicagoParts,
    chicagoYmd: chicagoYmd,
    addDays: addDays,
    pretty: pretty,
    midnightUtc: midnightUtc,
    weekContaining: weekContaining,
    computeSynopsis: computeSynopsis
  };
});
