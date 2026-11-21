#!/usr/bin/env python3
"""Story shapes distilled from ALL 15 reference Shorts (not just one).

The references are not one formula. They share an opening (a world rule + playful proof) and a
toolbox of craft devices, but the middle and ending follow different shapes. Pick the shape that
fits the premise, then write in that shape. Each shape maps onto the pipeline's 5 acts (the act
number drives camera pools, default lighting and the music plan), with its own share of the script.

    python story_archetypes.py            # compact catalogue (read this at Stage 1)
    python story_archetypes.py --id underdog_gift
"""
from __future__ import annotations

import argparse
import re
import sys

# shares = fraction of words per act 1..5; refs = reference titles (paraphrased structure, never copied text)
ARCHETYPES: dict[str, dict] = {
    "underdog_gift": {
        "title": "The weakest gift saves everyone",
        "refs": ["Everyone Can Fly (breath)", "Stone Gives Animal Powers (snail)", "Water And Fire (mud)", "Pets Turn Into Ghosts (goldfish)"],
        "fits": "a world where everyone has an ability and the hero's is useless, missing or mocked",
        "pov": "first person ('Me? I...'), hero names themself late or never",
        "seconds": (95, 135),
        "shares": [0.15, 0.27, 0.20, 0.25, 0.13],
        "acts": [
            "RULE: rule sentence; 'You see,' + how it works; 2-3 funny specific proofs (named townsfolk, numbers); the one limit of the rule.",
            "THE GIFT: 'Me? I got <the worst version>.' Its 2-3 pathetic details, then the ONE odd property it has (plant it plainly). The bully with the best power + the nickname ('Now everyone calls me X.'). A mentor's cryptic line (say it once).",
            "THE CRISIS: an ordinary outing turns dangerous; the bully is in trouble. Every strong power fails, one per sentence (the flyer is blown back, the fast one slips, the rope is too short).",
            "ANYONE EXCEPT ME: 'Too <X> for anyone. Anyone except me.' The odd property is exactly what is needed; the mentor's line returns and clicks; step-by-step tension in tiny sentences and counts ('Ten seconds. Twenty.'); one line of dialogue under pressure.",
            "NEW NORMAL: the crowd stares, someone claps; 'Nobody called me X again.' 'Now, every <time>, <the bully/town does a small kind ritual>.' Last line flips the rule or the nickname.",
        ],
        "ending": "triumphant + warm; last line reframes the rule ('nobody said it had to be your own')",
    },
    "hidden_truth": {
        "title": "The threat was never what it seemed",
        "refs": ["Don't Get Chased By The Horse", "Every School Has a Monster", "Mr. Smiles Finds Everyone"],
        "fits": "a feared creature, curse or rule that targets the hero",
        "pov": "first person (or close third for 40-60 s cuts)",
        "seconds": (40, 125),
        "shares": [0.18, 0.24, 0.18, 0.25, 0.15],
        "acts": [
            "RULE + FEAR: the rule; 'You see,' what happens to victims; how the town copes (funny precautions, one absurd legend with a year).",
            "SINGLED OUT: 'And me? I'm the one it picks.' Isolation. Plant 2-3 clues as an odd object/trait list ('Always warm. Never cracked. Since I was three.'). A relative's saying that points at the truth.",
            "THE NIGHT: the hero faces it alone; world goes uncanny (things freeze, lights change); the chase in place-list sentences ('Past the bakery. Past the church.').",
            "THE REVEAL: cornered, the threat reaches — not for the hero but for the clue. The saying + the clue list return and click ('He was never chasing me. He was chasing <X>.'). The hero gives/does the one right thing.",
            "PEACE: the threat becomes an ally; 'Now we <do the ritual> together.' Final wry line.",
        ],
        "ending": "relief + friendship with the former threat; wry final line",
    },
    "secret_origin": {
        "title": "Who I really am",
        "refs": ["Don't Cross The Blue Line"],
        "fits": "a forbidden place/line, a missing parent, a hero who has always been a bit different",
        "pov": "first person",
        "seconds": (95, 130),
        "shares": [0.15, 0.25, 0.18, 0.27, 0.15],
        "acts": [
            "RULE: the forbidden line and what happens to those who cross; how people live with it.",
            "THE ODD KID: habits that hide something (always wears a hood); body clues listed plainly; the friend who teases; the one thing the missing parent left.",
            "THE BREAK: the friend is in danger beyond the line; everyone else obeys the rule; 'I jumped.'",
            "TRANSFORMATION: crossing reveals the secret (the body clue activates); a wondrous new place in one breathless list; the ruler there; the keepsake is recognised; the parent revealed.",
            "HOME, CHANGED: the friend saved; the hero stops hiding ('I took my hood off'); 'And every <day>, I <visit the parent>.'",
        ],
        "ending": "wonder + belonging; the hiding habit is dropped",
    },
    "the_warning": {
        "title": "The quiet kid who saw it coming",
        "refs": ["The Ocean Pulls Back"],
        "fits": "a rare event/festival that everyone enjoys, and a hobby nobody respects",
        "pov": "first person",
        "seconds": (100, 140),
        "shares": [0.20, 0.20, 0.20, 0.27, 0.13],
        "acts": [
            "RULE + SPECTACLE: the rare event; preparations; 2-3 delightful details; the one safety rule. 'But here's the weird part:' an omen.",
            "THE HOBBY: 'My name is X. I collect <Y>.' Mockery of the hobby. An heirloom + the elder's saying about it.",
            "THE EVENT: wonder montage; the hero goes farthest; the omen returns, multiplied — hours early.",
            "THE ALARM: realisation in short sentences; nobody hears; the heirloom used; mass escape montage (families, dads, grandmas); last-second rescue of the hero.",
            "COUNT + LEGACY: 'Every family. Every kid. Everyone made it.' The heirloom honoured; a promise for next time.",
        ],
        "ending": "collective relief; the mocked hobby becomes the town's safeguard",
    },
    "tragic_sacrifice": {
        "title": "The gift given away (tragedy)",
        "refs": ["Never Let Go"],
        "fits": "a shared or transferable gift between two close friends",
        "pov": "third person, named duo",
        "seconds": (110, 155),
        "shares": [0.12, 0.20, 0.23, 0.23, 0.22],
        "acts": [
            "RULE: the shared/limited gift; funny proofs of half-power; the irreversible catch.",
            "THE DUO + RITUAL: names; place + time + two of an object; 2-3 loyalty jokes; a promise phrase both say.",
            "THE ASK: mockery; one drifts; the selfish ask; the gift handed over (visible transfer).",
            "THE DRIFT: fame montage; NIGHT 1/2/3; the giver keeps the ritual alone.",
            "TOO LATE: storm; ignored call; gentle text; the given-away thing 'would have been enough'; the ritual repeated alone, last line repeats its detail.",
        ],
        "ending": "tragic callback; use only when the premise is about giving something up",
    },
    "dark_twist": {
        "title": "The friend was the villain (or the narrator was)",
        "refs": ["Never Sleep With A Controller", "The Night Exhibits"],
        "fits": "games, museums, curses, heists — a guide or narrator who knows too much",
        "pov": "first person; the narrator may be unreliable",
        "seconds": (100, 165),
        "shares": [0.16, 0.24, 0.22, 0.23, 0.15],
        "acts": [
            "RULE: how the world/trap works (lives, one night a year); the one power only the hero has.",
            "THE GUIDE/CREW: an expert companion who knows everything; a fun montage of skills; one small wrongness noticed (no name over his head; nothing chases me).",
            "THE GOAL: the last level/the prize; the companion pushes ('Don't worry about it.').",
            "THE TURN: the wrongness clicks; transformation or trap revealed; the hero uses the one rule-power (pause) — or the narrator's plan completes.",
            "EERIE CODA: the world after; the villain still waiting ('He's still up there. Paused.') or the narrator's chilling contentment.",
        ],
        "ending": "eerie/bittersweet; last line is short and cold",
    },
    "pov_chaos": {
        "title": "I woke up in history (slapstick POV)",
        "refs": ["I Became A Roman Soldier", "I Woke Up As A Soldier", "I Woke Up On A Gigantic Ship"],
        "fits": "time travel, history, 'I woke up as...' premises; 40-60 s",
        "pov": "first person, present-feeling past tense, breathless",
        "seconds": (35, 70),
        "shares": [0.15, 0.20, 0.25, 0.25, 0.15],
        "acts": [
            "COLD OPEN: 'I woke up <somewhere absurd>.' The realisation of where/when.",
            "THE ORDER: someone yells an order; the hero does the opposite out of panic.",
            "CHAIN REACTION: accident after accident ('tripped, rolled, accidentally grabbed...'), each causing the next.",
            "ACCIDENTAL HERO: the chain topples the enemy/fate; everyone misreads it as bravery (or history refuses to change).",
            "PUNCHLINE: the quote that crowns the mistake, or 'And then I woke up.' / a cliffhanger.",
        ],
        "ending": "comic punchline or cliffhanger; no 'In this world' hook",
    },
}

DEVICES = [
    ("rule hook", "first sentence states the world rule (8-16 words) — 'In this world/town, ...' (pov_chaos: 'I woke up ...')"),
    ("you see", "'You see,' right after the rule to explain how it works"),
    ("specific proofs", "2-3 tiny, funny, concrete examples with names/numbers ('Mr. Finch found a chest. Full of sand. He's still happy about it.')"),
    ("weird part", "'But here's the weird part.' / an omen that something is off"),
    ("self-intro", "'Me? I ...' or 'My name is X.' — the hero's place in the rule"),
    ("nickname", "the insult name ('Now everyone calls me X.') — paid off at the end"),
    ("mentor line", "a cryptic saying from a grandparent/parent, repeated 2-3 times and clicking at the climax"),
    ("plant + payoff", "an object or trait listed early in plain words that becomes the solution"),
    ("one by one", "everyone else's attempts fail, one sentence each, before the hero acts"),
    ("anyone except me", "'Nobody could. Nobody except me.'"),
    ("micro-beats", "climax in 1-4-word sentences, counts, onomatopoeia ('Crack!', 'Three seconds. Five. Seven.')"),
    ("now ending", "'Now, every <day>, ...' — the new ritual, then a last line that flips the rule or nickname"),
]


def catalogue() -> str:
    L = ["STORY SHAPES (from all 15 references; pick ONE that fits the premise — do not default to tragedy):"]
    for k, a in ARCHETYPES.items():
        lo, hi = a["seconds"]
        L.append(f"- {k}: {a['title']} [{lo}-{hi}s, {a['pov']}] fits: {a['fits']}. Refs: {', '.join(a['refs'])}.")
    L.append("Craft devices the references reuse (aim for 7+):")
    L += [f"  * {n}: {d}" for n, d in DEVICES]
    L.append("Voice: mostly first person; sentences 3-9 words; concrete nouns over adjectives; humour in Act 1 even in sad stories.")
    L.append("Detail of one shape: python story_archetypes.py --id <shape>")
    return "\n".join(L)


def detail(k: str) -> str:
    a = ARCHETYPES[k]
    L = [f"{k} — {a['title']} ({a['seconds'][0]}-{a['seconds'][1]} s, {a['pov']})", f"Ending: {a['ending']}"]
    for i, (txt, sh) in enumerate(zip(a["acts"], a["shares"]), 1):
        L.append(f"Act {i} (~{sh:.0%}): {txt}")
    return "\n".join(L)


def cumulative(k: str) -> list[float]:
    out, c = [], 0.0
    for s in ARCHETYPES[k]["shares"][:4]:
        c += s
        out.append(round(c, 3))
    return out


def device_report(story: dict) -> tuple[list[str], list[str]]:
    """Heuristic check of which reference craft devices the script uses (found, missing)."""
    beats = story.get("beats", [])
    text = " ".join(b.get("text", "") for b in beats)
    low = text.lower()
    last = " ".join(b.get("text", "") for b in beats if b.get("act") == 5).lower()
    sents = [s.strip().lower() for s in re.split(r"(?<=[.!?])\s+", text) if len(s.split()) >= 3]
    grams = {}
    for i, b in enumerate(beats):
        w = re.findall(r"[a-z']+", b.get("text", "").lower())
        for j in range(len(w) - 3):
            grams.setdefault(" ".join(w[j:j + 4]), set()).add(i)
    checks = {
        "rule hook": bool(re.match(r"\s*(in this (world|town)|i (woke|traveled|travelled))", low)),
        "you see": "you see" in low,
        "specific proofs": len(re.findall(r"\d", " ".join(b["text"] for b in beats if b.get("act") == 1))) > 0 or sum(1 for b in beats if b.get("act") == 1) >= 3,
        "weird part": "weird part" in low or "here's the thing" in low or "but here's" in low,
        "self-intro": bool(re.search(r"\bme\? i\b|\bmy name is\b|\bme\?", low)),
        "nickname": bool(re.search(r"\bcall(s|ed)? (me|him|her)\b|\bnew name\b", low)),
        "mentor line": any(len(v) >= 2 for v in grams.values()),
        "plant + payoff": bool(re.search(r"\balways\b.*\bnever\b|\bsince i was\b|\bleft me\b|\bgave me\b", low)),
        "one by one": len(re.findall(r"\b(tried|couldn't|slipped|tripped|too short|bounced|missed|failed|went out|went cold|dropped)\b", low)) >= 2,
        "anyone except me": bool(re.search(r"\b(anyone|nobody|no one|not one)\b[^.]*\.\s*\b\w*\s*except\b|\bexcept (me|him|her|the|one)\b", low)),
        "micro-beats": len([s for s in sents if len(s.split()) <= 4]) >= 4 or bool(re.search(r"\b(crack|boom|splat|whoosh|bang|crash)!", low)),
        "now ending": bool(re.search(r"\bnow,? (every|we|he|she|they|i)\b|\bnobody called\b", last)),
    }
    found = [k for k, v in checks.items() if v]
    missing = [k for k, v in checks.items() if not v]
    return found, missing


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--id", choices=list(ARCHETYPES))
    a = ap.parse_args()
    print(detail(a.id) if a.id else catalogue())
    return 0


if __name__ == "__main__":
    sys.exit(main())
