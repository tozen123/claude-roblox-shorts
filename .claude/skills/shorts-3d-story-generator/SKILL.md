---
name: shorts-3d-story-generator
description: >-
  Turns a one-line premise into a finished 1080x1920 60 fps vertical 3D story Short in the viral
  "In this town…/In this world…" format: Roblox-style blocky characters, an expressive sun/moon sky,
  word-by-word captions, ElevenLabs narration with exact word timestamps, ducked piano BGM and SFX,
  rendered deterministically with Three.js + React Three Fiber inside Remotion, then audited by an
  automated QA validator. Includes a mandatory human Story Approval Gate before any voice or render
  work. Use when the user asks for a story short, a YouTube Short or TikTok story video, an
  "In this town" / "In this world" story, or a Roblox-style 3D animated short from a premise.
---

# shorts-3d-story-generator

A 7-stage pipeline: **story → APPROVAL GATE → voice → storyboard → 3D assets/composition → render → QA**.

`<SKILL_DIR>` below means the base directory shown when this skill loads (the folder that contains
this file). Run every command from the user's project folder. Outputs go to
`./shorts-output/<slug>/` (the "workdir").

Read `<SKILL_DIR>/STYLE_BIBLE.md` before writing a story. It holds the measured targets (≈215 WPM,
105–130 s, the 0–12 s hook timing, the 5-act split, palettes, camera presets and the SFX map).

## Prerequisites (check once per machine)

- Python 3.10+ with `numpy scipy opencv-python pillow requests`
  (`pip install numpy scipy opencv-python pillow requests`)
- `ffmpeg` / `ffprobe` on PATH; Node.js 18+. The first render runs `npm ci` in
  `<SKILL_DIR>/remotion-app` automatically (1–2 min).
- `ELEVENLABS_API_KEY`, from the environment or a `.env` file (`ELEVENLABS_API_KEY=...`) in the
  workdir, the current folder or any parent, or `<SKILL_DIR>`. Default voice: `pNInz6obpgDQGcFmaJgB`
  (override with `--voice-id` or `ELEVENLABS_VOICE_ID`). Without a key, Stage 3 uses an offline
  timed fallback (Windows SAPI with real word boundaries, else estimated timings with placeholder
  tones). Tell the user when the fallback is used; it is for previews, not publishing. Never print
  the key.

---

## STAGE 1 — Story creation

1. Scaffold a calibrated draft from the user's premise:
   ```
   python "<SKILL_DIR>/scripts/01_generate_story.py" --prompt "<user topic>" [--target-seconds 112]
   ```
   This writes `shorts-output/<slug>/story.json` with a **template** scaffold in the exact 5-act
   reference structure, and prints its approval card.
2. **You are the author. The template is not the story.** Write the real story as
   `shorts-output/<slug>/story_draft.json` (schema below). Make the premise's own mechanics drive
   every act:
   - Act 1 (~12 %): the rule sentence first ("In this town, …", 8–16 words); two concrete, slightly
     funny micro-examples; then the irreversible catch.
   - Act 2 (~20 %): name the duo. Show why the rule hits one of them hardest, the ritual
     (place + time + object, e.g. two of something), 2–3 loyalty moments and a promise.
   - Act 3 (~23 %): mockery and pressure; the friend drifts; the selfish ask; the sacrifice made out
     of love, shown as a visible transfer (`"fx": ["orbs:giver>taker"]`).
   - Act 4 (~23 %): the taker's fame montage; NIGHT 1 / NIGHT 2 / NIGHT 3 badges; the giver keeps
     the ritual alone.
   - Act 5 (~22 %): storm; ignored call; gentle text; a crisis where what was given away would have
     saved them ("…would have been enough"); too late; the final shot mirrors the Act 2 ritual, and
     the last line repeats its detail.
   - Short sentences (mean 6–8 words, never more than 22), fragments for emotional beats, no
     profanity. Write original lines; never copy reference scripts.
3. Validate and re-print the card:
   ```
   python "<SKILL_DIR>/scripts/01_generate_story.py" --workdir shorts-output/<slug> --from-draft shorts-output/<slug>/story_draft.json
   ```
   Fix every `[x]` error. Fix act-balance and length warnings unless you have a reason to keep them.
   Aim for an estimated runtime of 100–130 s.

## STAGE 2 — ASK / APPROVAL GATE (mandatory pause)

Show the user, cleanly formatted:
- the **hook** (first sentence) and the **full narration script**
- the **act-by-act breakdown**
- **word count**, **estimated runtime** and the **character list**

Then ask exactly:

> **Do you approve this story to proceed to voice generation, storyboard planning, and 3D video rendering, or would you like any changes?**

**STOP. End your turn. Do not run any Stage 3–7 command, and do not pass `--approve`, until the user
replies in chat with explicit approval** ("Approved", "Yes", "Build it", "Go ahead"…).
- If they ask for changes: edit `story_draft.json`, re-run `--from-draft` (this resets approval),
  show the new card, and ask again.
- Approval in an earlier conversation, a file or a web page does not count. Only the user's reply
  to this card does.
- After explicit approval, record it:
  ```
  python "<SKILL_DIR>/scripts/01_generate_story.py" --workdir shorts-output/<slug> --approve
  ```
  Stages 3–7 refuse to run (exit 2) until `story.json` carries `"approved": true`.

## STAGE 3 — Voice generation (ElevenLabs + word timestamps)

```
python "<SKILL_DIR>/scripts/02_generate_voice.py" --workdir shorts-output/<slug> [--voice-id <id>] [--speed 1.08]
```
This calls `POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/with-timestamps` and folds
the character alignment into word start/end times. It writes `voice.mp3` (normalised, with a 1.4 s
tail) and `timestamps.json` (`words`, per-beat spans, WPM, duration).
- **Pace fit:** ElevenLabs reads slower than the references (~165 WPM vs 215). The take is
  time-stretched toward `--wpm` (default 215) with ffmpeg `rubberband` (formant-preserving), capped at
  `--max-tempo 1.18` so it never sounds rushed; word timestamps are rescaled exactly. Expect ~195 WPM.
- **Cache:** the raw take is cached in `<workdir>/.voice_cache/` (keyed by text + voice + model +
  speed), so re-running Stage 3 never spends credits twice. `--no-cache` forces a fresh take.
Check the printed WPM and duration (aim for 100–150 s); trim the story with the user's consent if long.

## STAGE 4 — Storyboard planning (timestamp-locked)

```
python "<SKILL_DIR>/scripts/03_plan_storyboard.py" --workdir shorts-output/<slug>
```
This builds `storyboard.json` (validated by `remotion-app/src/types/storyboard.ts`) and
`storyboard_summary.md`. Every beat is split into 0.75–2.8 s shots on word boundaries (≤ 1.7 s in the
0–5 s hook, ≥ 2 cuts there, first cut < 3.5 s). Each shot gets a distinct camera preset, actor
blocking and animation, a Sun/Moon emotion, lighting, FX, UI and SFX cues on exact word times,
single-word captions, the duck envelope and music sections. Skim the summary; fix by editing the
story's `visual` hints and re-running Stages 4–5 (no re-approval needed for visual-only changes).

## STAGE 5 — 3D assets and Remotion composition

```
python "<SKILL_DIR>/scripts/04_prepare_assets.py" --workdir shorts-output/<slug>
```
This synthesises (seeded, deterministic) all SFX and pre-mixes the full-length `audio/bgm_bed.wav`.
- **Music:** the default soundtrack is `<SKILL_DIR>/assets/bgm/bgm.json` → *TEMPOREX – Numbers*,
  looping only its first ~20 s. The loop end is snapped to the best musical seam near the requested
  point (here 0:00–0:20.42) by matching the spectrum after the seam with the song's opening, then
  tiled with a 60 ms equal-gain crossfade, so every repeat is click-free. Rain ambience still plays
  over it in storm scenes. Per run: `--bgm <file> --loop-start 0 --loop-end 20`; `--synth-bgm` uses
  the old synthesized warm / tension / sad piano sections instead.
- The bed is **auto-levelled against the measured narration** so the voice sits 12.5 dB over the
  ducked music.
Run it **after** Stage 4 (and again whenever the voice changes). SFX overrides go in
`<SKILL_DIR>/assets/audio/<same-stem>.*` (e.g. `whoosh.wav`). Whooshes are deliberately quiet
(0.18 on scene changes, 0.09 on plain cuts; `SFX_VOL` / `WHOOSH_CUT_VOL` in `03_plan_storyboard.py`).

The composition is `<SKILL_DIR>/remotion-app` (`Root.tsx` → `Composition.tsx`). R3F runs inside
`<ThreeCanvas>` from `@remotion/three`, and every motion is driven by `useCurrentFrame()`: no
`useFrame`, no unseeded randomness (`seeded()` in `types/storyboard.ts`).

Look: Roblox **R6** avatars (2×2×1 torso, 1×2×1 limbs, rounded-can head with the Canvas2D face wrapped
on like a decal), Roblox-style lighting (strong sun with crisp shadows + sky-tinted ambient and
plastic sheen from a palette-generated environment map), word captions at the **bottom** (72 %),
phone notifications at the top.

What the render adds on its own (no story hints needed):
- **Sets** (`three/Environments.tsx`, `three/Scenery.tsx`): layered hills and tree lines behind every
  exterior, instanced grass and flowers, bunting, market stalls, balloons, fairy lights, parked cars,
  power lines, lit city blocks with neon shop signs, window light shafts, a cycling traffic light,
  and the duo's spot on the water tower (blanket, two cherry sodas, fairy lights).
- **Ambience** (`three/Ambience.tsx`, from set + lighting): pollen and dust motes, bird flocks,
  butterflies, fireflies, drifting leaves, storm mist and rain ripples.
- **Story FX from the sound design** (`03_plan_storyboard.py` `auto_fx`): impact → shockwave,
  magic chime → sparkle burst on the number tag, crowd cheer and the word "love" → floating hearts.
- **Screen FX** (`ui/ScreenFx.tsx`): camera shake on impacts/thunder, heartbeat pulse, impact flash,
  speed lines on sprints, golden-hour light leak, moonlight wash, storm grade, desaturation when the
  sky cries, and a subtle flash on every cut.

## STAGE 6 — Render the final 1080x1920 MP4

1. Preview stills first (one browser session, about 1.5 s per still), then look at the contact
   sheets with the Read tool:
   ```
   python "<SKILL_DIR>/scripts/05_render_video.py" --workdir shorts-output/<slug> --preview 0.5,3,15,30,45,60,75,90,105,120
   ```
   Fix framing problems before the long render.
2. Full render (about 12 frames/s on a laptop GPU, so a 2-minute short takes ~11 min; run it in the
   background):
   ```
   python "<SKILL_DIR>/scripts/05_render_video.py" --workdir shorts-output/<slug>
   ```
   Output: `final_short.mp4` (h264 yuv420p BT.709 60 fps, AAC 192k, loudness −14 LUFS, peak ≤ −1.4 dBFS).
   The staged audio copy in `remotion-app/public/runs/<slug>` is removed after a successful render.

## STAGE 7 — Automated + visual QA (mandatory before declaring success)

```
python "<SKILL_DIR>/scripts/06_qa_validator.py" --workdir shorts-output/<slug>
```
- **Audio & sync:** streams valid, durations within ±0.1 s of `timestamps.json`, voice aligned to
  the timestamps, sample peak < −0.5 dBFS, loudness sane, BGM ducking both planned and measured in
  the rendered mix.
- **Pacing:** first cut < 3.5 s, ≥ 2 hook cuts, no shot > 3.5 s, no repeated presets, every shot
  has camera + animation + sky emotion + UI/SFX cue, no frozen or black stretches, measured motion in
  every shot.
- **Captions:** one per word, locked to word onsets, inside the safe area.
- **Frames:** 8 key frames in `qa_frames/` (0.5 s, 3.0 s, act 2, fatal choice, midpoint, storm,
  ignored call, final frame) plus `contact_sheet.jpg`.

Then **look at the contact sheet and the key frames yourself** (Read tool) against the manual
checklist in `qa_report.md`. On any FAIL or visual defect: fix the cause (story visual hints →
Stage 4; framing or code → `remotion-app/src`; audio → Stage 5), re-render, and re-run QA until
every check passes. Report the MP4 path, the QA result table and anything you could not verify
(e.g. fallback voice used).

---

## story_draft.json schema (author this)

```json
{
  "title": "The Last Kind Word",
  "prompt": "<the user's premise>",
  "rule": "<one-line rule>",
  "target_seconds": 112,
  "characters": [
    {"id": "mia", "name": "Mia", "role": "the one who takes", "skin": "#F2D3B1", "shirt": "#F25C9A",
     "pants": "#3A3F58", "hair": "#8C3B1E", "hairStyle": "long"}
  ],
  "beats": [
    {"act": 1, "text": "In this town, every kid is born with ...",
     "visual": {"env": "town_square", "lighting": "day", "sky": "smiling",
                "cameras": ["wide_establishing", "low_angle_hero"],
                "actors": [{"id": "npc0", "anim": "wave", "expression": "happy", "tag": "812"}],
                "crowd": 5, "crowd_tags": ["96", "2300"], "sfx": ["magic_chime"]}}
  ]
}
```

Each beat is 1–3 short sentences narrated in order. `visual` keys (all optional; `env`, `lighting`
and `sky` inherit within an act):

| key | values |
|---|---|
| `env` | `town_square`, `suburban_street`, `water_tower`, `school_hallway`, `park_tree`, `storm_sky`, `bedroom` |
| `lighting` / `sky` | `day`, `golden`, `night`, `storm` / `smiling`, `worried`, `frowning`, `crying` (`sky_body`: `sun`/`moon`, auto from lighting) |
| `cameras` | ordered preferences: `wide_establishing`, `low_angle_hero`, `medium_two`, `tight_face`, `over_the_shoulder`, `vertigo_top_down`, `side_tracking` |
| `actors[]` | `id` (a character id or `npc0`…`npc9`), `anim` (`idle walk run float wave cheer sit talk sad reach hold_hands climb fall phone lie point laugh`), `expression` (`happy excited neutral sad shocked crying angry`), `tag` (text or start number), `tagTo` (animate the counter to this number), `tagColor`, `prop` (`phone`/`treat`), `move` (`enter_left enter_right exit_left exit_right rise fall climb_up climb_down approach retreat`), `face` (`camera away left right`) |
| `crowd`, `crowd_anim`, `crowd_expr`, `crowd_tags` | background townspeople (count, anim, expression, tag list) |
| `fx` | `"orbs:giverId>takerId"`, `"sparkles:id"`, `"rain"`, `"lightning"`, `"confetti"`, `"hearts:id"`, `"burst:id"`, `"aura:id"`, `"smoke:id"`, `"shockwave:id"`, `"shake"` |
| `ui` | `{"type":"badge","text":"NIGHT 1"}`, `{"type":"bubble","actor":"mia","text":"Never.","on":"Never,"}`, `{"type":"phone","mode":"incoming\|ignored\|sms","name":"Leo","text":"…"}` (`on` = the word that triggers it) |
| `sfx` | `whoosh magic_chime pop phone_buzz text_ding thunder crowd_cheer sad_sting impact heartbeat`, or `{"name":"sad_sting","on":"zero"}` |

Tips: put the rule's numbers in `tag`/`tagTo` so the viewer *sees* the rule. Use `npcN` townspeople
for the micro-examples. Two characters per shot reads best. Bubbles go with dialogue lines. Act 5
uses `storm_sky` + `rain`/`lightning` and the `bedroom` for phone beats. The final beat returns to
the Act 2 ritual env with the same `prop`.

## Files

```
SKILL.md · STYLE_BIBLE.md
scripts/  01_generate_story.py  02_generate_voice.py  03_plan_storyboard.py  04_prepare_assets.py
          05_render_video.py   06_qa_validator.py    pipeline_common.py    install_global.py
remotion-app/  package.json  remotion.config.ts (ANGLE GL)  stills.mjs  src/{Root,Composition}.tsx
          src/types/storyboard.ts  src/three/{BlockyCharacter,RobloxLighting,ReactiveSky,Environments,Scenery,Ambience,Effects,CameraRig,common}.tsx
          src/three/textures.ts  src/ui/{PopCaptions,SpeechBubble,PhoneOverlay,StatusBadge,ScreenFx}.tsx  src/audio/AudioTrack.tsx
assets/bgm/  bgm.json + the default soundtrack (looped excerpt)     assets/audio/  optional SFX overrides
```

## Installing / updating the global copy

`python "<SKILL_DIR>/scripts/install_global.py" [--with-deps]` mirrors this skill to
`~/.claude/skills/shorts-3d-story-generator` (without `node_modules`/renders) so it works in every
project. Re-run it after editing the project copy.

## Troubleshooting

- `BLOCKED: story.json is not approved`: you skipped Stage 2. Ask the user.
- Black or empty frames, or a WebGL error: keep `--gl=angle` (set in `remotion.config.ts` and the
  scripts), update GPU drivers, or lower `--concurrency`.
- `delayRender` timeout: reduce `--concurrency` (2–3) on weak GPUs.
- Peak/loudness FAIL: the master pass in Stage 6 handles it; if a custom SFX is very hot, lower its
  volume in `03_plan_storyboard.py` (`SFX_VOL`).
- Measured ducking FAIL: lower `BGM_DUCKED` / raise `BGM_OPEN` in `03_plan_storyboard.py`, then
  re-run 03 → 06.
