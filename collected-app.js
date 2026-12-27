/* Collected · the screens. A private record of the art a person owns, kept on their own device.
   The record is in collected-store.js (CStore), the picture work in collected-pictures.js (CPic), the backup file in
   collected-backup.js (CBackup). This file only draws screens and answers taps. Nothing here talks to a server. */
'use strict';
(() => {
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app'), wrap = $('#sheet-wrap');

/* ---------- words: English here. Another language replaces them, looked up by the English text ----------
   The language is chosen as in On View: ?lang= in the address, else the one tapped last on ENG / ESP, else the device's. */
const KEY = 'unfunded-collected';                     // only the language is kept here
let keptLang = ''; try { keptLang = (JSON.parse(localStorage.getItem(KEY) || '{}') || {}).lang; } catch (e) { /* the device decides */ }
const askedLang = (/[?&]lang=(en|es)\b/.exec(location.search) || [])[1];
let LANG = askedLang || (keptLang === 'en' || keptLang === 'es' ? keptLang : /^es/i.test(navigator.language || '') ? 'es' : 'en'), WORDS = null;
function useWords(l) { LANG = l; WORDS = (l === 'es' && window.COLLECTED_ES) || null; document.documentElement.lang = WORDS ? 'es' : 'en'; CPaper.language(WORDS ? 'es' : 'en'); }
useWords(LANG);
function T(s, ...values) {
  let t = WORDS && WORDS[s] != null ? WORDS[s] : s;
  values.forEach((v, i) => { t = t.split('{' + (i + 1) + '}').join(v); });
  return t;
}
const S = { view: 'collection', house: 'all', open: undefined, work: null, wall: false, add: null, more: false, part: 'work', note: '', undo: null, due: null, fix: null, bk: null, q: '', mh: null, later: [], gone: false, extra: false, stamp: 0,
  pp: { part: 'ins', house: null, walls: true, bookWalls: { me: true, pass: false }, bookV: 'pass', oneV: 'pass', work: null, q: '', page: 1 } };   // On paper. To pass on every time the app opens, so prices never go out by accident
let H = [], R = [], W = [];                       // houses, rooms and works, as the store holds them
const FIELDS = ['artist', 'title', 'year', 'medium', 'height', 'width', 'depth', 'unit', 'paid', 'paidCurrency', 'boughtFrom', 'boughtOn', 'value', 'valueCurrency', 'valueOn', 'valueBy',
  'edition', 'signed', 'framedHeight', 'framedWidth', 'condition', 'provenance', 'notes', 'status', 'statusDate', 'statusTo'];
const MONEY = (() => {                               // every currency the device knows, the most used ones first
  const first = ['USD', 'EUR', 'GBP', 'JPY', 'CNY', 'INR', 'CHF', 'CAD', 'AUD', 'MXN', 'BRL', 'DKK', 'SEK', 'NOK', 'KRW', 'HKD', 'SGD', 'NZD', 'ZAR', 'AED'];
  let all = []; try { all = Intl.supportedValuesOf('currency'); } catch (e) { /* an older browser: the short list */ }
  return first.concat(all.filter(c => !first.includes(c)));
})();
// Where the device is set to, for the first choice of currency and unit only. After that the app follows what was used last.
const REGION = (() => { try { return new Intl.Locale(navigator.language).maximize().region || ''; } catch (e) { return ''; } })();
const EURO = 'AT BE BG HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES AD MC SM VA ME XK'.split(' ');
const HOME = { US: 'USD', GB: 'GBP', JP: 'JPY', CN: 'CNY', IN: 'INR', CH: 'CHF', LI: 'CHF', CA: 'CAD', AU: 'AUD', NZ: 'NZD', MX: 'MXN', BR: 'BRL', DK: 'DKK', SE: 'SEK', NO: 'NOK',
  IS: 'ISK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON', TR: 'TRY', IL: 'ILS', AE: 'AED', SA: 'SAR', QA: 'QAR', ZA: 'ZAR', NG: 'NGN', EG: 'EGP', KE: 'KES', KR: 'KRW', HK: 'HKD',
  TW: 'TWD', SG: 'SGD', MY: 'MYR', TH: 'THB', ID: 'IDR', PH: 'PHP', VN: 'VND', PK: 'PKR', BD: 'BDT', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN', UY: 'UYU', UA: 'UAH' };
const FIRST_MONEY = EURO.includes(REGION) ? 'EUR' : (HOME[REGION] || 'USD');
const FIRST_UNIT = ['US', 'LR', 'MM'].includes(REGION) || !REGION ? 'in' : 'cm';
let KINDS, GONE, PARTS, PARTS_ON_PAPER, SIZES, HELP;  // the lists that hold words: filled by relabel(), again when the language changes
const CHEVRON = '<svg viewBox="0 0 16 10" aria-hidden="true"><path d="M1.5 1.5l6.5 6.5 6.5-6.5"/></svg>';
const nWorks = n => n === 1 ? T('1 work') : T('{1} works', n);
const nHouses = n => n === 1 ? T('1 house') : T('{1} houses', n);
const houseName = id => (H.find(x => x.id === id) || {}).name || '';
const roomName = id => (R.find(x => x.id === id) || {}).name || '';
const place = w => [houseName(w.house), roomName(w.room)].filter(Boolean).join(' · ');
const titleOf = w => w.title || T('Untitled'), artistOf = w => w.artist || T('Unknown artist');
const gone = w => w.status === 'sold' || w.status === 'given';   // a lent work is still his: it stays in its room and in every count

/* ---------- numbers ---------- */
// The same reading of typed money as in Paid: either decimal mark, grouped thousands, never through binary fractions.
function decimal(value) {
  const s = String(value == null ? '' : value).trim();
  if (!s) return null;
  if (s.length > 24 || !/^[\d., '\u00a0\u202f]+$/.test(s)) return null;
  const sep = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  const grouped = /^\d{1,3}([.,])\d{3}(?:\1\d{3})*$/.test(s);
  let whole = s, fraction = '';
  if (sep >= 0 && !grouped) {
    whole = s.slice(0, sep); fraction = s.slice(sep + 1);
    if (whole.includes(s[sep]) || !/^\d*$/.test(fraction) || fraction.length > 2) return null;
  }
  if (!/^\d*$/.test(whole) && !/^\d{1,3}([., '\u00a0\u202f])\d{3}(?:\1\d{3})*$/.test(whole)) return null;
  whole = whole.replace(/\D/g, '');
  if ((!whole && !fraction) || whole.length > 12) return null;
  return (whole || '0') + (fraction ? '.' + fraction : '');
}
function money(text, cur) {
  if (!text) return '';
  const d = decimal(text);
  if (d == null) return esc(text) + (cur ? ' ' + esc(cur) : '');
  try { return esc(new Intl.NumberFormat(WORDS ? CPaper.locale() : undefined, { style: 'currency', currency: cur || 'USD', minimumFractionDigits: d.includes('.') ? 2 : 0, maximumFractionDigits: 2 }).format(Number(d))); }
  catch (e) { return esc(d) + ' ' + esc(cur || ''); }
}
/* A sum typed with its sign or code, "$12,500" or "12 500 EUR", is cleaned to the number alone, and the currency it names is
   chosen. Nothing else is taken away: "12k" or "2 million" would turn into a wrong sum, so they are asked for again. */
const DOLLARS = ['USD', 'CAD', 'AUD', 'NZD', 'HKD', 'SGD', 'MXN'], KRONER = ['DKK', 'SEK', 'NOK', 'ISK'];
const SIGNS = { 'us$': 'USD', 'c$': 'CAD', 'ca$': 'CAD', 'a$': 'AUD', 'au$': 'AUD', 'nz$': 'NZD', 'hk$': 'HKD', 's$': 'SGD', 'mx$': 'MXN', 'r$': 'BRL',
  '€': 'EUR', 'euro': 'EUR', 'euros': 'EUR', '£': 'GBP', 'pound': 'GBP', 'pounds': 'GBP', '₹': 'INR', 'rs': 'INR', 'rs.': 'INR', 'fr': 'CHF', 'fr.': 'CHF', 'zł': 'PLN',
  '₩': 'KRW', '₺': 'TRY', '₪': 'ILS', '₱': 'PHP', '฿': 'THB', '₫': 'VND' };
const TOKEN = '(?:us\\$|ca\\$|au\\$|nz\\$|hk\\$|mx\\$|[acrs]\\$|zł|rs\\.?|fr\\.?|kr\\.?|dollars?|euros?|pounds?|[a-z]{3}|\\p{Sc})';
const FIRST = new RegExp('^' + TOKEN, 'iu'), LAST = new RegExp(TOKEN + '$', 'iu');
function currencyOf(token, now) {                   // '' when it cannot be told which money is meant
  const t = token.toLowerCase(), code = token.toUpperCase();
  if (t === '$' || t === 'dollar' || t === 'dollars') return DOLLARS.includes(now) ? now : 'USD';
  if (t === 'kr' || t === 'kr.') return KRONER.includes(now) ? now : '';
  if (t === '¥') return now === 'CNY' ? now : 'JPY';
  return SIGNS[t] || (MONEY.includes(code) ? code : '');
}
function cleanAmount(text, now) {                   // { text, cur } or null when it is not a number
  let s = String(text || '').replace(/\u2019/g, "'").trim(), cur = '', m;
  if (!s) return { text: '', cur: '' };
  while ((m = s.match(FIRST) || s.match(LAST))) {
    const c = currencyOf(m[0], cur || now);
    if (!c || (cur && c !== cur)) return null;
    cur = c; s = (m.index === 0 ? s.slice(m[0].length) : s.slice(0, m.index)).trim();
  }
  s = s.replace(/[.,][-\u2013\u2014]$/, '').replace(/(\d)[.,]$/, '$1').trim();          // "12.500,-" as it is written in some places
  return decimal(s) == null ? null : { text: s, cur };
}
const AMOUNTS = [['paid', 'paidCurrency'], ['value', 'valueCurrency']];
const BAD_AMOUNT = () => T('Type the amount in numbers only, for example 12500.');
function tidyAmount(A, key, curKey) {               // puts the cleaned sum back in its box. False when it is not a number
  const got = cleanAmount(A.f[key], A.f[curKey] || A.cur);
  A.bad = A.bad || {}; A.bad[key] = !got;
  const box = app.querySelector(`input[data-f="${key}"]`), pick = app.querySelector(`select[data-f="${curKey}"]`), line = $('#bad-' + key);
  if (!got) { sayWrong(A, key, curKey); return false; }
  if (line) line.textContent = '';
  A.f[key] = got.text; if (box) box.value = got.text;
  if (got.cur) { A.f[curKey] = got.cur; if (pick) { if (![...pick.options].some(o => o.value === got.cur)) pick.add(new Option(got.cur)); pick.value = got.cur; } }
  return true;
}
/* The line under a wrong sum comes when the box is left. It waits until a tap has landed, so that the button under the
   finger does not move away before the tap counts. */
let pressed = false;
addEventListener('pointerdown', () => { pressed = true; }, true);
['pointerup', 'pointercancel'].forEach(t => addEventListener(t, () => { pressed = false; }, true));
function sayWrong(A, key, curKey) {
  setTimeout(() => {
    if (S.add !== A) return;
    if (pressed) return sayWrong(A, key, curKey);
    const box = app.querySelector(`input[data-f="${key}"]`), line = $('#bad-' + key), pick = app.querySelector(`select[data-f="${curKey}"]`);
    if (!box || !line || cleanAmount(box.value, (pick && pick.value) || A.cur)) return;
    A.bad = A.bad || {}; A.bad[key] = true; line.textContent = BAD_AMOUNT();
  }, 250);
}
/* Paid and Value today take numbers only: whatever else is typed or pasted is dropped as it goes in. A currency sign or code
   that is pasted with a sum is read first, so that its currency is still chosen. */
const NOT_A_NUMBER = /[^\d \u00a0\u202f.,'\u2019]+/g;
function numbersOnly(box, curKey) {
  const text = box.value, only = t => t.replace(NOT_A_NUMBER, '');
  if (only(text) === text) return;
  const pick = app.querySelector(`select[data-f="${curKey}"]`), got = cleanAmount(text, (pick && pick.value) || (S.add && S.add.cur));
  if (got && got.cur && pick) { if (![...pick.options].some(o => o.value === got.cur)) pick.add(new Option(got.cur)); pick.value = got.cur; }
  const at = only(text.slice(0, box.selectionStart)).length;
  if (got && got.cur) { box.value = got.text; return; }       // read whole: nothing is lost
  box.value = only(text); box.setSelectionRange(at, at);
  const line = $('#drop-' + box.dataset.f); if (line) line.textContent = T('Numbers only. Letters are left out.');
}
// the grey line goes when its box is left. Like the red one it waits for a tap to land, so nothing moves under the finger
function dropSeen(box) {
  setTimeout(() => {
    if (pressed) return dropSeen(box);
    const line = $('#drop-' + box.dataset.f); if (line && document.activeElement !== box) line.textContent = '';
  }, 250);
}
// the line under Save, after a save that was refused: it goes when every sum can be read
const NOT_SAVED = () => T('Not saved yet. Fix the amount marked in red.');
function notSaved(A) {
  const line = $('#notsaved'); if (!A || !A.refused || !line) return;
  const read = ([k, c]) => { const box = app.querySelector(`input[data-f="${k}"]`); return !box || cleanAmount(box.value, A.f[c] || A.cur); };
  if (AMOUNTS.every(read)) { A.refused = false; line.textContent = ''; }
}
function badAmounts(A) {                            // before saving: the form stays, open on the box that needs another look
  const wrong = AMOUNTS.filter(([k, c]) => !tidyAmount(A, k, c));
  if (!wrong.length) return false;
  S.more = true; S.part = 'money'; A.refused = true; render();
  const box = app.querySelector(`input[data-f="${wrong[0][0]}"]`), line = $('#bad-' + wrong[0][0]);
  if (line) line.textContent = BAD_AMOUNT();
  if (box) { box.scrollIntoView({ block: 'center' }); box.focus({ preventScroll: true }); }
  return true;
}
// a typed size: 30, 30.5, 30,5 or 30 1/2
function num(s) {
  const m = String(s == null ? '' : s).trim().match(/^(\d+(?:[.,]\d+)?)?\s*(?:(\d+)\s*\/\s*(\d+))?$/);
  if (!m || (!m[1] && !m[2])) return null;
  let v = m[1] ? parseFloat(m[1].replace(',', '.')) : 0;
  if (m[2] && +m[3]) v += +m[2] / +m[3];
  return v;
}
function sizes(w, list = [w.height, w.width, w.depth], names = [T('Height'), T('Width'), T('Depth')]) {   // the size as typed, and the same in the other unit
  const have = list.map((v, i) => ({ text: String(v == null ? '' : v).trim(), n: num(v), name: names[i] })).filter(x => x.text);
  if (!have.length) return null;
  const u = w.unit === 'cm' ? 'cm' : 'in', other = u === 'in' ? 'cm' : 'in', r = x => String(Math.round(x * 10) / 10);
  const label = unit => unit === 'cm' ? T('cm') : T('in');
  if (have.some(x => x.n == null)) return [have.map(x => x.name + ' ' + x.text).join(', ') + ' ' + label(u), ''];
  // "30 × 60" is only clear for height and width together. One measure, or another pair, is named, as on paper
  const named = have.length < 2 || !String(list[0] || '').trim() || !String(list[1] || '').trim();
  const line = (values, unit) => values.join(named ? ', ' : ' × ') + ' ' + label(unit);
  const there = x => r(u === 'in' ? x.n * 2.54 : x.n / 2.54);
  return [line(have.map(x => (named ? x.name + ' ' : '') + r(x.n)), u), line(have.map(x => (named && have.length > 1 ? x.name + ' ' : '') + there(x)), other)];
}
const day = iso => iso ? new Date(iso).toLocaleDateString(WORDS ? CPaper.locale() : undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '';
const megabytes = n => n > 1048576 ? T('{1} MB', Math.round(n / 1048576)) : T('{1} KB', Math.max(1, Math.round(n / 1024)));
const explain = e => e && e.code === 'FULL' ? T('This device is full. Free some room and try again. Nothing was lost.')
  : e && e.code === 'PRIVATE' ? T('This window cannot keep records, for example a private window. Open Collected in a normal window.')
  : e && e.code === 'CANT_OPEN' ? T('This photo could not be opened here. Choose a JPEG, or take the photo with this device.')
  : T('That did not work. Nothing was lost. Try again.');

/* ---------- while the app is working ---------- */
/* A line that moves shows at once that the app is busy. It is drawn frame by frame on purpose: Chrome can hold back the
   making of a JPEG for a whole second while no frames are being drawn, and a photo needs several. */
let working = 0;
function frame() {
  if (!working) return;
  const t = (performance.now() % 1300) / 1300;
  document.querySelectorAll('.busybar i').forEach(i => { i.style.transform = `translateX(${Math.round(t * 350 - 100)}%)`; });
  requestAnimationFrame(frame);
}
async function during(job) {
  if (!working++) requestAnimationFrame(frame);
  try { return await job(); } finally { working--; }
}
const painted = () => new Promise(done => { requestAnimationFrame(() => setTimeout(done, 0)); setTimeout(done, 250); });
const BAR = '<span class="busybar" aria-hidden="true"><i></i></span>';

/* ---------- pictures from the record ---------- */
const urls = new Map();
async function urlOf(id, paper) {
  const key = (paper ? 'p:' : '') + id;
  if (!id) return null;
  if (urls.has(key)) return urls.get(key);
  const p = paper ? await CStore.paper(id) : await CStore.picture(id);
  if (!p) return null;
  const u = { url: URL.createObjectURL(p.blob), type: p.type || 'image/jpeg' };
  urls.set(key, u); return u;
}
/* The chips of one group are one width and stand in even rows: two side by side, three in a row, four as two and two, five as
   three and two, seven as four and three. No chip is ever left alone on a last row. When the names are too long for that on
   one line, the chips are first drawn tighter, and only then does a name take a second line. */
function rowsOf(n, most) {                          // how many chips each row takes, or null when one would be left alone
  const rows = Math.ceil(n / most), least = Math.floor(n / rows);
  return n > 1 && least < 2 ? null : Array.from({ length: rows }, (_, i) => least + (i < n % rows ? 1 : 0));
}
function arrange(group) {
  const chips = [...group.querySelectorAll(':scope > .chip')], room = group.clientWidth, n = chips.length;
  if (!n || !room) return;
  group.classList.add('rows'); group.dataset.room = room;
  const gap = parseFloat(getComputedStyle(group).columnGap) || 0, choices = [];       // the choices go from most in a row to fewest
  for (let most = n < 4 ? n : Math.min(4, Math.ceil(n / 2)); most > 0; most--) { const r = rowsOf(n, most); if (r) choices.push(r); }
  let rows = null, widest = 0;
  for (const tight of [false, true]) {
    group.classList.toggle('tight', tight);
    chips.forEach(c => c.classList.add('measure'));
    widest = Math.max(...chips.map(c => c.offsetWidth)) + 1;                          // offsetWidth: not changed by a sheet still sliding in
    chips.forEach(c => c.classList.remove('measure'));
    rows = choices.find(r => r[0] * widest + (r[0] - 1) * gap <= room);
    if (rows) break;
  }
  const share = !rows || group.classList.contains('pick3');                           // equal shares of the room, else as wide as the longest name
  rows = rows || choices[choices.length - 1];
  group.style.gridTemplateColumns = `repeat(${rows[0]},minmax(0,${share ? '1fr' : widest + 'px'}))`;
  let at = 0;
  chips.forEach(c => { c.style.gridColumnStart = ''; });
  rows.forEach(size => { chips[at].style.gridColumnStart = '1'; at += size; });
}
// again when the room for them changes: a turned phone, a wider window, a screen that was hidden
const widths = new ResizeObserver(list => requestAnimationFrame(() => list.forEach(e => { if (e.target.isConnected && e.target.clientWidth !== +e.target.dataset.room) arrange(e.target); })));
if (document.fonts) document.fonts.ready.then(() => document.querySelectorAll('.chips.rows, .pick3.rows').forEach(arrange));
function fill(root) {
  root.querySelectorAll('.chips, .pick3').forEach(g => { arrange(g); widths.observe(g); });
  root.querySelectorAll('img[data-pic]').forEach(async im => { const u = await urlOf(im.dataset.pic); if (u) im.src = u.url; });
  root.querySelectorAll('img[data-paper]').forEach(async im => {
    const u = await urlOf(im.dataset.paper, true); if (!u) return;
    if (u.type === 'application/pdf') { const b = im.parentNode; b.classList.add('pdf'); b.textContent = 'PDF'; } else im.src = u.url;
  });
}
// the photo as taken with the found outline drawn on it, so the person sees at a glance what was found
async function outlined(blob, corners) {
  const bm = await createImageBitmap(blob), k = Math.min(1, 900 / Math.max(bm.width, bm.height));
  const c = document.createElement('canvas'); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
  const x = c.getContext('2d'); x.drawImage(bm, 0, 0, c.width, c.height);
  if (corners && corners.length === 4) {
    const path = () => { x.beginPath(); corners.forEach((p, i) => i ? x.lineTo(p.x * k, p.y * k) : x.moveTo(p.x * k, p.y * k)); x.closePath(); };
    x.lineJoin = 'miter';                             // square corners, like a picture's own
    // white with a thin dark edge on both sides, so it shows on a pale wall and on a dark one. Sized for how small the
    // picture is shown: about 120 screen pixels on its long side on a phone, about 230 on a computer
    const one = Math.max(c.width, c.height) / (innerWidth < 600 ? 115 : 230);      // one screen pixel, in the picture's own
    x.strokeStyle = 'rgba(11,11,15,.85)'; x.lineWidth = one * 5; path(); x.stroke();
    x.strokeStyle = '#fff'; x.lineWidth = one * 3; path(); x.stroke();
  }
  return new Promise(done => c.toBlob(b => done(URL.createObjectURL(b)), 'image/jpeg', 0.86));
}

// a work that is opened again shows what was found, the same as right after the photo was taken
async function showFound(A) {
  if (A.preview || A.w.asItIs || !A.w.corners || !A.w.wall) return;
  try { const wall = await CStore.picture(A.w.wall); A.preview = await outlined(wall.blob, A.w.corners); } catch (e) { return; }
  const im = S.add === A && S.view === 'add' && app.querySelector('.pair figure img');
  if (im) { im.removeAttribute('data-pic'); im.src = A.preview; }
}

/* ---------- the record ---------- */
async function load() {
  [H, R, W] = await Promise.all([CStore.houses(), CStore.rooms(), CStore.works()]);
  S.meta = await CStore.meta();
  S.stamp++;                                        // pages made before this may no longer be true
}

/* ---------- parts every screen uses ---------- */
const nav = cur => `<nav class="nav" aria-label="${esc(T('Collected'))}">` + [['collection', T('Collection')], ['add', T('Add a work')], ['paper', T('On paper')], ['backup', T('Save a backup')]]
  .map(([k, t]) => `<button type="button" data-go="${k}"${k === cur ? ' aria-current="page"' : ''}>${esc(t)}</button>`).join('') + '</nav>';
function noteLine() {
  if (!S.note) return '';
  const o = S.noteOpen, link = o && o.note === S.note && W.some(w => w.id === o.id);       // only beside the line it was made for
  return `<p class="msg warn note" role="status">${esc(S.note)}${link ? ` <button type="button" class="textbtn" data-act="open" data-id="${o.id}">${esc(T('Open it'))}</button>` : ''}${S.undo ? ` <button type="button" class="textbtn" data-act="undo">${esc(T('Undo'))}</button>` : ''}</p>`;
}
function draftLine() {
  const n = W.filter(w => w.state === 'draft').length;   // also the one still open in Add a work, which does not show this line while it is open
  if (!n) return '';
  return `<p class="msg warn note">${esc(n === 1 ? T('1 work is not finished.') : T('{1} works are not finished.', n))} <button type="button" class="textbtn" data-act="finish">${esc(n === 1 ? T('Finish it') : T('Finish them'))}</button></p>`;
}
// works that are in no backup file yet. The line shows from five such works, or after two weeks with any.
const pending = () => { const m = S.meta || {}; return W.filter(w => w.state === 'done' && (!m.lastBackupAt || w.changed > m.lastBackupAt)).length; };
function dueLine() {
  const n = pending(), m = S.meta || {}, since = m.lastBackupAt || m.firstChangeAt;
  if (!n || (n < 5 && !(since && Date.now() - new Date(since) > 14 * 864e5))) return '';
  return `<p class="msg warn note">${esc(n === 1 ? T('1 work is not in a backup file yet.') : T('{1} works are not in a backup file yet.', n))} <button type="button" class="textbtn" data-go="backup">${esc(T('Save a backup file'))}</button></p>`;
}

/* ---------- the collection ---------- */
const finished = () => W.filter(w => w.state === 'done').sort((a, b) => (a.made || '') < (b.made || '') ? -1 : 1);   // in the order they were added
const SEARCH_FROM = 12;
const tile = w => `<button type="button" class="tile" data-act="open" data-id="${w.id}"><span class="ph"><img data-pic="${w.small}" alt=""></span><b>${esc(titleOf(w))}</b><span class="by">${esc(artistOf(w))}</span>${GONE[w.status] ? `<span class="mark">${esc(GONE[w.status])}</span>` : ''}</button>`;
const manageLink = () => `<p class="manage"><button type="button" class="textbtn" data-act="manage">${esc(T('Houses and rooms'))}</button></p>`;
// letters without their accents and in small letters, so a name is found however it is typed
const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
function matches(q) {
  const words = plain(q).split(/\s+/).filter(Boolean);
  return finished().filter(w => {
    const all = plain([artistOf(w), titleOf(w), w.year, w.medium, houseName(w.house), roomName(w.room)].join(' '));
    return words.every(x => all.includes(x));
  });
}
function results() {
  const found = matches(S.q);
  return found.length ? `<p class="found" role="status">${esc(nWorks(found.length))}</p><div class="tiles">${found.map(tile).join('')}</div>` : `<p class="found" role="status">${esc(T('No work matches.'))}</p>`;
}
function search() {                                 // as each letter is typed. Only the part under the box is drawn again
  const box = $('#search'), out = $('#results'), all = $('#browse'); if (!box || !out || !all) return;
  S.q = box.value;
  const on = !!S.q.trim();
  out.innerHTML = on ? results() : ''; out.hidden = !on; all.hidden = on;
  fill(out);
}
function vCollection() {
  const done = finished();
  if (!done.length) return nav('collection') + `<div class="empty"><h1 class="big">${esc(T('Your collection'))}</h1><p class="sub">${esc(T('A private record of the art you own. Photograph each work where it hangs, add a few facts, and keep its papers with it. Everything stays on this device.'))}</p>${noteLine()}${draftLine()}<div class="start-act"><button type="button" class="btn go" data-go="add">${esc(T('Add a work'))}</button></div>${H.length ? manageLink() : ''}</div>`;
  const here = done.filter(w => !gone(w)), used = H.filter(x => here.some(w => w.house === x.id));
  const sum = here.length ? T('{1} in {2}', nWorks(here.length), nHouses(used.length)) : '';
  let h = nav('collection') + `<div class="headline"><h1 class="big">${esc(T('Your collection'))}</h1><p class="count">${esc(sum)}</p></div>` + noteLine() + draftLine() + dueLine();
  const searching = done.length >= SEARCH_FROM, q = searching && S.q.trim();
  if (searching) h += `<input type="search" class="field search" id="search" value="${esc(S.q)}" placeholder="${esc(T('Search your collection'))}" aria-label="${esc(T('Search your collection'))}" autocomplete="off" enterkeyhint="search">`
    + `<div id="results"${q ? '' : ' hidden'}>${q ? results() : ''}</div>`;
  h += `<div id="browse"${q ? ' hidden' : ''}>`;
  const one = used.find(x => x.id === S.house), show = one ? [one] : used;
  if (used.length > 1) h += `<div class="chips" role="group" aria-label="${esc(T('House'))}">` + used.map(x => `<button type="button" class="chip" data-act="house" data-id="${x.id}" aria-pressed="${!!one && one.id === x.id}">${esc(x.name)}</button>`).join('')
    + `<button type="button" class="chip" data-act="house" data-id="all" aria-pressed="${!one}">${esc(T('All houses'))}</button></div>`;
  h += manageLink();
  let first = true;
  for (const hs of show) {
    const mine = here.filter(w => w.house === hs.id);
    h += `<section class="house"><div class="house-head"><h2>${esc(hs.name)}</h2><span>${esc(nWorks(mine.length))}</span></div><div class="rooms">`;
    for (const rm of R.filter(r => r.house === hs.id)) {
      const ws = mine.filter(w => w.room === rm.id); if (!ws.length) continue;
      const open = S.open === undefined ? first : S.open === rm.id; first = false;
      h += `<div class="room"${open ? ' data-open' : ''}><button type="button" class="fold" data-act="fold" data-id="${rm.id}" aria-expanded="${open}"><span class="fold-name">${esc(rm.name)}<small>${esc(nWorks(ws.length))}</small></span><span class="minis">${ws.slice(0, 4).map(w => `<img data-pic="${w.small}" alt="">`).join('')}</span>${CHEVRON}</button>`
        + `<p class="label">${esc(rm.name)}</p><div class="tiles">` + ws.map(tile).join('') + '</div></div>';
    }
    h += '</div></section>';
  }
  // works that left are kept, in their own fold at the very end
  const left = done.filter(w => gone(w) && (!one || w.house === one.id));
  if (left.length) h += `<section class="left"><button type="button" class="fold always" data-act="leftfold" aria-expanded="${S.gone}"><span class="fold-name">${esc(T('No longer here'))}<small>${esc(nWorks(left.length))}</small></span>${CHEVRON}</button>`
    + (S.gone ? `<div class="tiles">${left.map(tile).join('')}</div>` : '') + '</section>';
  return h + '</div>';
}

/* ---------- houses and rooms ---------- */
function holds(kind, id) {                          // every work kept there, also one that left or is not finished
  const ws = W.filter(w => w[kind] === id), away = ws.filter(gone).length;
  if (!ws.length) return T('Empty');
  return nWorks(ws.length) + (away ? ' · ' + T('{1} no longer here', away) : '');
}
function vHouses() {
  const hs = H.find(x => x.id === S.mh) || H[0];
  let h = nav('collection') + `<p class="back"><button type="button" class="textbtn" data-go="collection">${esc(T('Back to the collection'))}</button></p>`
    + `<div class="manage-page"><h1 class="big">${esc(T('Houses and rooms'))}</h1>` + noteLine();
  h += `<div class="chips" role="group" aria-label="${esc(T('House'))}">` + H.map(x => `<button type="button" class="chip" data-act="managehouse" data-id="${x.id}" aria-pressed="${!!hs && x.id === hs.id}">${esc(x.name)}</button>`).join('') + '</div>';
  if (hs) {
    const chev = '<svg class="next" viewBox="0 0 10 16" aria-hidden="true"><path d="M1.5 1.5l6.5 6.5-6.5 6.5"/></svg>';
    const row = (kind, x, big) => `<button type="button" class="place${big ? ' big-place' : ''}" data-act="edit" data-kind="${kind}" data-id="${x.id}"><span><b>${esc(x.name)}</b><small>${esc(holds(kind, x.id))}</small></span>${chev}</button>`;
    h += `<div class="card places"><p class="label">${esc(T('House'))}</p>` + row('house', hs, true)
      + `<p class="label rooms-label">${esc(T('Rooms'))}</p>` + R.filter(r => r.house === hs.id).map(r => row('room', r)).join('')
      + `<p class="add-place"><button type="button" class="chip" data-act="newroom">${esc(T('Add a room'))}</button></p></div>`;
  }
  return h + `<p class="add-place"><button type="button" class="chip" data-act="newhouse">${esc(T('Add a house'))}</button></p></div>`;
}
const listOf = (kind, x) => kind === 'house' ? H : R.filter(r => r.house === x.house);
function editSheet(kind, id, typedName) {
  const x = (kind === 'house' ? H : R).find(y => y.id === id); if (!x) return closeSheet();
  const list = listOf(kind, x), at = list.findIndex(y => y.id === id);
  S.editing = { kind, id };
  sheet(sheetHead(kind === 'house' ? T('Change this house') : T('Change this room'))
    + `<label class="label" for="rename">${esc(T('Name'))}</label><input class="field" id="rename" value="${esc(typedName == null ? x.name : typedName)}" autocomplete="off">`
    + `<div class="save two"><button type="button" class="btn" data-act="up"${at <= 0 ? ' disabled' : ''}>${esc(T('Move up'))}</button><button type="button" class="btn" data-act="down"${at >= list.length - 1 ? ' disabled' : ''}>${esc(T('Move down'))}</button></div>`
    + `<div class="save"><button type="button" class="btn go" data-act="renameyes">${esc(T('Save'))}</button></div>`
    + `<p class="msg" id="sheetmsg" role="status"></p><p class="quiet"><button type="button" class="textbtn" data-act="drop">${esc(kind === 'house' ? T('Remove this house') : T('Remove this room'))}</button></p>`, { focus: false });
}
async function renameNow() {                        // saves the typed name, when it was changed
  const { kind, id } = S.editing, box = $('#rename'), name = box ? box.value.trim() : '';
  const x = (kind === 'house' ? H : R).find(y => y.id === id);
  if (!x || !name || name === x.name) return;
  await (kind === 'house' ? CStore.saveHouse({ id, name }) : CStore.saveRoom({ id, name }));
  await load();
}
async function reorder(step) {
  const { kind, id } = S.editing, box = $('#rename'), name = box ? box.value : null;
  const x = (kind === 'house' ? H : R).find(y => y.id === id); if (!x) return;
  const list = listOf(kind, x).slice(), at = list.findIndex(y => y.id === id), to = at + step;
  if (to < 0 || to >= list.length) return;
  list.splice(to, 0, list.splice(at, 1)[0]);
  try {
    for (let i = 0; i < list.length; i++) if (list[i].order !== i + 1) await (kind === 'house' ? CStore.saveHouse({ id: list[i].id, order: i + 1 }) : CStore.saveRoom({ id: list[i].id, order: i + 1 }));
    await load(); render(); editSheet(kind, id, name);
    const b = wrap.querySelector(`[data-act="${step < 0 ? 'up' : 'down'}"]`); if (b && !b.disabled) b.focus();
  } catch (e) { $('#sheetmsg').textContent = explain(e); }
}
const STILL = kind => kind === 'house' ? T('This house still holds works. Move them first, then it can be removed.') : T('This room still holds works. Move them first, then it can be removed.');
function askDrop() {
  const { kind, id } = S.editing, x = (kind === 'house' ? H : R).find(y => y.id === id); if (!x) return;
  if (W.some(w => w[kind] === id)) { $('#sheetmsg').textContent = STILL(kind); return; }
  sheet(sheetHead(kind === 'house' ? T('Remove this house?') : T('Remove this room?'))
    + `<p class="hint">${esc(kind === 'house' ? T('{1} and its rooms are taken off this device.', x.name) : T('{1} is taken off this device.', x.name))}</p>`
    + `<div class="save two"><button type="button" class="btn" data-act="close">${esc(T('Keep it'))}</button><button type="button" class="btn go" data-act="dropyes">${esc(T('Remove'))}</button></div>`);
}
async function dropYes() {
  const { kind, id } = S.editing; closeSheet();
  try { await (kind === 'house' ? CStore.removeHouse(id) : CStore.removeRoom(id)); S.note = ''; }
  catch (e) { S.note = e && e.code === 'HAS_WORKS' ? STILL(kind) : explain(e); }
  await load(); render();
}

/* ---------- add a work, and change one ---------- */
function moreFacts(A) {
  const f = A.f, w = A.w, v = k => esc(f[k] || ''), unit = (f.unit || A.unit) === 'cm' ? 'cm' : 'in';
  const attrs = (k, extra) => `class="field" data-f="${k}" value="${v(k)}" autocomplete="off"${extra || ''}`;
  const one = (id, k, label, ph, extra) => `<label class="label" for="${id}">${esc(label)}</label><input id="${id}" ${attrs(k, extra)}${ph ? ` placeholder="${esc(ph)}"` : ''}>`;
  const small = (k, ph, extra) => `<input ${attrs(k, extra)} placeholder="${esc(ph)}" aria-label="${esc(ph)}">`;
  const area = (id, k, label, ph) => `<label class="label" for="${id}">${esc(label)}</label><textarea class="field" id="${id}" data-f="${k}" rows="3"${ph ? ` placeholder="${esc(ph)}"` : ''}>${v(k)}</textarea>`;
  const cur = k => { const now = f[k] || A.cur; return `<select class="field" data-f="${k}" aria-label="${esc(T('Currency'))}">` + (MONEY.includes(now) ? MONEY : [now].concat(MONEY)).map(c => `<option${now === c ? ' selected' : ''}>${esc(c)}</option>`).join('') + '</select>'; };
  const dropped = k => `<p class="msg amount" id="drop-${k}" role="status"></p>`;
  const wrong = k => `<p class="msg bad amount" id="bad-${k}" role="status">${A.bad && A.bad[k] ? esc(BAD_AMOUNT()) : ''}</p>`;
  const part = (k, html) => `<div class="fields" data-part="${k}"${S.part === k ? '' : ' hidden'}>${html}</div>`;
  const num2 = ' inputmode="decimal"';
  return `<div class="seg parts" role="group" aria-label="${esc(T('More facts'))}">` + PARTS.map(([k, t]) => `<button type="button" data-act="part" data-v="${k}" aria-pressed="${S.part === k}">${esc(t)}</button>`).join('') + '</div>'
    + part('work', one('f-year', 'year', T('Year'), '', ' inputmode="numeric"')
      + one('f-medium', 'medium', T('Medium'))
      + `<label class="label" for="f-height">${esc(T('Size'))}</label><div class="row3"><input id="f-height" ${attrs('height', num2)} placeholder="${esc(T('Height'))}">${small('width', T('Width'), num2)}${small('depth', T('Depth'), num2)}</div>`
      + `<div class="seg" role="group" aria-label="${esc(T('Unit'))}"><button type="button" data-act="unit" data-v="in" aria-pressed="${unit !== 'cm'}">${esc(T('Inches'))}</button><button type="button" data-act="unit" data-v="cm" aria-pressed="${unit === 'cm'}">${esc(T('Centimeters'))}</button></div>`
      + `<label class="label" for="f-fh">${esc(T('Framed size'))}</label><div class="row-even"><input id="f-fh" ${attrs('framedHeight', num2)} placeholder="${esc(T('Height'))}">${small('framedWidth', T('Width'), num2)}</div>`
      + one('f-edition', 'edition', T('Edition'), T('For example 3 of 25'))
      + one('f-signed', 'signed', T('Signed, and where'), T('For example lower right'))
      + one('f-condition', 'condition', T('Condition')))
    + part('money', `<label class="label" for="f-paid">${esc(T('Paid'))}</label><div class="row2"><input id="f-paid" ${attrs('paid', num2)} placeholder="${esc(T('For example 12500'))}">${cur('paidCurrency')}</div>${dropped('paid')}${wrong('paid')}`
      + one('f-from', 'boughtFrom', T('Bought from'), T('For example a gallery or the artist'))
      + one('f-on', 'boughtOn', T('Bought, a year or a date'), T('For example March 2023'))
      + `<label class="label" for="f-value">${esc(T('Value today'))}</label><div class="row2"><input id="f-value" ${attrs('value', num2)} placeholder="${esc(T('For example 12500'))}">${cur('valueCurrency')}</div>${dropped('value')}${wrong('value')}`
      + one('f-von', 'valueOn', T('Value as of, and who said so'), T('For example January 2026'))
      + small('valueBy', T('For example gallery estimate')).replace(`aria-label="${esc(T('For example gallery estimate'))}"`, `aria-label="${esc(T('Who said so'))}"`))
    + part('history', area('f-provenance', 'provenance', T('Where it came from before'))
      + area('f-notes', 'notes', T('Notes'))
      + `<label class="label" for="f-status">${esc(T('Is it still here?'))}</label><select class="field" id="f-status" data-f="status">`
      + [['', T('In the collection')], ['sold', GONE.sold], ['given', GONE.given], ['lent', GONE.lent]].map(([k, t]) => `<option value="${k}"${(f.status || '') === k ? ' selected' : ''}>${esc(t)}</option>`).join('') + '</select>'
      + `<div class="fields" id="left-facts"${f.status ? '' : ' hidden'}>` + one('f-sdate', 'statusDate', T('When'), T('For example March 2026')) + one('f-sto', 'statusTo', T('To whom')) + '</div>')
    + `<div data-part="papers"${S.part === 'papers' ? '' : ' hidden'}>${papersHTML(w)}</div>`;
}
function vAdd() {
  const A = S.add;
  let h = nav(A && A.edit ? 'collection' : 'add') + `<h1 class="big add-title">${esc(A && A.edit ? T('Change this work') : T('Add a work'))}</h1>`;
  if (!A) return h + noteLine() + `<div class="drop first"><button type="button" class="btn go" data-act="pick">${esc(T('Take or choose photos'))}</button><p class="small">${esc(T('Stand facing the work, with some wall on all sides. Several photos at once are fine: you finish them one by one.'))}</p></div>` + draftLine();
  if (A.busy) return h + `<div class="drop first busy">${BAR}<p class="small" role="status">${esc(A.busy)}</p></div>`;
  const w = A.w, f = A.f, v = k => esc(f[k] || ''), off = A.working ? ' disabled' : '';
  if (H.length && !H.some(x => x.id === A.house)) A.house = H[0].id;            // the house may have been removed meanwhile
  h += '<div class="work"><div class="stage-col"><div class="drop"><div class="pair">'
    + `<figure><span class="ph"><img ${A.preview ? `src="${A.preview}"` : `data-pic="${w.wall}"`} alt=""></span><figcaption>${esc(T('Your photo'))}</figcaption></figure>`
    + `<figure><span class="ph"><img data-pic="${w.picture}" alt=""></span><figcaption>${esc(w.asItIs ? T('As it is') : w.frameOut ? T('Straightened, without the frame') : T('Straightened'))}</figcaption></figure></div>`
    + `<p class="small">${esc(w.asItIs ? T('The photo is used as it is. Straighten it finds the work in it again.') : w.frameOut ? T('The frame is left out. Keep the frame puts it back.') : T('The white line shows what was found. If it is off, fix a corner. Both pictures are kept.'))}</p></div>`
    // a photo used as it is has only two things left to do with it
    + (w.asItIs ? `<div class="tools"><button type="button" class="chip" data-act="asitis"${off}>${esc(T('Straighten it'))}</button><button type="button" class="chip" data-act="again"${off}>${esc(T('Take the photo again'))}</button></div>`
      : `<div class="tools four"><button type="button" class="chip" data-act="fix"${off}>${esc(T('Fix a corner'))}</button><button type="button" class="chip" data-act="again"${off}>${esc(T('Take the photo again'))}</button>`
      + `<button type="button" class="chip" data-act="frame"${off}>${esc(w.frameOut ? T('Keep the frame') : T('Leave the frame out'))}</button><button type="button" class="chip" data-act="asitis"${off}>${esc(T('Use the photo as it is'))}</button></div>`)
    + (A.msg ? (A.working ? BAR : '') + `<p class="msg warn" role="status">${esc(A.msg)}</p>` : '') + '</div><div class="side"><div class="fields">'
    + `<label class="label" for="f-artist">${esc(T('Artist'))}</label><input class="field" id="f-artist" data-f="artist" value="${v('artist')}" placeholder="${esc(T('Leave empty if not known'))}" autocomplete="off">`
    + `<label class="label" for="f-title">${esc(T('Title'))}</label><input class="field" id="f-title" data-f="title" value="${v('title')}" placeholder="${esc(T('Leave empty if it has none'))}" autocomplete="off"></div>`
    + `<div class="where"><p class="label">${esc(T('Where it hangs'))}</p>`;
  if (!H.length) h += `<input class="field" id="f-newhouse" aria-label="${esc(T('House'))}" value="${esc(A.newHouse == null ? T('House') : A.newHouse)}" autocomplete="off"><input class="field" id="f-newroom" aria-label="${esc(T('Room'))}" value="${esc(A.newRoom == null ? T('Living room') : A.newRoom)}" autocomplete="off"><p class="small">${esc(T('House and Living room are only a start. Change them to your own names.'))}</p>`;
  else {
    const rs = R.filter(r => r.house === A.house);
    h += `<div class="chips" role="group" aria-label="${esc(T('House'))}">` + H.map(x => `<button type="button" class="chip" data-act="pickhouse" data-id="${x.id}" aria-pressed="${x.id === A.house}">${esc(x.name)}</button>`).join('') + `</div><p class="manage"><button type="button" class="textbtn" data-act="addhouse">${esc(T('Add a house'))}</button></p>`
      + `<select class="field" id="f-room" aria-label="${esc(T('Room'))}">` + (rs.length ? '' : `<option value="">${esc(T('No room yet'))}</option>`)
      + rs.map(r => `<option value="${r.id}"${r.id === A.room ? ' selected' : ''}>${esc(r.name)}</option>`).join('') + `<option value="+">${esc(T('Add a room…'))}</option></select>`;
  }
  h += `</div><button type="button" class="more" data-act="more" aria-expanded="${S.more}"><span>${esc(T('More facts'))}<small>${esc(T('Year, size, price, value, papers'))}</small></span>${CHEVRON}</button>`;
  if (S.more) h += moreFacts(A);
  h += `<button type="button" class="btn go" data-act="save"${off}>${esc(A.edit ? T('Save the changes') : T('Save this work'))}</button><p class="msg bad amount" id="notsaved" role="status">${A.refused ? esc(NOT_SAVED()) : ''}</p><p class="msg">${A.edit ? '' : esc(T('Only the photo is needed. The rest can wait.'))}</p>`
    // an unfinished work can be put aside for later, or thrown away when it was added by mistake
    + (A.edit ? '' : `<p class="quiet"><button type="button" class="textbtn" data-act="later"${off}>${esc(T('Finish later'))}</button></p>`)
    + '</div></div>'
    + (A.edit ? '' : `<p class="quiet foot"><button type="button" class="textbtn" data-act="draftremove"${off}>${esc(T('Remove this unfinished work'))}</button></p>`);
  return h;
}
function papersHTML(w) {
  return `<div class="card papers"><p class="label">${esc(T('Papers'))}</p><div class="row">` + (w.papers || []).map(p => `<figure><button type="button" class="thumb" data-act="paper" data-id="${p.id}" aria-label="${esc(p.name || T('Paper'))}"><img data-paper="${p.id}" alt=""></button><figcaption>${esc(kindName(p.kind))}</figcaption></figure>`).join('')
    + `<figure><button type="button" class="thumb add" data-act="addpaper" aria-label="${esc(T('Add a paper'))}">+</button><figcaption>${esc(T('Add'))}</figcaption></figure></div></div>`;
}
const kindName = kind => (KINDS.find(k => k[0] === kind) || KINDS[4])[1];
function keep() {                                   // typed values go into the working copy before the screen is drawn again
  const A = S.add; if (!A || !A.f) return;
  app.querySelectorAll('[data-f]').forEach(el => { A.f[el.dataset.f] = el.value.trim(); });
  const nh = $('#f-newhouse'), nr = $('#f-newroom'), rm = $('#f-room');
  if (nh) A.newHouse = nh.value.trim(); if (nr) A.newRoom = nr.value.trim();
  if (rm && rm.value !== '+') A.room = rm.value;
}
/* What is typed into an unfinished work is kept at once, in the store and in the copy of it in memory (W and S.add.w), so that
   it is never opened again from a copy that is behind. */
let draftTimer = 0, draftDue = null;
const isDraft = A => !!(A && A.w && !A.edit && A.w.state === 'draft');
const forgetDraftSave = () => { clearTimeout(draftTimer); draftDue = null; };
/* Before there is any house, the names typed for the first one and its room are kept with the unfinished work. A name
   still as offered is not kept, so that it follows the language. */
const startNames = A => H.length ? {} : { newHouse: A.newHouse && A.newHouse !== T('House') ? A.newHouse : '', newRoom: A.newRoom && A.newRoom !== T('Living room') ? A.newRoom : '' };
function keepDraft(A = S.add) {
  forgetDraftSave();
  if (!isDraft(A)) return;
  if (A === S.add && S.view === 'add') keep();
  const patch = Object.assign({ id: A.w.id }, typed(A), startNames(A));
  if (A.house) { patch.house = A.house; patch.room = A.room || ''; }
  const held = W.find(w => w.id === patch.id); if (!held) return;       // removed meanwhile: not made again
  Object.assign(held, patch);
  CStore.saveWork(patch).then(w => { const i = W.findIndex(x => x.id === w.id); if (i >= 0) W[i] = w; if (A.w.id === w.id) A.w = w; }).catch(() => {});
}
function keepDraftSoon() {                          // while letters are still going into a box
  const A = S.add; if (!isDraft(A)) return;
  keep(); forgetDraftSave(); draftDue = A; draftTimer = setTimeout(() => keepDraft(A), 300);
}
const flushDraft = () => { if (draftDue) keepDraft(draftDue); };
addEventListener('pagehide', flushDraft); document.addEventListener('visibilitychange', () => { if (document.hidden) flushDraft(); });
const typed = A => { const o = {}; FIELDS.forEach(k => { o[k] = A.f[k] || ''; }); if (!o.unit) o.unit = A.unit; if (!o.status) o.statusDate = o.statusTo = '';
  return o; };                                      // an unfinished work keeps a wrong sum as typed. Saving a work asks for it again
function begin(A) {                                 // the working copy of a work that is being added or changed
  S.part = 'work';
  A.f = {}; FIELDS.forEach(k => { A.f[k] = A.w[k] || ''; });
  A.newHouse = A.w.newHouse || null; A.newRoom = A.w.newRoom || null;
  const when = x => x.changed || x.made || '', newest = W.slice().sort((a, b) => when(a) < when(b) ? 1 : -1);   // the dates are text that sorts by itself
  const last = newest.find(x => x.paidCurrency || x.valueCurrency), lastU = newest.find(x => x.unit && x.state === 'done');
  A.cur = last ? (last.paidCurrency || last.valueCurrency) : FIRST_MONEY;
  A.unit = lastU ? lastU.unit : FIRST_UNIT;
  A.bad = {}; AMOUNTS.forEach(([k, c]) => { A.bad[k] = !cleanAmount(A.f[k], A.f[c] || A.cur); });
  A.house = H.some(x => x.id === A.w.house) ? A.w.house : (H.some(x => x.id === S.lastHouse) ? S.lastHouse : (H[0] || {}).id);
  const rs = R.filter(r => r.house === A.house);
  A.room = rs.some(r => r.id === A.w.room) ? A.w.room : (rs.some(r => r.id === S.lastRoom) ? S.lastRoom : (rs[0] || {}).id);
  return A;
}
// one photo: saved as an unfinished work the moment it is opened, then found and straightened
async function ingest(file, into) {
  const ph = await CPic.open(file), st = await CPic.stored(ph.canvas);
  let w = await CStore.saveWork(into ? { id: into.id } : { state: 'draft' }, { wall: st });
  const found = await CPic.find(ph.canvas, { keepFrame: !w.frameOut });
  const out = await CPic.straighten(ph.canvas, found.corners), sm = await CPic.small(out.blob);
  const corners = CPic.outline(found.corners, st.scale);
  w = await CStore.saveWork({ id: w.id, corners, asItIs: false }, { picture: out, small: sm });
  return { w, canvas: ph.canvas, scale: st.scale, preview: await outlined(st.blob, corners) };
}
async function addPhotos(files) {
  const list = [...files]; if (!list.length) return;
  const again = S.again; S.again = null;
  await during(async () => {
    for (let i = 0; i < list.length; i++) {
      const first = i === 0, old = first ? S.add : null;
      if (first) { keep(); keepDraft(); S.add = { busy: T('Opening your photo…') }; S.note = ''; S.view = 'add'; render(); await painted(); }
      try {
        const A = await ingest(list[i], first && again ? again.w : null);
        if (first) { if (again) { A.f = again.f; A.bad = again.bad; A.edit = again.edit; A.house = again.house; A.room = again.room; A.cur = again.cur; A.newHouse = again.newHouse; A.newRoom = again.newRoom; } else begin(A); S.add = A; await load(); render(); }
      } catch (e) { if (first) { S.add = again || old && old.w ? (again || old) : null; S.note = explain(e); render(); } }
    }
  });
  await load();
}
async function canvasOf(A) {                        // the full photo while it is still in hand, the stored one after that
  if (A.canvas) return { canvas: A.canvas, scale: A.scale };
  const p = await CStore.picture(A.w.wall), o = await CPic.open(p.blob);
  return { canvas: o.canvas, scale: 1 };
}
async function remake(A, how) {                     // how: { corners } in the stored photo's measure, { frameOut }, { asItIs }
  const { canvas, scale } = await canvasOf(A), patch = { id: A.w.id };
  let out;
  if (how.asItIs) { out = await CPic.asItIs(canvas); patch.asItIs = true; }
  else {
    let cs;
    if (how.corners) cs = CPic.outline(how.corners, 1 / scale);
    else { if (how.frameOut !== undefined) patch.frameOut = how.frameOut; cs = (await CPic.find(canvas, { keepFrame: !(how.frameOut !== undefined ? how.frameOut : A.w.frameOut) })).corners; }
    out = await CPic.straighten(canvas, cs); patch.corners = CPic.outline(cs, scale); patch.asItIs = false;
  }
  A.w = await CStore.saveWork(patch, { picture: out, small: await CPic.small(out.blob) });
  const wall = await CStore.picture(A.w.wall);
  if (A.preview) URL.revokeObjectURL(A.preview);
  A.preview = await outlined(wall.blob, A.w.asItIs ? null : A.w.corners);
}
async function picture(A, how, wait) {
  keep(); A.msg = wait; A.working = true; render();
  await during(async () => {
    await painted();
    try { await remake(A, how); A.msg = ''; } catch (e) { A.msg = explain(e); }
  });
  A.working = false;
  await load(); if (S.add === A && S.view === 'add') render();
}
async function saveWork() {
  const A = S.add; if (!A || A.working) return; keep();
  if (badAmounts(A)) return;
  forgetDraftSave();
  try {
    if (A.edit && !(await CStore.work(A.w.id))) { A.msg = T('This work was removed in another window.'); return render(); }
    if (!H.length) { const hs = await CStore.saveHouse({ name: A.newHouse || T('House') }), rm = await CStore.saveRoom({ house: hs.id, name: A.newRoom || T('Living room') }); A.house = hs.id; A.room = rm.id; }
    if (!A.room) { await load(); A.then = 'save'; return askName('room'); }
    const held = W.find(x => x.id === A.w.id) || {}, spent = 'newHouse' in held || 'newRoom' in held ? { newHouse: undefined, newRoom: undefined } : {};   // the first names are used up
    const w = await CStore.saveWork(Object.assign({ id: A.w.id, state: 'done', house: A.house, room: A.room }, typed(A), spent));
    S.lastHouse = w.house; S.lastRoom = w.room;
    if (A.preview) URL.revokeObjectURL(A.preview);
    S.add = null; S.more = false; S.undo = null; await load();
    if (A.edit) { S.note = T('Saved.'); S.view = 'work'; S.work = w.id; } else { S.note = w.title || w.artist ? T('Saved: {1}, {2}, in {3}.', titleOf(w), artistOf(w), place(w)) : T('Saved without an artist or a title, in {1}. Add them any time with Change.', place(w)); S.noteOpen = { note: S.note, id: w.id }; S.view = 'add'; }
    render();
    if (!A.edit) window.scrollTo(0, 0);             // to the line that says it is saved
    keepStorage();
  } catch (e) { A.msg = explain(e); render(); }
}
// the unfinished work to open next: one that was not put aside, else the one put aside longest ago
function nextDraft(house) {
  const drafts = W.filter(w => w.state === 'draft' && (!house || w.house === house)), at = w => S.later.indexOf(w.id);
  return drafts.find(w => at(w) < 0) || drafts.sort((a, b) => at(a) - at(b))[0];
}
function doneWithDraft(note) {                      // back to the empty Add a work screen, with one line about what happened
  if (S.add.preview) URL.revokeObjectURL(S.add.preview);
  S.add = null; S.more = false; S.undo = null; S.note = note; S.view = 'add';
}
async function finishLater() {
  const A = S.add; if (!A || A.working) return; keep();
  AMOUNTS.forEach(([k, c]) => tidyAmount(A, k, c));   // a sum that can be read is tidied. A wrong one stays as typed, for later
  forgetDraftSave();
  try {
    const patch = Object.assign({ id: A.w.id }, typed(A), startNames(A));
    if (A.house) { patch.house = A.house; patch.room = A.room || ''; }
    await CStore.saveWork(patch);
    S.later = S.later.filter(id => id !== A.w.id).concat(A.w.id);
    doneWithDraft(T('Kept as unfinished. You will find it on Collection.'));
    await load(); render(); window.scrollTo(0, 0);
  } catch (e) { A.msg = explain(e); render(); }
}
function askDraftRemove() {
  keep();
  sheet(sheetHead(T('Remove this unfinished work?')) + `<p class="hint">${esc(T('The photo and any papers added to it are taken off this device. This cannot be undone.'))}</p>`
    + `<div class="save two"><button type="button" class="btn" data-act="close">${esc(T('Keep it'))}</button><button type="button" class="btn go" data-act="draftremoveyes">${esc(T('Remove'))}</button></div>`);
}
async function draftRemove() {
  const A = S.add; closeSheet(); if (!A || A.edit || A.working) return;
  forgetDraftSave();
  try {
    await CStore.removeWork(A.w.id);
    doneWithDraft(T('Removed.'));
    await load(); render(); window.scrollTo(0, 0);
  } catch (e) { A.msg = explain(e); render(); }
}
/* After a work is saved the browser is asked, once, not to clear the records when it needs room. Its answer is not shown. */
let asked = false;
async function keepStorage() {
  const store = navigator.storage;
  if (asked || !store || !store.persist) return;
  asked = true;
  try { if (!(store.persisted && await store.persisted())) await store.persist(); } catch (e) { /* the records are saved either way */ }
}

/* ---------- fixing the corners ---------- */
function vFix() {
  const F = S.fix, names = [T('Top left corner'), T('Top right corner'), T('Bottom right corner'), T('Bottom left corner')];
  return nav('add') + `<h1 class="big add-title">${esc(T('Fix a corner'))}</h1><div class="work"><div class="stage-col"><div class="stage-panel"><div class="stage" id="stage">`
    + `<img class="photo" data-pic="${S.add.w.wall}" alt="${esc(T('Your photo'))}" draggable="false"><svg viewBox="0 0 ${F.w} ${F.h}" preserveAspectRatio="none" aria-hidden="true"><polygon id="quad" points=""/></svg>`
    + names.map((n, i) => `<button type="button" class="dot" data-i="${i}" aria-label="${esc(n + '. ' + T('Drag it, or move it with the arrow keys.'))}"></button>`).join('') + '<div class="loupe" aria-hidden="true" hidden><canvas width="264" height="264"></canvas></div></div></div></div>'
    + `<div class="side"><p class="hint" id="fixhint" role="status">${esc(FIX_HINT(F))}</p><div class="save two"><button type="button" class="btn" data-act="fixno">${esc(T('Cancel'))}</button><button type="button" class="btn go" data-act="fixyes">${esc(T('Done'))}</button></div>`
    + `<p class="quiet"><button type="button" class="textbtn" data-act="fixback">${esc(T('Put the dots back'))}</button></p></div></div>`;
}
const FIX_HINT = F => F.refused ? T('That shape cannot be a picture. Put each dot on a corner of the work.') : T('Drag each dot onto a corner of the work.');
/* Can the four dots be a picture? Four sides that do not cross, every corner pointing outward and the dots still in their
   order (else the picture would come out mirrored), and not a sliver. */
function possible(F) {
  const q = F.c, big = Math.max(F.w, F.h), gap = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const off = (a, b, p) => ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / (gap(a, b) || 1);    // how far p lies beside the side a to b
  if (!window.Squared.isConvex(q) || off(q[0], q[1], q[2]) < 0) return false;
  const sides = q.map((a, i) => gap(a, q[(i + 1) % 4]));
  const thick = Math.min(...q.map((a, i) => Math.max(off(a, q[(i + 1) % 4], q[(i + 2) % 4]), off(a, q[(i + 1) % 4], q[(i + 3) % 4]))));
  return Math.min(...sides) >= big * .03 && thick >= big * .03 && thick >= Math.max(...sides) / 15;
}
function placeDots() {
  const F = S.fix; if (!F) return;
  app.querySelectorAll('.dot').forEach((d, i) => { d.style.left = F.c[i].x / F.w * 100 + '%'; d.style.top = F.c[i].y / F.h * 100 + '%'; });
  const q = $('#quad'); if (q) q.setAttribute('points', F.c.map(p => p.x + ',' + p.y).join(' '));
  const hint = $('#fixhint');
  if (F.refused && hint && possible(F)) { F.refused = false; hint.textContent = FIX_HINT(F); }
}
function moveCorner(i, x, y) {
  const F = S.fix, q = F.c.slice();
  q[i] = { x: Math.min(F.w, Math.max(0, x)), y: Math.min(F.h, Math.max(0, y)) };
  F.c = q; placeDots();
}
/* The magnifying glass. A finger hides the corner, so the corner is shown, four times larger, just above it. */
function showLoupe(i, touch) {
  const F = S.fix, stage = $('#stage'), L = stage && stage.querySelector('.loupe'), img = stage && stage.querySelector('img');
  if (!F || !L || !img || !img.naturalWidth) return;
  L.hidden = false;
  const size = 132, box = stage.getBoundingClientRect(), k = box.width / F.w, p = F.c[i], span = size / 4 / k, fk = img.naturalWidth / F.w;
  const g = L.firstChild.getContext('2d'), m = size * 2 / span;
  g.fillStyle = '#1c1c1e'; g.fillRect(0, 0, size * 2, size * 2);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(img, (p.x - span / 2) * fk, (p.y - span / 2) * fk, span * fk, span * fk, 0, 0, size * 2, size * 2);
  // the two sides that meet at this corner, and a small ring on the corner itself
  const line = (q, w, col) => { g.beginPath(); g.moveTo(size, size); g.lineTo(size + (q.x - p.x) * m, size + (q.y - p.y) * m); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
  const a = F.c[(i + 3) % 4], b = F.c[(i + 1) % 4];
  line(a, 5, 'rgba(0,0,0,.45)'); line(b, 5, 'rgba(0,0,0,.45)'); line(a, 2, '#fff'); line(b, 2, '#fff');
  const ring = (w, col) => { g.beginPath(); g.arc(size, size, 9, 0, Math.PI * 2); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
  ring(5, 'rgba(0,0,0,.45)'); ring(2.5, '#fff');
  const gap = touch ? 46 : 30, head = $('.top'), roof = (head ? head.getBoundingClientRect().bottom : 0) + 6;
  let x = p.x * k - size / 2, y = p.y * k - size - gap;
  if (box.top + y < roof) y = Math.max(p.y * k + gap, roof - box.top);           // no room above: below the finger, never under the header
  x = Math.max(8 - box.left, Math.min(document.documentElement.clientWidth - 8 - size - box.left, x));   // and never off the side
  L.style.left = x + 'px'; L.style.top = y + 'px';
}
const hideLoupe = () => { const L = $('#stage .loupe'); if (L) L.hidden = true; };
let drag = null, keyTimer = 0;
document.addEventListener('pointerdown', e => {
  const d = e.target.closest && e.target.closest('.dot'); if (!d || !S.fix) return;
  e.preventDefault();
  const i = +d.dataset.i, box = $('#stage').getBoundingClientRect(), k = box.width / S.fix.w;
  drag = { i, dx: e.clientX - (box.left + S.fix.c[i].x * k), dy: e.clientY - (box.top + S.fix.c[i].y * k) };   // the dot does not jump to the finger
  d.classList.add('on'); try { d.setPointerCapture(e.pointerId); } catch (x) {}
  try { d.focus({ preventScroll: true }); } catch (x) {}                          // so the arrow keys work straight after a click
  clearTimeout(keyTimer); showLoupe(i, e.pointerType === 'touch');
});
document.addEventListener('pointermove', e => {
  if (!drag || !S.fix) return;
  const box = $('#stage').getBoundingClientRect(), F = S.fix;
  moveCorner(drag.i, (e.clientX - drag.dx - box.left) / box.width * F.w, (e.clientY - drag.dy - box.top) / box.height * F.h);
  showLoupe(drag.i, e.pointerType === 'touch');
});
const drop = () => { if (drag) { app.querySelectorAll('.dot.on').forEach(d => d.classList.remove('on')); drag = null; hideLoupe(); } };
document.addEventListener('pointerup', drop); document.addEventListener('pointercancel', drop);
document.addEventListener('keydown', e => {
  const d = e.target.closest && e.target.closest('.dot'); if (!d || !S.fix) return;
  const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
  if (!dx && !dy) return;
  e.preventDefault();
  const i = +d.dataset.i, step = (e.shiftKey ? 10 : 1) * S.fix.w / $('#stage').getBoundingClientRect().width;   // one screen pixel, or ten with Shift
  moveCorner(i, S.fix.c[i].x + dx * step, S.fix.c[i].y + dy * step);
  showLoupe(i, false); clearTimeout(keyTimer); keyTimer = setTimeout(hideLoupe, 900);
});

/* ---------- one work ---------- */
function vWork() {
  const w = W.find(x => x.id === S.work);
  if (!w) { S.view = 'collection'; return vCollection(); }
  const list = () => { const rows = []; return { rows, row(k, v2, small, cls) { if (v2) rows.push(`<dt${cls ? ` class="${cls}"` : ''}>${esc(k)}</dt><dd${cls ? ` class="${cls}"` : ''}>${v2}${small ? `<span>${small}</span>` : ''}</dd>`); } }; };
  const main = list(), rest = list(), sz = sizes(w), framed = sizes(w, [w.framedHeight, w.framedWidth]);
  if (GONE[w.status]) { const to = w.statusTo ? esc(T('To {1}', w.statusTo)) : ''; main.row(GONE[w.status], esc(w.statusDate) || to, w.statusDate ? to : ''); }
  main.row(T('Year'), esc(w.year)); main.row(T('Medium'), esc(w.medium)); if (sz) main.row(T('Size'), esc(sz[0]), esc(sz[1]));
  main.row(gone(w) ? T('Hung in') : T('Hangs in'), esc(place(w)));
  if (w.boughtFrom) main.row(T('Bought from'), esc(w.boughtFrom), esc(w.boughtOn)); else main.row(T('Bought'), esc(w.boughtOn));
  main.row(T('Paid'), money(w.paid, w.paidCurrency)); main.row(T('Value today'), money(w.value, w.valueCurrency), esc([w.valueBy, w.valueOn].filter(Boolean).join(', ')));
  if (framed) rest.row(T('Framed size'), esc(framed[0]), esc(framed[1]));
  rest.row(T('Edition'), esc(w.edition)); rest.row(T('Signed'), esc(w.signed)); rest.row(T('Condition'), esc(w.condition));
  rest.row(T('Came from'), esc(w.provenance), '', 'long'); rest.row(T('Notes'), esc(w.notes), '', 'long');
  return nav('collection') + `<p class="back"><button type="button" class="textbtn" data-go="collection">${esc(T('Back to the collection'))}</button></p>` + noteLine()
    + `<div class="work"><div class="stage-col"><div class="seg" role="group" aria-label="${esc(T('Picture'))}"><button type="button" data-act="side" data-v="" aria-pressed="${!S.wall}">${esc(T('The work'))}</button><button type="button" data-act="side" data-v="1" aria-pressed="${S.wall}">${esc(T('On the wall'))}</button></div>`
    + `<div class="paint-panel${S.wall ? ' on-wall' : ''}"><img${S.wall ? ' class="wall"' : ''} data-pic="${S.wall ? w.wall : w.picture}" alt="${esc(titleOf(w))}"></div>`
    + `<p class="hint">${esc(S.wall ? T('Your photo, as you took it.') : w.asItIs ? T('Your photo, as it is.') : T('Straightened by itself from your photo.'))}</p>`
    // a work used as it is, a sculpture for one, cannot be hung on a wall, so the way to On View is left out there
    + (S.wall && !w.asItIs ? `<p><button type="button" class="textbtn" data-act="elsewhere">${esc(T('Try it on another wall'))}</button></p>` : '') + '</div>'
    + `<div class="side"><div class="card facts">${GONE[w.status] ? `<p class="mark">${esc(GONE[w.status])}</p>` : ''}<h1>${esc(titleOf(w))}</h1><p class="artist">${esc(artistOf(w))}</p>${main.rows.length ? '<dl>' + main.rows.join('') + '</dl>' : ''}`
    // the further facts: open beside the picture on a computer, a fold on a phone so that the screen stays short
    + (rest.rows.length ? `<button type="button" class="fold extra-fold" data-act="extra" aria-expanded="${S.extra}"><span class="fold-name">${esc(T('More facts'))}</span>${CHEVRON}</button><dl class="extra${S.extra ? ' shown' : ''}">${rest.rows.join('')}</dl>` : '')
    + '</div>' + papersHTML(w)
    + `<div class="save three"><button type="button" class="btn" data-act="change">${esc(T('Change'))}</button><button type="button" class="btn" data-act="move">${esc(T('Move'))}</button><button type="button" class="btn" data-act="onesheet">${esc(T('On paper'))}</button></div>`
    + `<p class="quiet"><button type="button" class="textbtn" data-act="remove">${esc(T('Remove this work'))}</button></p></div></div>`;
}

/* ---------- on paper: the insurance list, the book and the sheet of one work ---------- */
/* The pages are made by collected-paper.js. The preview is that same PDF drawn onto a canvas, so what is seen is what
   prints. Only the result for the choices on the screen is kept. */
/* The paper size, the name and where the file is kept are settings of the record. */
const recall = key => (S.meta && S.meta[key]) || null;
const remembering = {};
function store(key) {
  clearTimeout(remembering[key].timer); delete remembering[key];
  CStore.setMeta({ [key]: S.meta[key] }).catch(() => {});
}
function remember(key, value) {                      // a moment later, so a name is not saved letter by letter
  S.meta[key] = value;
  if (remembering[key]) clearTimeout(remembering[key].timer);
  remembering[key] = { timer: setTimeout(() => store(key), 300) };
}
const rememberNow = () => Object.keys(remembering).forEach(store);
// an earlier version kept the paper size and the name beside the record: taken over once, then cleared away
async function takeOverOld() {
  for (const key of ['paperSize', 'paperName']) {
    let old = null; try { old = localStorage.getItem('collected-' + key); } catch (e) { return; }
    if (old == null) continue;
    if (S.meta[key] == null) S.meta = await CStore.setMeta({ [key]: old });
    localStorage.removeItem('collected-' + key);
  }
}
const paperSize = () => { const p = recall('paperSize'); return p === 'a4' || p === 'letter' ? p : CPaper.firstPaper(); };
const paperName = () => String(recall('paperName') || '').trim();
// the works a sheet can be made of, by artist and then title, narrowed by what is typed
const sheetWorks = () => (S.pp.q.trim() ? matches(S.pp.q) : finished()).slice().sort((a, b) => artistOf(a).localeCompare(artistOf(b)) || titleOf(a).localeCompare(titleOf(b)));
function settle() {                                 // a choice that no longer exists is replaced
  const P = S.pp, done = finished();
  if (P.house !== 'all' && !H.some(h => h.id === P.house)) {
    const holds = h => done.some(w => w.house === h.id && !gone(w));
    P.house = (H.find(h => h.id === S.house && holds(h)) || H.find(holds) || H[0] || { id: 'all' }).id;
  }
  if (!done.some(w => w.id === P.work)) P.work = (sheetWorks()[0] || done[0] || {}).id || null;
}
const paperKey = () => { const P = S.pp, one = P.part === 'one';
  return JSON.stringify([S.stamp, LANG, P.part, P.part === 'ins' ? P.house : '', one ? '' : wallsOn(), P.part === 'ins' ? '' : one ? P.oneV : P.bookV, paperSize(), one ? '' : paperName(), one ? P.work : '']); };
function makePaper() {
  const P = S.pp, paper = paperSize(), name = paperName();
  if (P.part === 'ins') return CPaper.insurance({ house: P.house, wallPhotos: wallsOn(), paper, name });
  if (P.part === 'book') return CPaper.book({ version: P.bookV, paper, name, wallPhotos: wallsOn() });
  return CPaper.sheet({ work: P.work, version: P.oneV, paper });
}
const leftOut = () => W.filter(w => w.state !== 'done' && (S.pp.part !== 'ins' || S.pp.house === 'all' || w.house === S.pp.house)).length;
const leftOutText = () => { const n = leftOut(); return !n ? '' : n === 1 ? T('1 unfinished work is left out.') : T('{1} unfinished works are left out.', n); };

const pickRow = w => `<button type="button" class="pick-row" data-act="pickwork" data-id="${w.id}" aria-pressed="${w.id === S.pp.work}"><img data-pic="${w.small}" alt=""><span><b>${esc(titleOf(w))}</b><small>${esc(artistOf(w))}</small></span></button>`;
const pickList = () => sheetWorks().map(pickRow).join('') || `<p class="found" role="status">${esc(T('No work matches.'))}</p>`;
// the insurance list has its own switch, and each version of the book keeps its own. To pass on starts off, so no room is shown by surprise
const wallsOn = () => S.pp.part === 'book' ? S.pp.bookWalls[S.pp.bookV] : S.pp.walls;
const wallRow = () => S.pp.part === 'book' && S.pp.bookV === 'pass' ? `<p class="small">${esc(T('Wall photos are left out, so your rooms are not shown.'))}</p>` : `<button type="button" class="swrow" role="switch" aria-checked="${wallsOn()}" data-act="walls"><span>${esc(T('Show your wall photos'))}<small>${esc(T('Each work, where it hangs'))}</small></span><span class="switch" aria-hidden="true"></span></button>`;
const versionSwitch = v => `<div class="version"><div class="seg" role="group" aria-label="${esc(T('Who it is for'))}">` + [['me', T('For me')], ['pass', T('To pass on')]].map(([k, t]) => `<button type="button" data-act="version" data-v="${k}" aria-pressed="${v === k}">${esc(t)}</button>`).join('') + '</div>'
  + `<p class="small">${esc(v === 'me' ? T('For yourself: with prices, values, houses and rooms.') : T('To give or send: no prices, no values, no houses, no rooms, no notes.'))}</p></div>`;
const nameField = () => `<div class="fields"><label class="label" for="pp-name">${esc(T('Your name on the paper'))}</label><input class="field" id="pp-name" value="${esc(recall('paperName') || '')}" maxlength="80" placeholder="${esc(T('Optional'))}" autocomplete="off"></div>`;
function vPaper() {
  const head = nav('paper') + `<div class="paper"><h1 class="big add-title">${esc(T('On paper'))}</h1>`;
  if (!finished().length) return head + noteLine() + `<p class="sub">${esc(T('When you have added a work, its pages are made here, ready to print.'))}</p>` + draftLine() + `<div class="start-act"><button type="button" class="btn go" data-go="add">${esc(T('Add a work'))}</button></div></div>`;
  settle();
  const P = S.pp;
  let h = head + noteLine() + `<div class="seg three" role="group" aria-label="${esc(T('What to print'))}">` + PARTS_ON_PAPER.map(([k, t]) => `<button type="button" data-act="onpaper" data-v="${k}" aria-pressed="${P.part === k}">${esc(t)}</button>`).join('') + '</div><div class="ins"><div class="ins-side">';
  if (P.part === 'ins') {
    h += `<div class="which"><p class="label">${esc(T('Which house'))}</p><div class="pick3" role="group" aria-label="${esc(T('House'))}">` + H.map(x => [x.id, x.name]).concat([['all', T('All houses')]]).map(([id, t]) => `<button type="button" class="chip" data-act="paperhouse" data-id="${id}" aria-pressed="${P.house === id}">${esc(t)}</button>`).join('') + '</div></div>'
      + wallRow() + '<div class="card totals"><dl id="totals"></dl></div>' + `<p class="msg totals-note" id="totalsnote">${esc(T('Added up from what you typed for each work.'))}</p>` + nameField();
  } else if (P.part === 'book') h += versionSwitch(P.bookV) + wallRow() + nameField();
  else h += `<div class="fields"><input type="search" class="field" id="pp-q" value="${esc(P.q)}" placeholder="${esc(T('Search by artist or title'))}" aria-label="${esc(T('Search by artist or title'))}" autocomplete="off" enterkeyhint="search"><div class="picks" id="picks">${pickList()}</div><p class="pick-count">${esc(nWorks(sheetWorks().length))}</p></div>` + versionSwitch(P.oneV);
  const out = leftOutText();
  return h + (out ? `<p class="msg warn">${esc(out)} <button type="button" class="textbtn" data-act="finish" data-house="${P.part === 'ins' && P.house !== 'all' ? P.house : ''}">${esc(leftOut() === 1 ? T('Finish it') : T('Finish them'))}</button></p>` : '') + paperActions() + '</div>' + previewColumn() + '</div></div>';
}
// the two buttons under the choices, and the preview beside them: the same on every screen that makes a page
const paperActions = () => `<div class="save two"><button type="button" class="btn go" data-act="pdfsave" disabled>${esc(T('Download PDF'))}</button><button type="button" class="btn" data-act="pdfprint" disabled>${esc(T('Print now'))}</button></div>`
  + `<div id="printline" role="status"></div><p class="msg">${esc(T('Made on this device. Nothing is sent anywhere.'))}</p>`;
const previewColumn = () => `<div class="ins-prev"><div class="prev-head"><h2>${esc(T('Preview'))}</h2><div class="seg" role="group" aria-label="${esc(T('Paper size'))}">` + SIZES.map(([k, t]) => `<button type="button" data-act="papersize" data-v="${k}" aria-pressed="${paperSize() === k}">${esc(t)}</button>`).join('') + '</div></div>'
  + '<div class="prev-panel" id="preview"></div><div id="pager"></div></div>';

let made = null, failed = '', making = false, makeTimer = 0, drawing = 0, drawnWidth = 0;
const onSheets = () => S.view === 'paper';
const ready = () => made && onSheets() && made.key === paperKey() ? made.res : null;
async function showTotals() {
  if (!$('#totals')) return;
  const house = S.pp.house;
  let list; try { list = await CPaper.insuranceRows({ house }); } catch (e) { return; }
  const box = $('#totals'); if (!box || house !== S.pp.house) return;
  // the very amounts that are printed, one line for each currency
  const lines = k => list.lines.map(l => l[k]).filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('') || `<span>${esc(T('Not recorded'))}</span>`;
  box.innerHTML = `<dt>${esc(T('Works'))}</dt><dd>${list.count}</dd><dt>${esc(T('Paid in all'))}</dt><dd>${lines('paidText')}</dd><dt>${esc(T('Value today'))}</dt><dd>${lines('valueText')}</dd>`;
  const note = $('#totalsnote'), many = list.lines.filter(l => l.paidText || l.valueText).length > 1;
  if (note) note.textContent = T('Added up from what you typed for each work.') + (many ? ' ' + T('Each currency has its own total. Nothing is converted.') : '');
}
const buttonsReady = on => app.querySelectorAll('[data-act="pdfsave"],[data-act="pdfprint"]').forEach(b => { b.disabled = !on; });
function waiting(box) {                             // the panel keeps its height, so the page does not jump
  box.style.minHeight = box.offsetHeight > 240 ? box.offsetHeight + 'px' : '';
  box.innerHTML = `<div class="making">${BAR}<p class="small" role="status">${esc(T('Making your pages…'))}</p></div>`;
}
async function showPage() {                         // draws the chosen page of the result in hand
  const box = $('#preview'), pager = $('#pager'); if (!box || !pager) return;
  const res = ready(), turn = ++drawing;
  buttonsReady(!!res);
  if (!res) {
    pager.innerHTML = '';
    if (failed === paperKey()) { box.style.minHeight = ''; box.innerHTML = `<p class="small" role="status">${esc(T('The pages could not be made. Close Collected, open it again and try once more.'))}</p>`; }
    else if (!box.querySelector('.making')) waiting(box);
    return;
  }
  const P = S.pp; P.page = Math.min(Math.max(1, P.page), res.pages);
  const k = getComputedStyle(box), width = Math.floor(box.clientWidth - parseFloat(k.paddingLeft) - parseFloat(k.paddingRight));
  drawnWidth = width;
  const c = document.createElement('canvas'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', T('Preview'));
  try { await CPaper.draw(res, P.page, c, width); }
  catch (e) { if (turn === drawing) { box.style.minHeight = ''; box.innerHTML = `<p class="small" role="status">${esc(T('The preview cannot be shown here. Download PDF still works.'))}</p>`; } return; }
  if (turn !== drawing || !box.isConnected) return;
  box.style.minHeight = ''; box.replaceChildren(c);
  pager.innerHTML = res.pages > 1 ? `<p class="pageof" role="status">${esc(T('Page {1} of {2}', P.page, res.pages))}</p><div class="save two"><button type="button" class="btn" data-act="pageback"${P.page <= 1 ? ' disabled' : ''}>${esc(T('Previous page'))}</button><button type="button" class="btn" data-act="pagenext"${P.page >= res.pages ? ' disabled' : ''}>${esc(T('Next page'))}</button></div>` : '';
}
async function runMake() {                          // one at a time. A choice made meanwhile is made next
  if (making) return;
  making = true;
  while (onSheets() && finished().length && !ready() && failed !== paperKey()) {
    const key = paperKey(); made = null;
    try {
      const res = await during(async () => { await painted(); return makePaper(); });
      if (onSheets() && key === paperKey()) made = { key, res };
    } catch (e) { failed = key; }
  }
  making = false;
  if (onSheets()) showPage();
}
function freshPaper(wait) {                         // after a choice: make again, a moment later while a name is typed
  clearTimeout(makeTimer); failed = '';
  const line = $('#printline'); if (line) line.innerHTML = '';
  showPage();
  if (!ready()) makeTimer = setTimeout(runMake, wait || 0);
}
function dropPaper() { clearTimeout(makeTimer); made = null; drawing++; document.querySelectorAll('.printframe').forEach(f => f.remove()); if (printUrl) { URL.revokeObjectURL(printUrl); printUrl = ''; } }
const paperShown = () => { showTotals(); freshPaper(); };

function pdfSave() {                                // saved the same way as the backup file
  const res = ready(); if (!res) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(res.blob); a.download = res.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  const line = $('#printline'); if (line) { line.innerHTML = savedLine(res.name); intoView(line.firstChild); }      // until a choice is changed
}
// a line that says something was saved is brought onto the screen, only as far as needed
const intoView = el => { if (el) el.scrollIntoView({ block: 'nearest' }); };
const savedLine = name => `<p class="msg warn saved">${esc(T('Saved: {1}. Look in Downloads or Files.', name))}</p>`;
/* Print now. A computer with Chrome or Edge prints from a hidden frame, without leaving the app. Phones, tablets and
   other programs open the PDF, to be printed from there. A line with a link stays, so the button never does nothing. */
let printUrl = '';
const HANDHELD = /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const printsInside = () => !HANDHELD && navigator.pdfViewerEnabled !== false && /Chrome|Chromium|Edg\//.test(navigator.userAgent);
function printLine(words) {
  const line = $('#printline'); if (!line) return;
  line.innerHTML = `<p class="msg warn">${esc(words)} <a class="textbtn" href="${printUrl}" target="_blank" rel="noopener">${esc(T('Open the PDF'))}</a></p>`;
}
function openToPrint() {
  printLine(T('Print it from the PDF.'));
  const a = $('#printline a'); if (a) a.click();
}
function pdfPrint() {
  const res = ready(); if (!res) return;
  document.querySelectorAll('.printframe').forEach(f => f.remove());
  if (printUrl) URL.revokeObjectURL(printUrl);
  printUrl = URL.createObjectURL(res.blob);
  if (!printsInside()) return openToPrint();
  const f = document.createElement('iframe'); f.className = 'printframe'; f.title = T('Print now'); f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
  f.addEventListener('load', () => {
    setTimeout(() => {
      if (!f.isConnected) return;
      try { f.contentWindow.focus(); f.contentWindow.print(); printLine(T('No print window? Print it from the PDF.')); }
      catch (e) { openToPrint(); }
    }, 300);
  }, { once: true });
  f.src = printUrl; document.body.appendChild(f);
}
let sizing = 0;
addEventListener('resize', () => { clearTimeout(sizing); sizing = setTimeout(() => {
  const box = $('#preview'); if (!ready() || !box) return;
  const k = getComputedStyle(box); if (Math.floor(box.clientWidth - parseFloat(k.paddingLeft) - parseFloat(k.paddingRight)) !== drawnWidth) showPage();
}, 200); });

/* ---------- the picture of one work, for On View ---------- */
function elsewhere() {
  sheet(sheetHead(T('Try it on another wall'))
    + `<p class="hint">${esc(T('On View is a free app from unfunded.ai. It hangs a picture on the wall of a room at its real size. Save the picture of this work, then choose it there.'))}</p>`
    + `<div class="save two long"><button type="button" class="btn go" data-act="savepicture">${esc(T('Save the picture'))}</button><a class="btn" href="https://unfunded.ai/${WORDS ? 'es/' : ''}on-view" target="_blank" rel="noopener">${esc(T('Open On View'))}</a></div><div id="savedline" role="status"></div>`);
}
async function savePicture() {
  const w = W.find(x => x.id === S.work), p = w && await CStore.picture(w.picture); if (!p) return;
  const name = (artistOf(w) + ' ' + titleOf(w)).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  const a = document.createElement('a'); a.href = URL.createObjectURL(p.blob); a.download = name + '.jpg'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  const line = $('#savedline'); if (line) { line.innerHTML = savedLine(name + '.jpg'); intoView(line.firstChild); }
}

/* ---------- save a backup ---------- */
function vBackup() {
  const done = W.filter(w => w.state === 'done').length, B = S.bk || {}, m = S.meta || {};
  let h = nav('backup') + `<div class="backup"><h1 class="big">${esc(T('Save a backup'))}</h1><p class="sub">${esc(T('One file holds your whole collection, with every picture and paper. Keep a copy somewhere that is not this device, and somewhere private.'))}</p>`
    + `<div class="card"><dl><dt>${esc(T('On this device'))}</dt><dd>${esc(nWorks(done))}</dd><dt>${esc(T('Last backup'))}</dt><dd>${esc(m.lastBackupAt ? day(m.lastBackupAt) : T('None yet'))}</dd><dt>${esc(T('Not in a backup yet'))}</dt><dd>${esc(nWorks(pending()))}</dd></dl></div>`;
  if (B.step === 'check') h += `<div class="made" role="status"><p class="msg warn">${esc(T('A backup file was made: {1} ({2}). Look in Downloads or Files.', B.name, megabytes(B.bytes)))}</p><p class="msg warn">${esc(T('One last step, so you know it is really there: tap Check the saved file and choose that file. Then it counts as your backup.'))}</p></div><div class="start-act"><button type="button" class="btn go" data-act="bkcheck">${esc(T('Check the saved file'))}</button><button type="button" class="btn" data-act="bkdone">${esc(T('Not now'))}</button></div>`;
  else h += `<div class="start-act"><button type="button" class="btn go" data-act="bksave"${done ? '' : ' disabled'}>${esc(T('Save a backup file'))}</button>${done ? '' : `<p class="small">${esc(T('Add a work first. Then there is something to save.'))}</p>`}<button type="button" class="btn" data-act="bkopen">${esc(T('Open a backup file'))}</button></div>`;
  return h + (B.busy ? BAR : '') + `<p class="msg${B.bad ? ' bad' : ''}" id="bkmsg" role="status">${esc(B.msg || '')}</p></div>`;
}
async function bkSave() {
  S.bk = { msg: T('Putting the file together…'), busy: true }; render();
  try {
    const made = await during(async () => { await painted(); return CBackup.make(); });
    S.made = made;
    const a = document.createElement('a'); a.href = URL.createObjectURL(made.blob); a.download = made.name; document.body.appendChild(a); a.click(); a.remove();
    S.bk = { step: 'check', name: made.name, bytes: made.bytes };
  } catch (e) { S.bk = { msg: explain(e), bad: true }; }
  render();
  if (S.view === 'backup' && S.bk && S.bk.step === 'check') { intoView($('.backup .start-act')); intoView($('.backup .made')); }
}
async function bkFile(file) {
  const mode = S.bkmode; S.bkmode = null;
  if (mode === 'check') {
    const ok = await CBackup.confirmSaved(file, S.made).catch(() => false);
    await load();
    S.bk = ok ? { msg: T('Checked. This backup is whole: {1}, {2}.', nWorks(S.made.works), megabytes(S.made.bytes)) } : { step: 'check', name: S.made.name, bytes: S.made.bytes, msg: T('That is not the file that was just saved. Choose the file with the name above.'), bad: true };
    return render();
  }
  S.bk = { msg: T('Reading the file…'), busy: true }; render();
  await readBackup(file);
}
async function readBackup(file) {
  S.bk = { msg: T('Reading the file…'), busy: true }; render();
  const r = await during(() => CBackup.read(file)).catch(() => ({ ok: false, why: 'DAMAGED' }));
  if (!r.ok) { S.bk = { bad: true, msg: r.why === 'NOT_A_BACKUP' ? T('This is not a Collected backup file.') : r.why === 'NEWER_VERSION' ? T('This file was made by a newer Collected. Open Collected again to get the newest version, then try once more.') : T('This backup file is damaged or incomplete, so it was not opened. Nothing on this device was changed.') }; return render(); }
  S.bk = {}; render(); S.incoming = r;
  const here = W.filter(w => w.state === 'done').length, m = S.meta || {};
  sheet(sheetHead(T('Open this backup?'))
    + `<p class="hint">${esc(r.lastChangeAt ? T('The file holds {1} in {2}, last changed {3}.', nWorks(r.works), nHouses(r.houses), day(r.lastChangeAt)) : T('The file holds {1} in {2}.', nWorks(r.works), nHouses(r.houses)))}</p>`
    + `<p class="hint">${esc(m.lastChangeAt ? T('This device holds {1}, last changed {2}.', nWorks(here), day(m.lastChangeAt)) : T('This device holds {1}.', nWorks(here)))} ${esc(T('Opening the file replaces what is on this device. The two are not put together.'))}</p>`
    + (here && pending() ? `<p class="hint warn">${esc(T('Some works on this device are in no backup yet.'))}</p>` : '')
    + `<div class="save two"><button type="button" class="btn" data-act="${here && pending() ? 'bkfirst' : 'close'}">${esc(here && pending() ? T('Save a backup first') : T('Cancel'))}</button><button type="button" class="btn go" data-act="bkapply">${esc(T('Open the file'))}</button></div>`);
}

/* ---------- small sheets ---------- */
const sheetHead = title => `<div class="sheet-head"><h2>${esc(title)}</h2><button type="button" class="round" data-act="close" aria-label="${esc(T('Close'))}">×</button></div>`;
function sheet(html, how = {}) {
  wrap.innerHTML = `<div class="sheet ${how.cls || 'small'}" role="dialog" aria-modal="true">${html}</div>`; wrap.hidden = false; fill(wrap);
  const f = how.focus === false ? null : wrap.querySelector('input'); if (f) f.focus();
}
function closeSheet() { wrap.hidden = true; wrap.innerHTML = ''; }
// what: 'house' or 'room'. The room goes into the house given, else into the house chosen on the add screen.
function askName(what, house) {
  const manage = S.view === 'houses';
  const into = house || (S.add && S.add.house);
  const tips = what === 'house' ? [T('House'), T('Summer house'), T('Ski cabin'), T('Apartment')] : [T('Living room'), T('Dining room'), T('Bedroom'), T('Study'), T('Kitchen'), T('Hall'), T('Guest room')];
  const taken = (what === 'house' ? H : R.filter(r => r.house === into)).map(x => x.name);
  S.ask = { what, house: into, manage };
  sheet(sheetHead(what === 'house' ? T('Add a house') : T('Add a room'))
    + `<label class="label" for="ask">${esc(what === 'house' ? T('What do you call it?') : T('Which room, in {1}?', houseName(into)))}</label><input class="field" id="ask" autocomplete="off"><p class="msg" id="sheetmsg" role="status"></p>`
    + '<div class="chips">' + tips.filter(t => !taken.includes(t)).map(t => `<button type="button" class="chip" data-act="tip" aria-pressed="false">${esc(t)}</button>`).join('') + '</div>'
    + `<div class="save"><button type="button" class="btn go" data-act="askyes">${esc(T('Add'))}</button></div>`);
}
// the suggested name that stands in the box shows as chosen
function chosenTip() {
  const name = plain(($('#ask') || {}).value).trim();
  wrap.querySelectorAll('[data-act="tip"]').forEach(b => b.setAttribute('aria-pressed', String(plain(b.textContent) === name)));
}
async function askYes() {
  const name = ($('#ask') || {}).value ? $('#ask').value.trim() : '';
  if (!name) { const box = $('#ask'); if (box) { $('#sheetmsg').textContent = T('Type a name first.'); box.focus(); } return; }
  const A = S.add, { what, house, manage } = S.ask; closeSheet();
  try {
    if (manage) {
      const made = what === 'house' ? await CStore.saveHouse({ name }) : await CStore.saveRoom({ house, name });
      await load(); if (what === 'house') S.mh = made.id;
      return render();
    }
    if (what === 'house') { const hs = await CStore.saveHouse({ name }); await load(); A.house = hs.id; A.room = null; render(); return askName('room'); }
    const rm = await CStore.saveRoom({ house: A.house, name }); await load(); A.room = rm.id; keepDraft(A);
    if (A.then === 'save') { A.then = null; return saveWork(); }
  } catch (e) { if (manage) S.note = explain(e); else A.msg = explain(e); }
  render();
}

/* ---------- papers ---------- */
const paperWork = () => S.view === 'work' ? W.find(x => x.id === S.work) : S.add && S.add.w;
async function openPaper(id) {
  keep();
  const w = paperWork(), p = w && (w.papers || []).find(x => x.id === id), u = p && await urlOf(id, true);
  if (!u) return;
  const pdf = u.type === 'application/pdf', name = p.name || T('Paper');
  S.viewing = { work: w.id, paper: id };
  sheet(sheetHead(kindName(p.kind))
    + (pdf ? `<p class="hint">${esc(name)}</p><div class="save two"><a class="btn go" href="${u.url}" target="_blank" rel="noopener">${esc(T('Open the PDF'))}</a><a class="btn" href="${u.url}" download="${esc(name)}">${esc(T('Save a copy'))}</a></div>`
      : `<div class="paper-pic"><img src="${u.url}" alt="${esc(name)}"></div>`)
    + `<p class="quiet"><button type="button" class="textbtn" data-act="paperdrop">${esc(T('Remove this paper'))}</button></p>`, { cls: pdf ? 'small' : 'small paperview' });
}
function askPaperDrop() {
  sheet(sheetHead(T('Remove this paper?')) + `<p class="hint">${esc(T('It is taken off this device. This cannot be undone.'))}</p>`
    + `<div class="save two"><button type="button" class="btn" data-act="paperkeep">${esc(T('Keep it'))}</button><button type="button" class="btn go" data-act="paperdropyes">${esc(T('Remove'))}</button></div>`);
}
async function paperDrop() {
  const v = S.viewing; closeSheet(); if (!v) return;
  try {
    const w = await CStore.removePaper(v.work, v.paper);
    if (S.add && S.add.w && S.add.w.id === w.id) S.add.w = w;
  } catch (e) { S.note = explain(e); }
  await load(); render();
}

const fourAnswers = () => [
  [T('How do I add a work?'), T('Press Add a work, then Take or choose photos. Collected finds the work in your photo and straightens it. Type the artist and the title if you know them, say where it hangs, and press Save this work.')],
  [T('The white line is in the wrong place'), T('Press Fix a corner and drag each dot onto a corner of the work. Or press Use the photo as it is, for a sculpture or a round picture.')],
  [T('Who can see my collection?'), T('Only you. The record is kept on this device. Collected sends nothing anywhere and has no account.')],
  [T('How do I keep it safe?'), T('Press Save a backup, then Save a backup file. Copy that file somewhere that is not this device. Opening the file on a new phone or a computer brings the whole collection back.')]
];
const credit = () => `<p class="credit">${T('Made by {1}', '<a href="https://unfunded.ai/' + (WORDS ? 'es/' : '') + '" target="_blank" rel="noopener">unfunded.ai</a>')}</p>`;
/* The credit link in the app on an iPhone or iPad Home Screen. There the phone shows an outside link in a sheet over the app.
   This hands the link to Safari instead, so the app stays as it was. Everywhere else the link opens a new tab by itself.
   iOS 17.4 and later know the address x-safari-https. If Safari did not come up, the next tap opens the link the old way. */
let creditOldWay = false;
document.addEventListener('click', e => {
  const a = e.target.closest ? e.target.closest('.credit a') : null;
  if (!a || creditOldWay || navigator.standalone !== true || typeof Promise.withResolvers !== 'function') return;
  e.preventDefault();
  let left = false;
  const gone = () => { left = true; };
  const signs = [[document, 'visibilitychange'], [window, 'pagehide'], [window, 'blur']];
  signs.forEach(([on, what]) => on.addEventListener(what, gone));
  setTimeout(() => {
    signs.forEach(([on, what]) => on.removeEventListener(what, gone));
    if (!left && !document.hidden) creditOldWay = true;
  }, 1500);
  location.href = 'x-safari-' + a.href;
}, true);
/* The answers are in collected-help.js. Without that file the four short ones above are shown. */
const helpAnswers = () => { const all = window.COLLECTED_HELP; return all ? all[LANG] || all.en : null; };
const canPutOnDevice = () => !!window.CInstall && (CInstall.inTab() || CInstall.canInstall());
const tie = text => esc(String(text).replace(/ (\S+)$/, '\u00a0$1'));      // so that no word is left alone on the last line
function answer(h) {
  return `<details name="help" data-id="${esc(h.id)}"><summary>${esc(h.q)}</summary><div class="ans">` + (h.a ? `<p>${tie(h.a)}</p>` : '')
    + (h.s ? '<ol>' + h.s.map(x => `<li>${tie(x)}</li>`).join('') + '</ol>' : '') + (h.z ? `<p>${tie(h.z)}</p>` : '')
    + (h.id === 'install' && canPutOnDevice() ? `<button type="button" class="btn go" data-act="install">${esc(CInstall.inTab() ? T('Show me how') : T('Add Collected to this device'))}</button>` : '')
    + '</div></details>';
}
/* A whole question may be typed. The small words are left out, and the answers that hold the most of the other words come
   first. Nothing is found only when no word is anywhere. */
const SMALL = new Set(plain('how do does did i a an the to my mine me is are am be was can could will would should of in on at it its and or but if so for from with without what when where why which who this that these those there here you your have has had not no yes some any get got want need please s t m re ve don doesn isn cant wont el la los las un una de del en y o que como mi mis se lo al con para por es son puedo hago').split(' '));
const ABOUT = new Set(['collection', 'collected', 'app', 'coleccion']);
const SMALL_ES = new Set(plain('coleccion collected app aplicacion como que cual donde cuando quien quienes hago hacer puede quiero tengo hay mi mis tu tus su sus le les este esta esto estos estas ese esa eso muy mas pero porque sobre entre ya no si').split(' '));
function answerList(q) {
  const typed = plain(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean), words = [...new Set(typed.filter(x => !SMALL.has(x) && !(WORDS && SMALL_ES.has(x))))];
  let found = helpAnswers(), ranked = false;
  const about = words.filter(x => !ABOUT.has(x)); if (about.length) words.splice(0, words.length, ...about);     // every answer is about the collection
  if (words.length) {
    const has = (text, x) => text.includes(x) || (x.length > 3 && x.endsWith('s') && text.includes(x.slice(0, -1)));
    found = found.map((h, at) => {
      const all = plain([h.q, h.a, (h.s || []).join(' '), h.z, h.k].join(' ')), count = text => words.filter(x => has(plain(text), x)).length;
      return { h, at, n: count(all), q: count(h.q), k: count(h.k || '') };
    }).filter(x => x.n).sort((a, b) => b.n - a.n || b.q - a.q || b.k - a.k || a.at - b.at).map(x => x.h);
    ranked = words.length > 1;
  }
  if (!found.length) return `<p class="none" role="status">${esc(T('Nothing found. Try another word.'))}</p>`;
  if (ranked) return `<section><div class="qa">${found.map(answer).join('')}</div></section>`;      // best first, not by kind
  return [['how', T('How to')], ['fix', T('When something goes wrong')]].map(([g, title]) => {
    const list = found.filter(h => h.g === g);
    return list.length ? `<section><h3>${esc(title)}</h3><div class="qa">${list.map(answer).join('')}</div></section>` : '';
  }).join('');
}
function help() {
  if (!helpAnswers()) return sheet(sheetHead(T('Help')) + credit() + HELP.map(q => `<section><h3>${esc(q[0])}</h3><p class="hint">${esc(q[1])}</p></section>`).join(''));
  sheet(sheetHead(T('Help')) + credit()
    + `<input type="search" class="field" id="helpq" placeholder="${esc(T('Search the help'))}" aria-label="${esc(T('Search the help'))}" autocomplete="off" enterkeyhint="search">`
    + `<div id="answers">${answerList('')}</div>`, { cls: 'help', focus: false });
}
// one answer open at a time, also where the device does not do that by itself
wrap.addEventListener('toggle', e => {
  if (e.target.tagName === 'DETAILS' && e.target.open) wrap.querySelectorAll('details[open]').forEach(d => { if (d !== e.target) d.open = false; });
}, true);
async function putOnDevice() {
  if (CInstall.canInstall()) { if (await CInstall.install()) closeSheet(); return; }
  // on an iPhone or iPad the steps are shown by the Home Screen part of the app
  closeSheet();
  const how = document.querySelector('#cinstall [data-ci="how"]'); if (how) how.click(); else window.scrollTo(0, 0);
}

/* ---------- the same collection in two windows ---------- */
const twin = document.createElement('div'); twin.className = 'twin'; twin.setAttribute('role', 'status'); twin.hidden = true;
app.parentNode.insertBefore(twin, app);
const twinLine = () => { twin.innerHTML = `<p>${esc(T('Collected is also open in another window, and something was saved there.'))} <button type="button" class="textbtn" data-act="twinok">${esc(T('OK'))}</button></p>`; };
async function otherWindowWrote() {
  twinLine(); twin.hidden = false;
  await load();
  // what is on the screen is brought up to date, but never a screen where something is being typed or dragged
  if (wrap.hidden && ['collection', 'houses', 'work', 'paper', 'backup'].includes(S.view) && !['search', 'pp-q', 'pp-name'].includes(document.activeElement.id)) render();
}

/* ---------- drawing and taps ---------- */
let shown = '';
function render() {
  const v = S.view;
  if (!holding) app.style.minHeight = '';           // only a choice on the same screen holds it tall
  app.innerHTML = v === 'add' ? vAdd() : v === 'fix' ? vFix() : v === 'work' ? vWork() : v === 'backup' ? vBackup() : v === 'paper' ? vPaper() : v === 'houses' ? vHouses() : vCollection();
  fill(app); if (v === 'fix') placeDots(); if (v === 'paper') paperShown();
  if (shown !== v + (S.work || '')) { shown = v + (S.work || ''); window.scrollTo(0, 0); }
}
async function go(view) {
  keep(); if (S.view === 'add') keepDraft(); closeSheet(); if (view !== 'add' || !S.add) S.note = S.view === view ? S.note : ''; S.undo = null;
  if (view === 'add' && S.add && S.add.edit) S.add = null;
  if (view === 'backup' && (!S.bk || S.bk.step !== 'check')) S.bk = null;
  dropPaper();
  if (view === 'paper') Object.assign(S.pp, { part: 'ins', q: '', page: 1 });       // the tab opens on the insurance list
  S.view = view; render();
}
const acts = {
  house: el => { S.house = el.dataset.id; S.open = undefined; render(); },
  fold: el => { S.open = S.open === el.dataset.id || (S.open === undefined && el.getAttribute('aria-expanded') === 'true') ? null : el.dataset.id; render(); },
  open: el => { S.work = el.dataset.id; S.wall = false; S.extra = false; S.note = ''; S.view = 'work'; render(); },
  leftfold: () => { S.gone = !S.gone; render(); },
  extra: el => { S.extra = !S.extra; el.setAttribute('aria-expanded', S.extra); el.nextElementSibling.classList.toggle('shown', S.extra); },
  part: el => { S.part = el.dataset.v; el.parentNode.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === el))); app.querySelectorAll('[data-part]').forEach(p => { p.hidden = p.dataset.part !== S.part; }); },
  manage: () => { S.mh = S.house !== 'all' && H.some(x => x.id === S.house) ? S.house : S.mh; S.note = ''; S.view = 'houses'; render(); },
  managehouse: el => { S.mh = el.dataset.id; S.note = ''; render(); },
  newhouse: () => askName('house'),
  newroom: () => askName('room', (H.find(x => x.id === S.mh) || H[0]).id),
  edit: el => editSheet(el.dataset.kind, el.dataset.id),
  up: () => reorder(-1), down: () => reorder(1),
  renameyes: async () => { try { await renameNow(); closeSheet(); render(); } catch (e) { $('#sheetmsg').textContent = explain(e); } },
  drop: askDrop, dropyes: dropYes,
  twinok: () => { twin.hidden = true; },
  side: el => { S.wall = !!el.dataset.v; render(); },
  pick: () => { S.again = null; $('#photofile').click(); },
  again: () => { keep(); S.again = S.add; $('#photofile').click(); },
  finish: el => {                                   // the one still open is gone back to exactly as it stands
    const house = el.dataset.house, open = isDraft(S.add) && (!house || S.add.house === house), w = !open && nextDraft(house);
    if (!open && !w) return;
    dropPaper(); if (!open) S.add = begin({ w }); S.note = ''; S.view = 'add'; render(); if (!open) showFound(S.add);
  },
  later: finishLater, draftremove: askDraftRemove, draftremoveyes: draftRemove,
  fix: async () => { keep(); const p = await CStore.picture(S.add.w.wall), c = S.add.w.corners; S.fix = { w: p.width, h: p.height, c: (c && c.length === 4 ? c : [[.1, .1], [.9, .1], [.9, .9], [.1, .9]].map(q => ({ x: q[0] * p.width, y: q[1] * p.height }))).map(q => ({ x: q.x, y: q.y })) }; S.fix.at = S.fix.c.map(q => ({ x: q.x, y: q.y })); S.view = 'fix'; render(); },
  fixback: () => { S.fix.c = S.fix.at.map(q => ({ x: q.x, y: q.y })); placeDots(); },
  fixno: () => { S.fix = null; S.view = 'add'; render(); },
  fixyes: () => { if (!possible(S.fix)) { S.fix.refused = true; $('#fixhint').textContent = FIX_HINT(S.fix); return; } const c = S.fix.c; S.fix = null; S.view = 'add'; picture(S.add, { corners: c }, T('Straightening…')); },
  frame: () => picture(S.add, { frameOut: !S.add.w.frameOut }, T('Looking again…')),
  asitis: () => picture(S.add, S.add.w.asItIs ? {} : { asItIs: true }, S.add.w.asItIs ? T('Looking again…') : T('One moment…')),
  more: () => { keep(); S.more = !S.more; render(); },
  unit: el => { keep(); S.add.f.unit = el.dataset.v; keepDraft(); render(); },
  pickhouse: el => { keep(); const A = S.add; A.house = el.dataset.id; A.room = (R.find(r => r.house === A.house) || {}).id || null; render(); keepDraft(); },
  addhouse: () => { keep(); askName('house'); },
  tip: el => { const f = $('#ask'); f.value = el.textContent; chosenTip(); $('#sheetmsg').textContent = ''; f.focus(); },
  askyes: askYes, close: closeSheet, save: saveWork,
  addpaper: () => { keep(); $('#paperfile').click(); },
  paper: el => openPaper(el.dataset.id), paperdrop: askPaperDrop, paperdropyes: paperDrop,
  paperkeep: () => openPaper(S.viewing.paper),
  kind: async el => {
    const A = S.paperFor, p = S.paper; closeSheet(); if (!p) return;
    try { const w = await CStore.saveWork({ id: A.id }, { papers: [{ blob: p.blob, kind: el.dataset.v, name: p.name }] }); if (S.add && S.add.w.id === w.id) S.add.w = w; } catch (e) { S.note = explain(e); }
    S.paper = null; await load(); render();
  },
  change: () => { const w = W.find(x => x.id === S.work); S.add = begin({ w, edit: true }); S.more = true; S.note = ''; S.view = 'add'; render(); showFound(S.add); },
  move: () => {
    const w = W.find(x => x.id === S.work);
    sheet(sheetHead(T('Move this work')) + H.map(hs => {
      const rs = R.filter(r => r.house === hs.id); return rs.length ? `<p class="label">${esc(hs.name)}</p><div class="chips">` + rs.map(r => `<button type="button" class="chip" data-act="moveto" data-id="${r.id}" aria-pressed="${r.id === w.room}">${esc(r.name)}</button>`).join('') + '</div>' : '';
    }).join(''));
  },
  moveto: async el => {
    const w = W.find(x => x.id === S.work), rm = R.find(r => r.id === el.dataset.id); closeSheet(); if (!rm || rm.id === w.room) return;
    try { await CStore.saveWork({ id: w.id, house: rm.house, room: rm.id }); S.undo = { id: w.id, house: w.house, room: w.room }; await load(); S.note = T('Moved to {1}.', place(W.find(x => x.id === w.id))); } catch (e) { S.note = explain(e); }
    render();
  },
  undo: async () => { const u = S.undo; S.undo = null; if (!u) return; try { await CStore.saveWork(u); await load(); S.note = T('Put back.'); } catch (e) { S.note = explain(e); } render(); },
  remove: () => { const w = W.find(x => x.id === S.work); sheet(sheetHead(T('Remove this work?')) + `<p class="hint">${esc(T('{1}, its pictures and its papers are taken off this device. This cannot be undone.', titleOf(w)) + (S.meta.lastBackupAt && w.changed <= S.meta.lastBackupAt ? '' : ' ' + T('It is not in a backup file yet.')))}</p><div class="save two"><button type="button" class="btn" data-act="close">${esc(T('Keep it'))}</button><button type="button" class="btn go" data-act="removeyes">${esc(T('Remove'))}</button></div>`); },
  removeyes: async () => { closeSheet(); try { await CStore.removeWork(S.work); S.note = T('Removed.'); } catch (e) { S.note = explain(e); } await load(); S.work = null; S.view = 'collection'; render(); },
  onpaper: el => { Object.assign(S.pp, { part: el.dataset.v, page: 1 }); render(); },
  paperhouse: el => { Object.assign(S.pp, { house: el.dataset.id, page: 1 }); render(); },
  walls: () => { const P = S.pp; if (P.part === 'book') P.bookWalls[P.bookV] = !P.bookWalls[P.bookV]; else P.walls = !P.walls; P.page = 1; render(); },
  version: el => { S.pp[S.pp.part === 'one' ? 'oneV' : 'bookV'] = el.dataset.v; S.pp.page = 1; const top = $('#picks') ? $('#picks').scrollTop : 0; render(); if ($('#picks')) $('#picks').scrollTop = top; },
  papersize: el => { remember('paperSize', el.dataset.v); el.parentNode.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === el))); S.pp.page = 1; freshPaper(); },
  pickwork: el => { Object.assign(S.pp, { work: el.dataset.id, page: 1 }); app.querySelectorAll('.pick-row').forEach(b => b.setAttribute('aria-pressed', String(b === el))); freshPaper(); },
  onesheet: () => { dropPaper(); Object.assign(S.pp, { part: 'one', work: S.work, q: '', page: 1 }); S.note = ''; S.undo = null; S.view = 'paper'; render(); const on = $('.pick-row[aria-pressed="true"]'); if (on) $('#picks').scrollTop = on.offsetTop; },
  pageback: () => { S.pp.page--; showPage(); }, pagenext: () => { S.pp.page++; showPage(); },
  pdfsave: pdfSave, pdfprint: pdfPrint,
  elsewhere, savepicture: savePicture, install: putOnDevice,
  bksave: bkSave, bkopen: () => { S.bkmode = 'open'; $('#backupfile').click(); }, bkcheck: () => { S.bkmode = 'check'; $('#backupfile').click(); },
  bkdone: () => { S.bk = null; render(); },
  bkfirst: () => { closeSheet(); S.incoming = null; bkSave(); },
  bkapply: async () => { const r = S.incoming; closeSheet(); if (!r) return; S.bk = { msg: T('Reading the file…'), busy: true }; render();   // every picture is copied out of the file, which takes a moment
    try { await during(async () => { await painted(); await r.apply(); }); urls.clear(); S.add = null; await load(); S.bk = { msg: T('Opened. This device now holds {1}.', nWorks(r.works)) };
  } catch (e) { S.bk = { msg: explain(e), bad: true }; } S.incoming = null; render(); }
};
/* A choice that draws part of the screen again leaves the page where it was: the button that was tapped stays under the
   finger. The screen is held tall enough for that, also while its pages are still being made. */
const STAYS = ['part', 'unit', 'pickhouse', 'onpaper', 'paperhouse', 'walls', 'version', 'papersize'];
let holding = false;
function holdStill(el, act) {
  const d = el.dataset, same = `[data-act="${d.act}"]` + (d.v != null ? `[data-v="${d.v}"]` : '') + (d.id != null ? `[data-id="${d.id}"]` : '');
  const top = el.getBoundingClientRect().top;
  app.style.minHeight = app.offsetHeight + 'px';
  holding = true; act(); holding = false;
  const now = app.querySelector(same), want = Math.max(0, window.scrollY + (now ? now.getBoundingClientRect().top - top : 0));
  app.style.minHeight = Math.ceil(want + window.innerHeight - (app.getBoundingClientRect().top + window.scrollY)) + 'px';
  window.scrollTo(0, want);
}
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) return void go(g.dataset.go);
  const a = e.target.closest('[data-act]'); if (a && !a.disabled && acts[a.dataset.act]) return void (STAYS.includes(a.dataset.act) ? holdStill(a, () => acts[a.dataset.act](a, e)) : acts[a.dataset.act](a, e));
  if (e.target === wrap) closeSheet();
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'pp-name') return void rememberNow();
  if (t.id === 'photofile') { const fs = [...t.files]; t.value = ''; return void addPhotos(fs); }
  if (t.id === 'backupfile') { const f = t.files[0]; t.value = ''; return void (f && bkFile(f)); }
  if (t.id === 'paperfile') {
    const f = t.files[0]; t.value = ''; if (!f) return;
    return void during(() => CPic.paper(f)).then(p => { S.paper = p; S.paperFor = paperWork();
      sheet(sheetHead(T('What kind of paper?')) + '<div class="chips">' + KINDS.map(k => `<button type="button" class="chip" data-act="kind" data-v="${k[0]}">${esc(k[1])}</button>`).join('') + '</div>');
    }).catch(err => { S.note = err && err.code === 'TOO_BIG' ? T('That PDF is over 15 MB, which is too big to keep here.') : err && err.code === 'NOT_A_PAPER' ? T('A paper can be a photo or a PDF.') : explain(err); render(); });
  }
  if (t.id === 'f-room') { if (t.value === '+') { keep(); askName('room'); } else { S.add.room = t.value; keepDraft(); } return; }
  if (t.id === 'f-status') $('#left-facts').hidden = !t.value;
  const sum = t.dataset && AMOUNTS.find(a => a.includes(t.dataset.f));
  if (sum && S.add && S.add.f) { keep(); tidyAmount(S.add, ...sum); }
  if (t.dataset && t.dataset.f) { notSaved(S.add); keepDraft(); }
  if (t.id === 'f-newhouse' || t.id === 'f-newroom') keepDraft();
});
document.addEventListener('input', e => {
  if (e.target.id === 'search') search();
  if (e.target.id === 'pp-name') { remember('paperName', e.target.value); freshPaper(700); }
  const sum = e.target.dataset && AMOUNTS.find(a => a[0] === e.target.dataset.f), line = sum && $('#bad-' + sum[0]);
  if (sum) numbersOnly(e.target, sum[1]);
  if ((e.target.dataset && e.target.dataset.f) || e.target.id === 'f-newhouse' || e.target.id === 'f-newroom') keepDraftSoon();
  if (sum) notSaved(S.add);
  // the line about a sum stays until what is in the box is a sum
  if (line && line.textContent) {
    const pick = app.querySelector(`select[data-f="${sum[1]}"]`);
    if (cleanAmount(e.target.value, (pick && pick.value) || (S.add && S.add.cur))) { line.textContent = ''; if (S.add && S.add.bad) S.add.bad[sum[0]] = false; }
  }
  if (e.target.id === 'helpq') $('#answers').innerHTML = answerList(e.target.value);
  if (e.target.id === 'ask') { chosenTip(); $('#sheetmsg').textContent = ''; }
  if (e.target.id === 'pp-q') { S.pp.q = e.target.value; const list = $('#picks'); list.innerHTML = pickList(); list.scrollTop = 0; fill(list); $('.pick-count').textContent = nWorks(sheetWorks().length); }
});
// also when the box is left with nothing changed since it was entered
document.addEventListener('focusout', e => {
  const sum = e.target.dataset && AMOUNTS.find(a => a[0] === e.target.dataset.f);
  if (sum && S.add && S.add.f) { dropSeen(e.target); sayWrong(S.add, ...sum); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !wrap.hidden) closeSheet(); if (e.key === 'Enter' && e.target.id === 'ask') askYes(); if (e.key === 'Enter' && e.target.id === 'rename') acts.renameyes(); });
$('#home').addEventListener('click', () => { S.q = ''; go('collection'); });

/* ---------- ENG / ESP ---------- */
function relabel() {
  KINDS = [['receipt', T('Receipt')], ['certificate', T('Certificate')], ['appraisal', T('Appraisal')], ['back', T('Back of the work')], ['other', T('Other paper')]];
  GONE = { sold: T('Sold'), given: T('Given away'), lent: T('Lent out') };     // what became of a work that left. It is kept and marked
  PARTS = [['work', T('The work')], ['money', T('Money')], ['history', T('History and notes')], ['papers', T('Papers')]];
  PARTS_ON_PAPER = [['ins', T('Insurance list')], ['book', T('The book')], ['one', T('One work')]];
  SIZES = [['a4', 'A4'], ['letter', T('US Letter')]];
  HELP = fourAnswers();
  $('#home').setAttribute('aria-label', T('Collected, to the collection'));
  $('#helpbtn').setAttribute('aria-label', T('Help'));
  $('#langsw').setAttribute('aria-label', T('Language'));
  document.querySelectorAll('#langsw button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === LANG)));
}
relabel();
function changeLang(l) {                              // the screen is drawn again in the other language. What was typed stays as typed
  if (l === LANG || (S.add && (S.add.working || S.add.busy)) || (S.bk && S.bk.busy)) return;
  keep();
  // a house and room name still as offered follows the language: it is offered again in the new one
  if (S.add) { if (S.add.newHouse === T('House')) S.add.newHouse = null; if (S.add.newRoom === T('Living room')) S.add.newRoom = null; }
  try { localStorage.setItem(KEY, JSON.stringify({ lang: l })); } catch (e) { /* chosen for this visit */ }
  dropPaper(); useWords(l); relabel();
  S.note = ''; S.undo = null; if (!twin.hidden) twinLine();
  if (S.add) S.add.msg = '';
  if (S.bk) S.bk = S.bk.step === 'check' ? { step: 'check', name: S.bk.name, bytes: S.bk.bytes } : null;
  // on Add a work the old fields are cleared first, or render would read the offered names back from them
  app.innerHTML = '';
  render();
  window.dispatchEvent(new Event('collectedlang'));    // the Home Screen part draws its own words again
}
window.CLang = Object.freeze({ T });
$('#langsw').addEventListener('click', e => { const b = e.target.closest('button[data-lang]'); if (b) changeLang(b.dataset.lang); });
$('#helpbtn').addEventListener('click', help);

CStore.open().then(load).then(takeOverOld).then(async () => {
  S.lastHouse = S.meta.lastHouse; S.lastRoom = S.meta.lastRoom;
  CStore.onChange(ev => { if (ev.source === 'other') otherWindowWrote(); });
  render();
}).catch(e => { app.innerHTML = `<div class="empty"><h1 class="big">${esc(T('Collected'))}</h1><p class="sub">${esc(explain(e))}</p></div>`; });
})();
