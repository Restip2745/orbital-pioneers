"""Render the game's sound effects: python3 scripts/sfx/make.py OUT_DIR [ui=b|a] [id ...]
Writes <id>-<take>.mp3 (and .wav beside them with --wav). Needs numpy, scipy and ffmpeg."""
import subprocess, sys, zlib
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from kit import SR, loudness, master
import recipes

LOW = {'launch': 30, 'landing': 30, 'arkLanding': 28, 'arkSplash': 24, 'thunder': 30, 'milestone': 32}


def make(job):
    out, name, sid, take, wav = job
    fn, _, lufs = getattr(recipes, name)[sid]
    rng = np.random.default_rng(zlib.crc32(f'{name}/{sid}/{take}'.encode()))
    x = master(fn(rng, take), lufs, LOW.get(sid, 60 if name != 'WORLD' else 40), timed=sid in ('arkLanding', 'arkSplash'))
    f = Path(out) / f'{sid}-{take}'
    wavfile.write(f'{f}.wav', SR, np.round(np.clip(x, -1, 1) * 32767).astype(np.int16).T)
    # Short clicks need the bits (pre-echo); long rumbles don't.
    q = '192k' if x.shape[1] < SR else '112k'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{f}.wav', '-map_metadata', '-1', '-b:a', q, f'{f}.mp3'], check=True)
    if not wav:
        Path(f'{f}.wav').unlink()
    return f'{sid}-{take}', x.shape[1] / SR, loudness(x), 20 * np.log10(np.abs(x).max()), Path(f'{f}.mp3').stat().st_size


if __name__ == '__main__':
    from multiprocessing import Pool
    args = sys.argv[1:]
    wav = '--wav' in args
    args = [a for a in args if a != '--wav']
    ui = next((a[3:] for a in args if a.startswith('ui=')), 'b')
    out, only = args[0], [a for a in args[1:] if not a.startswith('ui=')]
    Path(out).mkdir(parents=True, exist_ok=True)
    sets = [f'UI_{ui.upper()}', 'WORLD']
    jobs = [(out, s, i, t, wav) for s in sets for i, (_, n, _) in getattr(recipes, s).items() if not only or i in only for t in range(n)]
    total = 0
    with Pool() as p:
        for name, sec, l, pk, size in p.imap(make, jobs):
            total += size
            print(f'{name:14} {sec:5.2f}s {l:6.1f} LUFS  peak {pk:5.1f} dB  {size / 1024:6.1f} KB')
    print(f'{total / 1024:.0f} KB')
