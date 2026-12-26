// Vergleichslogik der Store-Seite mit erfundenen Daten. Kein Netz: node --test .github/scripts/test/*.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  abweichungen, satzGleich, schlusszeile, vergleicheBilder, vergleicheFelder, vergleicheSeite, zaehle, zeigeVergleich, zuletztVerkauft,
} from '../store-vergleich.mjs'

const bild = (name, pruefsumme) => ({ name, pruefsumme })
const seite = (felder, iphone, alteSaetze) => ({ sprachen: { 'de-DE': { felder, bilder: { iphone }, alteSaetze } } })

test('Feld: bleibt oder ändert sich, mit Länge; fehlend zählt als leer', () => {
  const r = vergleicheFelder({ name: 'Muster', keywords: 'a,b' }, { name: 'Muster', keywords: 'a,b,ü', whatsNew: 'Neu' })
  assert.deepEqual(r.map((f) => [f.feld, f.status, f.altLaenge, f.neuLaenge]),
    [['name', 'bleibt', 6, 6], ['keywords', 'ändert sich', 3, 5], ['whatsNew', 'ändert sich', 0, 3]])
  assert.equal(r[0].altSumme, r[0].neuSumme)
  assert.notEqual(r[1].altSumme, r[1].neuSumme)
})

test('Bild: bleibt, wird ersetzt, neu, fällt weg', () => {
  const alt = [bild('01.png', 'a'), bild('02.png', 'b'), bild('weg.png', 'c')]
  const neu = [bild('01.png', 'a'), bild('02.png', 'B'), bild('03.png', 'd')]
  assert.deepEqual(vergleicheBilder(alt, neu).map((b) => `${b.name} ${b.status}`),
    ['01.png bleibt', '02.png wird ersetzt', '03.png neu', 'weg.png fällt weg'])
})

test('Bild: gleiche Prüfsumme geht vor gleichem Namen, doppelte zählen einzeln', () => {
  assert.deepEqual(vergleicheBilder([bild('01.png', 'a'), bild('02.png', 'b')], [bild('01.png', 'x'), bild('02.png', 'a')]).map((b) => b.status),
    ['neu', 'bleibt', 'fällt weg'])
  assert.deepEqual(vergleicheBilder([bild('01.png', 'a')], [bild('01.png', 'a'), bild('02.png', 'a')]).map((b) => b.status), ['bleibt', 'neu'])
})

test('Nur andere Reihenfolge: Satz weicht ab, wird gemeldet und ganz hochgeladen', () => {
  const alt = [bild('1', 'a'), bild('2', 'b')]
  assert.equal(satzGleich(alt, [...alt]), true)
  const v = vergleicheSeite(seite({}, alt), seite({}, [alt[1], alt[0]]))
  assert.deepEqual(abweichungen(v), ['de-DE/iphone Reihenfolge'])
  assert.equal(zaehle(v).bilder, 2)
})

test('Schutz: «Neu in dieser Version» zählt nicht, alles andere schon', () => {
  const alt = seite({ name: 'M', whatsNew: 'alt' }, [bild('1', 'a')])
  assert.deepEqual(abweichungen(vergleicheSeite(alt, seite({ name: 'M', whatsNew: 'neu' }, [bild('1', 'a')]))), [])
  const v = vergleicheSeite({ sprachen: { 'de-DE': { ...alt.sprachen['de-DE'], alteSaetze: [{ typ: 'ALT', anzahl: 3 }] } } }, seite({ name: 'N' }, [bild('1', 'b')]))
  assert.deepEqual(abweichungen(v), ['de-DE name', 'de-DE/iphone 1 (wird ersetzt)', 'de-DE alter Satz ALT'])
})

test('Zählen und Schlusszeile', () => {
  const v = vergleicheSeite(seite({ name: 'M', whatsNew: 'x' }, [bild('1', 'a')]), seite({ name: 'M', whatsNew: 'x' }, [bild('1', 'a')]))
  assert.deepEqual(zaehle(v), { felder: 0, bilder: 0 })
  assert.deepEqual(zaehle(v, { neueVersion: true }), { felder: 1, bilder: 0 })
  assert.equal(schlusszeile({ felder: 3, bilder: 5, build: 1, einreichung: 1 }), 'würde schreiben: 3 Felder, 5 Bilder, 1 Build, 1 Einreichung')
  assert.equal(schlusszeile({ felder: 0, bilder: 0 }), 'würde schreiben: 0 Felder, 0 Bilder')
})

test('Ausgabe nennt nie den Wortlaut', () => {
  const zeilen = zeigeVergleich(vergleicheSeite(seite({ reviewNotes: 'GEHEIM-ALT' }, []), seite({ reviewNotes: 'GEHEIM-NEU' }, []))).join('\n')
  assert.match(zeilen, /reviewNotes +ändert sich/)
  assert.doesNotMatch(zeilen, /GEHEIM/)
})

test('Zuletzt verkaufte Version: höchste Nummer, nur verkaufte', () => {
  const v = (versionString, appStoreState, appVersionState) => ({ attributes: { versionString, appStoreState, appVersionState } })
  assert.equal(zuletztVerkauft([
    v('1.0.9', 'READY_FOR_SALE'), v('1.0.12', undefined, 'READY_FOR_DISTRIBUTION'), v('1.0.13', 'WAITING_FOR_REVIEW', 'WAITING_FOR_REVIEW'),
  ]).attributes.versionString, '1.0.12')
  assert.equal(zuletztVerkauft([v('1.0.13', 'IN_REVIEW', 'IN_REVIEW')]), undefined)
})
