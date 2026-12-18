// Vertrag der Haptik zwischen Web-App und Hülle (Auftrag 53 Teil B, 18.12.2026).
//
// Die Hülle bringt «Haptics» aus dem Paket @capawesome/capacitor-haptics 0.2.0, kein eigenes natives Modul. Es ersetzt
// @capacitor/haptics unter demselben Namen. Die Web-App ruft es nur an einer Stelle: src/lib/mobile/haptics.ts im
// Web-Repo, über window.Capacitor.Plugins.Haptics. Dieser Test liest den Quelltext des Pakets (iOS) und prüft, dass
// jeder Aufruf der Web-App dort angenommen wird:
//   - die heute live stehende Web-App: impact LIGHT/MEDIUM, notification SUCCESS/ERROR, selectionStart/Changed/End;
//   - die neue Web-App dazu playPattern mit einem kurzen Ereignis (Stärke und Schärfe 0 bis 1, Zeit in ms).
// Die neue Web-App in einer alten Hülle ohne playPattern tickt nicht und meldet keinen Fehler; das prüft der Test
// src/lib/mobile/haptics.test.ts im Web-Repo. Alle Methoden geben ein Promise ohne Wert zurück, wie im alten Paket.
//
// Läuft nach `npm ci` in mobile/ (Workflow ios-testflight.yml, Schritt «Haptik-Vertrag prüfen»):
//   node --test mobile/haptik-vertrag.test.js

const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const MOBILE = __dirname
const PAKET = path.join(MOBILE, 'node_modules', '@capawesome', 'capacitor-haptics')
const lies = (...teile) => fs.readFileSync(path.join(...teile), 'utf8')

/** Was die Web-App aufruft (src/lib/mobile/haptics.ts, live und neu) */
const AUFRUFE = {
  methoden: ['impact', 'notification', 'selectionStart', 'selectionChanged', 'selectionEnd', 'playPattern'],
  stile: ['LIGHT', 'MEDIUM'],
  meldungen: ['SUCCESS', 'ERROR'],
  tick: { events: [{ time: 0, intensity: 0.35, sharpness: 0.4 }] },
}

test('genau 0.2.0, kein ^, das alte Paket ist weg (auch in der Sperrdatei)', () => {
  const paket = JSON.parse(lies(MOBILE, 'package.json'))
  assert.equal(paket.dependencies['@capawesome/capacitor-haptics'], '0.2.0')
  assert.equal(paket.dependencies['@capacitor/haptics'], undefined)
  const sperre = JSON.parse(lies(MOBILE, 'package-lock.json'))
  assert.equal(sperre.packages['node_modules/@capawesome/capacitor-haptics'].version, '0.2.0')
  assert.equal(sperre.packages['node_modules/@capacitor/haptics'], undefined)
})

test('kein eigenes Plugin unter dem Namen «Haptics» in der App (es würde das Paket überdecken)', () => {
  const ordner = path.join(MOBILE, 'ios', 'App', 'App')
  const eigene = fs.readdirSync(ordner).filter(d => d.endsWith('.swift'))
    .filter(d => /jsName\s*=\s*"Haptics"/.test(lies(ordner, d)))
  assert.deepEqual(eigene, [])
  assert.equal(fs.existsSync(path.join(ordner, 'HaptikPlugin.swift')), false)
})

test('Package.swift und Android binden das neue Paket ein, das alte nicht', () => {
  const spm = lies(MOBILE, 'ios', 'App', 'CapApp-SPM', 'Package.swift')
  assert.match(spm, /CapawesomeCapacitorHaptics/)
  assert.doesNotMatch(spm, /@capacitor[\\/]haptics/)
  const gradle = lies(MOBILE, 'android', 'capacitor.settings.gradle')
  assert.match(gradle, /@capawesome\/capacitor-haptics\/android/)
  assert.doesNotMatch(gradle, /@capacitor\/haptics/)
})

test('das Paket meldet sich als «Haptics» und kennt jede Methode, die die Web-App ruft, mit Promise', () => {
  assert.ok(fs.existsSync(PAKET), 'mobile/node_modules fehlt: zuerst npm ci in mobile/')
  const plugin = lies(PAKET, 'ios', 'Plugin', 'HapticsPlugin.swift')
  assert.match(plugin, /jsName\s*=\s*"Haptics"/)
  for (const m of AUFRUFE.methoden) {
    assert.match(plugin, new RegExp(`CAPPluginMethod\\(name: "${m}", returnType: CAPPluginReturnPromise\\)`), m)
  }
})

test('impact nimmt LIGHT und MEDIUM, notification SUCCESS und ERROR (dieselben Werte wie @capacitor/haptics)', () => {
  const stoss = lies(PAKET, 'ios', 'Plugin', 'Classes', 'Options', 'ImpactOptions.swift')
  for (const s of AUFRUFE.stile) assert.match(stoss, new RegExp(`case "${s}"`), s)
  const meldung = lies(PAKET, 'ios', 'Plugin', 'Classes', 'Options', 'NotificationOptions.swift')
  for (const t of AUFRUFE.meldungen) assert.match(meldung, new RegExp(`case "${t}"`), t)
})

test('playPattern nimmt den Tick der Web-App: Zeit in ms ab 0, Stärke und Schärfe 0 bis 1, ohne Dauer ein kurzer Stoss', () => {
  const muster = lies(PAKET, 'ios', 'Plugin', 'Classes', 'Options', 'PlayPatternOptions.swift')
  assert.match(muster, /call\.getArray\("events"/)
  assert.match(muster, /guard time >= 0/)
  assert.match(muster, /guard intensity >= 0, intensity <= 1/)
  assert.match(muster, /guard value >= 0, value <= 1/)
  assert.match(muster, /time: time \/ 1000/)
  const ablauf = lies(PAKET, 'ios', 'Plugin', 'Haptics.swift')
  assert.match(ablauf, /hapticTransient/)
  for (const e of AUFRUFE.tick.events) {
    assert.ok(e.time >= 0 && e.intensity >= 0 && e.intensity <= 1 && e.sharpness >= 0 && e.sharpness <= 1)
    assert.equal(e.duration, undefined)
  }
})

test('selectionChanged spielt auch ohne vorheriges selectionStart (die live stehende Web-App ruft einzeln)', () => {
  const ablauf = lies(PAKET, 'ios', 'Plugin', 'Haptics.swift')
  assert.match(ablauf, /self\.selectionFeedbackGenerator \?\? UISelectionFeedbackGenerator\(\)/)
})
