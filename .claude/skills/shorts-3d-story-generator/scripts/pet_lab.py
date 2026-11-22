#!/usr/bin/env python3
"""Pet assets: list breeds and preview pets (free stills, no voice).

Pets are smooth, fur-textured animals drawn by remotion-app/src/three/Pet.tsx (breed presets in
remotion-app/src/assets/pets.json). Their faces are animated with the same expressions as people
(blinking eyes that dart, lids, brows, jaw, tongue, tears) and their bodies act the emotion (ears,
tail, posture). A story uses one as a character:
  {"id": "milo", "name": "Milo", "species": "dog", "breed": "mutt", "collar": "#D7263D", "size": 0.8}

  python pet_lab.py --list
  python pet_lab.py --preview mutt,husky,white_cat,parrot                 # one full-body still each
  python pet_lab.py --preview mutt --anims idle,sit,wag,bark,cower,scratch,guard,lie,run
  python pet_lab.py --preview mutt --expressions happy,sad,scared,angry,crying,sleepy --close
  python pet_lab.py --preview-story shorts-output/<slug>                   # the story's pets
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pipeline_common as C  # noqa: E402

KID = {"id": "kid", "name": "Kid", "preset": "kid_hero"}


def preview(pets: list[dict], anims: list[str], exprs: list[str], close: bool, out: Path, scale: float, with_kid: bool) -> Path:
    import preview_lib as P
    cells = [(p, a, e) for p in pets for a in anims for e in exprs]
    story = {"title": "pets", "narrator": "kid", "characters": [C.resolve_character(KID)] + [dict(p) for p in pets], "beats": []}
    for i, (p, a, e) in enumerate(cells):
        actors = [{"id": p["id"], "anim": a, "expression": e, "pos": [0.0, 0.0, 1.0], "rotY": 0.0 if close else 0.9}]
        if with_kid:
            actors.append({"id": "kid", "anim": "idle", "expression": "happy", "pos": [-2.0, 0.0, 0.6], "lookAt": p["id"]})
        story["beats"].append({"act": min(5, 1 + i // 6), "text": "Look at this pet.", "visual": {
            "env": "park_tree", "lighting": "day", "sky": "smiling", "cameras": ["tight_face" if close else "medium_two"], "life": 0.0,
            "auto": False, "linger": False, "actors": actors}})
    sb = P.plan(story)
    labels = []
    firsts = [sh for sh in sb["shots"] if sh["id"].endswith("s1")]  # one still per cell (a line may be cut in two)
    for sh, (p, a, e) in zip(firsts, cells):
        for x in sh["actors"]:
            if x["id"] == p["id"]:
                x["anim"], x["expression"], x["rotY"] = a, e, (0.0 if close else 0.9)
                x.pop("exprTimeline", None)
        head = C.pet_head(p)
        sc = head / 2.45
        if close:
            size = sc * 1.15
            sh["camera"] = {"preset": "tight_face", "focus": [0.0, round(head - 2.47 * size, 3), round(1.0 + C.pet_head_fwd(p), 3)], "yaw": 0.25,
                            "zoom": 1.0, "seed": 0, "size": round(size, 3)}
        else:
            sh["camera"] = {"preset": "medium_two", "focus": [-0.6 if with_kid else 0.0, 0.0, 1.0], "yaw": 0.0, "zoom": 1.0, "seed": 0,
                            "size": round(max(0.55, 1.0 if with_kid else sc * 1.6), 3)}
        labels.append(f"{p['id']} {a} {e}")
    frames = [int(round((sh["start"] + (sh["end"] - sh["start"]) * 0.6) * 60)) for sh in firsts]
    paths = P.render(sb, frames, out, scale)
    return P.sheet(paths, min(6, len(paths)), out / "pets.png", labels) or out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--preview", help="comma list of breeds")
    ap.add_argument("--preview-story", metavar="WORKDIR")
    ap.add_argument("--anims", default="idle")
    ap.add_argument("--expressions", default="happy")
    ap.add_argument("--close", action="store_true", help="face close-ups")
    ap.add_argument("--with-kid", action="store_true", help="a kid beside the pet for scale")
    ap.add_argument("--out")
    ap.add_argument("--scale", type=float, default=0.3)
    a = ap.parse_args()
    if a.list:
        print("species:", ", ".join(f"{k} ({', '.join(v['anims'])})" for k, v in C.PETS["species"].items()))
        for k, v in C.PET_BREEDS.items():
            print(f"  {k:12s} {v['species']:7s} fur {v.get('fur')} / {v.get('fur2')}  ears {v.get('ears', '-')}  pattern {v.get('pattern')}  size {v.get('size')}")
        return 0
    pets = []
    if a.preview:
        pets = [{"id": b, "name": b.title(), "breed": b, "species": C.PET_BREEDS[b]["species"]} for b in a.preview.split(",")]
    elif a.preview_story:
        st = json.loads((Path(a.preview_story) / "story.json").read_text(encoding="utf-8"))
        pets = [c for c in st["characters"] if c.get("species") or c.get("breed") in C.PET_BREEDS]
    if not pets:
        ap.error("--list, --preview or --preview-story")
    out = Path(a.out or (C.USER_DATA / "previews" / "pets"))
    p = preview(pets, a.anims.split(","), a.expressions.split(","), a.close, out, a.scale, a.with_kid)
    print(f"[pets] sheet -> {p}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
