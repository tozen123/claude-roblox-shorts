#!/usr/bin/env python3
"""Facial-expression assets: list, inspect, create, save and preview (free stills, no voice).

Expressions are face-rig parameters (remotion-app/src/assets/faces.json), animated by the
renderer (blend between expressions, blinks, gaze, talking mouth, per-expression motion). New ones
can live in a story (story_draft.json -> "expressions") or in your reusable library
(~/.claude/skill-data/shorts-3d-story-generator/expressions.json, available to every story).

  python face_lab.py --list
  python face_lab.py --show worried
  python face_lab.py --new nervous_grin --base scared --set mouthCurve=0.6 teeth=1 --motion tremble=0.5
  python face_lab.py --new nervous_grin ... --story shorts-output/<slug>      # into one story only
  python face_lab.py --remove nervous_grin
  python face_lab.py --preview happy,worried,furious,nervous_grin [--character kid_hero] [--style anime]
  python face_lab.py --preview all --talk        # the mouth animates (syllables) in the preview
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pipeline_common as C  # noqa: E402


def kv(items: list[str]) -> dict:
    out = {}
    for it in items or []:
        k, _, v = it.partition("=")
        out[k.strip()] = float(v)
    return out


def preview(names: list[str], char: dict, exprs: dict, out: Path, scale: float, talk: bool) -> Path:
    import preview_lib as P
    story = {"title": "faces", "narrator": char["id"], "characters": [char], "beats": [], "expressions": exprs}
    for i, n in enumerate(names):
        story["beats"].append({"act": min(5, 1 + i // 4), "text": "Look here now.", "visual": {
            "env": "town_square", "lighting": "day", "sky": "smiling", "cameras": ["tight_face"], "life": 0.0,
            "actors": [{"id": char["id"], "anim": "talk" if talk else "idle", "expression": n, "face": "camera"}]}})
    sb = P.plan(story)
    for sh, n in zip(sb["shots"], names):  # the director may infer moods from the line: keep the asked one
        for a in sh["actors"]:
            if a["id"] == char["id"]:
                a["expression"] = n
                a.pop("exprTimeline", None)
                q = a.get("to", a["pos"])
                sh["camera"] = {"preset": "tight_face", "focus": [q[0], 0.0, q[2]], "yaw": 0.0, "zoom": 1.0, "seed": 0}
                a["rotY"] = 0.0
    frames = [int(round((sh["start"] + (sh["end"] - sh["start"]) * 0.55) * 60)) for sh in sb["shots"]]
    paths = P.render(sb, frames, out, scale)
    return P.sheet(paths, min(6, len(paths)), out / "faces.png", names) or out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--show")
    ap.add_argument("--new")
    ap.add_argument("--base", help="built-in expression to start from")
    ap.add_argument("--set", nargs="*", help="face params, e.g. mouthCurve=0.6 browIn=10")
    ap.add_argument("--motion", nargs="*", help="motion, e.g. tremble=0.5 bounce=1")
    ap.add_argument("--story", metavar="WORKDIR", help="save into this story's draft instead of the user library")
    ap.add_argument("--remove")
    ap.add_argument("--preview", help="comma list of expressions, or 'all'")
    ap.add_argument("--character", default="kid_hero", help="preset to wear the faces")
    ap.add_argument("--style", help="face style override: " + ", ".join(C.FACE_STYLES))
    ap.add_argument("--talk", action="store_true", help="preview with the talking mouth")
    ap.add_argument("--out")
    ap.add_argument("--scale", type=float, default=0.3)
    a = ap.parse_args()
    user = C.user_expressions()
    lib = {**C.FACES["expressions"], **user}

    if a.list:
        for k, v in lib.items():
            src = "user" if k in user else "built-in"
            mot = ", ".join(f"{m}={x}" for m, x in (v.get("motion") or {}).items()) or "-"
            print(f"{k:13s} [{src}] motion: {mot}")
        print("\nface styles:", ", ".join(C.FACE_STYLES))
        print("params:", ", ".join(C.FACE_PARAMS))
        print("motion:", ", ".join(C.FACE_MOTION))
        return 0
    if a.show:
        if a.show not in lib:
            print(f"unknown expression {a.show!r}")
            return 1
        print(json.dumps(lib[a.show], indent=2))
        return 0
    if a.new:
        d = {}
        if a.base:
            if a.base not in C.FACES["expressions"]:
                print(f"--base must be a built-in expression: {list(C.FACES['expressions'])}")
                return 1
            d["base"] = a.base
        d.update(kv(a.set))
        if a.motion:
            d["motion"] = kv(a.motion)
        errs = C.validate_expression(a.new, d)
        if errs:
            print("\n".join("[x] " + e for e in errs))
            return 1
        if a.story:
            p = Path(a.story) / "story_draft.json"
            draft = json.loads(p.read_text(encoding="utf-8"))
            draft.setdefault("expressions", {})[a.new] = d
            p.write_text(json.dumps(draft, indent=2, ensure_ascii=False), encoding="utf-8")
            print(f"[face_lab] {a.new!r} -> {p} (story only)")
        else:
            user[a.new] = d
            C.USER_EXPRS.parent.mkdir(parents=True, exist_ok=True)
            C.USER_EXPRS.write_text(json.dumps(user, indent=2), encoding="utf-8")
            print(f"[face_lab] {a.new!r} -> {C.USER_EXPRS} (every story can use it)")
        return 0
    if a.remove:
        if a.remove not in user:
            print(f"{a.remove!r} is not a user expression (built-ins live in assets/faces.json)")
            return 1
        user.pop(a.remove)
        C.USER_EXPRS.write_text(json.dumps(user, indent=2), encoding="utf-8")
        print(f"[face_lab] removed {a.remove!r}")
        return 0
    if a.preview:
        names = list(lib) if a.preview == "all" else [x.strip() for x in a.preview.split(",") if x.strip()]
        bad = [n for n in names if n not in lib]
        if bad:
            print(f"unknown expressions {bad}")
            return 1
        char = C.resolve_character({"id": "face", "name": "Face", "preset": a.character})
        if a.style:
            char["face"] = a.style
        out = Path(a.out or C.USER_DATA / "previews" / "faces")
        print(f"[face_lab] sheet -> {preview(names, char, user, out, a.scale, a.talk)}")
        return 0
    ap.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
