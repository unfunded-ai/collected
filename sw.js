/* Collected keeps its own files, so it opens and works with no internet. The record itself is not here: it is in the
   database on the device.
   TWO RULES: a file that is added to the app is added to the list below, and the number in "revision" goes up with
   every change to any file of the app, so that installed copies fetch the new files. */
'use strict';
const revision = 'collected-7';
const scope = self.registration.scope;
const url = path => new URL(path, scope).href;
const launch = url('Collected.html');
const assets = new Set(['Collected.html', 'collected.css', 'collected-install.css', 'squared.js', 'collected-store.js', 'collected-pictures.js',
  'collected-backup.js', 'collected-app.js', 'collected-help.js', 'collected-help-es.js', 'collected-es.js', 'collected-paper.js', 'jspdf.umd.min.js', 'collected-install.js', 'manifest.webmanifest',
  'collected-logo.svg', 'collected-icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'].map(url));
// The addresses that open the app. The site serves Collected.html without its ending, and the folder itself counts too.
const doors = new Set([launch, url('Collected'), url('./')]);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(revision).then(cache => Promise.all(Array.from(assets, async href => {
    let answer = await fetch(new Request(href, { cache: 'reload' }));
    if (!answer.ok) throw new Error('missing: ' + href);
    // an answer that came through a forward cannot be used to open a page, so it is kept as a plain answer
    if (answer.redirected) answer = new Response(await answer.blob(), { status: 200, headers: answer.headers });
    await cache.put(href, answer);
  }))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith('collected-') && n !== revision).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});
// The internet first, so what is shown is always current; the kept copy when there is no internet.
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const u = new URL(request.url); u.search = ''; u.hash = '';
  const href = u.href;
  const kept = request.mode === 'navigate' && doors.has(href) ? launch : assets.has(href) ? href : null;
  if (kept) event.respondWith(fetch(request).catch(() => caches.match(kept, { cacheName: revision })));
});
