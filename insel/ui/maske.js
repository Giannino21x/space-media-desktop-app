// The frame round what is being pointed at. zeigen.js sends where it is (points of this window) or null.
(function () {
  const RAND = 4;
  const r = document.getElementById('rahmen');
  window.spaceInsel.onRahmen((d) => {
    if (!d) { r.classList.remove('an'); return; }
    // Glide only from element to element: from nothing it appears in its place
    r.classList.toggle('gleitet', r.classList.contains('an') && r.dataset.art === 'element' && d.art === 'element');
    r.dataset.art = d.art;
    if (d.farbe) r.style.setProperty('--farbe', d.farbe);
    // Never outside the screen: a frame round a whole window still shows all four sides
    const x = Math.max(2, d.x - RAND);
    const y = Math.max(2, d.y - RAND);
    r.style.left = `${x}px`;
    r.style.top = `${y}px`;
    r.style.width = `${Math.min(innerWidth - 2, d.x + d.breite + RAND) - x}px`;
    r.style.height = `${Math.min(innerHeight - 2, d.y + d.hoehe + RAND) - y}px`;
    r.classList.add('an');
  });
})();
