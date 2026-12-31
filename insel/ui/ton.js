// The bot's voice at the island: raw PCM (16 bit, mono) as it comes from main (insel/vorlesen.js), one sentence right after
// the other. Quiet within a blink, without a click. Classic script → window.SpaceTon.erstellen(...).
(function () {
  const VORLAUF_S = 0.08;  // so the second piece is there before the first one ends
  const LEISE_S = 0.02;

  /** @param {{ gehoert: (m: { nr: number, satz: number }) => void, Kontext?: typeof AudioContext }} o */
  function erstellen({ gehoert, Kontext = window.AudioContext }) {
    let c = null;
    let r = null; // { nr, laut, ab, rest, quellen: source → where it ends }

    function still() {
      if (!r) return;
      const { laut, quellen } = r;
      r = null;
      laut.gain.setTargetAtTime(0, c.currentTime, LEISE_S / 4);
      for (const [q, ende] of quellen) { q.onended = null; q.stop(Math.min(ende, c.currentTime + LEISE_S)); }
    }

    function stueck(m) {
      if (!m || m.still) { still(); return; }
      if (!r || r.nr !== m.nr) {
        still();
        if (!c) c = new Kontext();
        if (c.state === 'suspended') void c.resume();
        const laut = c.createGain();
        laut.connect(c.destination);
        r = { nr: m.nr, laut, ab: 0, rest: null, quellen: new Map() };
      }
      const jetzt = r;
      if (m.ende) {
        jetzt.rest = null;
        // Heard when its last piece is over, also when that already was
        const q = c.createBufferSource();
        q.buffer = c.createBuffer(1, 1, m.rate || 24000);
        q.connect(jetzt.laut);
        q.onended = () => { jetzt.quellen.delete(q); if (r === jetzt) gehoert({ nr: m.nr, satz: m.satz }); };
        jetzt.quellen.set(q, Infinity);
        q.start(Math.max(jetzt.ab, c.currentTime));
        return;
      }
      // A piece may end in the middle of a sample
      let b = m.daten;
      if (jetzt.rest !== null) { const n = new Uint8Array(b.length + 1); n[0] = jetzt.rest; n.set(b, 1); b = n; }
      const zahl = b.length >> 1;
      jetzt.rest = b.length % 2 ? b[b.length - 1] : null;
      if (!zahl) return;
      const sicht = new DataView(b.buffer, b.byteOffset, zahl * 2);
      const puffer = c.createBuffer(1, zahl, m.rate);
      const proben = puffer.getChannelData(0);
      for (let i = 0; i < zahl; i++) proben[i] = sicht.getInt16(i * 2, true) / 32768;
      const q = c.createBufferSource();
      q.buffer = puffer;
      q.connect(jetzt.laut);
      q.onended = () => jetzt.quellen.delete(q);
      // Late: a short breath, then on
      if (jetzt.ab < c.currentTime) jetzt.ab = c.currentTime + VORLAUF_S;
      q.start(jetzt.ab);
      jetzt.ab += puffer.duration;
      // Its end is said aloud: by itself Chromium (152) misses it for about every tenth piece by a rounding error and repeats
      // the last 128 samples for some 45 ms over the next one. Not as a third argument of start: at 44.1 kHz a sample is lost
      q.stop(jetzt.ab);
      jetzt.quellen.set(q, jetzt.ab);
    }

    return { stueck, get laeuft() { return !!r; }, get kontext() { return c; } };
  }

  window.SpaceTon = { erstellen };
})();
