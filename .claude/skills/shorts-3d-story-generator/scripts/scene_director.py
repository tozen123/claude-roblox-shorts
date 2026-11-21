#!/usr/bin/env python3
"""Scene director: make every sentence SHOW what it says.

Runs before the storyboard planner (03). It
  1. splits each beat into moments — the writer's explicit `visual.moments` (each starts at an `on`
     word), else one per sentence (sentences under 0.8 s merge with a neighbour);
  2. keeps every fx/sfx/ui cue on the moment that contains its `on` word;
  3. reads each moment's sentence and stages it: subject + target, an action animation timed to the
     exact verb, hand effects (fire fists, ice hands, sparks), elemental fx (fireball, ice, zap, drain
     beam, explosion, portal), story props (car, crib, curtains, jar...; burning when the line says
     so), villain entrances (drop from the sky / portal), falls from the sky, and matching SFX.
Explicit writer choices always win: a moment's own `actors`/`fx` are kept; set `"auto": false` on a
beat or moment (or `"auto_actions": false` on the story) to turn inference off.

    expand(story, ts) -> (story', ts')   # same shape as the inputs, more (finer) beats
"""
from __future__ import annotations

import copy
import re

MIN_MOMENT = 0.8        # seconds; shorter auto moments merge with a neighbour
PERSISTENT_FX = {"rain", "lightning", "aura"}  # weather/auras span every moment of the beat


def clean(w: str) -> str:
    return re.sub(r"[^a-z0-9']", "", w.lower())


def _find(words: list[dict], token: str | None, lo: int = 0) -> int | None:
    if not token:
        return None
    t = clean(token.split()[0])  # the trigger is a single word; extra words are ignored
    for k in range(lo, len(words)):
        if t and clean(words[k]["text"]).startswith(t):
            return k
    return None


def _word_time(words: list[dict], pattern: str, default: float) -> float:
    rx = re.compile(pattern)
    for w in words:
        if rx.search(clean(w["text"])):
            return w["start"]
    return default


# ---------------------------------------------------------------- segmentation

def _segments(W: list[dict], moments: list[dict]) -> list[tuple[int, int, dict | None]]:
    if moments:
        cuts, ms = [0], [None]
        for m in moments:
            k = _find(W, m.get("on"), cuts[-1] + 1)
            if k is not None and k > cuts[-1]:
                cuts.append(k)
                ms.append(m)
            elif cuts[-1] == 0 and _find(W, m.get("on"), 0) == 0:
                ms[0] = m  # a moment on the first word overrides the beat's first moment
        cuts.append(len(W))
        return [(cuts[i], cuts[i + 1], ms[i]) for i in range(len(cuts) - 1)]
    cuts = [0] + [k + 1 for k, w in enumerate(W[:-1]) if re.search(r"[.!?][\"')]*$", w["text"])] + [len(W)]
    segs = [[cuts[i], cuts[i + 1]] for i in range(len(cuts) - 1)]
    dur = lambda s: W[s[1] - 1]["end"] - W[s[0]]["start"]  # noqa: E731
    changed = True
    while changed and len(segs) > 1:
        changed = False
        for i, s in enumerate(segs):
            if dur(s) < MIN_MOMENT:
                j = i + 1 if i + 1 < len(segs) else i - 1
                a, b = sorted((i, j))
                segs[a] = [segs[a][0], segs[b][1]]
                del segs[b]
                changed = True
                break
    return [(a, b, None) for a, b in segs]


# ---------------------------------------------------------------- inference

PROP_NOUNS = [("car", r"\bcars?\b|\btruck"), ("crib", r"\bcribs?\b|\bbab(y|ies)\b"), ("curtains", r"\bcurtains?\b"),
              ("jar", r"\bjar\b"), ("backpack", r"\bbackpack|\bbag\b"), ("table", r"\btable\b"), ("cake", r"\bcake\b|\bcandles?\b"),
              ("boulder", r"\b(rock|boulder)s?\b")]
BURN = r"catch(es)? fire|caught fire|on fire|burst into flames|\bburn(s|ed|ing)?\b|went up in flames"


def _villain_ids(story: dict) -> set[str]:
    return {c["id"] for c in story.get("characters", [])
            if re.search(r"villain|drain|monster|enemy|bad guy", f"{c.get('role', '')} {c.get('name', '')}", re.I)}


def _subject(text: str, story: dict, actors: list[dict], prev: str | None) -> tuple[str | None, bool]:
    """(subject id, plural): whichever comes first in the sentence — a character's name, 'I' (the
    narrator) or he/she/they (the previous subject). Names shared by several characters (two
    'Drainer's) resolve to one already in the shot."""
    # the subject lives in the moment's first real clause ("Mrs. Pell lifts her car... She's eighty.")
    clauses = [c for c in re.split(r"(?<=[.!?])\s+", text) if len(c.split()) >= 3]
    low = (clauses[0] if clauses else text).lower()
    chars = story.get("characters", [])
    present = [a["id"] for a in actors]
    cands: list[tuple[int, str | None, bool]] = []
    by_name: dict[str, list[str]] = {}
    for c in chars:
        by_name.setdefault(c["name"].lower(), []).append(c["id"])
    for nm, ids in by_name.items():
        m = re.search(rf"\b{re.escape(nm)}(s)?\b", low)
        if m:
            cid = next((i for i in ids if i in present), ids[0])
            cands.append((m.start(), cid, bool(m.group(1))))
    m = re.search(r"\bi\b", low)
    if m:
        cands.append((m.start(), story.get("narrator") or next((c["id"] for c in chars), None), False))
    m = re.search(r"\b(he|she|they)\b", low)
    if m and prev:
        cands.append((m.start(), prev, False))
    if cands:
        _, cid, plural = min(cands, key=lambda x: x[0])
        return cid, plural
    return (actors[0]["id"] if actors else None), False


def _ensure(actors: list[dict], aid: str) -> dict:
    a = next((x for x in actors if x["id"] == aid), None)
    if a is None:
        a = {"id": aid, "anim": "idle", "expression": "neutral"}
        actors.append(a)
    return a


def infer(text: str, W: list[dict], sv: dict, story: dict, prev_subject: str | None, start: float) -> str | None:
    """Stage one moment in place (sv = its visual). Returns the subject id for pronoun carry-over."""
    low = text.lower()
    actors = sv.setdefault("actors", [])
    explicit_actors = bool(sv.pop("_explicit_actors", False))
    subj, plural = _subject(text, story, actors, prev_subject)
    villains = _villain_ids(story)
    if subj and not explicit_actors:
        _ensure(actors, subj)
    others = [a["id"] for a in actors if a["id"] != subj and not a.get("extra")]
    target = others[0] if others else None
    fx, sfx, props = sv.setdefault("fx", []), sv.setdefault("sfx", []), sv.setdefault("props", [])
    cams: list[str] = []
    act: dict[str, dict] = {}

    def do(aid: str | None, **kw) -> None:
        if aid:
            act.setdefault(aid, {}).update({k: v for k, v in kw.items() if v is not None})

    T = lambda rx: _word_time(W, rx, start)  # noqa: E731
    # negated actions ("I can't fly", "never froze", "You can't drain...") are not staged
    low = re.sub(r"\b(can't|cannot|can not|couldn't|won't|don't|didn't|never|not|no longer)\s+(\w+\s+){0,2}?(\w+)",
                 lambda m: " " * len(m.group(0)), low)

    # --- villains arriving
    if re.search(r"\b(came|come|arrived?|appeared|showed up|attacked|landed|invaded)\b", low) and (subj in villains or re.search(r"villain|drainer|monster|enem", low)):
        vs = [a["id"] for a in actors if a["id"] in villains] or ([subj] if subj in villains else [])
        want = 2 if (plural or re.search(r"villains|drainers|monsters|enemies|\bthey\b", low)) else 1
        for v in sorted(villains):
            if len(vs) >= want:
                break
            if v not in vs:
                vs.append(v)
                _ensure(actors, v)
        t0 = T(r"^(came|come|arriv|appear|showed|attack|land|invad)")
        for i, v in enumerate(vs):
            if i == 0:
                do(v, move="drop_in", _at=t0, anim="land", expression="angry")
            else:
                do(v, move="portal_in", _at=t0 + 0.25 * i, expression="angry")
        sfx += [{"name": "riser", "t": max(start, t0 - 0.6)}, {"name": "boom", "t": t0 + 0.6}]
        cams += ["low_angle_hero", "wide_establishing"]
    # --- falling out of the sky
    elif re.search(r"(dropped|fell|falling|crashed) (out of|from) the sky", low):
        t0 = T(r"^(dropped|fell|falling|crashed)")
        do(subj, move="sky_drop", _at=t0, anim="fall", expression="shocked")
        sfx.append({"name": "thud", "t": t0 + 0.65})
        cams += ["wide_establishing", "low_angle_hero"]

    # --- elements
    if re.search(r"sneez", low):
        t0 = T(r"^sneez")
        do(subj, anim="sneeze", _at=t0 - 0.75, expression="shocked")
        sfx.append({"name": "poof", "t": t0 + 0.05})
        cams += ["medium_two"]
    if re.search(r"fireball|threw (a )?fire|throws? fire|shoots? fire", low):
        t0 = T(r"^(threw|throw|shoot|fireball)")
        do(subj, anim="throw", _at=t0, handFx="fire")
        fx.append({"type": "fireball", "arg": f"{subj}>{target or ''}", "_t": t0 + 0.3})
        sfx += [{"name": "fire", "t": t0 + 0.25}, {"name": "boom", "t": t0 + 0.85}]
        cams += ["medium_two", "side_tracking"]
    elif re.search(r"fire (fists|hands)|fists? (of|on) fire|flames? (in|from|on) (his|her|their)|fists? lit up|hands lit up", low):
        do(subj, handFx="fire", anim="cast", _at=T(r"^(fire|fists|lit|flames)"))
        sfx.append({"name": "fire", "t": T(r"^(fire|fists|lit|flames)")})
    if re.search(r"\bspark\b", low):
        do(subj, handFx="glow", anim="cast", _at=T(r"^spark"))
        sfx.append({"name": "magic_chime", "t": T(r"^spark")})
    if re.search(r"\b(freez\w*|froze\w*|ice|icy|frost\w*)\b", low):
        t0 = T(r"^(freez|froze|ice|icy|frost)")
        if target and re.search(r"\b(froze|freezes?|freezing)\b (him|her|them|it|\w+)", low):
            do(subj, anim="cast", handFx="ice", _at=t0)
            do(target, frozen=True, _at=t0 + 0.3)
            fx.append({"type": "ice", "arg": target, "_t": t0 + 0.2})
        else:
            do(subj, anim="cast", handFx="ice", _at=t0)
            fx.append({"type": "ice", "arg": subj or "", "_t": t0})
        sfx.append({"name": "ice", "t": t0})
    if re.search(r"\b(zap\w*|lightning bolt|electric\w*|shock(ed|s)?)\b", low):
        t0 = T(r"^(zap|lightning|electric|shock)")
        do(subj, anim="cast", handFx="zap", _at=t0)
        if target:
            fx.append({"type": "zap", "arg": f"{subj}>{target}", "_t": t0, "_dur": 1.2})
            do(target, anim="hit", _at=t0 + 0.1)
        sfx.append({"name": "zap", "t": t0})
    # --- powers being drained / going out
    if re.search(r"\bdrain(s|ed|ing)?\b|power(s)? (is|was|were)? ?gone|fire went out|took (his|her|their) power|lost (his|her|their) power", low):
        t0 = T(r"^(drain|gone|went|took|lost)")
        vil = next((a["id"] for a in actors if a["id"] in villains), None)
        vic = next((a["id"] for a in actors if a["id"] not in villains and not a.get("extra")), None)
        if vil and vic and vil != vic:
            fx.append({"type": "beam", "arg": f"{vic}>{vil}", "_t": t0 - 0.2, "_dur": 1.6})
            do(vic, anim="hit", _at=t0, handFx="none", expression="shocked")
            sfx.append({"name": "zap", "t": t0 - 0.2})
    # --- object nouns: props, lifting, burning
    burn_m = re.search(BURN, low)
    burn_t = T(r"^(fire|burn|flames|catch)") if burn_m else None
    # only the object nearest the burn phrase ("the curtains catch fire") burns, preferring one before it
    burn_type = None
    if burn_m:
        best = None
        for ptype, rx in PROP_NOUNS:
            for mm in re.finditer(rx, low):
                d = burn_m.start() - mm.end()
                score = d if d >= 0 else 1000 - d
                if best is None or score < best[0]:
                    best = (score, ptype)
        burn_type = best[1] if best else None
    for ptype, rx in PROP_NOUNS:
        if not re.search(rx, low):
            continue
        if ptype == "car" and re.search(r"\blift", low):
            do(subj, prop="car", anim="lift", _at=T(r"^lift"))
            continue
        if ptype == "crib":
            if subj:
                do(subj, scale=0.55)
        if any(a.get("prop") == ptype for a in actors):
            continue  # already carried by someone in the shot
        props.append({"type": ptype, "near": subj or (actors[0]["id"] if actors else None), "_burn": burn_t if ptype == burn_type else None})
    if burn_t is not None:
        sfx.append({"name": "fire", "t": burn_t})
        if props:
            cams[:0] = ["wide_establishing", "medium_two"]  # show the thing that catches fire
        if not props and subj:
            do(subj, handFx="fire")
    # --- bodies in motion (first match wins for the anim)
    motions = [
        (r"\broll(ed|s|ing)?\b", "roll", "whoosh"),
        (r"\bdodg\w*|\bstep(ped)? (left|right)|ducked\b", "dodge", "whoosh"),
        (r"\btrip(ped|s)?\b|\bstumbl\w*", "trip", "thud"),
        (r"\b(swung|swing|threw) a punch|\bpunch\w*", "punch", "punch"),
        (r"\bkick\w*", "kick", "punch"),
        (r"\bblock(ed|s)?\b", "block", "punch"),
        (r"\b(fall|fell|falls|falling)\b", "fall", "thud"),
        (r"\b(grab\w*|touch(ed|es)?|seized?)\b", "grab", None),
        (r"\bpush-?ups?\b", "pushup", None),
        (r"\b(fly|flies|flew|flying|flyers?|soared)\b", "fly", "whoosh"),
        (r"\blift(s|ed)?\b", "lift", None),
        (r"\bclimb\w*", "climb", None),
        (r"\b(ran|run|runs|sprint\w*|rushed|raced|dashed)\b", "run", "whoosh"),
        (r"\b(hugged|hug|held hands)\b", "hold_hands", None),
        (r"\btrain(s|ed|ing)?\b|\bspar\w*", "punch", None),
        (r"\blaugh\w*", "laugh", None),
        (r"\b(cheer\w*|clapp\w*|screamed (his|her) name)\b", "cheer", None),
        (r"\b(sat|sits|sitting)\b", "sit", None),
        (r"\bwav(e|ed|es)\b", "wave", None),
    ]
    for rx, anim, snd in motions:
        if act.get(subj, {}).get("move") in ("sky_drop", "drop_in"):
            break
        m = re.search(rx, low)
        if not m:
            continue
        if subj in act and "anim" in act[subj] and anim not in ("fly",):
            break
        stem = clean(m.group(0).split()[0])[:4]
        t0 = T("^" + re.escape(stem))
        if anim == "fly" and re.search(r"\bflyers?\b", low) and not act.get(subj, {}).get("move"):
            # 'the flyers' = the crowd of flyers
            sv["crowd_anim"] = sv.get("crowd_anim", "float")
            break
        if anim == "run" and re.search(r"\b(ran|run) away|fled\b", low):
            do(subj, anim="run", move="exit_right", _at=t0)
        elif anim == "run" and re.search(r"\btoward|\bat (him|her|them)", low):
            do(subj, anim="run", move="approach", _at=t0)
        else:
            do(subj, anim=anim, _at=t0)
        if snd:
            sfx.append({"name": snd, "t": t0 + (0.45 if snd == "thud" else 0.1)})
        if anim in ("roll", "dodge", "trip", "fall", "run", "fly"):
            cams += ["side_tracking", "wide_establishing"]
        elif anim in ("punch", "kick", "grab", "block"):
            cams += ["medium_two", "over_the_shoulder"]
        break
    # villains driven off
    if re.search(r"sent (them|him|her) away|drove (them|him|her) (off|away)|chased (them|him|her) (off|away)|defeated (them|him|her)", low):
        t0 = T(r"^(sent|drove|chased|defeated)")
        for a in actors:
            if a["id"] in villains:
                do(a["id"], anim="run", move="flee", _at=t0 + 0.3, expression="shocked")
    # "hit his friend instead": the target gets knocked
    if re.search(r"\bhit (his|her|their) (friend|partner)|\bknocked|smashed into\b", low):
        vs = [a["id"] for a in actors if a["id"] in villains]
        if len(vs) >= 2:
            do(vs[1], anim="fall", _at=T(r"^(hit|knock|smash)"))
        elif target:
            do(target, anim="fall", _at=T(r"^(hit|knock|smash)"))
        sfx.append({"name": "punch", "t": T(r"^(hit|knock|smash)")})
    # --- breaking / exploding
    if re.search(r"shatter\w*|explod\w*|exploded|\bcrack!|\bboom\b|\bbroke\b|smashed", low):
        t0 = T(r"^(shatter|explod|crack|boom|broke|smash)")
        holder = next((a["id"] for a in actors if a["id"] in villains), subj)
        fx.append({"type": "explosion", "arg": holder or "", "_t": t0})
        fx.append({"type": "shake", "_t": t0, "_dur": 0.6})
        sfx.append({"name": "boom", "t": t0})
    # --- feelings
    for rx, ex in ((r"\bcr(y|ies|ied)|tears", "crying"), (r"\bsmil\w*", "happy"), (r"\b(scared|afraid|terrified)", "shocked"),
                   (r"\b(angry|furious|mad)\b", "angry"), (r"\bstared\b", "shocked")):
        if re.search(rx, low):
            do(subj, expression=ex)
            break

    # apply to actors (writer's explicit moment actors keep their anim unless inference found an action)
    for aid, kw in act.items():
        a = _ensure(actors, aid) if not explicit_actors else next((x for x in actors if x["id"] == aid), None)
        if a is None:
            continue
        for k, val in kw.items():
            if k == "anim" and explicit_actors and a.get("anim") not in (None, "idle"):
                continue
            a[k] = val
    if cams and not sv.pop("_moment_cams", False):
        # an action needs a framing that shows it: action cameras beat the beat-level preference list
        sv["cameras"] = list(dict.fromkeys(cams + [c for c in sv.get("cameras", []) if c != "tight_face"]))
    sv.pop("_moment_cams", None)
    return subj


# ---------------------------------------------------------------- expansion

def expand(story: dict, ts: dict) -> tuple[dict, dict]:
    words = ts["words"]
    auto_story = story.get("auto_actions", True)
    nb, nt = [], []
    prev_subject = None
    for sb, tb in zip(story["beats"], ts["beats"]):
        fw, wc = tb["first_word"], tb["word_count"]
        W = words[fw: fw + wc]
        v = sb.get("visual", {}) or {}
        if not W:
            nb.append(sb)
            nt.append(tb)
            continue
        segs = _segments(W, v.get("moments") or [])
        base = {k: copy.deepcopy(val) for k, val in v.items() if k not in ("moments", "fx", "sfx", "ui")}
        svs = []
        for j, (a, b, m) in enumerate(segs):
            sv = copy.deepcopy(base)
            if j > 0:
                sv.pop("cameras", None)
            sv["fx"], sv["sfx"], sv["ui"] = [], [], []
            if m:
                for k, val in m.items():
                    if k != "on":
                        sv[k] = copy.deepcopy(val)
                if "actors" in m:
                    sv["_explicit_actors"] = True
                if "cameras" in m:
                    sv["_moment_cams"] = True
            elif j == 0 and "actors" in v:
                sv["_explicit_actors"] = False
            svs.append(sv)
        # anchored cues go to the moment that contains their word
        for kind in ("fx", "sfx", "ui"):
            for item in v.get(kind, []):
                tok = item.get("on") if isinstance(item, dict) else None
                name = item if isinstance(item, str) else item.get("type", item.get("name", ""))
                k = _find(W, tok) if tok else None
                if k is not None:
                    j = next(i for i, (a, b, _) in enumerate(segs) if a <= k < b)
                    svs[j][kind].append(item)
                elif kind == "fx" and str(name).split(":")[0] in PERSISTENT_FX:
                    for sv in svs:
                        sv[kind].append(item)
                else:
                    svs[0][kind].append(item)
        for j, ((a, b, m), sv) in enumerate(zip(segs, svs)):
            seg_w = W[a:b]
            text = " ".join(w["text"] for w in seg_w)
            st = seg_w[0]["start"]
            if auto_story and v.get("auto", True) and (m or {}).get("auto", True):
                prev_subject = infer(text, seg_w, sv, story, prev_subject, st) or prev_subject
            sv.pop("_explicit_actors", None)
            sv.pop("_moment_cams", None)
            nb.append({"act": sb["act"], "text": text, "visual": sv, "_beat": len(nb)})
            nt.append({"index": len(nt), "first_word": fw + a, "word_count": b - a, "start": st, "end": seg_w[-1]["end"]})
    s2 = dict(story)
    s2["beats"] = nb
    t2 = dict(ts)
    t2["beats"] = nt
    return s2, t2
