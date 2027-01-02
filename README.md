<table align="center"><tr><td align="center"><img src="docs/computer.webp" alt="Collected on a computer: the works of a collection, room by room, each with its picture, title and artist" width="420"><br><sub>On a computer</sub></td><td align="center"><img src="docs/phone.webp" alt="Collected on a phone: the same collection, room by room" width="200"><br><sub>On a phone</sub></td></tr></table>

<h1 align="center">Collected</h1>

<p align="center"><b>Photograph your art once. Get the insurance list and a book of your collection.</b></p>

<p align="center"><a href="https://unfunded.ai/collected/"><b>unfunded.ai/collected</b></a> · <a href="https://unfunded.ai/collected/setup/">How to use it</a> · Phone, tablet or computer · Works offline</p>

---

A collection built over years leaves its record in many places: photos on a phone, receipts in a drawer, certificates in a folder, and what you paid and where it came from in your head. When the insurer asks, or your family needs to know, it has to be put together from memory.

**Photograph a work where it hangs.** Collected finds it in the photo, straightens it and keeps both pictures: the work, and the work on your wall. Add as much or as little as you wish, then print the insurance list or a book of the collection.

Your record never leaves your device. No account, nothing sent anywhere.

## What it does

- **It starts with a photo.** Only the photo is needed. Every other line can wait, or stay empty.
- **Both pictures.** The work, straightened and isolated, and the work on your wall.
- **Everything about a work.** Its size, its room, whom you bought it from, what you paid and what you have since been told it is worth. Receipts, certificates and appraisals are kept with it.
- **More than one house.** See what hangs where, house by house and room by room.
- **The insurance list.** One house or all of them. Each work with its picture, its photo on the wall if you wish, its facts, what you paid and the value you entered, with a total for each currency.
- **The book.** The collection, one work to a page. For me carries prices, values, houses and rooms. To pass on leaves them out, and your notes too.
- **One work.** A page about a single work.
- **For the world.** Any currency, inches or centimeters, A4 or US Letter.
- **One backup file.** It holds the whole record. Save it wherever you like, and open it on another device.
- **English or Spanish,** with 51 answers you can search.

## Use it

Press **Get Collected** at [unfunded.ai/collected](https://unfunded.ai/collected/). It installs on a phone, a tablet or a computer, with its own icon, and works without internet.

Or from this folder: download it (green **Code** button, then **Download ZIP**) and unzip it. Collected needs a web address to keep its record and to work offline, so run `python3 -m http.server` in the folder and open `http://localhost:8000/Collected.html`.

## What is here

Plain JavaScript. No framework, no build step, no AI service. The only outside code is jsPDF, which writes the PDFs.

- `squared.js` is the engine from [Squared](https://github.com/unfunded-ai/squared): it finds the work in your photo and makes it straight and square. `collected-pictures.js` opens the photo and makes the stored pictures with it.
- `collected-store.js` keeps the record on your device, in the browser's own storage. Every read and every write goes through it.
- `collected-backup.js` writes and reads the backup file: a zip without compression that any zip program can open. A file is checked in full before anything on the device is touched.
- `collected-paper.js` makes the insurance list, the book and the page about one work, on your device. `jspdf.umd.min.js` is [jsPDF](https://github.com/parallax/jsPDF) (MIT).
- `collected-app.js` is the screens. `collected-install.js` and `collected-install.css` are the Home Screen steps. `collected-es.js` is the Spanish. `collected-help.js` and `collected-help-es.js` are the help. `collected.css` is the look. `sw.js` keeps the app's own files for offline use.
- Collected sends nothing. Its page allows no connection to anywhere (`connect-src 'none'`), so nothing you add can leave your device, and opening the app is not counted. On unfunded.ai we only see that the page was asked for, as for any page. How unfunded.ai counts: [Privacy](https://unfunded.ai/license/#privacy).

The collection in the pictures is made up: our own sample art, in rooms from [On View](https://github.com/unfunded-ai/on-view). The lettering of the logo is [Libre Caslon Text](https://github.com/impallari/Libre-Caslon-Text) (SIL Open Font License).

---

<p align="center"><a href="https://unfunded.ai/collected/"><b>unfunded.ai/collected</b></a> · <a href="https://unfunded.ai/apps/">All the apps</a> · <a href="https://unfunded.ai/journal/">Journal</a> · <a href="LICENSE">License</a></p>

<p align="center">Free for personal use (PolyForm Noncommercial 1.0.0): read it, change it, share it, just don't sell it.<br>Made at <a href="https://unfunded.ai"><b>unfunded.ai</b></a>. Real software by one person. AI writes the code: <a href="https://unfunded.ai/about/">how it is made</a>.</p>
