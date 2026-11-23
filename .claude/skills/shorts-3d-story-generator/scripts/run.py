#!/usr/bin/env python3
"""One call for Stages 3-7 (after the Stage 2 approval gate): voice -> storyboard -> assets -> render -> QA.

Prints one or two lines per stage (full logs go to <workdir>/logs/), auto-fixes the QA failures it
knows how to fix (one round), and records the run in the learnings store.

    python run.py --workdir shorts-output/<slug>                      # full pipeline -> final_short.mp4
    python run.py --workdir DIR --preview auto                        # voice..assets + labelled preview sheet, no video
    python run.py --workdir DIR --from storyboard                     # skip stages before it (e.g. after visual edits)
    python run.py --workdir DIR --out DIR/test_output.mp4 [--voice-id ID] [--bgm FILE --loop-end 20] [--synth-bgm]

Exit codes: 0 done (QA passed), 1 a stage or QA failed, 2 story not approved (Stage 2 gate).
A full render takes ~10 min: run this in the background and wait for it to finish.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import learnings  # noqa: E402
import pipeline_common as C  # noqa: E402

STAGES = ["voice", "storyboard", "assets", "render", "qa", "thumbnail"]
SCRIPT = {"voice": "02_generate_voice.py", "storyboard": "03_plan_storyboard.py", "assets": "04_prepare_assets.py",
          "render": "05_render_video.py", "qa": "06_qa_validator.py", "thumbnail": "07_thumbnail.py"}

# QA failure (substring of the check name) -> first stage to re-run, and what the fix is
FIXES = [
    (("music", "duck", "voice-to-music", "speech audible"), "assets", "re-level music bed against the voice"),
    (("duration", "sync", "caption", "cut", "shot", "Sun/Moon", "narration starts"), "storyboard", "re-plan from current timestamps"),
    (("decodes", "frozen", "black", "frame", "motion", "distinct"), "render", "re-render"),
]
KEEP = re.compile(r"^\[(voice|storyboard|assets|render|qa|thumbnail)\]|FAIL|BLOCKED|Error|error:", re.I)
NOISE = re.compile(r"^\[render\s+\d+s\] (Rendered|Encoded)|preview sheet|stills ->")


def run_stage(stage: str, wd: Path, extra: list[str], logs: Path) -> int:
    t0 = time.time()
    cmd = [sys.executable, str(HERE / SCRIPT[stage]), "--workdir", str(wd), *extra]
    log = logs / f"{STAGES.index(stage) + 3}_{stage}.log"
    with log.open("w", encoding="utf-8") as lf:
        p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
        assert p.stdout is not None
        keep: list[str] = []
        for line in p.stdout:
            lf.write(line)
            s = line.rstrip()
            if s and KEEP.search(s) and not NOISE.search(s):
                keep.append(s)
            elif s and "preview sheet" in s:
                keep.append(s)
        code = p.wait()
    shown = keep[-4:] if code == 0 else keep[-12:]
    print(f"== {stage} ({time.time() - t0:.0f}s){'' if code == 0 else f' EXIT {code}, log: ' + str(log)}")
    for s in shown:
        print("   " + s[:300])
    return code


def failed_checks(wd: Path) -> list[str]:
    try:
        q = json.loads((wd / "qa_report.json").read_text(encoding="utf-8"))
        return [r["check"] for r in q.get("results", []) if not r.get("pass")]
    except Exception:  # noqa: BLE001
        return ["qa_report.json unreadable"]


def main() -> int:
    C.utf8_stdout()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workdir", required=True, type=Path)
    ap.add_argument("--from", dest="start", choices=STAGES, default="voice")
    ap.add_argument("--preview", help="'auto' or comma-separated seconds: stop after assets and render preview stills")
    ap.add_argument("--out", type=Path)
    ap.add_argument("--voice-id")
    ap.add_argument("--no-cache", action="store_true", help="fresh ElevenLabs take (costs credits)")
    ap.add_argument("--max-tempo", type=float, help="cap on the voice pace-fit stretch (default 1.18)")
    ap.add_argument("--bgm", type=Path)
    ap.add_argument("--loop-start", type=float)
    ap.add_argument("--loop-end", type=float)
    ap.add_argument("--synth-bgm", action="store_true")
    ap.add_argument("--no-autofix", action="store_true")
    a = ap.parse_args()

    wd = a.workdir.resolve()
    story = C.load_json(wd / "story.json") if (wd / "story.json").exists() else {}
    if not story.get("approved"):
        print("[run] BLOCKED: story.json is not approved. Show the story card (Stage 2), ask the approval question, "
              "and only after the user approves run 01_generate_story.py --workdir <dir> --approve.", file=sys.stderr)
        return 2
    logs = wd / "logs"
    logs.mkdir(exist_ok=True)
    out = (a.out or wd / "final_short.mp4").resolve()

    def args_for(stage: str) -> list[str]:
        x: list[str] = []
        if stage == "voice":
            x += ["--voice-id", a.voice_id] if a.voice_id else []
            x += ["--no-cache"] if a.no_cache else []
            x += ["--max-tempo", str(a.max_tempo)] if a.max_tempo else []
        elif stage == "assets":
            x += ["--bgm", str(a.bgm)] if a.bgm else []
            x += ["--loop-start", str(a.loop_start)] if a.loop_start is not None else []
            x += ["--loop-end", str(a.loop_end)] if a.loop_end is not None else []
            x += ["--synth-bgm"] if a.synth_bgm else []
        elif stage == "render":
            x += ["--preview", a.preview] if a.preview else ["--out", str(out)]
        elif stage in ("qa", "thumbnail"):
            x += ["--video", str(out)]
        return x

    todo = STAGES[STAGES.index(a.start):]
    if a.preview:
        todo = [s for s in todo if s not in ("qa", "thumbnail")]
    fixes: list[str] = []
    for attempt in range(2):
        for stage in todo:
            code = run_stage(stage, wd, args_for(stage), logs)
            if code == 2:
                return 2
            if code != 0 and stage == "thumbnail":
                print("[run] thumbnail stage failed (video is fine); re-run: 07_thumbnail.py --workdir <dir>")
                continue
            if code != 0 and stage != "qa":
                learnings.record(wd, fixes)
                return 1
            if stage == "storyboard":
                # camera sanity check (no render): cameras inside bodies / walls, subjects off-frame or hidden
                pr = subprocess.run([sys.executable, str(HERE / "shot_probe.py"), "--workdir", str(wd)], capture_output=True, text=True, encoding="utf-8", errors="replace")
                lines = [x for x in pr.stdout.splitlines() if x.strip()]
                (logs / "4_shot_probe.log").write_text(pr.stdout, encoding="utf-8")
                if lines:
                    print("   " + lines[-1] + (f" (see {logs / '4_shot_probe.log'}; fix camFocus / camYaw / camSize)" if len(lines) > 1 else ""))
                    for x in lines[:-1][:6]:
                        print("     " + x[:220])
        if a.preview:
            return 0
        bad = failed_checks(wd)
        if not bad:
            break
        if attempt == 1 or a.no_autofix:
            break
        first, why = None, []
        for keys, stage, label in FIXES:
            if any(k.lower() in c.lower() for c in bad for k in keys):
                why.append(label)
                if first is None or STAGES.index(stage) < STAGES.index(first):
                    first = stage
        if first is None:
            break
        fixes += why
        print(f"[run] QA failed ({'; '.join(bad[:4])}) -> auto-fix: {', '.join(why)}; re-running from {first}")
        todo = STAGES[STAGES.index(first):]
    rec = learnings.record(wd, fixes)
    bad = failed_checks(wd)
    titled = wd / f"{C.safe_title(story.get('title') or wd.name)}.mp4"
    print(f"[run] {'DONE' if not bad else 'QA FAILED: ' + '; '.join(bad)} -> {titled if titled.exists() else out}")
    if (wd / "thumbnail.png").exists():
        print(f"[run] thumbnail -> {wd / 'thumbnail.png'} (+ 16x9, candidates: thumbnail_candidates.jpg)")
    if rec:
        print(f"[run] learned: {rec['voice_key']} {rec['wpm']} WPM, {rec['words']} words -> {rec['duration']:.1f} s "
              f"(Stage-1 estimate {rec.get('est_seconds_stage1')} s)")
    return 0 if not bad else 1


if __name__ == "__main__":
    sys.exit(main())
