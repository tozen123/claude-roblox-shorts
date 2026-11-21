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

HOOK_WINDOW = 5.0
HOOK_MAX_SHOT = 1.7
MAX_SHOT = 2.8
MIN_SHOT = 0.75
SPACING = 1.9
ENV_Z = {"water_tower": 3.7, "school_hallway": 0.6, "bedroom": 1.2}
WHOOSH_CUT_VOL = 0.09  # soft cue on otherwise-silent cuts (was 0.16)
SFX_VOL = {"whoosh": 0.18, "magic_chime": 0.5, "pop": 0.4, "phone_buzz": 0.6, "text_ding": 0.5, "thunder": 0.75,
           "crowd_cheer": 0.45, "sad_sting": 0.5, "impact": 0.6, "heartbeat": 0.6}
BGM_OPEN, BGM_DUCKED = 0.5, 0.2


def clean(w: str) -> str:
    return re.sub(r"[^a-z0-9']", "", w.lower())


def npc(i: int) -> dict:
    r = random.Random(1000 + i)
    return {"id": f"npc{i}", "name": f"Townsperson {i + 1}", "skin": r.choice(C.SKIN), "shirt": r.choice(C.SHIRT), "pants": r.choice(C.PANTS),
            "hair": r.choice(C.HAIRC), "hairStyle": r.choice(["short", "long", "spiky", "bun", "cap"]), "scale": r.choice([0.92, 1.0, 1.0, 1.06])}


def lerp3(a, b, t):
    return [round(a[i] + (b[i] - a[i]) * t, 3) for i in range(3)]


class Planner:
    def __init__(self, story: dict, ts: dict):
        self.story, self.ts = story, ts
        self.words = ts["words"]
        self.duration = float(ts["duration"])
        self.chars = {c["id"]: dict(c) for c in story["characters"]}
        self.npcs: dict[str, dict] = {}
        self.shots: list[dict] = []
        self.sfx: list[dict] = []
        # floating number/word tags are a per-story choice: only worlds whose rule is a visible marker
        self.show_tags = bool(self.story.get("show_tags", False))
        self.rain_spans: list[list[float]] = []
        self.prev_cam = None
        self.cur_env = ""


    # ------------------------------------------------------------ helpers
    def ensure_char(self, cid: str) -> None:
        if cid in self.chars or cid in self.npcs:
            return
        m = re.match(r"npc(\d+)$", cid)
        if not m:
            raise SystemExit(f"[storyboard] unknown actor id {cid!r}")
        self.npcs[cid] = npc(int(m.group(1)))

    def anchor(self, beat: dict, token: str | None, default: float) -> float:
        if not token:
            return default
        t = clean(token)
        for w in self.words[beat["first_word"]: beat["first_word"] + beat["word_count"]]:
            if clean(w["text"]).startswith(t):
                return w["start"]
        return default

    # ------------------------------------------------------------ blocking
    def block(self, v: dict, env: str) -> tuple[list[dict], list[float]]:
        """Returns (actors with pos/to for the whole beat, focus point)."""
        z0 = ENV_Z.get(env, 0.0)
        main = v.get("actors", [])
        n = len(main)
        out = []
        for i, a in enumerate(main):
            self.ensure_char(a["id"])
            x = (i - (n - 1) / 2) * SPACING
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
            if mv == "enter_left":
                to, pos, rot = pos, [pos[0] - 7, pos[1], pos[2]], 1.25
            elif mv == "enter_right":
                to, pos, rot = pos, [pos[0] + 7, pos[1], pos[2]], -1.25
            elif mv == "exit_right":
                to, rot = [pos[0] + 8, pos[1], pos[2]], 1.25
            elif mv == "exit_left":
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
            elif mv == "retreat":
                to, rot = [pos[0], pos[1], pos[2] - 7], math.pi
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

        # focus = centroid of the principal actors (mid-path if they move)
        if out:
            pts = [lerp3(a["pos"], a.get("to", a["pos"]), 0.5) for a in out]
            fx = sum(p[0] for p in pts) / len(pts)
            fy = sum(p[1] for p in pts) / len(pts)
            fz = sum(p[2] for p in pts) / len(pts)
            if all(a["anim"] == "sit" for a in out):
                fy -= 0.7
            if all(a["anim"] == "float" for a in out):
                fy += 0.85
            focus = [round(fx, 3), round(fy, 3), round(fz, 3)]
        else:
            focus = [0.0, 0.0, z0]

        # background crowd
        k = int(v.get("crowd", 0))
        tags = v.get("crowd_tags")
        r = random.Random(len(self.shots) * 13 + k)
        for j in range(k):
            cid = f"npc{10 + j}"
            self.ensure_char(cid)
            back = 0.8 if not main else 2.8
            c = {"id": cid, "pos": [round((j - (k - 1) / 2) * 1.75, 3), 0.0, round(z0 - back - (j % 2) * 1.3, 3)],
                 "rotY": round(-0.1 * (j - (k - 1) / 2), 3), "anim": v.get("crowd_anim", "idle"),
                 "expression": v.get("crowd_expr", "happy"), "prop": "none", "flip": False, "extra": True}
            if tags and self.show_tags:
                c["tag"] = {"text": str(tags[j % len(tags)] if isinstance(tags, list) else r.randint(120, 9800)), "color": "#7CF9FF", "size": 0.8}
            out.append(c)
        return out, focus

    # ------------------------------------------------------------ camera
    def pick_camera(self, pool: list[str], k: int, n_main: int, n_total: int, act: int) -> str:
        cands = list(pool[k % len(pool):]) + list(pool[: k % len(pool)]) + C.ACT_CAMERAS[act]
        for c in cands:
            if c == "over_the_shoulder" and n_main < 2:
                continue
            if c == "tight_face" and n_total == 0:
                continue
            if c == "medium_two" and n_total == 0:
                continue
            if c != self.prev_cam:
                return c
        return "wide_establishing" if self.prev_cam != "wide_establishing" else "side_tracking"

    def camera_for(self, preset: str, actors: list[dict], n_main: int, focus: list[float], tight_i: int, frac: float,
                   speaker: str | None = None) -> dict:
        cam = {"preset": preset, "focus": focus, "yaw": 0.0, "zoom": 1.0, "seed": len(self.shots)}
        mains = actors[:n_main]
        spk = next((a for a in mains if a["id"] == speaker), None)
        if preset in ("tight_face", "low_angle_hero") and mains:
            a = spk or (mains[tight_i % len(mains)] if preset == "tight_face" else mains[0])
            p = lerp3(a["pos"], a.get("to", a["pos"]), frac)
            y = p[1] + (-0.75 if a["anim"] == "sit" else 0.9 if a["anim"] == "float" else 0.0)
            if preset == "tight_face" or len(mains) == 1:
                cam["focus"] = [p[0], round(y, 3), p[2]]
                cam["yaw"] = round(max(-1.1, min(1.1, a["rotY"] * 0.85)), 3) if abs(a["rotY"]) < 2 else round(a["rotY"], 3)
            else:
                cam["focus"] = [focus[0], round(y, 3), focus[2]]
            if a["anim"] == "lie":
                cam["preset"] = "vertigo_top_down"
                cam["zoom"] = 0.5
        elif preset == "over_the_shoulder" and len(mains) >= 2:
            cam["focus"] = lerp3(mains[1]["pos"], mains[1].get("to", mains[1]["pos"]), frac)
            cam["target"] = lerp3(mains[0]["pos"], mains[0].get("to", mains[0]["pos"]), frac)
        elif preset == "medium_two":
            xs = [a["pos"][0] for a in mains] or [0]
            cam["zoom"] = round(max(1.0, (max(xs) - min(xs) + 2.2) / 4.4), 3)
        elif preset == "wide_establishing":
            cam["zoom"] = round(min(1.45, 1.0 + 0.06 * max(0, len(actors) - 3)), 3)
        elif preset == "vertigo_top_down":
            cam["zoom"] = 1.6 if self.cur_env == "water_tower" else (1.0 if len(actors) > 2 else 0.8)
        # follow a moving principal actor (runs, exits, climbs) so it never leaves the frame
        movers = [a for a in mains if "to" in a and math.dist(a["pos"], a["to"]) > 0.3]
        if movers and cam["preset"] != "over_the_shoulder":
            m = spk if spk in movers else movers[0]
            cam["track"] = m["id"]
            if cam["preset"] != "tight_face":
                mid = lerp3(m["pos"], m["to"], 0.5)
                cam["focus"] = [mid[0], cam["focus"][1], mid[2]]
        return cam

    # ------------------------------------------------------------ main pass
    def plan(self) -> dict:
        beats_t = self.ts["beats"]
        sbeats = self.story["beats"]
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
            base = prev_v if act == prev_act else {}
            for key in ("env", "lighting", "sky"):
                v.setdefault(key, base.get(key, C.ACT_DEFAULTS[act][key]))
            if "actors" not in v and "crowd" not in v and base:
                v["actors"] = base.get("actors", [])
            prev_v, prev_act = v, act
            bs, be = starts[bi], ends[bi]
            env, lighting = v["env"], v["lighting"]
            self.cur_env = env
            sky = {"body": v.get("sky_body", "moon" if lighting == "night" else "sun"), "emotion": v["sky"]}
            actors, focus = self.block(v, env)
            n_main = len(v.get("actors", []))

            # ---- fx (absolute times)
            fx = []
            for f in v.get("fx", []):
                spec = {"type": f} if isinstance(f, str) and ":" not in f else f
                if isinstance(spec, str):
                    typ, arg = spec.split(":", 1)
                    spec = {"type": typ, "arg": arg}
                item = {"type": spec["type"], "start": round(self.anchor(tb, spec.get("on"), bs), 3), "end": round(be, 3)}
                if spec.get("color"):
                    item["color"] = spec["color"]
                arg = spec.get("arg", "")

                def head(cid: str) -> list[float]:
                    a = next((x for x in actors if x["id"] == cid), None)
                    if not a:
                        return [focus[0], 2.4, focus[2]]
                    p = a.get("to", a["pos"])
                    return [p[0], round(p[1] + (1.7 if a["anim"] == "sit" else 2.4), 3), p[2]]

                if item["type"] == "orbs":
                    src, _, dst = arg.partition(">")
                    item["from"], item["to"] = head(src), head(dst)
                    item["color"] = item.get("color", "#FFD23F")
                elif item["type"] in ("sparkles", "confetti", "hearts", "burst", "aura", "smoke", "shockwave"):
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
                t = self.anchor(tb, on, bs)
                if name == "whoosh":
                    t = max(0.0, bs - 0.14)
                self.sfx.append({"file": f"{name}.wav", "t": round(t, 3), "volume": SFX_VOL.get(name, 0.4)})
            if env_changed and "whoosh" not in listed and bs > 0.3:
                self.sfx.append({"file": "whoosh.wav", "t": round(bs - 0.14, 3), "volume": SFX_VOL["whoosh"]})

            # ---- split the beat into camera cuts on word boundaries
            d = be - bs
            limit = HOOK_MAX_SHOT if bs < HOOK_WINDOW else MAX_SHOT
            last_beat = bi == len(sbeats) - 1
            n = max(1, math.ceil(d / limit))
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
                preset = self.pick_camera(pool, j, n_main, len(actors), act)
                speaker = next((u["actor"] for u in ui if u["type"] == "bubble" and u["start"] < s1 and u["end"] > s0), None)
                cam = self.camera_for(preset, sub, n_main, focus, tight_i, (f0 + f1) / 2, speaker)
                if preset == "tight_face":
                    tight_i += 1
                self.prev_cam = cam["preset"]
                self.shots.append({
                    "id": f"b{bi + 1:02d}s{j + 1}", "start": round(s0, 3), "end": round(s1, 3), "act": act, "env": env, "lighting": lighting,
                    "sky": sky, "camera": cam, "actors": sub,
                    "fx": [f for f in fx if f["start"] < s1 and f["end"] > s0],
                    "ui": [], "text": sb["text"] if j == 0 else "",
                })
            if last_beat:
                self.shots[-1]["end"] = round(self.duration, 3)

        # distribute UI to every shot it overlaps
        for u in ui_all:
            for s in self.shots:
                if u["start"] < s["end"] and u["end"] > s["start"]:
                    s["ui"].append(u)

        self.enforce_hook()
        self.auto_fx()
        return self.assemble(act_start)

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
                add("hearts", w["start"], 2.4, 2.9, "#FF5A8A")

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
            if k == 0 or s["ui"]:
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
    sb = Planner(story, ts).plan()
    C.save_json(wd / "storyboard.json", sb)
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
