"""Second pass: finer scene-cut detection + cross-video aggregates -> analysis/out/aggregate.json"""
import json, re, subprocess, statistics as st, sys
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parent.parent
OUT = Path(__file__).resolve().parent / "out"
vids = sorted((ROOT / "youtube-references").glob("*.mp4"))
rows = []
for i, p in enumerate(vids, 1):
    d = OUT / f"v{i:02d}"
    m = json.loads((d / "metrics.json").read_text(encoding="utf-8"))
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", str(p), "-vf", "scale=180:-2,select='gt(scene,0.14)',showinfo", "-an", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    raw = [float(x) for x in re.findall(r"pts_time:([0-9.]+)", r.stderr)]
    cuts = []
    for c in raw:  # merge detections closer than 0.35 s (flashes / fast motion)
        if not cuts or c - cuts[-1] > 0.35:
            cuts.append(round(c, 2))
    iv = np.diff([0.0] + cuts + [m["duration"]])
    words = json.loads((d / "transcript.json").read_text(encoding="utf-8"))["words"]
    gaps = [b["start"] - a["end"] for a, b in zip(words[:-1], words[1:])]
    dur = m["duration"]
    # words per decile -> pacing curve
    dec = [sum(1 for w in words if dur * k / 10 <= w["start"] < dur * (k + 1) / 10) for k in range(10)]
    m["cuts_fine"] = {"count": len(cuts), "first_cut": cuts[0] if cuts else None, "in_first_5s": [c for c in cuts if c <= 5],
                      "in_first_12s": [c for c in cuts if c <= 12], "shot_mean": round(float(iv.mean()), 2),
                      "shot_median": round(float(np.median(iv)), 2), "shot_p90": round(float(np.percentile(iv, 90)), 2)}
    m["pause_hist"] = {"0.15-0.3": sum(.15 <= g < .3 for g in gaps), "0.3-0.5": sum(.3 <= g < .5 for g in gaps),
                       "0.5-0.8": sum(.5 <= g < .8 for g in gaps), ">=0.8": sum(g >= .8 for g in gaps)}
    m["words_by_decile"] = dec
    m["is_world_formula"] = bool(re.match(r"\s*in this (world|town)", m["text"]["text"], re.I))
    (d / "metrics.json").write_text(json.dumps(m, indent=1), encoding="utf-8")
    rows.append(m)
    print(m["slug"], m["cuts_fine"]["count"], m["cuts_fine"]["first_cut"], m["cuts_fine"]["in_first_5s"], m["cuts_fine"]["shot_median"], flush=True)
def agg(sel, f):
    v = [f(r) for r in sel if f(r) is not None]
    return {"min": round(min(v), 2), "median": round(st.median(v), 2), "max": round(max(v), 2), "mean": round(st.mean(v), 2)}
W = [r for r in rows if r["is_world_formula"]]
A = {"n_all": len(rows), "n_world_formula": len(W)}
for name, sel in (("all", rows), ("world", W)):
    A[name] = {"duration": agg(sel, lambda r: r["duration"]), "words": agg(sel, lambda r: r["text"]["word_count"]),
               "wpm": agg(sel, lambda r: r["text"]["wpm_overall"]), "sent_len": agg(sel, lambda r: r["text"]["sent_len_mean"]),
               "pause_mean": agg(sel, lambda r: r["text"]["pause_mean"]), "pause_max": agg(sel, lambda r: r["text"]["pause_max"]),
               "first_cut": agg(sel, lambda r: r["cuts_fine"]["first_cut"]), "cuts_first_5s": agg(sel, lambda r: len(r["cuts_fine"]["in_first_5s"])),
               "shot_median": agg(sel, lambda r: r["cuts_fine"]["shot_median"]), "shot_p90": agg(sel, lambda r: r["cuts_fine"]["shot_p90"]),
               "speech_db": agg(sel, lambda r: r["audio"]["speech_rms_db"]), "gap_db": agg(sel, lambda r: r["audio"]["gap_rms_db"]),
               "speech_minus_gap_db": agg(sel, lambda r: (r["audio"]["speech_rms_db"] - r["audio"]["gap_rms_db"]) if r["audio"]["gap_rms_db"] is not None else None),
               "peak_dbfs": agg(sel, lambda r: r["audio"]["peak_dbfs"]), "tempo": agg(sel, lambda r: r["audio"]["tempo_bpm"]),
               "onset": agg(sel, lambda r: r["text"]["first_word_onset"])}
(OUT / "aggregate.json").write_text(json.dumps(A, indent=1), encoding="utf-8")
print(json.dumps(A, indent=1))
