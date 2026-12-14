// Update server for the installer probe on 127.0.0.1:8765: serves the files of one folder (latest.yml, installer,
// blockmaps), with byte ranges for the updater's differential download, and logs every request. The first latest.yml
// answers after a delay, like a slow network: the app's page loads first, so the banner has a page to appear in.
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
    const r = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    if (r) {
      const a = Number(r[1]);
      const e = r[2] ? Number(r[2]) : groesse - 1;
      res.writeHead(206, { 'content-range': `bytes ${a}-${e}/${groesse}`, 'content-length': e - a + 1 });
      fs.createReadStream(datei, { start: a, end: e }).pipe(res);
      return;
    }
    res.writeHead(200, { 'content-length': groesse });
    fs.createReadStream(datei).pipe(res);
  };
  if (name === 'latest.yml' && ersteLatest) { ersteLatest = false; setTimeout(antworten, verzoegerung); } else antworten();
}).listen(8765, '127.0.0.1', () => console.log('bereit', process.pid));
