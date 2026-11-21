# Claude Roblox Shorts

Turn a one line idea into a finished vertical 3D story video (YouTube Shorts / TikTok) in the popular "In this town..." style.

You give Claude a premise like *"In this town, everyone gets only one kind word per day"*. Claude writes the story, asks you to approve it, records the narration, plans every shot, renders a 1080x1920 60 fps video with Roblox style blocky characters, and then checks the result automatically.

All of this runs as a **Claude Code skill**, so you just ask for it in plain words.

## What you get

- Blocky 3D characters and worlds made with Three.js inside Remotion
- An expressive sun / moon sky that reacts to the mood of the story
- Word by word pop captions synced to the voice
- AI narration from ElevenLabs with exact word timings
- Background music that ducks under the voice, plus sound effects
- A QA report that flags problems before you post

## How it works

The pipeline has 7 stages:

1. **Story**: Claude writes a 5 act story from your idea
2. **Approval gate**: you read the script and say yes or ask for changes
3. **Voice**: ElevenLabs narration with word timestamps
4. **Storyboard**: every shot is locked to the spoken words
5. **Assets**: scenes, characters and audio are prepared
6. **Render**: Remotion renders the final MP4
7. **QA**: an automatic check of timing, captions, audio and frames

Nothing is voiced or rendered until you approve the story.

## Requirements

- [Claude Code](https://claude.com/claude-code)
- Python 3.10 or newer
- Node.js 18 or newer
- ffmpeg and ffprobe on your PATH
- An [ElevenLabs](https://elevenlabs.io) API key (optional, but needed for publish quality voice)

Install the Python packages:

```bash
pip install numpy scipy opencv-python pillow requests
```

The Node packages install themselves the first time you render (takes 1 to 2 minutes).

## Setup

1. Clone the repo:

   ```bash
   git clone https://github.com/tozen123/claude-roblox-shorts.git
   cd claude-roblox-shorts
   ```

2. Create a file named `.env` in the project folder with your key:

   ```
   ELEVENLABS_API_KEY=your_key_here
   ```

   No key? It still works using a free offline voice, but that is only good for previews.

3. Add background music. Put an MP3 you have the rights to in
   `.claude/skills/shorts-3d-story-generator/assets/bgm/` and set its file name in `bgm.json` there.
   Music files are not included in this repo.

## How to use

1. Open the project folder in Claude Code.
2. Ask for a short, for example:

   ```
   Make me a story short: In this town, everyone can only say one kind word per day.
   ```

3. Read the story Claude shows you. Reply "approve" or ask for changes.
4. Wait for the render. Your video appears in:

   ```
   shorts-output/<story-name>/final_short.mp4
   ```

5. Check `qa_report.md` in the same folder before posting.

## Running stages by hand

You can also run each step yourself. `SKILL` means `.claude/skills/shorts-3d-story-generator`.

```bash
python SKILL/scripts/01_generate_story.py --prompt "your idea"
python SKILL/scripts/01_generate_story.py --workdir shorts-output/<slug> --approve
python SKILL/scripts/02_generate_voice.py --workdir shorts-output/<slug>
python SKILL/scripts/03_plan_storyboard.py --workdir shorts-output/<slug>
python SKILL/scripts/04_prepare_assets.py --workdir shorts-output/<slug>
python SKILL/scripts/05_render_video.py --workdir shorts-output/<slug>
python SKILL/scripts/06_qa_validator.py --workdir shorts-output/<slug>
```

Tip: add `--preview 3,30,60` to the render step to get still frames quickly before a full render.

## Project layout

```
.claude/skills/shorts-3d-story-generator/
  SKILL.md          Instructions Claude follows
  STYLE_BIBLE.md    Pacing, story structure, colors and camera rules
  scripts/          Python pipeline (stages 1 to 7)
  remotion-app/     React Three Fiber + Remotion video project
  assets/bgm/       Background music config
analysis/           Scripts used to measure reference videos
shorts-output/      Your generated videos (not committed)
```

## Notes

- Keep your `.env` private. It is ignored by git.
- Stories are written fresh each time. Do not copy other creators' scripts.
- Only use music and sound effects you have permission to use.
