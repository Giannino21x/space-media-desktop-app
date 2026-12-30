// Pictures of ein-lauf.cjs → one film: our own windows on a plain background with a drawn pointer, never the screen itself.
// Dead time (starting programs, waiting) is shortened to 700 ms. Needs ffmpeg.
// node steuern/probe/film.cjs <folder of the run> <film.mp4>
const { ausfuehren } = require('./starten.cjs');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const [von, ziel] = process.argv.slice(2).map((p) => path.resolve(p));
const PAUSE_MS = 700;
(async () => {
  const { buehne, film } = JSON.parse(fs.readFileSync(path.join(von, 'film.json'), 'utf8'));
  const B = buehne.width;
  const H = buehne.height;
  const zeilen = [];
  const pfeil = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="22" height="30"><path d="M2 2v21l5-5 4 9 4-2-4-8h7z" fill="#fff" stroke="#111" stroke-width="1.5"/></svg>');
  const bilder = path.join(von, 'film');
  fs.mkdirSync(bilder, { recursive: true });
  const malen = async (f, i) => {
    const lagen = [];
    for (const l of f.lagen) {
      const x = l.x - buehne.x;
      const y = l.y - buehne.y;
      const links = Math.max(0, -x);
      const oben = Math.max(0, -y);
      const breite = Math.min(B, x + l.width) - Math.max(0, x);
      const hoehe = Math.min(H, y + l.height) - Math.max(0, y);
      if (breite < 1 || hoehe < 1) continue;
      const ganz = await sharp(path.join(von, 'bilder', l.name)).resize(l.width, l.height, { fit: 'fill' }).png().toBuffer();
      lagen.push({ input: await sharp(ganz).extract({ left: links, top: oben, width: breite, height: hoehe }).png().toBuffer(), left: Math.max(0, x), top: Math.max(0, y) });
    }
    const p = { left: f.zeiger.x - buehne.x, top: f.zeiger.y - buehne.y };
    if (p.left >= 0 && p.top >= 0 && p.left < B - 22 && p.top < H - 30) lagen.push({ input: pfeil, ...p });
    await sharp({ create: { width: B, height: H, channels: 3, background: '#6d7b8c' } }).composite(lagen).png({ compressionLevel: 3 }).toFile(path.join(bilder, `${i}.png`));
  };
  for (let i = 0; i < film.length; i += 6) await Promise.all(film.slice(i, i + 6).map((f, k) => malen(f, i + k)));
  for (const [i, f] of film.entries()) {
    const dauer = Math.min(PAUSE_MS, (film[i + 1] || { t: f.t + PAUSE_MS }).t - f.t);
    zeilen.push(`file '${path.join(bilder, `${i}.png`).replace(/\\/g, '/')}'`, `duration ${(dauer / 1000).toFixed(3)}`);
  }
  zeilen.push(zeilen.at(-2));
  const liste = path.join(von, 'liste.txt');
  fs.writeFileSync(liste, zeilen.join('\n'));
  fs.mkdirSync(path.dirname(ziel), { recursive: true });
  ausfuehren('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', liste, '-vf', 'fps=20,pad=ceil(iw/2)*2:ceil(ih/2)*2,format=yuv420p', '-c:v', 'libx264', '-crf', '24', '-movflags', '+faststart', ziel], { stdio: 'inherit' });
  console.log(`${film.length} Bilder, ${Math.round(fs.statSync(ziel).size / 1024)} KB.`);
})();
