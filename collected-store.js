/* Collected · the record store.
 * One IndexedDB database holds the whole collection on this device. Every read and every write goes through this
 * file, so that the backup can walk everything. Nothing is sent anywhere.
 *
 * Rules that keep records safe:
 * - One change = one transaction. It happens completely or not at all.
 * - Inside a transaction, only IndexedDB requests are awaited (anything else would end the transaction early).
 * - Every rejection is an Error with .code: 'FULL', 'PRIVATE', 'HAS_WORKS' or 'OTHER'.
 */
(function () {
  'use strict';

  const DB_NAME = 'unfunded-collected';
  const VERSION = 1;
  const STORES = ['houses', 'rooms', 'works', 'pictures', 'papers', 'meta'];
  const SLOTS = ['picture', 'wall', 'small'];
  const META = {
    lastBackupAt: null, changesSinceBackup: 0, lastChangeAt: null,
    lastHouse: null, lastRoom: null, firstChangeAt: null,
    paperSize: null, paperName: null
  };
  const ID = /^[a-z2-7]{16}$/;

  let opening = null;
  const listeners = new Set();
  let channel = null;

  /* ---------- errors ---------- */
  function fail(code, message, cause) {
    const e = new Error(message || code);
    e.code = code;
    if (cause) e.cause = cause;
    return e;
  }
  function known(error) {
    if (error && ['FULL', 'PRIVATE', 'HAS_WORKS', 'OTHER'].includes(error.code)) return error;
    const name = error && error.name;
    const code = name === 'QuotaExceededError' ? 'FULL' : 'OTHER';
    return fail(code, (error && error.message) || String(name || error), error);
  }

  /* ---------- telling the screens ---------- */
  function tell(source) {
    listeners.forEach(fn => { try { fn({ source }); } catch (e) { setTimeout(() => { throw e; }); } });
  }
  try {
    channel = new BroadcastChannel(DB_NAME);
    channel.onmessage = () => tell('other');
  } catch (e) { channel = null; }
  function wrote() {
    tell('here');
    try { if (channel) channel.postMessage({ at: Date.now() }); } catch (e) { /* the write itself is done */ }
  }

  /* ---------- opening ---------- */
  function connect() {
    if (opening) return opening;
    const attempt = new Promise((resolve, reject) => {
      let request;
      try { request = indexedDB.open(DB_NAME, VERSION); }
      catch (e) { reject(fail('PRIVATE', 'Storage is not available', e)); return; }
      request.onupgradeneeded = () => {
        const db = request.result;
        STORES.forEach(name => {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: name === 'meta' ? 'key' : 'id' });
        });
      };
      request.onsuccess = () => {
        const db = request.result;
        const forget = () => { if (opening === attempt) opening = null; };
        db.onversionchange = () => { db.close(); forget(); };
        db.onclose = forget;
        resolve(db);
      };
      request.onerror = event => {
        if (event && event.preventDefault) event.preventDefault();
        const name = request.error && request.error.name;
        const code = name === 'QuotaExceededError' ? 'FULL' : name === 'VersionError' ? 'OTHER' : 'PRIVATE';
        reject(fail(code, 'Storage could not be opened', request.error));
      };
    });
    opening = attempt;
    attempt.catch(() => { if (opening === attempt) opening = null; });
    return attempt;
  }

  /* ---------- transactions ---------- */
  const ask = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  /* body(stores, tx) may await IndexedDB requests only. Resolves with what body returns, after the commit. */
  async function run(names, mode, body) {
    let tx;
    try {
      let db = await connect();
      try { tx = db.transaction(names, mode); }
      catch (e) {
        if (e.name !== 'InvalidStateError') throw e;
        opening = null;                       // the browser closed the connection behind our back: open once more
        db = await connect();
        tx = db.transaction(names, mode);
      }
    } catch (e) { throw known(e); }

    let requestError = null;
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = event => { requestError = requestError || (event.target && event.target.error); };
      tx.onabort = () => reject(tx.error || requestError || new Error('The write was stopped'));
    });
    done.catch(() => {});
    let result;
    try {
      const stores = {};
      names.forEach(n => { stores[n] = tx.objectStore(n); });
      result = await body(stores, tx);
    } catch (error) {
      try { tx.abort(); } catch (e) { /* already ended */ }
      try { await done; } catch (e) { /* the first error is the one to report */ }
      const cause = tx.error && tx.error.name === 'QuotaExceededError' ? tx.error : error;
      throw known(cause);
    }
    try { await done; } catch (e) { throw known(e); }
    return result;
  }

  /* ---------- small helpers ---------- */
  function newId() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    let id = '';
    for (let i = 0; i < 16; i++) id += 'abcdefghijklmnopqrstuvwxyz234567'[bytes[i] & 31];
    return id;
  }
  const now = () => new Date().toISOString();
  const byOrder = (a, b) => (a.order - b.order) || String(a.id).localeCompare(String(b.id));
  const same = (a, b) => String(a ?? '') === String(b ?? '');
  const isBlob = b => typeof Blob !== 'undefined' && b instanceof Blob;

  async function readMeta(store) {
    const rows = await ask(store.getAll());
    const meta = Object.assign({ version: VERSION }, META);
    rows.forEach(r => { if (r.key in META) meta[r.key] = r.value; });
    return meta;
  }
  /* Called inside every transaction that changes a record. 'writes' only ever goes up (the backup uses it). */
  async function changed(store, at, patch) {
    const [count, first, writes] = await Promise.all(
      ['changesSinceBackup', 'firstChangeAt', 'writes'].map(k => ask(store.get(k))));
    const values = Object.assign({
      lastChangeAt: at,
      changesSinceBackup: ((count && count.value) || 0) + 1,
      writes: ((writes && writes.value) || 0) + 1
    }, patch);
    if (!first || !first.value) values.firstChangeAt = at;
    Object.keys(values).forEach(key => store.put({ key, value: values[key] }));
  }

  /* ---------- houses and rooms ---------- */
  async function houses() {
    return run(['houses'], 'readonly', async s => (await ask(s.houses.getAll())).sort(byOrder));
  }
  async function rooms(houseId) {
    return run(['rooms'], 'readonly', async s =>
      (await ask(s.rooms.getAll())).filter(r => !houseId || r.house === houseId).sort(byOrder));
  }
  const nextOrder = list => list.reduce((max, x) => Math.max(max, Number(x.order) || 0), 0) + 1;

  async function saveHouse(input) {
    const saved = await run(['houses', 'meta'], 'readwrite', async s => {
      const all = await ask(s.houses.getAll());
      const old = all.find(h => h.id === input.id);
      const house = {
        id: old ? old.id : input.id || newId(),
        name: String(input.name ?? (old ? old.name : '')),
        order: input.order ?? (old ? old.order : nextOrder(all)),
        made: old ? old.made : now()
      };
      s.houses.put(house);
      await changed(s.meta, now());
      return house;
    });
    wrote();
    return saved;
  }
  async function saveRoom(input) {
    const saved = await run(['houses', 'rooms', 'works', 'meta'], 'readwrite', async s => {
      const all = await ask(s.rooms.getAll());
      const old = all.find(r => r.id === input.id);
      const houseId = input.house || (old && old.house);
      if (!houseId || !(await ask(s.houses.get(houseId)))) throw fail('OTHER', 'The room needs a house that exists');
      if (old && old.house !== houseId && (await ask(s.works.getAll())).some(w => w.room === old.id)) {
        throw fail('HAS_WORKS', 'A room with works in it cannot change house');
      }
      const room = {
        id: old ? old.id : input.id || newId(),
        house: houseId,
        name: String(input.name ?? (old ? old.name : '')),
        order: input.order ?? (old && old.house === houseId ? old.order : nextOrder(all.filter(r => r.house === houseId)))
      };
      s.rooms.put(room);
      await changed(s.meta, now());
      return room;
    });
    wrote();
    return saved;
  }

  async function remove(kind, id) {
    const did = await run(['houses', 'rooms', 'works', 'meta'], 'readwrite', async s => {
      const store = kind === 'house' ? s.houses : s.rooms;
      if (!(await ask(store.get(id)))) return false;
      const all = await ask(s.rooms.getAll());
      const gone = kind === 'house' ? all.filter(r => r.house === id).map(r => r.id) : [id];
      const works = await ask(s.works.getAll());
      if (works.some(w => (kind === 'house' && w.house === id) || (w.room && gone.includes(w.room)))) {
        throw fail('HAS_WORKS', 'Move the works first');
      }
      if (kind === 'house') { s.houses.delete(id); }
      gone.forEach(r => s.rooms.delete(r));
      const meta = await readMeta(s.meta);
      const patch = {};
      if (kind === 'house' && meta.lastHouse === id) { patch.lastHouse = null; patch.lastRoom = null; }
      if (gone.includes(meta.lastRoom)) patch.lastRoom = null;
      await changed(s.meta, now(), patch);
      return true;
    });
    if (did) wrote();
  }

  /* ---------- works ---------- */
  const newest = (a, b) => String(b.changed || '').localeCompare(String(a.changed || ''));
  async function works() {
    return run(['works'], 'readonly', async s => (await ask(s.works.getAll())).sort(newest));
  }
  async function work(id) {
    if (!id) return null;
    return run(['works'], 'readonly', async s => (await ask(s.works.get(id))) || null);
  }

  /* "House · Room" for a history line, using the names as they are now. */
  async function place(s, w) {
    const house = w.house ? await ask(s.houses.get(w.house)) : null;
    const room = w.room ? await ask(s.rooms.get(w.room)) : null;
    return [house && house.name, room && room.name].filter(Boolean).join(' · ');
  }
  const money = w => [w.value, w.valueCurrency].filter(v => v !== null && v !== undefined && v !== '').join(' ');

  /* The record is merged: a field that is left out keeps its stored value; '' or null clears it.
   * The store itself decides: id, rev, made, changed, history, the three picture ids and which papers exist. */
  async function saveWork(input, blobs) {
    const give = blobs || {};
    const saved = await run(['houses', 'rooms', 'works', 'pictures', 'papers', 'meta'], 'readwrite', async s => {
      SLOTS.forEach(slot => {
        if (give[slot] && !isBlob(give[slot].blob)) throw fail('OTHER', 'No picture file for ' + slot);
      });
      (give.papers || []).forEach(p => { if (!p || !isBlob(p.blob)) throw fail('OTHER', 'No file for a paper'); });

      const old = input.id ? await ask(s.works.get(input.id)) : null;
      const at = now();
      const next = Object.assign({}, old, input);
      next.id = old ? old.id : input.id || newId();
      next.state = next.state === 'done' ? 'done' : 'draft';

      /* A house or room that is newly chosen must exist. A newly chosen room decides the house; a room left
       * over from another house is dropped when only the house changes. */
      const houseChanged = !old || !same(old.house, next.house);
      const roomChanged = !old || !same(old.room, next.room);
      if (next.room && (houseChanged || roomChanged)) {
        const room = await ask(s.rooms.get(next.room));
        if (roomChanged) {
          if (!room) throw fail('OTHER', 'That room is no longer there');
          if (next.house && next.house !== room.house && houseChanged) {
            throw fail('OTHER', 'That room is in another house');
          }
          next.house = room.house;
        } else if (!room || room.house !== next.house) {
          next.room = '';
        }
      }
      if (next.house && (houseChanged || roomChanged) && !(await ask(s.houses.get(next.house)))) {
        throw fail('OTHER', 'That house is no longer there');
      }

      SLOTS.forEach(slot => {
        const before = old && old[slot];
        const given = give[slot];
        const cleared = Object.prototype.hasOwnProperty.call(input, slot) && !input[slot];
        if (given) {
          const id = newId();
          s.pictures.put({
            id, blob: given.blob, width: given.width || 0, height: given.height || 0, bytes: given.blob.size
          });
          next[slot] = id;
          if (before) s.pictures.delete(before);
        } else if (cleared) {
          if (before) s.pictures.delete(before);
          next[slot] = null;
        } else if (before) {
          next[slot] = before;
        } else {
          delete next[slot];
        }
      });

      /* Papers: the stored list is the base. Names and kinds may be edited; removal is removePaper's job. */
      const edits = new Map((input.papers || []).map(p => [p.id, p]));
      const list = ((old && old.papers) || []).map(p => {
        const e = edits.get(p.id);
        return e ? Object.assign({}, p, { kind: e.kind ?? p.kind, name: e.name ?? p.name }) : Object.assign({}, p);
      });
      for (const paper of give.papers || []) {
        let entry = list.find(p => p.id === paper.id);
        if (!entry) {
          let id = ID.test(paper.id || '') ? paper.id : newId();
          if (await ask(s.papers.get(id))) id = newId();
          entry = { id, kind: '', name: '', added: at };
          list.push(entry);
        }
        entry.kind = paper.kind ?? entry.kind;
        entry.name = paper.name ?? entry.name;
        s.papers.put({ id: entry.id, blob: paper.blob, type: paper.blob.type || '', bytes: paper.blob.size });
      }
      next.papers = list;

      /* History. 'made' once, when the work is first saved as done. Moves and values only after that. */
      const history = ((old && old.history) || []).slice();
      if (old && old.state === 'done') {
        if (!same(old.house, next.house) || !same(old.room, next.room)) {
          history.push({ at, what: 'moved', from: await place(s, old), to: await place(s, next) });
        }
        if (!same(old.value, next.value) || (next.value && !same(old.valueCurrency, next.valueCurrency))) {
          history.push({ at, what: 'value', from: money(old), to: money(next) });
        }
      }
      if (next.state === 'done' && !history.some(h => h.what === 'made')) history.push({ at, what: 'made' });
      next.history = history;

      next.made = (old && old.made) || at;
      next.changed = at;
      next.rev = ((old && old.rev) || 0) + 1;
      s.works.put(next);

      const patch = {};
      if (next.house) { patch.lastHouse = next.house; patch.lastRoom = next.room || null; }
      await changed(s.meta, at, patch);
      return next;
    });
    wrote();
    return saved;
  }

  async function removeWork(id) {
    const did = await run(['works', 'pictures', 'papers', 'meta'], 'readwrite', async s => {
      const old = await ask(s.works.get(id));
      if (!old) return false;
      SLOTS.forEach(slot => { if (old[slot]) s.pictures.delete(old[slot]); });
      (old.papers || []).forEach(p => s.papers.delete(p.id));
      s.works.delete(id);
      await changed(s.meta, now());
      return true;
    });
    if (did) wrote();
  }

  async function removePaper(workId, paperId) {
    let did = false;
    const saved = await run(['works', 'papers', 'meta'], 'readwrite', async s => {
      const old = await ask(s.works.get(workId));
      if (!old) throw fail('OTHER', 'That work is no longer there');
      if (!(old.papers || []).some(p => p.id === paperId)) return old;
      const at = now();
      const next = Object.assign({}, old, {
        papers: old.papers.filter(p => p.id !== paperId), changed: at, rev: (old.rev || 0) + 1
      });
      s.papers.delete(paperId);
      s.works.put(next);
      await changed(s.meta, at);
      did = true;
      return next;
    });
    if (did) wrote();
    return saved;
  }

  async function picture(id) {
    if (!id) return null;
    return run(['pictures'], 'readonly', async s => {
      const p = await ask(s.pictures.get(id));
      return p ? { id: p.id, blob: p.blob, width: p.width, height: p.height, bytes: p.bytes } : null;
    });
  }
  async function paper(id) {
    if (!id) return null;
    return run(['papers'], 'readonly', async s => {
      const p = await ask(s.papers.get(id));
      return p ? { id: p.id, blob: p.blob, type: p.type, bytes: p.bytes } : null;
    });
  }

  /* ---------- the whole collection ---------- */
  async function meta() {
    return run(['meta'], 'readonly', s => readMeta(s.meta));
  }
  async function setMeta(patch) {
    const result = await run(['meta'], 'readwrite', async s => {
      Object.keys(patch || {}).forEach(key => {
        if (key in META) s.meta.put({ key, value: patch[key] });
      });
      return readMeta(s.meta);
    });
    wrote();
    return result;
  }

  async function counts() {
    return run(['houses', 'rooms', 'works', 'pictures', 'papers'], 'readonly', async s => {
      const [h, r, w, pictures, papers] = await Promise.all(
        [s.houses, s.rooms, s.works, s.pictures, s.papers].map(store => ask(store.getAll())));
      const done = w.filter(x => x.state === 'done').length;
      return {
        houses: h.length, rooms: r.length, works: done, drafts: w.length - done,
        bytes: pictures.concat(papers).reduce((n, x) => n + (x.bytes || 0), 0)
      };
    });
  }

  /* Everything, read in one transaction so that records and files belong to the same moment.
   * The blobs are handles; their bytes are not read here. */
  async function snapshot() {
    return run(STORES, 'readonly', async s => {
      const [h, r, w, pictures, papers, m, writes] = await Promise.all([
        ask(s.houses.getAll()), ask(s.rooms.getAll()), ask(s.works.getAll()),
        ask(s.pictures.getAll()), ask(s.papers.getAll()), readMeta(s.meta), ask(s.meta.get('writes'))
      ]);
      const data = {
        version: VERSION,
        houses: h.sort(byOrder), rooms: r.sort(byOrder), works: w.sort(newest), meta: m,
        pictureIds: pictures.map(p => p.id), paperIds: papers.map(p => p.id),
        pictureInfo: pictures.map(p => ({
          id: p.id, width: p.width, height: p.height, bytes: p.bytes, type: p.blob.type || ''
        })),
        paperInfo: papers.map(p => ({ id: p.id, type: p.type, bytes: p.bytes }))
      };
      return { data, pictures, papers, writes: (writes && writes.value) || 0 };
    });
  }
  async function dump() {
    return (await snapshot()).data;
  }

  /* data as from dump(). blobs = { pictures: { id: {blob, width, height} }, papers: { id: {blob, type} } }.
   * All or nothing: any failure leaves every old record where it was. */
  async function replaceAll(data, blobs) {
    const bad = what => fail('OTHER', 'Not a whole collection: ' + what);
    if (!data || data.version !== VERSION) throw bad('version');
    if (![data.houses, data.rooms, data.works].every(Array.isArray)) throw bad('lists');
    const pictures = (blobs && blobs.pictures) || {};
    const papers = (blobs && blobs.papers) || {};
    const has = (set, id) => Object.prototype.hasOwnProperty.call(set, id) && set[id] && isBlob(set[id].blob);
    data.works.forEach(w => {
      SLOTS.forEach(slot => { if (w[slot] && !has(pictures, w[slot])) throw bad('a picture is missing'); });
      (w.papers || []).forEach(p => { if (!has(papers, p.id)) throw bad('a paper is missing'); });
    });

    await run(STORES, 'readwrite', async s => {
      const before = await ask(s.meta.get('writes'));
      STORES.forEach(name => s[name].clear());
      data.houses.forEach(x => s.houses.put(x));
      data.rooms.forEach(x => s.rooms.put(x));
      data.works.forEach(x => s.works.put(x));
      Object.keys(pictures).forEach(id => {
        const p = pictures[id];
        s.pictures.put({ id, blob: p.blob, width: p.width || 0, height: p.height || 0, bytes: p.blob.size });
      });
      Object.keys(papers).forEach(id => {
        const p = papers[id];
        s.papers.put({ id, blob: p.blob, type: p.type ?? p.blob.type, bytes: p.blob.size });
      });
      const m = Object.assign({}, META, data.meta);
      Object.keys(META).forEach(key => s.meta.put({ key, value: m[key] }));
      s.meta.put({ key: 'writes', value: ((before && before.value) || 0) + 1 });
    });
    wrote();
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  window.CStore = {
    open: async () => { try { await connect(); } catch (e) { throw known(e); } },
    newId,
    houses, rooms, saveHouse, saveRoom,
    removeHouse: id => remove('house', id),
    removeRoom: id => remove('room', id),
    works, work, saveWork, removeWork, removePaper,
    picture, paper,
    meta, setMeta, counts, dump, replaceAll, onChange,
    _snapshot: snapshot
  };
})();
