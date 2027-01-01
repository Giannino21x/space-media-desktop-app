#!/usr/bin/env python3
"""Kaltstart im Film messen (Wege g1, g2): wie lange steht zwischen Startbild und gezeichneter Seite eine leere Fläche?
   python3 startbild-messen.py <Film.mp4> ...
Je Film die Abschnitte «leer» (die Mitte des Bildes ist eine einzige Farbe) mit Beginn, Ende und Farbe. Braucht ffmpeg.
"""
import subprocess, sys

B, H, FPS = 92, 200, 50

def abschnitte(film):
    roh = subprocess.run(['ffmpeg', '-v', 'error', '-i', film, '-vf', f'fps={FPS},scale={B}:{H}:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                         capture_output=True, check=True).stdout
    groesse, aus = B * H * 3, []
    for n in range(len(roh) // groesse):
        bild = roh[n * groesse:(n + 1) * groesse]
        # ohne Statusleiste oben und Leiste unten
        mitte = bild[H // 8 * B * 3:H * 5 // 6 * B * 3]
        k = [mitte[i::3] for i in range(3)]
        leer = all(max(x) - min(x) < 10 for x in k)
        farbe = tuple(round(sum(x) / len(x)) for x in k) if leer else None
        if aus and (aus[-1][2] is None) == (farbe is None) and (farbe is None or max(abs(a - b) for a, b in zip(farbe, aus[-1][2])) < 12):
            aus[-1][1] = n + 1
        else:
            aus.append([n, n + 1, farbe])
    return aus

for film in sys.argv[1:]:
    print(film)
    for a, b, f in abschnitte(film):
        print(f'  {a / FPS:6.2f} bis {b / FPS:6.2f} s  {(b - a) / FPS:5.2f} s  ' + (f'leer {f}' if f else 'Inhalt'))
