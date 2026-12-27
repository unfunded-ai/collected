/* Collected · the backup file.
 * One file holds the whole collection: a zip without compression, with collection.json first, then
 * pictures/<id>.jpg and papers/<id>.<ext>. Any zip program can open it.
 *
 * The file is put together from small header arrays and the stored Blobs themselves. A stored Blob is read once,
 * a megabyte at a time, only for its checksum, so the whole collection is never held in memory as one block.
 *
 * Reading checks everything before anything on the device is touched.
 * Needs collected-store.js to be loaded first.
 */
(function () {
  'use strict';

  const APP = 'collected';
  const RECORD_VERSION = 1;
  const BLOCK = 1024 * 1024;
  const JSON_NAME = 'collection.json';
  const SIG_LOCAL = 0x04034b50, SIG_CENTRAL = 0x02014b50, SIG_END = 0x06054b50;
  const MAX_BYTES = 0xFFFFFFFF, MAX_ENTRIES = 0xFFFF;     // the limits of the ordinary zip format
  const SLOTS = ['picture', 'wall', 'small'];
  const DAY = 86400000;

  const fail = (code, message) => Object.assign(new Error(message), { code });
  const bytesOf = async blob => new Uint8Array(await blob.arrayBuffer());

  /* ---------- checksum ---------- */
  const TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    TABLE[i] = c >>> 0;
  }
  async function crcOf(blob) {
    let c = 0xFFFFFFFF;
    for (let at = 0; at < blob.size; at += BLOCK) {
      const u8 = await bytesOf(blob.slice(at, at + BLOCK));
      for (let i = 0; i < u8.length; i++) c = TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  /* ---------- zip headers. e = { name (bytes), crc, size, time, date, offset } ---------- */
  function record(length, fields, name) {
    const u8 = new Uint8Array(length + (name ? name.length : 0));
    const view = new DataView(u8.buffer);
    fields.forEach(([at, width, value]) => {
      if (width === 4) view.setUint32(at, value, true); else view.setUint16(at, value, true);
    });
    if (name) u8.set(name, length);
    return u8;
  }
  const localHeader = e => record(30, [
    [0, 4, SIG_LOCAL], [4, 2, 20], [6, 2, 0x0800], [8, 2, 0], [10, 2, e.time], [12, 2, e.date],
    [14, 4, e.crc], [18, 4, e.size], [22, 4, e.size], [26, 2, e.name.length]
  ], e.name);
  const centralHeader = e => record(46, [
    [0, 4, SIG_CENTRAL], [4, 2, 20], [6, 2, 20], [8, 2, 0x0800], [10, 2, 0], [12, 2, e.time], [14, 2, e.date],
    [16, 4, e.crc], [20, 4, e.size], [24, 4, e.size], [28, 2, e.name.length], [42, 4, e.offset]
  ], e.name);
  const endRecord = (count, size, offset) => record(22, [
    [0, 4, SIG_END], [8, 2, count], [10, 2, count], [12, 4, size], [16, 4, offset]
  ]);

  const EXTENSION = {
    'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
    'image/heic': 'heic', 'image/heif': 'heif', 'image/gif': 'gif'
  };
  const pictureName = id => 'pictures/' + id + '.jpg';
  const paperName = (id, type) => 'papers/' + id + '.' + (EXTENSION[type] || 'bin');

  const two = n => String(n).padStart(2, '0');
  const fileName = d => 'Collected backup ' + d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' +
    two(d.getDate()) + ' ' + two(d.getHours()) + two(d.getMinutes()) + '.collected';

  /* ---------- making ---------- */
  async function make(onProgress) {
    try {
      /* The moment the file is put together, taken before the records are read: anything changed from here on counts
         as not in this file. */
      const when = new Date();
      const snap = await window.CStore._snapshot();
      const data = snap.data;
      const pictures = new Map(snap.pictures.map(p => [p.id, p]));
      const papers = new Map(snap.papers.map(p => [p.id, p]));
      const wanted = new Map();               // entry name -> stored Blob
      const usedPictures = new Set(), usedPapers = new Set();

      data.works = data.works.map(w => {
        const copy = Object.assign({}, w);
        SLOTS.forEach(slot => {
          if (!copy[slot]) return;
          const p = pictures.get(copy[slot]);
          /* A name with no file behind it is already lost; leave it out so the backup stays openable. */
          if (!p) { copy[slot] = null; return; }
          usedPictures.add(p.id);
          wanted.set(pictureName(p.id), p.blob);
        });
        copy.papers = (copy.papers || []).filter(entry => {
          const p = papers.get(entry.id);
          if (!p) return false;
          usedPapers.add(p.id);
          wanted.set(paperName(p.id, p.type), p.blob);
          return true;
        });
        return copy;
      });
      data.pictureInfo = data.pictureInfo.filter(p => usedPictures.has(p.id));
      data.paperInfo = data.paperInfo.filter(p => usedPapers.has(p.id));
      data.pictureIds = data.pictureInfo.map(p => p.id);
      data.paperIds = data.paperInfo.map(p => p.id);

      const json = new Blob([JSON.stringify(Object.assign({ app: APP, madeAt: when.toISOString() }, data))]);
      const all = [[JSON_NAME, json]].concat(Array.from(wanted));
      if (all.length > MAX_ENTRIES) throw fail('OTHER', 'Too many files for one backup');

      const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
      const date = ((Math.max(1980, when.getFullYear()) - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
      const encoder = new TextEncoder();
      const parts = [], central = [];
      let offset = 0;
      for (let i = 0; i < all.length; i++) {
        const [name, blob] = all[i];
        const e = { name: encoder.encode(name), size: blob.size, crc: await crcOf(blob), time, date, offset };
        const head = localHeader(e);
        offset += head.length + blob.size;
        if (offset > MAX_BYTES) throw fail('OTHER', 'The collection is too large for one backup file (4 GB)');
        parts.push(head, blob);
        central.push(centralHeader(e));
        if (onProgress) onProgress(i + 1, all.length);
      }
      const size = central.reduce((n, c) => n + c.length, 0);
      /* Not typed as a zip: some phones would add ".zip" after the name. */
      const blob = new Blob(parts.concat(central, [endRecord(all.length, size, offset)]),
        { type: 'application/octet-stream' });
      return {
        blob, name: fileName(when), bytes: blob.size,
        works: data.works.filter(w => w.state === 'done').length,
        madeAt: when.toISOString(), writes: snap.writes
      };
    } catch (error) {
      if (error && error.code && typeof error.code === 'string') throw error;
      throw fail(error && error.name === 'QuotaExceededError' ? 'FULL' : 'OTHER', String(error && error.message || error));
    }
  }

  /* ---------- reading ---------- */
  const refuse = (why, detail) => ({ ok: false, why, detail });
  const stop = (why, detail) => { throw { refusal: refuse(why, detail) }; };
  const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  /* The end record and the central list. Returns null when they cannot be followed. */
  async function directory(file) {
    const tailStart = Math.max(0, file.size - 22 - 0xFFFF);
    const tail = await bytesOf(file.slice(tailStart));
    const view = new DataView(tail.buffer);
    let at = tail.length - 22;
    while (at >= 0 && view.getUint32(at, true) !== SIG_END) at--;
    if (at < 0) return null;
    const count = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 12, true);
    const offset = view.getUint32(at + 16, true);
    if (offset + size > tailStart + at) return null;
    const cd = await bytesOf(file.slice(offset, offset + size));
    const v = new DataView(cd.buffer);
    const decoder = new TextDecoder();
    const entries = [];
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (p + 46 > cd.length || v.getUint32(p, true) !== SIG_CENTRAL) return null;
      const n = v.getUint16(p + 28, true);
      const extra = v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      if (p + 46 + n + extra > cd.length) return null;
      const name = cd.slice(p + 46, p + 46 + n);
      entries.push({
        name, text: decoder.decode(name),
        method: v.getUint16(p + 10, true), time: v.getUint16(p + 12, true), date: v.getUint16(p + 14, true),
        crc: v.getUint32(p + 16, true), size: v.getUint32(p + 20, true), offset: v.getUint32(p + 42, true)
      });
      p += 46 + n + extra;
    }
    return { entries, count, size, offset, cd, end: tail.slice(at), endAt: tailStart + at };
  }

  /* The stored bytes of one entry, found through its local header. */
  async function body(file, e) {
    const head = await bytesOf(file.slice(e.offset, e.offset + 30));
    if (head.length < 30) stop('DAMAGED', 'cut off at ' + e.text);
    const view = new DataView(head.buffer);
    const from = e.offset + 30 + view.getUint16(26, true) + view.getUint16(28, true);
    if (from + e.size > file.size) stop('DAMAGED', 'cut off at ' + e.text);
    return file.slice(from, from + e.size);
  }

  /* Does the file begin the way one of these backups begins? Used to tell a damaged backup from another file. */
  async function beginsAsBackup(file) {
    const head = await bytesOf(file.slice(0, 30 + JSON_NAME.length));
    if (head.length < 4 || new DataView(head.buffer).getUint32(0, true) !== SIG_LOCAL) return false;
    const rest = new TextDecoder().decode(head.slice(30));
    return JSON_NAME.startsWith(rest);
  }

  const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  function checkRecords(data) {
    for (const key of ['houses', 'rooms', 'works', 'pictureInfo', 'paperInfo']) {
      const list = data[key];
      if (!Array.isArray(list)) stop('DAMAGED', 'no list of ' + key);
      const seen = new Set();
      for (const item of list) {
        if (!isObject(item) || typeof item.id !== 'string' || !item.id || seen.has(item.id)) {
          stop('DAMAGED', 'a bad entry in ' + key);
        }
        seen.add(item.id);
      }
    }
    if (!isObject(data.meta) || typeof data.madeAt !== 'string') stop('DAMAGED', 'no date or settings');
    for (const w of data.works) {
      if (w.papers !== undefined && !(Array.isArray(w.papers) && w.papers.every(isObject))) {
        stop('DAMAGED', 'a bad list of papers');
      }
    }
  }

  async function check(file, onProgress) {
    const ours = await beginsAsBackup(file);
    const dir = await directory(file);
    if (!dir) stop(ours ? 'DAMAGED' : 'NOT_A_BACKUP', ours ? 'the end of the file is missing' : 'not a zip file');
    const first = dir.entries.find(e => e.text === JSON_NAME);
    if (!first) stop(ours ? 'DAMAGED' : 'NOT_A_BACKUP', 'no ' + JSON_NAME);
    if (first.method !== 0) stop(ours ? 'DAMAGED' : 'NOT_A_BACKUP', JSON_NAME + ' is compressed');

    /* The records and their version come first: a newer app may lay out the rest differently. */
    const jsonBlob = await body(file, first);
    if (await crcOf(jsonBlob) !== first.crc) stop('DAMAGED', JSON_NAME + ' does not match its checksum');
    let data;
    try { data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await bytesOf(jsonBlob))); }
    catch (e) { stop('DAMAGED', JSON_NAME + ' cannot be read'); }
    if (!isObject(data) || data.app !== APP) stop('NOT_A_BACKUP', 'not a Collected collection');
    if (typeof data.version === 'number' && data.version > RECORD_VERSION) stop('NEWER_VERSION', 'version ' + data.version);
    if (data.version !== RECORD_VERSION) stop('DAMAGED', 'no version');
    checkRecords(data);

    /* The zip's own lists: every header as it was written, entries back to back, nothing before, between or after. */
    let offset = 0, centralAt = 0;
    const byName = new Map();
    for (let i = 0; i < dir.entries.length; i++) {
      const e = dir.entries[i];
      if (byName.has(e.text) || e.offset !== offset) stop('DAMAGED', 'the list of files does not fit at ' + e.text);
      const local = localHeader(e), central = centralHeader(e);
      if (!equal(await bytesOf(file.slice(offset, offset + local.length)), local)) {
        stop('DAMAGED', 'the header of ' + e.text + ' does not fit');
      }
      if (!equal(dir.cd.subarray(centralAt, centralAt + central.length), central)) {
        stop('DAMAGED', 'the list entry of ' + e.text + ' does not fit');
      }
      const from = offset + local.length;
      if (from + e.size > dir.offset) stop('DAMAGED', 'cut off at ' + e.text);
      byName.set(e.text, { blob: file.slice(from, from + e.size), size: e.size, crc: e.crc });
      offset = from + e.size;
      centralAt += central.length;
    }
    if (offset !== dir.offset || centralAt !== dir.size || dir.endAt !== offset + centralAt ||
        !equal(dir.end, endRecord(dir.entries.length, centralAt, offset))) {
      stop('DAMAGED', 'the end of the file does not fit');
    }
    if (dir.entries[0].text !== JSON_NAME) stop('DAMAGED', JSON_NAME + ' is not first');

    let done = 0;
    for (const [name, e] of byName) {
      if (name !== JSON_NAME && await crcOf(e.blob) !== e.crc) stop('DAMAGED', name + ' does not match its checksum');
      if (onProgress) onProgress(++done, byName.size);
    }

    /* Every picture and paper the records name must be in the file, at the size the records give. */
    const pictureInfo = new Map(data.pictureInfo.map(p => [p.id, p]));
    const paperInfo = new Map(data.paperInfo.map(p => [p.id, p]));
    const blobs = { pictures: {}, papers: {} };
    const named = new Set([JSON_NAME]);
    const take = (name, info, what) => {
      const entry = byName.get(name);
      if (!info || !entry) stop('MISSING_PICTURE', what);
      if (entry.size !== info.bytes) stop('DAMAGED', name + ' has the wrong size');
      named.add(name);
      return entry.blob;
    };
    const picture = id => {
      const info = pictureInfo.get(id);
      const blob = take(pictureName(id), info, 'picture ' + id);
      blobs.pictures[id] = {
        blob: blob.slice(0, blob.size, info.type ?? 'image/jpeg'), width: info.width, height: info.height
      };
    };
    const paper = id => {
      const info = paperInfo.get(id);
      const blob = take(paperName(id, info && info.type), info, 'paper ' + id);
      blobs.papers[id] = { blob: blob.slice(0, blob.size, info.type || ''), type: info.type || '' };
    };
    for (const w of data.works) {
      SLOTS.forEach(slot => { if (w[slot]) picture(w[slot]); });
      (w.papers || []).forEach(p => paper(p.id));
    }
    data.pictureInfo.forEach(p => picture(p.id));
    data.paperInfo.forEach(p => paper(p.id));
    if (named.size !== byName.size) stop('DAMAGED', 'the file holds something the records do not name');
    return { data, blobs };
  }

  /* A piece cut from the chosen file is still read from that file, in some windows for as long as it is stored. So before
     anything is stored, every picture and paper is given its own bytes, one at a time, and nothing points back at the file. */
  async function ownBytes(blobs) {
    for (const set of [blobs.pictures, blobs.papers]) {
      for (const id of Object.keys(set)) {
        const piece = set[id].blob;
        set[id] = Object.assign({}, set[id], { blob: new Blob([await bytesOf(piece)], { type: piece.type }) });
      }
    }
    return blobs;
  }

  async function read(file, onProgress) {
    let checked;
    try {
      if (!file || typeof file.slice !== 'function') return refuse('NOT_A_BACKUP', 'no file');
      checked = await check(file, onProgress);
    } catch (error) {
      if (error && error.refusal) return error.refusal;
      return refuse('DAMAGED', 'the file could not be read: ' + String(error && error.message || error));
    }
    const { data, blobs } = checked;
    const lastChangeAt = data.meta.lastChangeAt || null;
    return {
      ok: true,
      version: data.version,
      madeAt: data.madeAt,
      lastChangeAt,
      houses: data.houses.length,
      works: data.works.filter(w => w.state === 'done').length,
      drafts: data.works.filter(w => w.state !== 'done').length,
      bytes: file.size,
      apply: async () => window.CStore.replaceAll({
        version: data.version, houses: data.houses, rooms: data.rooms, works: data.works,
        /* The device now equals this file, set in the same transaction as the records. */
        meta: Object.assign({}, data.meta, {
          lastBackupAt: data.madeAt, changesSinceBackup: 0, lastChangeAt, firstChangeAt: null
        })
      }, await ownBytes(blobs))
    };
  }

  /* ---------- did the file really get saved ---------- */
  async function confirmSaved(file, made) {
    try {
      if (!file || !made || !made.blob || file.size !== made.blob.size) return false;
      for (let at = 0; at < file.size; at += BLOCK) {
        const a = await bytesOf(file.slice(at, at + BLOCK));
        const b = await bytesOf(made.blob.slice(at, at + BLOCK));
        if (!equal(a, b)) return false;
      }
    } catch (e) { return false; }
    /* Changes made after the file was put together are not in it, and stay counted. */
    const snap = await window.CStore._snapshot();
    const later = typeof made.writes === 'number' ? Math.max(0, snap.writes - made.writes) : 0;
    await window.CStore.setMeta({
      lastBackupAt: made.madeAt,        // when the file was put together, not when it was checked
      changesSinceBackup: Math.min(later, snap.data.meta.changesSinceBackup),
      firstChangeAt: null
    });
    return true;
  }

  async function due() {
    const meta = await window.CStore.meta();
    const changes = meta.changesSinceBackup || 0;
    const since = meta.lastBackupAt || meta.firstChangeAt;
    const days = since ? Math.max(0, Math.floor((Date.now() - Date.parse(since)) / DAY)) : null;
    return { due: changes > 0 && (changes >= 5 || (days !== null && days >= 14)), changes, days };
  }

  window.CBackup = { make, read, confirmSaved, due };
})();
