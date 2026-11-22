# STYLE BIBLE — "In this town…" 3D Story Shorts

Reference DNA reverse-engineered from the 15 reference Shorts in
`E:\FromC\claude-automations\claude-roblox-shorts\youtube-references`, and the exact numbers the
pipeline enforces. Raw measurements live in `analysis/out/` (per-video `metrics.json`,
`transcript.json`, 4 fps hook contact sheets and 2 fps body contact sheets; aggregate in
`analysis/out/aggregate.json`).

**Method.** `ffprobe` for container facts; `faster-whisper small.en` word timestamps for text and
pacing; `librosa` RMS/beat/centroid for audio; ffmpeg `select=gt(scene,…)` for scene cuts (coarse
pass at 0.30, fine pass at 0.14 with 0.35 s merge); OpenCV k-means for palettes. Frames were sampled
at **4 fps for 0–10 s** and **2 fps afterwards**, and every contact sheet was inspected by eye.
The analysis scripts are `analysis/analyze_refs.py` and `analysis/aggregate.py`.

> The transcripts are the creators' copyrighted text. This bible describes their structure in its
> own words and never copies script lines. Write original stories.

---

## 1. Duration, rhythm and pacing

### 1.1 Per-video measurements

| # | Video | Res | Dur (s) | Words | WPM | Sent. len (mean/max) | Pauses ≥0.3 s (mean/max) | Shots* | Median shot* (s) | Speech/Gap RMS (dB) | Peak dBFS | Formula |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| v01 | Don't Cross The Blue Line | 1080x1440 | 119.1 | 416 | 210 | 7.8/18 | 56 (0.39/1.06) | 32 | 3.37 | -12.8/-16.2 | 0.0 | yes |
| v02 | Don't Get Chased By The Horse | 1080x1440 | 107.7 | 381 | 212 | 6.3/24 | 51 (0.37/0.56) | 41 | 2.10 | -13.4/-17.8 | 0.0 | yes |
| v03 | Every School Has a MONSTER | 1080x1920 | 40.2 | 163 | 244 | 13.6/32 | 2 (0.35/0.36) | 42 | 0.93 | -17.9/-16.9 | -2.2 | yes |
| v04 | I Became a Roman Soldier | 1080x1920 | 50.0 | 228 | 274 | 9.5/20 | 4 (0.32/0.34) | 50 | 0.86 | -12.2/n.a. | 0.0 | no (1st person) |
| v05 | I Mysteriously Woke Up as a Soldier | 1080x1920 | 42.1 | 193 | 275 | 8.8/17 | 3 (0.33/0.34) | 31 | 1.41 | -11.8/n.a. | 0.0 | no (1st person) |
| v06 | I Woke Up on a Gigantic Ship | 1080x1920 | 53.9 | 248 | 276 | 8.3/20 | 3 (0.33/0.40) | 49 | 1.02 | -11.4/-11.7 | 0.0 | no (1st person) |
| v07 | In This World, Everyone Can Fly | 1080x1920 | 104.2 | 400 | 230 | 8.5/17 | 38 (0.36/0.52) | 112 | 0.84 | -15.7/-20.9 | -0.5 | yes |
| v08 | Mr. Smiles Finds Everyone | 1080x1920 | 66.6 | 271 | 244 | 9.7/25 | 3 (0.31/0.32) | 42 | 1.52 | -19.4/n.a. | -2.4 | yes |
| v09 | Never Let Go | 1080x1920 | 150.9 | 627 | 249 | 6.5/15 | 68 (0.41/0.68) | 99 | 1.41 | -20.4/-27.0 | -2.7 | yes ★ |
| v10 | Never Sleep With A Controller | 1080x1440 | 119.4 | 398 | 200 | 5.6/20 | 67 (0.39/0.68) | 37 | 2.42 | -13.4/-17.1 | 0.0 | yes |
| v11 | The Night Exhibits | 1080x1916 | 165.8 | 734 | 266 | 7.5/26 | 18 (0.38/0.54) | 136 | 1.10 | -19.8/-22.1 | -0.9 | no (heist) |
| v12 | The Ocean Pulls Back | 1080x1440 | 135.8 | 441 | 195 | 5.7/25 | 70 (0.42/1.74) | 42 | 2.95 | -12.9/-15.5 | 0.0 | yes |
| v13 | The Stone Gives You Animal Powers | 1080x1440 | 105.6 | 390 | 222 | 7.1/19 | 29 (0.36/0.64) | 30 | 2.91 | -13.9/-16.3 | 0.0 | yes |
| v14 | Water And Fire Don't Mix | 1080x1440 | 126.9 | 396 | 187 | 5.4/13 | 61 (0.43/1.04) | 45 | 2.47 | -12.9/-15.8 | 0.0 | yes |
| v15 | Your Pets Turn Into Ghosts | 1080x1440 | 111.8 | 401 | 215 | 6.2/34 | 37 (0.35/0.54) | 28 | 3.97 | -13.7/-16.9 | 0.0 | yes |

\* The automatic detector undercounts dissolves, whip-pans and fast photoreal camera moves. Hook cut
counts below come from reading the 4 fps contact sheets by eye. ★ = the exemplar this skill's look is
modelled on (sun with a face, water tower ritual, NIGHT badges, LIVE stream, ignored call, storm,
callback ending).

All 15 videos are **60 fps**. Seven are 1080x1920 and eight are 1080x1440 (3:4, padded by the
platform). Narration starts at **0.00 s in 15/15**.

### 1.2 Aggregates for the 11 "In this world/town" videos

| Metric | min | median | max | Pipeline target |
|---|---|---|---|---|
| Runtime (s) | 40.2 | **111.8** (119.1 for the 9 long-form) | 150.9 | **85–155 s, aim 105–130** (`TARGET_SECONDS = 112`) |
| Word count | 163 | 398 (400 long-form) | 627 | ≈ 380–470 |
| WPM incl. pauses | 187 | **215** | 249 | **215** (`TARGET_WPM`) |
| WPM inside the speech span | — | 218.5 | — | — |
| Mean sentence length (words) | 5.4 | **6.5** | 13.6 | short sentences; hard ceiling 22 |
| Pauses ≥ 0.3 s per minute | — | **27** | — | full stop = 0.35–0.45 s, comma = 0.15–0.25 s |
| Mean dramatic pause (s) | 0.31 | **0.37** | 0.43 | — |
| Longest pause (s) | 0.32 | 0.64 | 1.74 | ≤ 1.0 s (end-tail hold 1.4 s) |
| Median shot length (s) | 0.84 | **2.47** (long-form) | 3.97 | **1.5–3.0 s**, never > 3.5 s |
| Cuts in 0–5 s (by eye) | 2 | **3** | 5 | **≥ 2** (planner gives 3–4) |
| First cut (by eye) | 0.75 | **~1.5** | 2.5 | **< 3.5 s** (planner ≈ 1.1–1.7 s) |

**Cadence.** One idea per sentence. Rule sentences run 8–16 words, everything else 3–9 words.
Fragments carry the emotional beats ("Their spot." / "And waited." style). Pause after every full stop.

---

## 2. The "In this town…" hook, second by second

Measured on the formula videos. The structure is identical across them; only the rule changes.

| Window | What happens (reference behaviour) | Visual (reference) | Pipeline rule |
|---|---|---|---|
| **0.0–2.5 s — the rule** | First word at 0.00 s. One sentence states a single supernatural or social law covering *everyone* in the town or world (a shared power, a counter, a curse, a once-a-century event). It is 8–16 words, ending around 2.4–4.9 s. | Wide establishing shot of the town in bright daylight. In ★ the cartoon sun with a face smiles in the top corner and the camera drifts or pushes in; a first cut lands on the rule's noun at 0.75–2.5 s. | Beat 1 *must* open with "In this town/world,". Planner: `wide_establishing` → `low_angle_hero` → `side_tracking`, cuts every ≤ 1.7 s, `magic_chime`. |
| **2.5–6.5 s — two micro-examples** | Two fast, concrete, slightly funny demonstrations of how the rule plays out in daily life (the half-power that barely works; what kids, mailmen or moms do because of it). Usually "Do X, and Y happens. Do Z, and W happens." | 1.5–2.0 s cuts, each showing an anonymous townsperson doing the example. Floating labels name the rule's value (★: "HALF" over heads). | Beats 2–4 are micro-examples with NPCs (`npc0…`), `whoosh` on every cut, counters animate with `tag → tagTo`. |
| **6.5–12 s — the irreversible catch** | The cost or one-way door: once it is spent, given away or hits zero, it never comes back. This sentence is Chekhov's gun for the ending. ★ lands it at ~11 % of the runtime. | The sky turns (sun worried), a close-up of someone who lost it, low angle or top-down. | Last act-1 beat; `sad_sting` on the key word; sun `worried`. |
| **12 s+ — name the duo** | The protagonists are only named *after* the rule is fully taught. Act 1 ends at **12–23 %** of the runtime (median 17 %; ★ 12.7 %). | — | Act 1 ≈ 12 % of words (validator tolerance ±7 %). |

**Hook templates (original wording; fill the blanks):**
- *In this town, every kid is born with ___ floating above their head.*
- *In this world, everyone can ___, as long as ___.*
- *In this town, nobody is allowed to ___ after ___.*
- Micro-examples: *Do ___, and it ___. Do ___, and it ___.*
- Catch: *And once it's gone, you never get it back.* / *And when it hits zero, ___ forever.*

---

## 3. Story shapes across the whole corpus (not one formula)

All 15 transcripts were read for structure (paraphrased here, never copied). They share an opening
and a toolbox, but the middles and endings follow **seven shapes**. The skill used to hard-code ★'s
tragedy; it now asks the writer to pick a shape (`scripts/story_archetypes.py`, validated by Stage 1).

| Shape | References | Spine | Ending |
|---|---|---|---|
| `underdog_gift` | Everyone Can Fly, Animal Powers (snail), Water And Fire (mud), Pets → Ghosts (goldfish) | everyone has a gift; the hero's is the worst; nickname + bully; mentor's cryptic line; crisis where every strong gift fails one by one; "anyone except me"; the weak gift's one odd property saves the bully/town | warm triumph; "Nobody called me X again"; "Now, every…" ritual; last line flips the rule |
| `hidden_truth` | Headless Horseman, School Monster, Mr. Smiles | a feared thing singles the hero out; clues planted as a plain list ("always warm, never cracked"); uncanny chase; the clue clicks and the threat is reframed | the threat becomes an ally; wry closer |
| `secret_origin` | Blue Line | forbidden line; the kid's odd habits and body clues; a friend in danger beyond the line; crossing reveals who they are (and the lost parent) | belonging; the hiding habit dropped |
| `the_warning` | Ocean Pulls Back | rare joyful event; "here's the weird part" omen; mocked hobby + heirloom; the hobby detects the danger; alarm; mass escape | everyone counted safe; heirloom honoured |
| `tragic_sacrifice` | ★ Never Let Go | shared gift; duo ritual; selfish ask; transfer; NIGHT 1/2/3 drift; storm, ignored call; "would have been enough" | tragic callback to the ritual |
| `dark_twist` | Never Sleep With A Controller, Night Exhibits | expert guide/crew; one small wrongness; the goal; the wrongness clicks (villain or unreliable narrator) | eerie, short cold last line |
| `pov_chaos` | Roman Soldier, WWI Soldier, Titanic (40–55 s) | "I woke up…" in history; an order; panicked opposite; accident chain; accidental hero (or fate refuses to change) | punchline or cliffhanger |

**Ten more shapes beyond the corpus** (proven short-form engines, adapted to the same opening and
devices): `loophole` (the rule read literally), `time_loop` (same day until fixed; DAY badges),
`wish_backfire` (literal wish), `swap` (a day in the enemy's body), `secret_helper` (the hidden
guardian revealed), `forbidden_pair` (two who must never touch; the touch is the solution),
`fake_it` (mistaken for the strongest), `karma` (the rule pays you back), `countdown` (a timer that
counts to the moment you save someone), `last_who_remembers` (the only one who remembers). Each has a
hook formula, act spine, ending and a number-tag rule in `scripts/story_archetypes.py`.

**Retention rules.** Rule as a question in 0–2 s; the hero's problem by 8 s; a reveal or reversal
every 10–15 s; open a loop before closing one; specifics over generics; one ≤6-word spoken line per
act; the last line makes the first line mean something new.

**Floating number tags are opt-in** (`"show_tags": true`), only when the world rule itself is a
visible number or word over heads (counters, timers, levels). Other premises get none.

**Voice.** 13 of 15 are first person ("Me? I…", "My name is…"); only ★ and the school-monster cut
are third person. Sentences are 3–9 words; Act 1 is funny even in sad stories.

**Craft devices reused across shapes** (Stage 1 reports how many a script uses; aim for 7+ of 12):
the rule hook; "You see," explainer; 2–3 specific comic proofs with names/numbers; "But here's the
weird part"; the self-intro; the nickname ("Now everyone calls me X") paid off at the end; a
grandparent/parent's cryptic line repeated 2–3 times that clicks at the climax; a planted object or
trait listed plainly; everyone else failing one sentence at a time; "Anyone except me"; micro-beat
climax (counts, onomatopoeia, 1–4-word sentences); the "Now, every…" ending that flips the rule.

**Act mapping.** Each shape keeps the pipeline's 5 acts (they drive cameras, default lighting and the
music plan) with its own word shares, e.g. underdog_gift 15 / 27 / 20 / 25 / 13 %, ★ 12 / 20 / 23 /
23 / 22 %. Runtime ranges are per shape (pov_chaos 35–70 s; the rest 95–165 s).

---

## 4. Visual DNA

### 4.1 Blocky character rig (`remotion-app/src/three/BlockyCharacter.tsx`)

True Roblox **R6** proportions: 1 stud = 0.52 world units, so the avatar is 2 + 2 studs of legs and
torso plus a 1.2-stud head (≈ 2.70 tall, + hair). Parts are near-sharp boxes (bevel 0.035) in
Roblox "Plastic" (roughness 0.42, metalness 0).

| Part | Size (studs → world) | Pivot / position |
|---|---|---|
| Torso | 2 × 2 × 1 → 1.04 × 1.04 × 0.52 | centre y 1.56; breathing scales y by 1 ± 0.018 |
| Head | classic Roblox "rounded can": vertical cylinder r 0.32, height 0.60, edge radius 0.09 (lathe, seam at the back) | neck pivot y 2.08, head centre y 2.40 |
| Arm | 1 × 2 × 1 → 0.52 × 1.04 × 0.52: sleeve (61 %) over skin (39 %) | shoulder pivots x ±0.78, y 1.98 |
| Leg | 1 × 2 × 1 → 0.52 × 1.04 × 0.52 pants + 0.14 shoe band | hip pivots x ±0.26, y 1.04 |
| Hair / hats | short, long, spiky, bun, cap, hood, bald, ponytail, curly, mohawk | accessory pieces: a rounded cap shell over the head top + back/side/fringe blocks |
| Props | phone (glowing screen), treat (cup + topping) | parented to the right hand |

**Clothing** is textured like the references' Roblox shirt/pants templates, never flat colour
(`three/clothing.ts`, styles in `assets/wardrobe.json`). Each body part has its own front, back,
side, top and bottom canvases, with a fabric weave (cotton, plaid, stripes, denim twill, knit, floral,
pique, metal, heavy robe), seams, top-lit fold shading and the garment's details: hoodie pocket and
drawstrings, zippers, collars and plackets, lapels and ties, crests, jersey numbers, chest prints,
ribbed cuffs, jeans stitching and faded knees. Short sleeves and shorts show skin. Accessories (glasses,
beard, mustache, headband, crown, cape, scarf, bow, backpack, bandana mask, earmuffs) sit on the head
or torso.

**Faces** are a Canvas2D rig (`three/faces.ts`, assets in `assets/faces.json`) applied like a Roblox
face decal: a 117° curved strip around the front of the cylindrical head.
- **Rig parameters:** eye open, size, squint, gaze, inner and outer brows, mouth curve, open and width,
  teeth, tongue, blush, tears, sweat, sparkle and heart eyes.
- **Expressions:** 18 built-ins, plus story or user expressions made with `face_lab.py`.
- **Five face styles:** classic, chill (small Roblox dots), anime (iris and lashes), cute, tough.
- **Animation, every frame:**
  - expressions blend (0.32 s, slight overshoot, reaction lift);
  - blinks close in 0.07 s and open in 0.13 s, with occasional doubles;
  - saccades, with eyes leading the head toward the attention target;
  - syllable mouth shapes while speaking;
  - per-expression motion: tremble, laugh bounce, anger twitch, shock pulse, flowing tears and sweat.

  It stays deterministic, cached on quantised parameters.

**Floating world-rule tag** (the reference's "HALF" / counters): a glowing number or word sprite
centred 3.42 units above the feet, 1.4 × 0.7 (crowd 0.8×), bobbing ±0.07 and pulsing ±5 %.
`tag → tagTo` animates a counter over a shot. Colours are cyan `#7CF9FF` (normal), amber `#FFB347`
(low) and red `#FF5A5A` (critical / zero). Tags hide in `tight_face` and `over_the_shoulder`.
Crowd tags only show in wide and top-down shots.

### 4.2 Reactive Sun/Moon and sky (`ReactiveSky.tsx`)

- An expressive **sun** (day, golden) or **moon** (night) with a face, always upper-left, above the
  caption band. Emotions are `smiling` (Acts 1–2), `worried` (the catch, Act 3), `frowning` (Act 4)
  and `crying` (Act 5). It pops 18 % bigger on each cut. Sun rays rotate at 0.25 rad/s; storm dims
  the disc to grey.
- Low-poly cloud clusters drift 0.5–1.3 u/s. Night adds 70 twinkling stars. Storm adds a dark cloud
  ceiling that flashes with lightning.

**Lighting palettes (exact hex used by the renderer):**

| Palette | Sky top | Sky mid | Sky bottom | Ambient | Key light | Fog | Ground |
|---|---|---|---|---|---|---|---|
| Day | `#2F80ED` | `#6DB8FF` | `#CDEBFF` | `#FFFFFF` ×0.85 | `#FFF3D6` ×2.3 | `#CDEBFF` 45–150 | `#6CC24A` |
| Golden hour | `#5B6FD6` | `#FF9E6B` | `#FFD9A0` | `#FFD2A8` ×0.75 | `#FF9D4D` ×2.4 | `#FFC998` 40–140 | `#8DB64A` |
| Night | `#070B24` | `#14215A` | `#2B3F8C` | `#8FA4FF` ×0.75 | `#B4C8FF` ×1.25 | `#16224F` 35–130 | `#2F6B4F` |
| Storm | `#1B2230` | `#343E50` | `#5A6678` | `#9FB0C8` ×0.8 | `#B8C8E0` ×1.0 (+ flash) | `#4A5568` 22–90 | `#3F6B45` |

**Roblox-style lighting** (`RobloxLighting.tsx`): one strong sun with crisp PCF shadows (4096² map),
plus sky-tinted ambient from an environment map generated from the palette's own sky gradient
(PMREM, like Roblox's EnvironmentDiffuse/SpecularScale), which also gives plastic parts their soft
sheen. Per palette (env / flat ambient / sun multipliers): day 0.5 / 0.3 / 1.0, golden 0.5 / 0.32 / 1.0,
night 0.75 / 0.5 / 1.1, storm 0.8 / 0.5 / 1.0; interiors use 70 % of the env. Set pieces default
to roughness 0.6.
At night a warm camera-side fill (`#FFE3C8` ×0.95) keeps skin from going grey. A radial vignette
(0 → 38 % black) sits on top. Dominant colours measured in the references: ★'s hook frames
`#E0CD8E #967841 #1D5896` (sunlit suburb under deep-blue sky); endings shift darker across the corpus
(★ end `#060E21` night navy; v10 `#161112`; v13 `#100F0E`).

### 4.3 Environments (`Environments.tsx`)

| Set | Contents | Typical acts |
|---|---|---|
| `town_square` | paved plaza, fountain with deterministic water drops, 16 houses, clock tower, benches, lamps, trees | 1, 4 (fame) |
| `suburban_street` | sidewalk, road with lane dashes, 13 houses, picket fence, mailboxes, trees, lamps | 1, 2 |
| `water_tower` | elevated platform (floor y = 7), tank with red band, cone roof, railing, ladder, town below | 2 (ritual), 4 (alone), 5 (callback) |
| `school_hallway` | blue lockers, checker floor, classroom doors, banners, clock, light strips | 2, 3 (mockery), 4 |
| `park_tree` | big blocky oak with swing, bench, flowers, pond, hill | 1, 3 (the fatal choice, golden hour) |
| `storm_sky` | wet road with crosswalk, puddles, red traffic light, passing car with headlights, lit windows | 5 |
| `bedroom` | bed, desk + lamp, window showing the sky palette, rug, posters, shelf | 5 (phone scenes) |

Windows glow at golden hour and night. Lamps switch on in golden, night and storm.

### 4.4 Camera choreography (`CameraRig.tsx`)

Offsets are relative to the focus (subject faces +Z). Every preset moves from → to over the shot
(eased) and adds a deterministic handheld drift (±0.09 u; ±0.03 in close-ups) plus a 7 % FOV punch-in
that settles in 0.28 s after each cut. **No shot is ever static.** Screen layout: badges and phone
notifications on top (7–23 %), floating tags from ~28 %, faces around 25–45 %, captions at the bottom
(band ≈ 69–75 %), above the Shorts UI.

| Preset | From → to (x, y, z) | Look-at y | FOV | Use |
|---|---|---|---|---|
| `wide_establishing` | (0, 4.6, 17.5) → (0, 4.0, 14.5) | 3.7 | 52° | rule, location changes, fame, storm |
| `low_angle_hero` | (1.3, 0.75, 6.9) → (0.8, 0.85, 5.9) | 3.05 | 50° | power, status, defiance, the catch |
| `medium_two` | (0, 2.95, 10.6) → (0, 2.85, 9.2) | 2.55 | 46° | the duo, ritual, dialogue |
| `tight_face` | (0.3, 2.45, 3.9) → (0.12, 2.43, 3.25) | 2.47 | 32° | reactions; turns with the subject (yaw = 0.85 × rotY) |
| `over_the_shoulder` | 3.0 → 2.5 behind A, 1.25 → 1.0 aside | B's face | 44° | the ask, confrontations |
| `vertigo_top_down` | (0, 19, 7.5) → (0, 15, 6.2) ×zoom (1.6 on the tower) | 0.4 | 50° | isolation, falls, NIGHT 3 |
| `side_tracking` | (−3.6, 2.75, 11) → (3.6, 2.75, 11) | 2.5 | 44° | walking, running, crowds |

Consecutive shots never repeat a preset. Close-ups frame the speaker of an active bubble. Moving
actors (run, exit, climb) are **tracked**, so the focus follows their interpolated position.
Cut frequency is 1.5–3.0 s in the body and ≤ 1.7 s inside the 0–5 s hook.

### 4.5 Character and FX animation (all pure functions of time, no `useFrame`, no `Math.random`)

| Animation | Key parameters |
|---|---|
| idle / breathing | torso y-scale 1 ± 0.018 at 2.1 rad/s; head sway ±0.05 rad |
| walk | legs ±0.6 rad, arms ±0.5 rad at 9 rad/s, bob 0.06 |
| run | legs ±0.95, arms ±1.0 at 15 rad/s, bob 0.12, lean 0.2 rad |
| float | hover y 0.9 ± 0.22 at 1.7 rad/s, arms spread 0.75 rad |
| wave / cheer / laugh / talk | right arm up 2.55 ± 0.32 at 10 rad/s / jumps 0.38 with both arms up / head bob 11 rad/s / gesturing arm + nods |
| sit / lie / sad | hips −0.75 with legs forward / rotated −90° / head down 0.42 rad, arms limp |
| reach / point / hold_hands | arm forward −1.5 / −1.45 rad (turns toward partner) / arm across 0.62 rad |
| climb / fall / phone | alternating arms −2.6 ± 0.45 / tumbling rotX + flailing / phone held at chest, head tilted down |
| movement | `enter_left/right`, `exit_left/right`, `rise`, `fall`, `climb_up/down`, `approach`, `retreat` (eased lerp across the beat, sliced across sub-shots) |

| FX | Spec |
|---|---|
| Energy-transfer orbs | 14 additive gold sprites arcing from giver's head to receiver's head, staggered, with white cores |
| Rain | 1,100 seeded streaks (0.75 u long, 24–38 u/s, wind slant 0.12) in one `LineSegments` buffer around the focus |
| Lightning | strike every 2.6 s (seeded jitter ≤ 0.9 s), double flicker (decay 14 / 18 s⁻¹), jagged 9-segment bolt, white screen flash ≤ 55 % + light boost |
| Sparkles | 18 four-point stars rising and twinkling around a character |
| Confetti | 70 tumbling paper planes in 6 colours |

### 4.4b Camera motion and transitions (measured: `analysis/camera_transitions.py`)

| Reference set | Static | Push-in | Pan | Handheld | Cuts | Whips | Dips |
|---|---|---|---|---|---|---|---|
| all 15 (274 shots) | 42 % | 20 % | 14 % | 24 % | 94 % | 3 % | 3 % |

The newer, faster references (Ocean, Animal Powers, Water & Fire, Pets, Horseman) hold continuous
moving takes of 4.5–7.8 s (median) that follow the action. Never Let Go is mostly static cuts
(median 2.6 s).

The pipeline therefore uses:
- **pan (no cut)** to carry the camera on to the next action in the same set;
- **hard cuts** for new angles, dialogue turns and most changes of place;
- **scene transitions** where camera and world work together for most changes of place:
  - **sky**: outdoors to outdoors, especially when time passes or an act changes. The camera tilts
    up about 0.8 rad into the shared sky, where the Sun/Moon face carries over and the sky colours
    blend, then the new shot tilts down onto its place.
  - **floor**: the same idea indoors.
  - **pass**: a piece of the outgoing set sweeps across the lens just in front of the camera while
    it trucks sideways, and the cut hides behind it. The piece is a tree trunk in parks, a lamp post
    in streets, a wall edge with door trim indoors, a rock on cliffs, an ice pillar on frozen sets,
    and a curtain on stage. Pass is also used between inside and outside, or when shots are short.
  - Scene transitions alternate, so the same one never runs twice in a row.
- **whips** only when motion carries across a change of place;
- **a crash zoom** for arrivals;
- **dips** for flashbacks (white) and time jumps (black);
- **hard cuts only** in the 0–5 s hook.

### 4.4c Story-relative sets

The references build the places their scripts name:
- an undersea kingdom, a reef and cliffs (Blue Line, Ocean);
- a Halloween street (Horseman);
- a canyon (Fly), a frozen lake and bus (Pets), a cliffside park (Animal Powers);
- a museum at night (Night Exhibits), a game world (Controller);
- battlefields and a ship (the POV videos).

The renderer has 16 sets: the original 7 plus `classroom beach underwater forest cliff museum
frozen_lake rooftop stage`. It also has 4 decor themes (`halloween winter party spooky`) and 23 story
props. Places, lighting and decor are inferred from the line's words when the writer leaves them out.

**Custom sets (scene kit).** Templates are a floor, not a ceiling: when the script names a place
no template really is, the story defines it in `"sets"` from high-level pieces (houses, roads,
rivers, towers, tents, campfires, playgrounds…) and free primitives/groups. Rules that keep sets
believable:
- Everything stands on the ground or on something that can hold it. A water tower gets its own
  fenced lot; houses keep clear of it (never a roof under a tower).
- Water is flat at ground level. Roads and paths lead somewhere. Backdrops sit behind the stage.
- Every set has a walkable box (`bounds`) and solid footprints. Characters stay inside the box,
  out of walls, furniture and water. A corridor exit walks away down the corridor, not through the lockers.
- Side-by-side actors stand ≥ 2.2 apart: an R6 body with arms is about 2.1 wide.

**Contact.** R6 arms are rigid (no elbow), so a touch is solved, not posed. Each interaction names a
contact point on the partner (palm-to-palm, shoulder top, chest surface, around the back). The arm
aims at it, and the stance distance is chosen so a rigid arm can land there. If the palm or forearm
would still end inside the partner's body box, the arm eases back toward a relaxed hang until it is clear.

**Fights.** A fight is a chain of readable moves, one per sentence or moment. Each move is shot
in profile (side_tracking / medium_two) with a low-angle or over-the-shoulder insert. The planner
places the fighters at the distance where the move lands: grab 1.6, strike 1.85, kick 1.95,
standoff 4.6. It times the wind-up so the blow lands on the "hit" word, then adds the victim's
recoil and knockback, an impact burst, a short camera shake and foley on that frame. Use the
taught-move echo: if a mentor teaches "fall, dodge, watch their feet", stage those same moves in the
lesson and again in the climax.

### 4.5b Staging: every sentence shows what it says

`scripts/scene_director.py` splits beats into per-sentence moments and stages each one from its
words. The table lists the most common mappings; all are timed to the verb's word timestamp.

| Line says | On screen |
|---|---|
| "X came / attacked" (villains) | leader gravity-drops from y 11 (0.6 s, ease-in), landing squash + shockwave + dust + thud/impact; others step out of a swirling portal |
| "sneezes … catch fire" | head tips back 0.75 s, snaps forward (poof); the nearest named object bursts into flames and chars |
| "lifts her car" | arms overhead holding a car, wobbling |
| "threw a fireball" | wind-up and throw; a flaming projectile arcs to the target and explodes |
| "fire fists" / "spark" | flames or glow live in the fists (they follow every pose) |
| "froze / ice" | ice shards erupt with frost mist; a frozen target is encased in ice |
| "drained / power is gone / fire went out" | purple energy beam from victim to villain; victim knocked back, hand fire goes out |
| "fell / tripped / rolled / dodged" | real one-shots: topple onto the back (bounce), stumble face-down, tucked forward roll around the body centre, side-steps with a deep lean |
| "dropped out of the sky" | falls from y 8 while toppling, lands with a thud |
| "shattered / exploded / Crack!" | white flash, fireball turning to smoke, debris, camera shake, boom |
| "sent them away" | villains flee |

Fire is layered flame-tongue sprites, a white-hot core, embers and a flickering point light. Ice is
translucent crystal geometry. Electricity is jagged arcs regenerated 30×/s. All of them are pure
functions of time.

### 4.6 Typography and diegetic UI

- **Captions** (`PopCaptions.tsx`): **one word at a time**, lowercase, Arial Black 900 at 92 px, white
  with a 13 % black stroke and a hard drop shadow. Band centred at **72 % of height**: the bottom
  part, as in the photoreal 3:4 family (~67–70 %), kept above the Shorts title/UI area. Each word pops 0.55 → 1.0 with a damped
  bounce (≈ 0.25 s). Numbers and names are 1.28× bigger (★ enlarges key words too). Width auto-fits
  inside 86 % of the frame. Every caption starts exactly on its word timestamp.
- **Speech bubbles**: white, 7 px black border, radius 40, Arial Black 48 px (auto-shrinks to 34).
  The bubble stacks between the status badges (from 15 %) and the speaker, with its tail touching the
  speaker's tag or head. Pop-in with overshoot.
- **Phone banners** (★: "X is calling…" and the text message): a dark glass card that drops in like a
  phone notification at 12 % from the top (fading, so it never sweeps through the captions). `incoming` shakes with red/green buttons; `ignored` stamps a red **IGNORED** (`#FF3B30`);
  `sms` shows the message.
- **Status badges** (★: "NIGHT 1", "NIGHT 3", "LIVE"): yellow `#FFD23F` card with an 8 px black
  border, rotated −3°, top-centre at 7 %. `LIVE` turns red `#FF2D2D` with a blinking dot.

---

## 5. Sound design

**Measured.** Speech-frame RMS median −13.7 dB vs pause-frame RMS −16.9 dB in the formula videos:
the music bed fills pauses only ~3.3 dB under the voice level, so music swells audibly between
sentences and dips under words. 10 of 15 mixes are brick-wall limited at ~0 dBFS. Beat tracking on
the full mixes lands at 99–136 BPM but is dominated by syllable rhythm. The spectral centroid of the
last fifth vs the first half is lower in 5 of 11 videos. In other words, the Act 5 mood shift is
carried by the *music choice* (sparse piano and pads), not by a measurable global EQ change. The
pipeline therefore switches beds explicitly.

| Layer | Pipeline spec |
|---|---|
| Voice | ElevenLabs `eleven_multilingual_v2`, voice `pNInz6obpgDQGcFmaJgB` (stability 0.45, similarity 0.8, style 0.35, speed 1.08), pace-fitted toward 215 WPM with a formant-preserving `rubberband` stretch capped at ×1.18 (≈195 WPM in practice), normalised to −3 dBFS peak, plus a 1.4 s tail for the final hold |
| Music bed | **default:** *TEMPOREX – Numbers*, only its first ~20 s, looped for the whole video (loop end snapped to the best musical seam, 0:20.42; 60 ms equal-gain crossfade, click-free) plus the storm rain bed. **Fallback (`--synth-bgm`):** one pre-mixed WAV: **warm** C–G/B–Am–F piano arpeggio, 84 BPM (Acts 1–2) → **tension** Am–F–Dm–E pulse + pads, 92 BPM (Act 3) → **melancholic** Am–F–C–G sparse piano + ambient swell, 66 BPM (Acts 4–5); 1.2 s equal-power crossfades; storm rain bed during Act 5 rain shots |
| Bed levelling | Stage 5a measures the narration's RMS over its spoken words and scales the bed so the voice sits **12.5 dB above the ducked music** (QA floor 10 dB). This compensates for voices differing by several dB. |
| Ducking | per-frame envelope from exact speech intervals: open 0.50 → ducked 0.20 (−8 dB), attack 0.18 s before each word, release 0.45 s after. Pauses ≥ 0.35 s swell the music audibly (≈ voice − 4.5 dB at full swell, close to the references' −3.3 dB). |
| Master | loudness → −14 LUFS, `alimiter` ceiling 0.85 (−1.4 dBFS sample peak), video stream copied untouched |
| Video | h264 CRF 18, `yuv420p`, BT.709 limited range (Remotion `colorSpace: bt709`; JPEG frames would otherwise leak full-range `yuvj420p`) |

**SFX map**

| Cue | Trigger | File | Vol |
|---|---|---|---|
| whoosh | every location change; very soft (0.09) on any cut that has no other cue | `whoosh.wav` | 0.18 |
| magic_chime (airy shimmer, no melody) | the rule is stated or triggered; counters tick; the transfer | `magic_chime.wav` | 0.50 |
| pop | badge or bubble appears | `pop.wav` | 0.40 |
| phone_buzz | incoming call | `phone_buzz.wav` | 0.60 |
| impact | "hit ignore", hard realisations | `impact.wav` | 0.60 |
| text_ding | text message banner | `text_ding.wav` | 0.50 |
| thunder / rain_thunder | storm establishing shot / rain bed under storm shots | `thunder.wav` / `rain_thunder.wav` | 0.75 / bed |
| crowd_cheer | fame montage | `crowd_cheer.wav` | 0.45 |
| sad_sting (non-melodic low 'dun' hit, no piano) | the catch, the last word spent, "too late" | `sad_sting.wav` | 0.50 |
| heartbeat | panic and running | `heartbeat.wav` | 0.60 |

All SFX are synthesised deterministically by `scripts/04_prepare_assets.py`. To override one, drop a
same-stem file into `assets/audio/`.

---

## 6. Pipeline constants (keep in sync with `scripts/pipeline_common.py`)

`TARGET_WPM 215 · TARGET_SECONDS 112 (85–155) · ACT_BOUNDARIES 12/32/55/78 % ±7 · MAX_SENTENCE_WORDS 22 ·
FPS 60 · 1080×1920 · captions topPct 0.72 (bottom part), 92 px, 86 % width · safe area 10–80 % V / 5–95 % H ·
hook: ≥ 2 cuts in 0–5 s, first cut < 3.5 s, shots ≤ 1.7 s in the hook, ≤ 2.8 s after (QA ceiling 3.5 s) ·
peak < −0.5 dBFS · A/V duration ±0.1 s · voice sync ±45 ms`
