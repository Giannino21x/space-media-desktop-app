// Vergleich der Store-Seite im Repo mit einem Stand bei Apple. Reine Funktionen: kein Netz, keine Dateien,
// keine Ausgabe. Genutzt von asc-store-seite.mjs, geprüft in test/store-vergleich.test.mjs.
//
// Eine «Seite» ist { sprachen: { 'de-DE': { felder: { name: '…' }, bilder: { iphone: [{ name, pruefsumme }] },
// alteSaetze: [{ typ, anzahl }] } } }. Alt ist der Stand bei Apple, neu der Stand in store/ios.
import { createHash } from 'node:crypto'

export const zeichen = (text) => [...(text ?? '')].length
export const kurzsumme = (text) => createHash('sha256').update(text ?? '').digest('hex').slice(0, 8)

// Je Feld im Repo: bleibt oder ändert sich, nur mit Länge und Prüfsumme, nie mit Wortlaut.
export function vergleicheFelder(alt = {}, neu = {}) {
  return Object.keys(neu).map((feld) => ({
    feld,
    status: (alt[feld] ?? '') === neu[feld] ? 'bleibt' : 'ändert sich',
    altLaenge: zeichen(alt[feld]), neuLaenge: zeichen(neu[feld]),
    altSumme: kurzsumme(alt[feld]), neuSumme: kurzsumme(neu[feld]),
  }))
}

// Je Bild: gleiche Prüfsumme = bleibt; gleicher Dateiname mit anderer Prüfsumme = wird ersetzt; sonst neu oder fällt weg.
export function vergleicheBilder(alt = [], neu = []) {
  const uebrig = [...alt]
  const nimm = (passt) => {
    const i = uebrig.findIndex(passt)
    return i >= 0 && !!uebrig.splice(i, 1)
  }
  const gleiche = neu.map((b) => nimm((a) => a.pruefsumme === b.pruefsumme))
  const bilder = neu.map((b, i) => ({
    name: b.name,
    status: gleiche[i] ? 'bleibt' : nimm((a) => a.name === b.name) ? 'wird ersetzt' : 'neu',
  }))
  return [...bilder, ...uebrig.map((a) => ({ name: a.name, status: 'fällt weg' }))]
}

// Gleiche Bilder in gleicher Reihenfolge; nur dann lässt asc-store-seite.mjs den Satz unberührt.
export const satzGleich = (alt = [], neu = []) =>
  alt.length === neu.length && alt.every((b, i) => b.pruefsumme === neu[i].pruefsumme)

export function vergleicheSeite(alt, neu) {
  return Object.entries(neu.sprachen).map(([sprache, soll]) => {
    const ist = alt?.sprachen?.[sprache] ?? {}
    return {
      sprache,
      felder: vergleicheFelder(ist.felder, soll.felder),
      geraete: Object.entries(soll.bilder).map(([geraet, bilder]) => ({
        geraet, anzahl: bilder.length,
        gleich: satzGleich(ist.bilder?.[geraet], bilder),
        bilder: vergleicheBilder(ist.bilder?.[geraet], bilder),
      })),
      alteSaetze: ist.alteSaetze ?? [],
    }
  })
}

export function zeigeVergleich(vergleich) {
  return vergleich.flatMap((s) => [
    `${s.sprache}: Texte`,
    ...s.felder.map((f) => `  ${f.feld.padEnd(16)} ${f.status.padEnd(12)} ${f.altLaenge} -> ${f.neuLaenge} Zeichen, Prüfsumme ${f.altSumme} -> ${f.neuSumme}`),
    ...s.geraete.flatMap((g) => [
      `${s.sprache}/${g.geraet}: ${g.gleich ? 'Satz bleibt unberührt' : `Satz weicht ab, alle ${g.anzahl} Bilder werden hochgeladen`}`,
      ...g.bilder.map((b) => `  ${b.name.padEnd(20)} ${b.status}`),
    ]),
    ...s.alteSaetze.map((a) => `${s.sprache}: alter Satz ${a.typ} (${a.anzahl} Bilder) fällt weg`),
  ])
}

// Abweichungen für den Schutz gegen einen alten Stand. «Neu in dieser Version» ändert sich immer und zählt nicht.
export function abweichungen(vergleich) {
  return vergleich.flatMap((s) => [
    ...s.felder.filter((f) => f.status !== 'bleibt' && f.feld !== 'whatsNew').map((f) => `${s.sprache} ${f.feld}`),
    ...s.geraete.filter((g) => !g.gleich).flatMap((g) => {
      const andere = g.bilder.filter((b) => b.status !== 'bleibt')
      return andere.length ? andere.map((b) => `${s.sprache}/${g.geraet} ${b.name} (${b.status})`) : [`${s.sprache}/${g.geraet} Reihenfolge`]
    }),
    ...s.alteSaetze.map((a) => `${s.sprache} alter Satz ${a.typ}`),
  ])
}

// Was der echte Lauf schreibt. Weicht ein Satz ab, lädt er alle Bilder des Satzes hoch, auch die gleichen.
// Eine neue Version beginnt ohne «Neu in dieser Version»; das Feld wird dort immer geschrieben.
export function zaehle(vergleich, { neueVersion = false } = {}) {
  const summe = (liste) => liste.reduce((a, b) => a + b, 0)
  return {
    felder: summe(vergleich.map((s) => s.felder.filter((f) => f.status !== 'bleibt' || (neueVersion && f.feld === 'whatsNew')).length)),
    bilder: summe(vergleich.flatMap((s) => s.geraete.filter((g) => !g.gleich).map((g) => g.anzahl))),
  }
}

export const schlusszeile = ({ felder, bilder, build = 0, einreichung = 0 }) =>
  `würde schreiben: ${[`${felder} Felder`, `${bilder} Bilder`, build && `${build} Build`, einreichung && `${einreichung} Einreichung`].filter(Boolean).join(', ')}`

// Die Version, die gerade im Store verkauft wird; bei mehreren die mit der höchsten Nummer.
export const istVerkauft = (attribute) =>
  attribute.appStoreState === 'READY_FOR_SALE' || (attribute.appVersionState ?? attribute.state) === 'READY_FOR_DISTRIBUTION'
export const zuletztVerkauft = (versionen) => versionen.filter((v) => istVerkauft(v.attributes))
  .sort((a, b) => b.attributes.versionString.localeCompare(a.attributes.versionString, 'en', { numeric: true }))[0]
