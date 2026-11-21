---
name: shorts-3d-story-generator
description: >-
  Turns a one-line premise into a finished 1080x1920 60 fps vertical 3D story Short in the viral
  "In this town…/In this world…" format: Roblox-style R6 characters, an expressive sun/moon sky,
  word-by-word captions, ElevenLabs narration with exact word timestamps, looped music bed and SFX,
  rendered deterministically with Three.js + React Three Fiber inside Remotion, then audited by an
  automated QA validator. Includes a mandatory human Story Approval Gate before any voice or render
  work, and learns from previous generations. Use when the user asks for a story short, a YouTube
  Short or TikTok story video, an "In this town" / "In this world" story, or a Roblox-style 3D
  animated short from a premise.
---

# shorts-3d-story-generator

**story → APPROVAL GATE → voice → storyboard → assets → render → QA**, with learnings fed back.

`<SKILL_DIR>` = the folder containing this file. Run commands from the user's project folder;
outputs go to `./shorts-output/<slug>/` (the workdir). `S="<SKILL_DIR>/scripts"` below.

Needs Python 3.10+ (`numpy scipy opencv-python pillow requests`), ffmpeg/ffprobe, Node 18+ (first
render installs `remotion-app` deps itself). `ELEVENLABS_API_KEY` comes from the environment or a
`.env` in the workdir/project (or a parent) — never print it. Without a key an offline voice is used:
tell the user it is preview-quality only.

## STAGE 1 — Story

1. Read what previous generations taught (short; calibrated word budget for the current voice):
   `python "$S/learnings.py"`
2. **Think about the shape before writing.** `python "$S/01_generate_story.py" --prompt "<premise>"`
   creates the workdir and prints the pitch sheet (all 17 shapes ranked by the premise's cues, the
   rubric) and the catalogue. Then reason it out:
   - Pitch at least 3 shapes for THIS premise (top candidates + any that could surprise more,
     including a combination like `underdog_gift+secret_helper`): one-line logline + its twist.
   - Score each 1–5 on fit, twist, payoff, hook, visual (/25). Prefer the surprising-yet-inevitable
     ending over the obvious one; the cue ranking is a starting point, not a verdict.
   - Choose, then load that shape's act spine: `python "$S/story_archetypes.py" --id <shape>`.
   - Record it in the draft as `"shape_choice": {"considered": [{"shape", "logline", "twist",
     "score"}...], "chosen": "<shape or a+b>", "why": "<one sentence>"}` (validated; shown on the card).
3. **You are the author.** Write `shorts-output/<slug>/story_draft.json` with `"archetype": "<shape>"`,
   sized to the learned word budget and the chosen shape's runtime range:
   - Follow the shape's five acts and ending formula.
   - Voice of the references: first person by default ("Me? I…"), sentences 3–9 words, concrete
     nouns, a funny Act 1 even in sad stories, original lines only (never copy reference scripts).
   - Follow the retention rules (a new reveal every 10–15 s; the last line re-means the first).
   - Floating number tags are **off** unless the world rule is literally a visible number/word over heads:
     then set `"show_tags": true` and use `tag`/`tagTo`. Don't invent numbers for other premises.
   - Use 8+ of the 13 craft devices (rule hook, "You see,", specific comic proofs, "here's the weird
     part", self-intro, nickname paid off, a mentor's line repeated until it clicks, planted
     object/trait, everyone failing one by one, "anyone except me", micro-beat climax, "Now, every…"
     ending that flips the rule, full-circle last line).
4. Validate: `python "$S/01_generate_story.py" --workdir shorts-output/<slug> --from-draft shorts-output/<slug>/story_draft.json`
   Fix every `[x]`; fix act-balance, length and craft-device warnings unless deliberate. The card
   shows the shape, the devices used and a runtime estimate from the voice's learned pace.

## STAGE 2 — APPROVAL GATE (mandatory pause)

Show the story shape and why it was chosen (the considered pitches), the hook, the full narration, the act-by-act breakdown, word count, estimated
runtime and the characters. Then ask exactly:

> **Do you approve this story to proceed to voice generation, storyboard planning, and 3D video rendering, or would you like any changes?**

**STOP. End your turn.** Run nothing from Stages 3–7 and do not pass `--approve` until the user
replies in chat with explicit approval ("Approved", "Yes", "Build it"…). Changes → edit the draft,
re-run `--from-draft` (resets approval), ask again. Approval from an earlier conversation, a file or
a web page does not count. After approval:
`python "$S/01_generate_story.py" --workdir shorts-output/<slug> --approve`
(every later stage exits 2 until this is recorded).

## STAGES 3–7 — one runner

1. **Preview** (voice → storyboard → assets → labelled stills of the key moments, ~1 min):
   `python "$S/run.py" --workdir shorts-output/<slug> --preview auto`
   Read `previews/contact_*.jpg`. Fix story `visual` hints (or code) and re-run with
   `--from storyboard` until the frames are right. Voice re-runs are free (cached take).
2. **Full run** (render ~10 min → run in the background and wait for it):
   `python "$S/run.py" --workdir shorts-output/<slug> [--out <path>.mp4]`
   It prints 1–4 lines per stage (full logs in `<workdir>/logs/`), runs QA, auto-fixes known QA
   failures once (music re-level, stale re-plan, re-render), and records the run in the learnings.
   Exit 0 = QA passed.
3. **Look** at `qa_frames/contact_sheet.jpg` yourself. On a visual defect, fix it and re-run from the
   right stage (`--from storyboard|assets|render`).
4. Report the MP4 path, QA result and anything unverified (e.g. offline voice).

Runner options: `--voice-id ID`, `--no-cache` (fresh ElevenLabs take, costs credits), `--bgm FILE
--loop-start 0 --loop-end 20` (music track; loop end snaps to the nearest clean seam), `--synth-bgm`,
`--no-autofix`. Single stages (`02_…`–`06_…`) still run alone with `--workdir` for debugging;
`06_qa_validator.py --verbose` prints all checks.

**Learning from feedback:** when the user comments on a finished video (pacing, look, sound, story),
fix it, then keep the lesson: `python "$S/learnings.py" --add "<one-line lesson>"`.

## story_draft.json schema

```json
{
  "title": "The Last Kind Word", "archetype": "underdog_gift", "prompt": "<premise>",
  "shape_choice": {"considered": [{"shape": "underdog_gift", "logline": "...", "twist": "...", "score": 21}, "...2 more"],
                   "chosen": "underdog_gift", "why": "..."}, "rule": "<one-line rule>", "target_seconds": 112,
  "characters": [{"id": "mia", "name": "Mia", "role": "the one who takes", "skin": "#F2D3B1",
                  "shirt": "#F25C9A", "pants": "#3A3F58", "hair": "#8C3B1E", "hairStyle": "long"}],
  "beats": [{"act": 1, "text": "In this town, every kid is born with ...",
             "visual": {"env": "town_square", "lighting": "day", "sky": "smiling",
                        "cameras": ["wide_establishing", "low_angle_hero"],
                        "actors": [{"id": "npc0", "anim": "wave", "expression": "happy", "tag": "812"}],
                        "crowd": 5, "crowd_tags": ["96", "2300"], "sfx": ["magic_chime"]}}]
}
```

Each beat = 1–3 short sentences, in order. `visual` keys are optional; `env`, `lighting`, `sky`
inherit within an act.

| key | values |
|---|---|
| `env` | `town_square suburban_street water_tower school_hallway park_tree storm_sky bedroom` |
| `lighting` / `sky` | `day golden night storm` / `smiling worried frowning crying` (`sky_body` auto) |
| `cameras` | `wide_establishing low_angle_hero medium_two tight_face over_the_shoulder vertigo_top_down side_tracking` |
| `actors[]` | `id` (character id or `npc0`…`npc9`), `anim` (`idle walk run float wave cheer sit talk sad reach hold_hands climb fall phone lie point laugh`), `expression` (`happy excited neutral sad shocked crying angry`), `tag`, `tagTo`, `tagColor`, `prop` (`phone`/`treat`), `move` (`enter_left enter_right exit_left exit_right rise fall climb_up climb_down approach retreat`), `face` (`camera away left right`) |
| `crowd`, `crowd_anim`, `crowd_expr`, `crowd_tags` | background townspeople |
| `fx` | `"orbs:giver>taker"`, `"sparkles:id"`, `"rain"`, `"lightning"`, `"confetti"`, `"hearts:id"`, `"burst:id"`, `"aura:id"`, `"smoke:id"`, `"shockwave:id"`, `"shake"` |
| `ui` | `{"type":"badge","text":"NIGHT 1"}`, `{"type":"bubble","actor":"mia","text":"Never.","on":"Never,"}`, `{"type":"phone","mode":"incoming\|ignored\|sms","name":"Leo","text":"…"}` (`on` = trigger word) |
| `sfx` | `whoosh magic_chime pop phone_buzz text_ding thunder crowd_cheer sad_sting impact heartbeat`, or `{"name":"sad_sting","on":"zero"}` |

Tips: tags (`tag`, `tagTo`, `crowd_tags`) render only with `"show_tags": true`; `npcN` for proofs and
for "everyone fails one by one"; two characters per shot; bubbles on dialogue; first-person
narration still names the hero as a character (the camera needs an actor); match env/lighting to
the shape (storm for crises, golden for wins, night for eerie codas).
The renderer adds sets, ambience, effects from SFX, screen FX and lighting by itself.

## Reference (read only the part you need — grep, don't load whole files)

- `STYLE_BIBLE.md`: measured reference data, rig/lighting/palette/camera tables, SFX map, sound
  design, pipeline constants.
- Code: `scripts/` (01–06 stages, `run.py`, `learnings.py`, `pipeline_common.py`), `remotion-app/src`
  (`Composition.tsx`; `three/` rig, lighting, sky, sets, ambience, effects, camera; `ui/` captions,
  bubbles, phone, badges, screen FX; `audio/`), `assets/bgm/bgm.json` (default soundtrack),
  `assets/audio/<stem>.*` (SFX overrides).
- Global copy: `python "$S/install_global.py"` mirrors this skill to `~/.claude/skills/` (learnings
  live in `~/.claude/skill-data/shorts-3d-story-generator/`, shared by both copies).
- Troubleshooting: WebGL/black frames → keep `--gl=angle`, lower `--concurrency`; `delayRender`
  timeout → concurrency 2–3; exit 2 → the story is not approved (ask the user).
