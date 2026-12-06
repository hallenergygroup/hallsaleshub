/* HallSalesHub v1.1 — Hall Home Solutions canvassing hub.
   Lead rows (data/leads-*.json):
   [lat, lon, address, city, zip, roof_age, year_built, storm_type, storm_date, pin, bldg_sf, stories, area, owner?]
   Everything Anthony enters is saved on the device (localStorage + IndexedDB for photos).
   Use Export JSON/CSV to back it up. */
(function () {
'use strict';
var CFG = window.HALL_CONFIG || {};
var diag = window.__diag || function () {};
var PHONE = '872-216-2246';

/* ---------- small helpers ---------- */
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function money(n) { return '$' + Math.round(n || 0).toLocaleString(); }
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function ymd(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function today0() { var d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
function fmtDate(s) { if (!s) return ''; var p = s.split('-'); if (p.length !== 3) return s; var d = new Date(+p[0], +p[1] - 1, +p[2]); return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); }
function loadJSON(k, def) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { diag('Could not save on this device (storage full?) — export a backup now.', true); return false; } }
function num(v, d) { var n = parseFloat(v); return isNaN(n) ? d : n; }

/* SHA-256 (pure JS so it also works without HTTPS) */
function sha256(str) {
  var ascii = unescape(encodeURIComponent(str));
  function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
  var mp = Math.pow, maxWord = mp(2, 32), result = '', words = [], asciiBitLength = ascii.length * 8, i, j;
  var hash = [], k = [], primeCounter = 0, isComposite = {};
  for (var candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (mp(candidate, .5) * maxWord) | 0;
      k[primeCounter++] = (mp(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  hash = hash.slice(0, 8);
  ascii += '\x80';
  while (ascii.length % 64 - 56) ascii += '\x00';
  for (i = 0; i < ascii.length; i++) { j = ascii.charCodeAt(i); words[i >> 2] |= j << ((3 - i) % 4) * 8; }
  words[words.length] = ((asciiBitLength / maxWord) | 0);
  words[words.length] = (asciiBitLength);
  for (j = 0; j < words.length;) {
    var w = words.slice(j, j += 16), oldHash = hash;
    hash = hash.slice(0, 8);
    for (i = 0; i < 64; i++) {
      var w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
      var temp1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ ((~e) & hash[6])) + k[i] +
        (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
      var temp2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
    }
    for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }
  for (i = 0; i < 8; i++) for (j = 3; j + 1; j--) { var b = (hash[i] >> (j * 8)) & 255; result += ((b < 16) ? 0 : '') + b.toString(16); }
  return result;
}
function passHash(code) { return sha256('hallsaleshub|' + code); }
window.__sha256 = sha256;

/* ---------- storage keys (v1.0 keys kept so existing knock data carries over) ---------- */
var LS = 'hallsaleshub-v1', TERR_KEY = 'hallsaleshub-terr-v1', PR_KEY = 'hallsaleshub-prices-v1';
var SET_KEY = 'hallsaleshub-settings-v1', LOG_KEY = 'hallsaleshub-knocklog-v1', META_KEY = 'hallsaleshub-meta-v1';
var PASS_KEY = 'hallsaleshub-pass-v1', SKIP_KEY = 'hallsaleshub-passskip-v1';

var store = loadJSON(LS, {}); if (typeof store !== 'object' || Array.isArray(store)) store = {};
function saveStore() { saveJSON(LS, store); }
var knockLog = loadJSON(LOG_KEY, {});
var meta = loadJSON(META_KEY, { lastBackup: 0, changes: 0, snooze: 0 });
function saveMeta() { saveJSON(META_KEY, meta); }

var DEFAULT_SCOPE = [
  'Remove existing roofing down to the deck; haul away all debris',
  'Inspect roof deck; any damaged decking found is priced separately before it is replaced',
  'Install underlayment, ice & water barrier where needed, and drip edge',
  'Install new shingles, ridge caps, vents and flashing per manufacturer instructions',
  'Full cleanup of the property, including a magnetic nail sweep'
].join('\n');
var DEFAULTS = {
  cutPct: 50, overheadPct: 10, ret: '', mat: '', lab: '',
  company: CFG.companyName || 'Hall Home Roofing', licName: '', licNum: '', validDays: 30,
  scope: DEFAULT_SCOPE, terms: '',
  goal: 50,
  routeUrl: CFG.routingUrl || 'https://router.project-osrm.org', maxStops: 75, chunk: 25,
  autolock: 30, backupDays: 3
};
var S = loadJSON(SET_KEY, {});
(function migrate() {
  var k; for (k in DEFAULTS) if (S[k] === undefined) S[k] = DEFAULTS[k];
  var pr = loadJSON(PR_KEY, null);  // v1.0 remembered last-used $/sq — use as defaults once
  if (pr && !S._migratedPR) {
    if (S.ret === '' && pr.ret) S.ret = pr.ret;
    if (S.mat === '' && pr.mat) S.mat = pr.mat;
    if (S.lab === '' && pr.lab) S.lab = pr.lab;
    S._migratedPR = true;
  }
  saveJSON(SET_KEY, S);
})();
function saveSettings() { saveJSON(SET_KEY, S); }
function licenseOK() { return String(S.licName || '').trim() !== '' && String(S.licNum || '').trim() !== ''; }

/* ---------- lock screen (light gate) ---------- */
var lockMode = 'unlock', booted = false, lastActive = Date.now(), lockedNow = true;
function hashes() { return [localStorage.getItem(PASS_KEY), CFG.passcodeHash].filter(function (h) { return h && String(h).length === 64; }); }
function showLock(mode) {
  lockMode = mode; lockedNow = true;
  $('lock').hidden = false;
  $('lockin').value = ''; $('lockin2').value = ''; $('lockerr').textContent = '';
  var setup = mode === 'setup' || mode === 'change-new';
  $('lockin2').style.display = setup ? '' : 'none';
  $('lockmsg').textContent = mode === 'setup' ? 'Create a passcode for this device (4+ characters)'
    : mode === 'change-old' ? 'Enter your current passcode'
    : mode === 'change-new' ? 'Enter a new passcode (4+ characters)' : 'Enter passcode';
  $('lockbtn').textContent = setup ? 'Save passcode' : (mode === 'change-old' ? 'Next' : 'Unlock');
  $('lockskip').style.display = (mode === 'setup' || mode.indexOf('change') === 0) ? '' : 'none';
  $('lockskip').textContent = mode === 'setup' ? 'Skip for now (not recommended)' : 'Cancel';
  setTimeout(function () { $('lockin').focus(); }, 50);
}
function unlocked() {
  $('lock').hidden = true; lockedNow = false; lastActive = Date.now();
  try { sessionStorage.setItem('hss-unlocked', '1'); } catch (e) {}
  $('app').hidden = false;
  if (!booted) { booted = true; boot(); } else if (map) map.invalidateSize();
}
function lockSubmit() {
  var a = $('lockin').value, b = $('lockin2').value, err = $('lockerr');
  if (lockMode === 'unlock' || lockMode === 'change-old') {
    if (hashes().indexOf(passHash(a)) < 0) { err.textContent = 'Wrong passcode.'; $('lockin').value = ''; return; }
    if (lockMode === 'unlock') unlocked(); else showLock('change-new');
    return;
  }
  if (a.length < 4) { err.textContent = 'Use at least 4 characters.'; return; }
  if (a !== b) { err.textContent = "The two entries don't match."; return; }
  localStorage.setItem(PASS_KEY, passHash(a));
  localStorage.removeItem(SKIP_KEY);
  if (lockMode === 'change-new') { alert('Passcode changed.'); }
  unlocked();
}
$('lockbtn').onclick = lockSubmit;
$('lockin').onkeydown = $('lockin2').onkeydown = function (e) { if (e.key === 'Enter') lockSubmit(); };
$('lockskip').onclick = function () {
  if (lockMode === 'setup') { localStorage.setItem(SKIP_KEY, '1'); }
  unlocked();
};
function lockNow() {
  try { sessionStorage.removeItem('hss-unlocked'); } catch (e) {}
  if (hashes().length) showLock('unlock'); else alert('Set a passcode first: Settings → Change passcode.');
}
['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, function () { lastActive = Date.now(); }, { passive: true }); });
function idleCheck() {
  var mins = num(S.autolock, 0);
  if (!lockedNow && mins > 0 && hashes().length && Date.now() - lastActive > mins * 60000) {
    try { sessionStorage.removeItem('hss-unlocked'); } catch (e) {}
    showLock('unlock');
  }
}
setInterval(idleCheck, 20000);
document.addEventListener('visibilitychange', function () { if (!document.hidden) idleCheck(); });

/* ---------- statuses (pin colors: brand where possible, functional where needed) ---------- */
var STATUS = {
  'new':            { label: 'New',             color: '#67ACD3' },
  'no-answer':      { label: 'No Answer',       color: '#ff9500' },
  'not-interested': { label: 'Not Interested',  color: '#AB2E2B' },
  'follow-up':      { label: 'Follow-Up',       color: '#e0b000' },
  'appointment':    { label: 'Appointment Set', color: '#2e7d32' },
  'sold':           { label: 'Sold',            color: '#0E335D' },
  'dnk':            { label: 'Do Not Knock',    color: '#666666' }
};
var NO_ROUTE = { 'not-interested': 1, 'sold': 1, 'dnk': 1 };
function stOf(pin) { var s = store[pin]; return STATUS[s] ? s : 'new'; }

/* ---------- state ---------- */
var map, IDX = null, LEADS = [], markers = [], byPin = {}, loaded = {}, loading = {};
var areaOn = {}, zipQ = '', textQ = '', statQ = '', pins = null, lastDrawn = [], userLL = null;
var AREA_ORDER = ['Worth', 'Bremen', 'Orland', 'Palos', 'Thornton', 'Lemont', 'Rich', 'DuPage', 'Will'];
var AREA_LABEL = { 'DuPage': 'DuPage (age unverified)', 'Will': 'Will (age unverified)' };

/* ---------- boot ---------- */
function boot() {
  if (typeof L === 'undefined') { diag('Map library failed to load.', true); return; }
  if (location.protocol === 'file:') {
    diag('Opened as a file. Lead data only loads from a web address — see README "Test on your computer".', true);
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  if (window.innerWidth < 600) $('panel').classList.add('collapsed');
  initMap();
  wireUI();
  renderStats(); renderAnalytics(); renderCallbacks(); renderBackupInfo(); renderTerrs();
  fetch('data/storms.json').then(function (r) { return r.json(); }).then(plotStorms)
    .catch(function () { diag('Storm layer could not load.', true); });
  fetch('data/index.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (idx) {
      IDX = idx;
      diag(idx.total.toLocaleString() + ' leads available in ' + Object.keys(idx.areas).length + ' areas');
      buildAreaList(); populateZips(); renderStats();
      return toggleArea('Worth', true, true);
    })
    .then(function () { diag('ready'); window.__ready = true; maybeRemind(); })
    .catch(function (e) { diag('Lead index failed to load (' + e.message + '). Serve the folder from a web server.', true); });
}

function initMap() {
  map = L.map('map', { renderer: L.canvas(), zoomControl: true, preferCanvas: true }).setView([41.65, -87.75], 12);
  var sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics' });
  var streets = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
    maxZoom: 19, subdomains: 'abcd', attribution: '&copy; OpenStreetMap &copy; CARTO' });
  sat.addTo(map);
  window.__hailLayer = L.layerGroup().addTo(map); window.__windLayer = L.layerGroup().addTo(map); window.__torLayer = L.layerGroup().addTo(map);
  L.control.layers({ 'Satellite (Earth)': sat, 'Streets': streets },
    { 'Hail (12 mo)': window.__hailLayer, 'Wind 60kt+ (12 mo)': window.__windLayer, 'Tornadoes (12 mo)': window.__torLayer },
    { position: 'topright' }).addTo(map);
  map.on('click', onMapClickDraw);
  map.on('locationfound', function (e) {
    userLL = e.latlng;
    if (window.__me) map.removeLayer(window.__me);
    window.__me = L.circleMarker(e.latlng, { radius: 9, color: '#FFFFFF', weight: 3, fillColor: '#0E335D', fillOpacity: 1 }).addTo(map).bindTooltip('You are here');
  });
  map.on('locationerror', function () { alert("Couldn't get your location. Allow location for this site in your phone settings."); });
  diag('map ready');
}

/* ---------- storms (hail / wind / tornado) ---------- */
var stormShapes = [], monthOn = {};
function plotStorms(STORMS) {
  var H = window.__hailLayer, W = window.__windLayer, T = window.__torLayer;
  function reg(layer, type, month, grp) { stormShapes.push({ layer: layer, type: type, month: month }); layer.addTo(grp); }
  STORMS.forEach(function (e) {
    var popup, month = e.date.slice(0, 7);
    monthOn[month] = true;
    if (e.t === 'h') {
      popup = '<b>' + esc(e.mag) + ' in hail</b><br>' + esc(e.date) + '<br><span style="font-size:.8em">Shaded area: homes within 3 mi of this report.</span>';
      reg(L.circle([e.lat, e.lon], { radius: 4828, color: '#67ACD3', weight: 2, fillColor: '#67ACD3', fillOpacity: 0.08 }).bindPopup(popup), 'h', month, H);
      reg(L.circleMarker([e.lat, e.lon], { radius: 5, color: '#0E335D', weight: 1, fillColor: '#67ACD3', fillOpacity: 1 }).bindPopup(popup), 'h', month, H);
    } else if (e.t === 'w') {
      popup = '<b>' + esc(e.mag) + ' kt thunderstorm wind</b><br>' + esc(e.date) + '<br><span style="font-size:.8em">Shaded area: homes within 2 mi of this report.</span>';
      reg(L.circle([e.lat, e.lon], { radius: 3219, color: '#ff9500', weight: 2, fillColor: '#ff9500', fillOpacity: 0.07 }).bindPopup(popup), 'w', month, W);
      reg(L.circleMarker([e.lat, e.lon], { radius: 5, color: '#ff9500', fillColor: '#ff9500', fillOpacity: 1 }).bindPopup(popup), 'w', month, W);
    } else if (e.t === 't') {
      popup = '<b>' + esc(e.f ? e.f + ' ' : '') + 'tornado</b><br>' + esc(e.date) + '<br><span style="font-size:.8em">Dashed ring: homes within 5 mi of the track.</span>';
      reg(L.polyline([[e.lat, e.lon], [e.elat, e.elon]], { color: '#AB2E2B', weight: 5 }).bindPopup(popup), 't', month, T);
      reg(L.circle([(e.lat + e.elat) / 2, (e.lon + e.elon) / 2], { radius: 8047, color: '#AB2E2B', weight: 2, dashArray: '8 6', fill: false }).bindPopup(popup), 't', month, T);
    }
  });
  var mc = {};
  stormShapes.forEach(function (s) { mc[s.month] = (mc[s.month] || 0) + 1; });
  var names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], box = $('monthlist');
  Object.keys(mc).sort().forEach(function (mm) {
    var lab = document.createElement('label'), cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = true;
    cb.onchange = function () { monthOn[mm] = cb.checked; refreshStorms(); };
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode(names[parseInt(mm.slice(5, 7), 10) - 1] + ' ' + mm.slice(0, 4) + ' (' + (mc[mm] / 2) + ' reports)'));
    box.appendChild(lab);
  });
  diag(STORMS.length + ' storm reports plotted');
}
function refreshStorms() {
  stormShapes.forEach(function (s) {
    var grp = s.type === 'h' ? window.__hailLayer : (s.type === 'w' ? window.__windLayer : window.__torLayer);
    if (monthOn[s.month]) { if (!grp.hasLayer(s.layer)) grp.addLayer(s.layer); } else if (grp.hasLayer(s.layer)) grp.removeLayer(s.layer);
  });
}
function setAllMonths(v) {
  for (var k in monthOn) monthOn[k] = v;
  var cbs = $('monthlist').querySelectorAll('input');
  for (var i = 0; i < cbs.length; i++) cbs[i].checked = v;
  refreshStorms();
}

/* ---------- lead data: loaded per area on demand ---------- */
function showLoad(txt, pct) {
  $('loadbar').hidden = !txt; $('loadtxt').textContent = txt || ''; $('loadfill').style.width = (pct || 0) + '%';
}
function fetchWithProgress(url, label) {
  return fetch(url).then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    var total = +r.headers.get('content-length') || 0;
    if (!r.body || !r.body.getReader || !total || r.headers.get('content-encoding')) { showLoad(label + '…', 50); return r.text(); }
    var reader = r.body.getReader(), got = 0, parts = [];
    function pump() {
      return reader.read().then(function (res) {
        if (res.done) { var dec = new TextDecoder(), out = ''; parts.forEach(function (p) { out += dec.decode(p, { stream: true }); }); return out + dec.decode(); }
        parts.push(res.value); got += res.value.length;
        showLoad(label + ' ' + Math.min(99, Math.round(100 * got / total)) + '%', 100 * got / total);
        return pump();
      });
    }
    return pump();
  });
}
function loadArea(a) {
  if (loaded[a]) return Promise.resolve();
  if (loading[a]) return loading[a];
  var info = IDX && IDX.areas[a];
  if (!info) return Promise.reject(new Error('Unknown area ' + a));
  loading[a] = fetchWithProgress('data/' + info.file, 'Loading ' + a + ' (' + info.count.toLocaleString() + ' leads)')
    .then(function (txt) {
      var rows = JSON.parse(txt), i;
      for (i = 0; i < rows.length; i++) addLead(rows[i]);
      loaded[a] = true; delete loading[a]; showLoad('');
      diag(a + ': ' + rows.length.toLocaleString() + ' leads loaded');
      renderCallbacks(); renderTerrs();
    })
    .catch(function (e) { delete loading[a]; showLoad(''); diag('Could not load ' + a + ' (' + e.message + ')', true); throw e; });
  return loading[a];
}
function addLead(row) {
  var idx = LEADS.length;
  LEADS.push(row);
  var m = L.circleMarker([row[0], row[1]], { radius: 6, color: '#FFFFFF', weight: 1.5, fillColor: STATUS[stOf(row[9])].color, fillOpacity: 0.92 });
  m.leadIdx = idx;
  m.on('click', function () { showLead(idx, m); });
  markers.push(m);
  if (byPin[row[9]] === undefined) byPin[row[9]] = idx;
}
function buildAreaList() {
  var box = $('arealist'); box.innerHTML = '';
  AREA_ORDER.concat(Object.keys(IDX.areas).filter(function (a) { return AREA_ORDER.indexOf(a) < 0; })).forEach(function (a) {
    var info = IDX.areas[a]; if (!info) return;
    var lab = document.createElement('label'), cb = document.createElement('input');
    cb.type = 'checkbox'; cb.id = 'area-' + a; cb.checked = !!areaOn[a];
    cb.onchange = function () { toggleArea(a, cb.checked).catch(function () { cb.checked = false; }); };
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode((AREA_LABEL[a] || a) + ' (' + info.count.toLocaleString() + ')'));
    box.appendChild(lab);
  });
}
function toggleArea(a, on) {
  var cb = $('area-' + a);
  if (on) {
    var n = 0, k; for (k in areaOn) if (areaOn[k]) n++;
    if (n >= 3 && !areaOn[a]) { if (cb) cb.checked = false; alert('Max 3 areas at a time — uncheck one first.'); return Promise.resolve(); }
    areaOn[a] = true; if (cb) cb.checked = true;
    return loadArea(a).then(function () {
      var list = applyFilters();
      if (list.length && !zipQ) fitTo(list);
    }, function (e) { delete areaOn[a]; throw e; });
  }
  delete areaOn[a];
  applyFilters();
  return Promise.resolve();
}
function fitTo(list) {
  var b = L.latLngBounds(list.slice(0, 20000).map(function (m) { return m.getLatLng(); }));
  if (b.isValid()) map.fitBounds(b.pad(0.1));
}
function populateZips() {
  var sel = $('zipfilter');
  Object.keys(IDX.zips).sort().forEach(function (z) {
    var info = IDX.zips[z], o = document.createElement('option');
    o.value = z;
    o.textContent = z + ' — ' + info.city + ', ' + info.counties.join('/') + ' Co. (' + info.count.toLocaleString() + ')';
    sel.appendChild(o);
  });
  diag(Object.keys(IDX.zips).length + ' ZIP codes available');
}

/* ---------- filtering ---------- */
function applyFilters() {
  var list = [], i, m, r, useAreas = !zipQ, cap = textQ ? 8000 : Infinity;
  for (i = 0; i < markers.length && list.length < cap; i++) {
    m = markers[i]; r = LEADS[m.leadIdx];
    if (useAreas) { if (!areaOn[r[12]]) continue; } else if (r[4] !== zipQ) continue;
    if (statQ && stOf(r[9]) !== statQ) continue;
    if (textQ) {
      var hay = (r[2] + ' ' + r[3] + ' ' + r[4] + ' ' + (r[13] || '') + ' ' + (store[r[9] + ':owner'] || '')).toUpperCase();
      if (hay.indexOf(textQ) < 0) continue;
    }
    list.push(m);
  }
  if (pins) map.removeLayer(pins);
  pins = L.layerGroup(list).addTo(map);
  lastDrawn = list;
  var where = zipQ ? 'ZIP ' + zipQ : (Object.keys(areaOn).join(', ') || 'no areas selected');
  $('showing').textContent = 'Showing ' + list.length.toLocaleString() + (list.length >= cap ? '+' : '') + ' pins · ' + where;
  return list;
}

/* ---------- popup: status, notes, follow-up, photos, estimate ---------- */
function snapshot(pin, r) { store[pin + ':a'] = [r[2], r[3], r[4], r[0], r[1], r[12]]; }
function changed() { meta.changes = (meta.changes || 0) + 1; saveMeta(); saveStore(); renderBackupInfo(); maybeRemind(); }
function logKnock() { var d = ymd(); knockLog[d] = (knockLog[d] || 0) + 1; saveJSON(LOG_KEY, knockLog); }

function showLead(i, marker) {
  var r = LEADS[i], pin = r[9], cur = stOf(pin);
  var owner = store[pin + ':owner'] || r[13] || '';
  var est = store[pin + ':est'] || {};
  var btns = '';
  for (var k in STATUS) btns += '<button data-s="' + k + '"' + (k === cur ? ' class="active"' : '') + '><span class="dot" style="background:' + STATUS[k].color + '"></span>' + STATUS[k].label + '</button>';
  var age = r[5] === 'UNVERIFIED' ? 'Roof age: <b>unverified</b> <span style="font-size:.78em;color:#4a5868">(no year-built in free county data)</span>'
    : 'Roof age: ~' + esc(r[5]) + ' yrs (built ' + esc(r[6]) + ')';
  var html = '<div class="pop">' +
    '<b class="addr">' + esc(r[2]) + '</b><br>' + esc(r[3]) + ', IL ' + esc(r[4]) +
    '<input id="p-owner" placeholder="Owner name…" value="' + esc(owner) + '" style="margin-top:6px;font-weight:700">' +
    '<div style="margin-top:4px">' + age + '<br>Storm: ' + esc(r[7]) + ' ' + esc(r[8]) + '</div>' +
    '<div class="qhead" id="p-qhead"></div>' +
    '<div class="disp-grid">' + btns + '</div>' +
    '<textarea id="p-note" rows="2" placeholder="Knock note…" style="margin-top:8px">' + esc(store[pin + ':note'] || '') + '</textarea>' +
    '<div class="f2"><label>Follow-up date<input id="p-fu" type="date" value="' + esc(store[pin + ':fu'] || '') + '"></label>' +
    '<label>Appointment<input id="p-appt" placeholder="e.g. 2026-10-20 10:00" value="' + esc(store[pin + ':appt'] || '') + '"></label></div>' +
    '<div class="psect"><b>Photos</b> <button class="btn" id="p-addph" style="padding:4px 8px;font-size:.75em">📷 Add photo</button>' +
    '<input type="file" id="p-file" accept="image/*" multiple hidden><div class="thumbs" id="p-thumbs"></div></div>' +
    '<div class="psect"><b>Instant Estimate</b> <span style="font-size:.72em;color:#4a5868">(county records)</span>' +
    (num(r[10], 0) === 0 ? '<div class="warn">No county building size — enter roof squares yourself.</div>' : '') +
    '<div class="f2"><label>Squares<input id="e-sq" type="number" step="0.5"></label><label>Retail $/sq<input id="e-ret" type="number"></label></div>' +
    '<div class="f2"><label>Material $/sq<input id="e-mat" type="number"></label><label>Labor $/sq<input id="e-lab" type="number"></label></div>' +
    '<div><b>Price: <span id="e-price">—</span></b> &nbsp; Your cut (' + num(S.cutPct, 50) + '%): <span id="e-cut">—</span></div></div>' +
    '<div class="row2" style="margin-top:8px"><button class="btn primary" id="p-prop">📄 Proposal</button>' +
    '<a class="btn" style="text-align:center;text-decoration:none" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + r[0] + ',' + r[1] + '">Directions</a></div>' +
    '</div>';
  marker.bindPopup(html, { maxWidth: 320, maxHeight: Math.max(280, Math.round(window.innerHeight * 0.7)), autoPanPaddingTopLeft: [10, 70] }).openPopup();
  var root = marker.getPopup().getElement(); if (!root) return;
  function q(sel) { return root.querySelector(sel); }

  var btnNodes = root.querySelectorAll('.disp-grid button');
  Array.prototype.forEach.call(btnNodes, function (btn) {
    btn.onclick = function () {
      var s = btn.dataset.s, prevTs = store[pin + ':ts'] || 0, prevSt = stOf(pin);
      snapshot(pin, r);
      if (s === 'new') { delete store[pin]; delete store[pin + ':ts']; }
      else {
        store[pin] = s; store[pin + ':ts'] = Date.now();
        if (prevSt === 'new' || prevTs < today0()) logKnock();
      }
      if (s === 'appointment' && !store[pin + ':appt']) {
        var w = prompt('Appointment date/time (e.g. 2026-10-20 10:00):', '');
        if (w) { store[pin + ':appt'] = w; q('#p-appt').value = w; }
      }
      if (s === 'follow-up' && !store[pin + ':fu']) {
        var t = new Date(); t.setDate(t.getDate() + 1);
        store[pin + ':fu'] = ymd(t); q('#p-fu').value = store[pin + ':fu'];
      }
      marker.setStyle({ fillColor: STATUS[s].color });
      Array.prototype.forEach.call(btnNodes, function (x) { x.classList.remove('active'); });
      btn.classList.add('active');
      changed(); renderStats(); renderAnalytics(); renderCallbacks();
    };
  });
  function bindField(sel, key, after) {
    var el = q(sel); if (!el) return;
    el.onchange = function () {
      snapshot(pin, r);
      if (el.value.trim()) store[pin + key] = el.value.trim(); else delete store[pin + key];
      changed(); if (after) after();
    };
  }
  bindField('#p-note', ':note'); bindField('#p-owner', ':owner');
  bindField('#p-fu', ':fu', renderCallbacks); bindField('#p-appt', ':appt', renderAnalytics);

  /* photos */
  q('#p-addph').onclick = function () { q('#p-file').click(); };
  q('#p-file').onchange = function () {
    var files = Array.prototype.slice.call(this.files || []); this.value = '';
    if (!files.length) return;
    snapshot(pin, r);
    Promise.all(files.map(function (f) { return shrinkImage(f).then(function (b) { return Photos.add(pin, b); }); }))
      .then(function () { return Photos.count(pin); })
      .then(function (n) { store[pin + ':ph'] = n; changed(); renderThumbs(); })
      .catch(function (e) { alert('Could not save photo: ' + e.message); });
  };
  function renderThumbs() {
    var box = q('#p-thumbs'); if (!box) return;
    Photos.list(pin).then(function (list) {
      box.innerHTML = '';
      list.forEach(function (p) {
        var url = URL.createObjectURL(p.blob), d = document.createElement('div');
        d.className = 'thumb';
        d.innerHTML = '<img alt="door photo"><button title="Delete photo">✕</button>';
        d.querySelector('img').src = url;
        d.querySelector('img').onclick = function () { viewPhoto(url); };
        d.querySelector('button').onclick = function () {
          if (!confirm('Delete this photo?')) return;
          Photos.del(p.id).then(function () { return Photos.count(pin); }).then(function (n) { if (n) store[pin + ':ph'] = n; else delete store[pin + ':ph']; changed(); renderThumbs(); });
        };
        box.appendChild(d);
      });
    }).catch(function () { box.textContent = 'Photos unavailable in this browser mode.'; });
  }
  renderThumbs();

  /* estimate */
  var sf = num(r[10], 0), stN = num(r[11], 0) || 1.5;
  var autoSq = sf > 0 ? (sf / stN) * 1.15 * 1.12 / 100 : 0;
  q('#e-sq').value = est.sq != null ? est.sq : (autoSq ? autoSq.toFixed(1) : '');
  q('#e-ret').value = est.ret != null ? est.ret : S.ret;
  q('#e-mat').value = est.mat != null ? est.mat : S.mat;
  q('#e-lab').value = est.lab != null ? est.lab : S.lab;
  function calc(save) {
    var sq = num(q('#e-sq').value, 0), rt = num(q('#e-ret').value, 0), mt = num(q('#e-mat').value, 0), lb = num(q('#e-lab').value, 0);
    var e = estimate(sq, rt, mt, lb);
    q('#e-price').textContent = money(e.sale); q('#e-cut').textContent = money(e.cut);
    q('#p-qhead').innerHTML = 'Instant quote: <b>' + money(e.sale) + '</b> <span style="color:#4a5868;font-size:.8em">' + sq.toFixed(1) + ' sq @ ' + money(rt) + '/sq</span>' +
      '<br>Your cut (' + num(S.cutPct, 50) + '%): <b>' + money(e.cut) + '</b>' + (rt ? '' : ' <span style="font-size:.75em;color:#4a5868">— set default $/sq in Settings</span>');
    if (save) { store[pin + ':est'] = { sq: sq, ret: rt, mat: mt, lab: lb }; snapshot(pin, r); saveStore(); }
  }
  ['#e-sq', '#e-ret', '#e-mat', '#e-lab'].forEach(function (s) { q(s).oninput = function () { calc(true); }; });
  calc(false);
  q('#p-prop').onclick = function () { openProposal(i); };
}
function estimate(sq, rt, mt, lb) {
  var sale = sq * rt, net = sale - sale * num(S.overheadPct, 10) / 100 - sq * mt - sq * lb;
  return { sale: sale, net: net, cut: net * num(S.cutPct, 50) / 100 };
}
function viewPhoto(url) {
  var ov = document.createElement('div');
  ov.className = 'modal'; ov.style.alignItems = 'center';
  ov.innerHTML = '<img style="max-width:96vw;max-height:90vh;border-radius:10px;border:3px solid #FFFFFF" alt="door photo">';
  ov.querySelector('img').src = url;
  ov.onclick = function () { ov.remove(); };
  document.body.appendChild(ov);
}
function shrinkImage(file) {
  return new Promise(function (res) {
    var img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () {
      var max = 1600, w = img.naturalWidth, h = img.naturalHeight, s = Math.min(1, max / Math.max(w, h));
      var c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { res(b || file); }, 'image/jpeg', 0.82);
    };
    img.onerror = function () { URL.revokeObjectURL(url); res(file); };
    img.src = url;
  });
}

/* ---------- photos in IndexedDB ---------- */
var Photos = (function () {
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('IndexedDB not available')); return; }
      var rq = indexedDB.open('hallsaleshub-photos', 1);
      rq.onupgradeneeded = function () { var os = rq.result.createObjectStore('photos', { keyPath: 'id', autoIncrement: true }); os.createIndex('pin', 'pin'); };
      rq.onsuccess = function () { res(rq.result); };
      rq.onerror = function () { dbp = null; rej(rq.error); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction('photos', mode), os = t.objectStore('photos'), out = fn(os);
        t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }
  return {
    add: function (pin, blob, ts) { return tx('readwrite', function (os) { return os.add({ pin: pin, ts: ts || Date.now(), type: blob.type || 'image/jpeg', blob: blob }); }); },
    list: function (pin) { return tx('readonly', function (os) { return os.index('pin').getAll(pin); }); },
    count: function (pin) { return tx('readonly', function (os) { return os.index('pin').count(pin); }); },
    del: function (id) { return tx('readwrite', function (os) { return os.delete(id); }); },
    all: function () { return tx('readonly', function (os) { return os.getAll(); }); }
  };
})();

/* ---------- counts, scoreboard, daily goal, callbacks ---------- */
function touchedPins() { var out = [], k; for (k in store) if (k.indexOf(':') < 0 && STATUS[store[k]]) out.push(k); return out; }
function renderStats() {
  var counts = {}, k, tp = touchedPins();
  for (k in STATUS) counts[k] = 0;
  tp.forEach(function (p) { counts[store[p]]++; });
  counts['new'] = Math.max(0, (IDX ? IDX.total : 0) - tp.length + counts['new']);
  var s = '', lg = '';
  for (k in STATUS) {
    s += '<div class="stat"><b>' + counts[k].toLocaleString() + '</b>' + STATUS[k].label + '</div>';
    lg += '<div><span class="dot" style="background:' + STATUS[k].color + '"></span>' + STATUS[k].label + '</div>';
  }
  $('stats').innerHTML = s; $('legend').innerHTML = lg;
}
function addrOf(pin) {
  var i = byPin[pin];
  if (i !== undefined) return LEADS[i][2] + ', ' + LEADS[i][3];
  var a = store[pin + ':a']; return a ? a[0] + ', ' + a[1] : 'Parcel ' + pin;
}
function renderAnalytics() {
  var t0 = today0(), knockedToday = 0, funnel = {}, appts = [], k;
  for (k in STATUS) funnel[k] = 0;
  touchedPins().forEach(function (p) {
    var st = store[p]; funnel[st]++;
    if (st !== 'new' && (store[p + ':ts'] || 0) >= t0) knockedToday++;
    if (st === 'appointment') appts.push({ when: store[p + ':appt'] || 'no time set', pin: p });
  });
  var worked = 0; for (k in funnel) if (k !== 'new') worked += funnel[k];
  var conv = worked ? Math.round(100 * (funnel.appointment + funnel.sold) / worked) : 0;
  var goal = Math.max(1, Math.round(num(S.goal, 50))), pct = Math.min(100, Math.round(100 * knockedToday / goal));
  var days = [], dl = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], maxv = goal, i;
  for (i = 6; i >= 0; i--) {
    var d = new Date(); d.setDate(d.getDate() - i);
    var v = i === 0 ? knockedToday : (knockLog[ymd(d)] || 0);
    days.push({ v: v, lab: dl[d.getDay()], today: i === 0 }); if (v > maxv) maxv = v;
  }
  $('goalbox').innerHTML = '<div class="goal"><div class="goalbar"><div class="goalfill' + (knockedToday >= goal ? ' done' : '') + '" style="width:' + pct + '%"></div></div>' +
    '<div class="goaltxt">' + knockedToday + ' / ' + goal + ' doors today' + (knockedToday >= goal ? ' — goal hit!' : ' — ' + (goal - knockedToday) + ' to go') + '</div>' +
    '<div class="week">' + days.map(function (x) { return '<div class="' + (x.today ? 'today' : '') + '" title="' + x.v + ' doors" style="height:' + Math.max(4, Math.round(100 * x.v / maxv)) + '%"></div>'; }).join('') + '</div>' +
    '<div class="weeklab">' + days.map(function (x) { return '<span>' + x.lab + '</span>'; }).join('') + '</div></div>';
  appts.sort(function (a, b) { return a.when < b.when ? -1 : 1; });
  var html = '<div class="stat"><b>' + knockedToday + '</b>Knocked today</div>' +
    '<div class="stat"><b>' + funnel.appointment + '</b>Appointments</div>' +
    '<div class="stat"><b>' + funnel.sold + '</b>Sold</div>' +
    '<div class="stat"><b>' + conv + '%</b>Appt+Sold rate</div>';
  if (appts.length) html += '<div style="width:100%;font-size:.78em;margin-top:4px"><b>Upcoming appointments:</b><br>' +
    appts.slice(0, 8).map(function (a) { return esc(a.when) + ' — ' + esc(addrOf(a.pin)); }).join('<br>') + '</div>';
  $('analytics').innerHTML = html;
}
function renderCallbacks() {
  var list = [], k, td = ymd();
  for (k in store) {
    if (k.slice(-3) !== ':fu' || !store[k]) continue;
    var pin = k.slice(0, -3), st = stOf(pin);
    if (st === 'sold' || st === 'dnk' || st === 'not-interested') continue;
    list.push({ pin: pin, date: store[k], st: st });
  }
  list.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  var box = $('callbacks');
  if (!list.length) { box.textContent = 'No follow-ups yet. Set a follow-up date on any door.'; return; }
  var due = list.filter(function (x) { return x.date <= td; }).length;
  box.innerHTML = '<div style="margin-bottom:4px"><b>' + due + '</b> due today or overdue · ' + list.length + ' total</div>' +
    list.slice(0, 60).map(function (x) {
      var cls = x.date < td ? 'cb overdue' : 'cb';
      var when = x.date < td ? 'Overdue ' + fmtDate(x.date) : x.date === td ? 'Today' : fmtDate(x.date);
      return '<div class="' + cls + '" data-pin="' + esc(x.pin) + '"><span class="when">' + esc(when) + '</span> — ' + esc(addrOf(x.pin)) +
        ' <span class="dot" style="background:' + STATUS[x.st].color + '"></span>' + (store[x.pin + ':note'] ? '<br><span style="color:#4a5868">' + esc(String(store[x.pin + ':note']).slice(0, 80)) + '</span>' : '') + '</div>';
    }).join('');
  Array.prototype.forEach.call(box.querySelectorAll('.cb'), function (row) { row.onclick = function () { goToDoor(row.getAttribute('data-pin')); }; });
}
function goToDoor(pin) {
  function open() {
    var i = byPin[pin]; if (i === undefined) return false;
    var m = markers[i];
    if (pins && !pins.hasLayer(m)) pins.addLayer(m);
    map.setView(m.getLatLng(), 18);
    showLead(i, m); return true;
  }
  if (open()) return;
  var a = store[pin + ':a'];
  if (a && a[5] && IDX && IDX.areas[a[5]]) loadArea(a[5]).then(function () { if (!open()) alert('Door not found in the lead data.'); });
  else alert('This door is not in the loaded areas. Turn on its area first.');
}

/* ---------- territories ---------- */
var terrs = loadJSON(TERR_KEY, []); if (!Array.isArray(terrs)) terrs = [];
var drawing = false, draftPts = [], draftLine = null, draftDots = [], terrLayers = [];
var TERR_COLORS = ['#0E335D', '#67ACD3', '#AB2E2B', '#2e7d32', '#ff9500', '#6a3d9a', '#0aa6a6'];
function pip(lat, lon, poly) {
  var inside = false, i, j;
  for (i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    var xi = poly[i][1], yi = poly[i][0], xj = poly[j][1], yj = poly[j][0];
    if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function terrCount(t) { var n = 0; for (var i = 0; i < LEADS.length; i++) if (pip(LEADS[i][0], LEADS[i][1], t.pts)) n++; return n; }
function saveTerrs() { saveJSON(TERR_KEY, terrs); }
function renderTerrs() {
  if (!map) return;
  terrLayers.forEach(function (l) { map.removeLayer(l); }); terrLayers = [];
  var box = $('terrlist'); box.innerHTML = '';
  terrs.forEach(function (t, idx) {
    var c = TERR_COLORS[idx % TERR_COLORS.length], n = terrCount(t);
    var poly = L.polygon(t.pts, { color: c, weight: 2, fillOpacity: 0.12 }).addTo(map);
    poly.bindTooltip(esc(t.name) + ' — ' + n.toLocaleString() + ' loaded leads');
    terrLayers.push(poly);
    var row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:6px;margin:4px 0;cursor:pointer';
    row.innerHTML = '<span class="dot" style="background:' + c + '"></span><span style="flex:1"></span><button class="btn" style="padding:2px 8px">✕</button>';
    row.children[1].textContent = t.name + ' (' + n.toLocaleString() + ')';
    row.children[2].onclick = function (e) { e.stopPropagation(); if (!confirm('Delete territory "' + t.name + '"?')) return; terrs.splice(idx, 1); saveTerrs(); renderTerrs(); };
    row.onclick = function () { map.fitBounds(poly.getBounds()); };
    box.appendChild(row);
  });
}
function startDraw() {
  if (drawing) { finishDraw(); return; }
  drawing = true; draftPts = []; draftDots = [];
  map.doubleClickZoom.disable();
  if (pins) map.removeLayer(pins);
  var b = $('drawbtn'); b.textContent = 'Drawing… tap the map, then Finish'; b.classList.remove('primary'); b.classList.add('call');
  draftLine = L.polyline([], { color: '#AB2E2B', weight: 2, dashArray: '6 6' }).addTo(map);
  var fb = document.createElement('button');
  fb.id = 'finishdraw'; fb.textContent = 'Finish Territory'; fb.className = 'btn primary';
  fb.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:1001;padding:12px 24px;font-size:1em;box-shadow:0 2px 8px rgba(0,0,0,.3)';
  fb.onclick = finishDraw;
  document.body.appendChild(fb);
}
function onMapClickDraw(e) {
  if (!drawing) return;
  draftPts.push([e.latlng.lat, e.latlng.lng]);
  draftLine.setLatLngs(draftPts);
  draftDots.push(L.circleMarker(e.latlng, { radius: 5, color: '#AB2E2B', fillColor: '#AB2E2B', fillOpacity: 1 }).addTo(map));
}
function finishDraw() {
  if (!drawing) return;
  drawing = false; map.doubleClickZoom.enable();
  if (pins) pins.addTo(map);
  if (draftLine) map.removeLayer(draftLine);
  draftDots.forEach(function (d) { map.removeLayer(d); }); draftDots = [];
  var fb = $('finishdraw'); if (fb) fb.remove();
  var b = $('drawbtn'); b.textContent = 'Draw Territory'; b.classList.add('primary'); b.classList.remove('call');
  if (draftPts.length >= 3) {
    var name = prompt('Territory name:', 'Territory ' + (terrs.length + 1));
    if (name) { terrs.push({ name: name, pts: draftPts }); saveTerrs(); }
  }
  draftPts = []; renderTerrs();
}

/* ---------- route planner: nearest-neighbour order, OSRM in chunks, straight-line fallback ---------- */
var routeLayer = null, routeBusy = false;
function d2(a, b) { var x = (a.lng - b.lng) * Math.cos(a.lat * Math.PI / 180), y = a.lat - b.lat; return x * x + y * y; }
function orderNN(pts, start) {
  var rem = pts.slice(), ordered = [], i, si = 0;
  if (start) { var bd0 = Infinity; for (i = 0; i < rem.length; i++) { var dd = d2(rem[i].getLatLng(), start); if (dd < bd0) { bd0 = dd; si = i; } } }
  else for (i = 1; i < rem.length; i++) if (rem[i].getLatLng().lat > rem[si].getLatLng().lat) si = i;
  ordered.push(rem.splice(si, 1)[0]);
  while (rem.length) {
    var last = ordered[ordered.length - 1].getLatLng(), bi = 0, bd = Infinity;
    for (i = 0; i < rem.length; i++) { var d = d2(rem[i].getLatLng(), last); if (d < bd) { bd = d; bi = i; } }
    ordered.push(rem.splice(bi, 1)[0]);
  }
  return ordered;
}
function haversineMi(a, b) {
  var R = 3958.8, toR = Math.PI / 180, dLat = (b.lat - a.lat) * toR, dLon = (b.lng - a.lng) * toR;
  var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}
function chunkRoute(ordered, size) {
  var out = [], i; size = Math.max(2, size);
  for (i = 0; i < ordered.length - 1; i += size - 1) out.push(ordered.slice(i, Math.min(ordered.length, i + size)));
  return out;
}
function fetchTimeout(url, ms) {
  var ctl = window.AbortController ? new AbortController() : null;
  var t = setTimeout(function () { if (ctl) ctl.abort(); }, ms);
  return fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
}
function clearRoute() {
  if (routeLayer) map.removeLayer(routeLayer);
  routeLayer = null; $('routelist').textContent = 'No route yet. Filter pins, then tap 🧭.';
}
function planRoute() {
  if (routeBusy) return;
  if (routeLayer) { clearRoute(); return; }
  var cand = lastDrawn.filter(function (m) { return !NO_ROUTE[stOf(LEADS[m.leadIdx][9])]; });
  var maxStops = Math.max(2, Math.round(num(S.maxStops, 75))), center = userLL || map.getCenter();
  if (cand.length > maxStops) {
    cand = cand.map(function (m) { return { m: m, d: d2(m.getLatLng(), center) }; })
      .sort(function (a, b) { return a.d - b.d; }).slice(0, maxStops).map(function (x) { return x.m; });
  }
  if (cand.length < 2) { alert('Filter to at least 2 knockable pins first (pick a ZIP, area or search).'); return; }
  var ordered = orderNN(cand, userLL), chunks = chunkRoute(ordered, Math.round(num(S.chunk, 25)));
  var base = String(S.routeUrl || DEFAULTS.routeUrl).replace(/\/+$/, '');
  routeLayer = L.layerGroup().addTo(map); routeBusy = true;
  var miles = 0, mins = 0, fallbackN = 0, ci = 0;
  diag('planning route: ' + ordered.length + ' stops in ' + chunks.length + ' leg(s)…');
  $('routelist').textContent = 'Planning ' + ordered.length + ' stops…';
  function straight(ch) {
    L.polyline(ch.map(function (m) { return m.getLatLng(); }), { color: '#AB2E2B', weight: 4, dashArray: '8 8' }).addTo(routeLayer);
    for (var i = 1; i < ch.length; i++) miles += haversineMi(ch[i - 1].getLatLng(), ch[i].getLatLng());
    fallbackN++;
  }
  function next() {
    if (!routeLayer) { routeBusy = false; return; }
    if (ci >= chunks.length) return done();
    var ch = chunks[ci++];
    var coords = ch.map(function (m) { var ll = m.getLatLng(); return ll.lng.toFixed(6) + ',' + ll.lat.toFixed(6); }).join(';');
    fetchTimeout(base + '/route/v1/driving/' + coords + '?overview=full&geometries=geojson', 15000)
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!routeLayer) return;
        if (!j.routes || !j.routes.length) { straight(ch); return; }
        L.geoJSON(j.routes[0].geometry, { style: { color: '#0E335D', weight: 5, opacity: 0.9 } }).addTo(routeLayer);
        miles += j.routes[0].distance / 1609.34; mins += j.routes[0].duration / 60;
      })
      .catch(function () { if (routeLayer) straight(ch); })
      .then(function () { setTimeout(next, ci < chunks.length ? 1100 : 0); });   // be polite to the free server
  }
  function done() {
    routeBusy = false;
    ordered.forEach(function (m, i) {
      L.marker(m.getLatLng(), { icon: L.divIcon({ className: '', html: '<div style="background:#0E335D;color:#FFFFFF;border:2px solid #67ACD3;border-radius:12px;font:700 11px Arial;padding:1px 5px;white-space:nowrap">' + (i + 1) + '</div>', iconSize: null }), interactive: false }).addTo(routeLayer);
    });
    renderRouteList(ordered, chunks, miles, mins, fallbackN);
    var b = L.latLngBounds(ordered.map(function (m) { return m.getLatLng(); })); map.fitBounds(b.pad(0.1));
    diag('route ready: ' + ordered.length + ' stops, ' + miles.toFixed(1) + ' mi' + (fallbackN ? ' (' + fallbackN + ' leg(s) straight-line)' : ''));
  }
  next();
}
function renderRouteList(ordered, chunks, miles, mins, fallbackN) {
  var size = Math.max(2, Math.round(num(S.chunk, 25)));
  var html = '<b>' + ordered.length + ' stops · ' + miles.toFixed(1) + ' mi' + (mins ? ' · ~' + Math.round(mins) + ' min driving' : '') + '</b>' +
    (fallbackN ? '<div class="warn" style="color:#AB2E2B">' + fallbackN + ' of ' + chunks.length + ' leg(s) are straight lines (routing server unreachable); miles there are as-the-crow-flies.</div>' : '') +
    '<div class="fine">Skips Sold, Not Interested and Do Not Knock. Tap 🧭 again to clear.</div>';
  ordered.forEach(function (m, idx) {
    if (chunks.length > 1 && idx % (size - 1) === 0 && idx < ordered.length - 1) html += '<div class="rchunk">Leg ' + (Math.floor(idx / (size - 1)) + 1) + '</div>';
    var r = LEADS[m.leadIdx];
    html += '<div class="rstop" data-i="' + idx + '"><b>' + (idx + 1) + '.</b> <span>' + esc(r[2]) + ', ' + esc(r[3]) + '</span>' +
      '<a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + r[0] + ',' + r[1] + '">Go</a></div>';
  });
  var box = $('routelist'); box.innerHTML = html;
  Array.prototype.forEach.call(box.querySelectorAll('.rstop'), function (row) {
    row.onclick = function (e) { if (e.target.tagName === 'A') return; var m = ordered[+row.getAttribute('data-i')]; map.setView(m.getLatLng(), 18); showLead(m.leadIdx, m); };
  });
}

/* ---------- proposal / printable estimate ---------- */
var propIdx = null;
function openProposal(i) {
  propIdx = i;
  var r = LEADS[i], pin = r[9], est = store[pin + ':est'] || {};
  var sf = num(r[10], 0), stN = num(r[11], 0) || 1.5, autoSq = sf > 0 ? (sf / stN) * 1.15 * 1.12 / 100 : 0;
  var d = new Date(), v = new Date(), days = Math.max(1, Math.round(num(S.validDays, 30)));
  v.setDate(v.getDate() + days);
  var co = S.company || DEFAULTS.company;
  $('p_company').textContent = co; $('p_repco').textContent = co; $('p_footco').textContent = co;
  $('p_licname').textContent = S.licName || '(license name missing)';
  $('p_licnum').textContent = S.licNum || '(number missing)';
  $('p_footlic').textContent = (S.licName || '—') + ' No. ' + (S.licNum || '—');
  $('p_date').textContent = d.toLocaleDateString();
  $('p_no').textContent = 'HHR-' + ymd(d).replace(/-/g, '') + '-' + String(pin).slice(-4);
  $('p_validtxt').textContent = 'until ' + v.toLocaleDateString();
  $('p_cust').value = store[pin + ':owner'] || r[13] || '';
  $('p_addr').innerHTML = esc(r[2]) + '<br>' + esc(r[3]) + ', IL ' + esc(r[4]) + (r[6] ? '<br><span style="color:#4a5868;font-size:.9em">Built ' + esc(r[6]) + (num(r[11], 0) ? ' · ' + esc(r[11]) + ' story' : '') + '</span>' : '');
  $('p_scope').textContent = S.scope || DEFAULT_SCOPE;
  $('p_sq').value = est.sq != null ? est.sq : (autoSq ? autoSq.toFixed(1) : '');
  $('p_rate').value = est.ret != null ? est.ret : S.ret;
  $('p_l2').value = ''; $('p_l3').value = ''; $('p_a2').value = ''; $('p_a3').value = '';
  var terms = 'This estimate is good for ' + days + ' days from the date above. ' +
    'Final price is confirmed after an on-site inspection and measurement. Work starts only after a signed agreement.';
  if (String(S.terms || '').trim()) terms += '\n' + String(S.terms).trim();
  $('p_terms').textContent = terms;
  propTotals();
  $('proposal').classList.toggle('nolicense', !licenseOK());
  $('proposal').hidden = false;
}
function propTotals() {
  var a1 = num($('p_sq').value, 0) * num($('p_rate').value, 0), a2 = num($('p_a2').value, 0), a3 = num($('p_a3').value, 0);
  $('p_a1').textContent = money(a1); $('p_total').textContent = money(a1 + a2 + a3);
}
function printProposal() {
  if (!licenseOK()) {
    $('proposal').classList.add('nolicense');
    alert('Proposal not printed: your roofing license name and number must be on every proposal.\nAdd them in Settings → Proposals.');
    openSettings(); $('s_licname').focus(); return false;
  }
  document.body.classList.add('print-proposal');
  setTimeout(function () { window.print(); }, 50);
  return true;
}
window.addEventListener('beforeprint', function () {
  if (!$('proposal').hidden) { $('proposal').classList.toggle('nolicense', !licenseOK()); document.body.classList.add('print-proposal'); }
});
window.addEventListener('afterprint', function () { document.body.classList.remove('print-proposal'); });

/* ---------- settings ---------- */
var SF = { s_cut: 'cutPct', s_ovh: 'overheadPct', s_ret: 'ret', s_mat: 'mat', s_lab: 'lab', s_company: 'company', s_licname: 'licName', s_licnum: 'licNum',
  s_valid: 'validDays', s_scope: 'scope', s_terms: 'terms', s_goal: 'goal', s_route: 'routeUrl', s_maxstops: 'maxStops', s_chunk: 'chunk', s_autolock: 'autolock', s_bkdays: 'backupDays' };
function openSettings() {
  for (var id in SF) $(id).value = S[SF[id]] == null ? '' : S[SF[id]];
  $('s_hashout').textContent = '';
  $('settings').hidden = false;
}
function saveSettingsFromForm() {
  var nums = { cutPct: [0, 100], overheadPct: [0, 100], validDays: [1, 365], goal: [1, 2000], maxStops: [2, 500], chunk: [2, 100], autolock: [0, 1440], backupDays: [1, 60] };
  for (var id in SF) {
    var key = SF[id], v = $(id).value;
    if (nums[key]) { var n = parseFloat(v); if (isNaN(n)) n = DEFAULTS[key]; S[key] = Math.min(nums[key][1], Math.max(nums[key][0], n)); }
    else if (key === 'ret' || key === 'mat' || key === 'lab') S[key] = v === '' ? '' : Math.max(0, num(v, 0));
    else S[key] = String(v).trim();
  }
  if (!S.routeUrl) S.routeUrl = DEFAULTS.routeUrl;
  if (!S.company) S.company = DEFAULTS.company;
  if (!S.scope) S.scope = DEFAULT_SCOPE;
  saveSettings();
  $('settings').hidden = true;
  renderAnalytics();
  if (!$('proposal').hidden && propIdx != null) openProposal(propIdx);
  diag('settings saved');
}

/* ---------- backup: export / import / reminder ---------- */
function download(name, text, type) {
  var blob = new Blob([text], { type: type }), url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
}
function stamp() { var d = new Date(); return ymd(d) + '_' + pad2(d.getHours()) + pad2(d.getMinutes()); }
function blobToDataURL(b) { return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = rej; fr.readAsDataURL(b); }); }
function dataURLToBlob(u) {
  var p = u.split(','), mime = (p[0].match(/:(.*?);/) || [])[1] || 'image/jpeg', bin = atob(p[1]), arr = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}
function markBackedUp() { meta.lastBackup = Date.now(); meta.changes = 0; meta.snooze = 0; saveMeta(); renderBackupInfo(); $('banner').hidden = true; }
function buildBackup() {
  var settingsOut = {}, k; for (k in S) settingsOut[k] = S[k];
  return Photos.all().catch(function () { return []; }).then(function (all) {
    return Promise.all(all.map(function (p) { return blobToDataURL(p.blob).then(function (u) { return { pin: p.pin, ts: p.ts, data: u }; }); }));
  }).then(function (photos) {
    return { app: 'HallSalesHub', format: 1, version: '1.1', exported: new Date().toISOString(),
      store: store, territories: terrs, settings: settingsOut, knockLog: knockLog, photos: photos };
  });
}
function exportJSON() {
  return buildBackup().then(function (out) {
    download('HallSalesHub-backup-' + stamp() + '.json', JSON.stringify(out), 'application/json');
    markBackedUp();
    diag('backup exported (' + touchedPins().length + ' doors, ' + out.photos.length + ' photos)');
    return out;
  });
}
var CSV_COLS = ['pin', 'address', 'city', 'zip', 'area', 'lat', 'lon', 'status', 'owner', 'note', 'follow_up', 'appointment', 'last_updated', 'photos', 'est_squares', 'est_retail_per_sq'];
function csvCell(v) { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function doorPins() { var set = {}, k; for (k in store) set[k.split(':')[0]] = 1; return Object.keys(set); }
function buildCSV() {
  var lines = [CSV_COLS.join(',')];
  doorPins().forEach(function (pin) {
    var i = byPin[pin], r = i !== undefined ? LEADS[i] : null, a = store[pin + ':a'] || [];
    var est = store[pin + ':est'] || {}, ts = store[pin + ':ts'];
    var row = [pin, r ? r[2] : a[0], r ? r[3] : a[1], r ? r[4] : a[2], r ? r[12] : a[5], r ? r[0] : a[3], r ? r[1] : a[4],
      STATUS[stOf(pin)].label, store[pin + ':owner'] || (r && r[13]) || '', store[pin + ':note'] || '', store[pin + ':fu'] || '', store[pin + ':appt'] || '',
      ts ? new Date(ts).toISOString() : '', store[pin + ':ph'] || 0, est.sq != null ? est.sq : '', est.ret != null ? est.ret : ''];
    lines.push(row.map(csvCell).join(','));
  });
  return lines.join('\r\n');
}
function exportCSV() {
  var csv = buildCSV();
  download('HallSalesHub-doors-' + stamp() + '.csv', '\ufeff' + csv, 'text/csv');
  markBackedUp();
  diag('CSV exported (' + (csv.split('\r\n').length - 1) + ' doors)');
  return csv;
}
function parseCSV(text) {
  var rows = [], row = [], cell = '', q = false, i, c;
  text = text.replace(/^\ufeff/, '');
  for (i = 0; i < text.length; i++) {
    c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(function (r) { return r.length > 1 || r[0] !== ''; });
}
function statusFromText(t) {
  t = String(t || '').trim().toLowerCase(); if (!t) return null;
  for (var k in STATUS) if (k === t || STATUS[k].label.toLowerCase() === t) return k;
  return null;
}
function importCSV(text, skipConfirm) {
  var rows = parseCSV(text); if (rows.length < 2) throw new Error('CSV has no rows');
  var h = rows[0].map(function (x) { return x.trim().toLowerCase(); }), ix = {};
  h.forEach(function (name, i) { ix[name] = i; });
  if (ix.pin === undefined) throw new Error('CSV needs a "pin" column (use a file exported by HallSalesHub)');
  if (!skipConfirm && !confirm('Import ' + (rows.length - 1) + ' doors from CSV into this device? Values in the file replace what is on this device for those doors.')) return 0;
  var n = 0;
  rows.slice(1).forEach(function (r) {
    var pin = (r[ix.pin] || '').trim(); if (!pin) return;
    function g(c) { return ix[c] === undefined ? '' : (r[ix[c]] || '').trim(); }
    var s = statusFromText(g('status'));
    if (s && s !== 'new') store[pin] = s; else if (s === 'new') delete store[pin];
    [['owner', ':owner'], ['note', ':note'], ['follow_up', ':fu'], ['appointment', ':appt']].forEach(function (p) { var v = g(p[0]); if (v) store[pin + p[1]] = v; });
    var lu = g('last_updated'); if (lu && !isNaN(Date.parse(lu))) store[pin + ':ts'] = Date.parse(lu);
    if (!store[pin + ':a'] && g('address')) store[pin + ':a'] = [g('address'), g('city'), g('zip'), num(g('lat'), 0), num(g('lon'), 0), g('area')];
    n++;
  });
  return n;
}
function importJSON(text, skipConfirm) {
  var j = JSON.parse(text);
  if (!j || j.app !== 'HallSalesHub' || typeof j.store !== 'object') throw new Error('Not a HallSalesHub backup file');
  var nDoors = Object.keys(j.store).filter(function (k) { return k.indexOf(':') < 0; }).length, nPh = (j.photos || []).length;
  if (!skipConfirm && !confirm('Restore backup from ' + (j.exported || 'unknown date') + '?\n' + nDoors + ' door statuses, ' + nPh + ' photos.\nIt is merged into this device; the backup wins where both have a value.')) return Promise.resolve(0);
  var k; for (k in j.store) store[k] = j.store[k];
  (j.territories || []).forEach(function (t) {
    if (!terrs.some(function (x) { return x.name === t.name && JSON.stringify(x.pts) === JSON.stringify(t.pts); })) terrs.push(t);
  });
  saveTerrs();
  if (j.settings) {
    for (k in j.settings) if (k in DEFAULTS && j.settings[k] !== '' && j.settings[k] != null) S[k] = j.settings[k];
    saveSettings();
  }
  for (k in (j.knockLog || {})) knockLog[k] = Math.max(knockLog[k] || 0, j.knockLog[k]);
  saveJSON(LOG_KEY, knockLog);
  return Photos.all().catch(function () { return []; }).then(function (have) {
    var seen = {}; have.forEach(function (p) { seen[p.pin + '|' + p.ts] = 1; });
    var todo = (j.photos || []).filter(function (p) { return p && p.data && !seen[p.pin + '|' + p.ts]; });
    return todo.reduce(function (pr, p) { return pr.then(function () { return Photos.add(p.pin, dataURLToBlob(p.data), p.ts); }); }, Promise.resolve())
      .then(function () { return nDoors || 1; });
  });
}
function afterImport(n) {
  if (!n) return;
  saveStore(); markBackedUp();
  markers.forEach(function (m) { m.setStyle({ fillColor: STATUS[stOf(LEADS[m.leadIdx][9])].color }); });
  applyFilters(); renderStats(); renderAnalytics(); renderCallbacks(); renderTerrs();
  alert('Import finished.');
}
function handleImportFile(file) {
  var fr = new FileReader();
  fr.onload = function () {
    try {
      var text = String(fr.result);
      if (/\.csv$/i.test(file.name) || /^\ufeff?pin,/i.test(text)) afterImport(importCSV(text));
      else importJSON(text).then(afterImport, function (e) { alert('Import failed: ' + e.message); });
    } catch (e) { alert('Import failed: ' + e.message); }
  };
  fr.readAsText(file);
}
function renderBackupInfo() {
  var t = meta.lastBackup ? 'Last backup: ' + new Date(meta.lastBackup).toLocaleString() : 'No backup yet on this device.';
  $('backupinfo').textContent = t + ' · ' + (meta.changes || 0) + ' change(s) since.';
}
function maybeRemind() {
  var now = Date.now(), c = meta.changes || 0, days = num(S.backupDays, 3) * 864e5;
  if (!c || now < (meta.snooze || 0)) return;
  var due = c >= 50 || (!meta.lastBackup && c >= 10) || (meta.lastBackup && now - meta.lastBackup >= days);
  if (!due) return;
  var b = $('banner');
  b.innerHTML = '<span>💾 <b>Back up your knocks.</b> ' + c + ' change(s) since ' + (meta.lastBackup ? 'your last backup (' + new Date(meta.lastBackup).toLocaleDateString() + ')' : 'you started') + '. Phone storage can be wiped.</span>' +
    '<button class="btn" id="bn-now">Back up now</button><button class="btn" id="bn-later">Tomorrow</button>';
  b.hidden = false;
  $('bn-now').onclick = exportJSON;
  $('bn-later').onclick = function () { meta.snooze = now + 864e5; saveMeta(); b.hidden = true; };
}

/* ---------- wire up UI ---------- */
function wireUI() {
  $('tpanel').onclick = function () { $('panel').classList.toggle('collapsed'); };
  $('tsettings').onclick = openSettings;
  $('tlocate').onclick = function () { map.locate({ setView: true, maxZoom: 17 }); };
  $('troute').onclick = planRoute;
  $('drawbtn').onclick = startDraw;
  $('mall').onclick = function () { setAllMonths(true); };
  $('mnone').onclick = function () { setAllMonths(false); };
  $('zipfilter').onchange = function (e) {
    zipQ = e.target.value;
    if (!zipQ) { applyFilters(); return Promise.resolve(); }
    var need = (IDX.zips[zipQ] || {}).areas || [];
    return Promise.all(need.map(loadArea)).then(function () { var list = applyFilters(); if (list.length) fitTo(list); });
  };
  $('statfilter').onchange = function (e) { statQ = e.target.value; applyFilters(); };
  var st = null;
  $('search').addEventListener('input', function (e) {
    clearTimeout(st);
    st = setTimeout(function () { textQ = e.target.value.trim().toUpperCase(); applyFilters(); }, 200);
  });
  $('bexpjson').onclick = exportJSON;
  $('bexpcsv').onclick = exportCSV;
  $('bimp').onclick = function () { $('impfile').click(); };
  $('impfile').onchange = function () { var f = this.files && this.files[0]; this.value = ''; if (f) handleImportFile(f); };
  $('block').onclick = lockNow;
  Array.prototype.forEach.call(document.querySelectorAll('[data-close]'), function (b) { b.onclick = function () { $(b.getAttribute('data-close')).hidden = true; }; });
  $('s_save').onclick = saveSettingsFromForm;
  $('s_chpass').onclick = function () { $('settings').hidden = true; if (hashes().length) showLock('change-old'); else showLock('change-new'); };
  $('s_showhash').onclick = function () {
    var h = localStorage.getItem(PASS_KEY);
    $('s_hashout').textContent = h ? "passcodeHash: '" + h + "'" : 'Set a passcode on this device first (Change passcode).';
  };
  $('p_print').onclick = printProposal;
  ['p_sq', 'p_rate', 'p_a2', 'p_a3'].forEach(function (id) { $(id).oninput = propTotals; });
}

/* hooks used by the automated test script (harmless in normal use) */
window.__hub = {
  count: function () { return lastDrawn.length; }, leads: function () { return LEADS.length; }, loaded: loaded,
  setText: function (t) { textQ = t.toUpperCase(); return applyFilters().length; },
  setZip: function (z) { $('zipfilter').value = z; return $('zipfilter').onchange({ target: $('zipfilter') }); },
  setStatus: function (s) { statQ = s; return applyFilters().length; },
  toggleArea: toggleArea, showLead: function (i) { showLead(i, markers[i]); }, openProposal: openProposal, printProposal: printProposal,
  estimate: estimate, settings: function () { return S; }, store: function () { return store; }, saveSettings: saveSettings,
  planRoute: planRoute, routeBusy: function () { return routeBusy; }, chunkRoute: chunkRoute,
  buildCSV: buildCSV, buildBackup: buildBackup, importJSON: importJSON, importCSV: importCSV, afterImport: afterImport,
  Photos: Photos, renderAll: function () { renderStats(); renderAnalytics(); renderCallbacks(); }, passHash: passHash
};

/* ---------- start: passcode gate first, then the app ---------- */
(function startGate() {
  var hs = hashes(), skip = localStorage.getItem(SKIP_KEY) === '1', sess = false;
  try { sess = sessionStorage.getItem('hss-unlocked') === '1'; } catch (e) {}
  if (hs.length && sess) { unlocked(); return; }
  if (hs.length) { showLock('unlock'); return; }
  if (skip) { unlocked(); return; }
  showLock('setup');
})();
})();
