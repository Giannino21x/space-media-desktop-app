// The displays of this computer and their scale, for start.cjs. Opens nothing.
const { nurNebenan } = require('./nebenan.cjs');
nurNebenan();
const { app, screen } = require('electron');
app.whenReady().then(() => {
  const haupt = screen.getPrimaryDisplay().id;
  console.log(`BILDSCHIRME ${JSON.stringify(screen.getAllDisplays().map((d) => ({ skala: d.scaleFactor, breite: Math.round(d.bounds.width * d.scaleFactor), hoehe: Math.round(d.bounds.height * d.scaleFactor), haupt: d.id === haupt })))}`);
  app.exit(0);
});
