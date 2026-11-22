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
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pipeline_common as C  # noqa: E402
import preview_lib as P  # noqa: E402


def build(draft: dict, names: list[str]) -> tuple[dict, list[int]]:
    chars = [C.resolve_character(c) for c in draft["characters"][:2]]
    a, b = chars[0], chars[1] if len(chars) > 1 else chars[0]
    first_light = {}
    for bt in draft["beats"]:
        for v in [bt.get("visual", {}), *bt.get("visual", {}).get("moments", [])]:
            if v.get("env") and v["env"] not in first_light:
                first_light[v["env"]] = v.get("lighting", "day")
    story = {"title": "set preview", "narrator": a["id"], "characters": chars, "beats": [], "sets": draft.get("sets", {})}
    for i, env in enumerate(names):
        line = f"{a['name']} and {b['name']} stood here. They looked around."
        story["beats"].append({"act": min(5, 1 + i), "text": line, "visual": {
            "env": env, "lighting": first_light.get(env, "day"), "sky": "smiling",
            "cameras": ["wide_establishing", "medium_two"],
            "actors": [{"id": a["id"], "anim": "idle", "expression": "happy"}, {"id": b["id"], "anim": "idle", "expression": "neutral"}]}})
    sb = P.plan(story)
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
    out = wd / "set_preview"
    paths = P.render(sb, frames, out, args.scale)
    per = max(1, len(paths) // len(names))
    order = [paths[(i % len(names)) * per + i // len(names)] for i in range(per * len(names))]  # one column per set
    sh = P.sheet(order, len(names), out / "sheet.png")
    print(f"[set_preview] {', '.join(names)} -> {sh or out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
