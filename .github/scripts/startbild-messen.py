#!/usr/bin/env python3
"""Kaltstart im Film messen (Wege g1, g2): wie lange steht zwischen Startbild und gezeichneter Seite eine leere Fläche?
   python3 startbild-messen.py <Film.mp4> ...
Je Film die Abschnitte «leer» (die Mitte des Bildes ist eine einzige Farbe) mit Beginn, Ende und Farbe. Braucht ffmpeg.
Gelesen werden nur die wirklich aufgenommenen Bilder mit ihren Zeiten; bis zu vier Filme nebeneinander.
"""
import subprocess, sys
from concurrent.futures import ThreadPoolExecutor

B, H = 46, 100

def abschnitte(film):
    zeiten = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', film],
                            capture_output=True, check=True, text=True).stdout.split()
    zeiten = sorted(float(z.strip(',')) for z in zeiten)
    roh = subprocess.run(['ffmpeg', '-v', 'error', '-threads', '2', '-i', film, '-fps_mode', 'passthrough', '-vf', f'scale={B}:{H}:flags=fast_bilinear',
                          '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
    groesse, aus = B * H * 3, []
    anzahl = len(roh) // groesse
    if anzahl != len(zeiten):
        raise SystemExit(f'{film}: {anzahl} Bilder, {len(zeiten)} Zeiten')
    for n in range(anzahl):
        # ohne Statusleiste oben und Leiste unten
        bild = roh[n * groesse:(n + 1) * groesse]
        mitte = bild[H // 8 * B * 3:H * 5 // 6 * B * 3]
        k = [mitte[i::3] for i in range(3)]
        leer = all(max(x) - min(x) < 10 for x in k)
        farbe = tuple(round(sum(x) / len(x)) for x in k) if leer else None
        ende = zeiten[n + 1] if n + 1 < anzahl else zeiten[n]
        if aus and (aus[-1][2] is None) == (farbe is None) and (farbe is None or max(abs(a - b) for a, b in zip(farbe, aus[-1][2])) < 12):
            aus[-1][1] = ende
        else:
            aus.append([zeiten[n], ende, farbe])
    return aus

filme = sys.argv[1:]
with ThreadPoolExecutor(4) as gleichzeitig:
    for film, teile in zip(filme, gleichzeitig.map(abschnitte, filme)):
        print(film)
        for a, b, f in teile:
            print(f'  {a:6.2f} bis {b:6.2f} s  {b - a:5.2f} s  ' + (f'leer {f}' if f else 'Inhalt'))
