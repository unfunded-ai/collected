/* Collected · the PDFs: the insurance list, the one-page sheet, and the collection as a book.
 * Everything is made on this device with jsPDF. Photos are shrunk before they go in.
 * Text on paper is real text wherever the PDF's own fonts have every letter of it. A line they cannot set exactly (another
 * alphabet, some currency signs) is drawn with the device's own fonts and goes in as a sharp picture in the same place.
 * Load after collected-store.js and jspdf.umd.min.js. No screens here.
 *
 * CPaper.insurance({ house: id or 'all', wallPhotos, paper, name })
 * CPaper.insuranceRows({ house })            the same list as plain data, without a PDF (for a preview on screen)
 * CPaper.sheet({ work: id or record, version: 'me' or 'pass', paper })
 * CPaper.book({ version: 'me' or 'pass', paper, name, wallPhotos })
 * Each resolves with { blob, name, pages, drafts, unprinted }.
 *   drafts: unfinished works that were left out. unprinted: letters that could not be printed (none; always 0).
 * CPaper.draw(result, page, canvas, cssWidth)   that same page on screen, from what was put on the PDF page.
 *   Resolves { width, height, pages }. Page 1 is the first; a page that is not there rejects.
 * A missing version means 'pass', so that prices never go out by accident.
 * The collector's notes are private and only ever go on a 'me' paper. Provenance belongs to the work and goes on both.
 */
(function () {
	'use strict';

	/* ---------- every word that goes on paper ---------- */
	const WORDS = {
		en: {
			insurance: 'Insurance list', allHouses: 'All houses', noHouse: 'No house given', bookFile: 'Collection book', passFile: 'Collection book to pass on',
			sheetFile: 'Work', passSheetFile: 'Work to pass on', collection: 'The collection', untitled: 'Untitled', unknown: 'Unknown artist',
			works: n => n + (n === 1 ? ' work' : ' works'), workHead: 'Work',
			total: n => 'Total, ' + n, totalFor: (name, n) => 'Total for ' + name + ', ' + n,
			value: 'Value today', paid: 'Paid', hangs: 'Hangs in', asOf: 'as of', boughtFrom: 'Bought from',
			notRecorded: 'Not recorded', noCurrency: 'no currency given', noPapers: 'No papers on file',
			noValue: n => n === 1 ? '1 work has no value recorded and is not in the value totals.' : n + ' works have no value recorded and are not in the value totals.',
			noPaid: n => n === 1 ? '1 work has no price paid recorded and is not in the paid totals.' : n + ' works have no price paid recorded and are not in the paid totals.',
			noWorks: 'No works to list.', asItHangs: 'Each work is shown straightened, and as it hangs.',
			asTheyHang: 'Works are shown straightened, and as they hang.',
			receipt: 'Receipt', certificate: 'Certificate', appraisal: 'Appraisal', back: 'Back of the work', other: 'Other paper', added: 'added',
			page: (n, of) => 'Page ' + n + ' of ' + of,
			inch: 'in', cm: 'cm', height: 'Height', width: 'Width', depth: 'Depth',
			year: 'Year', medium: 'Medium', size: 'Size', framed: 'Framed size', edition: 'Edition', signed: 'Signed', condition: 'Condition',
			provenance: 'Provenance', notes: 'Notes', valueDate: 'Value as of', valueBy: 'Value given by', boughtOn: 'Bought on',
			papers: 'Papers on file',
			status: 'Status', sold: 'Sold', given: 'Given away', lent: 'Lent', to: 'to', since: 'since',
		}
	};
	const EN = WORDS.en;                              // file names are always made from the English words
	let T = EN, lang = 'en';
	/* The words and the way of writing dates and numbers follow the app. Without a call the pages are in English. */
	function language(l) {
		if (l === 'es' && window.COLLECTED_PAPER_ES) WORDS.es = window.COLLECTED_PAPER_ES;
		lang = l === 'es' && WORDS.es ? 'es' : 'en'; T = WORDS[lang];
		monthNames = null;
	}
	/* The device's own Spanish when it is set to Spanish, else the Spanish of its country, else of Latin America. */
	function spanish() {
		const own = navigator.language || '';
		if (/^es\b/i.test(own)) return own;
		let region = '';
		try { region = new Intl.Locale(own).maximize().region || ''; } catch (e) { /* stays empty */ }
		return 'US MX GT SV HN NI CR PA DO PR CU CO VE PE EC BO CL AR UY PY'.split(' ').includes(region) ? 'es-' + region : 'es-419';
	}

	const PAPERS = { letter: [612, 792], a4: [595.28, 841.89] };
	const LETTER_COUNTRIES = 'US CA MX PH CL CO CR DO GT NI PA PR SV VE BZ'.split(' ');
	const M = 54;                                   // margin of the sheet and the book
	const FOOT = 26;                                // room above the bottom margin for the foot line
	const INK = [29, 29, 31], SOFT = [81, 81, 84], GREY = [110, 110, 115], PALE = [134, 134, 139], LINE = [210, 210, 215], TILE = [245, 245, 247];
	const HEAVY = 1.5, THIN = 0.6;                  // the two rule lines
	const DPI = 200, LONGEST = 1500, QUALITY = 0.82;

	function firstPaper() {
		let region = '';
		try { region = new Intl.Locale(navigator.language).maximize().region || ''; } catch (e) { /* stays empty */ }
		return LETTER_COUNTRIES.includes(region) ? 'letter' : 'a4';
	}

	/* ---------- what the PDF's own fonts can set (the Windows Latin set) ---------- */
	const EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•˜™š›œžŸ';
	const settable = c => { const n = c.charCodeAt(0); return (n >= 32 && n <= 126) || (n >= 160 && n <= 255) || EXTRA.includes(c); };
	const allSettable = s => { for (const c of s) if (!settable(c)) return false; return true; };
	/* Marks that only steer how neighbouring letters join or which way they run. They mean nothing to Western text. */
	const STEERING = /[\u200c-\u200f\u202a-\u202e\u2066-\u2069]/g;
	/* Text as it goes on paper: plain hyphens and plain spaces. Every letter is kept as it was typed. */
	function tidy(value) {
		const s = String(value == null ? '' : value).normalize('NFC')
			.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u00ad\u200b\ufeff]/g, '')
			.replace(/[\u00a0\u2000-\u200a\u202f\u205f\t]/g, ' ').replace(/\r\n?|[\u2028\u2029]/g, '\n');
		return s.split('\n').map(line => { const bare = line.replace(STEERING, ''); return allSettable(bare) ? bare : line; }).join('\n');
	}
	const str = v => String(v == null ? '' : v).trim();

	/* ---------- dates, money and sizes, written the way the device writes them ---------- */
	function locales() {
		if (lang === 'es') return [spanish(), 'es-419', 'es'];
		const own = navigator.language || 'en';
		return [own, own.split('-u-')[0] + '-u-nu-latn-ca-gregory', 'en-GB'];
	}
	function writeDate(d) {
		for (const loc of locales()) {
			try { return new Intl.DateTimeFormat(loc, { year: 'numeric', month: 'long', day: 'numeric' }).format(d); }
			catch (e) { /* try the next */ }
		}
		return isoDay(d);
	}
	const isoDay = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
	/* A typed date stays as typed, unless it is a full year-month-day, which is written as the device writes dates. */
	function typedDate(v) {
		const s = str(v), m = s.match(/^(\d{4})-(\d\d)-(\d\d)(T.*)?$/);
		if (!m) return s;
		const d = new Date(+m[1], +m[2] - 1, +m[3]);
		return d.getMonth() === +m[2] - 1 ? writeDate(d) : s;
	}
	/* The same reading of typed money as on the screens: either decimal mark, grouped thousands. */
	function decimal(value) {
		const s = str(value);
		if (!s || s.length > 24 || !/^[\d., '\u00a0\u202f]+$/.test(s)) return null;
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
	function writeAmount(number, cur, cents) {
		const digits = { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 };
		for (const loc of locales()) {
			try { return new Intl.NumberFormat(loc, cur ? Object.assign({ style: 'currency', currency: cur }, digits) : digits).format(number); }
			catch (e) { /* try the next: an unknown currency code ends up below */ }
		}
		return (cur ? cur + ' ' : '') + number.toFixed(cents ? 2 : 0);
	}
	/* One typed amount. Text that is not a number is printed as typed. */
	function amount(text, cur) {
		if (!str(text)) return '';
		const d = decimal(text);
		if (d == null) return str(text) + (cur ? ' ' + cur : '');
		const s = writeAmount(Number(d), cur, d.includes('.'));
		return cur ? s : s + ' (' + T.noCurrency + ')';
	}
	/* Totals per currency, added in hundredths so nothing drifts. Money is never converted. */
	function totals(works, field, curField) {
		const sums = new Map(); let missing = 0;
		for (const w of works) {
			const d = decimal(w[field]);
			if (d == null) { missing++; continue; }
			const cur = str(w[curField]), had = sums.get(cur) || { hundredths: 0, cents: false };
			had.hundredths += Math.round(Number(d) * 100); had.cents = had.cents || d.includes('.');
			sums.set(cur, had);
		}
		const by = new Map();
		sums.forEach((x, cur) => {
			const number = x.hundredths / 100, text = writeAmount(number, cur, x.cents);
			by.set(cur, { number, text: cur ? text : text + ' (' + T.noCurrency + ')' });
		});
		return { by, missing };
	}

	/* a typed size: 30, 30.5, 30,5 or 30 1/2 */
	function sizeNumber(s) {
		const m = str(s).match(/^(\d+(?:[.,]\d+)?)?\s*(?:(\d+)\s*\/\s*(\d+))?$/);
		if (!m || (!m[1] && !m[2])) return null;
		let v = m[1] ? parseFloat(m[1].replace(',', '.')) : 0;
		if (m[2] && +m[3]) v += +m[2] / +m[3];
		return v;
	}
	/* [as typed, in the other unit]; [] when no size is filled. */
	function sizes(unit, values, names) {
		const have = values.map((v, i) => ({ text: str(v), n: sizeNumber(v), name: names[i] })).filter(x => x.text);
		if (!have.length) return [];
		const u = unit === 'cm' ? 'cm' : 'in', other = u === 'cm' ? 'in' : 'cm';
		const r = x => String(Math.round(x * 10) / 10), label = x => x === 'cm' ? T.cm : T.inch;
		const convert = n => u === 'in' ? n * 2.54 : n / 2.54;
		if (have.some(x => x.n == null)) return [have.map(x => x.name + ' ' + x.text).join(', ') + ' ' + label(u)];
		/* "30 × 60" is only clear for height and width in their places; anything else is named */
		const named = have.length < 2 || !str(values[0]) || !str(values[1]);
		const line = (fn, un) => have.map(x => (named ? x.name + ' ' : '') + r(fn(x.n))).join(named ? ', ' : ' × ') + ' ' + label(un);
		return [line(n => n, u), line(convert, other)];
	}
	/* "50 × 40 in (127 × 101.6 cm)" as one piece */
	const sizeFlow = size => size.length > 1 ? flow(' ', size[0], '(' + size[1] + ')') : size[0] || '';
	const workSizes = w => sizes(w.unit, [w.height, w.width, w.depth], [T.height, T.width, T.depth]);

	/* ---------- the record ---------- */
	const artistOf = w => str(w.artist) || T.unknown;
	const titleOf = w => str(w.title) || T.untitled;
	const gone = w => w.status === 'sold' || w.status === 'given';
	const byName = (a, b) => artistOf(a).localeCompare(artistOf(b)) || titleOf(a).localeCompare(titleOf(b)) || str(a.year).localeCompare(str(b.year));
	function statusFlow(w) {
		if (!['sold', 'given', 'lent'].includes(w.status)) return '';
		const what = T[w.status] + (str(w.statusTo) ? ' ' + T.to + ' ' + str(w.statusTo) : '');
		const day = str(w.statusDate) ? typedDate(w.statusDate) : '';
		if (w.status === 'lent') return flow(' ', what, day ? T.since + (lang === 'es' && /^\d+ de /.test(day) ? ' el ' : ' ') + day : '');
		return flow(', ', what, day);
	}
	const statusLine = w => flat(statusFlow(w));
	async function collection() {
		const [houses, rooms, all] = await Promise.all([CStore.houses(), CStore.rooms(), CStore.works()]);
		return {
			houses, rooms,
			works: all.filter(w => w.state === 'done'), drafts: all.filter(w => w.state !== 'done'),
			houseName: id => str((houses.find(h => h.id === id) || {}).name),
			roomName: id => str((rooms.find(r => r.id === id) || {}).name)
		};
	}

	/* ---------- pictures ---------- */
	/* The stored picture, shrunk to what a box of boxW by boxH points needs, as JPEG bytes. Null when there is none. */
	async function photo(job, id, boxW, boxH) {
		if (!id) return null;
		const stored = await CStore.picture(id);
		if (!stored) return null;
		let bitmap;
		try { bitmap = await createImageBitmap(stored.blob); } catch (e) { return null; }
		const fit = Math.min(boxW / bitmap.width, boxH / bitmap.height);
		const w = bitmap.width * fit, h = bitmap.height * fit;
		const k = Math.min(1, w * DPI / 72 / bitmap.width, LONGEST / Math.max(bitmap.width, bitmap.height));
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(bitmap.width * k)); canvas.height = Math.max(1, Math.round(bitmap.height * k));
		const g = canvas.getContext('2d');
		g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
		g.imageSmoothingQuality = 'high';
		g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		bitmap.close();
		const blob = await new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('The picture could not be made.')), 'image/jpeg', QUALITY));
		canvas.width = canvas.height = 1;
		return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h, key: id + '-' + Math.round(k * 10000) };
	}

	/* A work whose photo is used as it is has one picture, not two. It is marked so, or the two stored pictures are alike:
	 * the same record, the same measure in pixels, or (where no measure is stored) the same bytes. */
	async function onePicture(w) {
		if (w.asItIs || (w.picture && w.picture === w.wall)) return true;
		if (!w.picture || !w.wall) return false;
		const [a, b] = await Promise.all([CStore.picture(w.picture), CStore.picture(w.wall)]);
		if (!a || !b) return false;
		if (a.width && b.width) return Math.abs(a.width - b.width) <= 2 && Math.abs(a.height - b.height) <= 2;
		if (a.blob.size !== b.blob.size) return false;
		const [x, y] = await Promise.all([a.blob, b.blob].map(async blob => new Uint8Array(await blob.arrayBuffer())));
		return x.every((v, i) => v === y[i]);
	}

	/* ---------- every mark on a page is made here, and remembered for the screen ---------- */
	function note(job, mark) {
		const i = job.doc.getCurrentPageInfo().pageNumber - 1;
		(job.marks[i] || (job.marks[i] = [])).push(mark);
	}
	function place(job, p, x, y) {
		job.doc.addImage(p.bytes, 'JPEG', x, y, p.w, p.h, p.key, 'NONE');
		if (!job.photos.has(p.key)) job.photos.set(p.key, p.bytes);
		note(job, { kind: 'picture', key: p.key, x, y, w: p.w, h: p.h });
	}
	function stroke(job, color, thick, x1, y1, x2, y2) {
		job.doc.setDrawColor(...color); job.doc.setLineWidth(thick); job.doc.line(x1, y1, x2, y2);
		note(job, { kind: 'line', color, thick, x1, y1, x2, y2 });
	}
	function box(job, color, x, y, w, h, round) {
		job.doc.setFillColor(...color);
		if (round) job.doc.roundedRect(x, y, w, h, round, round, 'F'); else job.doc.rect(x, y, w, h, 'F');
		note(job, { kind: 'box', color, x, y, w, h, round: round || 0 });
	}

	/* ---------- the document and its text ---------- */
	function start(paper) {
		const J = window.jspdf && window.jspdf.jsPDF;
		if (!J) throw new Error('jsPDF is not loaded');
		const size = PAPERS[paper] || PAPERS[firstPaper()];
		const doc = new J({ unit: 'pt', format: size.slice(), orientation: 'portrait', compress: true });
		return { doc, W: size[0], H: size[1], size, pictures: new Map(), photos: new Map(), marks: [], today: new Date() };
	}
	const newPage = job => job.doc.addPage(job.size.slice(), 'portrait');
	const FACES = { sans: ['helvetica', 'normal'], bold: ['helvetica', 'bold'], serif: ['times', 'normal'], italic: ['times', 'italic'] };
	function font(job, style) {
		const f = FACES[style.face || 'sans'];
		job.doc.setFont(f[0], f[1]); job.doc.setFontSize(style.size);
	}
	/* ---------- letters the PDF's fonts do not have: drawn with the device's own fonts ---------- */
	const SHARP = 3;                                // picture dots to the point
	const DEVICE = {
		sans: ['normal', '400', 'Helvetica, Arial, sans-serif'], bold: ['normal', '700', 'Helvetica, Arial, sans-serif'],
		serif: ['normal', '400', '"Times New Roman", Times, serif'], italic: ['italic', '400', '"Times New Roman", Times, serif']
	};
	const deviceFont = (style, px) => { const f = DEVICE[style.face || 'sans']; return f[0] + ' ' + f[1] + ' ' + px + 'px ' + f[2]; };
	const board = document.createElement('canvas').getContext('2d');
	const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u200f]/;
	const rightToLeft = text => { const first = text.match(/[\p{L}\u200f]/u); return !!first && RTL.test(first[0]); };
	function deviceWidth(line, style) {
		board.font = deviceFont(style, style.size * SHARP);
		board.direction = rightToLeft(line) ? 'rtl' : 'ltr';
		return board.measureText(line).width / SHARP;
	}
	const graphemes = text => window.Intl && Intl.Segmenter ? Array.from(new Intl.Segmenter().segment(text), x => x.segment) : Array.from(text);
	/* The pieces a line may break between: words (also in writing without spaces), with their punctuation kept beside them. */
	function pieces(text) {
		if (!(window.Intl && Intl.Segmenter)) return text.split(/(\s+)/).filter(Boolean);
		const out = [];
		let opening = '';
		for (const x of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)) {
			const s = x.segment;
			if (/^\s+$/.test(s)) { out.push(opening + s); opening = ''; }
			else if (x.isWordLike) { out.push(opening + s); opening = ''; }
			else if (/^[\p{Ps}\p{Pi}]+$/u.test(s)) opening += s;
			else if (out.length && !/\s$/.test(out[out.length - 1])) out[out.length - 1] += s;
			else out.push(s);
		}
		if (opening) out.push(opening);
		return out;
	}
	function deviceWrap(text, style, width) {
		const lines = [], fits = s => deviceWidth(s.trimEnd(), style) <= width;
		let line = '';
		const end = () => { if (line.trim()) lines.push(line.trim()); line = ''; };
		for (const piece of pieces(text)) {
			if (fits(line + piece)) { line += piece; continue; }
			end();
			if (fits(piece)) { line = piece.trimStart(); continue; }
			for (const g of graphemes(piece)) {                 // one word wider than the column
				if (line && !fits(line + g)) end();
				line += g;
			}
		}
		end();
		/* every line of a right to left paragraph runs that way, also one that starts with a Latin word or a number */
		return rightToLeft(text) ? lines.map(s => rightToLeft(s) ? s : '\u200f' + s) : lines;
	}
	/* One line as a picture, its baseline and its start where the PDF text would have had them. */
	function drawn(job, line, x, baseline, style, align) {
		const color = 'rgb(' + (style.color || INK).join(',') + ')';
		const key = [line, style.face || 'sans', style.size, color].join('|');
		let p = job.pictures.get(key);
		if (!p) {
			const px = style.size * SHARP, canvas = document.createElement('canvas'), g = canvas.getContext('2d');
			const set = () => { g.font = deviceFont(style, px); g.direction = rightToLeft(line) ? 'rtl' : 'ltr'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; };
			set();
			const m = g.measureText(line), PAD = 2;
			const left = Math.ceil(m.actualBoundingBoxLeft) + PAD, up = Math.ceil(m.actualBoundingBoxAscent) + PAD;
			canvas.width = Math.max(1, left + Math.ceil(Math.max(m.actualBoundingBoxRight, m.width)) + PAD);
			canvas.height = Math.max(1, up + Math.ceil(m.actualBoundingBoxDescent) + PAD);
			set();                                             // a new canvas size forgets the settings
			g.fillStyle = color; g.fillText(line, left, up);
			p = { data: canvas.toDataURL('image/png'), w: canvas.width / SHARP, h: canvas.height / SHARP, left: left / SHARP, up: up / SHARP, width: m.width / SHARP, key: 'text' + job.pictures.size };
			job.pictures.set(key, p);
			canvas.width = canvas.height = 1;
		}
		const start = align === 'right' ? x - p.width : align === 'center' ? x - p.width / 2 : x;
		job.doc.addImage(p.data, 'PNG', start - p.left, baseline - p.up, p.w, p.h, p.key, 'FAST');
		note(job, { kind: 'letters', key: p.key, data: p.data, x: start - p.left, y: baseline - p.up, w: p.w, h: p.h });
	}

	/* ---------- wrapping: a size, a date or a name stays whole ---------- */
	/* A text is a string, or pieces held together: { join: ' · ', parts: [piece, ...] }. A piece is itself a string or such a set.
	 * A line breaks between pieces, and the dot or comma between them is left out there. Only a piece too wide
	 * for the column by itself breaks inside: between its own pieces if it has them, otherwise at spaces. */
	const flow = (join, ...parts) => ({ join, parts: parts.filter(p => flat(p)) });
	const flat = text => text && text.parts ? text.parts.map(flat).join(text.join) : str(text);
	/* A month or a year or a unit must not stand alone on a line. */
	let monthNames = null;
	function alone(word) {
		if (!monthNames) {
			monthNames = new Set();
			for (const loc of locales().concat('en-US')) for (const month of ['long', 'short']) for (let m = 0; m < 12; m++) {
				try { monthNames.add(new Intl.DateTimeFormat(loc, { month }).format(new Date(2001, m, 15)).toLowerCase().replace(/\.$/, '')); }
				catch (e) { break; }
			}
		}
		const bare = word.trim().replace(/^[\u200f(]+/, '').replace(/[).,;:]+$/, '').toLowerCase();
		return /^\d{4}$/.test(bare) || bare === T.cm || bare === T.inch || monthNames.has(bare);
	}
	function plainWrap(job, s, style, width) {
		const lines = allSettable(s) ? job.doc.splitTextToSize(s, width) : deviceWrap(s, style, width);
		/* such a word left by itself takes the word before it along */
		for (let i = lines.length - 1; i > 0; i--) {
			if (!alone(lines[i])) continue;
			const before = lines[i - 1].trimEnd(), at = before.lastIndexOf(' ');
			if (at < 1) continue;
			const moved = before.slice(at + 1) + ' ' + lines[i].replace(/^\u200f/, '');
			if (widthOf(job, moved, style) > width) continue;
			lines[i - 1] = before.slice(0, at); lines[i] = moved;
		}
		return lines;
	}
	function flowWrap(job, text, style, width) {
		if (!text.parts) {
			return tidy(text).trim().split('\n').reduce((lines, part) => {
				const s = part.trim();
				font(job, style);
				return s ? lines.concat(plainWrap(job, s, style, width)) : lines;
			}, []);
		}
		const set = t => tidy(flat(t)).trim().replace(/\s*\n\s*/g, ' ');
		const fits = s => widthOf(job, s, style) <= width;
		const list = text.parts.map(piece => ({ piece, join: text.join }));
		/* a date that is only a year or a month goes with the last word before it */
		for (let i = 1; i < list.length; i++) {
			const tail = set(list[i].piece), before = set(list[i - 1].piece), at = before.lastIndexOf(' ');
			if (!alone(tail) || at < 1) continue;
			list[i - 1] = { piece: before.slice(0, at), join: list[i - 1].join };
			list[i] = { piece: before.slice(at + 1) + list[i].join + tail, join: ' ' };
		}
		const lines = [];
		let line = '';
		for (const { piece, join } of list) {
			const whole = set(piece);
			if (line && fits(line + join + whole)) { line += join + whole; continue; }
			if (line) lines.push(line);
			if (fits(whole)) { line = whole; continue; }
			const inside = flowWrap(job, piece.parts ? piece : whole, style, width);
			line = inside.pop() || '';
			lines.push(...inside);
		}
		if (line) lines.push(line);
		return lines;
	}
	/* The lines a text takes in a width. Typed line breaks are kept. */
	function wrap(job, text, style, width, most) {
		font(job, style);
		let lines = flowWrap(job, text, style, width);
		if (text && text.parts && rightToLeft(flat(text))) lines = lines.map(s => rightToLeft(s) ? s : '\u200f' + s);
		if (most && lines.length > most) {
			lines = lines.slice(0, most);
			const last = graphemes(lines[most - 1]);
			while (last.length > 1 && widthOf(job, last.join('') + '…', style) > width) last.pop();
			lines[most - 1] = last.join('').trimEnd() + '…';
		}
		return lines;
	}
	const leading = style => style.size * 1.36;
	/* The width of a line as it is really set. PDF text is not kerned, so it is measured without kerning. */
	function widthOf(job, line, style) {
		if (!allSettable(line)) return deviceWidth(line, style);
		font(job, style);
		return job.doc.getStringUnitWidth(line, { kerning: { fof: 1 } }) * style.size;
	}
	/* Draws one line whose box starts at y. align: 'left', 'center' or 'right' of x. */
	function put(job, text, x, y, style, align) {
		const line = tidy(text);
		if (!allSettable(line)) { drawn(job, line, x, y + style.size, style, align); return; }
		const w = widthOf(job, line, style);
		job.doc.setTextColor(...(style.color || INK));
		job.doc.text(line, align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, y + style.size);
		note(job, { kind: 'text', line, x, y: y + style.size, w, size: style.size, face: style.face || 'sans', color: style.color || INK, align: align || 'left' });
	}
	/* A stack of texts: measured first, drawn later, so that a block is never cut across a page. */
	function stack(job, width) {
		const parts = [];
		let height = 0;
		return {
			add(text, style, gapBefore, most) {
				if (!flat(text)) return this;
				const lines = wrap(job, text, style, width, most);
				if (!lines.length) return this;
				height += height ? (gapBefore || 0) : 0;
				lines.forEach(line => { parts.push({ line, style, at: height }); height += leading(style); });
				return this;
			},
			get height() { return height; },
			width,
			draw(x, y, align) {
				parts.forEach(p => put(job, p.line, align === 'center' ? x + width / 2 : align === 'right' ? x + width : x, y + p.at, p.style, align));
			}
		};
	}
	/* A rule line from margin to margin: thin and light, or heavy and black. */
	function rule(job, y, heavy, margin) {
		const m = margin == null ? M : margin;
		stroke(job, heavy ? INK : LINE, heavy ? HEAVY : THIN, m, y, job.W - m, y);
	}
	/* The type shared by all three documents. */
	const ST = {
		head: { size: 22.5, face: 'bold' }, sub: { size: 11.25 }, date: { size: 9.75, color: SOFT }, column: { size: 8.6, color: GREY },
		group: { size: 11.25, face: 'bold' }, strong: { size: 10.5, face: 'bold' }, fact: { size: 9.4, color: SOFT },
		small: { size: 8.6, color: GREY }, total: { size: 11.25, face: 'bold' }, foot: { size: 8.25, color: PALE }
	};
	/* The head of a page: a title and a line under it at the left, grey lines at the right, a heavy rule below. Returns where the rule is. */
	function pageHead(job, margin, top, title, under, right) {
		const width = job.W - 2 * margin;
		/* a very long title is set smaller, so that all of it is printed */
		const titleStyle = str(title).length > 60 ? Object.assign({}, ST.head, { size: 16 }) : ST.head;
		const left = stack(job, width * (titleStyle === ST.head ? 0.64 : 0.74)).add(title, titleStyle, 0, 10).add(under, ST.sub, 3, 3);
		const aside = stack(job, width * 0.32).add(right[0], ST.date, 0, 3).add(right[1], ST.date);
		const height = Math.max(left.height, aside.height);
		left.draw(margin, top + height - left.height);
		aside.draw(job.W - margin - width * 0.32, top + height - aside.height, 'right');
		const y = top + height + 12;
		rule(job, y, true, margin);
		return y;
	}

	const footTop = job => job.H - M - 4;

	/* The photos sit in the PDF file byte for byte. The screen reads them from there, so no second copy is kept. */
	function photosIn(buffer, photos) {
		const data = new Uint8Array(buffer), wanted = new Map(photos), found = new Map();
		for (let i = data.indexOf(0xff); i >= 0 && wanted.size; i = data.indexOf(0xff, i + 1)) {
			if (data[i + 1] !== 0xd8) continue;
			for (const [key, bytes] of wanted) {
				const n = bytes.length;
				if (i + n > data.length || data[i + n - 1] !== bytes[n - 1]) continue;
				let k = 2;
				while (k < n && data[i + k] === bytes[k]) k++;
				if (k < n) continue;
				found.set(key, [i, n]); wanted.delete(key);
				break;
			}
		}
		return found;
	}
	function finish(job, fileName, title, drafts) {
		job.doc.setProperties({ title: tidy(title).replace(STEERING, ''), creator: 'Collected' });
		job.doc.setLanguage && job.doc.setLanguage(lang === 'es' ? 'es' : 'en-US');
		const clean = tidy(fileName).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
		const short = Array.from(clean).slice(0, 80).join('').replace(/[\s.]+$/, '');
		const buffer = job.doc.output('arraybuffer'), blob = new Blob([buffer], { type: 'application/pdf' });
		const at = photosIn(buffer, job.photos), photos = new Map();
		let copied = 0;
		job.photos.forEach((bytes, key) => {
			const where = at.get(key);
			if (!where) copied++;
			photos.set(key, where ? blob.slice(where[0], where[0] + where[1], 'image/jpeg') : new Blob([bytes], { type: 'image/jpeg' }));
		});
		const result = {
			blob, name: short + ' ' + isoDay(job.today) + '.pdf',
			pages: job.doc.getNumberOfPages(), drafts, unprinted: 0
		};
		result._paper = { W: job.W, H: job.H, marks: job.marks, photos, copied, open: new Map(), busy: 0 };
		return result;
	}

	/* ---------- the insurance list: the data ---------- */
	const KINDS = ['receipt', 'certificate', 'appraisal'];
	const madeOf = (w, size) => flow(' · ', str(w.medium), str(w.edition) ? T.edition + ' ' + str(w.edition) : '', sizeFlow(size));
	const keptIn = (room, papers) => flow(' · ', room, papers.length ? papers.map((k, i) => i ? T[k].toLowerCase() : T[k]).join(', ') : T.noPapers);
	function rowOf(c, w) {
		const size = workSizes(w);
		const papers = KINDS.filter(k => (w.papers || []).some(p => p.kind === k));
		const room = c.roomName(w.room);
		const on = str(w.valueOn) ? typedDate(w.valueOn) : '';
		return {
			id: w.id, picture: w.picture || null, wall: w.wall || null,
			title: titleOf(w), year: str(w.year), artist: artistOf(w), medium: str(w.medium), edition: str(w.edition),
			size, room, papers, status: statusLine(w),
			paid: { text: amount(w.paid, w.paidCurrency), when: typedDate(w.boughtOn), from: str(w.boughtFrom), currency: str(w.paidCurrency) },
			value: { text: amount(w.value, w.valueCurrency), by: str(w.valueBy), on, currency: str(w.valueCurrency) },
			/* the four lines of words, and the small grey words under each amount */
			lines: [
				[titleOf(w), str(w.year)].filter(Boolean).join(', '),
				artistOf(w),
				flat(madeOf(w, size)),
				flat(keptIn(room, papers))
			],
			under: { paid: typedDate(w.boughtOn), value: [str(w.valueBy), on].filter(Boolean).join(', ') }
		};
	}
	/* One entry per currency, holding what was paid and the value today in that currency. */
	function totalLines(works) {
		const paid = totals(works, 'paid', 'paidCurrency'), value = totals(works, 'value', 'valueCurrency');
		const codes = Array.from(new Set(Array.from(paid.by.keys()).concat(Array.from(value.by.keys())))).sort();
		return {
			lines: codes.map(currency => {
				const p = paid.by.get(currency), v = value.by.get(currency);
				return { currency, paid: p ? p.number : null, paidText: p ? p.text : '', value: v ? v.number : null, valueText: v ? v.text : '' };
			}),
			noPaid: paid.missing, noValue: value.missing
		};
	}
	async function listOf(options) {
		const o = options || {}, c = await collection();
		const all = !o.house || o.house === 'all';
		if (!all && !c.houses.some(h => h.id === o.house)) throw new Error('That house is no longer there.');
		const inScope = w => all || w.house === o.house;
		const listed = c.works.filter(w => inScope(w) && !gone(w));
		const roomOrder = id => { const i = c.rooms.findIndex(r => r.id === id); return i < 0 ? 1e9 : i; };
		const groups = (all ? c.houses.concat([{ id: '', name: T.noHouse }]) : c.houses.filter(h => h.id === o.house))
			.map(h => {
				const works = listed.filter(w => h.id ? w.house === h.id : !c.houses.some(x => x.id === w.house))
					.sort((a, b) => roomOrder(a.room) - roomOrder(b.room) || byName(a, b));
				return Object.assign({ house: h.id, name: str(h.name), count: works.length, rows: works.map(w => rowOf(c, w)) }, totalLines(works));
			})
			.filter(g => g.count);
		/* where the photo is the picture, the row has no second one */
		const records = new Map(listed.map(w => [w.id, w]));
		for (const g of groups) for (const r of g.rows) if (r.wall && await onePicture(records.get(r.id))) r.wall = null;
		const scope = all ? T.allHouses : c.houseName(o.house);
		return Object.assign({
			house: all ? 'all' : o.house, scope, heading: T.insurance, under: scope + ' · ' + T.works(listed.length),
			date: writeDate(new Date()), count: listed.length, groups, drafts: c.drafts.filter(inScope).length
		}, totalLines(listed));
	}
	const insuranceRows = options => listOf(options);

	/* ---------- the insurance list: the page ---------- */
	/* The measures follow a page 816 units wide (US Letter), at 0.75 point to the unit. */
	const LIST = { side: 42, top: 37.5, bottom: 30, square: 63, inSquare: 54, wallW: 50, wallH: 63, gap: 10.5, indent: 4.5, pad: 6.75, paid: 63, value: 112.5 };

	/* The wall photo, cut to fill its upright box. */
	async function wallCut(id) {
		if (!id) return null;
		const stored = await CStore.picture(id);
		if (!stored) return null;
		let bitmap;
		try { bitmap = await createImageBitmap(stored.blob); } catch (e) { return null; }
		const w = LIST.wallW, h = LIST.wallH;
		const k = Math.max(w / bitmap.width, h / bitmap.height), sw = w / k, sh = h / k;
		const canvas = document.createElement('canvas');
		canvas.width = Math.round(w * DPI / 72); canvas.height = Math.round(h * DPI / 72);
		const g = canvas.getContext('2d');
		g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
		g.beginPath();
		if (g.roundRect) g.roundRect(0, 0, canvas.width, canvas.height, 3 * DPI / 72); else g.rect(0, 0, canvas.width, canvas.height);
		g.clip();
		g.imageSmoothingQuality = 'high';
		g.drawImage(bitmap, (bitmap.width - sw) / 2, (bitmap.height - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
		bitmap.close();
		const blob = await new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('The picture could not be made.')), 'image/jpeg', QUALITY));
		canvas.width = canvas.height = 1;
		return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h, key: id + '-wall' };
	}

	async function insurance(options) {
		const o = options || {};
		const job = start(o.paper), list = await listOf(o);
		const records = new Map((await CStore.works()).map(w => [w.id, w]));
		const wallMode = !!o.wallPhotos;
		/* the foot line speaks of both pictures: "each work" only when every row has both, nothing when none has */
		const rows = list.groups.flatMap(g => g.rows), two = r => !!(r.picture && r.wall);
		const hung = !wallMode || !rows.some(two) ? '' : rows.every(two) ? T.asItHangs : T.asTheyHang;
		const side = LIST.side, right = job.W - side, width = right - side;
		const bottom = job.H - LIST.bottom - 22;

		/* the number columns grow when an amount needs it */
		const widest = (texts, style, least) => Math.min(128, texts.reduce((most, s) => Math.max(most, s ? widthOf(job, tidy(s), style) + 2 : 0), least));
		const allRows = list.groups.reduce((out, g) => out.concat(g.rows), []);
		const sums = list.groups.reduce((out, g) => out.concat(g.lines), list.lines.slice());
		/* a date under "Paid" gets the room to stay on one line */
		const dateW = Math.min(90, widest(allRows.map(r => typedDate(r.under.paid)).filter(d => d.length <= 24), ST.small, LIST.paid));
		const paidW = Math.max(widest(allRows.map(r => r.paid.text), ST.strong, LIST.paid), widest(sums.map(x => x.paidText), ST.total, LIST.paid), dateW);
		const valueW = Math.max(widest(sums.map(x => x.valueText), ST.total, LIST.value), widest(allRows.map(r => r.value.text), ST.strong, LIST.value));
		const paidRight = right - valueW - LIST.gap, paidLeft = paidRight - paidW;
		const wallX = side + LIST.square + LIST.gap;
		const textX = (wallMode ? wallX + LIST.wallW : side + LIST.square) + LIST.gap + LIST.indent;
		const textW = paidLeft - LIST.gap - textX;

		let y = pageHead(job, side, LIST.top, list.heading, list.under, [str(o.name), list.date]);

		const columns = () => {
			const at = y + 9;
			put(job, T.workHead, side, at, ST.column);
			put(job, T.paid, paidRight, at, ST.column, 'right');
			put(job, T.value, right, at, ST.column, 'right');
			y = at + leading(ST.column) + 5;
			rule(job, y, false, side);
		};
		const room = need => { if (y + need <= bottom) return false; newPage(job); y = LIST.top; columns(); return true; };
		columns();
		if (!list.count) put(job, T.noWorks, side, y + 12, ST.fact);

		/* a row: measured first, then drawn whole */
		async function block(r) {
			const picture = await photo(job, r.picture, LIST.inSquare, LIST.inSquare);
			const wall = wallMode ? await wallCut(r.wall) : null;
			const w = records.get(r.id);
			const words = stack(job, textW).add(r.lines[0], ST.strong, 0, 8).add(r.lines[1], ST.fact, 1, 3).add(madeOf(w, r.size), ST.fact, 1, 5)
				.add(keptIn(r.room, r.papers), ST.fact, 1, 4).add(r.paid.from ? T.boughtFrom + ' ' + r.paid.from : '', ST.fact, 1, 3).add(statusFlow(w), ST.fact, 1, 3);
			const column = (value, under, w) => {
				const s = stack(job, w);
				if (value) s.add(value, ST.strong, 0, 3).add(under, ST.small, 1, 4);
				else s.add(T.notRecorded, ST.small).add(under, ST.small, 1, 4);
				return s;
			};
			const paid = column(r.paid.text, r.under.paid, paidW), value = column(r.value.text, flow(', ', r.value.by, r.value.on), valueW);
			const inner = Math.max(LIST.square, words.height, paid.height, value.height);
			return {
				height: inner + 2 * LIST.pad,
				draw(at) {
					const mid = at + LIST.pad + inner / 2, top = mid - LIST.square / 2;
					box(job, TILE, side, top, LIST.square, LIST.square, 3);
					if (picture) {
						const x = side + (LIST.square - picture.w) / 2, py = top + (LIST.square - picture.h) / 2;
						/* a small soft shadow */
						box(job, [232, 232, 234], x - 1, py + 0.5, picture.w + 2, picture.h + 2);
						box(job, [218, 218, 221], x - 0.3, py + 1, picture.w + 0.6, picture.h + 0.6);
						place(job, picture, x, py);
					}
					if (wall) place(job, wall, wallX, mid - wall.h / 2);
					words.draw(textX, mid - words.height / 2);
					const figures = (s, edge) => s.draw(edge - s.width, mid - s.height / 2, 'right');
					figures(paid, paidRight); figures(value, right);
				}
			};
		}

		/* a total: a heavy rule, then one line per currency */
		const totalBlock = (label, data) => {
			const names = wrap(job, label, ST.total, paidLeft - LIST.gap - side, 3);
			const rows = data.lines.length ? data.lines : [{ paidText: '', valueText: '' }];
			const notes = stack(job, width);
			if (data.noValue) notes.add(T.noValue(data.noValue), ST.small);
			if (data.noPaid) notes.add(T.noPaid(data.noPaid), ST.small);
			const step = leading(ST.total) + 1;
			const figures = 10 + Math.max(rows.length, names.length) * step;
			return {
				height: figures + (notes.height ? notes.height + 4 : 0),
				draw(at) {
					rule(job, at, true, side);
					names.forEach((s, i) => put(job, s, side, at + 9 + i * step, ST.total));
					rows.forEach((x, i) => {
						if (x.paidText) put(job, x.paidText, paidRight, at + 9 + i * step, ST.total, 'right');
						if (x.valueText) put(job, x.valueText, right, at + 9 + i * step, ST.total, 'right');
					});
					if (notes.height) notes.draw(side, at + figures + 4);
				}
			};
		};

		const several = list.house === 'all' && list.groups.length > 1;
		const grand = list.count ? totalBlock(T.total(T.works(list.count)), list) : null;
		for (let n = 0; n < list.groups.length; n++) {
			const g = list.groups[n];
			const heading = several ? stack(job, width).add(g.name, ST.group, 0, 3) : null;
			const headingH = heading ? heading.height + 18 : 0;
			const total = several ? totalBlock(T.totalFor(g.name, T.works(g.count)), g) : grand;
			for (let i = 0; i < g.rows.length; i++) {
				const b = await block(g.rows[i]);
				const tail = i === g.rows.length - 1 ? total.height : 0;          // the last work and its total stay together
				const moved = room(b.height + tail + (i === 0 ? headingH : 0));
				if (heading && (i === 0 || moved)) {
					heading.draw(side, y + 12); y += headingH; rule(job, y, false, side);
				}
				b.draw(y); y += b.height; rule(job, y, false, side);
			}
			room(total.height); total.draw(y); y += total.height + (several ? 8 : 0);
		}
		if (several && grand) { room(grand.height + 10); y += 10; grand.draw(y); }

		const pages = job.doc.getNumberOfPages();
		for (let n = 1; n <= pages; n++) {
			job.doc.setPage(n);
			const at = job.H - LIST.bottom - leading(ST.foot);
			if (hung) put(job, hung, side, at, ST.foot);
			const running = n > 1 ? [T.insurance, list.scope, list.date].join(' · ') + ' · ' : '';
			const last = wrap(job, running + T.page(n, pages), ST.foot, hung ? width * 0.52 : width, 1)[0];
			put(job, last, right, at, ST.foot, 'right');
		}
		return finish(job, EN.insurance + ' ' + (list.house === 'all' ? EN.allHouses : list.scope), T.insurance + ' · ' + list.scope, list.drafts);
	}

	/* ---------- one work on one page ---------- */
	/* Version 'pass' carries nothing about money, sellers or places, and no notes: those rows are only ever built for 'me'. */
	async function sheet(options) {
		const o = options || {};
		const mine = o.version === 'me';
		const job = start(o.paper), c = await collection();
		const w = typeof o.work === 'string' ? await CStore.work(o.work) : o.work;
		if (!w) throw new Error('That work is no longer there.');
		const width = job.W - 2 * M, bottom = job.H - M - FOOT;

		const rows = [];
		const row = (group, label, ...values) => { const v = values.filter(x => flat(x)); if (v.length) rows.push({ group, label, values: v }); };
		row('about', T.medium, w.medium);
		row('about', T.size, ...workSizes(w));
		row('about', T.framed, ...sizes(w.unit, [w.framedHeight, w.framedWidth], [T.height, T.width]));
		row('about', T.edition, w.edition);
		row('about', T.signed, w.signed === true ? T.signed : w.signed || '');
		row('about', T.condition, w.condition);
		if (mine) {
			row('about', T.hangs, flow(' · ', c.houseName(w.house), c.roomName(w.room)));
			row('about', T.status, statusFlow(w));
			row('worth', T.boughtFrom, w.boughtFrom); row('worth', T.boughtOn, typedDate(w.boughtOn));
			row('worth', T.paid, amount(w.paid, w.paidCurrency));
			row('worth', T.value, amount(w.value, w.valueCurrency)); row('worth', T.valueDate, typedDate(w.valueOn)); row('worth', T.valueBy, w.valueBy);
		}
		row('long', T.provenance, w.provenance);
		if (mine) row('long', T.notes, w.notes);
		const papers = (w.papers || []).map(p => {
			if (!mine) return T[p.kind] || T.other;       // a paper's own name can tell a seller or a price
			const own = str(p.name).replace(/\.[a-z0-9]{2,5}$/i, '');
			const named = own && !/^(paper|image|img|photo|scan|pxl|dsc)([ _\-]*\d.*)?$/i.test(own) && own.toLowerCase() !== str(p.kind);
			const when = p.added ? T.added + ' ' + writeDate(new Date(p.added)) : '';
			return flow(', ', T[p.kind] || T.other, named ? own : '', when);
		});
		if (papers.length) row('long', T.papers, ...papers); else row('long', T.papers, T.noPapers);

		const top = pageHead(job, M, M, [titleOf(w), str(w.year)].filter(Boolean).join(', '), artistOf(w), ['', writeDate(job.today)]) + 16;
		const stored = w.picture ? await CStore.picture(w.picture) : null;
		const ratio = stored && stored.width && stored.height ? stored.width / stored.height : 0;

		const GUTTER = 20, LABEL = 76, PAD = 4, LEAST_SIDE = 150;
		/* a row set in a column w2 wide: with its label beside the value, or above it in a narrow column */
		const set = (r, w2, above, k) => {
			const value = { size: ST.fact.size * k };
			const lines = r.values.reduce((out, v) => out.concat(wrap(job, v, value, above ? w2 : w2 - LABEL)), []);
			return { label: r.label, value, lines, above, height: lines.length * leading(value) + 2 * PAD + (above ? leading(ST.small) : 0) };
		};
		const sum = list => list.reduce((n, r) => n + r.height, 0);
		const about = rows.filter(r => r.group === 'about'), worth = rows.filter(r => r.group === 'worth'), long = rows.filter(r => r.group === 'long');

		/* the picture across the page, the facts under it: the work at the left, the money at the right, long ones full width */
		const under = k => {
			const two = about.length > 0 && worth.length > 0, column = (width - GUTTER - 2) / 2;
			const a = about.map(r => set(r, two ? column : width, false, k)), b = worth.map(r => set(r, two ? column : width, false, k));
			const l = long.map(r => set(r, width, false, k));
			const height = (two ? Math.max(sum(a), sum(b)) : sum(a) + sum(b)) + 10 + sum(l);
			const picH = ratio ? Math.min(width / ratio, bottom - top - 19 - height) : 0;
			return { side: false, two, column, a, b, l, height, picH, picW: picH * ratio };
		};
		/* the picture at the left, the first facts beside it, the rest under both */
		const beside = k => {
			let picH = Math.min(bottom - top, (width - GUTTER - LEAST_SIDE) / ratio);
			for (; picH >= 230; picH -= 8) {
				const picW = picH * ratio, sideW = width - picW - GUTTER;
				const all = rows.map(r => set(r, sideW, true, k));
				let n = 0, used = 0;
				/* the column may run a row or two past the picture, so that the last fact of a group is not left alone */
				while (n < all.length && used + all[n].height <= picH + 48) used += all[n++].height;
				const rest = rows.slice(n).map(r => set(r, width, false, k));
				const height = Math.max(picH, used) + (rest.length ? 14 + sum(rest) : 0);
				if (top + height <= bottom) return { side: true, picH, picW, sideW, beside: all.slice(0, n), rest, height };
			}
			return null;
		};

		let L = null;
		for (const k of [1, 0.92, 0.85]) {
			const across = under(k);
			/* wide works go across, and so does a squarish one that still takes most of the width that way; upright ones stand beside */
			if (!ratio || (across.picH >= 200 && (ratio > 1.25 || (ratio > 0.9 && across.picW >= width * 0.82)))) { L = across; break; }
			if (ratio <= 1.25) L = beside(k);
			else if (across.picH >= 200) L = across;
			if (L) break;
		}
		if (!L) {                                         // very long notes: a fair picture, and the words carry on over the page
			const across = under(0.85);
			across.picH = ratio ? Math.min(width / ratio, 260) : 0; across.picW = across.picH * ratio;
			L = across;
		}

		const line = (x, at, w2) => stroke(job, LINE, THIN, x, at, x + w2, at);
		const drawRow = (r, x, at, w2) => {
			line(x, at, w2);
			put(job, r.label, x, at + PAD + (r.above ? 0 : 0.7), ST.small);
			const vx = r.above ? x : x + LABEL, vy = at + PAD + (r.above ? leading(ST.small) : 0);
			r.lines.forEach((s, i) => put(job, s, vx, vy + i * leading(r.value), r.value));
		};
		const run = (list, x, w2, from) => {
			let at = from;
			for (const r of list) {
				if (at + r.height <= bottom) { drawRow(r, x, at, w2); at += r.height; continue; }
				/* longer than the page: it carries on, line by line */
				let rest = r.lines;
				while (rest.length) {
					const fits = Math.floor((bottom - at - 2 * PAD) / leading(r.value));
					if (fits < 1) { newPage(job); at = M; continue; }
					const part = Object.assign({}, r, { lines: rest.slice(0, fits) });
					drawRow(part, x, at, w2);
					at += part.lines.length * leading(r.value) + 2 * PAD; rest = rest.slice(fits);
				}
			}
			return at;
		};

		let y = top;
		const picture = L.picH ? await photo(job, w.picture, L.picW + 0.5, L.picH) : null;
		if (L.side) {
			if (picture) place(job, picture, M, y);
			const end = run(L.beside, M + L.picW + GUTTER, L.sideW, y);
			run(L.rest, M, width, Math.max(y + L.picH, end) + 14);
		} else {
			if (picture) { place(job, picture, M + (width - picture.w) / 2, y); y += picture.h + 18; }
			if (L.two) y = Math.max(run(L.a, M, L.column, y), run(L.b, M + width - L.column, L.column, y));
			else y = run(L.b, M, width, run(L.a, M, width, y));
			run(L.l, M, width, y + (L.a.length || L.b.length ? 10 : 0));
		}

		const pages = job.doc.getNumberOfPages();
		if (pages > 1) for (let n = 1; n <= pages; n++) {
			job.doc.setPage(n);
			put(job, T.page(n, pages), job.W - M, footTop(job), ST.foot, 'right');
		}
		return finish(job, (mine ? EN.sheetFile : EN.passSheetFile) + ' ' + (str(w.artist) || EN.unknown) + ' ' + (str(w.title) || EN.untitled), artistOf(w) + ' · ' + titleOf(w), 0);
	}

	/* ---------- the collection as a book ---------- */
	/* Version 'pass' carries no price, value, house or room: those lines are only ever built for 'me'. */
	async function book(options) {
		const o = options || {};
		const mine = o.version === 'me';
		const job = start(o.paper), c = await collection();
		const works = c.works.filter(w => !gone(w)).sort(byName);
		const width = job.W - 2 * M, centre = job.W / 2;

		const name = str(o.name);
		const cover = stack(job, width - 40);
		const big = { size: 30, face: 'bold' };
		if (name) cover.add(name, big).add(T.collection, { size: 15, color: SOFT }, 8);
		else cover.add(T.collection, big);
		cover.draw(M + 20, job.H * 0.36, 'center');
		const after = job.H * 0.36 + cover.height + 26;
		stroke(job, INK, HEAVY, centre - 18, after, centre + 18, after);
		put(job, T.works(works.length), centre, after + 16, ST.date, 'center');
		put(job, writeDate(job.today), centre, footTop(job), ST.foot, 'center');

		/* the picture has the same box on every page; the words start at the same height under it */
		const boxTop = M + 8, captionH = mine ? 190 : 140;
		const boxH = job.H - boxTop - captionH - M - 20;
		const number = () => put(job, String(job.doc.getNumberOfPages()), centre, footTop(job), ST.foot, 'center');
		for (const w of works) {
			/* a work with two pictures has the one of its wall on a page before its own; no page is ever left empty */
			const wall = o.wallPhotos && !await onePicture(w) ? await photo(job, w.wall, width, boxH) : null;
			if (wall) { newPage(job); place(job, wall, centre - wall.w / 2, boxTop + (boxH - wall.h) / 2); number(); }
			newPage(job);
			const picture = await photo(job, w.picture, width, boxH);
			if (picture) place(job, picture, centre - picture.w / 2, boxTop + (boxH - picture.h) / 2);
			const words = stack(job, width - 40).add([titleOf(w), str(w.year)].filter(Boolean).join(', '), { size: 14, face: 'bold' }, 0, 3)
				.add(artistOf(w), ST.sub, 3, 2)
				.add(str(w.medium), ST.fact, 5, 3)
				.add(flow(' · ', ...workSizes(w)), ST.fact, 1, 2);
			if (mine) {
				const house = c.houseName(w.house), room = c.roomName(w.room);
				let gap = 12;
				const line = text => { words.add(text, ST.small, gap, 2); if (flat(text)) gap = 1; };
				line(house || room ? flow(' · ', T.hangs + ': ' + (house || room), house ? room : '') : '');
				line(statusFlow(w));
				line(str(w.paid) ? T.paid + ': ' + amount(w.paid, w.paidCurrency) : '');
				line(str(w.value) ? flow(', ', T.value + ': ' + amount(w.value, w.valueCurrency), str(w.valueOn) ? T.asOf + ' ' + typedDate(w.valueOn) : '') : '');
			}
			words.draw(M + 20, boxTop + boxH + 24, 'center');
			number();
		}
		const file = mine ? EN.bookFile : EN.passFile;
		return finish(job, file, name ? name + ' · ' + T.collection : T.collection, c.drafts.length);
	}

	/* ---------- the same page on screen ---------- */
	const SCREEN = 'Helvetica, Arial, "Liberation Sans", sans-serif';
	const KEEP_DOTS = 12e6;                      // opened pictures kept between draws, counted in picture dots
	const turns = new WeakMap();                 // the latest draw asked of each canvas
	function blobOfData(url) {
		const raw = atob(url.slice(url.indexOf(',') + 1)), bytes = new Uint8Array(raw.length);
		for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
		return new Blob([bytes], { type: 'image/png' });
	}
	function opened(paper, mark) {
		let had = paper.open.get(mark.key);
		if (had) paper.open.delete(mark.key);        // back in as the newest
		else {
			had = { dots: 0, bitmap: null };
			had.bitmap = createImageBitmap(mark.kind === 'picture' ? paper.photos.get(mark.key) : blobOfData(mark.data))
				.then(b => { had.dots = b.width * b.height; return b; },
					e => { paper.open.delete(mark.key); throw e; });      // tried again at the next draw
		}
		paper.open.set(mark.key, had);
		return had.bitmap;
	}
	function letGo(paper) {
		let dots = 0;
		paper.open.forEach(x => { dots += x.dots; });
		for (const [key, x] of paper.open) {
			if (dots <= KEEP_DOTS) return;
			dots -= x.dots; paper.open.delete(key);
			x.bitmap.then(b => b.close(), () => {});
		}
	}
	function paint(g, mark, bitmap) {
		if (mark.kind === 'text') {
			g.font = (mark.face === 'italic' ? 'italic ' : '') + (mark.face === 'bold' ? '700 ' : '400 ') + mark.size + 'px ' +
				(mark.face === 'serif' || mark.face === 'italic' ? '"Times New Roman", Times, serif' : SCREEN);
			g.fillStyle = 'rgb(' + mark.color.join(',') + ')';
			g.textAlign = mark.align;                // the same edge or middle as on paper, whatever this font measures
			g.fillText(mark.line, mark.x, mark.y, mark.w * 1.002);   // a wider font is narrowed to the room the PDF gave
		} else if (mark.kind === 'line') {
			g.strokeStyle = 'rgb(' + mark.color.join(',') + ')'; g.lineWidth = mark.thick;
			g.beginPath(); g.moveTo(mark.x1, mark.y1); g.lineTo(mark.x2, mark.y2); g.stroke();
		} else if (mark.kind === 'box') {
			g.fillStyle = 'rgb(' + mark.color.join(',') + ')';
			g.beginPath();
			if (mark.round && g.roundRect) g.roundRect(mark.x, mark.y, mark.w, mark.h, mark.round); else g.rect(mark.x, mark.y, mark.w, mark.h);
			g.fill();
		} else g.drawImage(bitmap, mark.x, mark.y, mark.w, mark.h);
	}
	async function draw(result, page, canvas, cssWidth) {
		const paper = result && result._paper;
		if (!paper) throw new Error('There is no paper to draw.');
		if (!Number.isInteger(page) || page < 1 || page > result.pages) throw new RangeError('There is no page ' + page + '.');
		if (!(cssWidth > 0)) throw new RangeError('A width is needed.');
		const turn = (turns.get(canvas) || 0) + 1;
		turns.set(canvas, turn);
		const height = cssWidth * paper.H / paper.W, marks = paper.marks[page - 1] || [];
		const size = { width: cssWidth, height, pages: result.pages };
		paper.busy++;
		try {
			const bitmaps = await Promise.all(marks.map(m => m.kind === 'picture' || m.kind === 'letters' ? opened(paper, m) : null));
			if (turns.get(canvas) !== turn) return size;        // a later page was asked of this canvas; it wins
			const ratio = Math.min(3, window.devicePixelRatio || 1);
			canvas.width = Math.max(1, Math.round(cssWidth * ratio)); canvas.height = Math.max(1, Math.round(height * ratio));
			canvas.style.width = cssWidth + 'px'; canvas.style.height = height + 'px';
			const g = canvas.getContext('2d');
			g.setTransform(1, 0, 0, 1, 0, 0);
			g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
			g.setTransform(canvas.width / paper.W, 0, 0, canvas.height / paper.H, 0, 0);
			g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
			g.textBaseline = 'alphabetic'; g.direction = 'ltr';
			if ('fontKerning' in g) g.fontKerning = 'none';     // the PDF's letters are not kerned
			marks.forEach((m, i) => paint(g, m, bitmaps[i]));
			return size;
		} finally {
			if (!--paper.busy) letGo(paper);
		}
	}

	window.CPaper = { language, locale: () => locales()[0], firstPaper, insurance, insuranceRows, sheet, book, draw };
})();
