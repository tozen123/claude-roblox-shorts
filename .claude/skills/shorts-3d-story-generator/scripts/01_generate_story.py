#!/usr/bin/env python3
"""Stage 1 — "In this town..." 5-Act story draft  ->  <workdir>/story.json
   Stage 2 — prints the approval card and records the user's approval.

    # 1. draft a calibrated scaffold from the user's topic
    python 01_generate_story.py --prompt "In this town, ..." [--workdir DIR] [--target-seconds 112]

    # 2. Claude rewrites the beats (it is the author) and re-imports + validates the result
    python 01_generate_story.py --workdir DIR --from-draft DIR/story_draft.json

    # 3. show the approval card again / validate only
    python 01_generate_story.py --workdir DIR --show

    # 4. ONLY after the user explicitly approves in chat:
    python 01_generate_story.py --workdir DIR --approve

story.json is always written with "approved": false. Stages 3-7 refuse to run until --approve.
"""
from __future__ import annotations

import argparse
import random
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pipeline_common as C  # noqa: E402

NAME_PAIRS = [("Mia", "Leo"), ("Nora", "Finn"), ("Ivy", "Sam"), ("Zoe", "Eli"), ("Ruby", "Theo"), ("Ada", "Max")]
SPOTS = [("the old water tower", "water_tower"), ("the big oak in the park", "park_tree")]
TREATS = ["cherry sodas", "hot chocolates", "strawberry milks", "cinnamon rolls"]


def normalize_rule(prompt: str) -> tuple[str, str]:
    """Returns (opening sentence, bare rule clause)."""
    p = re.sub(r"\s+", " ", prompt).strip().rstrip(".")
    m = re.match(r"(?i)^in this (town|world),?\s*(.*)$", p)
    world = m.group(1).lower() if m else "town"
    rule = m.group(2) if m else p[0].lower() + p[1:]
    return f"In this {world}, {rule}.", rule


def make_characters(rng: random.Random, a: str, b: str) -> list[dict]:
    skins = rng.sample(C.SKIN, 2)
    shirts = rng.sample(C.SHIRT, 2)
    return [
        {"id": a.lower(), "name": a, "role": "the one who takes", "skin": skins[0], "shirt": shirts[0], "pants": rng.choice(C.PANTS),
         "hair": rng.choice(C.HAIRC), "hairStyle": "long"},
        {"id": b.lower(), "name": b, "role": "the one who gives", "skin": skins[1], "shirt": shirts[1], "pants": rng.choice(C.PANTS),
         "hair": rng.choice(C.HAIRC), "hairStyle": "hood"},
    ]


def template_story(prompt: str, target_seconds: float, seed: int) -> dict:
    """Deterministic scaffold in the exact reference structure. It is a DRAFT: the skill
    instructs Claude to rewrite every beat so the rule's specific mechanics drive the plot."""
    rng = random.Random(seed)
    opening, rule = normalize_rule(prompt)
    a, b = rng.choice(NAME_PAIRS)
    spot, spot_env = rng.choice(SPOTS)
    treat = rng.choice(TREATS)
    al, bl = a.lower(), b.lower()
    two = [{"id": al, "anim": "idle", "expression": "happy"}, {"id": bl, "anim": "idle", "expression": "happy"}]

    def beat(act, text, **visual):
        return {"act": act, "text": text, "visual": visual}

    beats = [
        # ACT 1 — rule, two micro-examples, irreversible catch
        beat(1, opening, env="town_square", lighting="day", sky="smiling", cameras=["wide_establishing", "low_angle_hero"],
             crowd=6, crowd_anim="idle", actors=[], sfx=["whoosh"]),
        beat(1, "Use it the right way, and the whole town cheers.", env="suburban_street", cameras=["medium_two"],
             actors=[{"id": "npc0", "anim": "cheer", "expression": "excited"}], fx=["sparkles:npc0"], sfx=["whoosh", "magic_chime"]),
        beat(1, "Use it the wrong way, and everyone looks away.", env="suburban_street", sky="worried", cameras=["tight_face"],
             actors=[{"id": "npc1", "anim": "sad", "expression": "sad"}], sfx=["whoosh"]),
        beat(1, "And once it's gone, you never get it back.", env="town_square", sky="worried", cameras=["low_angle_hero", "vertigo_top_down"],
             actors=[{"id": "npc2", "anim": "sad", "expression": "crying"}], sfx=["sad_sting"]),
        # ACT 2 — duo + ritual + loyalty moments
        beat(2, f"{a} and {b} were best friends.", env="suburban_street", actors=two, cameras=["medium_two"], sfx=["whoosh"]),
        beat(2, f"The rule was hard on {b}. Harder than on anyone else in town.", env="suburban_street",
             actors=[{"id": bl, "anim": "sad", "expression": "sad"}], cameras=["tight_face", "low_angle_hero"]),
        beat(2, f"{a} didn't care. She shared everything with him.", env="park_tree",
             actors=[{"id": al, "anim": "talk", "expression": "happy"}, {"id": bl, "anim": "idle", "expression": "happy"}], cameras=["over_the_shoulder"]),
        beat(2, f"Every night, they climbed {spot}. Their spot.", env=spot_env, lighting="night", sky="smiling",
             actors=[{"id": al, "anim": "sit", "expression": "happy"}, {"id": bl, "anim": "sit", "expression": "happy"}],
             cameras=["wide_establishing", "medium_two"], sfx=["whoosh"]),
        beat(2, f"{b} always brought two {treat}.", env=spot_env, lighting="night",
             actors=[{"id": al, "anim": "sit", "expression": "excited"}, {"id": bl, "anim": "sit", "expression": "happy", "prop": "treat"}], cameras=["tight_face"]),
        beat(2, f"Never leave me, {b} said. Never, said {a}.", env=spot_env, lighting="night",
             actors=[{"id": al, "anim": "sit", "expression": "happy"}, {"id": bl, "anim": "sit", "expression": "happy"}],
             ui=[{"type": "bubble", "actor": al, "text": "Never.", "on": "Never,"}], cameras=["medium_two", "low_angle_hero"], sfx=["pop"]),
        # ACT 3 — pressure, selfish ask, the fatal choice
        beat(3, f"But {a} got older, and kids started laughing.", env="school_hallway", lighting="day", sky="worried", crowd=4, crowd_anim="laugh",
             actors=[{"id": al, "anim": "sad", "expression": "sad"}], cameras=["side_tracking", "tight_face"], sfx=["whoosh"]),
        beat(3, f"So {a} stopped sitting with {b} at lunch. Then she stopped climbing to their spot at all.", env="school_hallway", lighting="day",
             actors=[{"id": al, "anim": "walk", "expression": "neutral", "move": "exit_right"}, {"id": bl, "anim": "wave", "expression": "sad"}],
             cameras=["over_the_shoulder", "medium_two"]),
        beat(3, f"Because {a} didn't want to share anymore. She wanted it all.", env="park_tree", lighting="golden",
             actors=[{"id": al, "anim": "idle", "expression": "angry"}], cameras=["low_angle_hero"]),
        beat(3, f"Give me yours, {a} said.", env="park_tree", lighting="golden", actors=[{"id": al, "anim": "reach", "expression": "neutral"}, {"id": bl, "anim": "idle", "expression": "shocked"}],
             ui=[{"type": "bubble", "actor": al, "text": "Give me yours."}], cameras=["over_the_shoulder"], sfx=["pop"]),
        beat(3, f"{b} stared at her. Then I'll have nothing left.", env="park_tree", lighting="golden",
             actors=[{"id": bl, "anim": "idle", "expression": "sad"}], cameras=["tight_face"]),
        beat(3, f"I'll still come to our spot. Every night. I promise.", env="park_tree", lighting="golden",
             actors=[{"id": al, "anim": "talk", "expression": "happy"}, {"id": bl, "anim": "idle", "expression": "sad"}], cameras=["medium_two"]),
        beat(3, f"{b} loved what he had. But he loved {a} more.", env="park_tree", lighting="golden",
             actors=[{"id": bl, "anim": "sad", "expression": "sad"}], cameras=["tight_face"]),
        beat(3, f"So he held out his hand, and let it go. A gold light poured out of {b}, and into {a}.", env="park_tree", lighting="golden", sky="worried",
             actors=[{"id": al, "anim": "idle", "expression": "excited"}, {"id": bl, "anim": "reach", "expression": "sad"}],
             fx=[f"orbs:{bl}>{al}"], cameras=["medium_two", "low_angle_hero", "wide_establishing"], sfx=["magic_chime"]),
        # ACT 4 — popularity vs. quiet isolation
        beat(4, f"And {a} became the most popular kid in town.", env="town_square", lighting="day", sky="smiling", crowd=7, crowd_anim="cheer",
             actors=[{"id": al, "anim": "cheer", "expression": "excited"}], fx=["confetti"], cameras=["low_angle_hero", "wide_establishing"], sfx=["crowd_cheer"]),
        beat(4, "Everyone screamed her name.", env="town_square", lighting="day", crowd=7, crowd_anim="cheer",
             actors=[{"id": al, "anim": "wave", "expression": "happy"}], cameras=["side_tracking"]),
        beat(4, f"The first night, {a} met {b} at their spot. Like she promised.", env=spot_env, lighting="night", sky="worried",
             actors=[{"id": al, "anim": "sit", "expression": "neutral"}, {"id": bl, "anim": "sit", "expression": "happy"}],
             ui=[{"type": "badge", "text": "NIGHT 1"}], cameras=["wide_establishing", "medium_two"], sfx=["pop"]),
        beat(4, "The second night, she was late.", env=spot_env, lighting="night", sky="frowning", actors=[{"id": bl, "anim": "sit", "expression": "neutral"}],
             ui=[{"type": "badge", "text": "NIGHT 2"}], cameras=["tight_face"], sfx=["pop"]),
        beat(4, "The third night, she didn't come.", env=spot_env, lighting="night", sky="frowning", actors=[{"id": bl, "anim": "sit", "expression": "sad"}],
             ui=[{"type": "badge", "text": "NIGHT 3"}], cameras=["vertigo_top_down"], sfx=["pop"]),
        beat(4, f"So every night, {b} climbed up alone. With two {treat}. And waited.", env=spot_env, lighting="night", sky="frowning",
             actors=[{"id": bl, "anim": "sit", "expression": "sad", "prop": "treat"}], cameras=["wide_establishing", "tight_face", "low_angle_hero"]),
        # ACT 5 — storm, ignored call, irony, callback
        beat(5, "Then came the night of the storm.", env="storm_sky", lighting="storm", sky="crying", actors=[], fx=["rain", "lightning"],
             cameras=["wide_establishing"], sfx=["thunder"]),
        beat(5, f"{a}'s phone buzzed. {b}.", env="bedroom", lighting="night", actors=[{"id": al, "anim": "phone", "expression": "neutral", "prop": "phone"}],
             ui=[{"type": "phone", "mode": "incoming", "name": b}], cameras=["tight_face"], sfx=["phone_buzz"]),
        beat(5, f"{a} hit ignore.", env="bedroom", lighting="night", actors=[{"id": al, "anim": "phone", "expression": "angry", "prop": "phone"}],
             ui=[{"type": "phone", "mode": "ignored", "name": b}], cameras=["low_angle_hero"], sfx=["impact"]),
        beat(5, "Then a text. I'm at our spot. It's okay if you can't come.", env="bedroom", lighting="night",
             actors=[{"id": al, "anim": "idle", "expression": "neutral", "prop": "phone"}],
             ui=[{"type": "phone", "mode": "sms", "name": b, "text": "I'm at our spot. It's okay if you can't come."}], cameras=["medium_two", "tight_face"], sfx=["text_ding"]),
        beat(5, f"Out in the rain, {b} needed the one thing he had given away.", env="storm_sky", lighting="storm", sky="crying",
             actors=[{"id": bl, "anim": "sad", "expression": "crying"}], fx=["rain", "lightning"], cameras=["vertigo_top_down", "tight_face"], sfx=["heartbeat"]),
        beat(5, "It wouldn't have taken much. Half would have been enough.", env="storm_sky", lighting="storm", sky="crying",
             actors=[{"id": bl, "anim": "sad", "expression": "crying"}], fx=["rain"], cameras=["wide_establishing", "low_angle_hero"]),
        beat(5, f"{a} read the text the next morning. She ran faster than she had ever run. And she was too late.", env="suburban_street", lighting="storm", sky="crying",
             actors=[{"id": al, "anim": "run", "expression": "shocked", "move": "enter_left"}], cameras=["side_tracking", "tight_face", "low_angle_hero"], sfx=["sad_sting"]),
        beat(5, f"Now {a} has all of it. And every night, she climbs {spot} with two {treat}.", env=spot_env, lighting="night", sky="crying",
             actors=[{"id": al, "anim": "sit", "expression": "sad", "prop": "treat"}], cameras=["wide_establishing", "medium_two", "vertigo_top_down"]),
        beat(5, f"One for {b}. By morning, it's always cold.", env=spot_env, lighting="night", sky="crying",
             actors=[{"id": al, "anim": "sit", "expression": "crying"}], cameras=["tight_face", "wide_establishing"]),
    ]
    return {
        "title": rule[:60].strip().rstrip(",").capitalize(),
        "prompt": prompt,
        "rule": rule,
        "target_seconds": target_seconds,
        "draft_quality": "template",
        "characters": make_characters(rng, a, b),
        "beats": beats,
    }


# ------------------------------------------------------------------ validation


def validate(story: dict) -> tuple[list[str], list[str], dict]:
    errors, warns = [], []
    beats = story.get("beats", [])
    if not beats:
        return ["story has no beats"], [], {}
    chars = {c["id"] for c in story.get("characters", [])}
    if len(chars) < 2:
        errors.append("need at least 2 named characters (the protagonist duo)")
    for c in story.get("characters", []):
        errors.extend(C.validate_character(c))
    exprs = {**C.user_expressions(), **(story.get("expressions") or {})}
    for nm, d in (story.get("expressions") or {}).items():
        errors.extend(C.validate_expression(nm, d))
    expr_ok = set(C.EXPRESSIONS) | set(exprs)
    import story_archetypes as SA
    arch = story.get("archetype")
    if arch not in SA.ARCHETYPES:
        errors.append(f"set \"archetype\" to one of {list(SA.ARCHETYPES)} (run story_archetypes.py; pick the shape that fits the premise)")
        arch = "underdog_gift"
    A = SA.ARCHETYPES[arch]
    ch = story.get("shape_choice") or {}
    cons = ch.get("considered") or []
    if len(cons) < 3:
        errors.append("record the shape choice: \"shape_choice\" with >= 3 considered shapes (logline, twist, score) — "
                      "see story_archetypes.py --pitch \"<premise>\"")
    else:
        bad = [c.get("shape") for c in cons if any(x not in SA.ARCHETYPES for x in str(c.get("shape")).split("+"))]
        if bad:
            errors.append(f"shape_choice.considered has unknown shapes {bad}")
        if any(not c.get("logline") or not c.get("twist") for c in cons):
            warns.append("every considered shape needs a logline and a twist (that is the thinking)")
        if arch not in str(ch.get("chosen", "")).split("+") or not ch.get("why"):
            errors.append("shape_choice needs \"chosen\" (the archetype, or a combo like \"underdog_gift+secret_helper\" that includes it) and a one-line \"why\"")
        top = max(cons, key=lambda c: c.get("score", 0))
        if top.get("shape") != ch.get("chosen") and top.get("score", 0) > max((c.get("score", 0) for c in cons if c.get("shape") == ch.get("chosen")), default=0):
            warns.append(f"you scored {top.get('shape')} highest ({top.get('score')}) but chose {ch.get('chosen')} — say why or switch")
    sets = story.get("sets") or {}
    for nm, spec in sets.items():
        if nm in C.ENVIRONMENTS:
            errors.append(f"custom set {nm!r} shadows a built-in environment — give it its own name")
        errors.extend(C.validate_set(nm, spec, C.ENVIRONMENTS))
        if not spec.get("interior"):
            gaps = C.backdrop_gaps(spec)
            if gaps:
                warns.append(f"set {nm}: nothing in the distance on side(s) {', '.join(gaps)} — a camera looking that way shows empty space; "
                             f"add a far \"wilds\" (hills, forest, mountains) or \"town\" there")
    envs_ok = tuple(C.ENVIRONMENTS) + tuple(sets)
    first = beats[0]["text"].strip().lower()
    if arch == "pov_chaos":
        if not re.match(r"i (woke|traveled|travelled|became|was)\b", first):
            warns.append('pov_chaos usually opens cold in first person ("I woke up ...")')
    elif not re.match(r"in this (town|world)\b", first):
        (warns if arch == "dark_twist" else errors).append('beat 1 must open with the rule: "In this world, ..." / "In this town, ..." at 0.0s')
    acts = [b.get("act") for b in beats]
    if any(a not in (1, 2, 3, 4, 5) for a in acts) or acts != sorted(acts):
        errors.append("every beat needs act 1-5 and acts must be in ascending order")
    if set(acts) != {1, 2, 3, 4, 5}:
        errors.append(f"all five acts are required (found {sorted(set(a for a in acts if a))})")
    counts = {a: 0 for a in range(1, 6)}
    for i, b in enumerate(beats):
        n = len(C.words_of(b["text"]))
        if n == 0:
            errors.append(f"beat {i + 1} has no text")
        counts[b.get("act", 1)] = counts.get(b.get("act", 1), 0) + n
        for s in re.split(r"(?<=[.!?])\s+", b["text"]):
            if len(s.split()) > C.MAX_SENTENCE_WORDS:
                warns.append(f"beat {i + 1}: sentence over {C.MAX_SENTENCE_WORDS} words — split it (reference mean is 7.5)")
        v0 = b.get("visual", {})
        for mi, v in enumerate([v0, *v0.get("moments", [])]):  # a beat and each of its moments
            where = f"beat {i + 1}" + (f" moment {mi}" if mi else "")
            if mi and "on" not in v:
                errors.append(f"{where}: a moment needs \"on\" (the word that starts it)")
            for key, vocab in (("env", envs_ok), ("lighting", C.LIGHTINGS), ("sky", C.SKY_EMOTIONS)):
                if key in v and v[key] not in vocab:
                    errors.append(f"{where}: visual.{key}={v[key]!r} not in {vocab}")
            for cam in v.get("cameras", []):
                if cam not in C.CAMERAS:
                    errors.append(f"{where}: camera {cam!r} not in {C.CAMERAS}")
            for a in v.get("actors", []):
                if a["id"] not in chars and not re.match(r"npc\d+$", a["id"]):
                    errors.append(f"{where}: actor {a['id']!r} is not a character id (or npcN)")
                if a.get("anim", "idle") not in C.ANIMS:
                    errors.append(f"{where}: anim {a.get('anim')!r} not in {C.ANIMS}")
                if a.get("expression", "neutral") not in expr_ok:
                    errors.append(f"{where}: expression {a.get('expression')!r} not in {sorted(expr_ok)} (add one with face_lab.py)")
                if a.get("move") and a["move"] not in C.MOVES:
                    errors.append(f"{where}: move {a['move']!r} not in {C.MOVES}")
            for s in v.get("sfx", []):
                name = s if isinstance(s, str) else s.get("name")
                if name not in C.SFX and name not in C.meme_sfx():
                    errors.append(f"{where}: sfx {name!r} not in {C.SFX} or the meme library {C.meme_sfx()}")
            for f in v.get("fx", []):
                if (f if isinstance(f, str) else str(f.get("type", ""))).split(":")[0] not in C.FX:
                    errors.append(f"{where}: fx {f!r} not in {C.FX}")
            for u in v.get("ui", []):
                if u.get("type") not in ("badge", "bubble", "phone"):
                    errors.append(f"{where}: ui type {u.get('type')!r} invalid")
            for pr in v.get("props", []):
                if pr.get("type") not in C.PROPS:
                    errors.append(f"{where}: prop {pr.get('type')!r} not in {C.PROPS}")
            for a in v.get("actors", []):
                if a.get("handFx", "none") not in C.HAND_FX:
                    errors.append(f"{where}: handFx {a.get('handFx')!r} not in {C.HAND_FX}")
    tagged = [i + 1 for i, b in enumerate(beats) for a in b.get("visual", {}).get("actors", []) if "tag" in a or "tagTo" in a]
    tagged += [i + 1 for i, b in enumerate(beats) if b.get("visual", {}).get("crowd_tags")]
    if tagged and not story.get("show_tags"):
        warns.append(f"beats {sorted(set(tagged))[:8]} set tags, but show_tags is off, so no floating numbers will render. "
                     "Set \"show_tags\": true ONLY if the world rule is a visible number/word over heads.")
    if story.get("show_tags") and not tagged:
        warns.append("show_tags is on but no actor has a tag")
    total = sum(counts.values())
    import learnings  # calibrated pace from previous generations with this voice
    wpm, n_runs = learnings.effective_wpm()
    est = total / wpm * 60
    lo_s, hi_s = A["seconds"]
    if story.get("target_seconds") and story.get("length_requested"):
        # the user asked for a length: that wins over the shape's usual range (the shape is compressed to fit)
        tgt = float(story["target_seconds"])
        lo_s, hi_s = round(tgt * 0.88), round(tgt * 1.12)
    if not (lo_s * 0.9 <= est <= hi_s * 1.1):
        errors.append(f"estimated runtime {est:.0f}s is outside {lo_s}-{hi_s}s for {arch} ({total} words at {wpm:.0f} WPM learned for this voice; "
                      f"aim for {int(wpm * lo_s / 60)}-{int(wpm * hi_s / 60)} words)")
    cum, shares = 0, {}
    for a in range(1, 6):
        shares[a] = counts[a] / total
        cum += counts[a]
        bounds = SA.cumulative(arch)
        if a < 5 and abs(cum / total - bounds[a - 1]) > C.ACT_TOLERANCE:
            warns.append(f"act {a} ends at {cum / total:.0%} of the script ({arch} target {bounds[a - 1]:.0%} ±{C.ACT_TOLERANCE:.0%})")
    if arch != "pov_chaos" and sum(1 for b in beats if b.get("act") == 1) < 3:
        warns.append("act 1 should have >= 3 beats: the rule, how it works, 2-3 specific proofs")
    found, missing = SA.device_report(story)
    if len(found) < 8:
        warns.append(f"only {len(found)}/{len(SA.DEVICES)} craft devices; consider: {', '.join(missing)} (story_archetypes.py lists them)")
    hook_words = len(C.words_of(beats[0]["text"]))
    if hook_words > 20:
        warns.append(f"hook sentence is {hook_words} words; references land the rule in <= 3.5s (~12-16 words)")
    # dramatic moments: at least 2, the hook one of them (authored "drama" or inferred from the lines)
    plan = drama_plan(beats, story.get("sets") or {})
    authored = [d for d in plan if d["how"] == "authored"]
    bad = [d for d in authored if d["kind"] not in C.DRAMA_KINDS]
    if bad:
        errors.append(f"drama kind must be one of {C.DRAMA_KINDS} (beats {[d['beat'] for d in bad]})")
    if not any(d["beat"] <= 2 for d in plan if d["how"] != "fallback"):
        warns.append("no dramatic moment in the hook (beats 1-2): open on something that grabs — a cold open on the climax, "
                     "an action mid-swing, a crash/flash on the rule's key word — and mark it \"drama\": \"impact|shock|reveal\"")
    thin = [d for d in plan if d["how"] != "fallback" and d.get("rich", 0) < (2 if d["kind"] in ("loss", "reveal") else 4)]
    if thin:
        warns.append("dramatic moments staged thin (a set piece needs >= 4: actions/movement, fx, props in play, an interaction, "
                     "per-sentence moments, a breaking set piece): " + "; ".join(f"beat {d['beat']} {d['kind']} ({d.get('rich', 0)})" for d in thin[:5])
                     + " — give each its own choreography: who does what on which word, how the background and the place react")
    if len([d for d in plan if d["how"] != "fallback"]) < 2:
        warns.append("fewer than 2 dramatic moments: give the climax and/or the ending a line that lands hard "
                     "(an impact word, a loss, a reveal) and mark it \"drama\"")
    if story.get("draft_quality") == "template":
        warns.append("this is the unedited TEMPLATE scaffold — rewrite the beats so the rule's own mechanics drive every act")
    stats = {"drama": plan, "archetype": arch, "devices": found, "words": total, "est_seconds": round(est, 1), "pace_wpm": round(wpm), "pace_runs": n_runs, "act_words": counts, "act_share": {k: round(v, 3) for k, v in shares.items()},
             "beats": len(beats)}
    return errors, warns, stats


CALM_ANIMS = {"idle", "talk", "listen", "nod", "sit", "sad", "wave", "cheer", "laugh", "point"}


def richness(v: dict, sets: dict, env: str | None = None) -> tuple[int, list[str]]:
    """How much is HAPPENING in a beat's staging: actions and movement, effects, props in play, an
    interaction, per-sentence moments (choreography), a breaking set piece. A dramatic moment needs >= 4."""
    got, notes = 0, []
    for src in [v] + list(v.get("moments") or []):
        for a in src.get("actors", []):
            if a.get("anim", "idle") not in CALM_ANIMS or a.get("to") or a.get("move") or a.get("animTimeline"):
                got += 1
                notes.append(f"{a.get('id')} {a.get('anim')}")
        nfx = len(src.get("fx", []))
        got += min(3, nfx)
        got += len(src.get("props", []))
        if src.get("interaction"):
            got += 2
            notes.append("interaction")
    got += min(2, len(v.get("moments") or []))
    for src in [v] + list(v.get("moments") or []):
        if int(src.get("crowd", 0) or 0) > 0:  # a crowd in the moment: it moves / reacts
            got += 2 if src.get("crowd_anim", "idle") not in CALM_ANIMS else 1
            notes.append("crowd")
    env = v.get("env") or env
    if env and any(e.get("breakOn") for e in (sets.get(env) or {}).get("elements", [])):
        got += 2
        notes.append("breaking set piece")
    return got, notes


def drama_plan(beats: list[dict], sets: dict | None = None) -> list[dict]:
    """The dramatic moments the planner will stage: authored ("drama" on a beat or moment) + the lines the
    script itself makes dramatic (impact words, losses, reveals, shocks). Beat numbers are 1-based."""
    out = []
    env = None
    for i, b in enumerate(beats, 1):
        v = b.get("visual") or {}
        env = v.get("env") or env
        for src in [v] + list(v.get("moments") or []):
            d = src.get("drama")
            if d:
                out.append({"beat": i, "kind": d if isinstance(d, str) else d.get("kind", "impact"), "how": "authored", "text": b["text"][:60]})
        kind, score, trig = C.drama_infer(b["text"])
        if kind and score >= 3 and not any(o["beat"] == i for o in out):
            out.append({"beat": i, "kind": kind, "how": f"inferred ({trig})", "text": b["text"][:60]})
        for o in out:
            if o["beat"] == i and "rich" not in o:
                o["rich"] = richness(v, sets or {}, env)[0]
    if not any(o["beat"] <= 2 for o in out) and beats:
        out.insert(0, {"beat": 1, "kind": "shock", "how": "fallback", "text": "(the planner crash-zooms the hook's 2nd shot)"})
    return out


def approval_card(story: dict, stats: dict, errors: list[str], warns: list[str]) -> str:
    L = []
    L.append("=" * 72)
    L.append(f"STORY DRAFT — {story.get('title', '')}")
    L.append("=" * 72)
    L.append(f"Prompt        : {story.get('prompt', '')}")
    L.append(f"Hook (0.0s)   : {story['beats'][0]['text']}")
    import story_archetypes as SA
    arch = stats.get("archetype") or story.get("archetype")
    A = SA.ARCHETYPES.get(arch or "", None)
    if A:
        L.append(f"Story shape   : {arch} — {A['title']} (like: {', '.join(A['refs'])})")
        L.append(f"Craft devices : {len(stats.get('devices', []))}/{len(SA.DEVICES)} — {', '.join(stats.get('devices', []))}")
        L.append(f"Number tags   : {'ON (world rule is a visible number)' if story.get('show_tags') else 'off'}")
        dp = stats.get("drama") or []
        L.append(f"Drama moments : {len([d for d in dp if d['how'] != 'fallback'])} — " + "; ".join(
            f"beat {d['beat']} {d['kind']} ({d['how']}, staging {d.get('rich', '-')})" for d in dp[:6]))
        ch = story.get("shape_choice") or {}
        if ch.get("considered"):
            L.append(f"Why this shape: {ch.get('why', '')}")
            for c in sorted(ch["considered"], key=lambda c: -c.get("score", 0)):
                mark = "*" if c.get("shape") == ch.get("chosen") else " "
                L.append(f"   {mark} {c.get('shape')} ({c.get('score', '?')}/25): {c.get('logline', '')} — twist: {c.get('twist', '')}")
    L.append(f"Word count    : {stats.get('words')}   |  Pace: {stats.get('pace_wpm', C.TARGET_WPM)} WPM "
             f"({'learned from ' + str(stats.get('pace_runs')) + ' run(s)' if stats.get('pace_runs') else 'prior'} for this voice)")
    m, s = divmod(int(round(stats.get("est_seconds", 0))), 60)
    L.append(f"Est. runtime  : {stats.get('est_seconds')}s  (~{m}:{s:02d})   reference median {C.TARGET_SECONDS}s")
    L.append("Characters    : " + "; ".join(f"{c['name']} ({c.get('role', 'lead')})" for c in story.get("characters", [])))
    L.append("")
    for act in range(1, 6):
        share = stats.get("act_share", {}).get(act, 0)
        name = A["acts"][act - 1].split(":")[0].title() if A else C.ACT_NAMES[act]
        L.append(f"--- ACT {act} — {name}  [{stats.get('act_words', {}).get(act, 0)} words, {share:.0%}]")
        for b in story["beats"]:
            if b.get("act") == act:
                L.append(f"    {b['text']}")
        L.append("")
    L.append("--- FULL NARRATION SCRIPT")
    L.append(" ".join(b["text"].strip() for b in story["beats"]))
    L.append("")
    if errors:
        L.append("VALIDATION ERRORS (must fix before approval):")
        L += [f"  [x] {e}" for e in errors]
    if warns:
        L.append("Warnings:")
        L += [f"  [!] {w}" for w in warns]
    if not errors:
        L.append("Validation: OK")
    L.append("")
    if story.get("draft_quality") == "template":
        L.append(">>> TEMPLATE SCAFFOLD — do not show this as the story. Author the real story as story_draft.json")
        L.append(">>> (see SKILL.md, Stage 1) and re-run with --from-draft; that card is the one to present.")
        return "\n".join(L)
    L.append(">>> STOP. Show this story to the user and ask exactly:")
    L.append('>>> "Do you approve this story to proceed to voice generation, storyboard planning, and 3D video rendering,')
    L.append('>>>  or would you like any changes?"')
    L.append(">>> Do NOT run stages 3-7 until the user replies with approval.")
    return "\n".join(L)


def main() -> int:
    C.utf8_stdout()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--prompt", help='story topic, e.g. "In this town, every kid is born with ..."')
    ap.add_argument("--workdir", type=Path, help="output folder (default: ./shorts-output/<slug>)")
    ap.add_argument("--target-seconds", type=float, default=C.TARGET_SECONDS)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--template", action="store_true",
                    help="with --prompt: also write the old tragic_sacrifice scaffold (otherwise only the shape catalogue is printed)")
    ap.add_argument("--from-draft", type=Path, help="import a Claude-authored story JSON, validate it, write story.json")
    ap.add_argument("--show", action="store_true", help="re-print the approval card for the existing story.json")
    ap.add_argument("--approve", action="store_true", help="record the user's explicit approval (run only after they say yes)")
    a = ap.parse_args()

    if not a.workdir:
        if not a.prompt:
            ap.error("--workdir is required unless --prompt is given")
        _, rule = normalize_rule(a.prompt)
        a.workdir = Path.cwd() / "shorts-output" / C.slugify(rule)
    wd = a.workdir.resolve()
    wd.mkdir(parents=True, exist_ok=True)
    sp = wd / "story.json"

    if a.approve:
        story = C.load_json(sp)
        errors, warns, stats = validate(story)
        if errors:
            print("Cannot approve — validation errors:\n  " + "\n  ".join(errors), file=sys.stderr)
            return 1
        story["approved"] = True
        C.save_json(sp, story)
        print(f"[story] approved -> {sp}\n[story] stages 3-7 are now unlocked for this workdir.")
        return 0

    if a.from_draft:
        story = C.load_json(a.from_draft)
        story.pop("draft_quality", None)
    elif a.show:
        story = C.load_json(sp)
    elif a.prompt and not a.template:
        import story_archetypes as SA
        print(f"[story] workdir: {wd}\n")
        print(SA.pitch_sheet(a.prompt))
        print()
        print(SA.catalogue())
        print(f"\n[story] Next: pitch >= 3 shapes, choose, then `story_archetypes.py --id <chosen>` for its act spine.")
        print(f"[story] Write {wd / 'story_draft.json'} with \"archetype\" and \"shape_choice\", then run --from-draft.")
        return 0
    elif a.prompt:
        story = template_story(a.prompt, a.target_seconds, a.seed)
        story["archetype"] = "tragic_sacrifice"
    else:
        ap.error("give --prompt, --from-draft, --show or --approve")
        return 2

    if not a.show:
        story["approved"] = False  # any new/edited draft must be re-approved
        story.setdefault("target_seconds", a.target_seconds)
    errors, warns, stats = validate(story)
    story["stats"] = stats
    if not a.show:
        C.save_json(sp, story)
    print(approval_card(story, stats, errors, warns))
    print(f"\n[story] saved -> {sp}  (approved={story.get('approved', False)})")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
