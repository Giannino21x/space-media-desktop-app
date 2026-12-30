// The desktop app talks only to the app itself or, unpacked, to localhost (connector.js connectorOrigin). For the cases on
// staging this stands on localhost and passes every request on, so the shell stays as it is and the server sees its own host.
//   node steuern/probe/staging-tuer.cjs https://<staging> [port, 3100]
//   then: SPACE_USER_DATA=<new folder> SPACE_DEV_URL=http://localhost:3100 npm run dev
// A protected deployment: its bypass value in SPACE_STAGING_ZUGANG. Never the live app. Opens nothing, writes nothing down.
const http = require('node:http');
const https = require('node:https');

const LIVE = ['app.space-media.ch', 'space-media-app.vercel.app'];

function zielLesen(roh) {
  const u = new URL(roh);
  if (u.protocol !== 'https:') throw new Error('Nur https.');
  if (LIVE.includes(u.hostname.replace(/\.$/, ''))) throw new Error('Nie die Produktion.');
  return u;
}

/** `ziel`: URL of the deployment; `zugang`: value that lets a request through its protection */
function createTuer({ ziel, zugang, modul = https }) {
  const nachDraussen = (wert, hier) => (typeof wert === 'string' && wert.startsWith(hier) ? ziel.origin + wert.slice(hier.length) : wert);
  return http.createServer((q, r) => {
    const hier = `http://${q.headers.host}`;
    const kopf = { ...q.headers, host: ziel.host };
    for (const k of ['origin', 'referer']) if (kopf[k]) kopf[k] = nachDraussen(kopf[k], hier);
    if (zugang) kopf['x-vercel-protection-bypass'] = zugang;
    const hin = modul.request({ hostname: ziel.hostname, port: ziel.port || undefined, method: q.method, path: q.url, headers: kopf }, (a) => {
      const zurueck = { ...a.headers };
      delete zurueck['strict-transport-security'];
      if (typeof zurueck.location === 'string' && zurueck.location.startsWith(ziel.origin)) zurueck.location = hier + zurueck.location.slice(ziel.origin.length);
      if (zurueck['set-cookie']) zurueck['set-cookie'] = zurueck['set-cookie'].map((c) => c.replace(/;\s*(domain=[^;]*|secure)/gi, ''));
      r.writeHead(a.statusCode, zurueck);
      a.pipe(r);
    });
    // A stop in the window has to reach the server, and an answer cut off there must not look complete here
    r.on('close', () => { if (!r.writableEnded) hin.destroy(); });
    hin.on('error', () => { if (r.headersSent) r.destroy(); else r.writeHead(502).end(); });
    q.pipe(hin);
  });
}

module.exports = { createTuer, zielLesen };

if (require.main === module) {
  const port = Number(process.argv[3] || 3100);
  createTuer({ ziel: zielLesen(process.argv[2]), zugang: process.env.SPACE_STAGING_ZUGANG }).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
}
