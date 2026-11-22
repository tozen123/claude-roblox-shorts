"""Shared helpers for the free still-preview tools (set_preview.py, characters.py, face_lab.py).

A synthetic story (no voice) goes through the real scene director + planner, a silent voice track is
attached, chosen frames are rendered with remotion-app/stills.mjs and tiled into one contact sheet.
"""
from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import scene_director as D  # noqa: E402

APP = HERE.parent / "remotion-app"


def _planner():
    spec = importlib.util.spec_from_file_location("planner", HERE / "03_plan_storyboard.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def plan(story: dict, word_gap: float = 0.34, beat_gap: float = 0.6) -> dict:
    """story["beats"] = [{"act", "text", "visual"}]; returns the planned storyboard (no audio yet)."""
    words, beats, t = [], [], 0.0
    for i, bt in enumerate(story["beats"]):
        toks = bt["text"].split()
        fw = len(words)
        for w in toks:
            words.append({"text": w, "start": round(t, 3), "end": round(t + 0.3, 3)})
            t += word_gap
        t += beat_gap
        beats.append({"index": i, "first_word": fw, "word_count": len(toks), "start": words[fw]["start"], "end": words[-1]["end"]})
    ts = {"words": words, "beats": beats, "duration": round(t + 1.0, 3)}
    s2, t2 = D.expand(story, ts)
    return _planner().Planner(s2, t2).plan()


def render(sb: dict, frames: list[int], out: Path, scale: float = 0.4) -> list[Path]:
    pub = APP / "public" / "runs" / "_preview"
    pub.mkdir(parents=True, exist_ok=True)
    with wave.open(str(pub / "silence.wav"), "wb") as w:  # stills need a valid voice track path
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(22050)
        w.writeframes(b"\x00\x00" * 2205)
    sb["audio"] = {"dir": "runs/_preview", "voice": "silence.wav", "voiceVolume": 1.0, "bgm": [],
                   "duckedVolume": 0.2, "openVolume": 0.5, "speech": [], "sfx": []}
    return stills(sb, frames, out, scale)


def stills(props_obj: dict, frames: list[int], out: Path, scale: float = 0.4, name: str = "props.json") -> list[Path]:
    """Render chosen frames of a full props object (storyboard + audio) with remotion-app/stills.mjs."""
    out.mkdir(parents=True, exist_ok=True)
    props = out / name
    props.write_text(json.dumps(props_obj), encoding="utf-8")
    r = subprocess.run(["node", "stills.mjs", str(props.resolve()), str(out.resolve()), ",".join(map(str, frames)), str(scale)],
                       cwd=APP, capture_output=True, text=True, shell=sys.platform == "win32")
    if r.returncode:
        raise SystemExit(r.stderr[-1500:])
    return [out / f"f{f:06d}.png" for f in frames]


def sheet(paths: list[Path], cols: int, out: Path, labels: list[str] | None = None) -> Path | None:
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        return None
    ims = [Image.open(p) for p in paths]
    w, h = ims[0].size
    rows = (len(ims) + cols - 1) // cols
    sh = Image.new("RGB", (w * cols, h * rows), "black")
    for i, im in enumerate(ims):
        x, y = (i % cols) * w, (i // cols) * h
        sh.paste(im, (x, y))
        if labels and i < len(labels):
            d = ImageDraw.Draw(sh)
            d.rectangle([x, y, x + 8 * len(labels[i]) + 12, y + 22], fill=(0, 0, 0))
            d.text((x + 6, y + 5), labels[i], fill=(255, 255, 255))
    sh.save(out)
    return out
