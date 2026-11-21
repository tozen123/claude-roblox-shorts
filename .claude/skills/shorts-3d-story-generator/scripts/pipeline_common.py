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

ENVIRONMENTS = ["town_square", "suburban_street", "water_tower", "school_hallway", "park_tree", "storm_sky", "bedroom"]
LIGHTINGS = ["day", "golden", "night", "storm"]
CAMERAS = ["wide_establishing", "low_angle_hero", "over_the_shoulder", "tight_face", "vertigo_top_down", "side_tracking", "medium_two"]
EXPRESSIONS = ["happy", "excited", "neutral", "sad", "shocked", "crying", "angry"]
SKY_EMOTIONS = ["smiling", "worried", "frowning", "crying"]
ANIMS = ["idle", "walk", "run", "float", "wave", "cheer", "sit", "talk", "sad", "reach", "hold_hands", "climb", "fall",
         "phone", "lie", "point", "laugh", "sneeze", "fly", "lift", "punch", "kick", "dodge", "roll", "trip", "grab", "throw", "cast", "land", "hit", "pushup", "block"]
FX = ["orbs", "rain", "lightning", "sparkles", "confetti", "hearts", "shockwave", "burst", "smoke", "aura", "shake",
      "fire", "fireball", "ice", "zap", "beam", "portal", "explosion"]
HAND_FX = ["fire", "ice", "zap", "glow", "none"]
PROPS = ["car", "crib", "curtains", "jar", "backpack", "table", "cake", "boulder"]
SFX = ["whoosh", "magic_chime", "pop", "phone_buzz", "text_ding", "thunder", "crowd_cheer", "sad_sting", "impact", "heartbeat",
       "fire", "ice", "zap", "punch", "thud", "poof", "boom", "riser"]
HAIR = ["short", "long", "spiky", "bun", "cap", "hood", "bald"]
MOVES = ["enter_left", "enter_right", "exit_left", "exit_right", "rise", "fall", "climb_up", "climb_down", "approach", "retreat", "drop_in", "portal_in", "sky_drop", "flee"]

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
