#!/usr/bin/env python3
"""
Turn a generated music track into a seamless game loop.

    python3 scripts/music-loops.py IN.mp3 OUT.mp3 --bpm 72 [--min 70 --max 110]

What it does:
  1. decodes the track (ffmpeg) and estimates the tempo near --bpm;
  2. searches for a loop [A, B) a whole number of bars long, away from the
     intro and the ending (which often fades), where the music around B sounds
     most like the music around A (spectral similarity + waveform fine-tune);
  3. bakes the seam: the last 1.5 s of the loop is crossfaded into the audio
     that led up to A, so jumping from B back to A continues the music;
  4. pads the file with 0.5 s of the loop's own end before it and its start
     after it, so a decoder that adds or drops a few ms of MP3 padding still
     lands inside periodic audio;
  5. evens out the loudness so stages match, encodes 96 kbps MP3 and prints
     the loopStart / loopEnd / bpm values for src/audio/stages.ts.

Needs numpy and ffmpeg (with libmp3lame).
"""
import argparse
import json
import subprocess
import sys

import numpy as np

SR = 44100
HOP = 1024
WIN = 2048
PAD = 0.5          # seconds of periodic padding at each end of the file
SEAM = 1.5         # seconds of crossfade baked into the seam
TARGET_RMS = 0.10  # loudness all stages are evened out to (about -20 dBFS RMS)


def decode(path):
    raw = subprocess.run(
        ['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'],
        check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).copy()


def features(mono):
    n = 1 + (len(mono) - WIN) // HOP
    idx = np.arange(WIN)[None, :] + HOP * np.arange(n)[:, None]
    frames = mono[idx] * np.hanning(WIN)[None, :].astype(np.float32)
    mag = np.abs(np.fft.rfft(frames, axis=1)).astype(np.float32)
    # 40 log-spaced bands, 40 Hz to 16 kHz.
    freqs = np.fft.rfftfreq(WIN, 1 / SR)
    edges = np.geomspace(40, 16000, 41)
    bands = np.stack([mag[:, (freqs >= lo) & (freqs < hi)].sum(1) for lo, hi in zip(edges[:-1], edges[1:])], 1)
    logb = np.log1p(bands * 10)
    onset = np.maximum(0, np.diff(logb, axis=0, prepend=logb[:1])).sum(1)
    return logb, onset


def tempo(onset, hint):
    fps = SR / HOP
    env = onset - onset.mean()
    ac = np.correlate(env, env, mode='full')[len(env) - 1:]
    best, score = hint, -1e9
    for bpm in np.arange(hint * 0.85, hint * 1.15, 0.1):
        lag = 60 / bpm * fps
        # Sum the beat and its multiples (bar-level periodicity reinforces it).
        s = sum(np.interp(lag * k, np.arange(len(ac)), ac) / k for k in (1, 2, 4))
        if s > score:
            best, score = bpm, s
    return float(round(best, 1))


def find_loop(feat, dur, bpm, lmin, lmax, beats_per_bar=4):
    fps = SR / HOP
    bar = 60 / bpm * beats_per_bar
    norm = feat / (np.linalg.norm(feat, axis=1, keepdims=True) + 1e-9)
    w = int(3 * fps)
    head, tail = 10.0, 12.0
    best = None
    for a_s in np.arange(head, min(dur * 0.45, 60), 0.25):
        a = int(a_s * fps)
        for nbars in range(int(np.ceil(lmin / bar)), int(lmax / bar) + 1):
            l = nbars * bar
            if a_s + l > dur - tail:
                break
            b = int((a_s + l) * fps)
            sim = float((norm[a - w:a + w] * norm[b - w:b + w]).sum(1).mean())
            if best is None or sim > best[0]:
                best = (sim, a_s, l)
    if best is None:
        sys.exit('track too short for the requested loop length')
    return best


def refine(mono, a, b, search=0.03):
    """Shift B by up to ±30 ms so the waveform around it lines up with A's."""
    n = int(0.25 * SR)
    ref = mono[a - n:a + n]
    best, off = -1e9, 0
    for d in range(-int(search * SR), int(search * SR) + 1, 4):
        seg = mono[b + d - n:b + d + n]
        c = float(np.dot(ref, seg))
        if c > best:
            best, off = c, d
    return b + off


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('out')
    ap.add_argument('--bpm', type=float, required=True, help='tempo asked for in the prompt (search ±15%%)')
    ap.add_argument('--min', type=float, default=70, help='shortest loop, seconds')
    ap.add_argument('--max', type=float, default=110, help='longest loop, seconds')
    ap.add_argument('--kbps', type=int, default=96)
    args = ap.parse_args()

    x = decode(args.src)
    mono = x.mean(1)
    dur = len(mono) / SR
    feat, onset = features(mono)
    bpm = tempo(onset, args.bpm)
    sim, a_s, l = find_loop(feat, dur, bpm, args.min, args.max)
    a = int(round(a_s * SR))
    b = refine(mono, a, int(round((a_s + l) * SR)))
    length = b - a

    # Bake the seam: the loop's last SEAM seconds fade into what preceded A.
    body = x[a:b].copy()
    c = int(SEAM * SR)
    t = np.linspace(0, np.pi / 2, c, dtype=np.float32)[:, None]
    body[-c:] = x[b - c:b] * np.cos(t) + x[a - c:a] * np.sin(t)

    g = TARGET_RMS / (np.sqrt(np.mean(body ** 2)) + 1e-9)
    body *= g
    peak = np.abs(body).max()
    if peak > 0.98:
        body *= 0.98 / peak
    p = int(PAD * SR)
    out = np.concatenate([body[-p:], body, body[:p]]).astype(np.float32)

    subprocess.run(
        ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-',
         '-c:a', 'libmp3lame', '-b:a', f'{args.kbps}k', args.out],
        input=out.tobytes(), check=True)
    info = {
        'src': args.src, 'bpm': bpm, 'similarity': round(sim, 3),
        'sourceStart': round(a / SR, 3), 'sourceEnd': round(b / SR, 3),
        'loopStart': PAD, 'loopEnd': round(PAD + length / SR, 4), 'gain': round(float(g), 3),
    }
    print(json.dumps(info))


if __name__ == '__main__':
    main()
