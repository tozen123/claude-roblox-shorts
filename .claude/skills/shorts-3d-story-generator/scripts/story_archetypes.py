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

    # ---------------------------------------------------------------- beyond the 15 references
    # Proven short-form story engines that are NOT in the reference set, adapted to the same
    # "In this world" opening, act mapping and craft devices.
    "loophole": {
        "title": "The kid who read the rule literally",
        "refs": ["genre: rule-loophole twist (cf. the last line of Everyone Can Fly)"],
        "fits": "any absolute world rule ('you can only...', 'never...', 'as long as...')",
        "pov": "first person, smug-then-humble",
        "seconds": (85, 125),
        "shares": [0.16, 0.22, 0.22, 0.25, 0.15],
        "hook": "In this world, <absolute rule>. Nobody has ever found a way around it.",
        "acts": [
            "RULE: the rule; 'You see,' how strictly it is enforced; 2-3 funny examples of people obeying it to absurd lengths.",
            "THE READING: the hero notices the exact wording ('It never says...'); a small, harmless test that works; tells only one friend.",
            "ESCALATION: the loophole spreads (kids copy it); consequences get bigger; the authority (council, principal, the rule-keeper) notices.",
            "TRIAL: confronted, the hero is about to be punished — until a crisis the rule itself can't handle, and only the loophole saves everyone.",
            "NEW WORDING: the rule is rewritten with the hero's words; 'Now, every <kid> learns <the wording>.' Last line = the rule re-read with the loophole.",
        ],
        "ending": "clever triumph; last line repeats the rule with the hidden word stressed",
        "tags": "only if the rule is a visible counter",
    },
    "time_loop": {
        "title": "Same day, until I fix it",
        "refs": ["genre: time loop (Groundhog Day shape)"],
        "fits": "birthdays, test days, a disaster day, 'you get one day to...'",
        "pov": "first person, deadpan",
        "seconds": (90, 135),
        "shares": [0.14, 0.20, 0.28, 0.24, 0.14],
        "hook": "In this world, if you <fail at X> before midnight, you wake up on the same morning. I'm on day <N>.",
        "acts": [
            "RULE + DAY COUNT: the loop rule; how others usually escape in one or two tries; 'I'm on day 214.' (badge: DAY 214).",
            "THE DAY: the same morning beats listed (dog, toast, the bully at 8:02) — the viewer learns the pattern so repeats can be skipped later.",
            "FAILED FIXES: rapid montage of attempts, one sentence each, DAY badges jumping (DAY 3, DAY 90, DAY 211); funny, then desperate.",
            "THE REAL FIX: noticing the one person everyone ignores; the fix was kindness/honesty, not winning; doing the day right, beat by beat.",
            "TOMORROW: waking up and it's finally the next day; the ignored person is now beside them; last line flips the day count ('Day one.').",
        ],
        "ending": "relief + warmth; final DAY 1 / 'tomorrow' beat",
        "tags": "no tags; use DAY badges",
    },
    "wish_backfire": {
        "title": "Be careful what you wish for",
        "refs": ["genre: monkey's paw / literal wish"],
        "fits": "wishes, genies, birthday candles, apps that grant anything",
        "pov": "first person, regretful",
        "seconds": (85, 125),
        "shares": [0.15, 0.20, 0.25, 0.25, 0.15],
        "hook": "In this world, on your <occasion>, you get one wish. It always comes true. Exactly.",
        "acts": [
            "RULE: one wish, granted word-for-word; funny examples of careless wishes (a man wished to be rich and became a bag of coins).",
            "THE WISH: why the hero wants it (one hurt); the wish said out loud, slightly too broad.",
            "IT WORKS: the dream comes true; montage; then small cracks that follow the exact words.",
            "THE COST: the literal meaning lands on someone they love; the wish can't be taken back — unless... the hero finds the one word to use against it.",
            "UN-WISHED: they give up the dream to fix it; what they keep is better than the wish. Last line rephrases the wish.",
        ],
        "ending": "bittersweet wisdom; the final line rewords the wish correctly",
        "tags": "rarely",
    },
    "swap": {
        "title": "One day in their shoes",
        "refs": ["genre: body/role swap (Freaky Friday shape)"],
        "fits": "bullies, parents, rivals, siblings; 'on your 12th birthday you swap with...'",
        "pov": "first person",
        "seconds": (90, 130),
        "shares": [0.14, 0.18, 0.26, 0.27, 0.15],
        "hook": "In this world, once a year, you wake up in the body of the person who hurt you most.",
        "acts": [
            "RULE: the swap rule; funny examples (a cat and a mailman); it ends at sunset.",
            "THE ENEMY: who the hero swaps with and why they hate them (one sharp memory).",
            "IN THEIR LIFE: comedy of mismatch (wrong voice, wrong power, wrong locker); then the hidden pain discovered (empty house, the note on the fridge).",
            "THE CHOICE: using the swapped body to fix the other's problem (or defend them) before sunset.",
            "SUNSET: swapped back; the enemy knows what they did; a small new ritual between them. Last line reframes 'the person who hurt you most'.",
        ],
        "ending": "empathy + friendship; last line flips the rule's wording",
        "tags": "no",
    },
    "secret_helper": {
        "title": "Someone was helping me all along",
        "refs": ["genre: hidden guardian reveal (cf. the grandma's jars in Everyone Can Fly)"],
        "fits": "luck, ghosts, guardians, pets, a quiet parent, an 'unlucky' kid who never gets hurt",
        "pov": "first person",
        "seconds": (90, 130),
        "shares": [0.15, 0.25, 0.20, 0.25, 0.15],
        "hook": "In this world, everyone has a guardian. Mine never showed up.",
        "acts": [
            "RULE: everyone has a <guardian/luck/charm>; funny examples of what they do.",
            "ALONE: the hero has none; mockery; small lucky things listed without comment (the umbrella always there, the bus always late when they are).",
            "THE DANGER: real trouble; no guardian comes; everyone else's guardians fail or freeze.",
            "THE REVEAL: someone steps in — the quiet person from the background (grandpa, the janitor, the old dog) — and every 'lucky' thing from Act 2 replays in one list.",
            "THANK YOU: the hero now does the same for someone else, quietly. Last line: 'My guardian showed up. He'd been there the whole time.'",
        ],
        "ending": "tearjerker warmth; the clue list from Act 2 replayed",
        "tags": "no",
    },
    "forbidden_pair": {
        "title": "The two who were never allowed to meet",
        "refs": ["genre: Romeo-and-Juliet friendship (cf. Water And Fire, Blue Line)"],
        "fits": "two sides, kingdoms, species, elements, day/night people",
        "pov": "first person (one of the pair)",
        "seconds": (95, 135),
        "shares": [0.16, 0.24, 0.20, 0.25, 0.15],
        "hook": "In this world, <A> and <B> can never touch. If they do, <consequence>.",
        "acts": [
            "RULE: the two sides; why touching is dangerous; funny border habits.",
            "THE OTHER ONE: the hero meets someone from the other side through a gap (fence, river, wall); a secret ritual of two objects passed across.",
            "DISCOVERED: the adults find out; separation; the border gets stronger.",
            "THE TOUCH: a disaster only the two together can stop; they break the rule on purpose — and the 'consequence' turns out to be something new (a combined power).",
            "THE BRIDGE: the border becomes a meeting place; 'Now, every <day>, <both sides> ...'. Last line restates the rule, now harmless.",
        ],
        "ending": "hopeful; the forbidden touch becomes the solution",
        "tags": "no",
    },
    "fake_it": {
        "title": "Everyone thinks I'm the strongest",
        "refs": ["genre: lie that escalates (impostor comedy)"],
        "fits": "powers, rankings, fame; a kid with nothing who gets mistaken for the best",
        "pov": "first person, panicky",
        "seconds": (80, 120),
        "shares": [0.14, 0.24, 0.24, 0.24, 0.14],
        "hook": "In this world, your power is decided by a test. Mine broke the machine.",
        "acts": [
            "RULE: the test/ranking; funny examples of rankings deciding everything.",
            "THE MISTAKE: an accident makes everyone believe the hero is the strongest; the hero doesn't correct it; perks pile up.",
            "THE LIE GROWS: each bluff needs a bigger bluff; near misses told as quick gags; the real threat is announced and everyone expects the hero to face it.",
            "THE REAL FIGHT: no power, just wits; a clever, funny plan built from the bluffs; it works — partly.",
            "THE TRUTH: the hero confesses; the crowd doesn't care, the plan was the power. Last line: the machine's verdict reread.",
        ],
        "ending": "comic triumph + honesty",
        "tags": "yes if the ranking is a visible number",
    },
    "karma": {
        "title": "The rule always pays you back",
        "refs": ["genre: instant karma"],
        "fits": "bullies, cheaters, mean rich kids; worlds where actions bounce back",
        "pov": "first person observer",
        "seconds": (75, 115),
        "shares": [0.16, 0.24, 0.24, 0.22, 0.14],
        "hook": "In this world, whatever you do to someone happens to you the next day.",
        "acts": [
            "RULE: what you do comes back; funny examples (a girl who pushed someone in a puddle...).",
            "THE BULLY: the one kid who found a way to avoid it (makes others do the dirty work); the hero is his target.",
            "PILE-UP: everything he dodged is quietly stacking up; clues (his shadow is late, his clock is wrong).",
            "THE BILL: it all comes back at once in one day — comic, then scary; the hero is the only one who helps him.",
            "KINDNESS RETURNED: the next day, the hero's kindness comes back too. Last line reverses the rule into a promise.",
        ],
        "ending": "satisfying justice, then grace",
        "tags": "no",
    },
    "countdown": {
        "title": "Everyone has a timer. Mine is different.",
        "refs": ["genre: countdown mystery (cf. the number rule of the duo stories)"],
        "fits": "timers, clocks, days-left, battery or hearts over heads",
        "pov": "first person",
        "seconds": (90, 135),
        "shares": [0.15, 0.22, 0.23, 0.25, 0.15],
        "hook": "In this world, everyone has a timer over their head. When it hits zero, <event>.",
        "acts": [
            "RULE: the timer and what zero means (soulmate, superpower, moving day...); funny examples.",
            "MINE IS WRONG: the hero's timer is broken (counting up, frozen, someone else's name); everyone guesses why.",
            "THE CHASE: the timer starts moving fast; the hero tries to find out what it counts; false leads.",
            "ZERO: the timer hits zero at the exact moment someone needs them — the timer was counting to the moment they'd save someone.",
            "AFTER ZERO: a new timer starts (counting up together with someone). Last line reinterprets the timer.",
        ],
        "ending": "reveal + warmth",
        "tags": "yes — the timer IS the rule",
    },
    "last_who_remembers": {
        "title": "I'm the only one who remembers",
        "refs": ["genre: memory mystery"],
        "fits": "forgetting, erasing, a world that resets, a vanished person",
        "pov": "first person, uneasy",
        "seconds": (90, 135),
        "shares": [0.14, 0.22, 0.24, 0.26, 0.14],
        "hook": "In this world, every night at midnight, everyone forgets one person. Last night it was my sister.",
        "acts": [
            "RULE: the forgetting; how people cope (notes, tattoos, photos); funny examples.",
            "THE MISSING ONE: the hero remembers someone nobody else does; the proof list (two toothbrushes, a bed nobody sleeps in).",
            "NOBODY BELIEVES: parents, friends, the teacher; the hero's own memory starts slipping; one object keeps it alive.",
            "THE WAY BACK: the object/ritual is used to bring them back (say the name at midnight, finish the song...).",
            "REMEMBERED: they are back; now the whole family keeps the ritual. Last line repeats the hook with the name.",
        ],
        "ending": "emotional relief; or a chilling last-line twist (now someone forgets the hero)",
        "tags": "no",
    },
}

HOOKS = {
    "underdog_gift": "In this world, everyone is born with <gift>. Except me.",
    "hidden_truth": "In this world, every <time>, <the feared thing> picks one kid. It always picks me.",
    "secret_origin": "In this world, <A> and <B> must never meet. I've always been a little different.",
    "the_warning": "In this world, once every <N> years, <wonderful event>. This time, something was wrong.",
    "tragic_sacrifice": "In this world, every pair of <bond> shares one <gift>.",
    "dark_twist": "In this world, if you <do X>, you <get trapped>. And only <you> can <one power>.",
    "pov_chaos": "I woke up <somewhere in history> and immediately made it worse.",
}
TAGS = {
    "underdog_gift": "only if the gift is a visible number/level",
    "hidden_truth": "no", "secret_origin": "no", "the_warning": "no",
    "tragic_sacrifice": "only if the shared gift is visible", "dark_twist": "only for game-style lives/names", "pov_chaos": "no",
}
for _k, _v in HOOKS.items():
    ARCHETYPES[_k].setdefault("hook", _v)
for _k, _v in TAGS.items():
    ARCHETYPES[_k].setdefault("tags", _v)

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
    ("full circle", "the last line echoes the first line's words with a new meaning (the rewatch trigger)"),
]

RETENTION = [
    "0-2 s: the rule in one sentence that creates a question (who breaks it? what's the catch?).",
    "DRAMA: plan >= 2 dramatic moments (impact, shock, reveal, loss, chase) and make the HOOK one of them: open on an image that grabs in the first 2 s (a cold open on the climax, an action mid-swing, a crash on the rule's key word); the climax and the last line are the usual others. Mark them \"drama\" on the beat/moment.",
    "By 8 s: the hero's problem with the rule ('Except me.' / 'Mine is different.').",
    "Every 10-15 s: a new reveal, reversal or escalation; never two calm beats in a row.",
    "Open a loop before closing one ('But here's the weird part...').",
    "Specific beats generic: a name, a number, an object, a time of day.",
    "One line of spoken dialogue per act, max 6 words, so it fits a bubble.",
    "The last line must make the first line mean something new.",
]

SHAPE_HINTS = [
    ("pov_chaos", r"\bi (woke|became|traveled|travelled)\b|\btime travel|\bhistory\b|\bin \d{3,4}\b"),
    ("time_loop", r"\bloop\b|\bsame day\b|\bover and over\b|\brepeat"),
    ("wish_backfire", r"\bwish|\bgenie\b|\bgranted\b"),
    ("swap", r"\bswap|\bswitch (bodies|places)\b|\bbody of\b|\btrade places\b"),
    ("countdown", r"\btimer\b|\bcountdown\b|\bclock over\b|\bdays left\b|\bexpires?\b"),
    ("last_who_remembers", r"\bforget|\bremember|\berased?\b|\bvanish"),
    ("karma", r"\bkarma\b|\bcomes back\b|\bhappens to you\b|\bbully\b"),
    ("fake_it", r"\bpretend|\bfake\b|\blie\b|\beveryone thinks\b|\bmistaken"),
    ("forbidden_pair", r"\bnever (meet|touch|mix)\b|\btwo (kingdoms|sides|tribes)\b|\benem(y|ies)\b"),
    ("secret_helper", r"\bguardian\b|\bluck(y)?\b|\bwatch(es|ing)? over\b|\binvisible\b"),
    ("loophole", r"\bas long as\b|\bonly if\b|\bmust never\b|\bnever allowed\b|\brule\b"),
    ("the_warning", r"\bevery \d+ years\b|\bonce (a|every)\b|\bfestival\b|\btide\b|\beclipse\b"),
    ("dark_twist", r"\bgame\b|\bmuseum\b|\bheist\b|\btrap\b|\bstuck\b"),
    ("secret_origin", r"\bforbidden\b|\bnever cross\b|\bmother\b|\bfather\b|\breal (mom|dad|parent)"),
    ("tragic_sacrifice", r"\bshare|\bhalf\b|\bgive (away|up)\b|\btrade\b|\bsacrific"),
    ("hidden_truth", r"\bmonster\b|\bchase|\bcurse|\bhaunt|\bpicks\b|\bghost\b"),
    ("underdog_gift", r"\bexcept\b|\bworst\b|\bweakest\b|\buseless\b|\bno power|\bpowerless\b|\bwithout (one|a power)"),
]


_STOPW = set("a an the and or of to in on at for with your you their them they is are be it its one any who what that this "
              "where when from into over under kid kids someone people world town everyone only knows every".split())


def rank(prompt: str) -> list[tuple[str, float, list[str]]]:
    """All shapes ranked for a premise: keyword cues (strong) + overlap with the shape's 'fits' text (weak).
    This only orders the candidates; the writer still pitches several and chooses with the rubric."""
    low = prompt.lower()
    words = set(re.findall(r"[a-z']+", low)) - _STOPW
    hints = dict(SHAPE_HINTS)
    out = []
    for k, a in ARCHETYPES.items():
        cues = sorted({m.group(0).strip() for m in re.finditer(hints.get(k, r"$^"), low)})
        fit = sorted(words & (set(re.findall(r"[a-z']+", (a["fits"] + " " + a["title"]).lower())) - _STOPW))
        out.append((k, 2.0 * len(cues) + 0.5 * len(fit), cues + [f"~{w}" for w in fit]))
    order = list(ARCHETYPES)
    out.sort(key=lambda x: (-x[1], order.index(x[0])))
    return out


def suggest(prompt: str, n: int = 3) -> list[str]:
    return [k for k, _, _ in rank(prompt)[:n]]


RUBRIC = [
    ("fit", "the premise's own mechanic drives every act (no bolted-on rule)"),
    ("twist", "the ending is surprising yet inevitable: the viewer could have guessed from a planted clue"),
    ("payoff", "the emotional payoff is strong (laugh, gasp or lump in the throat) and lands in the last 10 s"),
    ("hook", "the first sentence creates a question a scroller must answer"),
    ("visual", "the key beats can be SHOWN with the available sets, anims, FX and UI (not only told)"),
]


def pitch_sheet(prompt: str, n: int = 5) -> str:
    """What the writer must think through before choosing (printed by 01_generate_story.py --prompt)."""
    r = rank(prompt)
    L = [f"SHAPE CHOICE for: {prompt}",
         "Think before writing. For at least 3 shapes (the top candidates below, plus any other that could surprise more):",
         "  1. write a one-line logline in that shape for THIS premise,",
         "  2. name its twist/ending in one line,",
         "  3. score it 1-5 on each rubric line, total out of 25,",
         "then choose the best (or a combination of two) and record it as \"shape_choice\" in story_draft.json:",
         '  {"considered": [{"shape": "...", "logline": "...", "twist": "...", "score": 21}, ...], "chosen": "<shape>", "why": "<one sentence>"}',
         "Rubric: " + "; ".join(f"{k} = {v}" for k, v in RUBRIC),
         "",
         "Ranked by premise cues (a starting point, not a verdict):"]
    for k, sc, cues in r[:n]:
        a = ARCHETYPES[k]
        L.append(f"- {k} ({sc:.1f}; cues: {', '.join(cues) or 'none'}): {a['title']}. Hook: \"{a.get('hook', '')}\" Ending: {a['ending']}.")
    L.append("Other shapes: " + ", ".join(k for k, _, _ in r[n:]))
    return "\n".join(L)


def catalogue() -> str:
    L = [f"STORY SHAPES ({len(ARCHETYPES)}; the first 7 come from the 15 references, the rest are proven short-form engines).",
         "Pick ONE that fits the premise and gives the most surprising ending; never default to tragedy. Combining two is fine",
         "(e.g. underdog_gift + hidden_truth) if the acts stay clear."]
    for k, a in ARCHETYPES.items():
        lo, hi = a["seconds"]
        L.append(f"- {k}: {a['title']} [{lo}-{hi}s] fits: {a['fits']}. Hook: \"{a.get('hook', '')}\" Tags: {a.get('tags', 'no')}.")
    L.append("Retention rules:")
    L += [f"  * {r}" for r in RETENTION]
    L.append("Floating number tags: OFF by default; set \"show_tags\": true only when the world rule is a visible number/word over heads.")
    L.append("Craft devices the references reuse (aim for 8+):")
    L += [f"  * {n}: {d}" for n, d in DEVICES]
    L.append("Voice: mostly first person; sentences 3-9 words; concrete nouns over adjectives; humour in Act 1 even in sad stories.")
    L.append("Detail of one shape: python story_archetypes.py --id <shape>")
    return "\n".join(L)


def detail(k: str) -> str:
    a = ARCHETYPES[k]
    L = [f"{k} — {a['title']} ({a['seconds'][0]}-{a['seconds'][1]} s, {a['pov']}); like: {', '.join(a['refs'])}",
         f"Hook: {a.get('hook', '')}", f"Ending: {a['ending']}", f"Number tags: {a.get('tags', 'no')}"]
    for i, (txt, sh) in enumerate(zip(a["acts"], a["shares"]), 1):
        L.append(f"Act {i} (~{sh:.0%}): {txt}")
    return "\n".join(L)


def cumulative(k: str) -> list[float]:
    out, c = [], 0.0
    for s in ARCHETYPES[k]["shares"][:4]:
        c += s
        out.append(round(c, 3))
    return out


STOP = set("the a an and of to in is was it i my me you your he she his her they their this that on at for with be are".split())


def _full_circle(beats: list[dict]) -> bool:
    if len(beats) < 2:
        return False
    first = set(re.findall(r"[a-z']+", beats[0].get("text", "").lower())) - STOP
    last = set(re.findall(r"[a-z']+", beats[-1].get("text", "").lower())) - STOP
    return len(first & last) >= 2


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
        "full circle": _full_circle(beats),
    }
    found = [k for k, v in checks.items() if v]
    missing = [k for k, v in checks.items() if not v]
    return found, missing


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--id", choices=list(ARCHETYPES))
    ap.add_argument("--pitch", help="premise: print the ranked candidates + the shape-choice task and rubric")
    a = ap.parse_args()
    print(detail(a.id) if a.id else pitch_sheet(a.pitch) if a.pitch else catalogue())
    return 0


if __name__ == "__main__":
    sys.exit(main())
