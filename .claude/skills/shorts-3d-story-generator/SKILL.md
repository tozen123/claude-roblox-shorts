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
   - **Plan the drama: at least 2 dramatic moments, and the hook is one of them.** The first 2–3 s must grab: open
     cold on the most striking image (a flash-forward to the climax, an action already happening, a crash zoom
     on the rule's key word) before the calm explanation. The climax and the ending are the usual other moments.
     Mark each with `"drama": "impact|shock|reveal|loss|chase"` (or `{"kind": ..., "on": "<word>"}`) on its beat or
     moment.
   - **A dramatic moment is a set piece: spend the effort there.** Give it its own staging, not a camera trick on
     a calm shot:
     - **Choreography:** who does what on which word (`moments` + `on`, action anims, `pos`/`to` movement, an `interaction`).
     - **The background reacts:** a crowd, the lingering cast and pets are in the scene and do something.
     - **The place answers:** `breakOn` set pieces, weather, `fx`, props in play.
     - **Its own set:** if the moment deserves one, build it (lights, debris, water, height).

     The card scores each moment's staging (`staging N`) and warns when one is thin (under 4 for impact, shock
     or chase; under 2 for a quiet loss or reveal).
   - Floating number tags are **off** unless the world rule is literally a visible number/word over heads:
     then set `"show_tags": true` and use `tag`/`tagTo`. Don't invent numbers for other premises.
   - Use 8+ of the 13 craft devices (rule hook, "You see,", specific comic proofs, "here's the weird
     part", self-intro, nickname paid off, a mentor's line repeated until it clicks, planted
     object/trait, everyone failing one by one, "anyone except me", micro-beat climax, "Now, every…"
     ending that flips the rule, full-circle last line).
4. **Cast from the character library.** `python "$S/characters.py" --list` (reusable presets + characters
   saved from earlier stories). Give each character `"preset"` and override what makes them theirs, or
   build one from the wardrobe (`--wardrobe`): textured `shirtStyle` / `pantsStyle`, `shirt2` accent,
   `shirtLogo`, `face` style, `accessories`. Need a face the 18 expressions don't cover? Make it once
   with `face_lab.py --new` (saved for every story) or put it in the draft's `"expressions"`.
5. **Design the places.** For every place the story names that no built-in set really is (a
   lighthouse, a throne room, a rocket pad, grandma's porch, a night camp), build it in `"sets"`
   with the scene kit (schema below) instead of settling for the nearest template. Be creative but
   physically plausible: things stand on the ground or on something that can hold them (a water
   tower on its own lot, never on a roof), water is flat and at ground level, roads lead somewhere,
   walls enclose the walkable area, backdrop pieces sit behind the stage (z < stage − 3).
6. Validate: `python "$S/01_generate_story.py" --workdir shorts-output/<slug> --from-draft shorts-output/<slug>/story_draft.json`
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

## STAGES 3–7 — one runner (+ thumbnail and title-named outputs)

1. **Preview** (voice → storyboard → assets → labelled stills of the key moments, ~1 min):
   `python "$S/run.py" --workdir shorts-output/<slug> --preview auto`
   Read `previews/contact_*.jpg`. Fix story `visual` hints (or code) and re-run with
   `--from storyboard` until the frames are right. Voice re-runs are free (cached take).
   After every storyboard the runner also prints the **shot probe** (`shot_probe.py --workdir <wd> [--at 9.0,35.2]`,
   no render, seconds): it replays the camera rig for each shot and flags a camera INSIDE a body / wall / hill,
   a subject OFF-FRAME or BLOCKED, a near object that FILLS the frame, or SKY with nothing in it. Fix those
   (`camFocus`, `camYaw`, `camSize`, or move the people) before rendering stills. To pick an angle, loop
   `shot_probe.probe(sb, shot, t)` over candidate `camYaw` / `camSize` values and keep one with no notes.
   Flags on people lying or sitting ON a giant are usually false alarms (the body boxes are coarse).
   Props (cars, tables...) stay put for every later line in the same set unless a line lists its own `props`; stand
   people clear of them (a car is ~3.6 x 1.8). `debris` takes `"material": "stone" | "wood"` (stone for walls, dams,
   rock: grey chunks, no planks); `splash` floats planks only with `"planks": true` (a bridge falling in). Story key
   `"scene_transitions": "cut"` replaces the sky / floor / wall-pass tilts between places with clean cuts.
   `EMPTY` = more than a third of the frame is bare far land or a bare skyline: dress that side of the set.
   **Continuity across a pan:** someone who changes pose (a giant standing up) stays WHERE they were; never re-place
   them for the next line, or they vanish mid-pan. **Lists of people** ("every family, every kid, every grandma")
   are different people in one place, each line a pan to the next group, never the same pair re-framed.
2. **Full run** (render ~10 min → run in the background and wait for it):
   `python "$S/run.py" --workdir shorts-output/<slug> [--out <path>.mp4]`
   It prints 1–4 lines per stage (full logs in `<workdir>/logs/`), runs QA, auto-fixes known QA
   failures once (music re-level, stale re-plan, re-render), and records the run in the learnings.
   Exit 0 = QA passed. The last stage (`07_thumbnail.py`) picks the best moment of the video for the
   thumbnail and writes the final deliverables under the story title:
   - `<Title>.mp4`;
   - `<Title> - thumbnail.png` (1080×1920 cover) and `<Title> - thumbnail 16x9.png`;
   - `thumbnail_candidates.jpg` (the moments it compared, the winner starred).

   Give the draft a hook for the thumbnail: `"thumbnail": {"text": "ZERO POWERS?", "highlight": "ZERO"}`.
   Use 2–4 words of curiosity, not the title. Optional: `"at": <seconds>` and `"aim": "<actor id>"` (`"a+b"` frames a pair; `null` / `--no-aim` keeps the shot's own framing).
   This is packaging, so it needs no story re-approval.
   Re-run alone with `python "$S/07_thumbnail.py" --workdir <dir> [--at 88.7] [--text "..."]`.
3. **Look** at `qa_frames/contact_sheet.jpg` and `thumbnail.png` / `thumbnail_candidates.jpg` yourself
   (if another candidate is clearly the better cover, re-run 07 with `--at`). On a visual defect, fix it and re-run from the
   right stage (`--from storyboard|assets|render`).
4. Report the title-named MP4 and thumbnail paths, QA result and anything unverified (e.g. offline voice).

Runner options: `--voice-id ID`, `--no-cache` (fresh ElevenLabs take, costs credits), `--bgm FILE
--loop-start 0 --loop-end 20` (music track; loop end snaps to the nearest clean seam), `--synth-bgm`,
`--no-autofix`. Single stages (`02_…`–`06_…`) still run alone with `--workdir` for debugging;
`06_qa_validator.py --verbose` prints all checks.

**Learning from feedback:** when the user comments on a finished video (pacing, look, sound, story),
fix it, then keep the lesson: `python "$S/learnings.py" --add "<one-line lesson>"`.

## story_draft.json schema

```json
{
  "title": "The Last Kind Word", "archetype": "underdog_gift", "narrator": "mia", "prompt": "<premise>",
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
carry over from the previous beat until changed (actors carry over within an act).

**Every sentence is staged** (`scripts/scene_director.py`, runs inside Stage 4): each beat is split
into one moment per sentence, and the sentence's own words drive the shot. The subject comes from
the first clause (a name, "I" = `narrator`, he/she). Actions are timed to the exact verb, and
negations ("I can't fly") are skipped:
- **Verbs:** sneeze, throw a fireball, fire fists, freeze, zap, drain, lift, punch/train, kick,
  dodge/step aside, roll, trip, fall, fall out of the sky, grab, run toward/away, fly, climb, hug,
  laugh, cheer, wave, sit, push-ups, shatter/explode, "sent them away".
- **Villain arrivals** ("came", "attacked") drop the leader from the sky with a landing shockwave,
  and the others step out of a portal.
- **Nouns become props:** car (lifted overhead), crib, curtains, jar, backpack, table, cake, boulder.
  Only the one nearest "catch fire" burns.
- **Matching SFX and an action framing** come with every action.

- **Places come from the words** when a beat has no `env`. With a preposition ("at the beach",
  "under the sea", "on the roof", "in class", "across the frozen lake") the moment moves to that
  set. "night / sunset / storm" set the lighting. "birthday / Halloween / snow" add decor.
- **Stairs are real:** "take / climb / run up the stairs" places a staircase and walks the actor up
  it, with a tracking camera.
- **Transitions** are decided per shot (the references are 94 % hard cuts, but the newer ones hold
  4.5–7.8 s continuous moving takes):
  - **pan:** the next action in the same set; the camera glides on with no cut.
  - **cut:** another angle, a dialogue turn, or a new place.
  - **whip:** a new place while someone runs, flies or dodges.
  - **zoom:** an arrival.
  - **dip to white:** a flashback ("ago").
  - **dip to black:** a time jump ("later", "that night").
  - **hook:** hard cuts only in the first 5 s.

- **Every set is inhabited:** walkers, joggers, chatting friends, kids playing, dog walkers,
  skaters, students at lockers and an audience go about their day behind the action. There are fewer
  at night and in storms, and none in lonely moments. The hallway is a deep corridor, and the storm
  street opens onto a receding avenue.

**Shared stage:** a set keeps its cast for as long as the story stays there. Everyone who will speak or act
in that set is already standing at their mark, and everyone who was there stays until they leave
(`exit_*`, `flee`, `rise`, `retreat`). So the next line is a camera **pan** to its subject, never people
vanishing or popping in. People who walk, run, drop or portal in still make their entrance.
- A line whose cast is all new and would stand on someone else gets moved, as a group, to the free mark
  nearest the last subject, so the pan is short. Later lines of that staging follow the move.
- Background crowds (`crowd`) are part of the stage too: generated once, then they stay where they stood for the
  rest of the set (a later line never regenerates or swaps them).
- Newcomers are given marks beside the people already there (side by side, so the camera pans), never behind them.
- Nobody is ever removed from a shot: if a bystander blocks a close camera, the camera orbits to a clear angle.
- A new subject in the same place is always a camera pan, not a cut.
- The same person at another age (`same_as`) arriving starts a fresh stage and is a cut, not a pan.
- `"linger": false` on a beat gives an empty shot.

Stage a list of people ("My dad got…, my sister got…") in one set as separate moments; the planner lays
them out side by side.

**Continuity:** an actor who already arrived in the previous moment of the same set never enters again (a
beat's entrance is not replayed per sentence); QA checks "no replayed entrances". Put a movement on the
sentence that names it (a moment `on` that word, with `pos`/`to`).

Write the line literally ("Babies sneeze, and the curtains catch fire") and give each sentence the
right cast. Override with `moments` when a sentence needs its own set or cast. `"auto": false` on a
beat or moment turns inference off.

| key | values |
|---|---|
| `env` | a built-in set `town_square suburban_street water_tower school_hallway park_tree storm_sky bedroom classroom beach underwater forest cliff museum frozen_lake rooftop stage`, **or the name of a custom set in `"sets"`** — the place the line names (references build the story's own places) |
| `decor` | `halloween winter party spooky` themed dressing on any set (also inferred from words; story-level `"decor"` applies everywhere) |
| `lighting` / `sky` | `day golden night storm` / `smiling worried frowning crying` (`sky_body` auto) |
| `cameras` | `wide_establishing low_angle_hero medium_two tight_face over_the_shoulder vertigo_top_down side_tracking worms_eye birds_eye`. **Scale shots:** `worms_eye` sits at the feet looking straight up (wide FOV), so a wall or a giant towers. `birds_eye` looks down from high above, so a town, a crowd or a stampede reads as small. Cut from one to the other to exaggerate height. Pair them with `camFocus` / `camSize` on huge things |
| framing | beat/moment `"camSize"` / `"camZoom"` set the framing scale by hand (e.g. a giant's face: a point `camFocus` at chest height plus `camSize` of about 0.6 × its scale). Giants are framed by their real height: lying = 0.35 × scale, sitting = 0.7 × scale, so a lying giant is not shot from miles away. Close shots of someone lying aim at their face, from above. `"camFocus": "<id>"` (or a point `[x, y, z]`) keeps every shot of the line on that actor/spot, and close shots never chase a runner across the set. `"camYaw": <rad>` orbits the camera (about 1.3 = side-on, which reads a standoff, a walk-up or a slope). A single listed camera is honoured in a new place. Over-the-shoulder is always taken over the smaller character's shoulder, looking up at a giant (never from behind a giant's back) |
| `actors[]` | `id` (character id or `npc0`…`npc9`), `anim` (`idle walk run float wave cheer sit talk sad reach hold_hands climb fall phone lie point laugh`), `expression` (`neutral happy excited sad shocked crying angry worried determined scared smug laughing love confused sleepy embarrassed furious surprised`, or a custom one), `tag`, `tagTo`, `tagColor`, `prop` (`phone`/`treat`), `move` (`enter_left enter_right exit_left exit_right rise fall climb_up climb_down approach retreat`), `face` (`camera away left right`) |
| `crowd`, `crowd_anim`, `crowd_expr`, `crowd_tags` | background townspeople. A crowd that stays in the set reacts to each line's own `crowd_anim` / `crowd_expr` (calm, then `run` + `scared` the moment the bell rings) without being swapped for a new crowd. **A `run` / `walk` crowd travels** (≈6 / 1.5 units a second, steady across cuts, carrying on from where it got to): toward `"crowd_to": [x, z]` (the gate, the exit) or the way it faces; `"crowd_still": true` keeps it on the spot. `"crowd_at": [x, z]` puts the crowd's line there (cheering BEHIND the main action, never standing among the people the line is about) |
| action anims | `sneeze fly lift punch kick dodge roll trip grab throw cast land hit pushup block` (one-shots play from the verb). `slide` = sliding down a slope seated, leaning back, arms up: give `pos` at the top and `to` at the bottom (it accelerates down the line) |
| more actor keys | `still: true` (a statue / mannequin: frozen completely, also while it lingers in the set), `handFx` (`fire ice zap glow`), `frozen`, `scale` (0.55 = baby), `prop` (`phone treat car jar backpack ball bike bell`; a held `bell` swings and rings on `wave`/`cheer`), `move` (+ `drop_in portal_in sky_drop flee`), `contact: true` (meant to bump into someone: a dog slamming into legs), `reach: "<id>"` (shorthand for a hand on their shoulder), `reach: {"at": [x, y, z], "hand": "R"}` (an arm resting on a fixed point: a sitting giant's arm down to the grass is a ramp kids can `slide` down; the arm is 1 × scale long from the shoulder at about 1.23 × scale high when sitting), `ease` on a move (`linear` default for `run`/`ride`, so a chase keeps its speed across cuts; `in` for `slide`; `inout` otherwise). Riding: `"anim": "ride", "prop": "bike"` with `pos`/`to` (spinning wheels, pedalling, faces where it rides) |
| beat keys | `"transition": "cut"` (or `pan whip zoom dip_black dip_white sky floor pass`) forces how the line's first shot begins, e.g. a hard cut + lightning for a sudden disaster instead of an automatic sky tilt |
| `props` | `[{"type": "curtains", "near": "npc7", "burn": true}]` — types `car crib curtains jar backpack table cake boulder stairs door bus bike ball books dog cat pumpkin gift trophy boat tree bench sign`; `at: [x, z]` to place exactly |
| `interaction` | `{"type": "hug", "a": "max", "b": "eli"}` — `hug hold_hands give high_five push whisper comfort laugh_at turn_away walk_together fly_together look_at` (+ `"prop": "cup"` for give). Staged with distance, facing, eye contact, complementary poses, timed hand-off, and hand **contact points** (palms meet / rest on a shoulder / against a chest / around a back) solved per arm so hands touch the partner's surface and never sink into the body. Also inferred from the line ("hugged", "gave", "pushed", "laughed at", "didn't look down"...) |
| fights | `interaction` types `grab strike kick dodge roll_under misdirect sidestep charge standoff` — choreographed in profile with exact distances, one-shot anims (`stance strike duck lunge` + `roll kick hit fall`), knockback, impact burst/shake/foley on the hit. `"on": "<word>"` = when it starts, `"hit": "<word>"` = the impact word (e.g. `{"type": "charge", "a": "kai", "b": "boss", "on": "Three", "hit": "Crack!"}`); `misdirect` takes `"c"` (the ally who takes the blow). A held prop on the victim of a `charge` shatters. Inferred from "grabbed my arm", "rolled under", "hit his friend instead", "stepped left", "kicked", "punched". Give every fight beat its own interaction (one per moment) — a fight is a sequence of moves, not two people standing |
| acting | actors look at whoever speaks / their partner automatically; `lookAt: "id"` to force it; `faceTo: "id"` turns the whole body (attack/defence anims with a `lookAt` turn automatically, the one attacked turns back to the attacker, walkers face where they go, an explicit `rotY` wins); someone in the previous shot of the same set stays as background instead of vanishing (`"linger": false` to drop them); held weapons (sword spear hammer bow shield lantern) use a Roblox tool-hold pose; `exprTimeline: [{"t": 12.3, "e": "crying"}]`; anims `nod listen hug give receive high_five push whisper comfort`; held props `cup umbrella` |
| `life` | background-people density 0..1 (default 1; lonely lines like "alone" drop it to 0) |
| `drama` | a dramatic moment on a beat/moment: `"impact"` (white flash frame, hard shake, punch-in, speed lines, riser→boom, shockwave, crash-zoom entry), `"shock"` (crash zoom + dutch tilt + hit sting), `"reveal"` (slow push-in, dark vignette, riser + heartbeat), `"loss"` (slow push-in, colour drains, sad sting), `"chase"` (handheld shake, speed lines). All of them add cinematic letterbox bars. Dict form `{"kind": "impact", "on": "Crack!"}` times it to a word. The planner turns every moment into a set piece. Everyone else in the scene reacts in a ripple from the subject: people duck on an impact, turn and stare on a shock or reveal, and hang their heads on a loss; pets cower or bark. The subject's face turns on the beat. The place answers with debris, dust and a shockwave on an impact, a burst on a shock, light rays on a reveal, cold light on a loss and a dust trail on a chase. The camera makes a moving take (`orbit` / `push`), and an impact plays in slow motion when a cut follows. It also guarantees **>= 2 per short with one in the first 5 s**: it adds the strongest lines of the script (impact words, losses, reveals; climax and ending preferred, >= 8 s apart, max 4) and crash-zooms the hook if nothing else qualifies. QA checks the count and that each one is staged richly; the thumbnail prefers these moments |
| `moments` | `on` may be a phrase (`"Their leader"`) to pick the right occurrence; `[{"on": "Mrs.", "env": "...", "actors": [...], "cameras": [...], "fx": [...]}]` — a new shot set starting at that word |
| `fx` | `"orbs:giver>taker"`, `"sparkles:id"`, `"rain"`, `"lightning"`, `"confetti"`, `"hearts:id"`, `"burst:id"`, `"aura:id"`, `"smoke:id"`, `"shockwave:id"`, `"shake"`, `"fire:id"` (fists), `"fireball:a>b"`, `"ice:id"`, `"zap:a>b"`, `"beam:victim>drainer"`, `"portal:id"`, `"explosion:id"`, `splash` (big water impact + floating debris; dict form with `"at"`); dict form `{"type": "fire", "at": [x, y, z], "on": "word"}` |
| `ui` | `{"type":"badge","text":"NIGHT 1"}`, `{"type":"bubble","actor":"mia","text":"Never.","on":"Never,"}`, `{"type":"phone","mode":"incoming\|ignored\|sms","name":"Leo","text":"…"}` (`on` = trigger word) |
| `sfx` | `whoosh magic_chime pop phone_buzz text_ding thunder crowd_cheer sad_sting impact heartbeat boom riser fire ice zap punch thud poof hush`, or `{"name":"boom","on":"zero"}` (actions add their own); `{"name": "hush", "after": "me.", "delay": 0.08}` starts right after a word ENDS. `hush` = the whispered meme stinger ("Hush, hush, hush." giggle, "Hush, hush, hush.", 1.9 s) that follows a smug hook line; pair it with the beat key `"pause_after": 2.2` so the narration leaves room for it. A recording in `<SKILL_DIR>/assets/audio/<cue>.*` overrides any cue. **Meme stingers** (goofy-ahh library in `assets/audio/meme/`: `fahhh oh_my_god vine_boom bruh bonk dang raaah caught goofy_laugh* spongebob_laugh what_da_dog_doin siren` ...) are cues too; use 2-3 per short, right after the punchline word (`"after"`), and open a gap for them with the beat key `"pause_after"` (end of a line) or `"pauses": [{"after": "up.", "sec": 1.5}]` (inside a line). The voice step stretches each gap to hold its whole stinger (delay + clip + 0.2 s), so a stinger never plays over the narration or pushes captions out of sync |

### Characters, wardrobe and faces (reusable assets in `remotion-app/src/assets/`)

```json
"characters": [
  {"id": "kai", "name": "Kai", "preset": "kid_hero"},
  {"id": "gramps", "name": "Grandpa", "preset": "grandpa", "accessories": ["mustache"]},
  {"id": "blaze", "name": "Blaze", "skin": "#F2D3B1", "shirt": "#E84855", "shirt2": "#1F2937", "shirtStyle": "sports",
   "shirtLogo": "flame", "pants": "#1F2937", "pantsStyle": "sweatpants", "hair": "#C98B3A", "hairStyle": "spiky",
   "face": "tough", "accessories": ["headband"], "personality": {"blink": 1.3}}],
"expressions": {"nervous_grin": {"base": "scared", "mouthCurve": 0.6, "teeth": 1, "motion": {"tremble": 0.5}}}
```

- **The same person at another age:** give the grown-up (or disguised) version `"same_as": "<id>"`. In a
  shot where that version is present, "I" (for the narrator) and the person's name resolve to it, so the
  kid version does not pop into the adult scenes.
- **Presets** (`characters.json`, plus your saved ones): kid_hero kid_girl best_friend bully nerd athlete
  grandpa grandma mom dad teacher baby hooded_villain superhero soldier student farmer winter_kid.
- **Wardrobe** (`wardrobe.json`), every style is textured like a Roblox shirt/pants template with fabric
  weave, seams, shading, pockets, prints and collars:
  - `shirtStyle`: tee graphic_tee hoodie zip_hoodie plaid stripes jacket denim_jacket sweater polo blouse
    floral suit uniform armor robe overalls sports.
  - `pantsStyle`: slacks jeans ripped_jeans cargo sweatpants shorts skirt armor.
  - `shirtLogo`: star bolt heart flame skull number:N text:ABC.
  - `accessories`: glasses sunglasses beard mustache headband crown cape scarf bow backpack mask earmuffs.
  - `hairStyle`: adds ponytail curly mohawk.
- **Faces** (`faces.json`): `face` style is one of classic chill anime cute tough.
  - Expressions are animated rig parameters, not swapped images. A change blends over 0.32 s with a little overshoot and a reaction lift.
  - Eyelids blink on a curve, sometimes twice. Eyes dart and lead the head toward whoever the character watches.
  - The mouth shapes syllables whenever the character talks (an active bubble, `talk`/`whisper` anims, or `"talk": [[t0, t1]]`).
  - Each expression adds its own motion: tremble, laugh bounce, brow twitch, eye pulse, tear flow.
- **Tools** (free stills, no voice):
  - `characters.py --preview kid_hero,grandpa` shows a lineup; `--preview-story <wd>` shows the resolved cast.
  - `characters.py --save <wd> --id kai --as kai_zero` keeps a character for later stories.
  - `face_lab.py --list` lists expressions; `--new …` creates one; `--preview all [--talk] [--style anime]` renders a sheet.
- Surfaces: Box/scene-kit `texture` takes grass dirt sand snow asphalt concrete cobble brick stone planks wood
  shingles siding tiles plaster metal carpet water. Houses get siding/brick and shingles; buildings get
  brick/concrete. Ground types are textured automatically.

### Pets (dog / cat / parrot) — `remotion-app/src/three/Pet.tsx`, breeds in `assets/pets.json`

```json
{"id": "milo", "name": "Milo", "species": "dog", "breed": "mutt", "collar": "#D7263D", "size": 0.8}
```

- **Look:** smooth, fur-textured animals, never blocks. Ellipsoid/capsule bodies carry a procedural fur map (strands, belly gradient, breed pattern) on a sheen material.
- **Breeds:** mutt, husky, retriever, dalmatian, pug, white_cat, tabby, black_cat, parrot, macaw. Any field can be overridden: `fur fur2 fur3 eyes ears(floppy|pointed) pattern(mutt husky solid spots mask tabby feather) size tail collar accessory(bow)`.
- **Animated face:** the people's expression system (`expression`, `exprTimeline`) drives real 3D eyes that blink, dart and follow `lookAt`, plus lids, brows, the jaw (pant, bark, hiss), tongue, fangs on a snarl and tears.
- **Body language follows the emotion:** happy = tail wagging fast and panting; sad = head and ears low, tail down; scared = crouch, tremble, tail tucked, ears pinned.
- **Anims:** `idle sit lie sleep walk run wag bark cower scratch guard jump lunge fall hit talk`, plus `fly` for parrots. `prop: "ball"` carries a ball in the mouth.
- **Staging:**
  - A parrot perches on a shoulder with `pos` y ≈ 2.1 beside its owner.
  - Pets stand closer to people than people do to each other (spacing scales with body size), and close shots aim at the pet's face.
- **Preview for free:** `python "$S/pet_lab.py" --preview mutt,husky --anims sit,wag,bark,cower --expressions happy,sad --close` (or `--preview-story <wd>`).

### Custom sets — the scene kit (`"sets"`, rendered by `remotion-app/src/three/CustomSet.tsx`)

```json
"sets": {"lighthouse_cliff": {
  "base": "cliff",                       // optional: extend a built-in set instead of starting empty
  "ground": {"type": "grass"},           // grass sand stone wood snow asphalt tiles dirt water (or "color")
  "stage": [0, 0], "bounds": {"x": [-9, 9], "z": [-5, 6]},   // where actors stand; they never leave the box
  "floor": 0, "interior": false, "fog": {"color": "#F6C89A", "near": 40, "far": 160}, "sky": "default",
  "elements": [
    {"kind": "water", "at": [0, -70], "size": [400, 0, 110]},
    {"kind": "group", "at": [-5, -14], "parts": [
      {"kind": "cylinder", "at": [0, 0, 0], "radius": 2.2, "height": 13, "color": "#F4F1EA"},
      {"kind": "cylinder", "at": [0, 4, 0], "radius": 2.25, "height": 1.6, "color": "#D7443E"},
      {"kind": "cone", "at": [0, 15.4, 0], "radius": 2.0, "height": 2.2, "color": "#D7443E"},
      {"kind": "glow", "at": [0, 13.8, 0], "radius": 5}]},
    {"kind": "path", "at": [0, 8], "to": [-5, -11]}, {"kind": "fence", "at": [-14, -6], "to": [14, -6]},
    {"kind": "bench", "at": [6, -3]}, {"kind": "grass", "at": [0, 0], "radius": 14}]}}
```

- Kinds — primitives: `box cylinder cone sphere` (`size` or `radius`/`height`, `color`, `lit`, `rot`) and
  `group` (`parts`, positioned/rotated/scaled together — model anything: a lighthouse, a rocket, a throne).
  **Macro pieces (expanded by the planner, the actors' `bounds` + `"clear": [[x0, z0, x1, z1]...]` kept free):**
  `{"kind": "town", "at": [x, z], "size": [w, d], "seed": n, "landmarks": 3}` = a lived-in town block (cobbled
  ground, streets of houses, a row of taller shops, a market corner with stalls and bunting, lamps, trees, and
  towers / a bell tower / a church spire tall enough to rise over a town wall; `"tall": false` drops those).
  `{"kind": "wilds", "at": [x, z], "size": [w, d], "density": 0.45, "far": "-z"}` = open nature (grass, rolling
  hills, forest clumps, trees, rocks, flowering bushes, tufts, and mountains far beyond the `far` edge;
  `"mountains": false` to skip; `"keep_stage": false` also fills INSIDE a big stage, keeping only its `"clear"` lanes empty: the
  road, the run lane, where the giants lie). **Never leave an empty far space:** every direction a camera looks needs
  something there (hills, forest, town, mountains, a castle on a hill); bare flat land in the middle distance reads
  as unfinished. The story validator warns about a set side with no backdrop, and the shot probe flags EMPTY frames.
  **Dress both sides of every boundary:** a town wall has the town behind it
  (`town`) and nature in front (`wilds`) in EVERY set that shows it (the square, the valley, the wall top), so a
  camera looking through a gate or over a wall always finds the right world there. Keep density ~0.4–0.5 on
  areas larger than 150 x 100 (render time).
  **Moving / appearing pieces:** `"moveOn": "<word>", "moveTo": [x, y, z], "moveTime": 1.7, "spin": 9, "bounce": 2.4`
  (mountains take `"snow": false` for a volcano: dark rock, a lit crater sphere + `showOn` lava steps down its face)
  `"moves": [{"on": "logs.", "to": [x, y, z], "time": 0.45}, {"on": "rocks.", "to": [...], "bounce": 0.6}]` chains moves
  (lifted overhead into a character's raised hands at y ~3.0, then set down / thrown aside); `"hideOn": "<word>"` removes a
  piece. Actors: `"arriveOn": "<word>"` makes a walk / run end on that word and `animTimeline` entries take `"on": "<word>"`,
  so "run in -> stop -> lift" is ONE continuous take (`{"anim": "run", "to": [...], "arriveOn": "logs.", "animTimeline":
  [{"on": "logs.", "anim": "lift"}]}`). Volcano texture: `"texture": "basalt"` (dark rock, glowing veins). **Lava** is never a box: a mountain takes `"lava": 3` (glowing streams painted on its faces, `"lavaOn": "<word>"` = they appear on that word); flows on the ground use `{"kind": "lava", "at": [x, y, z], "size": [w, thickness, length]}` (a lumpy molten tongue with crust plates, glowing cracks, bubbles and a heat light; `moveOn`/`moveTo` make it creep). **Sea people / wading:** a set on `"base": "beach"` takes `"baseOpts": {"seaLevel": 1.5, "seaOpacity": 0.5, "omit": ["hut", "pier", "umbrellas"]}`: the shore slopes into waist-deep see-through water (the seabed and legs show through), so people in the sea stand at y 0 beyond z -8.5; omit what should not sit on the water. **Waves** are never boxes either: `{"kind": "wave", "at": [x, 0, z], "size": [length, height]}` is a curling crest with a foam lip and spray (stagger 2-3 of them, send them in with `moves`). `exprTimeline` / `animTimeline` entries may use `"on": "<word>"` instead of `"t"`. Camera: `camSize` scales the camera DISTANCE (bigger = farther), and the aim height is focus y + ~2.5 x camSize for medium shots; a beat with several sentences gets one shot per sentence (the `cameras` list is cycled), so pin important sentences with `moments` and their own camera. **Cuts inside a line or pause:** `"shot_cuts": [0.95]` (seconds after the line/moment start) places the cuts yourself, the `cameras` list is followed in order, and `"camSizes": [1.0, 1.25]` gives each of those shots its own size (a close-up stays a close-up while the next take widens). **Action on a sound:** an actor with `"anim": "punch", "beatSfx": "hush"` throws a boxing combo whose punches land exactly on every hit of that cue (alternating fists, a bigger cross ending each burst, a bounce in guard between); frame it in 3/4 (`camYaw` about 0.5, actor `rotY` 0) so the fists cross the frame instead of hiding the face. **Props worth using:** `{"kind": "street_sign", "at": [x, z], "text": "MAIN ST", "textTo": "MANDY AVE", "text2": "OAK LN", "swapOn": "<word>", "rot": <face the camera>}` (a green street sign whose blades sit on top of the pole; the name blade flips to the new name on the word: show a rename instead of a badge; leave out `text2` when a low camera looks along the cross blade, which then draws across the name); `{"kind": "ferris_wheel", "at": [x, 0, z], "hub": 10.8, "radius": 8, "count": 10, "spin": 0}` (rims, spokes, A-frame legs, open gondolas, chasing lights; riders sit in the top cabin at y = hub + radius - 2.38, z = wheel z - 0.35); `{"kind": "bike", "at": [x, z], "basket": true}` (a detailed parked bicycle; the `bike` prop and riders use the same model). **Carrying heavy things:** held prop `"piano"` (or `"car"`) with anim `"carry"` (stomping walk with the load overhead, use `pos` + `to`) or `"lift"` (standing); the load only shows during those anims, so the lingering actor never has it floating overhead later. A `{"kind": "piano", "at": [x, z]}` element is the same piano standing on the ground (hide it with `hideOn` when someone picks it up). `"linger": false` on a line or moment keeps earlier extras out of that shot. **Work + carry anims:** `shovel` (scoop, lift, toss with snow flying; hold prop `shovel`, give `pos`/`to` so the cleared path advances, and lay a snow mound `sphere` ahead that `moves` on the word), `trudge` + prop `sack` (slow hunched walk under a sack of presents, a hand on the sore back), `carry` + `piano`/`car`. A walker with `arriveOn` stops and stands on arrival (or `arriveAnim`). **Horror kit:** set story-level `"tone": "horror"` so dramatic shocks bring dark smoke (not golden sparkle bursts) and reveals a blood-red light.  a character with `"monster": "nightmare"` (plus any preset for the required fields, `"scale": 1.7`, `"eyes": "#FF2A2A"`) is a tall, thin, pitch-black humanoid with arms past the knees, long fingers, glowing eyes and a huge toothy grin; it plays every normal anim plus a twitching head and dark wisps. A transformation: the old body gets `"vanishOn": "<word>"`, the monster at the same mark gets `"appear": "stretch", "appearOn": "<word>"` (it grows up out of a short body), with smoke + shake on the word. Face param `redEyes` (0..1) gives any character burning red slit eyes (build a `creepy_red` expression on `smug` with mouthWidth 1.4, teeth 1). `"stoneOn": "<word>"` turns a person to stone: a grey crust climbs legs, torso, arms (2.4 s) and the pose locks; then cut to a stone-coloured copy of the character (`still: true`) so the frozen face still reads. Clocks: `{"kind": "clock", "at": [x, y, z], "text": "2:14", "textTo": "3:33", "swapOn": "<word>"}` (bedside, glowing digits that glitch on the swap) and `{"kind": "clock_tower", "at": [x, 0, z], "text": "9:10"}` (stone tower, hands spin to `textTo`). **Exact cameras:** `"camAt": [x, y, z], "camAim": [x, y, z], "camFov": 40` on a line or moment places the camera by hand (interiors, inserts, a face over a shoulder); it creeps 12% toward the aim. The fov is VERTICAL and the frame is 9:16, so the visible width is only 0.56 of the height: a full body at 4 m needs fov ~50, a face at 3 m fov ~40. A moment inherits its line's camAt unless it sets `"camAt": null`. People get nudged by the planner (collisions, pairs): read their real positions from storyboard.json before aiming. `"camMove": "push"|"orbit"` makes a moving take. **Looking through a window:** `{"kind": "glass", "at": [x, y, z], "size": [w, h, 0.04]}` is a see-through pane (faint tint + glints); build the wall as boxes AROUND the opening (left, right, below, above) with the lit room behind it, since a house's own windows are opaque. A moment with its own `env` changes the set for the following beats too (env carries over), so give the next beat its `env` back. **Flying:** a seated actor high in the air (`sit`, y > 2.5) glides on a swell and pitches nose-up while climbing, with passengers in sync; chain flight moments with `"ease"` `in` → `linear` → `out` so the sleigh never stops between shots, and open time with `pauses`/`pause_after` so the flight can breathe. Paper you must read: `{"kind": "note", "at": [x, y, z], "text": "TITLE
line
line", "scale": 0.7}` (lined, handwritten). Anyone above y 2.5 skips ground bounds (flying), and `"contact": true` lets two people sit or stand right next to each other (sleigh passengers). Mark ceilings, beams and snow layers `"walkable": true`, or they push actors out of the room. **Christmas kit:** accessories `elf_ears`, `elf_hat`, `santa_hat`, `santa_belt` (elves look right at `"scale": 0.5`); set kinds `xmas_tree` (decorated, twinkling, star, presents), `sleigh` (`team` reindeer, `fly`), `reindeer`, `present`, `coal_sack`, `snowman`, `wreath`; `"xmas": true` on `house` / `house_row` (snowy roof, eave lights, wreath) and `tree` / `tree_row` (snow caps); held props `sleigh` (sit anim + `pos`/`to` = flying sleigh with the team ahead; a passenger sits 1.0 to the rider's local right), `letter`, `present`, `shovel`, `cup` (steaming mug). A garage or shed that reveals something is built hollow (walls + roof + header), with the door hidden on the reveal word. Seasonal flashbacks: copy the set with another ground and `xmas` off, and use a moment with `env` + `"transition": "dip_white"`. Actor `"wear": ["teeth"]` adds 3D shiny dentures for that shot only (new teeth, a big grin). Changes of action blend smoothly (no snap), and idle, walk, talk, wave and laugh all move with weight shifts and sway.
  rolls / flies a piece to a spot on that word (a rock rolling into a crack, a ball, a barrel); `"showOn": "<word>"` keeps
  a piece hidden until that word (paint appearing on a wall, a sign going up). Trigger words of a set count only once
  that set is on screen (a dam's "painted" is not an earlier "painted the road"). A crack that APPEARS: dark zig-zag
  boxes with `showOn` on the crack word, more branches on the "bigger" word, plus `debris` with `"material": "stone"`.
  **Heights:** a primitive's `at` y is its BASE (a sphere `[x, y, z]` with `size` h spans y..y+h: a mound
  whose top should be at 7.6 needs `y = 7.6 - h`). In a raised set (`"floor": 24`, the top of a wall) actor
  heights are measured from that floor: stand people at y 0 there (the planner fixes an absolute height and says so).
  Built pieces: `house house_row building wall road path fence tree tree_row forest bush rock mountain
  water pond river pool bridge platform water_tower car stall tent campfire playground statue flag
  bench lamp lamp_row sign balloons bunting string_lights glow light grass`.
- `at` is `[x, z]` (ground) or `[x, y, z]`; lines (`wall road path fence river bridge *_row string_lights`) go `at`→`to`.
- Solid elements (house, building, wall, rock, tree, pool, water, stall, car, water_tower…) become
  obstacles: the planner keeps every character out of them and inside `bounds`. Houses / house rows take `"lit": false` for a blackout (all windows dark). Any top-level piece can take `"breakOn": "<word>"`: from that word of the narration the piece gives way (pieces go one after another, drop to the water line, tilt and drift off with the current). It is for a bridge breaking, a dam bursting or a wall collapsing in the same shot, with the actors still in it (no set swap). `"breakMode": "sink"` makes the pieces slide down and sink instead (earth sliding off a waking giant). `"breakMode": "burst"` (with `"burstFrom": [x, z]`) smashes them up and outward from that point; they tumble and land on the ground and stay there (a roof bursting as a monster grows through it — split the roof into several boxes). Wide grins: an expression's `mouthWidth` goes up to ~3.5 (ear to ear, with two rows of teeth when `teeth` is set); step it up across `exprTimeline` for a smile that gets "wider and wider". Gates and doors take `"swingOn": "<word>"` (and optionally `"closeOn": "<word>"`) with `"hinge": "left|right"` and `"swing": <rad>`: they swing open on one word and slam shut on another, in the same set. Every part of one gate leaf (planks, studs, bars) takes the same `"hingeAt": [x, z]` so it all swings together (a stud with its own hinge is left hanging in the gateway). `"closeTime": <s>` is how long the slam takes (default 0.22 s; give 2–3 s for a huge gate grinding shut while people sprint through). A `mountain` is a rocky peak with ridges, a grassy skirt (`color2`) and snow once it is 34+ high. Ring an outside valley with them, plus hills (textured spheres), forests, rocks and grass, so it is never flat land. Spheres, cylinders and cones take `"texture"` too (a grassy mound). Mark one `"walkable": true`
  when the action happens in/on it (the pool they splash into, a stage). A walkable box over an obstacle (bridge planks over a creek,
  a dock over water) lets people stand on it even though the water underneath is solid.
- Check the result for free before Stage 3: `python "$S/set_preview.py" --workdir shorts-output/<slug>`
  (wide + two-shot of every set → `set_preview/sheet.png`, ~20 s).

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
