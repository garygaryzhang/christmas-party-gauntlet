#!/usr/bin/env python3
"""Records the question clips the iPad plays (public/voice/), with the Kokoro voice model.

Only new or changed lines are recorded, so run it again after adding questions:

    pip install kokoro-onnx soundfile numpy
    # model files from https://github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.0):
    #   kokoro-v1.0.int8.onnx and voices-v1.0.bin
    python3 tools/make_voice.py --model path/to/kokoro-v1.0.int8.onnx --voices path/to/voices-v1.0.bin

Needs node (to list the questions) and ffmpeg (to make small mp3 files).
"""
import argparse, hashlib, json, os, subprocess, sys, tempfile

import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'voice')
# The voices the host can choose in Options. Kokoro voice ids: https://huggingface.co/hexgrad/Kokoro-82M
VOICES = {
    'woman': {'label': 'Natural voice (woman)', 'kokoro': 'af_heart', 'lang': 'en-us'},
    'man': {'label': 'Natural voice (man)', 'kokoro': 'am_michael', 'lang': 'en-us'},
}
SPEED = 0.92  # a touch slower than normal, so everyone can follow


def clip_id(key, text):
    return hashlib.sha1(f'{key}\n{text}'.encode()).hexdigest()[:12]


def trim(samples, sr, pad=0.04, threshold=0.01):
    loud = np.where(np.abs(samples) > threshold)[0]
    if not len(loud):
        return samples
    a = max(0, loud[0] - int(pad * sr))
    b = min(len(samples), loud[-1] + int(pad * sr))
    return samples[a:b]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--model', required=True)
    ap.add_argument('--voices', required=True)
    args = ap.parse_args()
    from kokoro_onnx import Kokoro
    kokoro = Kokoro(args.model, args.voices)

    lines = json.loads(subprocess.check_output(['node', os.path.join(ROOT, 'tools', 'voice-lines.js')]))
    clips = {line['key']: clip_id(line['key'], line['text']) for line in lines}
    made = 0
    for vid, v in VOICES.items():
        folder = os.path.join(OUT, vid)
        os.makedirs(folder, exist_ok=True)
        wanted = set()
        for line in lines:
            cid = clips[line['key']]
            wanted.add(cid + '.mp3')
            path = os.path.join(folder, cid + '.mp3')
            if os.path.exists(path):
                continue
            samples, sr = kokoro.create(line['text'], voice=v['kokoro'], speed=SPEED, lang=v['lang'])
            samples = trim(samples, sr)
            with tempfile.NamedTemporaryFile(suffix='.wav') as tmp:
                sf.write(tmp.name, samples, sr)
                subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', tmp.name, '-ac', '1', '-ar', '24000',
                                '-codec:a', 'libmp3lame', '-b:a', '40k', path], check=True)
            made += 1
            if made % 50 == 0:
                print(f'  {made} clips recorded…', file=sys.stderr)
        for f in os.listdir(folder):  # clips for questions that no longer exist
            if f.endswith('.mp3') and f not in wanted:
                os.remove(os.path.join(folder, f))
    manifest = {'voices': {vid: v['label'] for vid, v in VOICES.items()}, 'clips': clips}
    with open(os.path.join(OUT, 'manifest.json'), 'w') as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=0, sort_keys=True)
    print(f'{made} new clips; {len(clips)} lines × {len(VOICES)} voices')


if __name__ == '__main__':
    main()
