#!/usr/bin/env python3
"""Stage 5a — synthesize (or load) the warm piano BGM loops and crisp SFX cues.

Everything is generated procedurally with numpy (seeded, so reruns are bit-identical) and
written to <workdir>/audio/. Drop your own licensed files with the same stem (any format
ffmpeg reads, e.g. bgm_sad.mp3, whoosh.wav) into <skill>/assets/audio/ to override a cue.

When storyboard.json exists (run this AFTER Stage 4), it also pre-mixes the planned music
sections into one full-length bed, audio/bgm_bed.wav, which AudioTrack.tsx ducks per frame.

    python 04_prepare_assets.py --workdir shorts-output/my-story
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

SR = 44100
SKILL_DIR = Path(__file__).resolve().parent.parent
OVERRIDE_DIR = SKILL_DIR / "assets" / "audio"

A4 = 440.0


def midi(n: float) -> float:
    return A4 * 2 ** ((n - 69) / 12)


def write_wav(path: Path, x: np.ndarray, peak: float = 0.89) -> None:
    x = np.asarray(x, dtype=np.float64)
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    m = np.max(np.abs(x)) or 1.0
    x = x / m * peak
    pcm = (x * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def reverb(x: np.ndarray, seconds: float = 1.6, mix: float = 0.28, seed: int = 1) -> np.ndarray:
    """Cheap convolution reverb with an exponentially decaying noise tail (stereo-decorrelated)."""
    from scipy.signal import fftconvolve

    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    env = np.exp(-np.linspace(0, 6.5, n))
    out = []
    for ch in range(2):
        ir = rng.standard_normal(n) * env
        ir[: int(0.012 * SR)] = 0
        wet = fftconvolve(x, ir)[: len(x)]
        wet /= np.max(np.abs(wet)) + 1e-9
        out.append(x / (np.max(np.abs(x)) + 1e-9) * (1 - mix) + wet * mix)
    return np.stack(out, axis=1)


def loopable(x: np.ndarray, tail: np.ndarray) -> np.ndarray:
    """Fold a ring-out tail back onto the start so the loop point is seamless."""
    x = x.copy()
    n = min(len(tail), len(x))
    x[:n] += tail[:n]
    return x


def piano_note(freq: float, dur: float, vel: float = 1.0) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for k, amp in enumerate([1.0, 0.52, 0.28, 0.16, 0.09, 0.05, 0.03], start=1):
        f = freq * k * np.sqrt(1 + 0.00035 * k * k)  # slight string inharmonicity
        if f > SR / 2.2:
            break
        y += amp * np.sin(2 * np.pi * f * t) * np.exp(-t * (1.1 + 0.55 * k) * (1 + freq / 900))
    attack = np.minimum(1, t / 0.006)
    return y * attack * vel


def pad_note(freq: float, dur: float) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    y = sum(np.sin(2 * np.pi * freq * d * t + i) for i, d in enumerate([0.997, 1.0, 1.004, 2.001]))
    env = np.minimum(1, t / (dur * 0.35)) * np.minimum(1, (dur - t) / (dur * 0.35))
    return y * env * 0.25


def render_song(chords, bpm: float, pattern: str, pad: bool, seed: int) -> np.ndarray:
    """chords: list of (bass_midi, [chord tones]) one per bar (4 beats)."""
    beat = 60 / bpm
    bar = beat * 4
    total = int(len(chords) * bar * SR)
    ring = int(3.0 * SR)
    buf = np.zeros(total + ring)
    rng = np.random.default_rng(seed)

    def add(note: float, at: float, dur: float, vel: float) -> None:
        s = max(0, int(at * SR))
        y = piano_note(midi(note), dur, vel)
        buf[s : s + len(y)] += y[: len(buf) - s]

    for b, (bass, tones) in enumerate(chords):
        t0 = b * bar
        add(bass, t0, bar * 1.1, 0.75)
        add(bass + 12, t0, bar * 1.0, 0.35)
        if pattern == "arp":
            seq = [tones[0], tones[1], tones[2], tones[1], tones[0] + 12, tones[2], tones[1], tones[2]]
            for i, n in enumerate(seq):
                add(n, t0 + i * beat / 2 + rng.uniform(-0.006, 0.006), beat * 2.2, 0.5 + 0.12 * (i % 4 == 0) + rng.uniform(-0.04, 0.04))
        elif pattern == "sparse":
            add(tones[0], t0 + beat, beat * 3.5, 0.5)
            add(tones[2], t0 + beat * 2, beat * 3, 0.42)
            add(tones[1] + 12, t0 + beat * 3, beat * 3, 0.5 + rng.uniform(-0.05, 0.05))
        elif pattern == "pulse":
            for i in range(8):
                add(tones[0] - 12, t0 + i * beat / 2, beat * 0.7, 0.45 if i % 2 == 0 else 0.25)
            add(tones[1], t0 + beat * 2, beat * 2.5, 0.35)
        if pad:
            s = int(t0 * SR)
            for n in tones:
                y = pad_note(midi(n), bar * 1.05)
                buf[s : s + len(y)] += y[: len(buf) - s] * 0.16
    body = loopable(buf[:total], buf[total:])
    return reverb(body, 1.8, 0.3, seed)


def bgm_warm() -> np.ndarray:
    # C  G/B  Am  F  — warm, hopeful, 84 bpm
    ch = [(48, [60, 64, 67]), (47, [59, 62, 67]), (45, [57, 60, 64]), (41, [57, 60, 65])] * 2
    return render_song(ch, 84, "arp", False, 3)


def bgm_tension() -> np.ndarray:
    # Am  F  Dm  E — uneasy pulse, 92 bpm
    ch = [(45, [57, 60, 64]), (41, [57, 60, 65]), (38, [57, 62, 65]), (40, [56, 59, 64])] * 2
    return render_song(ch, 92, "pulse", True, 5)


def bgm_sad() -> np.ndarray:
    # Am  F  C  G — melancholic sparse piano + ambient swell, 66 bpm
    ch = [(45, [57, 60, 64]), (41, [53, 57, 60]), (48, [55, 60, 64]), (43, [55, 59, 62])] * 2
    return render_song(ch, 66, "sparse", True, 7)


# ----------------------------------------------------------------- SFX


def _noise(n: int, seed: int) -> np.ndarray:
    return np.random.default_rng(seed).standard_normal(n)


def _bandpass(x: np.ndarray, lo: float, hi: float) -> np.ndarray:
    from scipy.signal import butter, sosfiltfilt

    sos = butter(2, [lo / (SR / 2), min(0.99, hi / (SR / 2))], btype="band", output="sos")
    return sosfiltfilt(sos, x)


def _lowpass(x: np.ndarray, hz: float) -> np.ndarray:
    from scipy.signal import butter, sosfiltfilt

    return sosfiltfilt(butter(2, hz / (SR / 2), output="sos"), x)


def sfx_whoosh() -> np.ndarray:
    n = int(0.42 * SR)
    t = np.linspace(0, 1, n)
    x = _noise(n, 11)
    # sweep the band centre upward by cross-fading three filtered copies
    lo, mid, hi = _bandpass(x, 250, 900), _bandpass(x, 900, 3200), _bandpass(x, 3200, 9000)
    y = lo * (1 - t) ** 2 + mid * np.sin(np.pi * t) + hi * t**2 * 0.7
    return y * np.sin(np.pi * t) ** 1.6



def sfx_pop() -> np.ndarray:
    n = int(0.12 * SR)
    t = np.arange(n) / SR
    f = 900 * np.exp(-t * 22) + 180
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 34)


def sfx_phone_buzz() -> np.ndarray:
    n = int(1.3 * SR)
    t = np.arange(n) / SR
    carrier = np.sign(np.sin(2 * np.pi * 150 * t)) * 0.5 + np.sin(2 * np.pi * 300 * t) * 0.3
    gate = ((t % 0.65) < 0.42).astype(float)
    gate = _lowpass(gate, 60)
    return _lowpass(carrier, 1400) * gate


def sfx_text_ding() -> np.ndarray:
    n = int(0.7 * SR)
    t = np.arange(n) / SR
    y = np.sin(2 * np.pi * 1318 * t) * np.exp(-t * 9)
    s = int(0.11 * SR)
    y[s:] += np.sin(2 * np.pi * 1760 * t[: n - s]) * np.exp(-t[: n - s] * 8)
    return y


def sfx_thunder() -> np.ndarray:
    n = int(3.4 * SR)
    t = np.arange(n) / SR
    x = _lowpass(_noise(n, 31), 240)
    crack = _bandpass(_noise(n, 32), 800, 5000) * np.exp(-t * 16) * 0.9
    rumble = x * (np.exp(-t * 1.25) * (1 + 0.5 * np.sin(2 * np.pi * 3.1 * t) * np.exp(-t)))
    return reverb(crack + rumble * 3.5, 2.2, 0.35, 33)


def sfx_rain_thunder() -> np.ndarray:
    """10 s rain bed with one thunder roll — looped under the whole storm climax."""
    n = int(10 * SR)
    t = np.arange(n) / SR
    rain = _bandpass(_noise(n, 41), 1800, 9500) * 0.5 + _bandpass(_noise(n, 42), 400, 1500) * 0.22
    rain *= 0.85 + 0.15 * np.sin(2 * np.pi * 0.23 * t)
    edge = np.minimum(1, t / 0.6) * np.minimum(1, (10 - t) / 0.9)
    th = sfx_thunder()
    th = th[:, 0] if th.ndim == 2 else th
    y = rain * edge
    s = int(2.2 * SR)
    y[s : s + len(th)] += th[: n - s] / (np.max(np.abs(th)) + 1e-9) * 0.9
    return y


def sfx_crowd_cheer() -> np.ndarray:
    n = int(2.8 * SR)
    t = np.arange(n) / SR
    rng = np.random.default_rng(51)
    y = _bandpass(_noise(n, 52), 500, 3600) * 0.6
    # many overlapping "voices": formant-ish gliding tones
    for _ in range(46):
        f0 = rng.uniform(260, 820)
        st = rng.uniform(0, 1.6)
        d = rng.uniform(0.5, 1.2)
        s = int(st * SR)
        m = int(d * SR)
        tt = np.arange(m) / SR
        glide = f0 * (1 + 0.18 * np.sin(np.pi * tt / d))
        v = np.sin(2 * np.pi * np.cumsum(glide) / SR) * np.sin(np.pi * tt / d) ** 2
        y[s : s + m] += v[: n - s] * 0.09
    env = np.minimum(1, t / 0.25) * np.exp(-np.maximum(0, t - 1.5) * 2.2)
    return reverb(y * env, 1.0, 0.25, 53)



def sfx_impact() -> np.ndarray:
    n = int(0.9 * SR)
    t = np.arange(n) / SR
    f = 110 * np.exp(-t * 9) + 38
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 5.5)
    return y + _lowpass(_noise(n, 71), 900) * np.exp(-t * 26) * 0.6


def sfx_heartbeat() -> np.ndarray:
    n = int(1.0 * SR)
    y = np.zeros(n)
    for at, a in [(0.0, 1.0), (0.26, 0.7)]:
        s = int(at * SR)
        t = np.arange(n - s) / SR
        y[s:] += np.sin(2 * np.pi * (58 + 30 * np.exp(-t * 30)) * t) * np.exp(-t * 16) * a
    return y


# ---- Shorts-style hits and action foley (no melodic / piano content) ----

def _env(n: int, a: float, d: float) -> np.ndarray:
    t = np.arange(n) / SR
    return np.minimum(1, t / max(1e-4, a)) * np.exp(-t / max(1e-4, d))


def _sweep(f0: float, f1: float, n: int, curve: float = 3.0) -> np.ndarray:
    k = np.linspace(0, 1, n)
    f = f1 + (f0 - f1) * np.exp(-k * curve)
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def sfx_boom() -> np.ndarray:
    """Cinematic sub hit: pitch-dropping sub, a bright transient and a short room tail."""
    n = int(2.2 * SR)
    sub = _sweep(62, 30, n, 4.0) * _env(n, 0.004, 0.75)
    body = _lowpass(_noise(n, 81), 900) * _env(n, 0.002, 0.12) * 1.4
    snap = _bandpass(_noise(n, 82), 1500, 7000) * _env(n, 0.001, 0.025) * 0.6
    y = np.tanh((sub * 1.3 + body + snap) * 1.6)
    return reverb(y, 1.4, 0.22, 83)


def sfx_sad_sting() -> np.ndarray:
    """Emotional 'dun': soft low hit with an airy downward whoosh and a long dark tail (no notes)."""
    n = int(2.8 * SR)
    t = np.arange(n) / SR
    sub = _sweep(48, 28, n, 2.5) * _env(n, 0.01, 1.1)
    air = _bandpass(_noise(n, 91), 400, 2600) * np.exp(-t * 2.2) * 0.35
    air *= 1 - np.minimum(1, t / 1.6)
    y = np.tanh((sub * 1.2 + air) * 1.3)
    return reverb(_lowpass(y, 2500), 2.6, 0.38, 92)


def sfx_magic_chime() -> np.ndarray:
    """Sparkle shimmer: rising airy sweep with inharmonic metallic glints (not a melody)."""
    n = int(1.3 * SR)
    t = np.arange(n) / SR
    sweep = _noise(n, 21)
    lo = _bandpass(sweep, 2500, 6000) * np.sin(np.pi * np.minimum(1, t / 0.9)) ** 2
    hi = _bandpass(sweep, 6000, 12000) * np.sin(np.pi * np.minimum(1, t / 1.1)) ** 2 * 0.6
    y = lo + hi
    r = np.random.default_rng(22)
    for _ in range(14):
        at = r.uniform(0.02, 0.8)
        f = r.uniform(3500, 9000)
        s0 = int(at * SR)
        m = n - s0
        tt = np.arange(m) / SR
        y[s0:] += np.sin(2 * np.pi * f * tt + 2.4 * np.sin(2 * np.pi * f * 1.41 * tt)) * np.exp(-tt * 18) * 0.35
    return reverb(y * np.exp(-np.maximum(0, t - 0.8) * 4), 1.0, 0.3, 23)


def sfx_riser() -> np.ndarray:
    """Tension riser into a hit: filtered noise + a tone, both sweeping up for 1.2 s."""
    n = int(1.25 * SR)
    t = np.arange(n) / SR
    k = t / t[-1]
    x = _noise(n, 31)
    bands = [_bandpass(x, 200 + 4000 * (i / 6), 600 + 6000 * (i / 6)) for i in range(7)]
    y = sum(b * np.clip(1 - abs(k * 6 - i), 0, 1) for i, b in enumerate(bands))
    y = y + _sweep(180, 900, n, -1.5) * 0.25
    return y * (0.15 + 0.85 * k ** 2) * (1 - np.clip((t - 1.18) / 0.07, 0, 1))


def sfx_fire() -> np.ndarray:
    """Fire whoosh + crackle."""
    n = int(1.3 * SR)
    t = np.arange(n) / SR
    w = _bandpass(_noise(n, 41), 250, 2500) * np.sin(np.pi * np.minimum(1, t / 1.0)) ** 1.5
    crack = np.zeros(n)
    r = np.random.default_rng(42)
    for _ in range(40):
        s0 = int(r.uniform(0, 1.15) * SR)
        m = min(n - s0, int(0.006 * SR))
        crack[s0:s0 + m] += r.uniform(-1, 1) * np.exp(-np.arange(m) / (0.0015 * SR))
    crack = _bandpass(crack, 1500, 8000) * 3
    return w + crack * np.exp(-t * 1.2)


def sfx_splash() -> np.ndarray:
    """Water splash: a wet slap, a spray of droplets and a short bubbling tail."""
    n = int(1.0 * SR)
    t = np.arange(n) / SR
    slap = _bandpass(_noise(n, 71), 300, 3500) * np.exp(-t * 14)
    spray = _bandpass(_noise(n, 72), 2500, 9000) * np.exp(-t * 5) * 0.6
    bub = np.zeros(n)
    r = np.random.default_rng(73)
    for _ in range(14):
        s0 = int(r.uniform(0.05, 0.7) * SR)
        m = min(n - s0, int(0.04 * SR))
        f0 = r.uniform(500, 1400)
        tt = np.arange(m) / SR
        bub[s0:s0 + m] += np.sin(2 * np.pi * (f0 + 9000 * tt) * tt) * np.exp(-tt * 70) * 0.35
    return slap + spray + bub


def sfx_wave() -> np.ndarray:
    """Rolling wave: a swelling roar of water that crests and crashes."""
    n = int(2.4 * SR)
    t = np.arange(n) / SR
    swell = np.sin(np.pi * np.minimum(1, t / 1.6)) ** 2
    roar = _lowpass(_noise(n, 81), 900) * swell * 1.4
    hiss = _bandpass(_noise(n, 82), 1500, 7000) * swell * 0.5
    crash = _bandpass(_noise(n, 83), 200, 5000) * np.exp(-np.maximum(0, t - 1.5) * 4) * (t > 1.5) * 1.2
    return roar + hiss + crash


def sfx_ice() -> np.ndarray:
    """Ice forming: sharp cracks, glassy inharmonic ring, frosty hiss."""
    n = int(1.2 * SR)
    t = np.arange(n) / SR
    y = _bandpass(_noise(n, 51), 5000, 12000) * np.exp(-t * 5) * 0.3
    for at in (0.0, 0.07, 0.16, 0.3):
        s0 = int(at * SR)
        m = n - s0
        tt = np.arange(m) / SR
        y[s0:] += _bandpass(_noise(m, 52 + int(at * 100)), 2000, 9000) * np.exp(-tt * 70) * 1.2
    for f in (2093, 3389, 5237, 6911):
        y += np.sin(2 * np.pi * f * t) * np.exp(-t * 6) * 0.12
    return reverb(y, 0.9, 0.3, 53)


def sfx_zap() -> np.ndarray:
    """Electric zap: gated buzzy saw + crackling noise."""
    n = int(0.7 * SR)
    t = np.arange(n) / SR
    saw = 2 * ((t * 92) % 1) - 1
    r = np.random.default_rng(61)
    gate = _lowpass((r.random(n) > 0.55).astype(float), 300)
    y = _lowpass(saw, 4000) * gate * 0.7 + _bandpass(_noise(n, 62), 3000, 11000) * gate * 0.6
    return y * np.minimum(1, t / 0.01) * np.exp(-np.maximum(0, t - 0.45) * 12)


def sfx_punch() -> np.ndarray:
    n = int(0.35 * SR)
    t = np.arange(n) / SR
    thump = _sweep(140, 48, n, 9) * np.exp(-t * 16)
    snap = _bandpass(_noise(n, 71), 900, 4500) * np.exp(-t * 90) * 0.9
    return np.tanh((thump + snap) * 2.0)


def sfx_thud() -> np.ndarray:
    n = int(0.5 * SR)
    t = np.arange(n) / SR
    body = _sweep(85, 38, n, 7) * np.exp(-t * 11)
    dirt = _lowpass(_noise(n, 72), 1200) * np.exp(-t * 28) * 0.8
    return np.tanh((body + dirt) * 1.8)


def sfx_hush() -> np.ndarray:
    """Fallback for the meme stinger: three whispered 'hsh' puffs, a little giggle, three more."""
    sr = SR
    rng = np.random.default_rng(7)
    out = np.zeros(int(sr * 2.2))

    def puff(t0, dur=0.17, amp=0.5):
        n = int(dur * sr)
        noise = rng.standard_normal(n)
        # 'sh' colour: high-passed noise via first difference, then a soft envelope
        sh = np.diff(noise, prepend=0.0) * 0.6 + noise * 0.25
        env = np.sin(np.linspace(0, np.pi, n)) ** 1.5
        i = int(t0 * sr)
        out[i:i + n] += sh[: len(out) - i] * env[: len(out) - i] * amp

    def giggle(t0):
        for k in range(4):
            n = int(0.07 * sr)
            tt = np.arange(n) / sr
            f = 520 + 60 * k
            v = np.sin(2 * np.pi * f * tt) * np.sin(np.linspace(0, np.pi, n)) * 0.18
            i = int((t0 + k * 0.09) * sr)
            out[i:i + n] += v[: len(out) - i]

    for k in range(3):
        puff(0.05 + k * 0.22)
    giggle(0.78)
    for k in range(3):
        puff(1.28 + k * 0.22)
    return np.stack([out, out], axis=1) * 0.8


def sfx_poof() -> np.ndarray:
    """Comic poof / 'choo' burst."""
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    x = _noise(n, 73)
    y = _bandpass(x, 600, 5000) * np.exp(-t * 9) * np.minimum(1, t / 0.008)
    return y + _lowpass(x, 500) * np.exp(-t * 14) * 0.6


ASSETS = {
    "bgm_warm.wav": (bgm_warm, 0.8),
    "bgm_tension.wav": (bgm_tension, 0.8),
    "bgm_sad.wav": (bgm_sad, 0.8),
    "whoosh.wav": (sfx_whoosh, 0.7),
    "magic_chime.wav": (sfx_magic_chime, 0.8),
    "pop.wav": (sfx_pop, 0.7),
    "phone_buzz.wav": (sfx_phone_buzz, 0.75),
    "text_ding.wav": (sfx_text_ding, 0.7),
    "thunder.wav": (sfx_thunder, 0.89),
    "rain_thunder.wav": (sfx_rain_thunder, 0.8),
    "crowd_cheer.wav": (sfx_crowd_cheer, 0.8),
    "sad_sting.wav": (sfx_sad_sting, 0.8),
    "impact.wav": (sfx_impact, 0.89),
    "heartbeat.wav": (sfx_heartbeat, 0.85),
    "boom.wav": (sfx_boom, 0.89),
    "riser.wav": (sfx_riser, 0.8),
    "fire.wav": (sfx_fire, 0.8),
    "ice.wav": (sfx_ice, 0.8),
    "splash.wav": (sfx_splash, 0.75),
    "wave.wav": (sfx_wave, 0.8),
    "zap.wav": (sfx_zap, 0.75),
    "punch.wav": (sfx_punch, 0.85),
    "thud.wav": (sfx_thud, 0.85),
    "poof.wav": (sfx_poof, 0.75),
    "hush.wav": (sfx_hush, 0.9),
}


def read_wav(path: Path) -> np.ndarray:
    """PCM16 WAV -> float (n, 2). Every file in audio/ is normalized to this format on import."""
    with wave.open(str(path), "rb") as w:
        ch, sr, n = w.getnchannels(), w.getframerate(), w.getnframes()
        x = np.frombuffer(w.readframes(n), dtype="<i2").astype(np.float64) / 32767
    if sr != SR:
        raise ValueError(f"{path.name}: expected {SR} Hz, got {sr}")
    x = x.reshape(-1, ch)
    return np.repeat(x, 2, axis=1) if ch == 1 else x[:, :2]


def import_override(src: Path, dst: Path) -> None:
    """Convert any user-supplied audio file to PCM16 / 44.1 kHz / stereo with ffmpeg."""
    r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-ac", "2", "-ar", str(SR), "-c:a", "pcm_s16le", str(dst)],
                       capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit(f"[assets] could not import override {src}: {r.stderr[:300]}")


VMR_TARGET_DB = 12.5  # voice RMS over ducked-music RMS during words (QA requires >= 10 dB)


def words_of(wd: Path) -> list[dict]:
    ts = wd / "timestamps.json"
    return json.loads(ts.read_text(encoding="utf-8"))["words"] if ts.exists() else []


def rms_db_under_words(x: np.ndarray, words: list[dict]) -> float:
    """Per-channel RMS (dBFS, power-averaged over channels) of a (n, ch) signal over the spoken words.

    Both voice and music are measured with this SAME convention, so the ratio is what a listener
    hears per channel (ffmpeg's -ac 1 downmix adds up to +3 dB to correlated signals; never mix
    conventions between the two measurements)."""
    segs = [x[int(w["start"] * SR): int(w["end"] * SR)] for w in words]
    seg = np.concatenate([g for g in segs if len(g)]) if any(len(g) for g in segs) else x
    return float(10 * np.log10(np.mean(seg**2) + 1e-24))


def speech_rms_db(wd: Path) -> float | None:
    """Narration level over its spoken words, from voice.mp3 + timestamps.json (stereo, 44.1 kHz)."""
    vo, words = wd / "voice.mp3", words_of(wd)
    if not (vo.exists() and words):
        return None
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(vo), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True)
    x = np.frombuffer(r.stdout, dtype="<f4").astype(np.float64).reshape(-1, 2)
    return rms_db_under_words(x, words)


# ----------------------------------------------------------------- music track (looped excerpt)

BGM_DIR = SKILL_DIR / "assets" / "bgm"


def decode(path: Path) -> np.ndarray:
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True)
    if r.returncode != 0 or not r.stdout:
        raise SystemExit(f"[assets] could not decode music track {path}: {r.stderr[:300]!r}")
    return np.frombuffer(r.stdout, dtype="<f4").astype(np.float64).reshape(-1, 2)


def band_envelope(mono: np.ndarray, hop: int = 256, nfft: int = 2048, bands: int = 40) -> np.ndarray:
    """Log energy in log-spaced frequency bands per hop (a light mel-spectrogram, numpy only)."""
    n = 1 + (len(mono) - nfft) // hop
    idx = np.arange(nfft)[None, :] + hop * np.arange(n)[:, None]
    spec = np.abs(np.fft.rfft(mono[idx] * np.hanning(nfft), axis=1)) ** 2
    freqs = np.fft.rfftfreq(nfft, 1 / SR)
    edges = np.geomspace(60, 12000, bands + 1)
    out = np.stack([spec[:, (freqs >= lo) & (freqs < hi)].sum(axis=1) for lo, hi in zip(edges[:-1], edges[1:])], axis=1)
    return np.log(out + 1e-9)


def find_loop_end(x: np.ndarray, start: float, end_hint: float, search: float = 1.6, win: float = 3.0) -> tuple[float, float]:
    """Loop end L near end_hint such that the music right after L sounds like the music right after
    `start` (same bar position), so jumping L -> start is musically seamless. Returns (L, score)."""
    hop = 256
    mono = x.mean(axis=1)
    lo, hi = max(start + 4.0, end_hint - search), end_hint + search
    seg = mono[: int((hi + win + 0.2) * SR)]
    E = band_envelope(seg, hop)
    w = int(win * SR / hop)
    ia = int(start * SR / hop)
    ref = E[ia: ia + w].ravel()
    ref = (ref - ref.mean()) / (ref.std() + 1e-9)
    best = (-9.0, end_hint)
    for i in range(int(lo * SR / hop), int(hi * SR / hop) + 1):
        c = E[i: i + w].ravel()
        if len(c) != len(ref):
            break
        c = (c - c.mean()) / (c.std() + 1e-9)
        L = i * hop / SR
        score = float(ref @ c / len(ref)) - 0.02 * abs(L - end_hint)  # mild preference for the requested point
        if score > best[0]:
            best = (score, L)
    L = best[1]
    # sample-accurate refinement: align the waveforms just after `start` and after L (±hop)
    a0 = int(start * SR)
    ref_w = mono[a0: a0 + int(0.25 * SR)]
    cands = range(int(L * SR) - hop, int(L * SR) + hop + 1)
    L = max(cands, key=lambda s: float(np.dot(ref_w, mono[s: s + len(ref_w)]))) / SR
    return L, best[0]


def looped_track(cfg: dict, dur: float) -> np.ndarray:
    """Tile track[loop_start:loop_end] to `dur` seconds. Each repeat starts with a short crossfade from
    the track's natural continuation into the loop head, so every seam is continuous and click-free."""
    x = decode(cfg["path"])
    s0 = int(round(cfg["loop_start"] * SR))
    L = int(round(cfg["loop_end_exact"] * SR))
    P = L - s0
    xf = int(cfg.get("crossfade", 0.06) * SR)
    first = x[s0:L]
    unit = first.copy()
    g = np.sin(0.5 * np.pi * np.linspace(0, 1, xf))[:, None] ** 2  # equal-gain (the two sides are correlated)
    unit[:xf] = x[L: L + xf] * (1 - g) + x[s0: s0 + xf] * g
    n = int(round(dur * SR))
    reps = [first] + [unit] * (n // P + 1)
    return np.concatenate(reps)[:n]


def track_config(arg_file: Path | None, loop_start: float | None, loop_end: float | None) -> dict | None:
    """Music track from --bgm, else <skill>/assets/bgm/bgm.json (the skill's default soundtrack)."""
    cfg: dict = {}
    if arg_file is None and (BGM_DIR / "bgm.json").exists():
        cfg = json.loads((BGM_DIR / "bgm.json").read_text(encoding="utf-8-sig"))
        arg_file = BGM_DIR / cfg["file"]
    if arg_file is None:
        return None
    if not Path(arg_file).exists():
        raise SystemExit(f"[assets] music track not found: {arg_file}")
    cfg["path"] = Path(arg_file)
    cfg["loop_start"] = float(loop_start if loop_start is not None else cfg.get("loop_start", 0.0))
    cfg["loop_end"] = float(loop_end if loop_end is not None else cfg.get("loop_end", 20.0))
    return cfg


def build_bed(wd: Path, out: Path, track: dict | None = None) -> Path | None:
    """Pre-mix the storyboard's music into ONE full-length bed.

    With a music track (assets/bgm/bgm.json or --bgm) the track's loop region is tiled seamlessly for
    the whole video and replaces the synthesized bgm_* sections; ambience sections (rain) still play.
    Ducking is applied later, per frame, by AudioTrack.tsx; the bed itself is un-ducked."""
    sbp = wd / "storyboard.json"
    if not sbp.exists():
        return None
    sb = json.loads(sbp.read_text(encoding="utf-8"))
    bed_spec = sb["audio"].get("bed")
    if not bed_spec:
        return None
    dur = float(sb["meta"]["durationSec"])
    n = int(round(dur * SR))
    bed = np.zeros((n, 2))
    sections = sb["audio"]["bgm"]
    if track:
        xL, score = find_loop_end(decode(track["path"]), track["loop_start"], track["loop_end"])
        track["loop_end_exact"] = xL
        music = looped_track(track, dur)
        t = np.arange(n) / SR
        g = np.minimum(1, t / 0.03) * np.sin(0.5 * np.pi * np.clip((dur - t) / 2.0, 0, 1))
        bed += music * g[:, None]
        sections = [s for s in sections if not s["file"].startswith("bgm_")]
        print(f"[assets] music track '{track['path'].name}': loop {track['loop_start']:.3f}-{xL:.3f}s "
              f"(match {score:.2f}), {dur / (xL - track['loop_start']):.1f} repeats")
        (out / "bgm_track_loop.json").write_text(json.dumps({"file": track["path"].name, "loop_start": track["loop_start"],
                                                             "loop_end": round(xL, 5), "match": round(score, 3)}), encoding="utf-8")
    for sec in sections:
        x = read_wav(out / sec["file"])
        s0, s1 = max(0, int(round(sec["start"] * SR))), min(n, int(round(sec["end"] * SR)))
        L = s1 - s0
        if L <= 0 or not len(x):
            continue
        seg = x[np.arange(L) % len(x)]  # tile the loop to the section length
        t = np.arange(L) / SR
        fin = 0.05 if s0 == 0 else 1.2
        fout = 1.6 if s1 >= n else 1.2
        g = np.sin(0.5 * np.pi * np.clip(t / fin, 0, 1)) * np.sin(0.5 * np.pi * np.clip((L / SR - t) / fout, 0, 1))
        bed[s0:s1] += seg * (g * sec["volume"])[:, None]
    # Level the bed against the narration so the voice sits VMR_TARGET_DB above the DUCKED music,
    # whatever the voice (ElevenLabs voices and the offline fallback differ by several dB).
    voice_db = speech_rms_db(wd)
    bed_db = rms_db_under_words(bed, words_of(wd))  # music level *under the words*, same convention as the voice
    ducked = float(sb["audio"].get("duckedVolume", 0.2)) * float(bed_spec.get("volume", 1.0))
    if voice_db is not None:
        target_db = voice_db - 20 * np.log10(ducked) - VMR_TARGET_DB
        scale = 10 ** ((target_db - bed_db) / 20)
        peak = float(np.max(np.abs(bed))) or 1.0
        if peak * scale > 0.95:
            print(f"[assets] bed level capped by peak headroom ({20 * np.log10(0.95 / (peak * scale)):.1f} dB short of target)")
            scale = 0.95 / peak
        bed *= scale
        print(f"[assets] bed levelled: speech {voice_db:.1f} dBFS, bed under words {bed_db:.1f} -> {bed_db + 20 * np.log10(scale):.1f} dBFS "
              f"(voice {VMR_TARGET_DB:.1f} dB over ducked music)")
    peak = float(np.max(np.abs(bed))) or 1.0
    if peak > 0.95:
        bed *= 0.95 / peak
    dst = out / bed_spec["file"]
    pcm = (np.clip(bed, -1, 1) * 32767).astype("<i2")
    with wave.open(str(dst), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    return dst


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workdir", required=True, type=Path)
    ap.add_argument("--force", action="store_true", help="regenerate even if files exist")
    ap.add_argument("--bgm", type=Path, help="music track to loop under the whole video (default: assets/bgm/bgm.json)")
    ap.add_argument("--loop-start", type=float, help="loop region start, seconds (default 0)")
    ap.add_argument("--loop-end", type=float, help="approximate loop end, seconds; snapped to the best musical seam nearby")
    ap.add_argument("--synth-bgm", action="store_true", help="ignore any music track; use the synthesized mood sections")
    a = ap.parse_args()
    wd = a.workdir.resolve()
    out = wd / "audio"
    out.mkdir(parents=True, exist_ok=True)
    made, over = [], []
    meme_dir = OVERRIDE_DIR / "meme"
    if meme_dir.exists():  # meme stingers (fahhh, oh_my_god, vine_boom...): imported as <name>.wav cues
        for p in sorted(meme_dir.glob("*.*")):
            dst = out / f"{p.stem}.wav"
            if a.force or not dst.exists():
                import_override(p, dst)
    for name, (fn, peak) in ASSETS.items():
        dst = out / name
        override = next((p for p in sorted(OVERRIDE_DIR.glob(Path(name).stem + ".*"))), None) if OVERRIDE_DIR.exists() else None
        if override is not None:
            import_override(override, dst)
            over.append(name)
            continue
        if dst.exists() and not a.force:
            continue
        write_wav(dst, fn(), peak)
        made.append(name)
    if made or over:
        print(f"[assets] synthesized {len(made)}, user overrides {len(over)}{' (' + ', '.join(over) + ')' if over else ''}")
    missing = [n for n in ASSETS if not (out / n).exists()]
    if missing:
        print("[assets] MISSING:", missing, file=sys.stderr)
        return 1
    track = None if a.synth_bgm else track_config(a.bgm, a.loop_start, a.loop_end)
    bed = build_bed(wd, out, track)
    if bed:
        print(f"[assets] music bed -> {bed} ({bed.stat().st_size / 1e6:.1f} MB)")
    else:
        print("[assets] (no storyboard.json yet — music bed will be built after Stage 4)")
    print(f"[assets] OK -> {out} ({len(ASSETS)} files)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
