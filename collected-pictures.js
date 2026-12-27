/* Collected · the picture code. Opens a photo, finds the four corners of a work, straightens it and makes the stored sizes.
 * Everything happens on this device. No screens here. Load after squared.js (its engine is window.Squared).
 *
 * The opening, the corner finding and the slicing of long work follow squared-app.js. Points are in the pixels of the canvas
 * given to the function, in the order top left, top right, bottom right, bottom left.
 */
(function () {
	'use strict';
	var SQ = window.Squared;
	var UA = navigator.userAgent || '';
	var IOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
	var MAXPX = IOS ? 16e6 : 40e6;            // the most pixels a working canvas may have, as in Squared: a larger photo is shrunk on opening
	var PREV = 1600, SMALL = 480;             // the two copies Squared looks for corners on
	var QUALITY = 0.9, SMALL_QUALITY = 0.85;
	var PDF_MAX = 15 * 1024 * 1024;

	function fail(code, message) { var e = new Error(message || code); e.code = code; return e; }
	function tick() { return new Promise(function (r) { setTimeout(r, 0); }); }
	function canvasOf(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
	function drop(c) { c.width = c.height = 1; }                                  // gives the canvas's memory back at once
	function context(c) {
		var g = c.getContext('2d', { willReadFrequently: true });
		if (!g) throw fail('NO_MEMORY', 'The device could not make a picture this large.');
		g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
		return g;
	}
	function fit(w, h, long) { var k = Math.min(1, long / Math.max(w, h)); return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }; }
	function sizeOf(src) { return { w: src.naturalWidth || src.width, h: src.naturalHeight || src.height }; }

	/* A smaller copy of the rectangle (sx, sy, sw, sh) of a picture, halved step by step so fine detail averages cleanly.
	   White lies underneath, because a JPEG has no see-through parts. */
	function scaled(src, sx, sy, sw, sh, tw, th) {
		var from = src, x = sx, y = sy, w = sw, h = sh, c, g, nw, nh;
		function draw(dw, dh) {
			c = canvasOf(dw, dh); g = context(c);
			g.fillStyle = '#fff'; g.fillRect(0, 0, dw, dh);
			g.drawImage(from, x, y, w, h, 0, 0, dw, dh);
			if (from !== src) drop(from);
		}
		while (w / 2 >= tw * 1.0001 && h / 2 >= th * 1.0001) {
			nw = Math.max(tw, Math.round(w / 2)); nh = Math.max(th, Math.round(h / 2));
			draw(nw, nh); from = c; x = 0; y = 0; w = nw; h = nh;
		}
		draw(tw, th);
		return c;
	}

	/* ---------- opening ---------- */
	/* the photo, the right way up */
	function decode(file) {
		function viaImg() {
			return new Promise(function (ok, no) {
				var url = URL.createObjectURL(file), img = new Image();
				img.onload = function () { ok(img); };
				img.onerror = function () { URL.revokeObjectURL(url); no(fail('CANT_OPEN', 'This browser cannot open that photo.')); };
				img.src = url;
			});
		}
		if (window.createImageBitmap) {
			return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(file); }).catch(viaImg);
		}
		return viaImg();
	}
	function release(src) { try { if (src.close) src.close(); else if (src.src && src.src.indexOf('blob:') === 0) URL.revokeObjectURL(src.src); } catch (e) {} }

	async function open(file) {
		if (!(file instanceof Blob) || !file.size) throw fail('CANT_OPEN', 'There is no photo in that file.');
		var src = await decode(file);
		try {
			var n = sizeOf(src);
			if (!n.w || !n.h) throw fail('CANT_OPEN', 'This browser cannot open that photo.');
			var k = Math.min(1, Math.sqrt(MAXPX / (n.w * n.h)));
			var W = Math.max(1, Math.round(n.w * k)), H = Math.max(1, Math.round(n.h * k));
			await tick();
			var c = canvasOf(W, H), g = context(c);
			g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
			g.drawImage(src, 0, 0, n.w, n.h, 0, 0, W, H);
			return { canvas: c, width: W, height: H };
		} finally { release(src); }
	}

	/* ---------- the four corners ---------- */
	function scaleQ(q, k) { return q.map(function (p) { return { x: p.x * k, y: p.y * k }; }); }
	function outline(corners, scale) { return scaleQ(corners, scale); }

	/* The same steps as Squared, with a pause between them so the page can answer. */
	async function find(canvas, options) {
		var keepFrame = !options || options.keepFrame !== false;
		var W = canvas.width, H = canvas.height, p = fit(W, H, PREV);
		var prev = scaled(canvas, 0, 0, W, H, p.w, p.h);
		var prevData = context(prev).getImageData(0, 0, p.w, p.h);
		var s = fit(p.w, p.h, SMALL), small = scaled(prev, 0, 0, p.w, p.h, s.w, s.h);
		var smallData = context(small).getImageData(0, 0, s.w, s.h);
		drop(prev); drop(small);
		await tick();
		var det = SQ.detect(smallData);
		if (!det.found) return { corners: SQ.inset(W, H), found: false, confidence: det.confidence };
		await tick();
		var q = SQ.refine(prevData, scaleQ(det.corners, p.w / s.w), Math.max(8, p.w * 0.01)).corners;
		await tick();
		var fr = SQ.frame(prevData, q);
		if (!fr) {                                        // a picture behind a mat: the frame stands well outside it
			await tick();
			var around = SQ.around(prevData, q);
			if (around) fr = { outer: around.outer, inner: q };
		}
		var chosen = fr ? (keepFrame ? fr.outer : fr.inner) : q;
		return { corners: scaleQ(chosen, W / p.w), found: true, confidence: det.confidence };
	}

	/* ---------- making the pictures ---------- */
	function toBlob(c, quality) {
		return new Promise(function (ok, no) {
			c.toBlob(function (b) { if (b) ok(b); else no(fail('NO_MEMORY', 'The picture could not be made.')); }, 'image/jpeg', quality);
		});
	}
	async function jpeg(c, quality) {
		var out = { blob: null, width: c.width, height: c.height };
		out.blob = await toBlob(c, quality);
		drop(c);
		return out;
	}
	function shrunk(src, side, quality) {
		var n = sizeOf(src), s = fit(n.w, n.h, side);
		return jpeg(scaled(src, 0, 0, n.w, n.h, s.w, s.h), quality);
	}

	async function straighten(canvas, corners, options) {
		var maxSide = (options && options.maxSide) || 2000;
		var W = canvas.width, H = canvas.height;
		if (!corners || corners.length !== 4 || !SQ.isConvex(corners)) throw fail('BAD_CORNERS', 'The four corners do not make a four sided shape.');
		var q = SQ.tuck(corners, Math.max(1.5, Math.max(W, H) / 650));              // a hair inside the dots, so no line of wall is left along an edge
		var ratio = SQ.aspect(corners, W, H);                                       // the shape comes from the photo alone
		var full = SQ.outSize(q, ratio, MAXPX, 8192), size = SQ.outSize(q, ratio, MAXPX, maxSide);
		/* Only the part of the photo round the work is read, and it is first shrunk to a little more than the finished picture needs.
		   That saves memory, and fine detail averages cleanly instead of turning into speckle. */
		var xs = q.map(function (p) { return p.x; }), ys = q.map(function (p) { return p.y; });
		var x0 = Math.max(0, Math.min(W - 2, Math.floor(Math.min.apply(null, xs)) - 3)), y0 = Math.max(0, Math.min(H - 2, Math.floor(Math.min.apply(null, ys)) - 3));
		var x1 = Math.min(W, Math.max(x0 + 2, Math.ceil(Math.max.apply(null, xs)) + 3)), y1 = Math.min(H, Math.max(y0 + 2, Math.ceil(Math.max.apply(null, ys)) + 3));
		var bw = x1 - x0, bh = y1 - y0;
		var k = Math.min(1, 1.25 * Math.max(size.width, size.height) / Math.max(full.width, full.height));
		var sw = Math.max(2, Math.round(bw * k)), sh = Math.max(2, Math.round(bh * k)), data;
		if (sw === bw && sh === bh) data = context(canvas).getImageData(x0, y0, bw, bh);
		else {
			var part = scaled(canvas, x0, y0, bw, bh, sw, sh);
			data = context(part).getImageData(0, 0, sw, sh);
			drop(part);
		}
		var moved = q.map(function (p) { return { x: (p.x - x0) * sw / bw, y: (p.y - y0) * sh / bh }; });
		var Wo = size.width, Ho = size.height, Hm = SQ.homography(moved, Wo, Ho);
		if (!Hm) throw fail('BAD_CORNERS', 'The four corners do not make a four sided shape.');
		var oc = canvasOf(Wo, Ho), og = context(oc), out = og.createImageData(Wo, Ho), y = 0, step = Math.max(1, Math.round(100000 / Wo));
		while (y < Ho) {                                                            // rows with pauses, as in Squared
			await tick();
			var t0 = Date.now();
			while (y < Ho && Date.now() - t0 < 40) { var next = Math.min(Ho, y + step); SQ.warpRows(data.data, sw, sh, Hm, out.data, Wo, y, next, 'cubic'); y = next; }
		}
		data = null; og.putImageData(out, 0, 0); out = null;
		return jpeg(oc, QUALITY);
	}

	async function asItIs(canvas, options) {
		await tick();
		return shrunk(canvas, (options && options.maxSide) || 2000, QUALITY);
	}

	async function stored(canvas, options) {
		await tick();
		var width = canvas.width;
		var out = await shrunk(canvas, (options && options.maxSide) || 2400, QUALITY);
		out.scale = out.width / width;
		return out;
	}

	async function small(source, options) {
		var side = (options && options.side) || 400, src = source;
		if (source instanceof Blob) src = await decode(source);
		await tick();
		try { return await shrunk(src, side, SMALL_QUALITY); }
		finally { if (src !== source) release(src); }
	}

	/* ---------- papers: receipts, certificates ---------- */
	function read(blob) {
		if (blob.arrayBuffer) return blob.arrayBuffer();
		return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = no; r.readAsArrayBuffer(blob); });
	}
	async function paper(file) {
		if (!(file instanceof Blob) || !file.size) throw fail('NOT_A_PAPER', 'That file is empty.');
		var name = file.name || '';
		var head = new Uint8Array(await read(file.slice(0, 1024))), text = '';
		for (var i = 0; i < head.length; i++) text += String.fromCharCode(head[i]);
		var picture = (head[0] === 0xFF && head[1] === 0xD8) || (head[0] === 0x89 && head[1] === 0x50);      // a JPEG or a PNG
		if (!picture && text.indexOf('%PDF-') >= 0) {
			if (file.size > PDF_MAX) throw fail('TOO_BIG', 'A PDF can be at most 15 MB.');
			var copy = new Blob([await read(file)], { type: 'application/pdf' });    // its own copy, so a later change to the file on disk does not matter
			return { blob: copy, type: 'application/pdf', name: name || 'paper.pdf', bytes: copy.size };
		}
		var src;
		try { src = await decode(file); }
		catch (e) {                                                                 // a photo this browser cannot open is told apart from a file that is no paper at all
			if (/^image\//.test(file.type) || /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp|tiff?)$/i.test(name)) throw fail('CANT_OPEN', 'This browser cannot open that photo.');
			throw fail('NOT_A_PAPER', 'A paper is a photo or a PDF.');
		}
		try {
			await tick();
			var out = await shrunk(src, 2000, QUALITY);
			return { blob: out.blob, type: 'image/jpeg', name: (name.replace(/\.[^.\/\\]*$/, '') || 'paper') + '.jpg', bytes: out.blob.size };
		} finally { release(src); }
	}

	window.CPic = { open: open, find: find, straighten: straighten, asItIs: asItIs, stored: stored, small: small, paper: paper, outline: outline };
})();
