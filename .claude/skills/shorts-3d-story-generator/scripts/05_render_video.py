#!/usr/bin/env python3
"""Stage 6 — render the final 1080x1920 / 60 fps MP4 with the Remotion CLI.

    python 05_render_video.py --workdir shorts-output/my-story                 # full render -> final_short.mp4
    python 05_render_video.py --workdir DIR --out DIR/test_output.mp4          # custom output name
    python 05_render_video.py --workdir DIR --preview 0.5,3,40,90 [--scale 0.5]  # quick stills -> DIR/previews/
    python 05_render_video.py --workdir DIR --frames 0-299                     # partial render (debug)

Steps: approval check -> stage voice/BGM/SFX into remotion-app/public/runs/<slug>/ -> write props.json
-> `remotion render` (ANGLE GL, h264, yuv420p) -> audio master pass (loudness -14 LUFS, peak limiter
-1.4 dBFS, video stream copied untouched) -> ffprobe verification.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pipeline_common as C  # noqa: E402

CLI = C.REMOTION_DIR / "node_modules" / "@remotion" / "cli" / "remotion-cli.js"
TARGET_LUFS = -14.0
LIMIT_LINEAR = 0.75  # -2.5 dBFS ceiling: leaves room for AAC overshoot on sharp hits (QA requires < -0.5 dBFS)


def sh(cmd: list[str], cwd: Path | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace")


def ensure_node_modules() -> None:
    if CLI.exists():
        return
    npm = shutil.which("npm") or shutil.which("npm.cmd")
    if not npm:
        raise SystemExit("[render] Node.js/npm not found — install Node 18+ first")
    print("[render] installing Remotion dependencies (first run only)…", flush=True)
    lock = (C.REMOTION_DIR / "package-lock.json").exists()
    r = subprocess.run([npm, "ci" if lock else "install", "--no-audit", "--no-fund"], cwd=C.REMOTION_DIR)
    if r.returncode != 0 or not CLI.exists():
        raise SystemExit("[render] npm install failed")


def stage_assets(wd: Path, slug: str) -> str:
    rel = f"runs/{slug}"
    dst = C.REMOTION_DIR / "public" / "runs" / slug
    dst.mkdir(parents=True, exist_ok=True)
    srcs = [wd / "voice.mp3"] + sorted((wd / "audio").glob("*.wav"))
    for s in srcs:
        if not s.exists():
            raise SystemExit(f"[render] missing asset {s} — run stages 3 and 5a first")
        d = dst / s.name
        if not d.exists() or d.stat().st_size != s.stat().st_size or d.stat().st_mtime < s.stat().st_mtime:
            shutil.copy2(s, d)
    return rel


def write_props(wd: Path, rel: str) -> Path:
    sb = C.load_json(wd / "storyboard.json")
    sb["audio"]["dir"] = rel
    needed = {sb["audio"]["voice"]} | {b["file"] for b in sb["audio"]["bgm"]} | {s["file"] for s in sb["audio"]["sfx"]}
    missing = [f for f in needed if not (C.REMOTION_DIR / "public" / rel / f).exists()]
    if missing:
        raise SystemExit(f"[render] storyboard references missing audio: {missing}")
    p = wd / "props.json"
    p.write_text(json.dumps(sb, ensure_ascii=False), encoding="utf-8")
    return p


def run_streaming(cmd: list[str], log: Path) -> int:
    """Stream Remotion output to render.log; print progress at most once a minute (saves tokens)."""
    last, t0 = 0.0, time.time()
    with log.open("w", encoding="utf-8") as lf:
        p = subprocess.Popen(cmd, cwd=C.REMOTION_DIR, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                             text=True, encoding="utf-8", errors="replace")
        assert p.stdout is not None
        for line in p.stdout:
            line = re.sub(r"\x1b\[[0-9;]*m", "", line.rstrip())
            if not line:
                continue
            lf.write(line + "\n")
            prog = re.search(r"(Rendered|Encoded|Stitched)\s+(\d+)/(\d+)", line)
            now = time.time()
            if prog and now - last < 60 and prog.group(2) != prog.group(3):
                continue
            if not prog and not re.search(r"error|fail|warn|\+ ", line, re.I):
                continue
            last = now
            print(f"[render {now - t0:6.0f}s] {line}", flush=True)
        return p.wait()


def ffprobe(path: Path) -> dict:
    r = sh(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)])
    return json.loads(r.stdout or "{}")


def master_audio(src: Path, dst: Path) -> dict:
    """Loudness-normalize to -14 LUFS and hard-limit sample peaks; the video stream is copied bit-exact."""
    r = sh(["ffmpeg", "-hide_banner", "-i", str(src), "-vn", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"])
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", r.stderr, re.S)
    meas = json.loads(m.group(0)) if m else {}
    try:
        gain = max(-12.0, min(12.0, TARGET_LUFS - float(meas.get("input_i", TARGET_LUFS))))
    except ValueError:
        gain = 0.0
    af = f"volume={gain:.2f}dB,alimiter=limit={LIMIT_LINEAR}:attack=1:release=60:level=0:latency=1"
    r = sh(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-map", "0:v:0", "-map", "0:a:0", "-c:v", "copy", "-af", af,
            "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(dst)])
    if r.returncode != 0:
        raise SystemExit(f"[render] audio master pass failed: {r.stderr[:600]}")
    return {"input_lufs": meas.get("input_i"), "input_tp": meas.get("input_tp"), "gain_db": round(gain, 2)}


def auto_moments(sb: dict, cap: int = 15) -> list[tuple[float, str]]:
    """The moments worth eyeballing before a full render, chosen from the storyboard (labelled)."""
    shots = sb["shots"]
    dur = sb["meta"]["durationSec"]
    picks: list[tuple[float, str]] = [(0.6, "hook"), (min(3.0, dur / 2), "hook cut")]
    seen = set()
    for s in shots:
        k = (s["env"], s["lighting"])
        if k not in seen:
            seen.add(k)
            picks.append(((s["start"] + s["end"]) / 2, f"{s['env']}/{s['lighting']}"))
    fx_seen = set()
    for s in shots:
        for f in s.get("fx", []):
            if f["type"] in fx_seen or f["type"] in ("rain", "lightning", "shake"):
                continue
            fx_seen.add(f["type"])
            picks.append((min(f.get("end", s["end"]), max(s["start"], f.get("start", s["start"])) + 0.35), f["type"]))
        for u in s.get("ui", []):
            k = u["type"] + u.get("mode", "")
            if k not in fx_seen:
                fx_seen.add(k)
                picks.append((min(u["end"], u["start"] + 0.5), k))
        if "run" not in fx_seen and any(a.get("anim") == "run" for a in s["actors"]):
            fx_seen.add("run")
            picks.append(((s["start"] + s["end"]) / 2, "run"))
    picks.append((dur - 0.4, "final"))
    picks.sort()
    out: list[tuple[float, str]] = []
    for t, lab in picks:  # merge moments closer than 0.4 s
        if out and t - out[-1][0] < 0.4:
            out[-1] = (out[-1][0], out[-1][1] + "+" + lab)
        else:
            out.append((round(t, 2), lab))
    if len(out) > cap:  # keep hook, final and an even spread of the rest
        mid = out[1:-1]
        step = len(mid) / (cap - 2)
        out = [out[0]] + [mid[int(i * step)] for i in range(cap - 2)] + [out[-1]]
    return out


def previews(wd: Path, props: Path, seconds: list[float], scale: float, fps: int, labels: list[str] | None = None) -> None:
    """Render stills in ONE browser session (remotion-app/stills.mjs) and build a labelled contact sheet."""
    out = wd / "previews"
    out.mkdir(exist_ok=True)
    for old in list(out.glob("f*.png")) + list(out.glob("contact_*.jpg")):
        old.unlink()
    labels = labels or [""] * len(seconds)
    frames = [int(round(s * fps)) for s in seconds]
    r = subprocess.run(["node", str(C.REMOTION_DIR / "stills.mjs"), str(props), str(out), ",".join(map(str, frames)), str(scale)],
                       cwd=C.REMOTION_DIR, capture_output=True, text=True, encoding="utf-8", errors="replace")
    files = [out / f"f{f:06d}.png" for f in frames]
    if r.returncode != 0 or not all(f.exists() for f in files):
        print(r.stdout[-2000:], r.stderr[-3000:], file=sys.stderr)
        raise SystemExit("[render] preview stills failed")
    try:
        from PIL import Image, ImageDraw

        ims = [Image.open(f).convert("RGB") for f in files]
        w, h = ims[0].size
        cols = min(5, len(ims))
        for page in range(0, len(ims), 10):
            chunk = list(zip(ims[page:page + 10], seconds[page:page + 10], labels[page:page + 10]))
            rows = (len(chunk) + cols - 1) // cols
            sheet = Image.new("RGB", (w * cols, h * rows), "black")
            d = ImageDraw.Draw(sheet)
            try:
                from PIL import ImageFont
                font = ImageFont.load_default(size=20)
            except Exception:  # noqa: BLE001  (Pillow < 10.1)
                font = None
            for i, (im, s, lab) in enumerate(chunk):
                x, y = (i % cols) * w, (i // cols) * h
                sheet.paste(im, (x, y))
                txt = f"{s:.2f}s {lab}"[:44]
                d.rectangle([x, y, x + 12 + 11 * len(txt), y + 28], fill="black")
                d.text((x + 6, y + 3), txt, fill="white", font=font)
            dst = out / f"contact_{page // 10 + 1}.jpg"
            sheet.save(dst, quality=85)
            print(f"[render] preview sheet -> {dst}")
    except Exception as e:  # noqa: BLE001
        print(f"[render] (contact sheet skipped: {e})")


def main() -> int:
    C.utf8_stdout()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workdir", required=True, type=Path)
    ap.add_argument("--out", type=Path, help="output mp4 (default: <workdir>/final_short.mp4)")
    ap.add_argument("--concurrency", type=int, default=max(2, min(6, (os.cpu_count() or 4) // 2)))
    ap.add_argument("--frames", help="frame range a-b for a partial debug render")
    ap.add_argument("--preview", help="'auto' (key moments chosen from the storyboard) or comma-separated seconds; stills instead of a video")
    ap.add_argument("--scale", type=float, default=0.5, help="still scale for --preview")
    ap.add_argument("--crf", type=int, default=18)
    a = ap.parse_args()

    wd = a.workdir.resolve()
    story = C.load_json(wd / "story.json")
    if not story.get("approved"):
        print("[render] BLOCKED: story.json is not approved (Stage 2 gate).", file=sys.stderr)
        return 2
    if not (wd / "storyboard.json").exists():
        print("[render] storyboard.json missing — run 03_plan_storyboard.py first", file=sys.stderr)
        return 1
    ensure_node_modules()
    slug = C.slugify(wd.name)
    props = write_props(wd, stage_assets(wd, slug))
    sb = C.load_json(props)

    if a.preview:
        if a.preview.strip().lower() == "auto":
            mom = auto_moments(sb)
            previews(wd, props, [m[0] for m in mom], a.scale, sb["meta"]["fps"], [m[1] for m in mom])
        else:
            previews(wd, props, [float(x) for x in a.preview.split(",") if x.strip()], a.scale, sb["meta"]["fps"])
        return 0

    out = (a.out or wd / "final_short.mp4").resolve()
    raw = out.with_name(out.stem + ".raw.mp4")
    cmd = ["node", str(CLI), "render", "src/index.ts", "Short", str(raw), f"--props={props}", f"--concurrency={a.concurrency}",
           "--gl=angle", "--codec=h264", f"--crf={a.crf}", "--pixel-format=yuv420p", "--color-space=bt709", "--audio-codec=aac",
           "--audio-bitrate=192k", "--timeout=120000"]
    if a.frames:
        cmd.append(f"--frames={a.frames}")
    print(f"[render] {sb['meta']['durationInFrames']} frames @ {sb['meta']['fps']} fps, concurrency {a.concurrency} -> {out}", flush=True)
    t0 = time.time()
    code = run_streaming(cmd, wd / "render.log")
    if code != 0 or not raw.exists():
        print(f"[render] Remotion failed (exit {code}); see {wd / 'render.log'}", file=sys.stderr)
        return 1
    m = master_audio(raw, out)
    raw.unlink(missing_ok=True)
    info = ffprobe(out)
    v = next(s for s in info["streams"] if s["codec_type"] == "video")
    au = [s for s in info["streams"] if s["codec_type"] == "audio"]
    print(f"[render] done in {time.time() - t0:.0f}s: {v['width']}x{v['height']} {v['r_frame_rate']} {v['codec_name']}, "
          f"audio={'yes' if au else 'NO'}, duration={float(info['format']['duration']):.3f}s, master={m}")
    C.save_json(wd / "render_meta.json", {"output": str(out), "seconds": round(time.time() - t0, 1), "master": m,
                                          "width": v["width"], "height": v["height"], "fps": v["r_frame_rate"]})
    if not a.frames:  # Remotion copies all of public/ into every bundle: keep it lean
        shutil.rmtree(C.REMOTION_DIR / "public" / "runs" / slug, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
