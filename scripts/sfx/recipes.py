"""The game's sounds. Each recipe returns stereo samples; `v` is the take number,
so sounds heard often have several takes that differ the way real presses do.
Tones use D, E, G, A only: every soundtrack stage is in D (minor or major), so a
notice never clashes with the music."""
from kit import *

D3, E3, G3, A3 = 146.83, 164.81, 196.0, 220.0
D4, E4, G4, A4 = 293.66, 329.63, 392.0, 440.0
D5, E5, G5, A5, D6 = 587.33, 659.26, 783.99, 880.0, 1174.66

KEY = [(330, .011, .6), (610, .010, .9), (985, .008, 1), (1530, .0065, .8), (2240, .005, .65), (3350, .004, .5), (5100, .003, .3)]
PLATE = [(212, .16, .8), (388, .14, 1), (631, .11, .8), (977, .085, .7), (1420, .06, .5), (2130, .04, .35), (3260, .025, .2), (4700, .015, .1)]
BEAM = [(148, .5, .9), (311, .42, 1), (472, .36, .7), (833, .30, .8), (1277, .22, .55), (1981, .15, .42), (2870, .10, .28), (4120, .06, .16), (6100, .035, .08)]
GLASS = [(1244, .055, 1), (2015, .032, .5), (3390, .018, .3), (4980, .010, .15)]


def scale(modes, k, d=1.0):
    return [(f * k, t * d, a) for f, t, a in modes]


def press(rng, size=1.0, hard=.5, weight=.5, back=.055, back_amp=.3):
    """A real console key: contact, the cap's body, a little weight, and the key coming back up."""
    o = silence(.22)
    put(o, tick(rng, 1.6, 1800, 8500), 0, 2.2 * hard)
    put(o, body(rng, .15, scale(KEY, 1 / size), hard, .2, .035), .0004, .55)
    put(o, thump(.12, 210 / size, 105 / size, .015), .0008, .42 * weight)
    if back_amp:
        b = back * rng.uniform(.9, 1.12)
        put(o, tick(rng, 1.1, 2500, 9000), b, .9 * back_amp)
        put(o, body(rng, .1, scale(KEY, 1.28 / size, .7), hard * .7, .2, .05), b, .5 * back_amp)
    return o


def relay(rng, k=1.0, amp=1.0):
    """A contactor pulling in behind the panel."""
    o = silence(.5)
    put(o, tick(rng, 2.5, 1100, 7000), 0, 1.7)
    put(o, body(rng, .45, scale(PLATE, k, .55), .45, .4, .02), 0, .4)
    put(o, thump(.25, 150 * k, 72 * k, .045), 0, .42)
    put(o, body(rng, .3, scale(PLATE, k * 1.37, .3), .5, .4, .02), .013, .16)
    return o * amp


def air(rng, sec, f, width, env):
    """Moving air (a drawer, a valve, a passing panel): f(t) = centre in Hz."""
    return moving(noise(rng, sec, -1), band(f, width)) * env * 3


def chord(sec, notes, step, decay, bright, rng, attack=.006, level=lambda k: 1):
    o = silence(sec)
    for k, f in enumerate(notes):
        put(o, tone(sec - k * step, f, attack, decay, bright, .9, rng), k * step, level(k) * .5)
    return o


# ── Interface A: 艦橋控制台 (physical console) ─────────────────────────────

def a_hover(r, v):
    return room(body(r, .06, scale(KEY, 1.5, .55), .25, .2, .06) + stereo(np.zeros(n_of(.06))), 'panel', .25)


def a_click(r, v):
    return room(press(r, 1, .5, .55), 'panel', .35)


def a_tab(r, v):
    o = press(r, .86, .4, .3, .032, .65)
    put(o, air(r, .1, lambda t: 1500 + 9000 * t, .5, curve(.1, [(0, 0), (.02, 1), (.1, 0)], 'cos')), .004, .10)
    return room(o, 'panel', .4)


def a_toggle(r, v):
    o = silence(.25)
    put(o, press(r, 1.15, .65, .5, .03, 0))
    put(o, body(r, .2, scale(PLATE, 2.1, .3), .6, .3, .03), .021, .4)
    return room(o, 'panel', .4)


def a_select(r, v):
    o = silence(.5)
    put(o, press(r, 1.1, .35, .5, .05, .15), 0, .8)
    put(o, tone(.45, D4, .004, .09, .25, .8, r), .004, .22)
    put(o, tone(.45, A4, .004, .07, .2, .8), .004, .10)
    return room(o, 'bridge', .22)


def a_confirm(r, v):
    o = silence(1.1)
    put(o, press(r, 1.25, .55, .9, .07, .2))
    put(o, relay(r, 1.0), .052, .55)
    put(o, tone(1, D4, .008, .22, .2, 1, r), .056, .30)
    put(o, tone(1, A4, .010, .26, .2, 1), .070, .22)
    put(o, tone(1, D5, .012, .16, .2, 2), .082, .08)
    return room(o, 'bridge', .28)


def a_deny(r, v):
    o = silence(.5)
    for k, a in ((0, 1), (.105, .75)):
        put(o, thump(.2, 190, 105, .03), k, .5 * a)
        put(o, tick(r, 2.5, 500, 2600), k, 1.1 * a)
        put(o, body(r, .2, scale(PLATE, 1.15, .25), .3, .3, .02), k, .6 * a)
        put(o, lp(tone(.2, 233, .004, .05, .6, 2), 1200), k, .28 * a)
    return room(drive(o, 1.4), 'panel', .4)


def a_open(r, v):
    o = silence(.8)
    put(o, press(r, 1, .35, .3, .05, 0), 0, .45)
    put(o, air(r, .30, lambda t: 420 * 2 ** (t / .30 * 1.9), .55, curve(.30, [(0, 0), (.13, 1), (.23, .55), (.30, 0)], 'cos')), .008, .30)
    put(o, servo(r, .22, lambda t: 170 + 420 * t, .5) * curve(.22, [(0, 0), (.05, 1), (.16, .8), (.22, 0)], 'cos'), .015, .05)
    put(o, relay(r, 1.5), .215, .30)
    return room(o, 'bridge', .25)


def a_close(r, v):
    o = silence(.7)
    put(o, air(r, .22, lambda t: 1300 * 2 ** (-t / .22 * 1.8), .55, curve(.22, [(0, 0), (.05, 1), (.22, 0)], 'cos')), 0, .26)
    put(o, relay(r, 1.15), .135, .42)
    return room(o, 'bridge', .22)


def a_pause(r, v):
    o = silence(1.3)
    put(o, relay(r, .85), 0, .6)
    t = tt(1.0)
    f = 73.4 + 146.8 * np.exp(-t / .16)
    ph = TAU * np.cumsum(f) / SR
    x = sum(np.sin(h * ph) / h ** 1.35 for h in range(1, 9))
    x = moving(np.stack([x, np.roll(x, 90)]), lowband(lambda s: 300 + 2200 * np.exp(-s / .13)))
    put(o, x * np.minimum(1, t / .01) * np.exp(-t / .26), .01, .30)
    put(o, air(r, .5, lambda s: 1800 * 2 ** (-s * 5), .7, curve(.5, [(0, 0), (.03, 1), (.5, 0)], 'cos')), 0, .12)
    return room(o, 'bridge', .3)


def a_resume(r, v):
    o = silence(1.2)
    put(o, press(r, 1.1, .5, .5, .06, 0), 0, .55)
    t = tt(.62)
    f = 220.2 - 146.8 * np.exp(-t / .11)
    ph = TAU * np.cumsum(f) / SR
    x = sum(np.sin(h * ph) / h ** 1.35 for h in range(1, 9))
    x = moving(np.stack([x, np.roll(x, 90)]), lowband(lambda s: 350 + 2400 * np.clip(s / .22, 0, 1)))
    put(o, x * curve(.62, [(0, 0), (.16, 1), (.25, .8), (.62, 0)], 'cos'), .01, .26)
    put(o, relay(r, 1.2), .17, .45)
    return room(o, 'bridge', .28)


# ── Interface B: 全息玻璃 (projected glass) ────────────────────────────────

def drop(r, f, size=.05, amp=1.0):
    """A fingertip on thin glass: a soft tone that settles, with a breath of air."""
    t = tt(.3)
    o = tone(.3, f, .0025, size, .25, 2.5, r)
    put(o, body(r, .2, scale(GLASS, f / 700, .7), .3, .6, .02), 0, .16)
    return o * amp


def b_hover(r, v):
    return room(lp(drop(r, [880, 990, 784][v % 3] * 1.0, .012), 3500), 'glass', 0.13)


def b_click(r, v):
    o = drop(r, [587, 622, 560, 604][v % 4], .022)
    put(o, thump(.1, 260, 170, .012), 0, .25)
    return room(o, 'glass', 0.18)


def b_tab(r, v):
    o = silence(.4)
    put(o, drop(r, 494, .02), 0, .7)
    put(o, drop(r, 740, .022), .034, .55)
    return room(o, 'glass', 0.21)


def b_toggle(r, v):
    o = silence(.4)
    put(o, drop(r, 392, .02), 0, .8)
    put(o, drop(r, 587, .035), .045, .6)
    return room(o, 'glass', 0.23)


def b_select(r, v):
    o = silence(.6)
    put(o, drop(r, D5, .09), 0, .6)
    put(o, drop(r, A4, .11), .003, .4)
    return room(o, 'glass', 0.33)


def b_confirm(r, v):
    o = silence(1.4)
    for k, (f, a) in enumerate([(D4, .5), (A4, .5), (E5, .34)]):
        put(o, tone(1.3 - k * .05, f, .006, .3, .35, 3, r), k * .048, a)
    put(o, air(r, .4, lambda t: 1200 * 2 ** (t * 4), .6, curve(.4, [(0, 0), (.1, 1), (.4, 0)], 'cos')), 0, .07)
    return room(o, 'glass', 0.39)


def b_deny(r, v):
    o = silence(.6)
    for k, f in ((0, 207.65), (.11, 196.0)):
        put(o, lp(tone(.4, f, .005, .07, .3, 4, r), 1300), k, .7)
        put(o, lp(drop(r, f * 2, .04), 1800), k, .35)
        put(o, thump(.2, 150, 98, .03), k, .15)
    return room(o, 'glass', 0.18)


def b_open(r, v):
    o = silence(1.0)
    put(o, air(r, .36, lambda t: 700 * 2 ** (t / .36 * 2.2), .5, curve(.36, [(0, 0), (.16, 1), (.36, 0)], 'cos')), 0, .20)
    put(o, tone(.8, A4, .05, .13, .2, 4), .03, .24)
    put(o, tone(.8, D5, .05, .16, .2, 4), .09, .26)
    return room(o, 'glass', 0.39)


def b_close(r, v):
    o = silence(.8)
    put(o, air(r, .28, lambda t: 2600 * 2 ** (-t / .28 * 2.2), .5, curve(.28, [(0, 0), (.06, 1), (.28, 0)], 'cos')), 0, .18)
    put(o, tone(.6, D5, .008, .07, .15, 4), 0, .22)
    put(o, tone(.6, A4, .012, .11, .1, 4), .055, .24)
    return room(o, 'glass', 0.31)


def b_pause(r, v):
    o = silence(1.4)
    for f, a, at in ((A4, .32, 0), (E4, .3, .07), (D4 / 2, .4, .13)):
        t = tt(1.2)
        put(o, tone(1.2, f, .02, .26, .12, 5) * 1.0, at, a)
    x = lp(o, 1500)
    return room(x, 'glass', 0.45)


def b_resume(r, v):
    o = silence(1.4)
    for f, a, at in ((D4, .34, 0), (A4, .32, .06), (D5, .26, .12)):
        put(o, tone(1.2, f, .014, .24, .2, 5), at, a)
    return room(lp(o, 3200), 'glass', 0.43)


# ── Radio and notices (shared by both) ─────────────────────────────────────

def radio(r, v):
    """A suit radio opens: the key, carrier noise through a small speaker, a hint of the Quindar tone."""
    o = silence(.62)
    put(o, press(r, .9, .6, .3, .05, 0), 0, .5)
    n = noise(r, .40, 0, .15)
    crk = np.maximum(0, drift(r, .40, 90) - .35) * 1.6
    x = bp(n * (.35 + crk) * curve(.40, [(0, 0), (.012, 1.0), (.07, .5), (.30, .32), (.345, .28), (.40, 0)]), 420, 3100, 3)
    t = tt(.13)
    q = stereo(np.sin(TAU * 1262 * t) * np.minimum(1, np.minimum(t / .006, (.13 - t) / .02)))
    put(x, q, .05, .045)
    x = bp(drive(x * 5, 1.6), 380, 3300, 2)
    put(o, x, .022, .32)
    put(o, tick(r, 2.2, 900, 4000), .40, .5)
    return room(o, 'panel', .5)


def event(r, v):
    """Someone at an outpost needs a decision."""
    o = silence(3.4)
    put(o, thump(.5, 98, 73.4, .13), 0, .35)
    put(o, chord(3.2, [A3 * 2, D5, A4], .19, .75, .35, r, .007, lambda k: [.9, 1, .55][k]))
    put(o, tone(3, D3, .03, .8, .1, 3), 0, .28)
    put(o, tone(3, D4, .03, .7, .1, 4), .19, .14)
    return room(o, 'halo', 0.26)


def request(r, v):
    o = silence(2.6)
    put(o, chord(2.4, [E5, A4], .17, .5, .3, r, .007, lambda k: [.8, 1][k]))
    put(o, tone(2.2, A3, .02, .55, .1, 3), .17, .28)
    return room(o, 'halo', 0.22)


def alarm(r, v):
    """Master alarm: Jeff's servo whine, three times, now a real actuator howling in a metal deck."""
    o = silence(2.9)
    for k in range(3):
        w = servo(r, .56, lambda t: 180 + 235 * (t / .56) ** .85, .7)
        t = tt(.56)
        w = w * curve(.56, [(0, 0), (.05, .8), (.42, 1), (.52, .7), (.56, 0)], 'cos')
        put(o, bp(w, 170, 5200, 1), k * .62, .8)
        put(o, tone(.5, A3 * 2, .02, .25, .5, 4) + tone(.5, 466.16, .02, .25, .5, 4), k * .62 + .06, .10)
        put(o, relay(r, .8), k * .62, .35)
    return room(drive(o, 1.7), 'bridge', .35)


def wind_gust(r, sec, peak, lo=180, hi=900):
    e = curve(sec, [(0, 0), (peak, 1), (sec, 0)], 'cos')
    wob = drift(r, sec, 5, .7, 1.15)
    n = noise(r, sec, -3)
    f = lambda t: np.interp(t, tt(sec), lo + (hi - lo) * (e * wob) ** 1.3)
    x = moving(n, band(f, .9)) * e * 2.2
    for q, a in ((2.02, .5), (3.1, .22)):  # whistling round edges
        x += moving(noise(r, sec), band(lambda t, q=q: f(t) * q, .06)) * e ** 2 * a * 3
    return x


def storm(r, v):
    o = silence(3.6)
    put(o, wind_gust(r, 3.2, 1.3), 0, .8)
    grit = hp(noise(r, 2.6), 2800) * np.maximum(0, drift(r, 2.6, 40) - .45) * curve(2.6, [(0, 0), (1.2, 1), (2.6, 0)], 'cos')
    put(o, grit, .4, .5)
    put(o, tone(2, D3, .02, .6, .3, 4) + .6 * tone(2, 155.56, .02, .5, .3, 4), 0, .34)
    put(o, tone(2, A4, .006, .16, .4, 3, r), 0, .3)
    put(o, tone(2, A4, .006, .22, .4, 3, r), .21, .3)
    return room(o, 'open', .25)


def warn(r, v):
    """Something went wrong somewhere: two muted amber pulses."""
    o = silence(1.0)
    for k, a in ((0, 1), (.15, .8)):
        put(o, lp(tone(.6, G4, .005, .085, .7, 3, r), 2600), k, .55 * a)
        put(o, lp(tone(.6, G3, .005, .08, .5, 3), 1400), k, .35 * a)
        put(o, tick(r, 1.5, 800, 4000), k, .2 * a)
    return room(o, 'bridge', .28)


def good(r, v):
    o = silence(2.0)
    put(o, chord(1.9, [D4, A4], .10, .38, .3, r))
    put(o, tone(1.6, D5, .02, .4, .2, 4), .10, .10)
    return room(o, 'halo', 0.20)


def find(r, v):
    """A discovery in the field: glints that settle on an open chord."""
    o = silence(3.0)
    for k, f in enumerate([D5, A4, E5, A5]):
        put(o, tone(2.4, f, .004, .5 - .05 * k, .55, 3, r), .02 + k * .085, .34 - .04 * k)
    put(o, tone(2.6, D4, .08, .7, .1, 5), .1, .26)
    for _ in range(14):
        put(o, tone(.4, r.choice([D6, 1318.5, 1567.98, 1760]), .002, .06, .4, 2), r.uniform(.1, .9), .035, 0)
    return room(o, 'halo', 0.28)


def level_up(r, v):
    o = silence(4.2)
    put(o, pad(r, 3.8, [D3, A3, D4, E4], lambda t: 400 + 1500 * np.exp(-((t - .7) / .7) ** 2)) * curve(3.8, [(0, 0), (.55, 1), (1.4, .6), (3.8, 0)], 'cos'), 0, .30)
    put(o, thump(.9, 90, 55, .22), 0, .5)
    put(o, chord(3.6, [D4, A4, D5], .13, .7, .35, r), .05, .8)
    return room(o, 'halo', 0.25)


def milestone(r, v):
    """A milestone: the bridge goes quiet, a low swell opens into light."""
    o = silence(7.5)
    e = curve(7, [(0, 0), (1.0, 1), (2.4, .75), (7, 0)], 'cos')
    put(o, pad(r, 7, [D3 / 2, D3, A3, D4, E4, A4], lambda t: 260 + 2600 * np.exp(-((t - 1.15) / 1.0) ** 2) + 300 * np.exp(-t / 4), 5, 11) * e, 0, .42)
    put(o, air(r, 1.2, lambda t: 500 * 2 ** (t * 2.6), .6, curve(1.2, [(0, 0), (.95, 1), (1.2, 0)], 'cos')), 0, .12)
    put(o, thump(1.6, 78, 46, .42), 1.0, .9)
    put(o, body(r, 2.5, scale(BEAM, .5, 2.4), .1, .8, .01), 1.0, .05)
    for k, (f, a) in enumerate([(D5, .30), (A4, .24), (E5, .22), (A5, .13)]):
        put(o, tone(4.5, f, .006, 1.1, .4, 3, r), 1.0 + k * .32, a)
    return room(o, 'halo', 0.31)


# ── The world ──────────────────────────────────────────────────────────────

def roar(r, sec, env, bright, crackle=1.0):
    """A rocket engine: turbulent low end, the tearing crackle of supersonic exhaust, hiss.
    env, bright = arrays over time (level; corner Hz)."""
    t = tt(sec)
    fc = lambda s: np.interp(s, t, bright)
    turb = drift(r, sec, 18, .7, 1.25)
    low = bp(noise(r, sec, -5, .35), 32, 260, 1) * 2.6
    mid = noise(r, sec, -3.5, .8) * turb * 1.5
    # Crackle: steep-fronted pressure pulses at random times.
    n = t.size
    k = r.poisson(170 * sec)
    imp = np.zeros((2, n + 4000))
    at = r.integers(0, n, k)
    amp = r.exponential(1, k) ** 1.5
    pan = r.uniform(.4, 1, (2, k))
    for c in (0, 1):
        np.add.at(imp[c], at + r.integers(0, 40, k), amp * pan[c])
    pulse = np.exp(-tt(.012) / .0016) - .42 * np.exp(-tt(.012) / .0042)
    crk = np.stack([signal.fftconvolve(imp[c], pulse)[:n] for c in (0, 1)])
    x = moving(mid + .30 * crackle * crk, lowband(fc, 1.3)) + low
    return drive(x * env, 1.5)


def launch(r, v):
    s = 6.0
    t = tt(s)
    env = curve(s, [(0, 0), (.10, .55), (.45, 1), (1.6, .85), (6, 0)], 'cos')
    o = silence(s)
    put(o, roar(r, s, env, 350 + 5200 * np.exp(-t / 1.25)))
    put(o, bp(noise(r, .5), 1200, 7000, 1) * hit_env(.5, .02, .12), 0, .55)
    put(o, thump(.8, 85, 38, .2), .06, .9)
    return room(o, 'open', .45)


def rubble(r, sec, count, k=1.0, decay=.4):
    """Grit thrown out and falling back."""
    o = silence(sec)
    for _ in range(count):
        put(o, body(r, .05, [(r.uniform(700, 3800) * k, r.uniform(.002, .007), 1)], .7, 1), min(sec - .06, r.exponential(decay)), .10 * r.exponential(1), r.uniform(-.8, .8))
    return o


def landing(r, v):
    o = silence(4.2)
    s = 1.25
    t = tt(s)
    put(o, roar(r, s, curve(s, [(0, 0), (.35, .8), (.9, 1), (1.08, .35), (1.25, 0)], 'cos'), 900 + 2600 * t, .8), 0, .48)
    put(o, thump(1.0, 74, 36, .2), 1.13, 1.0)
    put(o, thump(.4, 190, 80, .05), 1.13, .8)
    put(o, tick(r, 5, 500, 5000), 1.13, 2.5)
    put(o, body(r, 1.2, scale(BEAM, .62, .55), .25, .7, .02), 1.135, .45)          # the legs take it
    put(o, body(r, .8, scale(PLATE, .8, 1), .3, .6, .02), 1.22, .20)
    put(o, air(r, 1.5, lambda q: 2600 * 2 ** (-q * 1.1), .8, curve(1.5, [(0, 0), (.05, 1), (.5, .4), (1.5, 0)], 'cos')), 1.28, .20)  # struts bleed
    put(o, bp(noise(r, 1.6, -3), 150, 1500, 1) * hit_env(1.6, .03, .4), 1.14, .7)
    put(o, rubble(r, 1.6, 90), 1.2, 1)
    return room(o, 'open', .35)


def clank(r, k=1.0, hard=.55, ring=1.0):
    o = silence(1.6)
    put(o, tick(r, 3.5, 900, 8000), 0, 1.6)
    put(o, body(r, 1.5, scale(BEAM, k, .55 * ring), hard, .7, .03), 0, .42)
    put(o, thump(.4, 130 * k, 62 * k, .06), 0, .6)
    return o


def built(r, v):
    """A module seated: beam down, an impact wrench, pressure on."""
    o = silence(2.6)
    k = [1, .9, 1.1][v % 3]
    put(o, clank(r, .85 * k), 0, .9)
    n = [5, 6, 4][v % 3]
    for i in range(n):  # impact wrench
        at = .30 + i * .047
        put(o, tick(r, 2, 1200, 7000), at, .28)
        put(o, body(r, .12, scale(PLATE, 1.9 * k, .35), .7, .4, .02), at, .22)
    put(o, servo(r, .30, lambda t: 260 + 500 * np.minimum(1, t / .08), .6) * curve(.30, [(0, 0), (.04, 1), (.24, 1), (.30, 0)], 'cos'), .28, .06)
    put(o, clank(r, 1.25 * k, .5, .6), .66, .5)
    put(o, air(r, .5, lambda t: 3800 * 2 ** (-t * 2), .7, hit_env(.5, .012, .12)), .74, .22)
    return room(o, 'hangar', .20)


def founded(r, v):
    """An outpost comes alive: hatch, air, power, and the first lights."""
    o = silence(5.0)
    put(o, clank(r, .7, .4, 1.1), 0, 1)
    put(o, air(r, 1.3, lambda t: 1500 + 2600 * np.exp(-t / .4), .8, curve(1.3, [(0, 0), (.04, 1), (.5, .5), (1.3, 0)], 'cos')), .13, .26)
    t = tt(2.4)
    ph = TAU * np.cumsum(73.4 - 45 * np.exp(-t / .35)) / SR
    hum = sum(np.sin(h * ph) / h for h in range(1, 12))
    put(o, moving(np.stack([hum, np.roll(hum, 130)]), lowband(lambda s: 150 + 900 * np.clip(s / .9, 0, 1))) * curve(2.4, [(0, 0), (.8, 1), (2.4, 0)], 'cos'), .35, .22)
    put(o, chord(3.6, [D4, A4, D5, E5], .17, .9, .35, r, .008, lambda k: [1, .9, .75, .5][k]), .85, .75)
    put(o, tone(3.4, D3, .05, 1.0, .1, 4), .85, .35)
    return room(o, 'halo', 0.21)


def survey(r, v):
    """A radar sounding: a chirp into the ground and its smeared return, with a little telemetry."""
    o = silence(2.4)
    def chirp(sec, f0, f1, a):
        t = tt(sec)
        ph = TAU * np.cumsum(f1 + (f0 - f1) * np.exp(-t / (sec * .22))) / SR
        return a * np.sin(ph) * np.minimum(1, t / .003) * np.exp(-t / (sec * .28))
    put(o, chirp(.32, 1500, 440, 1), 0, .5)
    put(o, thump(.3, 180, 73, .06), 0, .35)
    for k in range(7):
        put(o, lp(chirp(.4, 900, 392, 1), 1400 - 130 * k), .36 + .037 * k + r.uniform(0, .012), .16 * .8 ** k, r.uniform(-.8, .8))
    for k in range(9):
        put(o, tone(.06, r.choice([D5, E5, A5, D6]), .001, .012, .1, 0), .85 + k * .042, .045, r.uniform(-.5, .5))
    return room(o, 'halo', 0.20)


def module(r, v):
    """An ark module: an actuator runs it home, latches fire, the hull rings."""
    o = silence(3.4)
    w = servo(r, .95, lambda t: 120 + 170 * np.minimum(1, t / .3) + 60 * t, .6) * curve(.95, [(0, 0), (.12, 1), (.8, .9), (.95, 0)], 'cos')
    put(o, bp(w, 90, 5000, 1), 0, .30)
    put(o, clank(r, .55, .45, 1.5), .92, 1.25)
    for k, d in enumerate((.17, .235, .31)):
        put(o, relay(r, 1.1 + .12 * k), .92 + d, .5, [-.6, .6, 0][k])
    put(o, air(r, .7, lambda t: 3000 * 2 ** (-t * 1.6), .8, hit_env(.7, .01, .16)), 1.3, .16)
    return room(o, 'hangar', .32)


def unload(r, v):
    """Cargo clamps let go and a container settles."""
    o = silence(2.0)
    put(o, relay(r, 1.2), 0, .7)
    put(o, relay(r, 1.32), .075, .5)
    put(o, air(r, .35, lambda t: 3300 * 2 ** (-t * 2.5), .7, hit_env(.35, .008, .08)), .09, .20)
    put(o, clank(r, [.62, .7][v % 2], .25, .6), .40, 1.0)
    put(o, clank(r, .8, .2, .4), .53, .45)
    return room(o, 'hangar', .20)


def ark_landing(r, v):
    """The ark comes down on its tail: the landing scene cuts the picture to the touchdown at 4.9 s."""
    s = 5.05
    t = tt(s)
    o = silence(10.5)
    put(o, roar(r, s, curve(s, [(0, 0), (1.4, .75), (4.2, 1), (4.6, .9), (4.86, .3), (5.05, 0)], 'cos'), 500 + 700 * t, 1.2), 0, .55)
    put(o, bp(noise(r, s, -4), 40, 110, 2) * curve(s, [(0, 0), (2, .7), (4.6, 1), (4.86, .3), (5.05, 0)], 'cos'), 0, 1.0)
    put(o, thump(3, 62, 28, .7), 4.9, 2.2)
    put(o, thump(1, 150, 60, .13), 4.9, 1.4)
    put(o, tick(r, 8, 300, 4000), 4.9, 4)
    put(o, body(r, 4, scale(BEAM, .36, 2.2), .2, .9, .02), 4.91, .9)
    for at, k, a in ((5.35, .5, .5), (5.9, .42, .35), (6.8, .47, .16)):  # the hull settles
        put(o, clank(r, k, .2, 1.6), at, a, r.uniform(-.5, .5))
    put(o, bp(noise(r, 4.5, -3.5), 90, 1400, 1) * hit_env(4.5, .05, 1.1), 4.92, 1.1)
    put(o, rubble(r, 3.5, 220, .8, .9), 5.0, 1.1)
    put(o, air(r, 3.0, lambda q: 2600 * 2 ** (-q * .6), .8, curve(3, [(0, 0), (.1, 1), (1, .5), (3, 0)], 'cos')), 5.6, .20)
    return room(drive(o, 1.1), 'open', .4)


def bubbles(r, sec, count, decay):
    """Air coming up: each bubble a short ring that rises as it nears the surface."""
    o = silence(sec)
    for _ in range(count):
        d = r.uniform(.03, .11)
        t = tt(d)
        f = r.uniform(180, 900)
        x = np.sin(2 * np.pi * (f * t + f * 2.2 * t * t)) * np.exp(-t / (d * .3))
        put(o, np.stack([x, x]), min(sec - .12, r.exponential(decay)), .12 * r.exponential(1), r.uniform(-.7, .7))
    return o


def ark_splash(r, v):
    """The ark cuts its engine over the sea and drops in at 4.9 s (as ark_landing); its deck opens at 7.1 s, and from 12 to 18 s it is pumped up out of the water."""
    s = 4.95
    t = tt(s)
    o = silence(20)
    put(o, roar(r, s, curve(s, [(0, 0), (1.4, .75), (4.2, 1), (4.6, .8), (4.8, .15), (4.95, 0)], 'cos'), 500 + 700 * t, 1.2), 0, .55)
    put(o, bp(noise(r, s, -4), 40, 110, 2) * curve(s, [(0, 0), (2, .7), (4.6, 1), (4.8, .2), (4.95, 0)], 'cos'), 0, 1.0)
    # Steam where the plume meets the water, then the hull goes in: a deep blow, a wall of water up, and back down as rain.
    put(o, bp(noise(r, 3.4, -1), 900, 6000, 1) * curve(3.4, [(0, 0), (2.4, .5), (3.2, .3), (3.4, 0)], 'cos'), 1.5, .35)
    put(o, thump(3.4, 52, 24, .9), 4.9, 2.2)
    put(o, bp(noise(r, 5.0, -4), 60, 700, 1) * hit_env(5.0, .10, 1.2), 4.9, 1.6)
    put(o, bp(noise(r, 5.0, -1.5), 500, 5200, 1) * hit_env(5.0, .22, 1.1), 4.92, .75)
    put(o, bp(noise(r, 4.0, -1), 1200, 8000, 1) * curve(4.0, [(0, 0), (.9, .9), (2, .5), (4, 0)], 'cos') * drift(r, 4.0, 9, .5, 1.3), 5.6, .30)
    put(o, bubbles(r, 6.0, 260, 1.7), 5.5, .9)
    # Eight arms let go and lie down on the water, then the columns run out and lock.
    put(o, servo(r, 3.2, lambda q: 95 + 60 * np.minimum(1, q / .8), .7) * curve(3.2, [(0, 0), (.3, 1), (2.7, 1), (3.2, 0)], 'cos'), 7.1, .28)
    for at, k, a in ((7.1, .6, .5), (7.35, .55, .35), (10.4, .42, .9), (10.55, .46, .6), (11.9, .5, .55), (12.05, .53, .4)):
        put(o, clank(r, k, .3, 1.5), at, a, r.uniform(-.5, .5))
    put(o, bp(noise(r, 2.4, -2.5), 200, 2600, 1) * hit_env(2.4, .15, .6), 10.3, .7)
    # Ballast out: pumps, water pouring off the deck, quieter as it drains.
    put(o, servo(r, 6.2, lambda q: 62 + 26 * np.minimum(1, q / 2.5), .8) * curve(6.2, [(0, 0), (1, 1), (5.2, .9), (6.2, 0)], 'cos'), 12, .30)
    put(o, bp(noise(r, 7.4, -2), 260, 4200, 1) * curve(7.4, [(0, 0), (1.5, 1), (4, .75), (7.4, 0)], 'cos') * drift(r, 7.4, 6, .6, 1.2), 12.2, .55)
    put(o, clank(r, .4, .3, 1.8), 18, .5)
    return room(drive(o, 1.1), 'open', .4)


def thunder(r, v):
    """Lightning is kilometres long: thunder is its many shocks arriving one after another, each
    duller for the air it crossed."""
    s = 7.5
    n = n_of(s)
    imp = np.zeros((3, 2, n))
    spread = [1.0, 1.35, .8][v % 3]
    for burst, (at, w) in enumerate([(0, 1), (r.uniform(.5, .9), .7), (r.uniform(1.3, 2.0), .75), (r.uniform(2.4, 3.4), .5)]):
        for _ in range(130):
            d = at * spread + r.exponential(.09 + .20 * burst)
            i = n_of(d)
            if i >= n:
                continue
            a = w * r.exponential(1) * np.exp(-d / 1.9)
            imp[min(2, int(d / .7)), :, i] += a * r.uniform(.45, 1, 2) * r.choice([-1, 1], p=[.2, .8])
    pulse = np.exp(-tt(.06) / .004) - .32 * np.exp(-tt(.06) / .0125)
    o = np.zeros((2, n))
    for k, f in enumerate((1500, 520, 240)):
        x = np.stack([signal.fftconvolve(imp[k, c], pulse)[:n] for c in (0, 1)])
        o += lp(x, f, 1) * [1, 1.5, 2.2][k]
    rumble = bp(noise(r, s, -5), 35, 170, 1) * hit_env(s, .1, 1.7) * drift(r, s, 4, .4, 1.3)
    put(o, rumble, .1, 3.2)
    return room(drive(o * .8, 1.2), 'open', .5)


# id: (recipe, takes, loudness LUFS [loudest 400 ms])
UI_A = {'hover': (a_hover, 3, -40), 'click': (a_click, 4, -29), 'tab': (a_tab, 3, -29), 'toggle': (a_toggle, 2, -28), 'select': (a_select, 2, -27),
        'confirm': (a_confirm, 2, -22), 'deny': (a_deny, 2, -25), 'open': (a_open, 2, -26), 'close': (a_close, 2, -27), 'pause': (a_pause, 1, -23), 'resume': (a_resume, 1, -23)}
UI_B = {'hover': (b_hover, 3, -41), 'click': (b_click, 4, -30), 'tab': (b_tab, 2, -29), 'toggle': (b_toggle, 1, -28), 'select': (b_select, 1, -27),
        'confirm': (b_confirm, 1, -22), 'deny': (b_deny, 1, -25), 'open': (b_open, 2, -26), 'close': (b_close, 2, -27), 'pause': (b_pause, 1, -23), 'resume': (b_resume, 1, -23)}
WORLD = {'radio': (radio, 3, -26), 'event': (event, 1, -20), 'request': (request, 1, -21), 'alarm': (alarm, 1, -17), 'storm': (storm, 1, -19), 'warn': (warn, 1, -23),
         'good': (good, 1, -23), 'milestone': (milestone, 1, -18), 'launch': (launch, 2, -17), 'landing': (landing, 2, -17), 'built': (built, 3, -21),
         'founded': (founded, 1, -19), 'survey': (survey, 2, -25), 'find': (find, 1, -21), 'levelUp': (level_up, 1, -19), 'module': (module, 1, -19),
         'unload': (unload, 2, -22), 'arkLanding': (ark_landing, 1, -15), 'arkSplash': (ark_splash, 1, -15), 'thunder': (thunder, 3, -21)}
