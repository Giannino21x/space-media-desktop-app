// Preload of the island, the dictation pill, the SPACE Pet and its throw overlay (insel/ui) — window.spaceInsel.
// Only these local windows load it; insel.js / pet.js check the sender of every call.

const { contextBridge, ipcRenderer } = require('electron');

const abo = (kanal) => (callback) => {
  const listener = (_event, daten) => callback(daten);
  ipcRenderer.on(kanal, listener);
  return () => ipcRenderer.removeListener(kanal, listener);
};

contextBridge.exposeInMainWorld('spaceInsel', {
  version: 4,
  // island → main
  flaechen: (rects) => ipcRenderer.invoke('insel:flaechen', rects),
  ansicht: (name) => ipcRenderer.invoke('insel:ansicht', name),
  fokus: (an) => ipcRenderer.invoke('insel:fokus', an),
  neuLaden: () => ipcRenderer.invoke('insel:neu-laden'),
  oeffnen: (pfad) => ipcRenderer.invoke('insel:oeffnen', pfad),
  notiz: () => ipcRenderer.invoke('insel:notiz'),
  fragen: (text, botId, dateien) => ipcRenderer.invoke('insel:fragen', { text, botId, dateien }),
  freigabe: (id, entscheid) => ipcRenderer.invoke('insel:freigabe', { id, entscheid }),
  dateiZumChat: (name, type, daten) => ipcRenderer.invoke('insel:datei-chat', { name, type, daten }),
  /** One file for the next question ({ runde, name, type, daten }), and away again: its id, or null for all of them */
  dateiDazu: (datei) => ipcRenderer.invoke('insel:datei-dazu', datei),
  dateiWeg: (kennung) => ipcRenderer.invoke('insel:datei-weg', kennung),
  dateiInDenChat: (kennung) => ipcRenderer.invoke('insel:datei-chat', { kennung }),
  mail: (felder) => ipcRenderer.invoke('insel:mail', felder),
  einstellung: (schluessel, wert) => ipcRenderer.invoke('insel:einstellung', { schluessel, wert }),
  hallo: () => ipcRenderer.invoke('insel:hallo'),
  inselNochmals: () => ipcRenderer.invoke('insel:nochmals'),
  woerter: () => ipcRenderer.invoke('insel:woerter'),
  ziehen: () => ipcRenderer.invoke('insel:ziehen'),
  ziehenLos: () => ipcRenderer.invoke('insel:ziehen-los'),
  /** A button in a turn: stopp | weiter | ja | nein | eingabe | zu; nochmals = the last answer again */
  zug: (was, angaben) => ipcRenderer.invoke('insel:zug', { ...angaben, was }),
  wort: (wort) => ipcRenderer.invoke('insel:wort', wort),
  // pill → main
  pillenFlaechen: (rects) => ipcRenderer.invoke('pille:flaechen', rects),
  pegel: (wert, baender) => ipcRenderer.invoke('pille:pegel', wert, baender),
  taste: (was) => ipcRenderer.invoke('pille:taste', was),
  audio: (id, mime, daten, peak) => ipcRenderer.invoke('pille:audio', { id, mime, daten, peak }),
  leer: (id) => ipcRenderer.invoke('pille:leer', { id }),
  // live text: 16 kHz PCM pieces in order (send, not invoke: invoke gives no order), then «all sound sent»
  pcm: (id, daten) => ipcRenderer.send('pille:pcm', { id, daten }),
  pcmEnde: (id) => ipcRenderer.send('pille:pcm-ende', { id }),
  nochmals: () => ipcRenderer.invoke('pille:nochmals'),
  blatt: () => ipcRenderer.invoke('pille:blatt'),
  meldung: (text, art) => ipcRenderer.invoke('pille:meldung', { text, art }),
  // pet → main
  petFlaechen: (flaechen, figur) => ipcRenderer.invoke('pet:flaechen', { flaechen, figur }),
  petBereit: () => ipcRenderer.invoke('pet:bereit'),
  petZiehen: (griff) => ipcRenderer.invoke('pet:ziehen', griff),
  petLos: () => ipcRenderer.invoke('pet:los'),
  petFokus: (an) => ipcRenderer.invoke('pet:fokus', an),
  petTaste: (was) => ipcRenderer.invoke('pet:taste', was),
  petOeffnen: (pfad) => ipcRenderer.invoke('pet:oeffnen', pfad),
  petVerstecken: (wahl) => ipcRenderer.invoke('pet:verstecken', wahl),
  petName: (name) => ipcRenderer.invoke('pet:name', name),
  petBlatt: () => ipcRenderer.invoke('pet:blatt'),
  petNochmals: () => ipcRenderer.invoke('pet:nochmals'),
  gehoert: (m) => ipcRenderer.invoke('insel:gehoert', m),
  // main → windows
  onLage: abo('insel:lage'),
  onDateien: abo('insel:dateien'),
  onEinstellungen: abo('insel:einstellungen'),
  onZeiger: abo('insel:zeiger'),
  onAussenKlick: abo('insel:aussen-klick'),
  onWecken: abo('insel:wecken'),
  onAufklappen: abo('insel:aufklappen'),
  onBlatt: abo('insel:blatt'),
  onZiehenEnde: abo('insel:ziehen-ende'),
  onAnzeige: abo('insel:anzeige'),
  onDiktat: abo('insel:diktat'),
  onZug: abo('insel:zug'),
  onAbsage: abo('insel:absage'),
  onLetzteAntwort: abo('insel:letzte-antwort'),
  onStand: abo('insel:stand'),
  onTon: abo('insel:ton'),
  onPegel: abo('insel:pegel'),
  onPilleZeiger: abo('pille:zeiger'),
  onPilleStart: abo('pille:start'),
  onPilleFreihand: abo('pille:freihand'),
  onPilleStopp: abo('pille:stopp'),
  onPilleLive: abo('pille:live'),
  // main → pet
  onPetZustand: abo('pet:zustand'),
  onPetDiktat: abo('pet:diktat'),
  onPetZug: abo('pet:zug'),
  onPetPegel: abo('pet:pegel'),
  onPetLive: abo('pet:live'),
  onPetZeiger: abo('pet:zeiger'),
  onPetGezogen: abo('pet:gezogen'),
  onPetBlick: abo('pet:blick'),
  onPetEcke: abo('pet:ecke'),
  onPetAussenKlick: abo('pet:aussen-klick'),
  onPetReaktion: abo('pet:reaktion'),
  onPetWurf: abo('pet:wurf'),
  onPetFokusWeg: abo('pet:fokus-weg'),
  // main → the frame while pointing
  onRahmen: abo('zeigen:rahmen'),
  // main → throw overlay
  onWurfStart: abo('wurf:start'),
  onWurfZiel: abo('wurf:ziel'),
});
