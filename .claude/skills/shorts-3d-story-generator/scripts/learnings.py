#!/usr/bin/env python3
"""Learnings from previous generations — recorded automatically, used automatically.

Every pipeline run (run.py) appends one record to runs.jsonl: voice + measured pace, story size,
runtime, shot stats, QA failures and auto-fixes. The digest turns that history (plus curated lessons
and lessons you add from user feedback) into a short brief that Stage 1 reads before writing, and
`effective_wpm()` calibrates the Stage 1 runtime estimate to the voice that will actually be used.

Data lives OUTSIDE the skill folder so the project copy and the global copy share it and reinstalls
never wipe it:  $SHORTS_LEARNINGS_DIR  or  ~/.claude/skill-data/shorts-3d-story-generator/

    python learnings.py --show                       # compact brief (read this before writing a story)
    python learnings.py --record --workdir DIR       # add/refresh the record for a finished run
    python learnings.py --add "lesson text"          # keep a lesson from user feedback
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import statistics
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pipeline_common as C  # noqa: E402

DATA_DIR = Path(os.environ.get("SHORTS_LEARNINGS_DIR") or Path.home() / ".claude" / "skill-data" / "shorts-3d-story-generator")
RUNS = DATA_DIR / "runs.jsonl"
LESSONS = DATA_DIR / "lessons.md"

# Lessons already learned while building and testing this skill. The code enforces most of them;
# they are listed so story writing and preview reviews do not reintroduce the problems.
CURATED = [
    "Story length: size the script with the learned WPM below, not the 215 WPM reference. ElevenLabs reads ~166 WPM; Stage 3 stretches it to ~195 at most (cap x1.18). 448 words became 139 s.",
    "Keep sentences short (mean 6-8 words): long sentences slow the voice and get split into long, static-feeling shots.",
    "Pick the story shape from all 15 references (story_archetypes.py); do not default to the Never Let Go tragedy. Most references are first person, triumphant or twist endings.",
    "Write lines literally and give each sentence its own cast: the scene director stages verbs and nouns per sentence (sneeze -> fire, lift -> car overhead, came -> villains drop in). Use moments for set/cast changes inside a beat.",
    "No piano/melodic SFX in this style: hits are low non-melodic booms, sparkles are shimmers; actions bring their own foley.",
    "Name the place in the line (at the beach, under the sea, on the roof, in class) or set env per beat: 16 sets exist; scenes should follow the story, not stay in the default town.",
    "Transitions are automatic: same set + next action = camera pan (no cut); keep hard cuts for the hook and angle changes; dips only for flashbacks/time jumps.",
    "Two-character lines need an interaction (hug, give, push, laugh_at, turn_away, fly_together...): write the verb with both names, or set visual.interaction, so the pair is staged facing each other with eye contact.",
    "Say the numbers/names you want emphasised: digits and character names get bigger captions automatically.",
    "Floating number tags only when the world rule is a visible number (show_tags: true); do not add numbers to every story.",
    "The word 'love' and a crowd_cheer SFX spawn hearts; impact spawns a shockwave + camera shake; magic_chime spawns a burst on the number tag. Use them on purpose, not on every beat.",
    "Close-ups follow the speaker of an active bubble; give dialogue beats a bubble on the speaker so the right face is framed.",
    "Back-facing actors (retreat/climb/face away) get close-ups that orbit to their face; do not fight this with rotY hacks.",
    "Captions are at the bottom (72 %); phone notifications at the top (12 %); keep bubbles short (<= 6 words) so they fit between.",
    "Preview with run.py --preview auto (one call, one contact sheet) before the full render; a full 2-minute render takes ~10 min.",
    "Rerunning Stage 3 is free: the ElevenLabs take is cached in <workdir>/.voice_cache.",
    "Do not force every place into a template: design a custom set in story_draft \"sets\" (scene kit: pieces + primitives/groups) for places the script names, with stage/bounds; preview it with set_preview.py before Stage 3.",
    "Sets must be physically plausible: objects on the ground or on a support (no water tower on a roof), flat water, walls bounding the walkable area; characters are clamped to bounds and kept out of solid footprints.",
    "Fights: one fight interaction per sentence/moment (grab, roll_under, misdirect, sidestep, charge with \"hit\": the impact word); stage taught moves twice (lesson + climax). Never leave a fight beat as two idle actors or an empty shot.",
    "Cast from the character library (characters.py --list; \"preset\" + overrides) and save strong new characters with characters.py --save; use the textured wardrobe (shirtStyle/pantsStyle/shirt2/shirtLogo/accessories) so nobody wears a flat block of colour.",
    "Faces are animated rigs: pick expressions that change on the right word (exprTimeline), give speakers a bubble or talk window so their mouth moves, and create missing expressions once with face_lab.py --new instead of settling for a near miss.",
    "Changes of place use scene transitions (sky / floor / pass) chosen by the planner; keep shots around a change >= 0.9 s so the tilt or wipe has room, otherwise it falls back to a pass or a cut.",
    "Every run ends with a thumbnail picked from the best moment (impact + strong framed face + hero + conflict): write a 2-4 word curiosity hook in story \"thumbnail\".text, check thumbnail_candidates.jpg, and override with --at when another moment is clearly stronger.",
    "Touch is solved, not posed: interactions carry hand contact points; never stage two bodies closer than ~2.2 side by side (R6 width with arms ~2.1) or hands/arms clip.",
]


def _load(p: Path):
    try:
        return json.loads(p.read_text(encoding="utf-8-sig"))
    except Exception:  # noqa: BLE001
        return None


def voice_key() -> str:
    """The voice Stage 3 will use right now (after .env loading)."""
    C.load_dotenv(Path.cwd())
    if os.environ.get("ELEVENLABS_API_KEY", "").strip():
        return "elevenlabs:" + os.environ.get("ELEVENLABS_VOICE_ID", C.DEFAULT_VOICE)
    return "sapi" if sys.platform == "win32" else "estimated"


def runs() -> list[dict]:
    if not RUNS.exists():
        return []
    out = {}
    for line in RUNS.read_text(encoding="utf-8").splitlines():
        try:
            r = json.loads(line)
        except json.JSONDecodeError:
            continue
        out[(r.get("slug"), r.get("voice_key"), r.get("words"))] = r  # latest record per run wins
    return list(out.values())


def effective_wpm(key: str | None = None) -> tuple[float, int]:
    """Median delivered WPM for the voice (after pace-fit), and how many runs it is based on."""
    key = key or voice_key()
    xs = [r["wpm"] for r in runs() if r.get("voice_key") == key and r.get("wpm")]
    if xs:
        return float(statistics.median(xs)), len(xs)
    # sensible priors before any run: ElevenLabs ~166 raw x1.18 cap; SAPI fallback ~206
    prior = 195.0 if key.startswith("elevenlabs") else 206.0 if key == "sapi" else C.TARGET_WPM
    return prior, 0


def record(wd: Path, fixes: list[str] | None = None) -> dict | None:
    wd = wd.resolve()
    story, ts = _load(wd / "story.json"), _load(wd / "timestamps.json")
    if not story or not ts:
        return None
    sb, qa, meta = _load(wd / "storyboard.json") or {}, _load(wd / "qa_report.json") or {}, _load(wd / "render_meta.json") or {}
    src = ts.get("source", "?")
    key = f"elevenlabs:{ts.get('voice')}" if src == "elevenlabs" else src
    shots = sb.get("shots", [])
    lens = [s["end"] - s["start"] for s in shots]
    rec = {
        "date": dt.date.today().isoformat(),
        "slug": wd.name,
        "title": story.get("title"),
        "voice_key": key,
        "words": ts.get("word_count"),
        "wpm": ts.get("wpm"),
        "tempo": ts.get("tempo", 1.0),
        "duration": ts.get("duration"),
        "est_seconds_stage1": (story.get("stats") or {}).get("est_seconds"),
        "beats": len(story.get("beats", [])),
        "shots": len(shots),
        "median_shot": round(statistics.median(lens), 2) if lens else None,
        "qa_pass": qa.get("pass"),
        "qa_failed": [r["check"] for r in qa.get("results", []) if not r.get("pass")],
        "fixes": fixes or [],
        "render_seconds": meta.get("seconds"),
    }
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with RUNS.open("a", encoding="utf-8") as f:
        f.write(json.dumps(rec) + "\n")
    return rec


def add_lesson(text: str) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with LESSONS.open("a", encoding="utf-8") as f:
        f.write(f"- ({dt.date.today().isoformat()}) {text.strip()}\n")


def digest() -> str:
    rs = runs()
    key = voice_key()
    wpm, n = effective_wpm(key)
    lo, hi = int(wpm * 105 / 60), int(wpm * 130 / 60)
    L = [f"LEARNINGS ({len(rs)} recorded run{'s' if len(rs) != 1 else ''}; data: {DATA_DIR})",
         f"Voice now: {key} -> pace {wpm:.0f} WPM ({'measured over ' + str(n) + ' run(s)' if n else 'prior, no runs yet'}).",
         f"Word budget: {lo}-{hi} words for 105-130 s (reference median {C.TARGET_SECONDS} s = {int(wpm * C.TARGET_SECONDS / 60)} words)."]
    by_voice: dict[str, list[dict]] = {}
    for r in rs:
        by_voice.setdefault(r.get("voice_key", "?"), []).append(r)
    for k, v in sorted(by_voice.items()):
        est_err = [r["duration"] - r["est_seconds_stage1"] for r in v if r.get("duration") and r.get("est_seconds_stage1")]
        L.append(f"  {k}: {len(v)} run(s), median {statistics.median([r['wpm'] for r in v if r.get('wpm')] or [0]):.0f} WPM, "
                 f"runtime {min(r.get('duration') or 0 for r in v):.0f}-{max(r.get('duration') or 0 for r in v):.0f} s"
                 + (f", Stage-1 estimate was off by {statistics.median(est_err):+.0f} s" if est_err else ""))
    fails = Counter(c for r in rs for c in r.get("qa_failed", []))
    fixes = Counter(c for r in rs for c in r.get("fixes", []))
    if fails:
        L.append("Recurring QA failures: " + "; ".join(f"{c} x{k}" for c, k in fails.most_common(5)))
    if fixes:
        L.append("Auto-fixes applied before: " + "; ".join(f"{c} x{k}" for c, k in fixes.most_common(5)))
    L.append("Lessons:")
    L += [f"- {x}" for x in CURATED]
    if LESSONS.exists():
        extra = [x for x in LESSONS.read_text(encoding="utf-8").splitlines() if x.strip()]
        if extra:
            L.append("From user feedback:")
            L += extra[-15:]
    return "\n".join(L)


def main() -> int:
    C.utf8_stdout()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--show", action="store_true")
    ap.add_argument("--record", action="store_true")
    ap.add_argument("--workdir", type=Path)
    ap.add_argument("--add", help="append a lesson learned from user feedback")
    a = ap.parse_args()
    if a.add:
        add_lesson(a.add)
        print(f"[learnings] lesson saved -> {LESSONS}")
    if a.record:
        if not a.workdir:
            ap.error("--record needs --workdir")
        r = record(a.workdir)
        print(f"[learnings] {'recorded ' + r['slug'] if r else 'nothing to record (no story/timestamps)'} -> {RUNS}")
    if a.show or not (a.add or a.record):
        print(digest())
    return 0


if __name__ == "__main__":
    sys.exit(main())
