#!/usr/bin/env python3
"""Makes the music-box tunes for Name That Tune (public/tunes/*.mp3). Needs numpy, soundfile and ffmpeg.

Each tune is: beats per minute, then notes as name+octave, with :beats when it isn't one beat. R is a rest.
Add the song to TUNES in public/tunes.js too. Only use melodies published before 1931.
"""
import os, re, subprocess, tempfile
import numpy as np
import soundfile as sf

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'tunes')
TUNES = {
 'jingle': (190, 'E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4:1.5 D4:.5 E4:4 F4 F4 F4:1.5 F4:.5 F4 E4 E4 E4:.5 E4:.5 G4 G4 F4 D4 C4:4'),
 'silent': (105, 'G4:1.5 A4:.5 G4 E4:3 G4:1.5 A4:.5 G4 E4:3 D5:2 D5 B4:3 C5:2 C5 G4:3 A4:2 A4 C5:1.5 B4:.5 A4 G4:1.5 A4:.5 G4 E4:3'),
 'deck': (165, 'G4:1.5 F4:.5 E4 D4 C4 D4 E4 C4 D4:.5 E4:.5 F4:.5 D4:.5 E4:1.5 D4:.5 C4 B3 C4:2 ' * 2),
 'joy': (125, 'C5:2 B4:1.5 A4:.5 G4:3 F4 E4:2 D4:2 C4:3 G4 A4:3 A4 B4:3 B4 C5:4'),
 'wewish': (165, 'G3 C4 C4:.5 D4:.5 C4:.5 B3:.5 A3 A3 A3 D4 D4:.5 E4:.5 D4:.5 C4:.5 B3 G3 G3 E4 E4:.5 F4:.5 E4:.5 D4:.5 C4 A3 G3:.5 G3:.5 A3 D4 B3 C4:2'),
 'tree': (110, 'G3 C4:.75 C4:.25 C4:1.5 D4:.5 E4:.75 E4:.25 E4:1.5 E4:.5 D4:.5 E4:.5 F4 B3 D4 C4 ' * 2),
 'faithful': (120, 'G4 G4:2 D4 G4 A4:2 D4:2 B4 A4 B4 C5 B4:2 A4 G4 G4:2 F#4 E4 F#4 G4 A4 B4 F#4:2 E4:1.5 D4:.5 D4:3'),
 'noel': (115, 'E4:.5 D4:.5 C4:1.5 D4:.5 E4:.5 F4:.5 G4:2 A4:.5 B4:.5 C5 B4 A4 G4:2 A4:.5 B4:.5 C5 B4 A4 G4 A4 B4 C5 G4 F4 E4:2'),
 'bells': (190, 'C5 B4:.5 C5:.5 A4 ' * 4 + 'E5 D5:.5 E5:.5 C5 ' * 4 + 'C5 B4:.5 C5:.5 A4 ' * 3 + 'A4:3'),
 'hark': (125, 'C4 F4 F4:1.5 E4:.5 F4 A4 A4 G4 C5 C5 C5:1.5 Bb4:.5 A4 G4 A4:2'),
 'godrest': (160, 'D4 D4 A4 A4 G4 F4 E4 D4 C4 D4 E4 F4 G4 A4:3 ' * 2),
 'wenceslas': (150, 'F4 F4 F4 G4 F4 F4 C4:2 D4 C4 D4 E4 F4:2 F4:2 ' * 2),
 'manger': (120, 'C5 C5 Bb4 A4 A4 G4 F4 F4 E4 D4 C4:2 C4 C4 D4 C4 C4 G4 E4 D4 C4 F4 A4:2'),
 'auld': (115, 'G3 C4:1.5 C4:.5 C4 E4 D4:1.5 C4:.5 D4 E4 C4:1.5 C4:.5 E4 G4 A4:3 A4 G4:1.5 E4:.5 E4 C4 D4:1.5 C4:.5 D4 E4 C4:1.5 A3:.5 A3 G3 C4:3'),
 'twinkle': (125, 'C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2'),
 'birthday': (115, 'G3:.75 G3:.25 A3 G3 C4 B3:2 G3:.75 G3:.25 A3 G3 D4 C4:2 G3:.75 G3:.25 G4 E4 C4 B3 A3 F4:.75 F4:.25 E4 C4 D4 C4:2'),
 'rowrow': (200, 'C4:1.5 C4:1.5 C4 D4:.5 E4:1.5 E4 D4:.5 E4 F4:.5 G4:3 C5:.5 C5:.5 C5:.5 G4:.5 G4:.5 G4:.5 E4:.5 E4:.5 E4:.5 C4:.5 C4:.5 C4:.5 G4 F4:.5 E4 D4:.5 C4:3'),
 'yankee': (210, 'C4 C4 D4 E4 C4 E4 D4 G3 C4 C4 D4 E4 C4:2 B3:2 C4 C4 D4 E4 F4 E4 D4 C4 B3 G3 A3 B3 C4:2 C4:2'),
 'susanna': (185, 'C4:.5 D4:.5 E4 G4 G4:1.5 A4:.5 G4 E4 C4:1.5 D4:.5 E4 E4 D4 C4 D4:3 C4:.5 D4:.5 E4 G4 G4:1.5 A4:.5 G4 E4 C4:1.5 D4:.5 E4 E4 D4 D4 C4:3'),
 'saints': (190, 'C4 E4 F4 G4:5 C4 E4 F4 G4:5 C4 E4 F4 G4:2 E4:2 C4:2 E4:2 D4:5'),
 'grace': (105, 'G3 C4:2 E4:.5 C4:.5 E4:2 D4 C4:2 A3 G3:2 G3 C4:2 E4:.5 C4:.5 E4:2 D4 G4:5'),
 'macdonald': (185, 'G4 G4 G4 D4 E4 E4 D4:2 B4 B4 A4 A4 G4:3 D4 G4 G4 G4 D4 E4 E4 D4:2 B4 B4 A4 A4 G4:4'),
 'london': (170, 'G4:1.5 A4:.5 G4 F4 E4 F4 G4:2 D4 E4 F4:2 E4 F4 G4:2 G4:1.5 A4:.5 G4 F4 E4 F4 G4:2 D4:2 G4:2 E4 C4:3'),
 'mary': (165, 'E4 D4 C4 D4 E4 E4 E4:2 D4 D4 D4:2 E4 G4 G4:2 E4 D4 C4 D4 E4 E4 E4 E4 D4 D4 E4 D4 C4:4'),
 'jacques': (165, 'C4 D4 E4 C4 C4 D4 E4 C4 E4 F4 G4:2 E4 F4 G4:2 G4:.5 A4:.5 G4:.5 F4:.5 E4 C4 G4:.5 A4:.5 G4:.5 F4:.5 E4 C4 C4 G3 C4:2 C4 G3 C4:2'),
 'anthem': (105, 'G4:.75 E4:.25 C4 E4 G4 C5:2 E5:.75 D5:.25 C5 E4 F#4 G4:2 G4:.5 G4:.5 E5:1.5 D5:.5 C5 B4:2 A4:.5 B4:.5 C5 C5 G4 E4 C4'),
 'ballgame': (190, 'C4:2 C5 A4 G4 E4 G4:3 D4:3 C4:2 C5 A4 G4 E4 G4:6 A4 G#4 A4 E4 F4 G4 A4:2 F4 D4:3 A4:2 A4 A4 B4 C5 D5 B4 A4 G4 E4 D4'),
 'weasel': (200, 'C4 C4:.5 D4 D4:.5 E4:.5 G4:.5 E4:.5 C4 G3:.5 C4 C4:.5 D4 D4:.5 E4:1.5 C4 G3:.5 C4 C4:.5 D4 D4:.5 E4:.5 G4:.5 E4:.5 C4:1.5 A4:1.5 D4 F4:.5 E4:1.5 C4:1.5'),
 'jasmine': (105, 'E4 E4:.5 G4:.5 A4:.5 C5:.5 C5:.5 A4:.5 G4 G4:.5 A4:.5 G4:2 E4 E4:.5 G4:.5 A4:.5 C5:.5 C5:.5 A4:.5 G4 G4:.5 A4:.5 G4:2 G4 G4 G4 E4:.5 G4:.5 A4 A4 G4:2'),
 'ode': (150, 'E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 E4:1.5 D4:.5 D4:2 E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 D4:1.5 C4:.5 C4:2'),
 'elise': (145, 'E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 A4:1.5 C4:.5 E4:.5 A4:.5 B4:1.5 E4:.5 G#4:.5 B4:.5 C5:1.5 E4:.5 E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 A4:1.5 C4:.5 E4:.5 A4:.5 B4:1.5 E4:.5 C5:.5 B4:.5 A4:2'),
 'fifth': (170, 'G4:.5 G4:.5 G4:.5 Eb4:3 R:.5 F4:.5 F4:.5 F4:.5 D4:4 R G4:.5 G4:.5 G4:.5 Eb4:.5 Ab4:.5 Ab4:.5 Ab4:.5 G4:.5 Eb5:.5 Eb5:.5 Eb5:.5 C5:3'),
 'bride': (100, 'C4 F4:.75 F4:.25 F4:2 C4 G4:.75 E4:.25 F4:2 C4 F4:.75 Bb4:.25 Bb4 A4:.75 G4:.25 F4 E4:.75 F4:.25 G4:2'),
 'cancan': (200, 'C4:2 D4:.5 F4:.5 E4:.5 D4:.5 G4 G4 G4:.5 A4:.5 E4:.5 F4:.5 D4 D4 D4:.5 F4:.5 E4:.5 D4:.5 C4:.5 C5:.5 B4:.5 A4:.5 G4:.5 F4:.5 E4:.5 D4:.5 ' * 2 + 'C4:2'),
 'tell': (130, ('G4:.25 G4:.25 G4:.5 G4:.25 G4:.25 G4:.5 G4:.25 G4:.25 C5:.5 D5:.5 E5:.5 G4:.25 G4:.25 G4:.5 G4:.25 G4:.25 C5:.5 E5:.25 E5:.25 D5:.5 B4:.5 G4:.5 ') * 2 + 'C5:2'),
 'entertainer': (165, 'D4:.5 D#4:.5 E4:.5 C5 E4:.5 C5 E4:.5 C5:2.5 C5:.5 D5:.5 D#5:.5 E5:.5 C5:.5 D5:.5 E5 B4:.5 D5 C5:3'),
 'king': (150, 'A3:.5 B3:.5 C4:.5 D4:.5 E4:.5 C4:.5 E4 D#4:.5 B3:.5 D#4 D4:.5 Bb3:.5 D4 A3:.5 B3:.5 C4:.5 D4:.5 E4:.5 C4:.5 E4:.5 A4:.5 G4:.5 E4:.5 C4:.5 E4:.5 G4:2'),
 'kleine': (145, 'G4 R:.5 D4:.5 G4 R:.5 D4:.5 G4:.5 D4:.5 G4:.5 B4:.5 D5:2 C5 R:.5 A4:.5 C5 R:.5 A4:.5 C5:.5 A4:.5 F#4:.5 A4:.5 D4:2'),
}
SR = 32000
STEP = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def render(bpm, text):
    notes = []
    t = 0.0
    for token in text.split():
        m = re.fullmatch(r'(?:([A-G])([#b]?)(\d)|R)(?::([\d.]+))?', token)
        assert m, token
        beats = float(m[4] or 1)
        if m[1]:
            midi = 12 * (int(m[3]) + 1) + STEP[m[1]] + {'#': 1, 'b': -1, '': 0}[m[2]]
            notes.append((t, 440 * 2 ** ((midi + 12 - 69) / 12), beats * 60 / bpm))  # an octave up, like a music box
        t += beats * 60 / bpm
    out = np.zeros(int((t + 1.2) * SR))
    for start, f, _ in notes:
        x = np.arange(int(1.6 * SR)) / SR
        tone = sum(a * np.sin(2 * np.pi * f * k * x) * np.exp(-x * d) for k, a, d in ((0.5, .35, 3), (1, 1, 3.2), (2, .3, 5), (3, .16, 8), (5.4, .06, 18)))
        tone *= np.minimum(1, x / 0.004)
        a = int(start * SR)
        n = min(len(tone), len(out) - a)
        out[a:a + n] += tone[:n]
    return out / np.abs(out).max() * 0.8, t


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name, (bpm, text) in TUNES.items():
        samples, secs = render(bpm, text)
        with tempfile.NamedTemporaryFile(suffix='.wav') as tmp:
            sf.write(tmp.name, samples, SR)
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', tmp.name, '-codec:a', 'libmp3lame', '-b:a', '56k', os.path.join(OUT, name + '.mp3')], check=True)
        beats = sum(float((n.split(':') + ['1'])[1]) for n in text.split())
        print(f'{name} {secs:.1f}s {beats:g} beats')
