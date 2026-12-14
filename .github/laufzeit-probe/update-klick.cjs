// The person's click on the update banner, over the test app's DevTools port: waits until the main window shows the
// banner «Update … bereit», reads its text and calls window.__electronRestart() (what the banner's click calls).
// Exit 0: banner seen and clicked. Exit 2: no banner within the time, restart through the same bridge anyway (the
// update had loaded before the page). Exit 1: no window with the bridge at all. The restart call is not awaited: the
// app quits before it can answer, and a wait for that answer never ends.
// Use: node update-klick.cjs <port> [seconds]
const port = process.argv[2];
const sekunden = Number(process.argv[3] || 180);
const warten = (ms) => new Promise((r) => setTimeout(r, ms));

const verbunden = new Map(); // target id → { ws, senden }
async function verbinden(ziel) {
  if (verbunden.has(ziel.id)) return verbunden.get(ziel.id);
  const ws = new WebSocket(ziel.webSocketDebuggerUrl);
  await new Promise((ok, nein) => { ws.addEventListener('open', ok); ws.addEventListener('error', nein); });
  let id = 0;
  // an answer within 5 s, else undefined (a window that closes or navigates never answers)
  const senden = (ausdruck) => new Promise((ok) => {
    const n = ++id;
    const frist = setTimeout(() => { ws.removeEventListener('message', h); ok(undefined); }, 5000);
    function h(e) {
      const m = JSON.parse(e.data);
      if (m.id === n) { clearTimeout(frist); ws.removeEventListener('message', h); ok(m.result && m.result.result ? m.result.result.value : undefined); }
    }
    ws.addEventListener('message', h);
    try { ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: ausdruck } })); } catch { clearTimeout(frist); ok(undefined); }
  });
  const v = { ws, senden };
  verbunden.set(ziel.id, v);
  return v;
}

async function seiten() {
  try {
    const liste = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    return liste.filter((t) => t.type === 'page' && !t.url.startsWith('devtools://'));
  } catch { return []; }
}

(async () => {
  const ende = Date.now() + sekunden * 1000;
  let mitBruecke = null;
  while (Date.now() < ende) {
    for (const ziel of await seiten()) {
      let v;
      try { v = await verbinden(ziel); } catch { continue; }
      const stand = await v.senden("JSON.stringify({ b: typeof window.__electronRestart === 'function', t: (document.getElementById('space-update-banner') || {}).innerText || '' })");
      if (!stand) continue;
      const { b, t } = JSON.parse(stand);
      if (b) mitBruecke = { v, url: ziel.url };
      if (b && t) {
        console.log('Fenster', ziel.url);
        console.log('Banner:', t.trim());
        void v.senden('window.__electronRestart()');
        console.log('Neustart über das Banner ausgelöst');
        await warten(500);
        process.exit(0);
      }
    }
    await warten(1000);
  }
  if (!mitBruecke) { console.log('kein Fenster mit window.__electronRestart'); process.exit(1); }
  console.log('kein Banner in', sekunden, 's, Fenster', mitBruecke.url, ': Neustart über dieselbe Brücke');
  void mitBruecke.v.senden('window.__electronRestart()');
  await warten(500);
  process.exit(2);
})();
