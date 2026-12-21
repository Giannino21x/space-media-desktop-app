// Update server for the installer probe on 127.0.0.1:8765: serves the files of one folder (latest.yml, installer,
// blockmaps), with byte ranges (also several in one request) for the updater's differential download, and logs every
// request. The first latest.yml (Mac: latest-mac.yml) answers after a delay, like a slow network: the app's page loads first, so the banner
// has a page to appear in.
// Use: node update-server.cjs <folder> [delay ms]
const http = require('http');
const fs = require('fs');
const path = require('path');

const dir = process.argv[2];
const verzoegerung = Number(process.argv[3] || 0);
let ersteLatest = true;

http.createServer((req, res) => {
  const name = path.basename(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const datei = path.join(dir, name);
  console.log(new Date().toISOString(), req.method, req.url, req.headers.range || '');
  const antworten = () => {
    if (!name || !fs.existsSync(datei)) { res.writeHead(404); res.end(); return; }
    const groesse = fs.statSync(datei).size;
    const bereiche = [...(req.headers.range || '').matchAll(/(\d+)-(\d*)/g)].map((m) => [Number(m[1]), m[2] ? Number(m[2]) : groesse - 1]);
    if (bereiche.length === 1) {
      const [a, e] = bereiche[0];
      res.writeHead(206, { 'content-range': `bytes ${a}-${e}/${groesse}`, 'content-length': e - a + 1 });
      fs.createReadStream(datei, { start: a, end: e }).pipe(res);
      return;
    }
    if (bereiche.length > 1) {
      // several ranges at once (the updater's differential download): multipart/byteranges, as GitHub answers
      const grenze = 'probe-grenze-8765';
      const fd = fs.openSync(datei, 'r');
      const teile = bereiche.map(([a, e]) => {
        const b = Buffer.alloc(e - a + 1);
        fs.readSync(fd, b, 0, b.length, a);
        return Buffer.concat([Buffer.from(`\r\n--${grenze}\r\ncontent-type: application/octet-stream\r\ncontent-range: bytes ${a}-${e}/${groesse}\r\n\r\n`), b]);
      });
      fs.closeSync(fd);
      const body = Buffer.concat([...teile, Buffer.from(`\r\n--${grenze}--\r\n`)]);
      res.writeHead(206, { 'content-type': `multipart/byteranges; boundary=${grenze}`, 'content-length': body.length });
      res.end(body);
      return;
    }
    res.writeHead(200, { 'content-length': groesse });
    fs.createReadStream(datei).pipe(res);
  };
  if (/^latest(-mac)?\.yml$/.test(name) && ersteLatest) { ersteLatest = false; setTimeout(antworten, verzoegerung); } else antworten();
}).listen(8765, '127.0.0.1', () => console.log('bereit', process.pid));
