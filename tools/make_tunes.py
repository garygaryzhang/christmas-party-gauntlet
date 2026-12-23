#!/usr/bin/env python3
"""Makes the tunes for Name That Tune (public/tunes/*.mp3) with sampled instruments.

    apt-get install fluidsynth fluid-soundfont-gm ffmpeg    (FluidR3 soundfont, MIT license)
    pip install mido

TUNES: beats per minute, then notes as name+octave, with :beats when it isn't one beat. R is a rest.
BAND: the instrument that plays the tune, beats per bar, how the chords are played, and the chords (name:beats, N = none).
Add the song to TUNES in public/tunes.js too. Only use melodies published before 1931.
"""
import os, re, subprocess, tempfile
from concurrent.futures import ThreadPoolExecutor
import mido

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
 'entertainer': (165, 'D4:.5 D#4:.5 E4:.5 C5 E4:.5 C5 E4:.5 C5:2.5 C5:.5 D5:.5 D#5:.5 E5:.5 C5:.5 D5:.5 E5 B4:.5 D5 C5:3'),
 'king': (150, 'A3:.5 B3:.5 C4:.5 D4:.5 E4:.5 C4:.5 E4 D#4:.5 B3:.5 D#4 D4:.5 Bb3:.5 D4 A3:.5 B3:.5 C4:.5 D4:.5 E4:.5 C4:.5 E4:.5 A4:.5 G4:.5 E4:.5 C4:.5 E4:.5 G4:2'),
 'kleine': (145, 'G4 R:.5 D4:.5 G4 R:.5 D4:.5 G4:.5 D4:.5 G4:.5 B4:.5 D5:2 C5 R:.5 A4:.5 C5 R:.5 A4:.5 C5:.5 A4:.5 F#4:.5 A4:.5 D4:2'),
 'tender': (92, 'G3 C4 B3 C4 D4 A3 D4:2 C4 B3 A3 B3 C4:4 E4 E4 E4:2 E4 E4 E4:2 E4 D4 C4 D4 E4:4'),
 'fair': (125, 'D4:2 D4 A4:2 A4 E4:1.5 F4:.5 E4 D4:3 R A4 C5 D5:2 C5 A4 B4 G4 A4:3'),
 'sleeves': (140, 'A4 C5:2 D5 E5:1.5 F5:.5 E5 D5:2 B4 G4:1.5 A4:.5 B4 C5:2 A4 A4:1.5 G#4:.5 A4 B4:2 G#4 E4:2'),
 'danny': (92, 'B3 C4 D4 E4:1.5 D4:.5 E4 A4 G4 E4 D4 C4 A3 C4 E4 F4 G4:1.5 A4:.5 G4 E4 C4 E4 D4:3'),
 'mountain': (200, 'G3 A3 C4 C4 C4 C4 A3 G3 E3 G3 C4:4 R:2 C4 D4 E4 E4 E4 E4 G4 E4 D4 C4 D4:5'),
 'canon': (112, 'F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 B4:2 C#5:2 D5 F#5 A5 G5 F#5 D5 F#5 E5 D5 B4 D5 A5 G5 B5 A5 G5'),
 'space': (100, 'C4:3 G4:3 C5:5 E5:.5 Eb5:4.5 C4:3 G4:3 C5:5 Eb5:.5 E5:4.5'),
 'danube': (170, 'C4 C4 E4 G4 G4 G5 G5 R E5 E5 R:2 B3 B3 D4 A4 A4 A5 A5 R F5 F5 R:2'),
 'toccata': (80, 'A5:.25 G5:.25 A5:2 R:.5 G5:.25 F5:.25 E5:.25 D5:.25 C#5:.5 D5:2 R:1 A4:.25 G4:.25 A4:2 R:.5 E4:.5 F4:.5 C#4:.5 D4:2'),
}
INSTRUMENTS = {'piano': 0, 'celesta': 8, 'organ': 16, 'church': 19, 'guitar': 24, 'violin': 40, 'strings': 48, 'choir': 52, 'trumpet': 56,
               'brass': 61, 'clarinet': 71, 'piccolo': 72, 'flute': 73, 'banjo': 105, 'koto': 107, 'pizzicato': 45, 'bassoon': 70, 'bells': 14}
# style: hold = long chords, pah = bass then chords (oom-pah), none = the tune alone (doubled an octave lower)
BAND = {
 'jingle': ('piano', 4, 'pah', 'C:16 F:4 C:4 G:4 C:4'),
 'silent': ('choir', 3, 'hold', 'C:12 G:6 C:6 F:6 C:6'),
 'deck': ('piano', 4, 'pah', 'C:8 G:2 C:2 G:2 C:2 ' * 2),
 'joy': ('trumpet', 4, 'hold', 'C:2 G:2 C:6 G:2 C:4 F:4 G:4 C:4'),
 'wewish': ('flute', 3, 'pah', 'N:1 C:3 F:3 D:3 G:3 E:3 Am:3 Dm:2 G:1 C:2'),
 'tree': ('clarinet', 3, 'hold', 'N:1 C:6 G:4 C:1 ' * 2),
 'faithful': ('church', 4, 'hold', 'G:5 D:4 G:4 G:2 D:1 Em:1 Em:4 D:4 D:2 A:2 D:3'),
 'noel': ('strings', 3, 'hold', 'N:1 C:6 F:3 C:3 F:3 C:1 F:1 G:1 C:2 F:1 C:2'),
 'bells': ('bells', 3, 'hold', 'Am:36'),
 'hark': ('brass', 4, 'hold', 'F:7 C:1 F:5 C:1 F:2'),
 'godrest': ('clarinet', 4, 'hold', 'N:1 Dm:7 C:1 Bb:2 F:1 C:1 A:3 ' * 2),
 'wenceslas': ('flute', 4, 'pah', 'F:6 C:2 Bb:1 F:1 Bb:1 C:1 F:4 ' * 2),
 'manger': ('guitar', 3, 'pah', 'N:1 F:6 Bb:3 F:3 C:8 F:3'),
 'auld': ('violin', 4, 'hold', 'N:1 C:4 G:4 C:4 F:4 C:4 G:4 F:3 G:1 C:3'),
 'twinkle': ('celesta', 4, 'hold', 'C:4 F:2 C:2 F:2 C:2 G:2 C:2'),
 'birthday': ('piano', 3, 'pah', 'N:1 C:3 G:6 C:6 F:3 C:2 G:1 C:2'),
 'rowrow': ('flute', 3, 'pah', 'C:18 G:3 C:3'),
 'yankee': ('piccolo', 4, 'pah', 'C:6 G:2 C:6 G:2 C:4 F:4 G:4 C:4'),
 'susanna': ('banjo', 4, 'pah', 'N:1 C:12 G:4 C:10 G:2 C:3'),
 'saints': ('trumpet', 4, 'pah', 'N:3 C:24 G:5'),
 'grace': ('strings', 3, 'hold', 'N:1 C:6 F:3 C:9 G:5'),
 'macdonald': ('banjo', 4, 'pah', 'G:4 C:2 G:4 D:2 G:8 C:2 G:4 D:2 G:4'),
 'london': ('piano', 4, 'pah', 'C:8 G:4 C:12 G:4 C:4'),
 'mary': ('clarinet', 4, 'pah', 'C:8 G:4 C:12 G:4 C:4'),
 'jacques': ('piano', 4, 'hold', 'C:32'),
 'anthem': ('brass', 3, 'hold', 'N:1 C:3 C:3 C:2 D:1 G:3 C:3 G:3 C:3 C:2'),
 'ballgame': ('organ', 3, 'pah', 'C:6 G:6 C:6 G:6 A:6 Dm:6 D:6 G:6'),
 'weasel': ('clarinet', 3, 'pah', 'C:1.5 G:1.5 C:3 C:1.5 G:1.5 C:3 C:1.5 G:1.5 C:3 F:1.5 G:1.5 C:3'),
 'jasmine': ('koto', 4, 'hold', 'C:2 Am:2 C:4 C:2 Am:2 C:4 C:4 Am:2 C:2'),
 'ode': ('strings', 4, 'hold', 'C:4 C:2 G:2 C:6 G:2 C:4 C:2 G:2 C:4 G:2 C:2'),
 'elise': ('piano', 3, 'solo', 'N:24'),
 'fifth': ('strings', 4, 'none', 'N:20'),
 'bride': ('church', 4, 'hold', 'F:5 C:1 F:4 Bb:1 F:2 C:3'),
 'cancan': ('strings', 4, 'pah', 'C:2 G:2 C:4 G:4 C:4 C:2 G:2 C:4 G:4 C:4 C:2'),
 'entertainer': ('piano', 2, 'pah', 'N:1 C:10 G:1.5 C:3'),
 'king': ('pizzicato', 4, 'none', 'N:16'),
 'kleine': ('strings', 4, 'none', 'N:16'),
}
BAND.update({
 'tender': ('guitar', 4, 'hold', 'C:4 D:4 G:4 C:4 C:4 E:4 C:2 G:2 C:4'),
 'fair': ('flute', 3, 'hold', 'Dm:6 C:3 Dm:3 F:3 G:6 Dm:3'),
 'sleeves': ('strings', 3, 'hold', 'N:1 Am:6 G:6 Am:6 E:5'),
 'danny': ('violin', 4, 'hold', 'N:3 C:3 F:1 C:4 F:1 C:2 F:1 C:4 C:2 G:3'),
 'mountain': ('banjo', 4, 'pah', 'N:2 C:24 G:5'),
 'canon': ('strings', 4, 'hold', 'D:2 A:2 Bm:2 F#m:2 G:2 D:2 G:2 A:2 ' * 2),
 'space': ('brass', 4, 'none', 'N:32'),
 'danube': ('strings', 3, 'pah', 'N:1 C:11 G:12'),
 'toccata': ('church', 4, 'none', 'N:14'),
})
STEP = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
ACC = {'#': 1, 'b': -1, '': 0}
TPB = 480
SOUNDFONT = '/usr/share/sounds/sf2/FluidR3_GM.sf2'


def parse(text):
    out, t = [], 0.0
    for token in text.split():
        m = re.fullmatch(r'(?:([A-G])([#b]?)(\d)|R)(?::([\d.]+))?', token)
        assert m, token
        beats = float(m[4] or 1)
        if m[1]:
            out.append((t, beats, 12 * (int(m[3]) + 1) + STEP[m[1]] + ACC[m[2]]))
        t += beats
    return out, t


def chords(text):
    out, t = [], 0.0
    for token in text.split():
        name, beats = token.split(':')
        if name != 'N':
            m = re.fullmatch(r'([A-G])([#b]?)(m?)', name)
            root = (STEP[m[1]] + ACC[m[2]]) % 12
            out.append((t, float(beats), root, [root, root + (3 if m[3] else 4), root + 7]))
        t += float(beats)
    return out, t


def arrange(name):
    """Notes as (instrument, start beat, beats, pitch, loudness)."""
    lead, bar, style, band = BAND[name]
    tune, total = parse(TUNES[name][1])
    chs, ctotal = chords(band)
    assert abs(total - ctotal) < 1e-6, f'{name}: tune has {total} beats, chords {ctotal}'
    up = 12 if lead in ('celesta', 'piccolo', 'flute', 'bells') else 0
    notes = [(lead, t, b, p + up, 112) for t, b, p in tune]
    if style == 'none':
        notes += [('bassoon' if lead == 'pizzicato' else lead, t, b, p - 12, 95) for t, b, p in tune]
    if style == 'solo':  # Fur Elise: the left hand's rolling chords, wherever the tune rests on a long note
        for t, b, p in tune:
            if b == 1.5:
                left = [45, 52, 57] if p % 12 in (9, 0) else [40, 52, 56]
                notes += [('piano', t + i / 2, 1, q, 70) for i, q in enumerate(left)]
    n = agree = 0
    for t, b, p in tune:  # how much of the tune is in the chord under it
        for ct, cb, _, pcs in chs:
            if ct <= t < ct + cb and b >= 1:
                n += b; agree += b * ((p % 12) in [q % 12 for q in pcs])
    pickup = float(band.split()[0].split(':')[1]) if band.startswith('N:') and chs else 0
    for t, b, root, pcs in chs:
        bass = 36 + root if root >= 4 else 48 + root
        voices = sorted(48 + ((q - 48) % 12) + (12 if (q - 48) % 12 < 4 else 0) for q in pcs)  # between E3 and D#4
        if style == 'hold':
            x = t
            while x < t + b - 1e-6:  # a new breath every bar
                end = min(t + b, x + bar - ((x - pickup) % bar))
                pad = 'church' if lead == 'church' else 'strings'
                notes += [(pad, x, end - x, q, 62) for q in voices] + [('piano', x, end - x, bass, 72)]
                x = end
        else:
            comp = {'banjo': 'guitar', 'organ': 'organ'}.get(lead, 'piano')
            x = t
            while x < t + b - 1e-6:
                beat = (x - pickup) % bar
                low = beat == 0 or (bar == 4 and beat == 2) or x == t
                notes += [(comp, x, min(1, t + b - x), bass, 78)] if low else [(comp, x, .5, q, 60) for q in voices]
                x += min(1, t + b - x)
    return notes, total, agree / n if n else None


def make(name):
    notes, total, agree = arrange(name)
    bpm = TUNES[name][0]
    mid = mido.MidiFile(ticks_per_beat=TPB)
    first = mido.MidiTrack(); mid.tracks.append(first)
    first.append(mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(bpm)))
    lead = BAND[name][0]
    parts = {}
    for inst, t, b, p, v in notes:
        parts.setdefault((inst, v >= 95), []).append((t, b, p, v))
    for ch, ((inst, _), part) in enumerate(parts.items()):
        tr = mido.MidiTrack(); mid.tracks.append(tr)
        tr.append(mido.Message('program_change', channel=ch, program=INSTRUMENTS[inst]))
        tr.append(mido.Message('control_change', channel=ch, control=91, value=60))
        ev = []
        for t, b, p, v in part:
            ev += [(round(t * TPB), 1, 'note_on', p, v), (round((t + b * .95) * TPB), 0, 'note_off', p, 0)]
        now = 0
        for at, _, kind, p, v in sorted(ev):
            tr.append(mido.Message(kind, channel=ch, note=p, velocity=v, time=at - now)); now = at
    secs = total * 60 / bpm
    with tempfile.TemporaryDirectory() as d:
        mid.save(f'{d}/a.mid')
        subprocess.run(['fluidsynth', '-ni', '-q', '-g', '0.8', '-r', '44100', '-F', f'{d}/a.wav', SOUNDFONT, f'{d}/a.mid'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(['ffmpeg', '-nostdin', '-loglevel', 'error', '-y', '-i', f'{d}/a.wav', '-af', f'loudnorm=I=-16:TP=-1.5,afade=t=out:st={secs + .6}:d=0.7', '-t', str(secs + 1.3),
                        '-ar', '44100', '-ac', '1', '-codec:a', 'libmp3lame', '-b:a', '80k', os.path.join(OUT, name + '.mp3')], check=True)
    return f'{name} {secs:.1f}s' + (f' {agree:.0%}' if agree is not None else '')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    assert set(TUNES) == set(BAND)
    with ThreadPoolExecutor(os.cpu_count()) as pool:
        print(' | '.join(pool.map(make, TUNES)))
    for f in os.listdir(OUT):  # tunes that no longer exist
        if f[:-4] not in TUNES:
            os.remove(os.path.join(OUT, f))
