"""Sound-design kit for the game's effects (see docs/sfx.md): struck bodies,
noise shaped over time, warm tones, simulated rooms and mastering.
Everything works on float arrays of shape (2, n) at 48 kHz."""
import numpy as np
from scipy import signal

SR = 48000
TAU = 2 * np.pi


def n_of(sec):
    return int(round(sec * SR))


def silence(sec):
    return np.zeros((2, n_of(sec)))


def tt(sec):
    return np.arange(n_of(sec)) / SR


def stereo(x, pan=0.0):
    """Mono to stereo, equal power, pan -1..1."""
    a = (pan + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)]) * np.sqrt(2) if x.ndim == 1 else x


def put(out, x, at=0.0, gain=1.0, pan=0.0):
    """Mix x into out at a time; whatever runs past the end is dropped."""
    x = stereo(x, pan)
    i = n_of(at)
    n = min(x.shape[1], out.shape[1] - i)
    if n > 0:
        out[:, i:i + n] += gain * x[:, :n]
    return out


def curve(sec, pts, kind='lin'):
    """Envelope through (time, value) points; 'cos' eases between them."""
    t = tt(sec)
    ts, vs = zip(*pts)
    if kind == 'lin':
        return np.interp(t, ts, vs)
    k = np.clip(np.searchsorted(ts, t, 'right') - 1, 0, len(ts) - 2)
    ts, vs = np.array(ts, float), np.array(vs, float)
    x = np.clip((t - ts[k]) / (ts[k + 1] - ts[k]), 0, 1)
    return vs[k] + (vs[k + 1] - vs[k]) * (0.5 - 0.5 * np.cos(np.pi * x))


def hit_env(sec, attack, decay):
    t = tt(sec)
    return np.minimum(1, t / max(attack, 1e-5)) * np.exp(-np.maximum(0, t - attack) / decay)


# ── Filters ────────────────────────────────────────────────────────────────

def lp(x, f, order=2):
    return signal.sosfilt(signal.butter(order, min(f, SR * .45), 'low', fs=SR, output='sos'), x)


def hp(x, f, order=2):
    return signal.sosfilt(signal.butter(order, f, 'high', fs=SR, output='sos'), x)


def bp(x, lo, hi, order=2):
    return signal.sosfilt(signal.butter(order, [lo, min(hi, SR * .45)], 'band', fs=SR, output='sos'), x)


def moving(x, gain, win=1024):
    """Filter whose response moves with time: gain(t[], f[]) -> |H| (short-time spectrum)."""
    f, t, z = signal.stft(x, SR, nperseg=win, noverlap=win * 3 // 4)
    _, y = signal.istft(z * gain(t[None, :], f[:, None]), SR, nperseg=win, noverlap=win * 3 // 4)
    y = y[..., :x.shape[-1]]
    return np.pad(y, [(0, 0)] * (y.ndim - 1) + [(0, x.shape[-1] - y.shape[-1])])


def band(fc, width):
    """Bell on a log-frequency axis (width in octaves), for moving()."""
    return lambda t, f: np.exp(-0.5 * (np.log2(np.maximum(f, 5) / fc(t)) / width) ** 2)


def lowband(fc, slope=2):
    return lambda t, f: 1 / (1 + (f / fc(t)) ** (2 * slope)) ** .5


# ── Sources ────────────────────────────────────────────────────────────────

def noise(rng, sec, tilt=0.0, width=1.0):
    """Stereo noise. tilt = dB per octave (0 white, -3 pink, -6 brown)."""
    n = n_of(sec)
    m = rng.standard_normal((2, n))
    x = m if width >= 1 else np.stack([m[0], m[0] * (1 - width) + m[1] * width])
    if tilt:
        z = np.fft.rfft(x)
        f = np.fft.rfftfreq(n, 1 / SR)
        z *= (np.maximum(f, 25) / 1000) ** (tilt / 6.02)
        x = np.fft.irfft(z, n)
    return x / (x.std() + 1e-12) * .25


def drift(rng, sec, rate, lo=0.0, hi=1.0):
    """Smooth random curve changing about `rate` times a second."""
    k = max(4, int(sec * rate) + 4)
    pts = rng.random(k)
    from scipy.interpolate import PchipInterpolator
    return lo + (hi - lo) * PchipInterpolator(np.linspace(0, sec, k), pts)(tt(sec))


def body(rng, sec, modes, hard=0.5, spread=0.25, jitter=0.0):
    """A struck object: a sum of damped modes (freq, decay s, amp), each at its own place in the stereo field.
    hard 0..1 sets how short the contact is (soft = high modes barely excited)."""
    t = tt(sec)
    out = np.zeros((2, t.size))
    contact = 0.0005 * (1 - hard) + 0.00004
    for f, d, a in modes:
        f = f * (1 + jitter * rng.uniform(-1, 1))
        if f > SR * .42:
            continue
        a = a * np.exp(-(f * contact) ** 2 * 2) * (1 + .25 * rng.uniform(-1, 1) * (jitter > 0))
        put(out, a * np.exp(-t / d) * np.sin(TAU * f * t + rng.uniform(0, .6)), 0, 1, spread * rng.uniform(-1, 1))
    ramp = np.minimum(1, t / contact / 1.5)
    return out * ramp


def tick(rng, ms=1.5, lo=1500, hi=9000):
    """The contact itself: a grain of noise."""
    x = noise(rng, .02, width=.5) * np.exp(-tt(.02) / (ms / 1000))
    return bp(x, lo, hi, 1)


def thump(sec, f0, f1, decay, amp=1.0):
    t = tt(sec)
    f = f1 + (f0 - f1) * np.exp(-t / (decay * .35))
    return amp * np.sin(TAU * np.cumsum(f) / SR) * np.minimum(1, t / .002) * np.exp(-t / decay)


def tone(sec, f, attack=.006, decay=.4, bright=.3, detune=.7, breath=None):
    """Warm struck tone (between a felted key and glass): quiet upper partials that
    die first, and the two ears a few cents apart so it moves."""
    t = tt(sec)
    out = np.zeros((2, t.size))
    for r, a, k in [(1, 1, 1), (2.001, .34, .55), (3.003, .13 * (1 + bright), .32), (4.21, .16 * bright, .16), (6.8, .09 * bright, .07)]:
        if f * r > 16000:
            continue
        e = np.minimum(1, t / attack) ** 1.5 * np.exp(-t / (decay * k))
        for ch, s in ((0, -1), (1, 1)):
            out[ch] += a * e * np.sin(TAU * f * r * 2 ** (s * detune / 1200 * (1 + r * .4)) * t + ch * .35 * r)
    if breath is not None:
        out += .5 * bp(noise(breath, sec, -3), f * .9, f * 3, 1) * np.exp(-t / .03) * np.minimum(1, t / .002)
    return out


def pad(rng, sec, freqs, cutoff, voices=5, cents=9):
    """Analog-style strings: many detuned saws (additive, so no aliasing), a filter that breathes.
    cutoff(t) in Hz."""
    t = tt(sec)
    out = np.zeros((2, t.size))
    fc = cutoff(t)
    for f in freqs:
        for v in range(voices):
            d = f * 2 ** (rng.uniform(-cents, cents) / 1200)
            wob = 1 + .0008 * np.sin(TAU * rng.uniform(.2, .7) * t + rng.uniform(0, 6))
            ph = np.cumsum(d * wob) / SR + rng.random()
            x = np.zeros(t.size)
            for h in range(1, int(min(28, 9000 / f)) + 1):
                x += np.sin(TAU * h * ph) / h / (1 + (h * f / fc) ** 4) ** .5
            put(out, x, 0, 1 / voices / len(freqs) ** .5, rng.uniform(-.8, .8))
    return out


def servo(rng, sec, f, load=.5):
    """An electric actuator: motor whine with its gear mesh and brush noise. f(t) = pitch in Hz."""
    t = tt(sec)
    fr = f(t) * (1 + .004 * drift(rng, sec, 25, -1, 1))
    ph = TAU * np.cumsum(fr) / SR
    out = np.zeros((2, t.size))
    for h, a in [(1, .7), (2, .5), (3, .34), (4, .13), (6, .22), (7, .07), (11, .1), (12.02, .06)]:
        if fr.max() * h < 15000:
            put(out, a * np.sin(h * ph + rng.uniform(0, 6)) * (1 + .25 * np.sin(ph / 6)), 0, 1, rng.uniform(-.35, .35))
    grit = moving(noise(rng, sec, -2, .5), band(lambda tm: np.interp(tm, t, fr) * 7, .5))
    return out * .5 + grit * 2.2 * load


# ── Space ──────────────────────────────────────────────────────────────────

_rooms = {}
ROOMS = {  # seconds to -60 dB at low / high frequencies, pre-delay ms, early reflections, brightness Hz
    'panel': (.16, .07, 1.5, 9, 6500),   # inside a console, right in front of you
    'bridge': (.55, .25, 7, 14, 5200),   # the ark's command deck
    'hangar': (2.2, .8, 18, 18, 4200),   # a big metal bay
    'open': (2.8, .5, 60, 7, 2200),      # outdoors: a few far slaps
    'glass': (.7, .4, 5, 5, 6500),       # B's small bright room
    'halo': (2.6, 1.5, 14, 0, 7000),     # smooth plate for notices
}


def room(x, name, wet, tail=True):
    """Convolve with a simulated room (made once per name) and add it under the dry sound."""
    if name not in _rooms:
        lo, hi, pre, early, bright = ROOMS[name]
        rng = np.random.default_rng(sum(map(ord, name)))
        t = tt(lo * 1.1)
        ir = np.zeros((2, t.size))
        w = rng.standard_normal((2, t.size))
        for c, w8 in [(180, 1), (500, 1), (1400, .9), (3500, .7), (8000, .45)]:
            d = np.interp(np.log(c), [np.log(180), np.log(8000)], [lo, hi])
            ir += w8 * bp(w, c * .55, c * 1.8, 1) * 10 ** (-3 * t / d)
        ir *= np.minimum(1, t / (.004 + pre / 1500))
        ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
        ir = np.concatenate([np.zeros((2, n_of(pre / 1000))), ir], 1)
        for k in range(early):
            at = n_of((pre + rng.uniform(.5, 1) * (k + 1) * pre * .8 + .4) / 1000)
            if at < ir.shape[1]:
                ir[:, at] += rng.choice([-1, 1]) * .32 * .86 ** k * np.array([1, 1]) * rng.uniform(.3, 1, 2)
        _rooms[name] = lp(ir, bright, 1)
    ir = _rooms[name]
    y = np.stack([signal.fftconvolve(x[c], ir[c]) for c in (0, 1)])
    if not tail:
        y = y[:, :x.shape[1]]
    y = y * wet
    y[:, :x.shape[1]] += x
    return y


# ── Finish ─────────────────────────────────────────────────────────────────

def drive(x, k):
    """Soft saturation, oversampled so it adds warmth rather than digital fizz."""
    u = signal.resample_poly(x, 4, 1, axis=-1)
    return signal.resample_poly(np.tanh(u * k) / np.tanh(k), 1, 4, axis=-1)[..., :x.shape[-1]]


def _kweight(x):
    b1, a1 = [1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585]
    b2, a2 = [1, -2, 1], [1, -1.99004745483398, .99007225036621]
    return signal.lfilter(b2, a2, signal.lfilter(b1, a1, x))


def loudness(x):
    """Loudest 400 ms of the sound, K-weighted (EBU R128 'momentary max'), LUFS."""
    x = np.pad(x, [(0, 0), (n_of(.4), n_of(.4))])
    p = np.cumsum((_kweight(x) ** 2).sum(0))
    w = n_of(.4)
    return -.691 + 10 * np.log10((p[w:] - p[:-w]).max() / w + 1e-12)


def master(x, lufs, low=38, ceiling=-1.5, timed=False):
    """Trim silence, clean the bottom, set the loudness, catch peaks, fade the end.
    timed: keep the start as it is, because a scene is cut to it."""
    x = hp(x, low, 2)
    a = np.abs(x).max(0)
    on = np.nonzero(a > a.max() * 10 ** (-52 / 20))[0]
    end = np.nonzero(a > a.max() * 10 ** (-58 / 20))[0][-1]
    x = x[:, 0 if timed else max(0, on[0] - 24):end + 1].copy()
    top = 10 ** (ceiling / 20)
    for _ in range(3):
        x *= 10 ** ((lufs - loudness(x)) / 20)
        # Look-ahead limiter.
        a = np.abs(x).max(0)
        if a.max() > top:
            g = np.minimum(1, top / np.maximum(a, 1e-9))
            from scipy.ndimage import minimum_filter1d, uniform_filter1d
            w = n_of(.0015)
            x *= uniform_filter1d(minimum_filter1d(g, 2 * w + 1), w)
    n = min(x.shape[1] // 4, n_of(.03 if x.shape[1] < SR else .25))
    x[:, -n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    x[:, :12] *= np.linspace(0, 1, 12)
    return x
