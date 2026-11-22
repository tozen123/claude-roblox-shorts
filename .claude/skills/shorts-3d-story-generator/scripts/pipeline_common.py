"""Shared vocabulary + targets for the shorts-3d-story-generator pipeline.

The numeric targets come from the Phase-1 analysis of the 15 reference videos
(see STYLE_BIBLE.md, section 1). Keep this file and STYLE_BIBLE.md in sync.
"""
from __future__ import annotations

import json
import re
import sys
import os
from pathlib import Path

SKILL_DIR = Path(__file__).resolve().parent.parent
REMOTION_DIR = SKILL_DIR / "remotion-app"

# ---- measured reference targets (11 "In this world/town" videos) ----
TARGET_WPM = 215            # median overall WPM incl. pauses (range 187-249)
TARGET_SECONDS = 112        # median runtime (range 104-151 for long-form)
MIN_SECONDS, MAX_SECONDS = 85, 155
MAX_SENTENCE_WORDS = 22     # reference mean 7.5, hard ceiling
ACT_BOUNDARIES = [0.12, 0.32, 0.55, 0.78]   # cumulative share of words at the end of acts 1-4
ACT_TOLERANCE = 0.07
ACT_NAMES = {
    1: "The Town Rule & Micro-Examples",
    2: "The Protagonist Duo & Sacred Ritual",
    3: "Temptation, Social Pressure & The Fatal Choice",
    4: "Betrayal, Popularity & Quiet Isolation",
    5: "Tragic Irony & Haunting Callback Ending",
}

FPS, WIDTH, HEIGHT = 60, 1080, 1920
CAPTION_STYLE = {"topPct": 0.72, "fontSize": 92, "maxWidthPct": 0.86}   # caption band ~69-75% of height (bottom part, above the Shorts UI)
CAPTION_SAFE = {"top": 0.10, "bottom": 0.80, "left": 0.05, "right": 0.95}
CAPTION_CHAR_W = 0.72       # Arial Black average advance / font-size (conservative)

# ---------------- reusable assets (single source of truth: remotion-app/src/assets/*.json)
ASSETS_DIR = SKILL_DIR / "remotion-app" / "src" / "assets"
USER_DATA = Path(os.environ.get("SHORTS_LEARNINGS_DIR") or Path.home() / ".claude" / "skill-data" / "shorts-3d-story-generator")


def _asset(name: str) -> dict:
    return json.loads((ASSETS_DIR / name).read_text(encoding="utf-8"))


FACES = _asset("faces.json")
WARDROBE = _asset("wardrobe.json")
CHAR_LIB = _asset("characters.json")
PETS = _asset("pets.json")
PET_SPECIES = list(PETS["species"])
PET_BREEDS = PETS["breeds"]
FACE_PARAMS = [k for k in FACES["params"]]
FACE_MOTION = [k for k in FACES["motion"]]
FACE_STYLES = [k for k in FACES["styles"] if not k.startswith("_")]
SHIRT_STYLES = list(WARDROBE["shirtStyles"])
PANTS_STYLES = list(WARDROBE["pantsStyles"])
ACCESSORIES = list(WARDROBE["accessories"])
SURFACES = list(WARDROBE["surfaces"]["list"])
USER_CHARS = USER_DATA / "characters.json"
USER_EXPRS = USER_DATA / "expressions.json"


def _user(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def safe_title(title: str, limit: int = 120) -> str:
    """A story title as a file name (Windows-safe, keeps spaces and case)."""
    t = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", title or "").strip().rstrip(".")
    return t[:limit].rstrip() or "short"


def character_presets() -> dict:
    """Shipped presets + the user's saved characters (user wins)."""
    return {**CHAR_LIB["presets"], **_user(USER_CHARS)}


def user_expressions() -> dict:
    return _user(USER_EXPRS)


CHAR_DEFAULTS = {"shirtStyle": "tee", "pantsStyle": "slacks", "face": "classic", "accessories": [], "scale": 1}


def pet_head(c: dict) -> float:
    """World height of a pet's head centre (Pet.tsx proportions x size)."""
    b = PET_BREEDS.get(c.get("breed") or "", {})
    species = c.get("species") or b.get("species") or "dog"
    return float(PETS["species"].get(species, {}).get("head", 1.4)) * float(c.get("size") or b.get("size") or 1.0)


def pet_head_fwd(c: dict) -> float:
    """How far in front of its feet position a pet's head is (along its facing), world units."""
    b = PET_BREEDS.get(c.get("breed") or "", {})
    species = c.get("species") or b.get("species") or "dog"
    return {"dog": 0.72, "cat": 0.4, "parrot": 0.04}.get(species, 0.6) * float(c.get("size") or b.get("size") or 1.0)


def resolve_character(c: dict) -> dict:
    """A story character may name a reusable "preset" and override any field. A pet ("species" or a pet
    "breed") keeps its fur fields; its "scale" is set so cameras, bubbles and looks aim at its head."""
    if c.get("species") or c.get("breed") in PET_BREEDS:
        b = PET_BREEDS.get(c.get("breed") or "", {})
        out = {"species": b.get("species", "dog"), **{k: v for k, v in c.items() if k != "preset"}}
        out.setdefault("name", out.get("id", "?").title())
        out.setdefault("size", b.get("size", 1.0))
        out["scale"] = round(pet_head(out) / 2.45, 3)
        return out
    base = {}
    if c.get("preset"):
        base = dict(character_presets().get(c["preset"], {}))
        base.pop("role", None) if c.get("role") else None
    out = {**CHAR_DEFAULTS, **base, **{k: v for k, v in c.items() if k != "preset"}}
    out.setdefault("name", out.get("id", "?").title())
    return out


def validate_character(c: dict) -> list[str]:
    errs = []
    cid = c.get("id", "?")
    if c.get("species") or c.get("breed") in PET_BREEDS:
        sp = c.get("species") or PET_BREEDS[c["breed"]]["species"]
        if sp not in PET_SPECIES:
            errs.append(f"character {cid}: species {sp!r} not in {PET_SPECIES}")
        if c.get("breed") and c["breed"] not in PET_BREEDS:
            errs.append(f"character {cid}: breed {c['breed']!r} not in {list(PET_BREEDS)}")
        if c.get("ears") and c["ears"] not in ("floppy", "pointed"):
            errs.append(f"character {cid}: ears must be floppy or pointed")
        return errs
    if c.get("preset") and c["preset"] not in character_presets():
        return [f"character {cid}: unknown preset {c['preset']!r} (python characters.py --list)"]
    r = resolve_character(c)
    for k in ("skin", "shirt", "pants", "hair", "hairStyle"):
        if not r.get(k):
            errs.append(f"character {cid}: needs {k} (or a preset)")
    if r.get("hairStyle") and r["hairStyle"] not in HAIR:
        errs.append(f"character {cid}: hairStyle must be one of {HAIR}")
    if r["shirtStyle"] not in SHIRT_STYLES:
        errs.append(f"character {cid}: shirtStyle {r['shirtStyle']!r} not in {SHIRT_STYLES}")
    if r["pantsStyle"] not in PANTS_STYLES:
        errs.append(f"character {cid}: pantsStyle {r['pantsStyle']!r} not in {PANTS_STYLES}")
    if r["face"] not in FACE_STYLES:
        errs.append(f"character {cid}: face {r['face']!r} not in {FACE_STYLES}")
    bad = [a for a in r.get("accessories", []) if a not in ACCESSORIES]
    if bad:
        errs.append(f"character {cid}: accessories {bad} not in {ACCESSORIES}")
    return errs


def validate_expression(name: str, d: dict) -> list[str]:
    errs = []
    if d.get("base") and d["base"] not in EXPRESSIONS:
        errs.append(f"expression {name}: base {d['base']!r} is not a built-in expression")
    for k, v in d.items():
        if k in ("base", "motion", "_doc"):
            continue
        if k not in FACE_PARAMS:
            errs.append(f"expression {name}: unknown face param {k!r} (params: {FACE_PARAMS})")
        elif not isinstance(v, (int, float)):
            errs.append(f"expression {name}: {k} must be a number")
    for k in (d.get("motion") or {}):
        if k not in FACE_MOTION:
            errs.append(f"expression {name}: unknown motion {k!r} (motion: {FACE_MOTION})")
    return errs


SET_KINDS = ("box cylinder cone sphere group house house_row tree_row lamp_row fence tree forest bush lamp bench "
             "wall road path water pond river pool water_tower bridge platform building car stall balloons bunting "
             "campfire tent rock mountain playground statue flag string_lights glow light grass sign").split()
SET_GROUNDS = ("grass", "sand", "stone", "wood", "snow", "asphalt", "tiles", "dirt", "water")


def validate_set(name: str, spec: dict, envs) -> list[str]:
    """Problems with one custom set spec (story["sets"][name])."""
    errs = []
    if spec.get("base") and spec["base"] not in envs:
        errs.append(f"set {name}: base {spec['base']!r} not a built-in environment")
    g = (spec.get("ground") or {}).get("type")
    if g and g not in SET_GROUNDS:
        errs.append(f"set {name}: ground.type {g!r} not in {SET_GROUNDS}")
    els = spec.get("elements") or []
    if not els and not spec.get("base"):
        errs.append(f"set {name}: needs \"elements\" (or a \"base\" environment to extend)")
    def walk(es, where):
        for i, e in enumerate(es):
            k = e.get("kind")
            if k not in SET_KINDS:
                errs.append(f"set {name}{where} element {i}: kind {k!r} not in the scene kit")
            if k != "group" and not isinstance(e.get("at", [0, 0]), list):
                errs.append(f"set {name}{where} element {i}: \"at\" must be [x, z] or [x, y, z]")
            if k == "group":
                walk(e.get("parts") or [], f"{where}.{i}")
    walk(els, "")
    st = spec.get("stage")
    if st is not None and not (isinstance(st, list) and len(st) == 2):
        errs.append(f"set {name}: \"stage\" must be [x, z] (where the actors stand)")
    for ax in ("x", "z"):
        b = (spec.get("bounds") or {}).get(ax)
        if b is not None and not (isinstance(b, list) and len(b) == 2 and b[0] < b[1]):
            errs.append(f"set {name}: bounds.{ax} must be [min, max]")
    return errs


ENVIRONMENTS = ["town_square", "suburban_street", "water_tower", "school_hallway", "park_tree", "storm_sky", "bedroom",
                "classroom", "beach", "underwater", "forest", "cliff", "museum", "frozen_lake", "rooftop", "stage"]
DECOR = ["none", "halloween", "winter", "party", "spooky"]
LIGHTINGS = ["day", "golden", "night", "storm"]
CAMERAS = ["wide_establishing", "low_angle_hero", "over_the_shoulder", "tight_face", "vertigo_top_down", "side_tracking", "medium_two"]
EXPRESSIONS = ["happy", "excited", "neutral", "sad", "shocked", "crying", "angry", "worried", "determined", "scared", "smug",
               "laughing", "love", "confused", "sleepy", "embarrassed", "furious", "surprised"]  # = assets/faces.json
SKY_EMOTIONS = ["smiling", "worried", "frowning", "crying"]
FIGHTS = ("grab", "strike", "kick", "dodge", "roll_under", "misdirect", "sidestep", "charge", "standoff")
ANIMS = ["idle", "walk", "run", "float", "wave", "cheer", "sit", "talk", "sad", "reach", "hold_hands", "climb", "fall",
         "phone", "lie", "point", "laugh", "sneeze", "fly", "lift", "punch", "kick", "dodge", "roll", "trip", "grab", "throw", "cast", "land", "hit", "pushup", "block", "hug", "give", "receive", "high_five", "push", "whisper", "comfort", "nod", "listen", "stance", "strike", "duck", "lunge",
         "wag", "bark", "cower", "scratch", "guard", "sleep", "jump", "ride"]
PET_ANIMS = ["wag", "bark", "cower", "scratch", "guard", "sleep", "jump"]  # pets (Pet.tsx); people ride bikes
FX = ["orbs", "rain", "lightning", "sparkles", "confetti", "hearts", "shockwave", "burst", "smoke", "aura", "shake",
      "fire", "fireball", "ice", "zap", "beam", "portal", "explosion", "water_orb", "water_stream", "tsunami", "bubbles", "splash", "debris", "rays"]
HAND_FX = ["fire", "ice", "zap", "glow", "none"]
HELD_PROPS = ["phone", "treat", "car", "jar", "backpack", "cup", "umbrella", "pan", "sword", "spear", "hammer", "bow", "shield", "lantern", "ball", "bike", "none"]
PROPS = ["car", "crib", "curtains", "jar", "backpack", "table", "cake", "boulder", "stairs", "door", "bus", "bike", "ball",
         "books", "dog", "cat", "pumpkin", "gift", "trophy", "boat", "tree", "bench", "sign"]
SFX = ["whoosh", "magic_chime", "pop", "phone_buzz", "text_ding", "thunder", "crowd_cheer", "sad_sting", "impact", "heartbeat",
       "fire", "ice", "zap", "punch", "thud", "poof", "boom", "riser", "splash", "wave"]
HAIR = ["short", "long", "spiky", "bun", "cap", "hood", "bald", "ponytail", "curly", "mohawk"]
MOVES = ["stairs_up", "enter_left", "enter_right", "exit_left", "exit_right", "rise", "fall", "climb_up", "climb_down", "approach", "retreat", "drop_in", "portal_in", "sky_drop", "flee"]

ACT_DEFAULTS = {
    1: {"env": "town_square", "lighting": "day", "sky": "smiling"},
    2: {"env": "suburban_street", "lighting": "day", "sky": "smiling"},
    3: {"env": "school_hallway", "lighting": "golden", "sky": "worried"},
    4: {"env": "water_tower", "lighting": "night", "sky": "frowning"},
    5: {"env": "storm_sky", "lighting": "storm", "sky": "crying"},
}
ACT_CAMERAS = {
    1: ["wide_establishing", "low_angle_hero", "medium_two", "tight_face", "side_tracking"],
    2: ["medium_two", "low_angle_hero", "tight_face", "over_the_shoulder", "side_tracking", "wide_establishing"],
    3: ["over_the_shoulder", "tight_face", "low_angle_hero", "medium_two", "side_tracking"],
    4: ["wide_establishing", "tight_face", "vertigo_top_down", "medium_two", "low_angle_hero"],
    5: ["low_angle_hero", "tight_face", "vertigo_top_down", "medium_two", "wide_establishing", "side_tracking"],
}

SKIN = ["#F2D3B1", "#E8B98F", "#C98E63", "#8D5A3B", "#FFE0C2", "#F6E7D8"]
SHIRT = ["#2F6FED", "#F25C9A", "#FFC83D", "#35C27B", "#8E5BEF", "#F2643D", "#27B5C9", "#E84855", "#6C7A89"]
PANTS = ["#2B2F3A", "#3A3F58", "#4A5568", "#5B4636", "#1F2937"]
HAIRC = ["#3B2A20", "#1E1A17", "#C98B3A", "#8C3B1E", "#E8D08A", "#5A4636"]


DEFAULT_VOICE = "pNInz6obpgDQGcFmaJgB"  # ElevenLabs voice; override with --voice-id / ELEVENLABS_VOICE_ID


def load_dotenv(*starts: Path) -> list[Path]:
    """Read KEY=VALUE lines from .env files (workdir, cwd and their parents, then the skill dir) into
    os.environ without overriding variables that are already set. Values are never printed."""
    seen, loaded = set(), []
    cands = []
    for s in starts:
        s = s.resolve()
        cands += [d / ".env" for d in [s, *s.parents]]
    cands.append(SKILL_DIR / ".env")
    for f in cands:
        if f in seen or not f.is_file():
            continue
        seen.add(f)
        for line in f.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.removeprefix("export ").strip()
            v = v.strip().strip('"').strip("'")
            if k and v and not os.environ.get(k):
                os.environ[k] = v
        loaded.append(f)
    return loaded


def slugify(s: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return s[:48] or "story"


def load_json(p: Path):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def save_json(p: Path, obj) -> None:
    Path(p).write_text(json.dumps(obj, indent=1, ensure_ascii=False), encoding="utf-8")


def words_of(text: str) -> list[str]:
    return re.sub(r"\s+", " ", text).strip().split()


def utf8_stdout() -> None:
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(encoding="utf-8", errors="replace")
        except Exception:  # noqa: BLE001
            pass


# ---------------------------------------------------------------- dramatic moments
DRAMA_KINDS = ["impact", "shock", "reveal", "loss", "chase"]
DRAMA_CUES = [  # (kind, weight, pattern) — what in a line makes it a moment worth a dramatic treatment
    ("impact", 3, r"\b(crack|boom|bang|crash(?:ed)?|slam(?:med)?|smash(?:ed)?|explod\w*|shatter\w*|collaps\w*|struck|punch(?:ed)?|hit|broke|roar(?:ed)?|landed|thunder (?:cracked|struck|boomed|hit|exploded)|exploded|burst)\b"),
    ("loss", 3, r"\b(gone|never came|never came back|died|dead|lost (?:him|her|it)|goodbye|nobody brings|last time|never saw)\b"),
    ("reveal", 2, r"\b(knew|turns? out|all along|the whole time|truth|secret|finally|clicked|it was (?:him|her|me|never)|wasn't attacking)\b"),
    ("shock", 2, r"\b(suddenly|except|until|realized|remembered|screamed|froze|stopped|nobody|no one|wasn't|couldn't|never|out walked|then came)\b"),
    ("chase", 2, r"\b(ran|run|running|chas\w*|rac(?:ed|ing)|fled|sprint\w*)\b"),
]


def drama_infer(text: str) -> tuple[str | None, int, str | None]:
    """(kind, score, trigger word) for one line of narration. Short punchy lines, '!' and ALL-CAPS score higher."""
    best, trig, score_by = None, None, {}
    low = text.lower()
    for kind, w, pat in DRAMA_CUES:
        m = re.search(pat, low)
        if m:
            score_by[kind] = score_by.get(kind, 0) + w
            if best is None or score_by[kind] > score_by[best]:
                best, trig = kind, text[m.start():m.end()]
    if not best:
        return None, 0, None
    sc = score_by[best]
    if "!" in text:
        sc += 1
    if len(text.split()) <= 4:
        sc += 1
    return best, sc, trig
