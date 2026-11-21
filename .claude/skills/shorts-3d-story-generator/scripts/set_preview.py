#!/usr/bin/env python3
"""Preview a story's sets as stills, without any voice or full render (free; ~20 s per set).

Use it after you design custom sets (story_draft.json -> "sets") or pick built-in envs, to check
that the place reads right and is physically plausible (nothing floating, nothing standing on a roof,
actors inside the walkable area) before Stage 3.

  python set_preview.py --workdir shorts-output/<slug>            # every custom set + every env used
  python set_preview.py --workdir shorts-output/<slug> --sets lighthouse_cliff,stage
  -> <workdir>/set_preview/sheet.png (one column per set: wide establishing + two-shot)
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import subprocess
import sys
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pipeline_common as C  # noqa: E402
import scene_director as D  # noqa: E402

APP = HERE.parent / "remotion-app"


def _planner():
    spec = importlib.util.spec_from_file_location("planner", HERE / "03_plan_storyboard.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def build(draft: dict, names: list[str]) -> tuple[dict, list[int]]:
    chars = draft["characters"][:2]
    a, b = chars[0], chars[1] if len(chars) > 1 else chars[0]
    first_light = {}
    for bt in draft["beats"]:
        for v in [bt.get("visual", {}), *bt.get("visual", {}).get("moments", [])]:
            if v.get("env") and v["env"] not in first_light:
                first_light[v["env"]] = v.get("lighting", "day")
    story = {"title": "set preview", "narrator": a["id"], "characters": chars, "beats": [], "sets": draft.get("sets", {})}
    words, beats, t = [], [], 0.0
    for i, env in enumerate(names):
        line = f"{a['name']} and {b['name']} stood here. They looked around."
        toks = line.split()
        fw = len(words)
        for w in toks:
            words.append({"text": w, "start": round(t, 3), "end": round(t + 0.3, 3)})
            t += 0.34
        t += 0.6
        beats.append({"index": i, "first_word": fw, "word_count": len(toks), "start": words[fw]["start"], "end": words[-1]["end"]})
        story["beats"].append({"act": min(5, 1 + i), "text": line, "visual": {
            "env": env, "lighting": first_light.get(env, "day"), "sky": "smiling",
            "cameras": ["wide_establishing", "medium_two"],
            "actors": [{"id": a["id"], "anim": "idle", "expression": "happy"}, {"id": b["id"], "anim": "idle", "expression": "neutral"}]}})
    ts = {"words": words, "beats": beats, "duration": round(t + 1.0, 3)}
    s2, t2 = D.expand(story, ts)
    sb = _planner().Planner(s2, t2).plan()
    frames = []
    for sh in sb["shots"]:
        frames.append(int(round((sh["start"] + (sh["end"] - sh["start"]) * 0.6) * 60)))
    return sb, frames


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workdir", required=True)
    ap.add_argument("--sets", help="comma list of set/env names (default: every custom set + every env the draft uses)")
    ap.add_argument("--scale", type=float, default=0.4)
    args = ap.parse_args()
    wd = Path(args.workdir)
    draft = json.loads((wd / "story_draft.json").read_text(encoding="utf-8"))
    sets = draft.get("sets", {})
    for nm, spec in sets.items():
        errs = C.validate_set(nm, spec, C.ENVIRONMENTS)
        if errs:
            print("\n".join("[x] " + e for e in errs))
            return 1
    if args.sets:
        names = [x.strip() for x in args.sets.split(",") if x.strip()]
    else:
        names = list(sets)
        for bt in draft["beats"]:
            for v in [bt.get("visual", {}), *bt.get("visual", {}).get("moments", [])]:
                if v.get("env") and v["env"] not in names:
                    names.append(v["env"])
    if not names:
        print("no sets to preview (add story_draft.json \"sets\" or visual.env)")
        return 1
    sb, frames = build(draft, names)
    pub = APP / "public" / "runs" / "_set_preview"
    pub.mkdir(parents=True, exist_ok=True)
    with wave.open(str(pub / "silence.wav"), "wb") as w:  # stills need a valid voice track path
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(22050)
        w.writeframes(b"\x00\x00" * 2205)
    sb["audio"] = {"dir": "runs/_set_preview", "voice": "silence.wav", "voiceVolume": 1.0, "bgm": [],
                   "duckedVolume": 0.2, "openVolume": 0.5, "speech": [], "sfx": []}
    out = wd / "set_preview"
    out.mkdir(exist_ok=True)
    props = out / "props.json"
    props.write_text(json.dumps(sb), encoding="utf-8")
    r = subprocess.run(["node", "stills.mjs", str(props.resolve()), str(out.resolve()), ",".join(map(str, frames)), str(args.scale)],
                       cwd=APP, capture_output=True, text=True, shell=sys.platform == "win32")
    if r.returncode:
        print(r.stderr[-1500:])
        return r.returncode
    try:
        from PIL import Image
        ims = [Image.open(out / f"f{f:06d}.png") for f in frames]
        w, h = ims[0].size
        per = max(1, len(ims) // len(names))
        sheet = Image.new("RGB", (w * len(names), h * per), "black")
        for i, im in enumerate(ims[: per * len(names)]):
            sheet.paste(im, ((i // per) * w, (i % per) * h))
        sheet.save(out / "sheet.png")
        print(f"[set_preview] {', '.join(names)} -> {out / 'sheet.png'}")
    except ImportError:
        print(f"[set_preview] stills in {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
