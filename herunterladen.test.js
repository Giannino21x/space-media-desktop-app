// node --test herunterladen.test.js — downloads from the app (herunterladen.js, no Electron needed)

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { EventEmitter } = require('events');
const { ablageName, downloadWache, nachDownload } = require('./herunterladen');

test('ablageName: own name, «Name (1).ext» when taken, never a path', () => {
  assert.equal(ablageName('Protokoll.pdf', []), 'Protokoll.pdf');
  assert.equal(ablageName('Protokoll.pdf', ['protokoll.PDF']), 'Protokoll (1).pdf');
  assert.equal(ablageName('Protokoll.pdf', ['Protokoll.pdf', 'Protokoll (1).pdf']), 'Protokoll (2).pdf');
  assert.equal(ablageName('README', ['README']), 'README (1)');
  assert.equal(ablageName('../../Windows/evil.pdf', []), 'evil.pdf');
  assert.equal(ablageName(String.raw`..\..\Windows\evil.pdf`, []), 'evil.pdf');
  assert.equal(ablageName('a:b?.pdf', []), 'a_b_.pdf');
  assert.equal(ablageName('', []), 'Download');
  assert.equal(ablageName('name.pdf. ', []), 'name.pdf');
});

test('nachDownload: PDF in the app window; Word, pictures open; programs and web pages only show in the folder', () => {
  assert.equal(nachDownload('Protokoll.pdf'), 'pdf');
  assert.equal(nachDownload('PROTOKOLL.PDF'), 'pdf');
  assert.equal(nachDownload('Protokoll.docx'), 'oeffnen');
  assert.equal(nachDownload('bild.png'), 'oeffnen');
  assert.equal(nachDownload('setup.exe'), 'zeigen');
  assert.equal(nachDownload('seite.html'), 'zeigen');
  assert.equal(nachDownload('x.bat'), 'zeigen');
  assert.equal(nachDownload('ohne'), 'zeigen');
});

function fakeItem(name) {
  const item = new EventEmitter();
  item.getFilename = () => name;
  item.getTotalBytes = () => 100;
  item.getReceivedBytes = () => 0;
  item.setSavePath = (p) => { item.savePath = p; };
  return item;
}

function wache(extra = {}) {
  const log = { geoeffnet: [], gezeigt: [], fortschritt: [], fuer: [], pdf: [] };
  const handler = downloadWache({
    ordner: () => 'D:/dl',
    vorhandene: () => ['Protokoll.pdf'],
    oeffnen: async (d) => { log.geoeffnet.push(d); return extra.oeffnenFehler || ''; },
    zeigen: (d) => log.gezeigt.push(d),
    fortschritt: (a) => log.fortschritt.push(a),
    fertigFuer: (wc) => log.fuer.push(wc),
    pdfZeigen: extra.ohnePdfFenster ? undefined : (d) => log.pdf.push(d),
  });
  return { handler, log };
}

const warten = () => new Promise((r) => setImmediate(r));

test('downloadWache: no Save dialog, straight into Downloads, then the PDF shows in the app window', async () => {
  const { handler, log } = wache();
  const item = fakeItem('Protokoll.pdf');
  const kind = { id: 7 };
  handler({}, item, kind);
  assert.equal(item.savePath, path.join('D:/dl', 'Protokoll (1).pdf'));
  assert.deepEqual(log.fortschritt, [0]);
  assert.deepEqual(log.fuer, []);
  item.emit('done', {}, 'completed');
  assert.deepEqual(log.fuer, [kind]);
  await warten();
  assert.deepEqual(log.pdf, [item.savePath]);
  assert.deepEqual(log.geoeffnet, []);
  assert.deepEqual(log.gezeigt, []);
  assert.deepEqual(log.fortschritt, [0, -1]);
});

test('downloadWache: other types show in the folder; a cancelled download does nothing', async () => {
  const { handler, log } = wache();
  const exe = fakeItem('tool.exe');
  handler({}, exe, null);
  exe.emit('done', {}, 'completed');
  const weg = fakeItem('Protokoll.pdf');
  handler({}, weg, null);
  weg.emit('done', {}, 'cancelled');
  await warten();
  assert.deepEqual(log.geoeffnet, []);
  assert.deepEqual(log.gezeigt, [exe.savePath]);
});

test('downloadWache: no program for the type, the folder shows instead', async () => {
  const { handler, log } = wache({ oeffnenFehler: 'No application is associated', ohnePdfFenster: true });
  const item = fakeItem('Protokoll.pdf');
  handler({}, item, null);
  item.emit('done', {}, 'completed');
  await warten();
  assert.equal(log.geoeffnet.length, 1);
  assert.deepEqual(log.gezeigt, [item.savePath]);
});

test('downloadWache: Word opens with its default program', async () => {
  const { handler, log } = wache();
  const item = fakeItem('Protokoll.docx');
  handler({}, item, null);
  item.emit('done', {}, 'completed');
  await warten();
  assert.deepEqual(log.geoeffnet, [item.savePath]);
  assert.deepEqual(log.pdf, []);
});
