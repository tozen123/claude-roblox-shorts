#!/usr/bin/env python3
"""Stage 7 — automated QA audit of a rendered short. Writes qa_report.md + qa_report.json + qa_frames/.

    python 06_qa_validator.py --workdir shorts-output/my-story [--video path/to/final_short.mp4]

Exit code 0 = every check PASSED, 1 = at least one FAIL (fix, re-render, re-run).

Checks
  Streams/sync : h264 1080x1920 @ 60 fps yuv420p + AAC audio; container/video/audio durations within
                 ±0.1 s of timestamps.json; voice track aligned to timestamps (envelope cross-correlation)
  Audio        : sample peak < -0.5 dBFS; loudness sane; speech audible; BGM ducked under speech
                 (planned envelope AND measured from the rendered mix)
  Pacing       : first cut < 3.5 s, >= 2 cuts in 0-5 s, no shot > 3.5 s, consecutive presets differ,
                 every shot has a moving camera + animation + Sun/Moon emotion + UI/SFX cue,
                 no frozen/black stretches in the actual video (ffmpeg freezedetect/blackdetect),
                 measured camera motion in every shot
  Captions     : one caption per spoken word, starts exactly on the word, inside the 1080x1920 safe area
  Frames       : 8 key frames (0.5 s, 3.0 s, act 2, fatal choice, midpoint, storm climax, ignored call,
                 final frame) -> qa_frames/ + contact sheet; exposure/detail sanity on each
"""
from __future__ import annotations

import argparse
import json
import math
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pipeline_common as C  # noqa: E402

DUR_TOL = 0.10
SYNC_TOL = 0.045
PEAK_MAX_DBFS = -0.5
MAX_SHOT = 3.5
FIRST_CUT_MAX = 3.5
HOOK_CUTS_MIN = 2
VMR_MIN_DB = 10.0
PLANNED_DUCK_MIN_DB = 6.0
MEASURED_DUCK_MIN_DB = 3.0
ATTACK, RELEASE = 0.18, 0.45  # must match DUCK_ATTACK / DUCK_RELEASE in remotion-app/src/audio/AudioTrack.tsx


def sh(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")


def decode_audio(path: Path, sr: int, ch: int = 1) -> np.ndarray:
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-vn", "-ac", str(ch), "-ar", str(sr), "-f", "f32le", "-"],
                       capture_output=True)
    x = np.frombuffer(r.stdout, dtype="<f4").astype(np.float64)
    return x.reshape(-1, ch) if ch > 1 else x


def decode_gray(path: Path, fps: int, w: int, h: int) -> np.ndarray:
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-vf", f"fps={fps},scale={w}:{h}:flags=area,format=gray",
                        "-f", "rawvideo", "-"], capture_output=True)
    return np.frombuffer(r.stdout, dtype=np.uint8).reshape(-1, h, w)


def env_rms(x: np.ndarray, sr: int, hop_s: float) -> np.ndarray:
    hop = int(sr * hop_s)
    n = len(x) // hop
    return np.sqrt(np.mean(x[: n * hop].reshape(n, hop) ** 2, axis=1) + 1e-12)


def db(v: float) -> float:
    return 20 * math.log10(max(v, 1e-12))


def duck_envelope(speech, n: int, hop: float) -> np.ndarray:
    t = np.arange(n) * hop
    env = np.ones(n)
    for s, e in speech:
        v = np.where(t < s, (s - t) / ATTACK, np.where(t > e, (t - e) / RELEASE, 0.0))
        env = np.minimum(env, np.clip(v, 0, 1))
    return env


class QA:
    def __init__(self, wd: Path, video: Path, verbose: bool = False):
        self.wd, self.video, self.verbose = wd, video, verbose
        self.sb = C.load_json(wd / "storyboard.json")
        self.ts = C.load_json(wd / "timestamps.json")
        self.results: list[dict] = []
        self.metrics: dict = {}

    def body_r(self, cid: str) -> float:
        c = next((x for x in self.sb.get("characters", []) if x["id"] == cid), {})
        if c.get("monster"):
            return 0.55 * float(c.get("scale") or 1.0) / 1.7  # stick-thin, whatever its height
        if not c.get("species"):
            return float(c.get("scale") or 1.0)  # half-size elves / kids take half the room
        return {"dog": 0.62, "cat": 0.4, "parrot": 0.22}.get(c["species"], 0.6) * float(c.get("size") or 1.0)

    def check(self, group: str, name: str, ok: bool, value, target: str) -> bool:
        self.results.append({"group": group, "check": name, "pass": bool(ok), "value": value, "target": target})
        if self.verbose or not ok:
            print(f"  [{'PASS' if ok else 'FAIL'}] {group} / {name}: {value}  (target {target})", flush=True)
        return ok

    # ------------------------------------------------------------ streams & duration
    def streams(self) -> None:
        r = sh(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(self.video)])
        info = json.loads(r.stdout or "{}")
        vs = [s for s in info.get("streams", []) if s["codec_type"] == "video"]
        aus = [s for s in info.get("streams", []) if s["codec_type"] == "audio"]
        g = "Streams & sync"
        self.check(g, "valid video stream (h264 1080x1920 yuv420p)", bool(vs) and vs[0]["codec_name"] == "h264" and vs[0]["width"] == 1080
                   and vs[0]["height"] == 1920 and vs[0].get("pix_fmt") == "yuv420p",
                   f"{vs[0]['codec_name']} {vs[0]['width']}x{vs[0]['height']} {vs[0].get('pix_fmt')}" if vs else "missing", "h264 1080x1920 yuv420p")
        fps = eval(vs[0]["r_frame_rate"]) if vs else 0  # noqa: S307 — ffprobe "60/1"
        self.check(g, "frame rate", abs(fps - self.sb["meta"]["fps"]) < 0.01, f"{fps:.2f} fps", f"{self.sb['meta']['fps']} fps")
        self.check(g, "valid audio stream", bool(aus) and aus[0]["codec_name"] == "aac" and int(aus[0].get("channels", 0)) >= 1,
                   f"{aus[0]['codec_name']} {aus[0].get('sample_rate')} Hz x{aus[0].get('channels')}" if aus else "missing", "AAC present")
        target = float(self.ts["duration"])
        fd = float(info.get("format", {}).get("duration", 0))
        vd = float(vs[0].get("duration", fd)) if vs else 0
        ad = float(aus[0].get("duration", fd)) if aus else 0
        worst = max(abs(fd - target), abs(vd - target), abs(ad - target))
        self.check(g, "duration matches timestamps.json", worst <= DUR_TOL,
                   f"container {fd:.3f}s / video {vd:.3f}s / audio {ad:.3f}s vs {target:.3f}s (max Δ {worst:.3f}s)", f"±{DUR_TOL}s")
        self.metrics["duration"] = {"container": fd, "video": vd, "audio": ad, "timestamps": target}

    # ------------------------------------------------------------ audio
    def audio(self) -> None:
        g = "Audio"
        st = decode_audio(self.video, 48000, 2)
        peak = float(np.max(np.abs(st))) if st.size else 0.0
        self.check(g, "no clipping (sample peak)", db(peak) < PEAK_MAX_DBFS, f"{db(peak):.2f} dBFS", f"< {PEAK_MAX_DBFS} dBFS")
        r = sh(["ffmpeg", "-hide_banner", "-i", str(self.video), "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"])
        mi = re.findall(r"I:\s+(-?[0-9.]+) LUFS", r.stderr)
        mtp = re.findall(r"Peak:\s+(-?[0-9.]+) dBFS", r.stderr)
        lufs = float(mi[-1]) if mi else float("nan")
        self.check(g, "integrated loudness", -18 <= lufs <= -10, f"{lufs:.1f} LUFS (true peak {mtp[-1] if mtp else '?'} dBTP)", "-18..-10 LUFS")

        sr, hop = 16000, 0.01
        mix = decode_audio(self.video, sr)
        voice = decode_audio(self.wd / "voice.mp3", sr)
        F, V = env_rms(mix, sr, hop), env_rms(voice, sr, hop)
        n = min(len(F), len(V))
        F, V = F[:n], V[:n]
        # sync: cross-correlate onset envelopes (half-wave rectified log-energy derivative)
        on = lambda e: np.maximum(np.diff(np.log(e + 1e-6), prepend=np.log(e[0] + 1e-6)), 0)  # noqa: E731
        of, ov = on(F), on(V)
        lags = range(-50, 51)
        cc = [float(np.dot(of[max(0, L): n + min(0, L)], ov[max(0, -L): n - max(0, L)])) for L in lags]
        lag = list(lags)[int(np.argmax(cc))] * hop
        self.check(g, "voice in sync with word timestamps", abs(lag) <= SYNC_TOL, f"offset {lag * 1000:+.0f} ms", f"±{SYNC_TOL * 1000:.0f} ms")
        speech_mask = np.zeros(n, bool)
        t = np.arange(n) * hop
        for w in self.ts["words"]:
            speech_mask |= (t >= w["start"]) & (t < w["end"])
        sp_db = db(float(np.sqrt(np.mean(F[speech_mask] ** 2)))) if speech_mask.any() else -120
        self.check(g, "speech audible in final mix", sp_db > -35, f"{sp_db:.1f} dBFS RMS during words", "> -35 dBFS")

        # ---- planned ducking: rebuild the music stem exactly as AudioTrack.tsx mixes it
        au = self.sb["audio"]
        envd = duck_envelope(au["speech"], n, hop)
        bed = au.get("bed")
        bed_file = self.wd / "audio" / bed["file"] if bed else None
        if not (bed_file and bed_file.exists()):
            self.check(g, "music bed present", False, f"{bed_file} missing", "audio/bgm_bed.wav")
            return
        bedr = env_rms(decode_audio(bed_file, sr), sr, hop)
        bedr = np.pad(bedr, (0, max(0, n - len(bedr))))[:n]
        gain = (au["duckedVolume"] + (au["openVolume"] - au["duckedVolume"]) * envd) * bed.get("volume", 1.0)
        bgm = bedr * gain
        word_env = envd[speech_mask]
        ducked_share = float(np.mean(word_env <= 1e-3)) if word_env.size else 0.0
        self.check(g, "BGM fully ducked under every spoken word (planned)", ducked_share >= 0.999,
                   f"{ducked_share * 100:.1f}% of word frames at the ducked level", "100%")
        plan_depth = db(au["openVolume"]) - db(au["duckedVolume"])
        self.check(g, "planned duck depth (open vs ducked)", plan_depth >= PLANNED_DUCK_MIN_DB,
                   f"{plan_depth:.1f} dB ({au['openVolume']} -> {au['duckedVolume']}, attack {ATTACK}s / release {RELEASE}s)",
                   f">= {PLANNED_DUCK_MIN_DB} dB")
        Vv = V * au.get("voiceVolume", 1.0)
        vmr = db(float(np.sqrt(np.mean(Vv[speech_mask] ** 2)))) - db(float(np.sqrt(np.mean(bgm[speech_mask] ** 2))))
        self.check(g, "planned voice-to-music ratio under words", vmr >= VMR_MIN_DB, f"{vmr:.1f} dB", f">= {VMR_MIN_DB} dB")

        # ---- measured ducking in the RENDERED mix, without voice subtraction:
        # voice-free frames (gaps between words) carry only music (+SFX, masked out). Normalising the
        # mix by the un-ducked bed level gives the gain actually applied; compare frames where the
        # envelope says "ducked" with frames at the swell peaks between sentences.
        Ls = int(round(lag / hop))
        Va = np.roll(V, Ls)
        Ba = np.roll(bedr, Ls)
        sfx_mask = np.zeros(n, bool)
        for s in au["sfx"]:
            f = self.wd / "audio" / s["file"]
            d = (f.stat().st_size - 44) / (44100 * 4) if f.exists() else 1.6  # PCM16 stereo 44.1 kHz
            sfx_mask |= (t >= s["t"] - 0.05) & (t < s["t"] + d + 0.1)
        clean = (Va < 0.002) & ~sfx_mask & (Ba > 0.004)
        low = clean & (np.roll(envd, Ls) <= 0.05)
        high = clean & (np.roll(envd, Ls) >= 0.5)
        if low.sum() >= 30 and high.sum() >= 15:
            g_low = float(np.median(F[low] / Ba[low]))
            g_high = float(np.median(F[high] / Ba[high]))
            m_depth = db(g_high) - db(g_low)
            expect = db(float(np.median(gain[np.roll(high, -Ls)]))) - db(au["duckedVolume"])
            ok = m_depth >= MEASURED_DUCK_MIN_DB
            val = (f"{m_depth:.1f} dB louder at swell peaks than under ducking (expected ≈{expect:.1f} dB; "
                   f"{int(low.sum())} ducked / {int(high.sum())} swell frames)")
        else:
            ok, m_depth = False, 0.0
            val = f"not enough clean frames (ducked {int(low.sum())}, swell {int(high.sum())})"
        self.check(g, "measured BGM ducking in rendered mix", ok, val, f">= {MEASURED_DUCK_MIN_DB} dB")
        self.metrics["audio"] = {"peak_dbfs": db(peak), "lufs": lufs, "sync_ms": lag * 1000, "vmr_db": vmr, "planned_duck_db": plan_depth,
                                 "ducked_word_share": ducked_share, "measured_duck_db": m_depth, "speech_rms_dbfs": sp_db}

    # ------------------------------------------------------------ storyboard & pacing
    def pacing(self) -> None:
        g = "Storyboard & pacing"
        shots = self.sb["shots"]
        dur = float(self.sb["meta"]["durationSec"])
        cuts = [s["start"] for s in shots[1:]]
        first = cuts[0] if cuts else dur
        self.check(g, "first cut", first < FIRST_CUT_MAX, f"{first:.2f}s", f"< {FIRST_CUT_MAX}s")
        hook = [c for c in cuts if c <= 5.0]
        self.check(g, "cuts in the 0-5 s hook", len(hook) >= HOOK_CUTS_MIN, f"{len(hook)} cuts at {', '.join(f'{c:.2f}s' for c in hook)}", f">= {HOOK_CUTS_MIN}")
        lens = [s["end"] - s["start"] for s in shots]
        longest = max(lens)
        self.check(g, "no shot longer than 3.5 s", longest <= MAX_SHOT, f"max {longest:.2f}s, median {float(np.median(lens)):.2f}s, {len(shots)} shots", f"<= {MAX_SHOT}s")
        self.check(g, "cut rhythm (median shot length)", 1.2 <= float(np.median(lens)) <= 3.0, f"{float(np.median(lens)):.2f}s", "1.2-3.0s")
        # a jump cut = same preset on the same subject; the same framing on ANOTHER subject (shot /
        # reverse shot: the boy, then the dog he rejects) is a real cut
        def subj_far(a, b):
            fa, fb = a["camera"]["focus"], b["camera"]["focus"]
            ta, tb = a["camera"].get("target"), b["camera"].get("target")
            if ta and tb and math.hypot(ta[0] - tb[0], ta[2] - tb[2]) > 3.0:
                return True  # over the same shoulder at someone else
            pa, pb = a["camera"].get("at"), b["camera"].get("at")
            if bool(pa) != bool(pb) or (pa and pb and math.dist(pa, pb) > 1.0):
                return True  # an authored camera (at/aim) is its own framing; its preset is only a label
            return math.hypot(fa[0] - fb[0], fa[2] - fb[2]) > 1.2 or abs(a["camera"].get("yaw", 0) - b["camera"].get("yaw", 0)) > 0.6
        same = [shots[i]["id"] for i in range(1, len(shots)) if shots[i]["camera"]["preset"] == shots[i - 1]["camera"]["preset"]
                and shots[i]["env"] == shots[i - 1]["env"] and not subj_far(shots[i], shots[i - 1])]
        self.check(g, "consecutive shots change camera preset", not same, "all distinct" if not same else f"repeats at {same[:6]}", "0 repeats")
        drama = [(s["drama"]["kind"], s["drama"]["at"]) for s in shots if s.get("drama")]
        in_hook = any(t_ < 5.0 for _, t_ in drama)
        self.check(g, "dramatic moments (>= 2, one in the hook)", len(drama) >= 2 and in_hook,
                   ", ".join(f"{k}@{t_:.1f}s" for k, t_ in drama) or "none", ">= 2 incl. one < 5 s")
        # a dramatic moment is a set piece: count what is HAPPENING in it (actions / movement / reactions,
        # effects, props in play, set pieces breaking)
        calm = {"idle", "talk", "listen", "nod", "sit", "sad", "wave", "cheer", "laugh", "point"}
        thin = []
        for s in shots:
            if not s.get("drama"):
                continue
            n = sum(1 for a in s["actors"] if a.get("animTimeline") or a.get("exprTimeline") or a.get("path") or a.get("to") or a.get("anim") not in calm)
            n += min(4, len(s["fx"])) + len(s.get("props", [])) + (1 if s["camera"].get("move") in ("orbit", "push") else 0)
            n += sum(1 for e in (self.sb.get("sets", {}).get(s["env"]) or {}).get("elements", []) if e.get("breakAt") and s["start"] - 1 <= e["breakAt"] <= s["end"])
            if n < (3 if s["drama"]["kind"] in ("loss", "reveal") else 4):  # quiet moments may be sparser, never static
                thin.append(f"{s['id']}({n})")
        self.check(g, "dramatic moments are staged richly (>= 4 things happening; 3 for a loss / reveal)", not thin, "all rich" if not thin else ", ".join(thin[:6]), ">= 4 each")
        # continuity: an actor who already arrived must not enter again in the next moment of the same set
        replays = []
        for i in range(1, len(shots)):
            a0, a1 = shots[i - 1], shots[i]
            if a0["env"] != a1["env"]:
                continue
            for x in a1["actors"]:
                if x.get("extra") or not x.get("path"):
                    continue
                y = next((q for q in a0["actors"] if q["id"] == x["id"] and not q.get("extra") and q.get("path")), None)
                if not y:
                    continue
                same_start = all(abs(x["path"]["from"][k] - y["path"]["from"][k]) < 0.5 for k in range(3))
                moved = any(abs(x["path"]["from"][k] - x["path"]["to"][k]) > 1.0 for k in range(3))
                if same_start and moved and abs(x["path"]["start"] - y["path"]["start"]) > 0.05:
                    replays.append(f"{x['id']}@{a1['start']:.1f}s")
        overlaps = []
        for s in shots:
            mains = [a for a in s["actors"] if not a.get("extra")]
            pts = {}
            for a in mains:
                e = (a.get("path") or {}).get("to") or a.get("to") or a["pos"]
                pts[a["id"]] = (a["pos"], e)
            ids = list(pts)
            for i in range(len(ids)):
                for j in range(i + 1, len(ids)):
                    (p0, e0), (p1, e1) = pts[ids[i]], pts[ids[j]]
                    close = min(((p0[0] - p1[0]) ** 2 + (p0[2] - p1[2]) ** 2) ** 0.5, ((e0[0] - e1[0]) ** 2 + (e0[2] - e1[2]) ** 2) ** 0.5)
                    # interacting pairs (touch / face-to-face) may stand closer than strangers
                    hold = any(a.get("reach") or a.get("lookAt") in (ids[i], ids[j]) for a in mains if a["id"] in (ids[i], ids[j]))
                    # pets are smaller than people; a pet perched up on someone is not an overlap
                    ai, aj = next(a for a in mains if a["id"] == ids[i]), next(a for a in mains if a["id"] == ids[j])
                    if abs(ai["pos"][1] - aj["pos"][1]) > 1.2 or ai.get("_contact") or aj.get("_contact"):
                        continue  # perched up on someone, or meant to touch (a dog slamming into legs)
                    k = (self.body_r(ids[i]) + self.body_r(ids[j])) / 2
                    if close < (0.9 if hold else 1.6) * k:
                        overlaps.append(f"{ids[i]}+{ids[j]}@{s['start']:.1f}s")
        self.check(g, "characters never overlap (bodies)", not overlaps, "none" if not overlaps else ", ".join(overlaps[:6]), "0 overlaps")
        self.check(g, "no replayed entrances (continuity)", not replays, "none" if not replays else ", ".join(replays[:6]), "0 replays")
        missing = []
        for i, s in enumerate(shots):
            anim = bool(s["actors"]) or bool(s["fx"])
            # a cue makes a CUT readable; continuous camera moves (pan) and fades (dip) are not cuts
            cue = bool(s["ui"]) or s.get("transition", "cut") in ("pan", "dip_black", "dip_white", "sky", "floor", "pass") or \
                any(s["start"] - 0.25 <= x["t"] < s["end"] for x in self.sb["audio"]["sfx"])
            if not (s["camera"]["preset"] and anim and s["sky"]["emotion"] and cue):
                missing.append(f"{s['id']}({'anim' if not anim else ''}{'cue' if not cue else ''})")
        self.check(g, "every shot: camera + animation + Sun/Moon emotion + UI/SFX cue", not missing,
                   "all shots complete" if not missing else f"{len(missing)} incomplete: {missing[:6]}", "all shots")
        emotions = {s["sky"]["emotion"] for s in shots}
        self.check(g, "reactive Sun/Moon emotion arc", len(emotions) >= 3, ", ".join(sorted(emotions)), ">= 3 distinct emotions")
        onset = self.ts["words"][0]["start"]
        self.check(g, "narration starts at 0.0 s with the town rule", onset <= 0.15 and re.match(r"(?i)in this (town|world)",
                   " ".join(w["text"] for w in self.ts["words"][:3])) is not None, f"first word at {onset:.2f}s: "
                   f"\"{' '.join(w['text'] for w in self.ts['words'][:4])}…\"", "<= 0.15s, 'In this town/world'")

        # ---- empirical video analysis
        fps_a, W, H = 10, 108, 192
        fr = decode_gray(self.video, fps_a, W, H).astype(np.int16)
        self.frames_small = fr
        if len(fr) < 10:
            self.check(g, "video decodes", False, f"{len(fr)} frames", "> 10 frames")
            return
        r = sh(["ffmpeg", "-hide_banner", "-i", str(self.video), "-vf", "freezedetect=n=0.003:d=3.5,blackdetect=d=0.1:pix_th=0.06",
                "-an", "-f", "null", "-"])
        freezes = re.findall(r"freeze_duration: ([0-9.]+)", r.stderr)
        blacks = re.findall(r"black_duration:([0-9.]+)", r.stderr)
        self.check(g, "no frozen stretch >= 3.5 s in video", not freezes, "none" if not freezes else f"{freezes}", "0")
        self.check(g, "no black frames", not blacks, "none" if not blacks else f"{len(blacks)} segments", "0")
        # camera motion per shot: mean abs difference between the shot's first and last analysed frame
        static = []
        motions = []
        for s in shots:
            a, b = int(math.ceil((s["start"] + 0.12) * fps_a)), int(math.floor((s["end"] - 0.12) * fps_a))
            if b - a < 2 or b >= len(fr):
                continue
            m = float(np.mean(np.abs(fr[b] - fr[a])))
            motions.append(m)
            if m < 1.5:
                static.append(f"{s['id']}={m:.1f}")
        self.check(g, "measured motion in every shot (no static camera)", not static,
                   f"min {min(motions):.1f}, median {float(np.median(motions)):.1f} (mean |Δpx| first→last frame)" if not static else f"static: {static[:6]}",
                   ">= 1.5 per shot")
        # detected cuts in the actual render
        diffs = np.mean(np.abs(np.diff(fr, axis=0)), axis=(1, 2))
        thr = max(12.0, float(np.percentile(diffs, 80)) * 2.2)
        # a hard cut is either a big absolute change or a spike far above its neighbours (two shots with the same palette)
        det = []
        for i, d in enumerate(diffs):
            nb = np.concatenate([diffs[max(0, i - 4):i], diffs[i + 1:i + 5]])
            local = float(np.median(nb)) if len(nb) else 0.0
            if d > thr or (d > 4.0 and d > 3.5 * max(local, 0.8)):
                det.append((i + 1) / fps_a)
        first_det = next((c for c in det if c > 0.15), None)
        self.check(g, "first visual cut detected in video", first_det is not None and first_det < FIRST_CUT_MAX,
                   f"{first_det:.2f}s" if first_det else "none", f"< {FIRST_CUT_MAX}s")
        self.metrics["pacing"] = {"shots": len(shots), "median_shot": float(np.median(lens)), "max_shot": longest, "first_cut": first,
                                  "hook_cuts": hook, "detected_cuts": len(det)}

    # ------------------------------------------------------------ captions
    def captions(self) -> None:
        g = "Captions"
        caps = self.sb["captions"]
        cs = self.sb["captionStyle"]
        Wpx, Hpx = self.sb["meta"]["width"], self.sb["meta"]["height"]
        safe = C.CAPTION_SAFE
        bad, worst_w = [], 0.0
        for c in caps:
            text = " ".join(w["text"] for w in c["words"])
            emph = max((1.28 if w.get("emph") else 1.0) for w in c["words"])
            est = len(text) * C.CAPTION_CHAR_W * cs["fontSize"] * emph
            fit = min(1.0, cs["maxWidthPct"] * Wpx / 1.12 / est) if est else 1.0  # PopCaptions fits with room for the pop
            font = cs["fontSize"] * fit
            width = min(est, cs["maxWidthPct"] * Wpx / 1.12) * 1.12  # + pop overshoot
            height = font * 1.08 * emph * 1.12 + font * 0.26  # + stroke/shadow
            top, bottom = cs["topPct"] * Hpx - height / 2, cs["topPct"] * Hpx + height / 2
            left, right = (Wpx - width) / 2, (Wpx + width) / 2
            worst_w = max(worst_w, width / Wpx)
            if top < safe["top"] * Hpx or bottom > safe["bottom"] * Hpx or left < safe["left"] * Wpx or right > safe["right"] * Wpx:
                bad.append(text)
        self.check(g, "captions inside safe area (10%-80% V, 5%-95% H)", not bad,
                   f"all {len(caps)} inside; band {cs['topPct'] * 100:.1f}% from top, widest {worst_w * 100:.0f}% of width" if not bad else f"outside: {bad[:5]}",
                   "all inside")
        spoken = [w for w in self.ts["words"] if re.sub(r"[^\w']", "", w["text"])]
        self.check(g, "one caption per spoken word", len(caps) == len(spoken), f"{len(caps)} captions / {len(spoken)} words", "equal")
        drift = max((abs(c["start"] - w["start"]) for c, w in zip(caps, spoken)), default=0)
        self.check(g, "caption onsets locked to word timestamps", drift <= 0.001, f"max drift {drift * 1000:.1f} ms", "0 ms")
        overlap = sum(1 for a, b in zip(caps, caps[1:]) if a["end"] > b["start"] + 1e-6)
        self.check(g, "captions never overlap", overlap == 0, f"{overlap} overlaps", "0")

    # ------------------------------------------------------------ frames
    def key_times(self) -> list[tuple[str, float]]:
        shots = self.sb["shots"]
        dur = float(self.sb["meta"]["durationSec"])
        fps = self.sb["meta"]["fps"]

        def first(pred, default):
            s = next((s for s in shots if pred(s)), None)
            return default if s is None else s

        act2 = [s for s in shots if s["act"] == 2]
        a2 = (act2[len(act2) // 2]["start"] + act2[len(act2) // 2]["end"]) / 2 if act2 else dur * 0.22
        orb = first(lambda s: any(f["type"] == "orbs" for f in s["fx"]), None)
        fatal = (max(f["start"] for f in orb["fx"] if f["type"] == "orbs") + orb["end"]) / 2 if orb else dur * 0.45
        storm = first(lambda s: s["lighting"] == "storm", None)
        storm_t = storm["start"] + min(0.9, (storm["end"] - storm["start"]) / 2) if storm else dur * 0.75
        ign = next((u for s in shots for u in s["ui"] if u["type"] == "phone" and u["mode"] == "ignored"), None)
        ign_t = ign["start"] + min(0.7, (ign["end"] - ign["start"]) * 0.6) if ign else dur * 0.8
        last = (self.sb["meta"]["durationInFrames"] - 1) / fps
        return [("hook_0.5s", 0.5), ("hook_3.0s", 3.0), ("act2_ritual", a2), ("fatal_choice", fatal), ("midpoint", dur / 2),
                ("storm_climax", storm_t), ("ignored_call", ign_t), ("final_frame", last)]

    def frames(self) -> list[tuple[str, float, Path]]:
        g = "Visual frames"
        out = self.wd / "qa_frames"
        out.mkdir(exist_ok=True)
        for old in out.glob("*.jpg"):
            old.unlink()
        res = []
        import cv2

        for i, (name, t) in enumerate(self.key_times(), 1):
            f = out / f"{i:02d}_{name}_{t:07.3f}s.jpg"
            sh(["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.3f}", "-i", str(self.video), "-frames:v", "1", "-q:v", "2", str(f)])
            if not f.exists():  # final frame: seek from the end
                sh(["ffmpeg", "-y", "-v", "error", "-sseof", "-0.1", "-i", str(self.video), "-frames:v", "1", "-q:v", "2", str(f)])
            im = cv2.imread(str(f)) if f.exists() else None
            if im is None:
                self.check(g, f"frame {name}", False, "could not extract", "extracted")
                continue
            gray = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
            mean, std = float(gray.mean()), float(gray.std())
            edges = float((cv2.Canny(gray, 60, 160) > 0).mean())
            hist = np.bincount(gray.ravel(), minlength=256).astype(np.float64)
            hist /= hist.sum()
            entropy = float(-(hist[hist > 0] * np.log2(hist[hist > 0])).sum())
            hh, ww = im.shape[:2]
            # a blank / failed WebGL frame is near-uniform: low std AND low histogram entropy
            ok = (hh, ww) == (1920, 1080) and 22 <= mean <= 235 and std >= 18 and entropy >= 5.0
            self.check(g, f"frame {i} '{name}' @ {t:.2f}s", ok,
                       f"{ww}x{hh}, luma {mean:.0f}±{std:.0f}, entropy {entropy:.2f} bits, edges {edges * 100:.1f}%",
                       "1080x1920, luma 22-235, std>=18, entropy>=5 bits")
            res.append((name, t, f))
        if len(res) >= 2:
            ims = [cv2.imread(str(f)) for _, _, f in res]
            pairs = [float(np.mean(np.abs(ims[i].astype(np.int16) - ims[i + 1].astype(np.int16)))) for i in range(len(ims) - 1)]
            self.check(g, "key frames are distinct scenes", min(pairs) > 6, f"min Δ {min(pairs):.1f}", "> 6")
            tw, th = 270, 480
            sheet = np.zeros((th * 2, tw * 4, 3), np.uint8)
            for k, ((name, t, _), im) in enumerate(zip(res, ims)):
                small = cv2.resize(im, (tw, th), interpolation=cv2.INTER_AREA)
                cv2.rectangle(small, (0, 0), (tw, 26), (0, 0, 0), -1)
                cv2.putText(small, f"{k + 1}. {name} {t:.2f}s", (5, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1)
                sheet[(k // 4) * th:(k // 4 + 1) * th, (k % 4) * tw:(k % 4 + 1) * tw] = small
            cv2.imwrite(str(out / "contact_sheet.jpg"), sheet, [cv2.IMWRITE_JPEG_QUALITY, 88])
        return res

    # ------------------------------------------------------------ report
    def report(self, frames: list[tuple[str, float, Path]]) -> bool:
        ok = all(r["pass"] for r in self.results)
        n_ok = sum(r["pass"] for r in self.results)
        L = [f"# QA Report — {self.sb['meta']['title']}", "",
             f"- Video: `{self.video}`", f"- Overall: **{'PASS' if ok else 'FAIL'}** ({n_ok}/{len(self.results)} checks passed)",
             f"- Voice source: `{self.ts.get('source')}` ({self.ts.get('voice')}), {self.ts.get('word_count')} words, {self.ts.get('wpm')} WPM", ""]
        group = None
        for r in self.results:
            if r["group"] != group:
                group = r["group"]
                L += ["", f"## {group}", "", "| | Check | Measured | Target |", "|---|---|---|---|"]
            L.append(f"| {'✅ PASS' if r['pass'] else '❌ FAIL'} | {r['check']} | {r['value']} | {r['target']} |")
        L += ["", "## Key frames", "", "![contact sheet](qa_frames/contact_sheet.jpg)", ""]
        for name, t, f in frames:
            L.append(f"- `{f.name}` — {name} @ {t:.2f}s")
        L += ["", "## Manual visual inspection (Claude must look at every key frame)", "",
              "- [ ] Characters are on screen, readable, not clipped by the camera or buried in geometry",
              "- [ ] Captions legible (white, thick black outline) and not covering faces/UI",
              "- [ ] Sun/Moon face matches the plot emotion; lighting matches the act",
              "- [ ] Phone/badge/bubble overlays readable and inside the frame",
              "- [ ] Final frame mirrors the Act 2 ritual (callback ending)", ""]
        (self.wd / "qa_report.md").write_text("\n".join(L), encoding="utf-8")
        C.save_json(self.wd / "qa_report.json", {"pass": ok, "results": self.results, "metrics": self.metrics,
                                                 "frames": [str(f) for _, _, f in frames]})
        return ok


def main() -> int:
    C.utf8_stdout()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workdir", required=True, type=Path)
    ap.add_argument("--video", type=Path)
    ap.add_argument("--verbose", action="store_true", help="print every check, not just failures")
    a = ap.parse_args()
    wd = a.workdir.resolve()
    video = (a.video or wd / "final_short.mp4").resolve()
    if not video.exists():
        print(f"[qa] video not found: {video}", file=sys.stderr)
        return 1
    qa = QA(wd, video, a.verbose)
    qa.streams()
    qa.audio()
    qa.pacing()
    qa.captions()
    frames = qa.frames()
    ok = qa.report(frames)
    n = len(qa.results)
    npass = sum(r['pass'] for r in qa.results)
    print(f"[qa] {'PASS' if ok else 'FAIL'} {npass}/{n} -> {wd / 'qa_report.md'} (frames: {wd / 'qa_frames' / 'contact_sheet.jpg'})")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
