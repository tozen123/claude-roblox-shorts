"""Phase 1 analysis suite: probes, transcribes, cut-detects, samples frames and
measures audio for every reference video. Outputs to analysis/out/."""
import json, re, subprocess, sys, statistics
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
REFS = ROOT / "youtube-references"
OUT = Path(__file__).resolve().parent / "out"
OUT.mkdir(parents=True, exist_ok=True)


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")


def probe(p: Path):
    r = run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
             "stream=width,height,r_frame_rate:format=duration", "-of", "json", str(p)])
    j = json.loads(r.stdout)
    s = j["streams"][0]
    return {"width": s["width"], "height": s["height"], "fps": eval(s["r_frame_rate"]),
            "duration": float(j["format"]["duration"])}


def extract_audio(p: Path, wav: Path, sr: int):
    if not wav.exists():
        run(["ffmpeg", "-y", "-v", "error", "-i", str(p), "-vn", "-ac", "1", "-ar", str(sr), str(wav)])


_model = None


def get_model():
    global _model
    if _model is None:
        from faster_whisper import WhisperModel
        try:
            _model = WhisperModel("small.en", device="cuda", compute_type="int8_float16")
            list(_model.transcribe(np.zeros(16000, dtype=np.float32))[0])
            print("whisper on cuda", flush=True)
        except Exception as e:  # noqa
            print("cuda failed -> cpu:", str(e)[:120], flush=True)
            _model = WhisperModel("small.en", device="cpu", compute_type="int8")
    return _model


def transcribe(wav: Path, out: Path):
    if out.exists():
        return json.loads(out.read_text(encoding="utf-8"))
    segs, _ = get_model().transcribe(str(wav), word_timestamps=True, vad_filter=False, beam_size=5)
    words, segments = [], []
    for s in segs:
        segments.append({"start": s.start, "end": s.end, "text": s.text.strip()})
        for w in s.words or []:
            words.append({"word": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3)})
    data = {"segments": segments, "words": words}
    out.write_text(json.dumps(data, indent=1), encoding="utf-8")
    return data


def scene_cuts(p: Path, thr=0.30):
    r = run(["ffmpeg", "-v", "info", "-i", str(p), "-vf",
             f"scale=270:-2,select='gt(scene,{thr})',showinfo", "-an", "-f", "null", "-"])
    return [round(float(m), 3) for m in re.findall(r"pts_time:([0-9.]+)", r.stderr)]


def extract_frames(p: Path, d: Path, dur: float):
    d.mkdir(parents=True, exist_ok=True)
    if not any(d.glob("hook_*.jpg")):
        run(["ffmpeg", "-y", "-v", "error", "-t", "10", "-i", str(p), "-vf", "fps=4,scale=360:-2",
             "-q:v", "4", str(d / "hook_%03d.jpg")])
    if not any(d.glob("body_*.jpg")):
        run(["ffmpeg", "-y", "-v", "error", "-ss", "10", "-i", str(p), "-vf", "fps=2,scale=360:-2",
             "-q:v", "4", str(d / "body_%04d.jpg")])


def sheet(files, cols, out: Path, w=200, labels=None):
    if not files:
        return
    ims = []
    for i, f in enumerate(files):
        im = cv2.imread(str(f))
        h = int(im.shape[0] * w / im.shape[1])
        im = cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA)
        if labels:
            cv2.rectangle(im, (0, 0), (62, 16), (0, 0, 0), -1)
            cv2.putText(im, labels[i], (2, 12), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1)
        ims.append(im)
    h = ims[0].shape[0]
    rows = []
    for i in range(0, len(ims), cols):
        row = ims[i:i + cols]
        while len(row) < cols:
            row.append(np.zeros((h, w, 3), np.uint8))
        rows.append(np.hstack(row))
    cv2.imwrite(str(out), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 80])


def palette(files, k=6):
    px = []
    for f in files:
        im = cv2.imread(str(f))
        im = cv2.resize(im, (32, 48))
        px.append(im.reshape(-1, 3))
    if not px:
        return []
    px = np.vstack(px).astype(np.float32)
    _, lab, cen = cv2.kmeans(px, k, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 1.0), 3,
                             cv2.KMEANS_PP_CENTERS)
    cnt = np.bincount(lab.flatten(), minlength=k)
    order = np.argsort(-cnt)
    return [{"hex": "#%02x%02x%02x" % (int(cen[i][2]), int(cen[i][1]), int(cen[i][0])),
             "share": round(float(cnt[i]) / len(px), 3)} for i in order]


def audio_metrics(wav22: Path, words):
    import librosa
    y, sr = librosa.load(str(wav22), sr=22050, mono=True)
    hop = 512
    rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop)[0]
    t = librosa.frames_to_time(np.arange(len(rms)), sr=sr, hop_length=hop)
    speech = np.zeros(len(rms), bool)
    for w in words:
        speech |= (t >= w["start"]) & (t <= w["end"])
    gap = np.zeros(len(rms), bool)
    for a, b in zip(words[:-1], words[1:]):
        if b["start"] - a["end"] >= 0.35:
            gap |= (t >= a["end"] + 0.08) & (t <= b["start"] - 0.08)
    db = lambda x: float(20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)) if len(x) else None
    tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
    tempo = float(np.atleast_1d(tempo)[0])
    # energy envelope per 10% of runtime
    n = len(rms)
    deciles = [round(db(rms[int(n * i / 10):int(n * (i + 1) / 10)]), 1) for i in range(10)]
    cent = librosa.feature.spectral_centroid(y=y, sr=sr, hop_length=hop)[0]
    return {"speech_rms_db": db(rms[speech]), "gap_rms_db": db(rms[gap]) if gap.any() else None,
            "peak_dbfs": float(20 * np.log10(np.max(np.abs(y)) + 1e-9)),
            "tempo_bpm": round(tempo, 1), "rms_db_by_decile": deciles,
            "centroid_first_half": round(float(np.mean(cent[:n // 2]))),
            "centroid_last_fifth": round(float(np.mean(cent[int(n * .8):])))}


def text_metrics(words, dur):
    if not words:
        return {}
    text = " ".join(w["word"] for w in words)
    sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]
    sl = [len(s.split()) for s in sents]
    gaps = [round(b["start"] - a["end"], 3) for a, b in zip(words[:-1], words[1:])]
    pauses = [g for g in gaps if g >= 0.3]
    span = words[-1]["end"] - words[0]["start"]
    return {"word_count": len(words), "first_word_onset": words[0]["start"], "last_word_end": words[-1]["end"],
            "wpm_overall": round(len(words) / dur * 60, 1), "wpm_speech_span": round(len(words) / span * 60, 1),
            "sentences": len(sents), "sent_len_mean": round(statistics.mean(sl), 1),
            "sent_len_median": statistics.median(sl), "sent_len_min": min(sl), "sent_len_max": max(sl),
            "pauses_ge_0.3s": len(pauses), "pause_mean": round(statistics.mean(pauses), 3) if pauses else 0,
            "pause_max": max(pauses) if pauses else 0,
            "first_sentences": sents[:6], "last_sentences": sents[-4:], "text": text}


def main():
    vids = sorted(REFS.glob("*.mp4"))
    summary = []
    for i, p in enumerate(vids, 1):
        slug = f"v{i:02d}"
        d = OUT / slug
        d.mkdir(exist_ok=True)
        print(f"[{slug}] {p.name}", flush=True)
        meta = probe(p)
        extract_audio(p, d / "a16.wav", 16000)
        extract_audio(p, d / "a22.wav", 22050)
        tr = transcribe(d / "a16.wav", d / "transcript.json")
        cuts = scene_cuts(p)
        extract_frames(p, d / "frames", meta["duration"])
        hook = sorted((d / "frames").glob("hook_*.jpg"))
        body = sorted((d / "frames").glob("body_*.jpg"))
        sheet(hook, 10, d / "sheet_hook.jpg", 190, [f"{k / 4:.2f}s" for k in range(len(hook))])
        step = max(1, round(len(body) / 70))
        sel = body[::step]
        sheet(sel, 12, d / "sheet_body.jpg", 160, [f"{10 + k * step / 2:.0f}s" for k in range(len(sel))])
        iv = np.diff([0.0] + cuts + [meta["duration"]])
        rec = {"slug": slug, "file": p.name, **meta,
               "text": text_metrics(tr["words"], meta["duration"]),
               "cuts": {"count": len(cuts), "first_cut": cuts[0] if cuts else None,
                        "cuts_first_5s": [c for c in cuts if c <= 5], "cuts_first_12s": [c for c in cuts if c <= 12],
                        "shot_len_mean": round(float(np.mean(iv)), 2), "shot_len_median": round(float(np.median(iv)), 2),
                        "shot_len_p90": round(float(np.percentile(iv, 90)), 2), "all": cuts},
               "palette_hook": palette(hook), "palette_body": palette(body[::4]),
               "palette_last": palette(body[-max(8, len(body) // 6):]),
               "audio": audio_metrics(d / "a22.wav", tr["words"])}
        (d / "metrics.json").write_text(json.dumps(rec, indent=1), encoding="utf-8")
        summary.append(rec)
    (OUT / "summary.json").write_text(json.dumps(summary, indent=1), encoding="utf-8")
    durs = [r["duration"] for r in summary]
    print("DUR min/med/max", min(durs), statistics.median(durs), max(durs))
    print("done")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    main()
