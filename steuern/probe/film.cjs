// Frames of host-lauf.cjs → one film and three stills: our own windows on a plain background, never the screen itself.
// node steuern/probe/film.cjs <folder with the frames> <target folder>   (needs ffmpeg)
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const [von, nach] = process.argv.slice(2).map((p) => path.resolve(p));
const B = 960;
const H = 720;
(async () => {
  fs.mkdirSync(nach, { recursive: true });
  const film = JSON.parse(fs.readFileSync(path.join(von, 'film.json'), 'utf8'));
  const zeilen = [];
  for (const [i, f] of film.entries()) {
    const lagen = [];
    const fenster = sharp(path.join(von, `${f.n}-fenster.png`));
    const { width, height } = await fenster.metadata();
    const links = Math.round((B - width) / 2);
    lagen.push({ input: await fenster.png().toBuffer(), left: links, top: 24 });
    if (f.marken) lagen.push({ input: await sharp(path.join(von, `${f.n}-marken.png`)).resize(width, height).png().toBuffer(), left: links, top: 24 });
    if (f.leiste) lagen.push({ input: await sharp(path.join(von, `${f.n}-leiste.png`)).resize(480).png().toBuffer(), left: (B - 480) / 2, top: H - 306 });
    const bild = path.join(von, `f${f.n}.png`);
    await sharp({ create: { width: B, height: H, channels: 3, background: '#6d7b8c' } }).composite(lagen).png().toFile(bild);
    zeilen.push(`file '${bild.replace(/\\/g, '/')}'`, `duration ${(((film[i + 1] || { t: f.t + 600 }).t - f.t) / 1000).toFixed(3)}`);
  }
  zeilen.push(zeilen.at(-2));
  fs.writeFileSync(path.join(von, 'liste.txt'), zeilen.join('\n'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(von, 'liste.txt'), '-vf', 'fps=20,format=yuv420p', '-c:v', 'libx264', '-crf', '26', '-movflags', '+faststart', path.join(nach, 'film.mp4')], { stdio: 'inherit' });
})();
