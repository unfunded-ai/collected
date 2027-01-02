/* Collected · the Home Screen, the Dock and working with no internet.
   On an iPhone or iPad a browser can clear what a page has saved; an icon on the Home Screen keeps it. So in a browser tab
   there the app opens on one screen that asks for that, with the steps for the browser in use, and afterwards a single line
   stays above the app. Safari on a Mac gets one line about the Dock. Everywhere else nothing is shown.
   Everything is drawn into the element "cinstall", outside the app's own screens. */
'use strict';
(() => {
const ua = navigator.userAgent || '';
const IPAD = /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IOS = IPAD || /iPhone|iPod/.test(ua);
// The words go through the app's table (collected-es.js). {1} stands for an icon or a name.
const T = (s, ...v) => window.CLang ? window.CLang.T(s, ...v) : v.reduce((t, x, i) => t.split('{' + (i + 1) + '}').join(x), s);
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const inTab = () => IOS && !standalone();             // a browser tab on an iPhone or iPad
const MAC_SAFARI = !IOS && /Macintosh/.test(ua) && /Version\/\d/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(ua);

/* ---------- Chrome and Edge can install by themselves: the offer is held until it is asked for ---------- */
let offer = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; });
addEventListener('appinstalled', () => { offer = null; });
const canInstall = () => !!offer && !standalone();
async function install() {                            // true when the person said yes
  if (!canInstall()) return false;
  const o = offer; offer = null;
  o.prompt();
  const choice = await o.userChoice;
  return !!choice && choice.outcome === 'accepted';
}
window.CInstall = Object.freeze({ standalone, inTab, canInstall, install });

/* ---------- working with no internet ---------- */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}

/* ---------- the first screen and the line ---------- */
const box = document.getElementById('cinstall');

/* ---------- the original, after its works were copied to Collected's own address (www/collected/install) ----------
   The two keep separate records from then on, so the original says where new works belong, also when it is opened from its icon. */
let moved = false;
try { moved = location.origin === 'https://unfunded.ai' && localStorage.getItem('collected.copied') === '1'; } catch (e) { /* no note */ }
if (box && moved && !IOS) {
  const say = () => {
    box.innerHTML = '<p class="ci-line" role="status">' + T('Your works were copied to the new Collected. Add new ones there.')
      + ' <a class="textbtn" href="https://collected.unfunded.ai/collected/Collected" target="_blank" rel="noopener">' + T('Open the new Collected') + '</a></p>';
    box.hidden = false;
  };
  say();
  addEventListener('collectedlang', say);
  return;
}
if (!box || standalone() || !(IOS || MAC_SAFARI)) return;

// Which browser on the iPhone or iPad. Browsers inside other apps and the lesser known ones are "other".
const KIND = /CriOS/.test(ua) ? 'chrome' : /FxiOS/.test(ua) ? 'firefox'
  : /EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\/|Instagram|FBAN|FBAV|FB_IAB|Line\/|Snapchat|LinkedInApp|Twitter|MicroMessenger|BytedanceWebview|Pinterest/.test(ua) ? 'other'
  : /Version\/\d/.test(ua) && /Safari\//.test(ua) ? 'safari' : 'other';
// Safari before version 27 on an iPhone has three dots next to the address; from 27 on it has three lines at its left.
const OLD_SAFARI = +((/Version\/(\d+)/.exec(ua) || [])[1] || 99) < 27;

// the name of the app the page is open in, when it can be told
const APP = { safari: 'Safari', chrome: 'Chrome', firefox: 'Firefox' }[KIND] || '';

const icon = body => `<span class="ci-key" aria-hidden="true"><svg viewBox="0 0 24 24">${body}</svg></span>`;
const SHARE = icon('<path d="M12 3v12M8 7l4-4 4 4M8 10H6v10h12V10h-2"/>');
const LINES = icon('<path d="M5 7h14M5 12h14M5 17h14"/>');
const DOTS = icon('<path class="ci-dots" d="M6 12h.01M12 12h.01M18 12h.01"/>');
const MORE = icon('<path d="M6 9l6 6 6-6"/>');

function steps() {
  const view = T('Tap {1} <b>View More</b>, the round button at the end of the row.<small>Not there? Scroll down.</small>', MORE);
  const add = T('Tap <b>Add to Home Screen</b>, then <b>Add</b>.');
  let first;
  if (KIND === 'safari') {
    if (IPAD) first = T('Tap {1} <b>Share</b> at the top of the screen.', SHARE);
    else first = (OLD_SAFARI ? T('Tap the three dots {1} next to the address, then <b>Share</b>.', DOTS) : T('Tap the three lines {1} at the left of the address, then <b>Share</b>.', LINES))
      + T('<small>You see {1} already? Tap that.</small>', SHARE);
  } else first = IPAD ? T('Tap {1} <b>Share</b> at the top of the screen.', SHARE) : T('Tap {1} <b>Share</b> at the left of the address.<small>Not the three dots on the right.</small>', SHARE);
  return [first, view, add];
}
const list = items => '<ol class="ci-steps">' + items.map(s => `<li><span>${s}</span></li>`).join('') + '</ol>';
const address = () => location.origin + location.pathname;

let saved = 0, looked = false, first = false;
try { looked = sessionStorage.getItem('collected-looked') === '1'; } catch (e) { /* the screen shows again */ }

function firstScreen() {
  const works = saved ? '<p class="ci-saved">' + T('What you saved here does not move by itself. <button type="button" class="textbtn" data-ci="look" data-go="backup">Save a backup file</button> first, then open it in Collected on your Home Screen.') + '</p>' : '';
  const how = KIND === 'other'
    ? `<div class="ci-card"><p class="ci-lead">${T('First open this page in Safari.')}</p><p class="ci-text">${T('Copy the address, open Safari, and paste it at the top.')}</p><button type="button" class="btn go" data-ci="copy">${T('Copy the address')}</button><p class="ci-address" role="status"></p></div>`
    : `<div class="ci-card">${list(steps())}<p class="ci-after">${T('Then open Collected from its new icon.')}</p></div>`;
  return `<div class="ci-first${KIND === 'other' ? ' other' : ''}">` + '<img class="ci-icon" src="icon-180.png" alt="" width="52" height="52"><h1>' + T('Put Collected on your Home Screen') + '</h1>'
    + `<p class="ci-why">${T('{1} can clear what Collected has saved if it is not opened for a while. On your Home Screen your record is kept.', APP || T('Your phone'))}</p>`
    + works + how
    + `<p class="ci-look"><button type="button" class="btn" data-ci="look">${looked ? T('Back to Collected') : T('Look around first')}</button></p></div>`;
}
function line() {
  let text;
  if (MAC_SAFARI) text = saved
    ? T('<span class="ci-keep"><button type="button" class="textbtn" data-go="backup">Save a backup file</button>,</span> then choose File, Add to Dock, and open that file there.')
    : T('Choose File, then Add to Dock, to keep Collected like an app. Keep a backup file too.');
  else {
    const open = APP ? T('Collected is open in {1}.', APP) : T('Collected is not on your Home\u00a0Screen yet.');
    text = saved
    ? open + T(' <span class="ci-keep"><button type="button" class="textbtn" data-go="backup">Save a backup file</button>,</span> then open it in Collected on your Home\u00a0Screen. <button type="button" class="textbtn" data-ci="how">Show me how</button>')
    : open + (APP ? T(' Put it on your Home\u00a0Screen') : T(' Put it there')) + T(' to keep your record safe. <button type="button" class="textbtn" data-ci="how">Show me how</button>');
  }
  return `<p class="ci-line">${text}</p>`;
}
function draw() {
  first = inTab() && !looked;
  document.body.classList.toggle('ci-asking', first);    // the app's screens wait behind the first screen
  box.innerHTML = first ? firstScreen() : line();
  box.hidden = false;
}
function look() {
  looked = true;
  try { sessionStorage.setItem('collected-looked', '1'); } catch (e) { /* fine */ }
  draw(); scrollTo(0, 0);
}
box.addEventListener('click', e => {
  const b = e.target.closest('[data-ci]');
  if (!b) return;
  if (b.dataset.ci === 'look') look();
  else if (b.dataset.ci === 'how') { first = true; document.body.classList.add('ci-asking'); box.innerHTML = firstScreen(); scrollTo(0, 0); }
  else if (b.dataset.ci === 'copy') {
    const out = box.querySelector('.ci-address');
    const show = () => { out.textContent = address(); };
    try { navigator.clipboard.writeText(address()).then(() => { out.textContent = T('Copied. Now open Safari and paste it at the top.'); }, show); }
    catch (x) { show(); }
  }
});
const home = document.getElementById('home');
if (home) home.addEventListener('click', () => { if (first) look(); });

draw();
addEventListener('collectedlang', () => { if (first) box.innerHTML = firstScreen(); else draw(); });
// The words change once something is saved in this tab.
const count = () => CStore.works().then(w => {
  const n = w.length;
  if (!!n !== !!saved) { saved = n; if (first) box.innerHTML = firstScreen(); else draw(); }
}).catch(() => {});
if (window.CStore) { CStore.onChange(count); CStore.open().then(count).catch(() => {}); }
})();
