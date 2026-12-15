// Installer probe (installer-probe.ps1): what the app window loads after a link of the app's own scheme (einladung.js).
// Reads the page targets of the DevTools port; the app runs with app.space-media.ch resolving to nothing, so the window
// tries the address and no request leaves the machine.
//
// node link-probe.cjs warten <port> <url ends with, «-» = any page> <seconds>   exit 0 when a page shows it
// node link-probe.cjs nie <port> <url contains> <seconds>                        exit 0 when none shows it that long

const [modus, port, text, sekunden] = process.argv.slice(2);
const ende = Date.now() + Number(sekunden) * 1000;

async function seiten() {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(3000) });
    return (await r.json()).filter((t) => t.type === 'page').map((t) => t.url);
  } catch {
    return [];
  }
}

(async () => {
  let zuletzt = [];
  while (Date.now() < ende) {
    zuletzt = await seiten();
    if (modus === 'warten' && zuletzt.some((u) => text === '-' || u.endsWith(text))) {
      console.log(`Fenster lädt: ${zuletzt.join(' | ')}`);
      process.exit(0);
    }
    if (modus === 'nie' && zuletzt.some((u) => u.includes(text))) {
      console.log(`Fenster lädt, was es nie dürfte: ${zuletzt.join(' | ')}`);
      process.exit(1);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log(`nach ${sekunden} s: ${zuletzt.join(' | ') || 'keine Seite'}`);
  process.exit(modus === 'nie' ? 0 : 1);
})();
