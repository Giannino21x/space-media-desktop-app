// No probe ever touches a real device of the person: microphone, camera, speakers, clipboard, screen recording, keyboard
// and mouse hook (rule of 24.12.2026: a probe had opened the microphone for a moment). The invisible desktop is no
// protection for these, it shares them with hers. nebenan.cjs starts Electron with SCHALTER; `nurScheingeraete()`, called by
// `nurNebenan()`, ends a probe that runs without them and puts stand-ins in the place of the rest.
const Module = require('node:module');
const path = require('node:path');

const JA_VON_SELBST = 'use-fake-ui-for-media-stream';
const SCHALTER = ['use-fake-device-for-media-stream', JA_VON_SELBST, 'mute-audio'];
// The one script that needs the question itself: with that switch Chromium answers every request for a screen by itself, with
// a made-up picture, and the shell is never asked. Microphone and camera stay made up without it. What the shell hands out is
// then replaced: a page gets the picture of itself, never a screen, a window or the sound of the computer (scheinBildschirm).
const MIT_FRAGE = 'teilen-lauf.cjs';

/** → the switches that are missing */
const fehlende = (commandLine) => SCHALTER.filter((s) => !commandLine.hasSwitch(s));

/** A clipboard in memory, empty at the start */
function scheinAblage(clipboard) {
  let text = '';
  const schein = {
    readText: () => text, writeText: (t) => { text = String(t); }, clear: () => { text = ''; },
    read: () => '', write: (d) => { text = String((d && d.text) || ''); }, availableFormats: () => (text ? ['text/plain'] : []),
  };
  const nein = () => { throw new Error('Probe: keine echte Zwischenablage'); };
  const namen = new Set([...Object.keys(schein), ...Object.getOwnPropertyNames(clipboard), ...Object.getOwnPropertyNames(Object.getPrototypeOf(clipboard) || {})]);
  for (const n of namen) if (n !== 'constructor' && (schein[n] || typeof clipboard[n] === 'function')) Object.defineProperty(clipboard, n, { value: schein[n] || nein, configurable: true });
}

/** The hook hears nobody and presses nothing; a probe may still `emit` what it wants to pretend. `hoeren`: it listens (ein-lauf.cjs) */
function scheinHaken(uIOhook, hoeren = false) {
  if (!hoeren) { uIOhook.start = () => {}; uIOhook.stop = () => {}; }
  for (const n of ['keyTap', 'keyToggle']) uIOhook[n] = () => { throw new Error('Probe: keine echten Tasten'); };
}

/**
 * Every session: `gegeben` keeps what the shell would have handed out. Chromium's older way (getUserMedia with
 * chromeMediaSource) names a source itself and never asks a picker: a yes to it ends the page at once, before a picture reaches
 * it. Did the shell not do that on its own, `gegeben` gets { vorbei: true }, and the run is red.
 */
const gegeben = [];
function scheinBildschirm(app) {
  app.on('session-created', (s) => {
    let gefragt = false; // Electron reads the option below inside the yes, when it goes on to a picker
    const recht = s.setPermissionRequestHandler;
    s.setPermissionRequestHandler = (fn) => recht.call(s, (wc, was, antworten, details) => (fn || ((_w, _r, ja) => ja(true)))(wc, was, (ja) => {
      if (!ja || was !== 'media' || (details.mediaTypes || []).length) { antworten(ja); return; }
      gefragt = false;
      const ende = wc.forcefullyCrashRenderer;
      let beendet = false;
      wc.forcefullyCrashRenderer = () => { beendet = true; ende.call(wc); };
      antworten(true);
      process.nextTick(() => {
        delete wc.forcefullyCrashRenderer;
        if (wc.forcefullyCrashRenderer !== ende) wc.forcefullyCrashRenderer = ende;
        if (gefragt || beendet) return;
        gegeben.push({ vorbei: true });
        if (!wc.isDestroyed()) wc.forcefullyCrashRenderer();
      });
    }, details));
    s.setPermissionRequestHandler(null);
    const echt = s.setDisplayMediaRequestHandler;
    s.setDisplayMediaRequestHandler = (fn, opts) => echt.call(s, fn && ((frage, antworten) => fn(frage, (strom) => {
      gegeben.push(strom);
      antworten(strom && { video: frage.frame });
    })), { get useSystemPicker() { gefragt = true; return !!(opts && opts.useSystemPicker) && false; } });
  });
}

function nurScheingeraete({ hoeren = false } = {}) {
  const laden = Module._load;
  Module._load = function schein(name, ...rest) {
    const m = laden.call(this, name, ...rest);
    if (name === 'uiohook-napi' && !m.uIOhook.schein) { scheinHaken(m.uIOhook, hoeren); m.uIOhook.schein = true; }
    return m;
  };
  if (!process.versions.electron) return;
  const { app, clipboard, desktopCapturer } = require('electron');
  let fehlt = fehlende(app.commandLine);
  const skript = process.argv.slice(1).find((a) => !a.startsWith('--')) || '';
  if (fehlt.join() === JA_VON_SELBST && path.resolve(skript) === path.join(__dirname, MIT_FRAGE)) { scheinBildschirm(app); fehlt = []; }
  if (fehlt.length) {
    console.error(`Nur mit Scheingeräten (es fehlt: ${fehlt.join(', ')}): node steuern/probe/nebenan.cjs <skript>`);
    process.exit(2);
  }
  // The scripts count their own arguments from the script's name on
  process.argv = process.argv.filter((a) => !SCHALTER.includes(a.replace(/^--/, '')) && !a.startsWith('--force-device-scale-factor='));
  scheinAblage(clipboard);
  desktopCapturer.getSources = async () => { throw new Error('Probe: keine Aufnahme des Bildschirms'); };
}

module.exports = { JA_VON_SELBST, MIT_FRAGE, SCHALTER, fehlende, gegeben, scheinBildschirm, nurScheingeraete, scheinAblage, scheinHaken };
