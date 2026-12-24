// Frames and labels, in points of this display. Always click-through (steuern.js), so nothing here can be pressed.
(function () {
  const RAND = 4;
  const ABSTAND = 8;
  window.spaceSteuern.onMarken((liste) => {
    document.body.querySelectorAll('.marke, .wort').forEach((e) => e.remove());
    for (const m of liste) {
      const r = document.createElement('div');
      r.className = 'marke';
      Object.assign(r.style, { left: `${m.x - RAND}px`, top: `${m.y - RAND}px`, width: `${m.breite + 2 * RAND}px`, height: `${m.hoehe + 2 * RAND}px` });
      document.body.append(r);
      if (!m.text) continue;
      const w = document.createElement('div');
      w.className = 'wort';
      w.textContent = m.text;
      document.body.append(w);
      // Above the frame, below it at the top edge of the screen, never outside
      const width = w.offsetWidth, height = w.offsetHeight; // without the scale of the entrance
      const oben = m.y - RAND - ABSTAND - height;
      w.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, m.x + m.breite / 2 - width / 2))}px`;
      w.style.top = `${oben >= 8 ? oben : Math.min(innerHeight - height - 8, m.y + m.hoehe + RAND + ABSTAND)}px`;
    }
  });
})();
