#!/usr/bin/env python3
"""Stage 4 — storyboard planning.

Locks every beat of story.json to the exact word timestamps in timestamps.json and emits
storyboard.json (the strict contract validated by remotion-app/src/types/storyboard.ts):
3D set, lighting, reactive Sun/Moon emotion, camera preset, actor blocking + animation,
particle FX, diegetic UI, captions, BGM beds and SFX cues — all on absolute timestamps.

Guarantees enforced here (and re-checked by 06_qa_validator.py):
  * >= 2 cuts inside 0.0-5.0s and the first cut before 3.5s
  * every shot <= 3.0s (1.7s in the hook) except the final hold, each with a moving camera
  * no two consecutive shots share the same camera preset

    python 03_plan_storyboard.py --workdir shorts-output/my-story
"""
from __future__ import annotations

import argparse
import math
import random
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pipeline_common as C  # noqa: E402
import scene_director  # noqa: E402

HOOK_WINDOW = 5.0
HOOK_MAX_SHOT = 1.7
MAX_SHOT = 2.8
MIN_SHOT = 0.75
INDOOR = {"classroom", "museum", "stage", "school_hallway", "bedroom", "underwater"}  # no shared sky
FACE_ANIMS = {"strike", "cast", "throw", "stance", "punch", "kick", "grab", "lunge", "reach", "point", "block", "duck", "hit", "fly"}
ENTRANCES = {"enter_left", "enter_right", "drop_in", "sky_drop", "portal_in", "approach", "fall"}
SPACING = 2.3  # an R6 body incl. arms is ~2.1 wide: side-by-side actors must not clip
ENV_Z = {"water_tower": 3.7, "school_hallway": 0.6, "bedroom": 1.2}
WHOOSH_CUT_VOL = 0.09  # soft cue on otherwise-silent cuts (was 0.16)
SFX_VOL = {"splash": 0.45, "wave": 0.55, "fire": 0.45, "ice": 0.5, "zap": 0.4, "punch": 0.5, "thud": 0.5, "poof": 0.45, "boom": 0.5, "riser": 0.35,
           "whoosh": 0.18, "magic_chime": 0.5, "pop": 0.4, "phone_buzz": 0.6, "text_ding": 0.5, "thunder": 0.75,
           "crowd_cheer": 0.45, "sad_sting": 0.5, "impact": 0.6, "heartbeat": 0.6}
BGM_OPEN, BGM_DUCKED = 0.5, 0.2


def clean(w: str) -> str:
    return re.sub(r"[^a-z0-9']", "", w.lower())


def npc(i: int) -> dict:
    r = random.Random(1000 + i)
    return {"id": f"npc{i}", "name": f"Townsperson {i + 1}", "skin": r.choice(C.SKIN), "shirt": r.choice(C.SHIRT), "pants": r.choice(C.PANTS),
            "hair": r.choice(C.HAIRC), "hairStyle": r.choice(["short", "long", "spiky", "bun", "cap", "ponytail", "curly"]), "scale": r.choice([0.92, 1.0, 1.0, 1.06]),
            "shirt2": r.choice(C.SHIRT), "shirtStyle": r.choice(["tee", "graphic_tee", "hoodie", "zip_hoodie", "plaid", "stripes", "jacket", "sweater", "polo", "denim_jacket"]),
            "shirtLogo": r.choice(["star", "bolt", "heart", "flame", "number:9"]), "pantsStyle": r.choice(["jeans", "jeans", "slacks", "cargo", "sweatpants", "shorts"]),
            "face": r.choice(["classic", "classic", "chill", "cute", "anime"]), "accessories": [r.choice(["glasses", "headband", "backpack", "sunglasses"])] if r.random() < 0.2 else []}


def lerp3(a, b, t):
    return [round(a[i] + (b[i] - a[i]) * t, 3) for i in range(3)]


class Planner:
    def __init__(self, story: dict, ts: dict):
        self.story, self.ts = story, ts
        self.words = ts["words"]
        self.duration = float(ts["duration"])
        self.chars = {c["id"]: C.resolve_character(c) for c in story["characters"]}
        self.sets: dict = {k: C.expand_set(v) for k, v in (story.get("sets", {}) or {}).items()}  # town / wilds macros -> pieces
        self.npcs: dict[str, dict] = {}
        self.shots: list[dict] = []
        self.sfx: list[dict] = []
        # floating number/word tags are a per-story choice: only worlds whose rule is a visible marker
        self.show_tags = bool(self.story.get("show_tags", False))
        self.rain_spans: list[list[float]] = []
        self.prev_cam = None
        self.cur_env = ""
        # continuity: where each principal actor ended the previous moment (never replay an entrance)
        self.cont: dict[str, dict] = {}
        self.stage_mem: dict[str, dict] = {}  # the shared stage: who stands where in the current set
        self.mem_env: str | None = None
        self.replays_dropped: list[str] = []


    # ------------------------------------------------------------ helpers
    def ensure_char(self, cid: str) -> None:
        if cid in self.chars or cid in self.npcs:
            return
        m = re.match(r"npc(\d+)$", cid)
        if not m:
            raise SystemExit(f"[storyboard] unknown actor id {cid!r}")
        self.npcs[cid] = npc(int(m.group(1)))

    def anchor_end(self, beat: dict, token: str, default: float) -> float:
        """Time the given word (or phrase) of this beat ENDS (last match)."""
        toks = [clean(x) for x in token.split() if clean(x)]
        ws = self.words[beat["first_word"]: beat["first_word"] + beat["word_count"]]
        hit = default
        for k in range(len(ws) - len(toks) + 1):
            if toks and all(clean(ws[k + j]["text"]).startswith(toks[j]) for j in range(len(toks))):
                hit = ws[k + len(toks) - 1]["end"]
        return hit

    def anchor(self, beat: dict, token: str | None, default: float) -> float:
        if not token:
            return default
        toks = [clean(x) for x in token.split() if clean(x)]  # a word or a phrase
        ws = self.words[beat["first_word"]: beat["first_word"] + beat["word_count"]]
        for k in range(len(ws) - len(toks) + 1):
            if toks and all(clean(ws[k + j]["text"]).startswith(toks[j]) for j in range(len(toks))):
                return ws[k]["start"]
        return default

    # ------------------------------------------------------------ blocking
    def block(self, v: dict, env: str, bs: float = 0.0, be: float = 0.0) -> tuple[list[dict], list[float]]:
        """Returns (actors with pos/to for the whole beat, focus point)."""
        spec = self.sets.get(env)
        z0 = (spec.get("stage") or [0, 0])[-1] if spec else ENV_Z.get(env, 0.0)
        sx0 = (spec.get("stage") or [0, 0])[0] if spec else 0.0
        main = v.get("actors", [])
        n = len(main)
        out = []
        for i, a in enumerate(main):
            self.ensure_char(a["id"])
            x = sx0 + (i - (n - 1) / 2) * SPACING
            anim = a.get("anim", "idle")
            pos = list(a["pos"]) if "pos" in a else [x, 0.0, z0]
            rot = 0.0
            if n == 2:
                rot = (0.3 if i == 0 else -0.3) * (0.4 if anim == "sit" else 1)
                if anim in ("point", "reach", "hold_hands"):
                    rot = 1.05 if i == 0 else -1.05  # turn toward the partner
            elif n > 2:
                rot = -0.12 * (i - (n - 1) / 2)
            to = list(a["to"]) if "to" in a else None
            mv = a.get("move")
            prev = self.cont.get(a["id"])
            if mv in ENTRANCES and prev and prev["env"] == env and abs(prev["t"] - bs) < 0.8:
                # already arrived in the previous moment of this set (e.g. a beat split per sentence):
                # carry on from where they are instead of entering a second time
                self.replays_dropped.append(f"{a['id']} {mv} @ {bs:.2f}s")
                mv = None
                if "pos" not in a:
                    pos = list(prev["end"])
                if anim in ("run", "walk"):
                    anim = "idle"
            p0 = (prev or {}).get("actor", {}).get("pos")
            if prev and prev["env"] == env and abs(prev["t"] - bs) < 0.8 and to and not mv and (
                    math.hypot(to[0] - prev["end"][0], to[2] - prev["end"][2]) < 0.6
                    or (p0 and math.hypot(pos[0] - p0[0], pos[2] - p0[2]) < 0.6 and math.hypot(prev["end"][0] - p0[0], prev["end"][2] - p0[2]) > 0.6)):
                # the same walk/run was already completed in the previous moment: stay at the end
                self.replays_dropped.append(f"{a['id']} walk @ {bs:.2f}s")
                pos, to = list(prev["end"]), None
                if anim in ("run", "walk"):
                    anim = "idle"
            if mv == "enter_left":
                to, pos, rot = pos, [pos[0] - 7, pos[1], pos[2]], 1.25
            elif mv == "enter_right":
                to, pos, rot = pos, [pos[0] + 7, pos[1], pos[2]], -1.25
            if mv in ("exit_right", "exit_left", "flee"):
                a = dict(a, _exit=True)
            if mv == "exit_right":
                to, rot = [pos[0] + 8, pos[1], pos[2]], 1.25
            if mv == "exit_left":
                to, rot = [pos[0] - 8, pos[1], pos[2]], -1.25
            elif mv == "rise":
                to = [pos[0], pos[1] + 4.5, pos[2]]
            elif mv == "fall":
                to, pos = [pos[0], pos[1] + 0.2, pos[2]], [pos[0], pos[1] + 7.5, pos[2]]
            elif mv in ("climb_up", "climb_down"):
                lx, lz = (4.95, 3.05) if env == "water_tower" else (pos[0], pos[2])
                lo, hi = ([lx, -6.0, lz], [lx, -0.8, lz]) if env == "water_tower" else ([lx, 0, lz], [lx, 3.5, lz])
                pos, to = (lo, hi) if mv == "climb_up" else (hi, lo)
                rot = math.pi
            elif mv == "approach":
                to, pos = pos, [pos[0], pos[1], pos[2] - 6]
            elif mv == "stairs_up":
                to = None  # resolved after the staircase prop is placed
            elif mv == "flee":
                to, rot = [pos[0] + 9, pos[1], pos[2] - 3], 2.0
            elif mv == "retreat":
                to, rot = [pos[0], pos[1], pos[2] - 7], math.pi
            F = float((self.sets.get(env) or {}).get("floor", 0) or 0) if hasattr(self, "sets") else 0.0
            if F > 0.5 and pos and len(pos) > 1 and pos[1] >= F - 0.5:
                # actor heights in a raised set (floor F) are measured from that floor; an absolute height
                # would stand them F up in the air (a boy floating above the wall walk)
                pos = [pos[0], pos[1] - F, pos[2]]
                if to and len(to) > 1 and to[1] >= F - 0.5:
                    to = [to[0], to[1] - F, to[2]]
                fixes = self.__dict__.setdefault("_floor_fixed", set())
                if a["id"] not in fixes:
                    fixes.add(a["id"])
                    print(f"   [storyboard] floor: {a['id']} in '{env}' had an absolute height; heights there are relative to its floor ({F:g}) -> fixed")
            face = a.get("face")
            if face == "away":
                rot = math.pi
            elif face == "left":
                rot = -1.25
            elif face == "right":
                rot = 1.25
            elif face == "camera":
                rot = 0.0
            actor = {"id": a["id"], "pos": [round(p, 3) for p in pos], "rotY": round(a.get("rotY", rot), 3), "anim": anim,
                     "expression": a.get("expression", "neutral"), "prop": a.get("prop", "none"),
                     "flip": bool(a.get("flip", n >= 2 and i >= n / 2 and anim in ("hold_hands", "wave", "point", "phone")))}
            at = float(a.get("_at", bs))
            actor["animStart"] = round(at, 3)
            if "rotY" in a:
                actor["_rotFixed"] = True  # an authored angle beats automatic facing
            if a.get("_exit"):
                actor["_exit"] = True
            if a.get("contact"):
                actor["_contact"] = True  # meant to touch / bump into someone (a dog slamming into legs)
            if mv in ("exit_left", "exit_right", "flee", "rise", "retreat"):
                actor["_left"] = True
            if a.get("move") in ("climb_up", "climb_down", "stairs_up"):
                actor["_climb"] = True
            if mv == "stairs_up":
                actor["_stairs"] = True
            if to and not mv and "rotY" not in a and not a.get("face") and anim in ("walk", "run", "ride", "lunge", "jump", "slide", "carry", "trudge", "shovel") and math.hypot(to[0] - pos[0], to[2] - pos[2]) > 0.5:
                rot = math.atan2(to[0] - pos[0], to[2] - pos[2])  # walkers face where they are going
                actor["rotY"] = round(rot, 3)
            for k in ("handFx", "frozen", "lookAt", "exprTimeline", "animTimeline", "propFrom", "propUntil", "reach", "faceTo", "still", "beatSfx", "wear", "appear", "appearAt", "vanishAt", "stoneAt"):
                if a.get(k) not in (None, "none", False):
                    actor[k] = a[k]
            if isinstance(actor.get("reach"), str):  # shorthand "reach": "<id>" = a hand on their shoulder
                actor["reach"] = {"to": actor["reach"], "point": "shoulder", "hand": "R"}
            if mv in ("drop_in", "sky_drop"):
                # gravity drop onto the mark: ease-in fall, impact at at+0.6 (landing pose / topple)
                hi = 11.0 if mv == "drop_in" else 8.0
                actor["path"] = {"from": [round(pos[0], 3), hi, round(pos[2], 3)], "to": [round(p, 3) for p in pos],
                                 "start": round(at, 3), "end": round(at + 0.6, 3), "ease": "in"}
                if mv == "drop_in":
                    actor["anim"] = "land"
                    actor["animStart"] = round(at + 0.6, 3)
                    actor["_impact"] = round(at + 0.6, 3)
                to = None
            elif mv == "portal_in":
                actor["appear"], actor["appearAt"] = "portal", round(at + 0.3, 3)
                actor["path"] = {"from": [round(pos[0], 3), pos[1], round(pos[2] - 1.6, 3)], "to": [round(p, 3) for p in pos],
                                 "start": round(at + 0.3, 3), "end": round(at + 1.1, 3), "ease": "out"}
                actor["_portal"] = round(at, 3)
                to = None
            elif to:
                ease = a.get("ease") or ("linear" if anim in ("run", "ride") else "in" if anim == "slide" else "inout")
                p_end = a["_arrive"] if a.get("_arrive") and a["_arrive"] > at + 0.3 else max(at + 0.5, be)
                actor["path"] = {"from": [round(p, 3) for p in pos], "to": [round(p, 3) for p in to],
                                 "start": round(min(at, be - 0.4), 3), "end": round(p_end, 3), "ease": ease}
                # a walker who arrives early stops and stands there (no legs pedalling on the spot)
                if a.get("_arrive") and p_end < be - 0.3 and anim in ("walk", "run", "carry", "trudge") and \
                        not any(e_.get("t", 0) >= p_end - 0.05 for e_ in actor.get("animTimeline") or []):
                    actor["animTimeline"] = list(actor.get("animTimeline") or []) + [{"t": round(p_end, 3), "anim": a.get("arriveAnim", "idle")}]
            if to:
                actor["to"] = [round(p, 3) for p in to]
            if "scale" in a:
                actor["scale"] = a["scale"]
            if self.show_tags and ("tag" in a or "tagTo" in a):
                tag = {"color": a.get("tagColor", "#7CF9FF")}
                if "tagTo" in a:
                    tag["from"], tag["to"] = float(a.get("tag", a["tagTo"])), float(a["tagTo"])
                else:
                    tag["text"] = str(a["tag"])
                actor["tag"] = tag
            out.append(actor)

        self.stage_interaction(v, out, bs, be)
        self.constrain(env, out)
        # bodies turn to whoever they fight or face ("faceTo", or lookAt during an attack/defence anim)
        faced: set = set()
        rot_fixed = {a["id"] for a in out if a.get("_rotFixed")}
        for a in out:
            fixed = a.pop("_rotFixed", False)
            tid = a.pop("faceTo", None) or (a.get("lookAt") if a["anim"] in FACE_ANIMS and not fixed else None)
            if tid:
                faced.add(a["id"])
            b = next((x for x in out if x["id"] == tid and x is not a), None)
            if b:
                q = a.get("to", a["pos"])
                r_ = b.get("to", b["pos"])
                if math.hypot(r_[0] - q[0], r_[2] - q[2]) > 0.3:
                    a["rotY"] = round(math.atan2(r_[0] - q[0], r_[2] - q[2]), 3)
        for a in out:
            if a["anim"] not in FACE_ANIMS or a["anim"] in ("point", "reach", "fly"):
                continue
            b = next((x for x in out if x["id"] == a.get("lookAt") and x is not a), None)
            if b is None or b["id"] in faced or b["id"] in rot_fixed or b["anim"] in ("walk", "run", "fall", "lie", "sit"):
                continue
            q, r_ = b.get("to", b["pos"]), a.get("to", a["pos"])
            if math.hypot(r_[0] - q[0], r_[2] - q[2]) > 0.3:
                b["rotY"] = round(math.atan2(r_[0] - q[0], r_[2] - q[2]), 3)
                b.setdefault("lookAt", a["id"])
                faced.add(b["id"])
        # shared stage: a set keeps its cast. Everyone who was in this set (and has not left) stays where
        # they last stood, and everyone who will step up later in this set is already standing at their
        # mark, so a new line is a camera pan to its subject, never people vanishing / popping in.
        # "linger": false on a beat opts out (an empty, lonely shot).
        if env != self.mem_env or v.get("_stage_reset"):
            self.stage_mem, self.mem_env = {}, env
        mains_ = list(out)

        def blocked(p) -> bool:
            for a in mains_:
                q0, q1 = a["pos"], (a.get("path") or {}).get("to") or a.get("to") or a["pos"]
                dx, dz = q1[0] - q0[0], q1[2] - q0[2]
                L = dx * dx + dz * dz
                k = 0.0 if L < 1e-6 else max(0.0, min(1.0, ((p[0] - q0[0]) * dx + (p[2] - q0[2]) * dz) / L))
                if math.hypot(p[0] - (q0[0] + k * dx), p[2] - (q0[2] + k * dz)) < (1.8 if L < 1e-6 or k in (0.0, 1.0) else 1.2):
                    return True
            return False

        if v.get("linger", True):
            here = {a["id"] for a in out}
            keep = ("id", "expression", "prop", "flip", "handFx", "scale", "still")
            for pid, st_ in list(self.stage_mem.items()) + [(f["id"], {"end": f["pos"], "actor": f}) for f in v.get("_future", [])]:
                if pid in here or blocked(st_["end"]):
                    continue
                src = st_["actor"]
                bg = {k: src[k] for k in keep if k in src}
                bg.update({"pos": [round(c, 3) for c in st_["end"]], "rotY": src.get("rotY", 0.0), "extra": True, "animStart": round(bs, 3),
                           "anim": src.get("anim") if src.get("anim") in ("stance", "idle", "sad", "cheer", "float", "sit", "lie", "sleep") else "idle"})
                bg.setdefault("expression", "neutral")
                bg.setdefault("prop", "none")
                bg.setdefault("flip", False)
                self.ensure_char(pid)
                out.append(bg)
                here.add(pid)
        def remember(items):
            for a in items:
                if a.get("_left"):
                    self.stage_mem.pop(a["id"], None)
                else:
                    self.stage_mem[a["id"]] = {"end": list((a.get("path") or {}).get("to") or a.get("to") or a["pos"]), "actor": dict(a)}
        remember(out)

        # focus = centroid of the principal actors (mid-path if they move)
        prin = [a for a in out if not a.get("extra")] or out
        if out:
            pts = [lerp3(a["pos"], a.get("to", a["pos"]), 0.5) for a in prin]
            fx = sum(p[0] for p in pts) / len(pts)
            fy = sum(p[1] for p in pts) / len(pts)
            fz = sum(p[2] for p in pts) / len(pts)
            if all(a["anim"] == "sit" for a in prin):
                fy -= 0.7
            if all(a["anim"] == "float" for a in prin):
                fy += 0.85
            focus = [round(fx, 3), round(fy, 3), round(fz, 3)]
        else:
            focus = [0.0, 0.0, z0]

        # background crowd
        k = int(v.get("crowd", 0))
        tags = v.get("crowd_tags")
        r = random.Random(len(self.shots) * 13 + k)
        crowd_new = []
        crowd_moved = []
        (bx0, bx1, bz0, bz1), _ob = self.set_bounds(env)

        def crowd_move(c: dict, j: int) -> None:
            c.pop("path", None)
            c.pop("to", None)
            if c.get("anim") not in ("run", "walk") or v.get("crowd_still"):
                return
            rr = random.Random(j * 7 + len(self.shots) * 3)
            p0 = c["pos"]
            tgt = v.get("crowd_to")
            if tgt:
                dx, dz = tgt[0] + rr.uniform(-2.5, 2.5) - p0[0], tgt[-1] + rr.uniform(-1.5, 1.5) - p0[2]
            else:
                dx, dz = math.sin(c.get("rotY", 0.0)), math.cos(c.get("rotY", 0.0))
            n = math.hypot(dx, dz) or 1.0
            ux, uz = dx / n, dz / n
            L = (6.0 if c["anim"] == "run" else 1.5) * max(0.4, be - bs) * rr.uniform(0.85, 1.1)
            end = [min(max(p0[0] + ux * L, bx0 - 6), bx1 + 6), p0[1], min(max(p0[2] + uz * L, bz0 - 6), bz1 + 6)]
            c["rotY"] = round(math.atan2(ux, uz), 3)
            c["path"] = {"from": [round(q, 3) for q in p0], "to": [round(q, 3) for q in end],
                         "start": round(bs, 3), "end": round(be, 3), "ease": "linear"}
            c["animStart"] = round(bs - rr.uniform(0, 0.4), 3)
        for j in range(k):
            cid = f"npc{10 + j}"
            here_c = next((a for a in out if a["id"] == cid), None)
            cat = v.get("crowd_at")
            if here_c is not None and cat and math.hypot(here_c["pos"][0] - (cat[0] + (j - (k - 1) / 2) * 2.2), here_c["pos"][2] - cat[-1]) > 6:
                # the author moved the crowd (a new scene in the same place): it stands where asked
                here_c["pos"] = [round(cat[0] + (j - (k - 1) / 2) * 2.2, 3), 0.0, round(cat[-1] - (j % 2) * 1.3, 3)]
                here_c.pop("path", None)
            if here_c is not None:  # already standing in this set: it stays where it is, but reacts to THIS line
                if v.get("crowd_anim"):
                    here_c["anim"] = v["crowd_anim"]
                if v.get("crowd_expr"):
                    here_c["expression"] = v["crowd_expr"]
                here_c.pop("animTimeline", None)
                here_c.pop("exprTimeline", None)
                crowd_move(here_c, j)
                crowd_moved.append(here_c)
                continue
            self.ensure_char(cid)
            back = 0.8 if not main else 2.8
            cx_, cz_ = (v["crowd_at"][0], v["crowd_at"][-1]) if v.get("crowd_at") else (0.0, z0 - back)
            c = {"id": cid, "pos": [round(cx_ + (j - (k - 1) / 2) * 2.2, 3), 0.0, round(cz_ - (j % 2) * 1.3, 3)],
                 "rotY": round(-0.1 * (j - (k - 1) / 2), 3), "anim": v.get("crowd_anim", "idle"),
                 "expression": v.get("crowd_expr", "happy"), "prop": "none", "flip": False, "extra": True, "_crowd": True}
            if tags and self.show_tags:
                c["tag"] = {"text": str(tags[j % len(tags)] if isinstance(tags, list) else r.randint(120, 9800)), "color": "#7CF9FF", "size": 0.8}
            crowd_move(c, j)
            out.append(c)
            crowd_new.append(c)
        if v.get("linger", True):
            remember(crowd_new + crowd_moved)
        self.cont = {a["id"]: {"env": env, "t": be, "end": list((a.get("path") or {}).get("to") or a.get("to") or a["pos"]),
                               "actor": dict(a), "left": bool(a.get("_left"))}
                     for a in out if not a.get("extra")}
        out.extend(self.armies(v, bs, be))
        return out, focus

    def armies(self, v: dict, bs: float, be: float) -> list[dict]:
        """Massed ranks for battles: "armies": [{"char": "fire_guard", "side": "left", "count": 24,
        "x": [4.4, 10], "z": [1, -26], "march": true, "handFx": "fire"}]. Soldiers stand in a loose
        grid on their side, face the other side, optionally march in from behind and then hold a
        fighting stance (staggered so the ranks never move in lockstep)."""
        out = []
        for k, ar in enumerate(v.get("armies") or []):
            self.ensure_char(ar["char"])
            side = -1 if ar.get("side", "left") == "left" else 1
            n = int(ar.get("count", 20))
            xs = ar.get("x", [4.4, 10.0])
            zs = ar.get("z", [1.0, -26.0])
            cols = max(1, int(ar.get("cols", 3)))
            rows = max(1, (n + cols - 1) // cols)
            r = random.Random(97 + k * 31 + n)
            for i in range(n):
                cx, rz = i % cols, i // cols
                x = side * (xs[0] + (xs[1] - xs[0]) * (cx / max(1, cols - 1))) + r.uniform(-0.25, 0.25)
                z = zs[0] + (zs[1] - zs[0]) * (rz / max(1, rows - 1)) + r.uniform(-0.3, 0.3)
                face = round(-side * math.pi / 2 + r.uniform(-0.15, 0.15), 3)  # look across the river
                c = {"id": ar["char"], "pos": [round(x, 3), 0.0, round(z, 3)], "rotY": face, "anim": ar.get("anim", "stance"),
                     "expression": ar.get("expression", "angry"), "prop": "none", "flip": False, "extra": True,
                     "animStart": round(bs + r.uniform(0, 0.6), 3)}
                if ar.get("handFx"):
                    c["handFx"] = ar["handFx"]
                if ar.get("march"):
                    back = 4.5
                    t0 = bs + r.uniform(0, 0.5)
                    t1 = min(be, t0 + 1.8 + r.uniform(0, 0.5))
                    c["path"] = {"from": [round(x + side * back, 3), 0.0, round(z, 3)], "to": list(c["pos"]),
                                 "start": round(t0, 3), "end": round(t1, 3), "ease": "out"}
                    c["anim"], c["animStart"] = "walk", round(t0, 3)
                    c["animTimeline"] = [{"t": round(t0, 3), "anim": "walk"}, {"t": round(t1, 3), "anim": ar.get("anim", "stance")}]
                out.append(c)
        return out

    # ------------------------------------------------------------ camera
    def pick_camera(self, pool: list[str], k: int, n_main: int, n_total: int, act: int, same_ok: bool = False) -> str:
        # same_ok: the first shot in a new place may repeat the last preset (it is not a jump cut)
        cands = list(pool[k % len(pool):]) + list(pool[: k % len(pool)]) + C.ACT_CAMERAS[act]
        for c in cands:
            if c == "over_the_shoulder" and n_main < 2:
                continue
            if c == "tight_face" and n_total == 0:
                continue
            if c == "medium_two" and n_total == 0:
                continue
            if c != self.prev_cam or same_ok:
                return c
        return "wide_establishing" if self.prev_cam != "wide_establishing" else "side_tracking"

    CAM_TABLE = {"wide_establishing": ((0, 4.6, 17.5), (0, 4.0, 14.5), 3.7), "low_angle_hero": ((1.3, 0.75, 6.9), (0.8, 0.85, 5.9), 3.05),
                 "medium_two": ((0, 2.95, 10.6), (0, 2.85, 9.2), 2.55), "tight_face": ((0.3, 2.45, 3.9), (0.12, 2.43, 3.25), 2.47),
                 "vertigo_top_down": ((0, 19, 7.5), (0, 15, 6.2), 0.4), "side_tracking": ((0, 2.75, 11.0), (0, 2.75, 11.0), 2.5),
                 "worms_eye": ((0.7, 0.22, 3.8), (0.4, 0.28, 2.9), 6.2), "birds_eye": ((0, 36, 12), (0, 31, 9), 0.0)}

    def cam_points(self, cam: dict) -> tuple[list, list]:
        """Approximate camera position and look point of a shot (mid-move), as CameraRig places them."""
        f = cam["focus"]
        if cam["preset"] == "over_the_shoulder" and cam.get("target"):
            b = cam["target"]
            dx, dz = b[0] - f[0], b[2] - f[2]
            n = math.hypot(dx, dz) or 1.0
            return [f[0] - dx / n * 2.75, f[1] + 2.75, f[2] - dz / n * 2.75 + 1.2], list(b)
        fr, to, ly = self.CAM_TABLE.get(cam["preset"], self.CAM_TABLE["medium_two"])
        sz, z = float(cam.get("size") or 1.0), float(cam.get("zoom") or 1.0)
        ox, oz = (fr[0] + to[0]) / 2 * z * sz, (fr[2] + to[2]) / 2 * z * sz
        c, s_ = math.cos(cam.get("yaw", 0.0)), math.sin(cam.get("yaw", 0.0))
        return [f[0] + ox * c + oz * s_, f[1] + (fr[1] + to[1]) / 2 * sz, f[2] - ox * s_ + oz * c], [f[0], f[1] + ly * sz, f[2]]

    def body_r(self, a: dict) -> float:
        """Footprint radius relative to a person (1.0): pets by species x size."""
        c = self.chars.get(a["id"]) or {}
        if not c.get("species"):
            return float(a.get("scale") or 1.0)
        b = C.PET_BREEDS.get(c.get("breed") or "", {})
        size = float(c.get("size") or b.get("size") or 1.0)
        return {"dog": 0.62, "cat": 0.4, "parrot": 0.22}.get(c["species"], 0.6) * size

    def scale_of(self, a: dict) -> float:
        return float(a.get("scale") or 1.0) * float((self.chars.get(a["id"]) or self.npcs.get(a["id"]) or {}).get("scale") or 1.0)

    def camera_for(self, preset: str, actors: list[dict], n_main: int, focus: list[float], tight_i: int, frac: float,
                   speaker: str | None = None) -> dict:
        cam = {"preset": preset, "focus": focus, "yaw": 0.0, "zoom": 1.0, "seed": len(self.shots)}
        mains = actors[:n_main]
        spk = next((a for a in mains if a["id"] == speaker), None)
        if preset in ("tight_face", "low_angle_hero") and mains:
            a = spk or (mains[tight_i % len(mains)] if preset == "tight_face" else mains[0])
            p = lerp3(a["pos"], a.get("to", a["pos"]), frac)
            sc = float(a.get("scale") or 1.0) * float((self.chars.get(a["id"]) or {}).get("scale") or 1.0)
            pet_ = bool((self.chars.get(a["id"]) or {}).get("species"))
            y = p[1] + (0.0 if pet_ else -0.75 if a["anim"] == "sit" else 0.9 if a["anim"] == "float" else 0.0) - (1 - sc) * 2.4
            spread = max(abs(m["pos"][0] - mains[0]["pos"][0]) for m in mains)
            if preset == "tight_face" or len(mains) == 1 or spread > 3.2:  # far apart (standoff): a 9:16 frame holds one hero
                pc = self.chars.get(a["id"]) or {}
                if pc.get("species"):  # a pet's face is in front of its feet (less so sitting); lower when it lies or cowers
                    fw = C.pet_head_fwd(pc) * {"sit": 0.28, "talk": 0.28, "scratch": 0.2}.get(a["anim"], 1.0)
                    p = [p[0] + math.sin(a["rotY"]) * fw, p[1], p[2] + math.cos(a["rotY"]) * fw]
                    y += C.pet_head(pc) * ({"lie": 0.6, "sleep": 0.55, "cower": 0.72, "sad": 0.9, "scratch": 1.25}.get(a["anim"], 1.0) - 1.0)
                cam["focus"] = [p[0], round(y, 3), p[2]]
                cam["yaw"] = round(max(-1.1, min(1.1, a["rotY"] * 0.85)), 3) if abs(a["rotY"]) < 2 else round(a["rotY"], 3)
                if spread > 3.2 and abs(a["rotY"]) < 2:
                    cam["yaw"] = round(0.45 * (1 if a["rotY"] > 0 else -1), 3)  # 3/4 front: never orbit into the opponent
            else:
                cam["focus"] = [focus[0], round(y, 3), focus[2]]
            if a["anim"] in ("lie", "sleep") and not (self.chars.get(a["id"]) or {}).get("species"):
                # a person lying on their back faces the sky: look down on the FACE (the head lies ~2.4 x scale
                # behind the feet mark, along -facing), close in proportion to their size
                cam["preset"] = "vertigo_top_down"
                cam["zoom"] = 0.5
                hd = 2.3 * sc
                cam["focus"] = [round(p[0] - math.sin(a["rotY"]) * hd, 3), round(p[1], 3), round(p[2] - math.cos(a["rotY"]) * hd, 3)]  # at their own height (up on a giant)
                cam["_lying"] = round(sc, 3)
        elif preset == "over_the_shoulder" and len(mains) >= 2:
            sh, tg = mains[1], mains[0]
            lk = next((m for m in mains if m.get("lookAt") and any(o["id"] == m["lookAt"] for o in mains if o is not m)), None)
            if lk is not None:  # the shoulder is the one who looks; the target is who they look at
                sh, tg = lk, next(o for o in mains if o["id"] == lk["lookAt"] and o is not lk)
            if self.scale_of(sh) > 1.3 * self.scale_of(tg):
                sh, tg = tg, sh  # never over a giant's shoulder (its back fills the frame): over the small one, looking up
            cam["focus"] = lerp3(sh["pos"], sh.get("to", sh["pos"]), frac)
            cam["target"] = lerp3(tg["pos"], tg.get("to", tg["pos"]), frac)
            if self.scale_of(tg) > 1.2:
                cam["lookScale"] = round(min(1.7, self.scale_of(tg)), 2)  # chest-up of the giant, the shoulder stays in frame
            if tg.get("anim") in ("lie", "sleep"):
                # lying: aim at the head on the ground (2.3 x scale behind the feet), at face height
                st = self.scale_of(tg)
                q = cam["target"]
                cam["target"] = [round(q[0] - math.sin(tg.get("rotY", 0.0)) * 2.3 * st, 3), q[1], round(q[2] - math.cos(tg.get("rotY", 0.0)) * 2.3 * st, 3)]
                cam["lookScale"] = round(0.22 * st, 2)
        elif preset == "medium_two":
            xs = [a["pos"][0] for a in mains if self.scale_of(a) <= 1.5] or [a["pos"][0] for a in mains] or [0]
            cam["zoom"] = round(min(3.0, max(1.0, (max(xs) - min(xs) + 2.2) / 4.4)), 3)
        elif preset == "wide_establishing":
            cam["zoom"] = round(min(1.45, 1.0 + 0.06 * max(0, len(actors) - 3)), 3)
        elif preset == "vertigo_top_down":
            cam["zoom"] = 1.6 if self.cur_env == "water_tower" else (1.0 if len(actors) > 2 else 0.8)
        # follow a moving principal actor (runs, exits, climbs) so it never leaves the frame
        movers = [a for a in mains if "to" in a and math.dist(a["pos"], a["to"]) > 0.3]
        hero = (spk or (mains[tight_i % len(mains)] if preset == "tight_face" else mains[0])) if preset in ("tight_face", "low_angle_hero") and mains else None
        if hero is not None and hero not in movers:
            movers = []  # a close shot of someone standing still never chases a runner across the set
        if movers and cam["preset"] != "over_the_shoulder":
            m = spk if spk in movers else movers[0]
            cam["track"] = m["id"]
            if cam["preset"] != "tight_face":
                mid = lerp3(m["pos"], m["to"], 0.5)
                cam["focus"] = [mid[0], cam["focus"][1], mid[2]]
        # giants: back off and rise with the biggest character the shot frames
        # close shots size to the actor they frame (the one at the focus), never to a giant standing behind
        close_ = preset in ("tight_face", "low_angle_hero", "over_the_shoulder", "worms_eye")
        framed = [a for a in mains if math.hypot(a["pos"][0] - cam["focus"][0], a["pos"][2] - cam["focus"][2]) < 1.2] if close_ else mains
        # a lying or sitting giant is far lower than a standing one: the camera backs off for its real height
        big = max([float(a.get("scale") or 1.0) * float((self.chars.get(a["id"]) or self.npcs.get(a["id"]) or {}).get("scale") or 1.0)
                   * (0.35 if a["anim"] in ("lie", "sleep") else 0.7 if a["anim"] == "sit" else 1.0)
                   for a in framed] or [1.0])
        if big > 1.2 or big < 0.8:  # giants: back off and rise; small subjects (pets, babies): come down and closer
            big = max(0.4, big)
            if cam.get("_lying"):
                cam["size"] = round(max(1.0, cam["_lying"] * 0.45), 2)  # top-down on a lying giant's face: near, not from orbit
            elif close_:
                # close shots scale the whole framing with the giant (distance, height, look point),
                # so undo the per-scale head lift added above
                cam["size"] = round(big, 2)
                if preset != "over_the_shoulder":
                    cam["focus"] = [cam["focus"][0], round(cam["focus"][1] - (big - 1) * 2.4, 3), cam["focus"][2]]
                    if any((self.chars.get(x["id"]) or {}).get("species") for x in framed):
                        # a pet's head is small for its body: pull back a little, keep the look on the eyes
                        sz2 = round(big * 1.35, 2)
                        cam["focus"][1] = round(cam["focus"][1] - 2.47 * (sz2 - big), 3)
                        cam["size"] = sz2
            else:
                cam["size"] = round(big * 0.85, 2)
        return cam

    # ------------------------------------------------------------ main pass
    STAGE_STEPS = [(2.6, 0), (-2.6, 0), (5.2, 0), (-5.2, 0), (2.6, -2.2), (-2.6, -2.2), (0, -2.6), (7.8, 0), (-7.8, 0), (5.2, -2.2), (-5.2, -2.2)]

    def stage_cast(self, sbeats: list) -> tuple[dict, dict, set]:
        """Shared stage pre-pass over each run of consecutive moments in one set.
        A moment whose cast is all new (a new subject: "My dad got...", "My sister got...") and would stand
        on someone still in the set gets the whole group moved to a free mark beside them, so the camera
        pans to it. Also returns, per moment, the people who step up later in this set and are not moving
        in from elsewhere: they are already standing at their mark."""
        shifted: dict[int, list] = {}
        future: dict[int, list] = {}
        prev_env, prev_act, prev_actors = None, 0, []
        runs: list[list] = []
        alias = {c["id"]: c["same_as"] for c in self.story.get("characters", []) if c.get("same_as")}

        def root(cid: str) -> str:
            seen = set()
            while cid in alias and cid not in seen:
                seen.add(cid)
                cid = alias[cid]
            return cid
        seen_ids: set = set()
        for bi, sb in enumerate(sbeats):
            v = sb.get("visual", {})
            env = v.get("env") or prev_env or C.ACT_DEFAULTS[sb["act"]]["env"]
            acts = v["actors"] if "actors" in v else (prev_actors if sb["act"] == prev_act and "crowd" not in v else [])
            # the same person at another age arriving = a time cut: the stage starts over
            age_cut = any(root(a["id"]) == root(o) and a["id"] != o for a in acts for o in seen_ids)
            if env != prev_env or not runs or age_cut:
                runs.append([])
                seen_ids = set()
            seen_ids |= {a["id"] for a in acts}
            runs[-1].append([bi, env, [dict(a) for a in acts], v, "actors" not in v and bool(acts)])
            prev_env, prev_act, prev_actors = env, sb["act"], acts
        moving = ENTRANCES | {"drop_in", "sky_drop", "portal_in", "fall", "approach", "climb_up", "climb_down", "stairs_up"}
        gone = {"exit_left", "exit_right", "flee", "rise", "retreat"}
        for run in runs:
            env = run[0][1]
            (x0, x1, z0, z1), _ = self.set_bounds(env)
            homes: dict[str, list] = {}
            first: dict[str, tuple] = {}
            left: set = set()
            moved: dict[str, tuple] = {}  # id -> (authored pos, shift): later lines of the same staging follow it
            seen: set = set()
            last_focus = None
            for k, (bi, _, acts, v, carried) in enumerate(run):
                if carried and k:
                    acts = run[k][2] = [dict(a) for a in run[k - 1][2]]  # a carried cast follows its shift
                elif any(a["id"] in moved for a in acts):
                    d0 = next(moved[a["id"]][1] for a in acts if a["id"] in moved)
                    for a in acts:  # a newcomer in a moved staging moves with it (keeps its place in the group)
                        if a["id"] not in homes and a["id"] not in moved and "pos" in a:
                            moved[a["id"]] = (list(a["pos"]), d0)
                    for a in acts:
                        o, d = moved.get(a["id"], (None, None))
                        if o is not None and "pos" in a and math.hypot(a["pos"][0] - o[0], a["pos"][2] - o[2]) < 0.3:
                            a["pos"] = [round(a["pos"][0] + d[0], 3), a["pos"][1], round(a["pos"][2] + d[1], 3)]
                            if "to" in a:
                                a["to"] = [round(a["to"][0] + d[0], 3), a["to"][1], round(a["to"][2] + d[1], 3)]
                            shifted[bi] = acts
                ids = {a["id"] for a in acts}
                others = [p for pid, p in homes.items() if pid not in ids]
                it = v.get("interaction")
                fight = isinstance(it, dict) and it.get("type") in C.FIGHTS
                if acts and others and not fight and v.get("linger", True) and all(a["id"] not in homes for a in acts) \
                        and all("pos" in a for a in acts):
                    def clash(d):
                        return any(math.hypot(a["pos"][0] + d[0] - p[0], a["pos"][2] + d[1] - p[2]) < 1.8 for a in acts for p in others)

                    def inside(d):
                        return all(x0 <= a["pos"][0] + d[0] <= x1 and z0 <= a["pos"][2] + d[1] <= z1 for a in acts)
                    if clash((0, 0)):
                        cx = sum(a["pos"][0] for a in acts) / len(acts)
                        cz = sum(a["pos"][2] for a in acts) / len(acts)
                        pv = last_focus or (cx, cz)
                        free = [d for d in self.STAGE_STEPS if inside(d) and not clash(d)]
                        d = min(free, key=lambda d: math.hypot(cx + d[0] - pv[0], cz + d[1] - pv[1]) + 1.5 * abs(d[1]) + 0.01 * self.STAGE_STEPS.index(d)) if free else None
                        if d:
                            for a in acts:
                                moved[a["id"]] = (list(a["pos"]), d)
                                a["pos"] = [round(a["pos"][0] + d[0], 3), a["pos"][1], round(a["pos"][2] + d[1], 3)]
                                if "to" in a:
                                    a["to"] = [round(a["to"][0] + d[0], 3), a["to"][1], round(a["to"][2] + d[1], 3)]
                            shifted[bi] = acts
                            self.stage_moves.append(f"{'+'.join(sorted(ids))} -> ({d[0]:+.1f}, {d[1]:+.1f}) @ beat {bi + 1}")
                if acts and all("pos" in a for a in acts):
                    last_focus = (sum(a["pos"][0] for a in acts) / len(acts), sum(a["pos"][2] for a in acts) / len(acts))
                for a in acts:
                    if a.get("move") in gone:
                        homes.pop(a["id"], None)
                        left.add(a["id"])
                        continue
                    if "pos" in a:
                        homes[a["id"]] = list(a.get("to") or a["pos"])
                    if a["id"] not in seen and a["id"] not in left and "pos" in a and "to" not in a \
                            and a.get("move") not in moving and a.get("anim") not in ("walk", "run", "fly", "fall", "lunge", "jump", "slide"):
                        first[a["id"]] = (k, a)  # only someone whose FIRST appearance here is standing still waits for it
                    seen.add(a["id"])
            for k, (bi, _, acts, v, _c) in enumerate(run):
                ids = {a["id"] for a in acts}
                fut = [dict(a) for pid, (k1, a) in first.items() if k1 > k and pid not in ids]
                for f in fut:  # waiting for their line: calm, not mid-action (but someone lying / sitting stays down)
                    if f.get("anim") not in ("lie", "sleep", "sit"):
                        f["anim"] = "idle"
                    f.pop("animTimeline", None)
                if fut:
                    future[bi] = fut
        starts = {run[0][0] for run in runs}
        return shifted, future, starts

    def word_time(self, phrase: str, after: float = -1.0) -> float | None:
        """Start time of the first occurrence of a word / phrase in the narration (at or after `after`)."""
        toks = [clean(x) for x in phrase.split() if clean(x)]
        ws = [clean(w["text"]) for w in self.words]
        for i in range(len(ws) - len(toks) + 1):
            if ws[i:i + len(toks)] == toks and float(self.words[i]["start"]) >= after - 1e-6:
                return float(self.words[i]["start"])
        return None

    def plan(self) -> dict:
        # set pieces that break on a word of the narration (a bridge giving way on "Crack!")
        # a set's trigger words count only once that set is on screen ("painted" on the dam is not the earlier "painted the road")
        first_in: dict = {}
        env_ = None
        for bt, sb_ in zip(self.ts["beats"], self.story["beats"]):
            env_ = (sb_.get("visual") or {}).get("env") or env_
            for m in [sb_.get("visual") or {}] + list((sb_.get("visual") or {}).get("moments") or []):
                e_ = m.get("env") or env_
                if e_ and e_ not in first_in:
                    first_in[e_] = float(bt["start"]) if m is (sb_.get("visual") or {}) else (self.anchor(bt, m.get("on"), float(bt["start"])) if m.get("on") else float(bt["start"]))
        for set_name, spec in self.sets.items():
            for e in spec.get("elements", []):
                for m_ in e.get("moves") or []:
                    if m_.get("on") and "at" not in m_:
                        tm = self.word_time(m_["on"], first_in.get(set_name, -1.0))
                        if tm is not None:
                            m_["at"] = round(tm, 3)
                for key, out_k in (("breakOn", "breakAt"), ("swingOn", "swingAt"), ("closeOn", "closeAt"), ("moveOn", "moveAt"), ("showOn", "showAt"), ("hideOn", "hideAt"), ("lavaOn", "lavaAt"), ("swapOn", "swapAt")):
                    if e.get(key) and out_k not in e:
                        tb = self.word_time(e[key], first_in.get(set_name, -1.0))
                        if tb is not None:
                            e[out_k] = round(tb, 3)
        beats_t = self.ts["beats"]
        sbeats = self.story["beats"]
        self.stage_moves: list[str] = []
        self.drama_cands: list[dict] = []
        self.drama_req: list[dict] = []
        self.drama_marks: list[dict] = []
        stage_shift, stage_future, stage_starts = self.stage_cast(sbeats)
        if len(beats_t) != len(sbeats):
            raise SystemExit("[storyboard] timestamps.json does not match story.json (re-run stage 3)")
        starts = [0.0] + [max(0.0, b["start"] - 0.07) for b in beats_t[1:]]
        ends = starts[1:] + [self.duration]
        prev_v: dict = {}
        prev_act = 0
        act_start: dict[int, float] = {}
        ui_all: list[dict] = []

        for bi, (sb, tb) in enumerate(zip(sbeats, beats_t)):
            act = sb["act"]
            act_start.setdefault(act, starts[bi])
            v = dict(sb.get("visual", {}))
            if bi in stage_shift:
                v["actors"] = stage_shift[bi]
            if bi in stage_future:
                v["_future"] = stage_future[bi]
            if bi in stage_starts:
                v["_stage_reset"] = True
            base = prev_v if act == prev_act else {}
            # set/lighting/sky carry over until the story changes them (across acts too); the per-act
            # defaults only seed the very first beat, since act meaning differs per story shape
            for key in ("env", "lighting", "sky"):
                v.setdefault(key, (prev_v or {}).get(key, C.ACT_DEFAULTS[act][key]))
            if "actors" not in v and "crowd" not in v and base:
                v["actors"] = base.get("actors", [])
            prev_v, prev_act = v, act
            bs, be = starts[bi], ends[bi]
            env, lighting = v["env"], v["lighting"]
            self.cur_env = env
            sky = {"body": v.get("sky_body", "moon" if lighting == "night" else "sun"), "emotion": v["sky"]}
            it = v.get("interaction")
            if isinstance(it, dict):  # authored timing: "on" = the word the action starts on, "hit" = the impact word
                it = v["interaction"] = dict(it)
                if it.get("on") and "_t" not in it:
                    it["_t"] = self.anchor(tb, it["on"], bs + 0.15)
                if it.get("hit") and "_hit" not in it:
                    it["_hit"] = self.anchor(tb, it["hit"], be - 0.4)
                if it.get("type") in C.FIGHTS and not v.get("cameras"):
                    v["cameras"] = (["low_angle_hero", "over_the_shoulder", "medium_two"] if it["type"] == "standoff"
                                    else ["side_tracking", "medium_two", "low_angle_hero", "over_the_shoulder"])
            for a_ in v.get("actors", []):
                for e_ in (a_.get("animTimeline") or []) + (a_.get("exprTimeline") or []):  # entries may name a WORD ("on")
                    if e_.get("on") and "t" not in e_:
                        tw_ = self.word_time(e_["on"], bs - 0.05)
                        e_["t"] = round(tw_ if tw_ is not None else bs, 3)
                if a_.get("propOn") and "propFrom" not in a_:  # picks the prop up on a word
                    tw_ = self.word_time(a_["propOn"], bs - 0.05)
                    if tw_ is not None:
                        a_["propFrom"] = round(tw_, 3)
                for on_k, at_k in (("appearOn", "appearAt"), ("vanishOn", "vanishAt"), ("stoneOn", "stoneAt")):  # a transformation: one body vanishes, another grows in
                    if a_.get(on_k) and at_k not in a_:
                        tw_ = self.word_time(a_[on_k], bs - 0.05)
                        if tw_ is not None:
                            a_[at_k] = round(tw_, 3)
                if a_.get("arriveOn") and "_arrive" not in a_:
                    tw_ = self.word_time(a_["arriveOn"], bs - 0.05)
                    if tw_ is not None:
                        a_["_arrive"] = round(tw_, 3)
            actors, focus = self.block(v, env, bs, be)
            n_main = len(v.get("actors", []))

            # ---- fx (absolute times)
            fx = []
            for f in v.get("fx", []):
                spec = {"type": f} if isinstance(f, str) and ":" not in f else f
                if isinstance(spec, str):
                    typ, arg = spec.split(":", 1)
                    spec = {"type": typ, "arg": arg}
                t_fx = spec["_t"] if "_t" in spec else self.anchor(tb, spec.get("on"), bs)
                item = {"type": spec["type"], "start": round(max(0.0, t_fx), 3), "end": round(be, 3)}
                if "_dur" in spec:
                    item["end"] = round(t_fx + spec["_dur"], 3)
                if spec.get("color"):
                    item["color"] = spec["color"]
                for k_ in ("material", "planks"):
                    if spec.get(k_) is not None:
                        item[k_] = spec[k_]
                arg = spec.get("arg", "")

                def head(cid: str) -> list[float]:
                    a = next((x for x in actors if x["id"] == cid), None)
                    if not a:
                        return [focus[0], 2.4, focus[2]]
                    p = a.get("to", a["pos"])
                    return [p[0], round(p[1] + (1.7 if a["anim"] == "sit" else 2.4), 3), p[2]]

                def actor_of(cid: str):
                    return next((x for x in actors if x["id"] == cid), None)

                def floor(cid: str) -> list[float]:
                    a = actor_of(cid)
                    if not a:
                        return [focus[0], 0.0, focus[2]]
                    q = a.get("to", a["pos"])
                    return [q[0], 0.0, q[2]]

                def chest(cid: str) -> list[float]:
                    q = floor(cid)
                    return [q[0], 1.6, q[2]]

                def hand(cid: str) -> list[float]:
                    a = actor_of(cid)
                    q = floor(cid)
                    ry = a["rotY"] if a else 0.0
                    return [round(q[0] + math.sin(ry) * 0.75, 3), 1.9, round(q[2] + math.cos(ry) * 0.75, 3)]

                if "at" in spec:
                    at_ = list(spec["at"]) + [0.0] * (3 - len(spec["at"]))
                    item["from"] = [at_[0], at_[1], at_[2]] if len(spec["at"]) == 3 else [at_[0], 0.0, at_[1]]
                    if item["type"] in ("explosion",):
                        item["end"] = round(item["start"] + 1.8, 3)
                    fx.append(item)
                    continue
                if item["type"] == "fire" and arg:
                    a = actor_of(arg)
                    if a:
                        a["handFx"] = "fire"
                    continue
                if item["type"] in ("water_orb", "water_stream", "tsunami"):
                    # water powers: from the caster to a character ("a>b") or to a point ("to_at": [x, z])
                    src, _, dst = arg.partition(">")
                    if item["type"] == "tsunami":
                        item["from"] = floor(src)
                        item["to"] = floor(dst) if dst and actor_of(dst) else None
                    else:
                        item["from"] = hand(src)
                        item["to"] = chest(dst) if dst and actor_of(dst) else None
                    if spec.get("to_at"):
                        ta = spec["to_at"]
                        item["to"] = [ta[0], 0.4, ta[-1]] if len(ta) == 2 else list(ta)
                    if item["to"] is None:
                        h = item["from"]
                        ry = actor_of(src)["rotY"] if actor_of(src) else 0.0
                        item["to"] = [round(h[0] + math.sin(ry) * 4, 3), 1.2, round(h[2] + math.cos(ry) * 4, 3)]
                    dur = {"water_orb": 1.8, "tsunami": 2.4}.get(item["type"], spec.get("_dur", 2.2))
                    item["end"] = round(min(item["start"] + dur, max(item["start"] + 0.8, be + 0.6)), 3)
                    hit = {"water_orb": 0.65, "water_stream": 0.35, "tsunami": 0.0}[item["type"]]
                    snd = "wave" if item["type"] == "tsunami" else "splash"
                    self.sfx.append({"file": f"{snd}.wav", "t": round(item["start"] + hit, 3), "volume": SFX_VOL[snd]})
                    if spec.get("color"):
                        item["color"] = spec["color"]
                    fx.append(item)
                    continue
                if item["type"] in ("fireball", "zap", "beam"):
                    src, _, dst = arg.partition(">")
                    if item["type"] == "beam":
                        item["from"], item["to"] = chest(src), hand(dst) if dst else chest(src)
                    else:
                        item["from"] = hand(src)
                        if dst and actor_of(dst):
                            item["to"] = chest(dst)
                        else:
                            h = hand(src)
                            ry = actor_of(src)["rotY"] if actor_of(src) else 0.0
                            item["to"] = [round(h[0] + math.sin(ry) * 4, 3), 1.6, round(h[2] + math.cos(ry) * 4, 3)]
                    if item["type"] == "fireball":
                        item["end"] = round(item["start"] + 1.9, 3)
                    item["color"] = spec.get("color", item.get("color"))
                    if item["color"] is None:
                        item.pop("color")
                    fx.append(item)
                    continue
                if item["type"] in ("ice", "explosion", "portal"):
                    item["from"] = floor(arg) if arg else [focus[0], 0.0, focus[2]]
                    if item["type"] == "ice" and arg and actor_of(arg) and spec.get("freeze", False):
                        actor_of(arg)["frozen"] = True
                    if item["type"] == "explosion":
                        item["from"][1] = 0.6
                        item["end"] = round(item["start"] + 1.8, 3)
                    if item["type"] == "portal":
                        item["end"] = round(item["start"] + 1.6, 3)
                    fx.append(item)
                    continue
                if item["type"] == "orbs":
                    src, _, dst = arg.partition(">")
                    item["from"], item["to"] = head(src), head(dst)
                    item["color"] = item.get("color", "#FFD23F")
                elif item["type"] in ("sparkles", "confetti", "hearts", "burst", "aura", "smoke", "shockwave", "bubbles"):
                    item["from"] = head(arg) if arg else [focus[0], 2.2, focus[2]]
                    if item["type"] in ("confetti", "smoke", "shockwave"):
                        item["from"][1] = 0.0
                    if item["type"] in ("burst", "shockwave"):  # one-shot effects
                        item["end"] = round(min(be, item["start"] + 1.5), 3)
                elif item["type"] == "rain":
                    if self.rain_spans and abs(self.rain_spans[-1][1] - bs) < 0.05:
                        self.rain_spans[-1][1] = be
                    else:
                        self.rain_spans.append([bs, be])
                fx.append(item)

            for a in actors:
                if "_portal" in a:
                    t0 = a.pop("_portal")
                    q = a["path"]["to"]
                    fx.append({"type": "portal", "start": t0, "end": round(t0 + 1.7, 3), "from": [q[0], 0.0, q[2]]})
                if "_impact" in a:
                    t0 = a.pop("_impact")
                    q = a["path"]["to"]
                    fx.append({"type": "shockwave", "start": t0, "end": round(t0 + 1.0, 3), "from": [q[0], 0.0, q[2]], "color": "#C9A0FF"})
                    fx.append({"type": "smoke", "start": t0, "end": round(min(be, t0 + 1.8), 3), "from": [q[0], 0.0, q[2]], "color": "#9A93A8"})
                    self.sfx.append({"file": "thud.wav", "t": round(t0, 3), "volume": SFX_VOL["thud"]})
                    self.sfx.append({"file": "impact.wav", "t": round(t0, 3), "volume": 0.45})
            if "props" in v or env != getattr(self, "_props_env", None):
                props = self.place_props(v, actors, bs)
                self._props_env, self._props_last = env, [dict(p) for p in props]
            else:
                props = [dict(p) for p in self._props_last]
            for a in actors:  # walk up the staircase that was just placed next to them
                if a.pop("_stairs", False):
                    st_ = next((q for q in props if q["type"] == "stairs"), None)
                    if st_:
                        sx, sz = st_["pos"][0], st_["pos"][2]
                        t0 = a.get("animStart", bs)
                        a["path"] = {"from": [round(sx - 0.9, 3), 0.0, sz], "to": [round(sx + 3.6, 3), 2.4, sz],
                                     "start": round(t0, 3), "end": round(max(t0 + 1.2, be), 3), "ease": "linear"}
                        a["pos"], a["rotY"] = [round(sx - 0.9, 3), 0.0, sz], round(math.pi / 2, 3)
                        a["to"] = [round(sx + 3.6, 3), 2.4, sz]
            hot = [p_ for p_ in props if "burnAt" in p_ and bs <= p_["burnAt"] <= be + 0.5]
            if hot:
                pts = [a.get("to", a["pos"]) for a in actors if not a.get("extra")] + [p_["pos"] for p_ in hot]
                focus = [round(sum(q[0] for q in pts) / len(pts), 3), focus[1], round(sum(q[2] for q in pts) / len(pts), 3)]

            # ---- ui (absolute times)
            ui = []
            for u in v.get("ui", []):
                st = self.anchor(tb, u.get("on"), bs + 0.05)
                if u["type"] == "badge":
                    ui.append({"type": "badge", "text": u["text"], "color": u.get("color", "#FFD23F"), "start": round(st, 3), "end": round(min(be, st + 3.0), 3)})
                    self.auto_sfx("pop", st, v)
                elif u["type"] == "bubble":
                    hold = max(1.3, 0.3 * len(u["text"].split()) + 0.9)
                    ui.append({"type": "bubble", "text": u["text"], "actor": u["actor"], "start": round(st, 3), "end": round(min(be, st + hold), 3)})
                    self.auto_sfx("pop", st, v)
                elif u["type"] == "phone":
                    ui.append({"type": "phone", "mode": u["mode"], "name": u.get("name", ""), "text": u.get("text", ""), "start": round(st, 3), "end": round(be, 3)})
                    self.auto_sfx({"incoming": "phone_buzz", "ignored": "impact", "sms": "text_ding"}[u["mode"]], st, v)
            ui_all += ui

            # ---- sfx
            env_changed = not self.shots or self.shots[-1]["env"] != env
            listed = []
            for s in v.get("sfx", []):
                name, on = (s, None) if isinstance(s, str) else (s["name"], s.get("on"))
                listed.append(name)
                t = s["t"] if isinstance(s, dict) and "t" in s else self.anchor(tb, on, -1.0)
                if on and t < 0:  # the word is in a later sentence of this line: find it in the narration from here
                    tw_ = self.word_time(on, bs - 0.05)
                    if tw_ is None:
                        continue
                    t = tw_
                if t < 0:
                    t = bs
                if isinstance(s, dict) and s.get("after"):  # right after a word ENDS (a stinger in a pause)
                    t = self.anchor_end(tb, s["after"], -1.0)
                    if t < 0:
                        toks_ = [clean(x) for x in s["after"].split() if clean(x)]
                        ws_ = [clean(w["text"]) for w in self.words]
                        hit_ = next((i for i in range(len(ws_) - len(toks_) + 1)
                                     if ws_[i:i + len(toks_)] == toks_ and self.words[i]["start"] >= bs - 0.05), None)
                        if hit_ is None:
                            continue
                        t = self.words[hit_ + len(toks_) - 1]["end"]
                if isinstance(s, dict) and s.get("delay"):
                    t += float(s["delay"])
                if any(x["file"] == f"{name}.wav" and abs(x["t"] - t) < 0.25 for x in self.sfx):
                    continue
                if name == "whoosh":
                    t = max(0.0, bs - 0.14)
                self.sfx.append({"file": f"{name}.wav", "t": round(t, 3), "volume": SFX_VOL.get(name, 0.4)})
            for a_ in actors:  # "beatSfx": "<cue>" = this actor's action lands on every hit of that sound (punches on HUSS HUSS HUSS)
                nm_ = a_.pop("beatSfx", None)
                ev_ = next((x for x in self.sfx if nm_ and x["file"] == f"{nm_}.wav" and bs - 0.5 <= x["t"] <= be + 0.5), None)
                if ev_:
                    a_["beats"] = [round(ev_["t"] + o, 3) for o in C.sfx_onsets(nm_)]
            if env_changed and "whoosh" not in listed and bs > 0.3:
                self.sfx.append({"file": "whoosh.wav", "t": round(bs - 0.14, 3), "volume": SFX_VOL["whoosh"]})

            # ---- split the beat into camera cuts on word boundaries
            d = be - bs
            limit = HOOK_MAX_SHOT if bs < HOOK_WINDOW else MAX_SHOT
            last_beat = bi == len(sbeats) - 1
            n = max(1, math.ceil(d / limit))
            if v.get("camAt") and bs < HOOK_WINDOW:  # an authored hook take is one shot: a split would re-cut the same frame (a double punch-in)
                n = 1
            while n > 1 and d / n < MIN_SHOT:
                n -= 1
            wstarts = [w["start"] - 0.05 for w in self.words[tb["first_word"]: tb["first_word"] + tb["word_count"]]]
            cuts = [bs]
            for j in range(1, n):
                target = bs + d * j / n
                cand = min(wstarts, key=lambda x: abs(x - target)) if wstarts else target
                if cand - cuts[-1] < MIN_SHOT or be - cand < MIN_SHOT or abs(cand - target) > 0.6:
                    cand = target
                cuts.append(cand)
            if v.get("shot_cuts"):  # authored cut points (seconds after the line/moment start): cameras follow the list in order
                cuts = [bs] + [bs + float(x) for x in sorted(v["shot_cuts"]) if MIN_SHOT * 0.5 < float(x) < d - MIN_SHOT * 0.5]
                n = len(cuts)
            cuts.append(be)
            pool = v.get("cameras") or C.ACT_CAMERAS[act]
            tight_i = 0
            for j in range(len(cuts) - 1):
                s0, s1 = cuts[j], cuts[j + 1]
                f0, f1 = (s0 - bs) / d, (s1 - bs) / d
                # slice motion + counters across the sub-shots so nothing replays
                sub = []
                for a in actors:
                    x = dict(a)
                    if "to" in a:
                        x["pos"], x["to"] = lerp3(a["pos"], a["to"], f0), lerp3(a["pos"], a["to"], f1)
                    if "tag" in a and "from" in a["tag"]:
                        t0, t1 = a["tag"]["from"], a["tag"]["to"]
                        x["tag"] = {**a["tag"], "from": round(t0 + (t1 - t0) * f0, 2), "to": round(t0 + (t1 - t0) * f1, 2)}
                    sub.append(x)
                same_ok = (j == 0 and bool(self.shots) and self.shots[-1]["env"] != env) or (j == 0 and len(v.get("cameras") or []) == 1)  # one authored camera wins on the line's first shot
                preset = self.pick_camera(pool, j, n_main, len(actors), act, same_ok)
                speaker = next((u["actor"] for u in ui if u["type"] == "bubble" and u["start"] < s1 and u["end"] > s0), None)
                cam = self.camera_for(preset, sub, n_main, focus, tight_i, (f0 + f1) / 2, speaker)
                # authored framing: "camFocus": "<id>" (or a point [x, y, z]) keeps every shot of the beat there,
                # "camYaw": radians orbits the camera (e.g. 1.4 = side-on profile of a slope or a standoff)
                cf = next((x for x in sub if x["id"] == v.get("camFocus")), None)
                if isinstance(v.get("camFocus"), list) and cam["preset"] != "over_the_shoulder":  # a point [x, y, z]
                    cam["focus"] = [float(c) for c in v["camFocus"]]
                    cam.pop("track", None)
                if cf is not None and cam["preset"] in ("tight_face", "low_angle_hero", "vertigo_top_down") and cf.get("anim") in ("lie", "sleep") \
                        and not (self.chars.get(cf["id"]) or {}).get("species"):
                    sc_ = self.scale_of(cf)
                    hd = 2.3 * sc_
                    q = cf["pos"]
                    cam["preset"] = "vertigo_top_down"
                    cam["zoom"] = 0.5
                    cam["focus"] = [round(q[0] - math.sin(cf["rotY"]) * hd, 3), round(q[1], 3), round(q[2] - math.cos(cf["rotY"]) * hd, 3)]
                    cam["size"] = round(max(1.0, sc_ * 0.45), 2)
                    cam.pop("track", None)
                    cf = None
                if cf is not None and cam["preset"] != "over_the_shoulder":
                    q = lerp3(cf["pos"], cf.get("to", cf["pos"]), 0.5)
                    if cam["preset"] in ("tight_face", "low_angle_hero"):
                        # framing height of THIS actor (the auto hero may have been someone else, e.g. a giant)
                        sc_ = self.scale_of(cf)
                        pet_ = bool((self.chars.get(cf["id"]) or {}).get("species"))
                        fy = q[1] + (0.0 if pet_ else -0.75 if cf["anim"] == "sit" else 0.9 if cf["anim"] == "float" else 0.0) - (1 - sc_) * 2.4
                    else:
                        fy = q[1]
                    cam["focus"] = [q[0], round(fy, 3), q[2]]
                    if cam.get("track") != cf["id"]:
                        cam.pop("track", None)
                if v.get("camYaw") is not None and cam["preset"] != "over_the_shoulder":
                    cam["yaw"] = float(v["camYaw"])
                if v.get("camSize") is not None:  # authored framing scale (1 = person-sized; giants larger)
                    cam["size"] = float(v["camSize"])
                if v.get("camMove") in ("orbit", "push", "none"):  # an authored moving take
                    cam["move"] = v["camMove"]
                if v.get("camAt") and v.get("camAim"):  # an authored camera (interiors, inserts, exact reveals)
                    cam["at"], cam["aim"] = [float(x) for x in v["camAt"]], [float(x) for x in v["camAim"]]
                    if v.get("camFov"):
                        cam["fov"] = float(v["camFov"])
                    if j > 0:  # a later cut of an authored take moves in on the aim: a new framing, never the same frame re-cut
                        at_, aim_ = cam["at"], cam["aim"]
                        span_ = math.dist(at_, aim_) or 1.0
                        near_ = min([math.hypot(a_["pos"][0] - at_[0], a_["pos"][2] - at_[2]) for a_ in sub if a_.get("pos")] or [span_])
                        step_ = min(min(0.45, 0.3 * j) * span_, 0.4 * near_)  # never walks into (or past) the people in shot
                        cam["at"] = [round(p_ + (q_ - p_) * step_ / span_, 3) for p_, q_ in zip(at_, aim_)]
                if v.get("camSizes"):  # one size per shot of the line (with shot_cuts: a close-up, then a wider take)
                    cam["size"] = float(v["camSizes"][min(j, len(v["camSizes"]) - 1)])
                    if v.get("camZoom") is None and cam["preset"] in ("medium_two", "wide_establishing", "side_tracking"):
                        cam["zoom"] = 1.0  # the author sized it: no automatic fit on top
                if v.get("camZoom") is not None:
                    cam["zoom"] = float(v["camZoom"])
                cam.pop("_lying", None)
                if cam["preset"] != "wide_establishing":
                    cp, lk = self.cam_points(cam)
                    dx, dz = lk[0] - cp[0], lk[2] - cp[2]
                    L = dx * dx + dz * dz
                    if L > 1e-6:
                        def in_line(a) -> bool:
                            p = a["pos"]
                            k = ((p[0] - cp[0]) * dx + (p[2] - cp[2]) * dz) / L
                            return -0.1 < k < 0.82 and math.hypot(p[0] - cp[0] - k * dx, p[2] - cp[2] - k * dz) < 1.5
                        if any(a.get("extra") and in_line(a) for a in sub):
                            base_yaw = cam.get("yaw", 0.0)
                            for dy in (0.35, -0.35, 0.7, -0.7, 1.0, -1.0):
                                cam["yaw"] = round(base_yaw + dy, 3)
                                cp, lk = self.cam_points(cam)
                                dx, dz = lk[0] - cp[0], lk[2] - cp[2]
                                L = dx * dx + dz * dz or 1.0
                                if not any(a.get("extra") and in_line(a) for a in sub):
                                    break
                            else:
                                cam["yaw"] = base_yaw  # no clear angle: keep the shot, everyone stays visible
                if preset == "tight_face":
                    tight_i += 1
                self.prev_cam = cam["preset"]
                self.shots.append({
                    "id": f"b{bi + 1:02d}s{j + 1}", "start": round(s0, 3), "end": round(s1, 3), "act": act, "env": env, "lighting": lighting,
                    "sky": sky, "camera": cam, "actors": sub,
                    "fx": [f for f in fx if f["start"] < s1 and f["end"] > s0],
                    "props": props,
                    **({"floor": float(self.sets[env].get("floor", 0)), "interior": bool(self.sets[env].get("interior", False))} if env in self.sets else {}),
                    "decor": v.get("decor", "none"),
                    "life": v.get("life", 1.0),
                    "ui": [], "text": sb["text"] if j == 0 else "",
                    **({"_stage_reset": True} if j == 0 and v.get("_stage_reset") else {}),
                    **({"_tr": v["transition"]} if j == 0 and v.get("transition") else {}),
                })
            # dramatic moments: what the script asks for ("drama" on a beat/moment) and what it suggests
            kind_i, score_i, trig_i = C.drama_infer(sb["text"])
            t_i = self.anchor(tb, trig_i, bs + 0.25) if trig_i else bs + 0.25
            self.drama_cands.append({"t": round(t_i, 3), "kind": kind_i or "shock", "score": score_i, "act": act, "text": sb["text"],
                                     "sky": v.get("sky")})
            dv = v.get("drama")
            if dv:
                dk = dv if isinstance(dv, str) else dv.get("kind", kind_i or "impact")
                don = None if isinstance(dv, str) else dv.get("on")
                td = self.anchor(tb, don, bs + 0.25) if don else (t_i if kind_i == dk else bs + 0.25)
                self.drama_req.append({"t": round(td, 3), "kind": dk, "score": 9, "act": act, "text": sb["text"], "authored": True})
            if last_beat:
                self.shots[-1]["end"] = round(self.duration, 3)

        # distribute UI to every shot it overlaps
        for u in ui_all:
            for s in self.shots:
                if u["start"] < s["end"] and u["end"] > s["start"]:
                    s["ui"].append(u)

        self.enforce_hook()
        # the last image is the one viewers remember (and the loop point): never a top-down / far wide
        last = self.shots[-1]
        if last["camera"]["preset"] in ("vertigo_top_down", "wide_establishing", "side_tracking") and last["actors"]:
            prev = self.shots[-2]["camera"]["preset"] if len(self.shots) > 1 else None
            last["camera"] = {**last["camera"], "preset": "medium_two" if prev != "medium_two" else "low_angle_hero", "zoom": 1.0}
        self.auto_fx()
        self.assign_transitions()
        self.ensure_drama()
        return self.assemble(act_start)

    # ------------------------------------------------------------ dramatic moments
    DRAMA_SFX = {"impact": [("riser", -1.0), ("boom", 0.0)], "shock": [("impact", 0.0)], "reveal": [("riser", -1.2), ("heartbeat", 0.0)],
                 "loss": [("sad_sting", 0.0)], "chase": [("whoosh", 0.0)]}

    # who reacts how when the moment lands: (person anim, expression, pet anim)
    DRAMA_REACT = {"impact": ("duck", "shocked", "cower"), "shock": (None, "shocked", "bark"), "reveal": (None, "surprised", None),
                   "loss": ("sad", "sad", "lie"), "chase": (None, "scared", "bark")}
    CALM = ("idle", "talk", "listen", "nod", "sit", "sad", "cheer", "wave", "stance", "laugh", "point", "wag")

    def stage_drama(self, sh: dict, m: dict) -> None:
        """A dramatic moment is a set piece, not just a camera trick: everything in the scene reacts.
          - the background (bystanders, crowds, lingering cast, pets) reacts in a ripple outward from the
            subject — ducks / cowers on an impact, turns and stares on a shock or reveal, heads drop on a loss;
          - secondary characters standing around react the same way (their faces change on the beat);
          - the environment answers: debris + dust + shockwave on an impact, light rays on a reveal;
          - the camera makes a moving take (orbit on impact / reveal, push on shock / loss);
          - an impact plays the hit in slow motion when the next shot starts with a cut (time catches up unseen)."""
        kind, t0 = m["kind"], float(m["t"])
        i0 = self.shots.index(sh)
        group = [sh] + [s for s in self.shots[i0 + 1:i0 + 4] if not s.get("text") and s["start"] - t0 < 3.0]
        mains = [a for a in sh["actors"] if not a.get("extra")]
        f = sh["camera"]["focus"]
        act = [a for a in mains if a["anim"] in FACE_ANIMS or a["anim"] in ("run", "fall", "hit", "lunge", "jump", "throw", "lift")]
        pool = act or mains or sh["actors"]
        subj = min(pool, key=lambda a: math.hypot(a["pos"][0] - f[0], a["pos"][2] - f[2])) if pool else None
        sp = (subj.get("to") or subj["pos"]) if subj else [f[0], 0, f[2]]
        an, ex, pet_an = self.DRAMA_REACT.get(kind, (None, "shocked", None))
        for s in group:
            for a in s["actors"]:
                if subj is not None and a["id"] == subj["id"]:
                    continue
                if not (a.get("extra") or a["anim"] in self.CALM):
                    continue  # already acting in the moment: leave the choreography alone
                pet = bool((self.chars.get(a["id"]) or {}).get("species"))
                d = math.hypot(a["pos"][0] - sp[0], a["pos"][2] - sp[2])
                tr = round(t0 + 0.05 + min(0.5, 0.07 * d), 3)  # the reaction ripples outward
                anim = pet_an if pet else an
                if anim and not a.get("animTimeline"):
                    a["animTimeline"] = [{"t": tr, "anim": anim}]
                if ex and not a.get("exprTimeline"):
                    a["exprTimeline"] = [{"t": tr, "e": ex}]
                if subj is not None and kind in ("impact", "shock", "reveal") and not a.get("lookAt"):
                    a["lookAt"] = subj["id"]
        if subj is not None and not subj.get("exprTimeline"):  # the subject's own face turns on the beat
            fe = {"loss": "crying", "reveal": "surprised", "shock": "shocked"}.get(kind)
            if fe and subj.get("expression") != fe:
                subj["exprTimeline"] = [{"t": round(t0, 3), "e": fe}]
        if kind == "impact":
            sh["fx"].append({"type": "shockwave", "from": [sp[0], 0.12, sp[2]], "start": round(t0, 3), "end": round(t0 + 0.9, 3)})
            sh["fx"].append({"type": "debris", "from": [sp[0], 0.25, sp[2]], "start": round(t0, 3), "end": round(t0 + 2.4, 3)})
        horror = self.story.get("tone") == "horror"  # no golden sparkles in a scary story: dark smoke and a blood-red light
        if kind == "reveal":
            sh["fx"].append({"type": "rays", "from": [sp[0], 0.0, sp[2]], **({"color": "#B01020"} if horror else {}), "start": round(max(sh["start"], t0 - 0.3), 3), "end": round(sh["end"], 3)})
        if kind == "shock":  # the realisation hits: a burst on the subject and a ring through the scene
            sh["fx"].append({"type": "smoke" if horror else "burst", "from": [sp[0], 2.2, sp[2]], "start": round(t0, 3), "end": round(t0 + (1.6 if horror else 0.8), 3)})
            sh["fx"].append({"type": "shockwave", "from": [sp[0], 0.12, sp[2]], "start": round(t0, 3), "end": round(t0 + 0.9, 3)})
        if kind == "loss":  # a cold shaft of light on the one left behind
            sh["fx"].append({"type": "rays", "from": [sp[0], 0.0, sp[2]], "color": "#9FB6E0", "start": round(max(sh["start"], t0 - 0.2), 3), "end": round(sh["end"], 3)})
        if kind == "chase":  # dust kicked up behind the runner
            sh["fx"].append({"type": "debris", "from": [sp[0], 0.1, sp[2]], "color": "#A08A6A", "start": round(t0, 3), "end": round(t0 + 2.4, 3)})
        if sh["camera"].get("move") in (None, "none") and sh["camera"]["preset"] not in ("side_tracking", "vertigo_top_down"):
            sh["camera"]["move"] = "orbit" if kind in ("impact", "reveal") else "push" if kind in ("shock", "loss") else "none"
        nxt = self.shots[i0 + 1] if i0 + 1 < len(self.shots) else None
        if kind == "impact" and nxt is not None and nxt.get("transition") != "pan" and sh["end"] - t0 > 0.4:
            sh["drama"]["slowmo"] = 0.4

    def ensure_drama(self) -> None:
        """Every short gets at least two dramatic moments, and the hook (first 5 s) is one of them:
        authored ones ("drama" on a beat/moment) first, then the strongest lines of the script (impact words,
        losses, reveals; climax and ending preferred), spread >= 8 s apart, at most 4 automatic ones in total.
        Each becomes shot["drama"] (the renderer's flash / punch / crash zoom / push-in / letterbox) plus its
        sound (riser -> boom, sting, heartbeat), an impact shockwave and a crash-zoom entry when it starts a shot."""
        marks = list(self.drama_req)
        far = lambda c: all(abs(c["t"] - m["t"]) >= 8.0 for m in marks)  # noqa: E731
        if not any(m["t"] < HOOK_WINDOW for m in marks):
            hook = [c for c in self.drama_cands if c["t"] < HOOK_WINDOW and c["score"] >= 2]
            if hook:
                marks.append(dict(max(hook, key=lambda c: c["score"]), hook=True))
            else:  # the rule line itself: crash in on the second hook shot (the question the viewer must answer)
                second = next((s for s in self.shots if 0.8 < s["start"] < HOOK_WINDOW - 0.5), None)
                t0 = round((second["start"] + 0.12) if second else 1.0, 3)
                marks.append({"t": t0, "kind": "shock", "score": 1, "act": 1, "text": "(hook)", "hook": True})
        pool = sorted((c for c in self.drama_cands if c["score"] >= 2 and c["t"] >= HOOK_WINDOW),
                      key=lambda c: (-(c["score"] + (1 if c["act"] >= 3 else 0) + (1 if c["act"] == 5 else 0)), c["t"]))
        for c in pool:  # strong moments (score >= 3) up to 4 in total; then make sure there are at least 2
            if len(marks) >= 4:
                break
            if c["score"] >= 3 and far(c):
                marks.append(c)
        for c in pool:
            if len(marks) >= 2:
                break
            if far(c):
                marks.append(c)
        if len(marks) < 2 and self.drama_cands:  # a script with no cues: the ending's emotional turn
            end = self.drama_cands[-1]
            sad = end.get("sky") in ("crying", "worried")
            marks.append({**end, "kind": "loss" if sad else "reveal", "t": end["t"]})
        for m in sorted(marks, key=lambda m: m["t"]):
            sh = next((s for s in self.shots if s["start"] <= m["t"] < s["end"]), None)
            if sh is None or sh.get("drama"):
                continue
            sh["drama"] = {"kind": m["kind"], "at": round(m["t"], 3), "level": 1}
            if self.story.get("tone") == "horror":
                sh["drama"]["flashColor"] = "#2A0004"  # a scary story flashes to blood-black, never to white
            for name, dt in self.DRAMA_SFX.get(m["kind"], []):
                tt = max(0.0, m["t"] + dt)
                if not any(x["file"] == f"{name}.wav" and abs(x["t"] - tt) < 0.3 for x in self.sfx):
                    self.sfx.append({"file": f"{name}.wav", "t": round(tt, 3), "volume": SFX_VOL.get(name, 0.4)})
            self.stage_drama(sh, m)
            if m["kind"] in ("impact", "shock") and sh["start"] >= HOOK_WINDOW and m["t"] - sh["start"] < 0.6 and sh.get("transition") in ("cut", "pan"):
                sh["transition"] = "zoom"  # crash in on the moment
            self.drama_marks.append({"t": round(m["t"], 2), "kind": m["kind"], "text": m.get("text", "")[:48], "how": "authored" if m.get("authored") else ("hook" if m.get("hook") else "auto")})

    # type: (distance, rotY a, rotY b, anim a, anim b, flip b)
    # type: (distance, rotY a, rotY b, anim a, anim b, flip b, reach a, reach b)
    # reach = (contact point, hand) — 'inner' = the hand on the partner's side; distances keep bodies
    # and arms from overlapping (two R6 bodies with arms are ~2.1 wide side by side)
    INTERACTIONS = {
        "hug": (1.2, 1.4, -1.4, "hug", "hug", False, ("back", "both"), ("back", "both")),
        "hold_hands": (2.25, 0.2, -0.2, "idle", "idle", False, ("mid", "inner"), ("mid", "inner")),
        "give": (1.75, 1.2, -1.2, "give", "receive", False, ("give", "R"), ("give", "both")),
        "high_five": (1.7, 1.2, -1.2, "high_five", "high_five", False, ("mid_high", "R"), ("mid_high", "L")),
        "push": (1.75, 1.3, -1.3, "push", "hit", False, ("chest", "both"), None),
        "whisper": (1.45, 1.4, -0.3, "whisper", "listen", False, None, None),
        "comfort": (2.45, 0.35, -0.35, "comfort", "sad", False, ("shoulder", "inner"), None),
        "laugh_at": (2.2, 1.0, -0.4, "laugh", "sad", False, None, None),
        "turn_away": (1.9, 2.6, -1.1, "sad", "reach", False, None, None),
        "walk_together": (2.25, 0.0, 0.0, "walk", "walk", False, ("mid", "inner"), ("mid", "inner")),
        "fly_together": (2.25, 0.2, -0.2, "float", "float", False, ("mid", "inner"), ("mid", "inner")),
        "look_at": (1.9, 0.9, -0.9, None, None, False, None, None),
    }

    def stage_interaction(self, v: dict, out: list[dict], bs: float, be: float) -> None:
        """Two characters doing something TO / WITH each other: safe distance, facing, complementary
        poses, eye contact, hand CONTACT points (solved in the renderer so hands meet instead of
        sinking into bodies) and a timed prop hand-off. The pair keeps its centre."""
        it = v.get("interaction")
        if it and it.get("type") in C.FIGHTS:
            self.stage_fight(v, it, out, bs, be)
            return
        if not it or it.get("type") not in self.INTERACTIONS:
            return
        A = next((a for a in out if a["id"] == it.get("a")), None)
        B = next((a for a in out if a["id"] == it.get("b")), None)
        if not A or not B or A is B:
            return
        d, ra, rb, an_a, an_b, flip_b, reach_a, reach_b = self.INTERACTIONS[it["type"]]
        t0 = float(it.get("_t", bs + 0.15))
        cx = (A["pos"][0] + B["pos"][0]) / 2
        z = (A["pos"][2] + B["pos"][2]) / 2
        a_left = A["pos"][0] <= B["pos"][0]
        if not a_left and it["type"] != "walk_together":
            ra, rb = -abs(ra), abs(rb)  # mirror so the pair still faces each other
        if a_left:
            A["pos"], B["pos"] = [cx - d / 2, A["pos"][1], z], [cx + d / 2, B["pos"][1], z]
        else:
            A["pos"], B["pos"] = [cx + d / 2, A["pos"][1], z], [cx - d / 2, B["pos"][1], z]
        for x in (A, B):
            x.pop("to", None)
            x.pop("path", None)
        A["rotY"], B["rotY"] = round(ra, 3), round(rb, 3)
        if an_a:
            A["anim"], A["animStart"] = an_a, round(t0, 3)
        if an_b:
            B["anim"], B["animStart"] = an_b, round(t0 + (0.2 if it["type"] in ("push", "give") else 0.0), 3)
        B["flip"] = flip_b
        A["lookAt"], B["lookAt"] = B["id"], A["id"]
        for X, Y, rc, left in ((A, B, reach_a, a_left), (B, A, reach_b, not a_left)):
            if rc:
                point, hand = rc
                if hand == "inner":
                    hand = "R" if left else "L"
                X["reach"] = {"to": Y["id"], "point": point, "hand": hand}
        if it["type"] == "give":
            prop = it.get("prop", "cup")
            A["prop"], B["prop"] = prop, prop
            A["propUntil"] = B["propFrom"] = round(t0 + 0.55, 3)
        if it["type"] in ("walk_together", "fly_together"):
            dz = 3.0 if it["type"] == "walk_together" else 0.0
            dy = 3.5 if it["type"] == "fly_together" else 0.0
            for x in (A, B):
                q = x["pos"]
                x["path"] = {"from": [round(q[0], 3), q[1], round(q[2] - dz, 3)], "to": [round(q[0], 3), q[1] + dy, round(q[2], 3)],
                             "start": round(t0, 3), "end": round(max(t0 + 1.0, be), 3), "ease": "inout"}
        if it["type"] == "laugh_at":
            B["expression"] = "sad"
            A["expression"] = "happy"
        if it["type"] == "push":
            B["expression"] = "shocked"
        A["_pair"] = B["_pair"] = True

    def stage_fight(self, v: dict, it: dict, out: list[dict], bs: float, be: float) -> None:
        """Choreographed combat between two (or three) characters, in profile so the action reads:
        exact distances so fists land on bodies (not inside them), one-shot anims timed to the impact,
        knockback, impact FX + camera shake + foley on the hit frame.
          grab       A grabs B's arm (hand contact on the arm)
          strike/kick A hits B: B recoils and is knocked back
          dodge      A swings, B ducks under it
          roll_under B lunges, A rolls past underneath
          misdirect  A swings at B, B ducks, the blow lands on C (B's own ally)
          sidestep   A lunges, B steps aside and A stumbles past
          charge     A runs in from far and strikes B on the "hit" word (B's held prop breaks)
          standoff   A and B square up at distance, fighting stances"""
        kind = it["type"]
        get = lambda i: next((a for a in out if a["id"] == i), None)  # noqa: E731
        A, B, Cc = get(it.get("a")), get(it.get("b")), get(it.get("c")) if it.get("c") else None
        if not A or not B or A is B:
            return
        if kind == "misdirect" and not Cc:
            kind = "dodge"  # no third body to take the blow: B simply ducks it
        t0 = float(it.get("_t", bs + 0.15))
        imp = float(it.get("_hit", t0 + (1.3 if kind == "charge" else 0.45)))
        imp = max(imp, bs + 0.55, t0 + (0.7 if kind == "charge" else 0.3))  # the wind-up must fit inside the shot
        cx = (A["pos"][0] + B["pos"][0]) / 2
        z = (A["pos"][2] + B["pos"][2]) / 2
        sg = 1 if A["pos"][0] <= B["pos"][0] else -1  # direction A -> B along x
        for X in (A, B, Cc):
            if X:
                X.pop("to", None)
                X.pop("path", None)
                X["_pair"] = True

        def put(X, x, dz=0.0):
            X["pos"] = [round(x, 3), X["pos"][1], round(z + dz, 3)]

        def face(X, toward):
            X["rotY"] = round(1.45 * (1 if toward > X["pos"][0] else -1), 3)

        def seq(X, *steps):
            X["anim"], X["animStart"] = steps[0][1], round(steps[0][0], 3)
            if len(steps) > 1:
                X["animTimeline"] = sorted(({"t": round(tt, 3), "anim": an} for tt, an in steps), key=lambda e: e["t"])

        def slide(X, dx, dz, t_a, t_b, ease="out"):
            q = X["pos"]
            X["path"] = {"from": list(q), "to": [round(q[0] + dx, 3), q[1], round(q[2] + dz, 3)],
                         "start": round(t_a, 3), "end": round(t_b, 3), "ease": ease}

        def hit_fx(victim, big=False):
            fx = v.setdefault("fx", [])
            v["fx"] = fx = list(fx)
            fx.append({"type": "burst", "arg": victim["id"], "_t": imp, "_dur": 0.5})
            fx.append({"type": "shake", "_t": imp, "_dur": 0.4 if big else 0.25})
            if big:
                fx.append({"type": "shockwave", "arg": victim["id"], "_t": imp, "_dur": 0.7})
            self.sfx.append({"file": "punch.wav" if not big else "impact.wav", "t": round(imp, 3),
                             "volume": SFX_VOL["punch" if not big else "impact"]})
            victim["exprTimeline"] = [{"t": round(imp, 3), "e": "shocked"}]

        def whoosh(t):
            self.sfx.append({"file": "whoosh.wav", "t": round(t, 3), "volume": SFX_VOL["whoosh"]})

        if kind == "grab":
            d = 1.6
            put(A, cx - sg * d / 2), put(B, cx + sg * d / 2)
            face(A, B["pos"][0]), face(B, A["pos"][0])
            seq(A, (t0, "grab"))
            if B["anim"] in ("idle", "run", "walk"):
                seq(B, (bs, "stance"))
            A["reach"] = {"to": B["id"], "point": "arm", "hand": "R"}
            whoosh(t0)
        elif kind in ("strike", "kick"):
            d = 1.85 if kind == "strike" else 1.95
            put(A, cx - sg * d / 2), put(B, cx + sg * d / 2)
            face(A, B["pos"][0]), face(B, A["pos"][0])
            seq(A, (bs, "stance"), (imp - 0.3, "strike" if kind == "strike" else "kick"))
            seq(B, (bs, "stance"), (imp, "hit"))
            slide(B, sg * 1.3, 0, imp, imp + 0.35)
            hit_fx(B)
        elif kind == "dodge":
            d = 1.8
            put(A, cx - sg * d / 2), put(B, cx + sg * d / 2)
            face(A, B["pos"][0]), face(B, A["pos"][0])
            seq(A, (bs, "stance"), (imp - 0.3, "strike"))
            seq(B, (bs, "stance"), (imp - 0.12, "duck"))
            whoosh(imp - 0.05)
        elif kind == "roll_under":
            # A rolls past B's lunge, in front of B (towards the camera), and ends up behind him
            put(B, cx + sg * 0.6, -0.3)
            put(A, cx - sg * 2.6, 0.9)
            face(B, A["pos"][0])
            A["rotY"] = round(sg * math.pi / 2, 3)
            seq(B, (bs, "stance"), (t0, "lunge"))
            seq(A, (bs, "stance"), (t0 + 0.12, "roll"), (t0 + 1.0, "stance"))
            slide(A, sg * 4.6, 0, t0 + 0.12, t0 + 0.95, "inout")
            whoosh(t0 + 0.12)
        elif kind == "misdirect" and Cc:
            # A and C close in on B from both sides; B ducks; A's swing lands on C
            put(B, cx, 0.2)
            put(A, cx - sg * 2.0)
            put(Cc, cx + sg * 2.0)
            face(A, cx), face(Cc, cx), face(B, A["pos"][0])
            seq(A, (bs, "stance"), (imp - 0.3, "strike"))
            seq(Cc, (bs, "stance"), (imp - 0.45, "lunge"), (imp, "fall"))
            seq(B, (bs, "stance"), (imp - 0.2, "duck"))
            slide(A, sg * 0.45, 0, imp - 0.3, imp, "in")
            slide(Cc, -sg * 0.35, 0, imp - 0.45, imp, "in")
            slide(B, 0, 1.4, imp - 0.2, imp + 0.2)  # ducks out towards the camera
            hit_fx(Cc)
            Cc["exprTimeline"] = [{"t": round(imp, 3), "e": "shocked"}]
        elif kind == "sidestep":
            d = 2.4
            put(A, cx - sg * d / 2), put(B, cx + sg * d / 2)
            face(A, B["pos"][0]), face(B, A["pos"][0])
            seq(A, (bs, "stance"), (imp - 0.25, "lunge"))
            seq(B, (bs, "stance"))
            slide(A, sg * 1.6, -0.2, imp - 0.25, imp + 0.35)
            slide(B, sg * 0.3, 1.5, imp - 0.12, imp + 0.12)  # B steps out of the line
            whoosh(imp - 0.1)
        elif kind == "charge":
            # A sprints in from far and strikes B exactly on the impact word
            put(B, cx + sg * 1.2)
            face(B, cx - sg * 10)
            end_x = B["pos"][0] - sg * 1.85
            A["pos"] = [round(end_x - sg * 8.5, 3), A["pos"][1], round(z, 3)]
            face(A, B["pos"][0])
            run_end = max(t0 + 0.4, imp - 0.3)
            A["path"] = {"from": list(A["pos"]), "to": [round(end_x, 3), A["pos"][1], round(z, 3)],
                         "start": round(t0, 3), "end": round(run_end, 3), "ease": "in"}
            A["to"] = [round(end_x, 3), A["pos"][1], round(z, 3)]
            seq(A, (bs, "stance"), (t0, "run"), (run_end, "strike"))
            seq(B, (bs, "stance"), (imp, "hit"))
            slide(B, sg * 1.1, 0, imp, imp + 0.35)
            if B.get("prop", "none") != "none":
                B["propUntil"] = round(imp, 3)
                v["fx"] = list(v.get("fx", [])) + [{"type": "explosion", "arg": B["id"], "_t": imp, "_dur": 1.0}]
            hit_fx(B, big=True)
        elif kind == "standoff":
            d = 4.6
            put(A, cx - sg * d / 2), put(B, cx + sg * d / 2)
            face(A, B["pos"][0]), face(B, A["pos"][0])
            for X in (A, B):
                if X["anim"] in ("idle", "walk", "run"):
                    seq(X, (bs, "stance"))
        A["lookAt"], B["lookAt"] = B["id"], A["id"]
        if Cc:
            Cc["lookAt"] = B["id"]

    # ---------------- walkable space: characters never walk through walls / furniture
    # bounds (x0, x1, z0, z1) in set coordinates; obstacles = rectangles (x0, z0, x1, z1)
    ENV_BOUNDS = {
        "town_square": (-11, 11, -3.4, 9), "suburban_street": (-30, 30, -2.9, 12), "water_tower": (-4.2, 4.2, 2.0, 4.9),
        "school_hallway": (-4.2, 4.2, -55, 5), "park_tree": (-20, 20, -2.6, 10), "storm_sky": (-25, 25, -8.2, 6),
        "bedroom": (-12, 12, -3.9, 10), "classroom": (-12, 12, -3.6, 10), "beach": (-20, 20, -4, 10), "underwater": (-20, 20, -6, 10),
        "forest": (-20, 20, -3, 10), "cliff": (-30, 30, -3.9, 10), "museum": (-20, 20, -3.4, 10), "frozen_lake": (-20, 20, -20, 10),
        "rooftop": (-14, 14, -13, 7), "stage": (-11, 11, -8.4, 2.6),
    }
    ENV_OBSTACLES = {
        "bedroom": [(-7.6, -4.5, -2.8, 1.3), (3.8, -4.2, 8.2, -1.9)],
        "town_square": [(-3, -9.5, 3, -3.6), (-12.5, -7, -9, -3.7), (9, -7, 12.5, -3.7)],
        "park_tree": [(-4.4, -5.6, -2.4, -3.4), (4.6, -12.5, 13.4, -3.6)],
        "school_hallway": [(-5.2, -10.4, -3.9, -7.6), (3.9, -6.7, 5.2, -5.3)],
    }

    def set_bounds(self, env: str):
        spec = self.sets.get(env)
        if spec:
            bx = spec.get("bounds", {})
            sx, sz = (spec.get("stage") or [0, 0])[:2]
            return (bx.get("x", [sx - 22, sx + 22]) + bx.get("z", [sz - 9, sz + 10])), self.custom_obstacles(spec)
        return self.ENV_BOUNDS.get(env, (-25, 25, -10, 10)), self.ENV_OBSTACLES.get(env, [])

    def walkable_decks(self, env: str) -> list:
        """Footprints of walkable surfaces (bridge planks, docks, stages): people may stand there even
        when it is over water or another obstacle."""
        out = []
        for e in (self.sets.get(env) or {}).get("elements", []):
            if not e.get("walkable") or not e.get("size"):
                continue
            at = e.get("at") or [0, 0]
            x, z = (at[0], at[-1]) if len(at) in (2, 3) else (0, 0)
            w, dd = e["size"][0], e["size"][-1]
            out.append((x - w / 2, z - dd / 2 - 0.05, x + w / 2, z + dd / 2 + 0.05))
        return out

    @staticmethod
    def custom_obstacles(spec: dict) -> list:
        """Rough footprints of a custom set's solid elements."""
        out = []
        for e in spec.get("elements", []):
            if e.get("walkable"):
                continue  # e.g. the pool they splash into, a stage they stand on
            k, at = e.get("kind"), e.get("at") or [0, 0]
            x, z = (at[0], at[-1]) if len(at) in (2, 3) else (0, 0)
            sc = e.get("scale", 1)
            if k in ("house",):
                out.append((x - 3.6 * sc, z - 3.4 * sc, x + 3.6 * sc, z + 3.4 * sc))
            elif k in ("building", "box", "pool", "water", "river", "stall", "car") and e.get("size"):
                w, dd = e["size"][0], e["size"][-1]
                out.append((x - w / 2, z - dd / 2, x + w / 2, z + dd / 2))
            elif k in ("tree", "rock", "statue", "campfire", "tent", "cylinder"):
                r = 0.8 * sc
                out.append((x - r, z - r, x + r, z + r))
            elif k in ("water_tower",):
                out.append((x - 5.6, z - 5.6, x + 5.6, z + 5.6))
            elif k in ("pond",) or (k == "water" and e.get("radius")):
                r = e.get("radius", 5)
                out.append((x - r, z - r, x + r, z + r))
            elif k == "wall" and e.get("to"):
                b = e["to"]
                th = e.get("width", 0.5) / 2 + 0.2
                out.append((min(x, b[0]) - th, min(z, b[-1]) - th, max(x, b[0]) + th, max(z, b[-1]) + th))
        return out

    def constrain(self, env: str, out: list[dict]) -> None:
        """Keep every character inside the walkable space and out of obstacles (positions and path
        ends); an exit that would hit a corridor wall becomes walking away down the corridor; two
        unrelated characters never overlap."""
        (x0, x1, z0, z1), obst = self.set_bounds(env)
        decks = self.walkable_decks(env)

        def fix(q):
            if q is None:
                return q
            x, y, z = q
            if y > 2.5:  # in the air (a flying sleigh, a hero over the rooftops): no ground bounds or obstacles
                return [round(x, 3), y, round(z, 3)]
            x, z = min(max(x, x0), x1), min(max(z, z0), z1)
            if any(ax <= x <= bx and az <= z <= bz for (ax, az, bx, bz) in decks):
                return [round(x, 3), y, round(z, 3)]  # standing on a bridge / dock / stage over an obstacle
            for (ax, az, bx, bz) in obst:
                m = 0.55
                if ax - m < x < bx + m and az - m < z < bz + m:
                    # push out through the nearest side
                    cands = [(x - (ax - m), (ax - m, z)), ((bx + m) - x, (bx + m, z)), (z - (az - m), (x, az - m)), ((bz + m) - z, (x, bz + m))]
                    _, (x, z) = min(cands, key=lambda c: c[0])
            return [round(x, 3), y, round(z, 3)]

        for a in out:
            if a.pop("_climb", False) or a.get("move") in ("climb_up", "climb_down"):
                a.pop("_exit", None)
                continue
            wants = a.get("to") or (a.get("path") or {}).get("to")
            leaving = a.pop("_exit", False)
            if leaving and wants and not (z0 < -15 and not (x0 <= wants[0] <= x1)):
                # walking off the set: only the start is kept on stage; the destination stays off-stage
                a["pos"] = fix(a["pos"])
                if a.get("path"):
                    a["path"]["from"] = fix(a["path"]["from"])
                continue
            if leaving and wants and not (x0 <= wants[0] <= x1) and z0 < -15:
                # corridor: walk away down it instead of into the lockers
                q = a["pos"]
                a["to"] = [q[0], q[1], max(z0 + 2, q[2] - 14)]
                a["rotY"] = round(math.pi, 3)
                if a.get("path"):
                    a["path"]["to"] = list(a["to"])
            a["pos"] = fix(a["pos"])
            if a.get("to"):
                a["to"] = fix(a["to"])
            if a.get("path"):
                pth = a["path"]
                f, t_ = pth["from"], pth["to"]
                if f[1] < 4:  # drops from the sky keep their height; x/z still constrained
                    pth["from"] = fix(f)
                else:
                    ff = fix([f[0], 0, f[2]])
                    pth["from"] = [ff[0], f[1], ff[2]]
                pth["to"] = fix(t_)
        mains = [a for a in out if not a.get("extra")]
        MIN = 2.2  # an R6 body with arms is ~2.1 wide; pets are smaller (body radius relative to a person)

        def sep(a, b) -> float:
            if abs(a["pos"][1] - b["pos"][1]) > 1.2:
                return 0.0  # one is up on the other (a parrot on a shoulder) or on another level
            return MIN * (self.body_r(a) + self.body_r(b)) / 2

        def end_of(a):
            return (a.get("path") or {}).get("to") or a.get("to")

        def set_end(a, q):
            if a.get("to"):
                a["to"] = q
            if a.get("path"):
                a["path"]["to"] = q

        def at_time(a, k):  # position at fraction k of the moment (path timing approximated)
            e = end_of(a)
            if not e:
                return a["pos"]
            f = (a.get("path") or {}).get("from", a["pos"])
            return [f[0] + (e[0] - f[0]) * k, 0, f[2] + (e[2] - f[2]) * k]

        for i, a in enumerate(mains):
            for b in mains[i + 1:]:
                if a.get("_pair") and b.get("_pair"):
                    continue
                if a.get("_contact") or b.get("_contact"):
                    continue  # meant to be right beside / touching (sleigh passengers, a dog at the legs)
                dx = b["pos"][0] - a["pos"][0]
                dz = b["pos"][2] - a["pos"][2]
                dist = math.hypot(dx, dz)
                need = sep(a, b)
                if dist < need:
                    push = (need - dist) / 2 + 0.01
                    sgn = 1 if dx >= 0 else -1
                    a["pos"] = fix([a["pos"][0] - sgn * push, a["pos"][1], a["pos"][2]])
                    b["pos"] = fix([b["pos"][0] + sgn * push, b["pos"][1], b["pos"][2]])
                    if a.get("path"):
                        a["path"]["from"] = list(a["pos"])
                    if b.get("path"):
                        b["path"]["from"] = list(b["pos"])
                ea, eb = end_of(a), end_of(b)
                if ea and eb:  # two walkers must not finish on top of each other
                    ddx, ddz = eb[0] - ea[0], eb[2] - ea[2]
                    d2 = math.hypot(ddx, ddz)
                    if d2 < need:
                        sgn = 1 if (ddx if abs(ddx) > 1e-3 else dx) >= 0 else -1
                        set_end(b, [round(eb[0] + sgn * (need - d2 + 0.01), 3), eb[1], eb[2]])
                # and must not pass through each other on the way: step b aside (toward camera)
                worst = min(math.hypot(at_time(a, k / 8)[0] - at_time(b, k / 8)[0], at_time(a, k / 8)[2] - at_time(b, k / 8)[2]) for k in range(9))
                lim = 1.6 * need / MIN
                if worst < lim and (end_of(a) or end_of(b)) and not (a.get("_contact") or b.get("_contact")):
                    side = lim + 0.1 - worst
                    b["pos"] = [b["pos"][0], b["pos"][1], round(b["pos"][2] + side, 3)]
                    if b.get("path"):
                        b["path"]["from"] = [b["path"]["from"][0], b["path"]["from"][1], round(b["path"]["from"][2] + side, 3)]
                    e = end_of(b)
                    if e:
                        set_end(b, [e[0], e[1], round(e[2] + side, 3)])
        for a in out:
            a.pop("_pair", None)

    PROP_OFFSET = {"stairs": (-1.3, -0.3), "door": (2.2, -1.4), "bus": (5.5, -3.5), "bike": (1.6, 0.2), "ball": (1.2, 0.8), "books": (1.0, 0.4),
                   "dog": (1.4, 0.6), "cat": (-1.3, 0.6), "pumpkin": (1.3, 0.5), "gift": (1.1, 0.6), "trophy": (1.1, 0.4), "boat": (3.5, -3.0),
                   "tree": (3.0, -2.0), "bench": (2.4, -1.2), "sign": (-2.4, -1.0), "car": (2.4, -0.8), "crib": (0.0, -0.05), "curtains": (1.9, -1.1), "jar": (0.9, 0.4), "backpack": (0.8, 0.3),
                   "table": (2.0, -0.5), "cake": (1.1, 0.6), "boulder": (2.2, -0.6)}

    def place_props(self, v: dict, actors: list[dict], bs: float) -> list[dict]:
        out = []
        for pr in v.get("props", []):
            near = next((a for a in actors if a["id"] == pr.get("near")), actors[0] if actors else None)
            q = near.get("to", near["pos"]) if near else [0.0, 0.0, 0.0]
            dx, dz = self.PROP_OFFSET.get(pr["type"], (1.5, 0.0))
            if "offset" in pr:
                dx, dz = pr["offset"][0], pr["offset"][-1]
            pos = list(pr["at"]) if "at" in pr else [round(q[0] + dx, 3), 0.0, round(q[2] + dz, 3)]
            if len(pos) == 2:
                pos = [pos[0], 0.0, pos[1]]
            item = {"type": pr["type"], "pos": pos, "rotY": pr.get("rotY", 0.0), "scale": pr.get("scale", 1.0)}
            burn = pr.get("_burn")
            if burn is None and pr.get("burn"):
                burn = bs + 0.3
            if burn is not None:
                item["burnAt"] = round(burn, 3)
            if pr.get("warm"):
                item["warm"] = True
            if pr["type"] == "crib" and near and (near.get("scale") or 1) < 0.8:
                near["pos"] = [near["pos"][0], 0.85, near["pos"][2]]  # the baby stands in the crib
                if "to" in near:
                    near["to"] = [near["to"][0], 0.85, near["to"][2]]
            out.append(item)
        return out

    def auto_sfx(self, name: str, t: float, v: dict) -> None:
        listed = [s if isinstance(s, str) else s["name"] for s in v.get("sfx", [])]
        if name not in listed:
            self.sfx.append({"file": f"{name}.wav", "t": round(t, 3), "volume": SFX_VOL.get(name, 0.4)})

    def auto_fx(self) -> None:
        """Visual punctuation that follows the sound design: impacts get a shockwave, magic chimes a
        sparkle burst, cheers float hearts, and any narration line with "love" sends up hearts.
        (Camera shake, flashes and heartbeat pulses are derived from the same SFX cues at render time.)"""
        def shot_at(t: float):
            return next((s for s in self.shots if s["start"] <= t < s["end"]), None)

        def anchor_of(s: dict, y: float) -> list[float]:
            main = [a for a in s["actors"] if not a.get("extra")] or s["actors"]
            if not main:
                f = s["camera"]["focus"]
                return [f[0], y, f[2]]
            a = main[0]
            p = a.get("to", a["pos"])
            return [round(p[0], 3), y, round(p[2], 3)]

        def add(kind: str, t: float, dur: float, y: float, color: str | None = None) -> None:
            s = shot_at(t)
            if not s:
                return
            busy = [f for f in s["fx"] if f["type"] in ("orbs", "sparkles", "burst", "hearts") and f["start"] <= t + 0.3 and f.get("end", s["end"]) >= t]
            if kind in ("burst", "hearts") and busy:
                return
            item = {"type": kind, "start": round(t, 3), "end": round(t + dur, 3), "from": anchor_of(s, y)}
            if color:
                item["color"] = color
            for sh in self.shots:  # carry it across a cut so it is never chopped mid-way
                if sh["start"] < t + dur and sh["end"] > t:
                    sh["fx"].append(dict(item, **({"from": anchor_of(sh, y)} if sh is not s else {})))

        for x in self.sfx:
            kind = x["file"].rsplit(".", 1)[0]
            if kind == "impact":
                add("shockwave", x["t"], 0.9, 0.0, "#FFFFFF")
            elif kind == "magic_chime":
                add("burst", x["t"], 1.4, 3.55 if self.show_tags else 2.7, "#FFE66D")  # on the tag, or at head height
            elif kind == "crowd_cheer":
                add("hearts", x["t"], 3.0, 2.9, "#FF5A8A")
        for w in self.words:
            if clean(w["text"]) in ("love", "loved", "loves"):
                sh = shot_at(w["start"])
                sad = sh and (sh["sky"]["emotion"] in ("crying", "frowning") or any(
                    a.get("expression") in ("sad", "crying", "angry") for a in sh["actors"] if not a.get("extra")))
                if not sad:  # never float cartoon hearts over a heartbreaking line
                    add("hearts", w["start"], 2.4, 2.9, "#FF5A8A")

    TIME_SKIP = re.compile(r"\b(later|next (morning|day|night|week)|that night|by (morning|spring|summer|winter|fall)|one day|the next day|"
                           r"weeks later|months later|years later)\b", re.I)
    TIME_SOFT = re.compile(r"\b(every (night|morning|day)|now,|after that)\b", re.I)  # only at an act change
    FLASHBACK = re.compile(r"\b(ago|once before|long before|back then|used to|years earlier|when (i|he|she) was)\b", re.I)

    def assign_transitions(self) -> None:
        """Decide how each shot begins (measured in the references: long continuous moving takes that
        follow the action, hard cuts for rhythm, occasional dips for time jumps).
          same set, a new moment (next sentence/action)  -> pan: the camera glides on to it, no cut
          same set, another angle of the same moment     -> alternate cut / pan for rhythm
          dialogue turn (a bubble starts)                -> cut (shot / reverse shot)
          new set + flashback words                      -> dip to white
          new set + time-jump words                      -> dip to black
          new set + an arrival / big reveal              -> crash zoom
          new set while someone runs / flies / dodges    -> whip pan
          any other change of set -> a SCENE transition where camera and world work together:
            outdoors -> outdoors (time passes / new act)  -> sky: tilt up into the shared sky (Sun/Moon
                                                             face carries over), tilt down onto the new place
            indoors  -> indoors                           -> floor: the same through the floor
            otherwise / short shots                       -> pass: an object of the outgoing set (trunk,
                                                             lamp post, wall edge, rock…) wipes the lens
            consecutive scene transitions alternate so they never repeat back to back
          inside the 0-5 s hook                          -> hard cuts only (fast hook rhythm)"""
        pans_row = 0
        last_scene = None

        def indoor(s: dict) -> bool:
            spec = self.sets.get(s["env"])
            if spec:
                return bool(spec.get("interior")) or spec.get("sky") == "none" or (spec.get("base") in INDOOR)
            return s["env"] in INDOOR

        def scene_tr(pr: dict, sh: dict) -> str:
            nonlocal last_scene
            long_enough = pr["end"] - pr["start"] >= 0.9 and sh["end"] - sh["start"] >= 0.9
            a, b = indoor(pr), indoor(sh)
            if not long_enough:
                tr = "pass" if min(pr["end"] - pr["start"], sh["end"] - sh["start"]) >= 0.45 else "cut"
            elif not a and not b:
                tr = "sky" if (sh["lighting"] != pr["lighting"] or sh["act"] != pr["act"] or last_scene != "sky") else "pass"
            elif a and b:
                tr = "floor" if (sh["act"] != pr["act"] or last_scene != "floor") else "pass"
            else:
                tr = "pass"  # through a doorway / wall edge between inside and outside
            if tr == last_scene and tr in ("sky", "floor") and long_enough:
                tr = "pass"
            if tr != "cut":
                last_scene = tr
            return tr

        for k, sh in enumerate(self.shots):
            if k == 0:
                sh["transition"] = "cut"
                continue
            pr = self.shots[k - 1]
            text = sh.get("text", "")
            first_of_moment = bool(text)
            bubble_start = any(u["type"] == "bubble" and abs(u["start"] - sh["start"]) < 0.6 for u in sh["ui"])
            arrival = any(f["type"] in ("portal", "shockwave", "explosion") and 0 <= f["start"] - sh["start"] < 1.2 for f in sh["fx"]) or \
                any(a.get("path") and a["path"]["from"][1] > 5 for a in sh["actors"])
            if sh["start"] < HOOK_WINDOW + 0.3:
                tr = "cut"
            elif sh.get("_stage_reset") and sh["env"] == pr["env"] and sh["lighting"] == pr["lighting"]:
                # same place, another time (the same person at another age): never pan across it
                tr = "dip_white" if self.FLASHBACK.search(text) else "cut"
            elif sh["env"] != pr["env"] or sh["lighting"] != pr["lighting"]:
                if self.FLASHBACK.search(text):
                    tr = "dip_white"
                elif self.TIME_SKIP.search(text) or (self.TIME_SOFT.search(text) and sh["act"] != pr["act"]):
                    # time passing reads best in the sky (day -> night) when both places have one
                    tr = "sky" if not indoor(pr) and not indoor(sh) and pr["end"] - pr["start"] >= 0.9 else "dip_black"
                elif arrival:
                    tr = "zoom"
                elif any(a["anim"] in ("run", "fly", "dodge", "roll") for a in pr["actors"] + sh["actors"] if not a.get("extra")):
                    tr = "whip"  # motion carries across the change of place
                else:
                    tr = scene_tr(pr, sh)
            elif bubble_start:
                tr = "cut"
            elif first_of_moment and math.hypot(sh["camera"]["focus"][0] - pr["camera"]["focus"][0], sh["camera"]["focus"][2] - pr["camera"]["focus"][2]) > 1.2:
                tr = "pan"  # a new subject in the same place: glide over to them (they were already standing there)
            elif first_of_moment:
                tr = "pan" if pans_row < 2 else "cut"
            else:
                tr = "pan" if (k % 2 == 0 and pans_row < 1 and sh["end"] - sh["start"] > 1.2) else "cut"
            pans_row = pans_row + 1 if tr == "pan" else 0
            authored = sh.pop("_tr", None)
            if not authored and tr in ("sky", "floor", "pass") and self.story.get("scene_transitions") == "cut":
                tr = "cut"  # the story asked for clean cuts between places (no tilt / wipe through sky, floor or a wall)
            sh["transition"] = authored or tr  # an authored "transition" on the beat wins

    def enforce_hook(self) -> None:
        """Hard guarantee: first cut < 3.5s and >= 2 cuts in the first 5s (split shots if a beat ran long)."""
        def cuts_before(t):
            return [s["start"] for s in self.shots[1:] if s["start"] < t]

        guard = 0
        while (len(cuts_before(HOOK_WINDOW)) < 2 or not cuts_before(3.5)) and guard < 6:
            guard += 1
            i = max(range(len(self.shots)), key=lambda k: (self.shots[k]["end"] - self.shots[k]["start"]) if self.shots[k]["start"] < 3.4 else -1)
            s = self.shots[i]
            mid = round((s["start"] + s["end"]) / 2, 3)
            b = {**s, "id": s["id"] + "b", "start": mid, "camera": dict(s["camera"]), "text": "", "fx": list(s["fx"]), "ui": list(s["ui"])}
            alt = [c for c in ("low_angle_hero", "medium_two", "side_tracking", "wide_establishing") if c != s["camera"]["preset"]]
            b["camera"]["preset"] = alt[0] if s["actors"] else ("side_tracking" if s["camera"]["preset"] != "side_tracking" else "wide_establishing")
            b["camera"]["seed"] = s["camera"]["seed"] + 100
            if b["camera"].get("at") and b["camera"].get("aim"):  # an authored camera: the second half moves in (never the same frame)
                b["camera"]["at"] = [round(p_ + (q_ - p_) * 0.35, 3) for p_, q_ in zip(b["camera"]["at"], b["camera"]["aim"])]
            s["end"] = mid
            self.shots.insert(i + 1, b)

    def assemble(self, act_start: dict[int, float]) -> dict:
        dur = self.duration
        frames = int(round(dur * C.FPS))
        # captions: one lower-case word at a time, held until the next word (max 0.4s into a pause)
        caps = []
        emph_names = {c["name"].lower() for c in self.story["characters"]}
        for i, w in enumerate(self.words):
            txt = re.sub(r"^[^\w']+|[^\w'%]+$", "", w["text"]).lower()
            if not txt:
                continue
            nxt = self.words[i + 1]["start"] if i + 1 < len(self.words) else w["end"] + 0.6
            end = min(nxt, max(w["end"] + 0.4, w["start"] + 0.08))  # hold briefly, never past the next word
            emph = bool(re.search(r"\d", txt)) or txt in emph_names or w["text"].isupper() and len(txt) > 1
            caps.append({"start": round(w["start"], 3), "end": round(max(end, w["start"] + 0.001), 3),
                         "words": [{"text": txt, "start": round(w["start"], 3), "end": round(w["end"], 3), "emph": emph}]})
        # speech intervals for ducking
        speech = []
        for w in self.words:
            if speech and w["start"] - speech[-1][1] < 0.35:
                speech[-1][1] = w["end"]
            else:
                speech.append([w["start"], w["end"]])
        speech = [[round(a, 3), round(b, 3)] for a, b in speech]
        # BGM beds: warm (acts 1-2) -> tension (act 3) -> melancholic swell (acts 4-5)
        a3, a4 = act_start.get(3, dur), act_start.get(4, dur)
        bgm = [
            {"file": "bgm_warm.wav", "start": 0.0, "end": round(min(dur, a3 + 0.7), 3), "volume": 1.0},
            {"file": "bgm_tension.wav", "start": round(max(0, a3 - 0.7), 3), "end": round(min(dur, a4 + 0.7), 3), "volume": 0.9},
            {"file": "bgm_sad.wav", "start": round(max(0, a4 - 0.7), 3), "end": round(dur, 3), "volume": 1.0},
        ]
        bgm = [b for b in bgm if b["end"] - b["start"] > 1.0]
        for a, b in self.rain_spans:
            bgm.append({"file": "rain_thunder.wav", "start": round(max(0, a - 0.3), 3), "end": round(min(dur, b + 0.3), 3), "volume": 1.1})
        # every cut gets an audible/visible cue: shots with no UI and no SFX get a soft whoosh on the cut
        for k, s in enumerate(self.shots):
            if (k > 0 and s["ui"]) or s.get("transition") in ("pan", "dip_black", "dip_white"):  # the opening shot needs its cue too
                continue
            if not any(s["start"] - 0.25 <= x["t"] < s["end"] for x in self.sfx):
                self.sfx.append({"file": "whoosh.wav", "t": round(max(0.0, s["start"] - 0.12), 3), "volume": WHOOSH_CUT_VOL})
        sfx = sorted((s for s in self.sfx if 0 <= s["t"] < dur), key=lambda s: s["t"])
        chars = list(self.chars.values()) + list(self.npcs.values())
        for c in chars:
            c.pop("role", None)
            c.setdefault("scale", 1)
        return {
            "meta": {"title": self.story.get("title", "short"), "fps": C.FPS, "width": C.WIDTH, "height": C.HEIGHT,
                     "durationSec": round(dur, 3), "durationInFrames": frames},
            "audio": {"dir": "run", "voice": "voice.mp3", "voiceVolume": 1.0, "bgm": bgm,
                      "bed": {"file": "bgm_bed.wav", "volume": 1.0}, "duckedVolume": BGM_DUCKED,
                      "openVolume": BGM_OPEN, "speech": speech, "sfx": sfx},
            "captionStyle": C.CAPTION_STYLE,
            "characters": chars,
            "captions": caps,
            "shots": self.shots,
            "sets": self.sets,
            "expressions": {**C.user_expressions(), **(self.story.get("expressions") or {})},
        }


def summarize(sb: dict) -> str:
    L = ["# Storyboard", "", f"- duration: {sb['meta']['durationSec']}s @ {sb['meta']['fps']}fps ({sb['meta']['durationInFrames']} frames)",
         f"- shots: {len(sb['shots'])}  | sfx cues: {len(sb['audio']['sfx'])}  | bgm beds: {len(sb['audio']['bgm'])}", "",
         "| # | start | len | act | env | light | sky | camera | actors (anim/expr) | ui / fx | narration |", "|---|---|---|---|---|---|---|---|---|---|---|"]
    for i, s in enumerate(sb["shots"], 1):
        act = ", ".join(f"{a['id']}:{a['anim']}/{a['expression']}" for a in s["actors"][:4]) + (" …" if len(s["actors"]) > 4 else "")
        extra = ", ".join([u["type"] + ":" + (u.get("text") or u.get("mode", ""))[:18] for u in s["ui"]] + [f["type"] for f in s["fx"]])
        L.append(f"| {i} | {s['start']:.2f} | {s['end'] - s['start']:.2f} | {s['act']} | {s['env']} | {s['lighting']} | {s['sky']['body']}:{s['sky']['emotion']} "
                 f"| {s['camera']['preset']} | {act} | {extra} | {s['text'][:60]} |")
    return "\n".join(L) + "\n"


def main() -> int:
    C.utf8_stdout()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workdir", required=True, type=Path)
    a = ap.parse_args()
    wd = a.workdir.resolve()
    story = C.load_json(wd / "story.json")
    if not story.get("approved"):
        print("[storyboard] BLOCKED: story.json is not approved (Stage 2 gate).", file=sys.stderr)
        return 2
    ts = C.load_json(wd / "timestamps.json")
    story_x, ts_x = scene_director.expand(story, ts)  # per-sentence moments + script-to-action staging
    planner = Planner(story_x, ts_x)
    sb = planner.plan()
    C.save_json(wd / "storyboard.json", sb)
    if planner.replays_dropped:
        print(f"[storyboard] continuity: kept {len(planner.replays_dropped)} repeated entrance(s) from replaying: "
              + "; ".join(planner.replays_dropped[:4]))
    if planner.drama_marks:
        print(f"[storyboard] drama: {len(planner.drama_marks)} dramatic moment(s): "
              + "; ".join(f"{m['kind']} @{m['t']}s ({m['how']}: {m['text']})" for m in planner.drama_marks))
    if planner.stage_moves:
        print(f"[storyboard] shared stage: {len(planner.stage_moves)} newcomer group(s) given their own mark: "
              + "; ".join(planner.stage_moves[:4]))
    (wd / "storyboard_summary.md").write_text(summarize(sb), encoding="utf-8")
    shots = sb["shots"]
    lens = [s["end"] - s["start"] for s in shots]
    cuts5 = [s["start"] for s in shots[1:] if s["start"] < 5]
    print(f"[storyboard] {len(shots)} shots, median {sorted(lens)[len(lens) // 2]:.2f}s, max {max(lens):.2f}s, "
          f"first cut {shots[1]['start']:.2f}s, cuts in first 5s: {len(cuts5)}")
    print(f"[storyboard] -> {wd / 'storyboard.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
