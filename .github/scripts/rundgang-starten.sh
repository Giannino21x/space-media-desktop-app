#!/usr/bin/env bash
# Rundgang vor dem Release starten, abwarten, Bilder holen (braucht gh mit Anmeldung, bash und node).
#   bash .github/scripts/rundgang-starten.sh [Adresse] [Ordner für die Bilder] [Wege, z. B. 01,02] [neu,26 | neu | 26]
#   LAUF=<Nummer> bash .github/scripts/rundgang-starten.sh   nur einen bestehenden Lauf abwarten und holen
# Findet GitHub in 15 Minuten keinen Mac, endet ein Job ohne einen einzigen Schritt: dann startet das Skript genau diese
# Jobs noch höchstens zweimal (der Bau beim ersten Mal auf macos-26-intel). App-Befunde wiederholt es nie.
# Der Befehl löst nur den kurzen Job «Anstossen» aus; den Rundgang und jede Wiederholung startet der Ablauf selbst. So schickt
# GitHub bei einem roten Lauf niemandem eine Mitteilung. Darum hier nie «gh run rerun»: das wäre wieder ein Lauf der Person.
# Vor dem Start wartet es, bis kein anderer Rundgang läuft: GitHub gibt diesem Konto wenige Macs zugleich, zwei Läufe
# nebeneinander nehmen sie einander weg.
# Ausgang nach dem Urteil in urteil.json, nicht nach der Farbe des Laufs: 0 = grün, 1 = rot oder nicht zustande gekommen,
# 3 = kein Mac frei (kein Urteil über die App).
set -euo pipefail
REPO=Giannino21x/space-media-desktop-app
ZWEIG="${ZWEIG:-Giannino21x/rundgang-release}"
ADRESSE="${1:-https://sme-handy-kandidat.vercel.app}"
WEGE="${3:-}"
GERAETE="${4:-neu,26}"
ID="${LAUF:-}"

if [ -z "$ID" ]; then
  laufend() { gh run list -R "$REPO" --workflow rundgang-release.yml -L 20 --json status --jq '[.[]|select(.status!="completed")]|length'; }
  while [ "$(laufend || echo 1)" != 0 ]; do echo "Ein anderer Rundgang läuft noch, ich warte."; sleep 60; done
  MARKE="r$(date +%m%d%H%M%S)-$$"
  gh workflow run rundgang-release.yml -R "$REPO" --ref "$ZWEIG" -f adresse="$ADRESSE" -f wege="$WEGE" -f geraete="$GERAETE" -f marke="$MARKE" > /dev/null
  for _ in $(seq 1 100); do
    ID=$(gh run list -R "$REPO" --workflow rundgang-release.yml -L 10 --json databaseId,displayTitle --jq ".[]|select((.displayTitle|startswith(\"Rundgang \")) and (.displayTitle|contains(\"$MARKE\")))|.databaseId")
    [ -n "$ID" ] && break
    sleep 3
  done
  [ -n "$ID" ] || { echo "Der Lauf erscheint nicht in der Liste."; exit 1; }
fi
ORDNER="${2:-rundgang-$ID}"
echo "Lauf: https://github.com/$REPO/actions/runs/$ID"

ohne_mac() {
  gh run view "$ID" -R "$REPO" --json jobs --jq '[.jobs[]|select((.steps|length)==0 and (.conclusion=="cancelled" or .conclusion=="failure"))|.name]|join(", ")'
}

versuch() { gh api "repos/$REPO/actions/runs/$ID" --jq .run_attempt 2>/dev/null || echo 0; }

nochmals=0
while :; do
  until [ "$(gh run view "$ID" -R "$REPO" --json status --jq .status 2>/dev/null || echo '?')" = completed ]; do sleep 30; done
  FEHLT=$(ohne_mac)
  if [ -z "$FEHLT" ] || [ "$nochmals" -ge 2 ]; then break; fi
  nochmals=$((nochmals + 1))
  echo "Kein Mac frei für: $FEHLT. Neuer Versuch $nochmals von 2."
  VORHER=$(versuch)
  gh workflow run rundgang-release.yml -R "$REPO" --ref "$ZWEIG" -f wiederholen="$ID" > /dev/null || break
  neu=0
  for _ in $(seq 1 60); do sleep 5; [ "$(versuch)" -gt "$VORHER" ] && { neu=1; break; }; done
  [ "$neu" = 1 ] || { echo "Die Wiederholung ist nicht angelaufen."; break; }
done

gh run download "$ID" -R "$REPO" -p 'bilder-*' -D "$ORDNER" || echo "Keine Bilder zum Holen."
cat "$ORDNER/bilder-uebersicht/uebersicht.md" 2>/dev/null || true
echo "Bilder: $ORDNER"
if [ -n "$FEHLT" ]; then echo "KEIN MAC FREI für: $FEHLT"; exit 3; fi
URTEIL=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).urteil' "$ORDNER/bilder-uebersicht/urteil.json" 2>/dev/null || echo unbekannt)
echo "Urteil: $URTEIL"
[ "$URTEIL" = gruen ]
