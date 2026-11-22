#!/usr/bin/env python3
"""Reusable character assets: list, inspect, save and preview (free stills, no voice).

Presets ship in remotion-app/src/assets/characters.json; your own saved characters live in
~/.claude/skill-data/shorts-3d-story-generator/characters.json and can be reused by any story:
  story_draft.json -> "characters": [{"id": "kai", "name": "Kai", "preset": "kid_hero", "shirt": "#2F6FED"}]

  python characters.py --list
  python characters.py --show grandpa
  python characters.py --save shorts-output/<slug> --id kai --as kai_zero   # keep a story's character
  python characters.py --remove kai_zero
  python characters.py --preview kid_hero,grandpa,hooded_villain [--out DIR]
  python characters.py --preview-story shorts-output/<slug>                  # the story's cast, resolved
  python characters.py --wardrobe                                            # styles, faces, accessories
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pipeline_common as C  # noqa: E402

LOOK = ("skin", "shirt", "shirt2", "shirtStyle", "shirtLogo", "pants", "pantsStyle", "hair", "hairStyle", "face", "accessories", "scale", "personality", "role")


def preview(chars: list[dict], out: Path, scale: float) -> Path:
    import preview_lib as P
    story = {"title": "lineup", "narrator": chars[0]["id"], "characters": chars, "beats": []}
    for i, c in enumerate(chars):
        story["beats"].append({"act": min(5, 1 + i // 3), "text": f"Meet {c['name']} now.", "visual": {
            "env": "town_square", "lighting": "day", "sky": "smiling", "cameras": ["medium_two", "tight_face"], "life": 0.0,
            "actors": [{"id": c["id"], "anim": "idle", "expression": "happy", "face": "camera"}]}})
    sb = P.plan(story)
    frames, labels = [], []
    for sh in sb["shots"]:
        frames.append(int(round((sh["start"] + (sh["end"] - sh["start"]) * 0.6) * 60)))
        main = next((a["id"] for a in sh["actors"] if not a.get("extra")), "")
        labels.append(f"{main} {sh['camera']['preset']}")
    paths = P.render(sb, frames, out, scale)
    return P.sheet(paths, min(6, len(paths)), out / "lineup.png", labels) or out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--wardrobe", action="store_true")
    ap.add_argument("--show")
    ap.add_argument("--save", metavar="WORKDIR")
    ap.add_argument("--id", help="character id inside the story (with --save)")
    ap.add_argument("--as", dest="as_name", help="library name to save under (default: the id)")
    ap.add_argument("--remove")
    ap.add_argument("--preview", help="comma list of preset names")
    ap.add_argument("--preview-story", metavar="WORKDIR")
    ap.add_argument("--out", default=None)
    ap.add_argument("--scale", type=float, default=0.35)
    a = ap.parse_args()
    lib = C.character_presets()
    user = C._user(C.USER_CHARS)

    if a.list:
        for k, v in lib.items():
            src = "user" if k in user else "preset"
            print(f"{k:16s} [{src}] {v.get('role', '')} - {v.get('shirtStyle', 'tee')}/{v.get('pantsStyle', 'slacks')}, "
                  f"hair {v.get('hairStyle')}, face {v.get('face', 'classic')}, {', '.join(v.get('accessories', [])) or 'no accessories'}")
        return 0
    if a.wardrobe:
        print("shirtStyle :", ", ".join(C.SHIRT_STYLES))
        print("pantsStyle :", ", ".join(C.PANTS_STYLES))
        print("hairStyle  :", ", ".join(C.HAIR))
        print("face       :", ", ".join(C.FACE_STYLES))
        print("accessories:", ", ".join(C.ACCESSORIES))
        print("shirtLogo  : star bolt heart flame skull number:N text:ABC")
        print("surfaces   :", ", ".join(C.SURFACES))
        return 0
    if a.show:
        if a.show not in lib:
            print(f"unknown character {a.show!r}; --list shows the library")
            return 1
        print(json.dumps(lib[a.show], indent=2))
        return 0
    if a.save:
        draft = json.loads((Path(a.save) / "story_draft.json").read_text(encoding="utf-8"))
        c = next((x for x in draft["characters"] if x["id"] == a.id), None)
        if not c:
            print(f"no character {a.id!r} in {a.save}")
            return 1
        errs = C.validate_character(c)
        if errs:
            print("\n".join("[x] " + e for e in errs))
            return 1
        r = C.resolve_character(c)
        name = a.as_name or a.id
        user[name] = {k: r[k] for k in LOOK if k in r}
        C.USER_CHARS.parent.mkdir(parents=True, exist_ok=True)
        C.USER_CHARS.write_text(json.dumps(user, indent=2), encoding="utf-8")
        print(f"[characters] saved {name!r} -> {C.USER_CHARS}  (use: \"preset\": \"{name}\")")
        return 0
    if a.remove:
        if a.remove not in user:
            print(f"{a.remove!r} is not a saved user character (shipped presets are edited in assets/characters.json)")
            return 1
        user.pop(a.remove)
        C.USER_CHARS.write_text(json.dumps(user, indent=2), encoding="utf-8")
        print(f"[characters] removed {a.remove!r}")
        return 0
    if a.preview or a.preview_story:
        if a.preview_story:
            draft = json.loads((Path(a.preview_story) / "story_draft.json").read_text(encoding="utf-8"))
            chars = [C.resolve_character(c) for c in draft["characters"]]
            out = Path(a.out or Path(a.preview_story) / "cast_preview")
        else:
            names = [x.strip() for x in a.preview.split(",") if x.strip()]
            missing = [n for n in names if n not in lib]
            if missing:
                print(f"unknown {missing}; --list shows the library")
                return 1
            chars = [C.resolve_character({"id": n, "name": n.replace("_", " ").title(), "preset": n}) for n in names]
            out = Path(a.out or C.USER_DATA / "previews" / "characters")
        bad = [e for c in chars for e in C.validate_character(c)]
        if bad:
            print("\n".join("[x] " + e for e in bad))
            return 1
        print(f"[characters] lineup -> {preview(chars, out, a.scale)}")
        return 0
    ap.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
