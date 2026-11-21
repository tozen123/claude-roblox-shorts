#!/usr/bin/env python3
"""Assess how the reference Shorts move the camera and change scenes.

For each reference: decode at 8 fps (270 px wide, grey), detect cuts, and inside every shot measure
dense optical flow (Farneback) to classify the camera: static / pan (mean translation) / push-zoom
(radial divergence) / handheld. At each cut, classify the transition: hard cut, whip (motion-blur
frames on either side), dip (near-black/white frames), or zoom transition (large divergence spike).

    python analysis/camera_transitions.py   ->  analysis/out/camera_transitions.json + printed table
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
REFS = ROOT / "youtube-references"
OUT = ROOT / "analysis" / "out" / "camera_transitions.json"
FPS, W = 8, 270


def frames(path: Path) -> np.ndarray:
    pr = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(path)],
                        capture_output=True, text=True)
    w, h = map(int, pr.stdout.strip().split(",")[:2])
    H = int(round(h * W / w / 2) * 2)
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-vf", f"fps={FPS},scale={W}:{H}", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
                       capture_output=True)
    return np.frombuffer(r.stdout, np.uint8).reshape(-1, H, W)


def analyse(path: Path) -> dict:
    F = frames(path)
    n = len(F)
    diff = np.array([0.0] + [float(np.mean(np.abs(F[i].astype(np.int16) - F[i - 1].astype(np.int16)))) for i in range(1, n)])
    sharp = np.array([cv2.Laplacian(f, cv2.CV_64F).var() for f in F])
    luma = F.reshape(n, -1).mean(axis=1)
    thr = max(18.0, float(np.percentile(diff, 97)))
    cuts = [i for i in range(1, n) if diff[i] > thr and diff[i] > 2.2 * np.median(diff[max(1, i - 6): i + 6])]
    merged = []
    for c in cuts:
        if not merged or c - merged[-1] > 2:
            merged.append(c)
    bounds = [0] + merged + [n]
    shots = []
    yy, xx = np.mgrid[0:F.shape[1], 0:F.shape[2]]
    cx, cy = F.shape[2] / 2, F.shape[1] / 2
    rx, ry = (xx - cx), (yy - cy)
    rn = np.sqrt(rx ** 2 + ry ** 2) + 1e-6
    for a, b in zip(bounds[:-1], bounds[1:]):
        if b - a < 3:
            continue
        tx, ty, dv = [], [], []
        for i in range(a + 1, b):
            fl = cv2.calcOpticalFlowFarneback(F[i - 1], F[i], None, 0.5, 3, 15, 3, 5, 1.2, 0)
            tx.append(float(np.median(fl[..., 0])))
            ty.append(float(np.median(fl[..., 1])))
            dv.append(float(np.median((fl[..., 0] * rx + fl[..., 1] * ry) / rn)))
        pan = float(np.hypot(np.mean(tx), np.mean(ty))) * FPS / W  # frame widths per second
        zoom = float(np.mean(dv)) * FPS / W
        jitter = float(np.std(tx) + np.std(ty)) * FPS / W
        kind = "pan" if pan > 0.06 and pan > abs(zoom) * 1.2 else "push" if abs(zoom) > 0.03 else "handheld" if jitter > 0.08 else "static"
        shots.append({"start": round(a / FPS, 2), "dur": round((b - a) / FPS, 2), "kind": kind, "pan": round(pan, 3), "zoom": round(zoom, 3)})
    trans = []
    med_sharp = float(np.median(sharp))
    for c in merged:
        lo, hi = max(0, c - 2), min(n, c + 2)
        if (luma[lo:hi] < 18).any() or (luma[lo:hi] > 238).any():
            trans.append("dip")
        elif sharp[lo:hi].min() < 0.25 * med_sharp:
            trans.append("whip/blur")
        else:
            trans.append("cut")
    kinds = [s["kind"] for s in shots]
    return {
        "file": path.name, "duration": round(n / FPS, 1), "shots": len(shots),
        "shot_types": {k: kinds.count(k) for k in ("static", "push", "pan", "handheld")},
        "transitions": {k: trans.count(k) for k in ("cut", "whip/blur", "dip")},
        "median_shot": round(float(np.median([s["dur"] for s in shots])) if shots else 0, 2),
        "long_moving_shots": sum(1 for s in shots if s["dur"] >= 3.5 and s["kind"] in ("pan", "push")),
    }


def main() -> None:
    res = []
    for p in sorted(REFS.glob("*.mp4")):
        r = analyse(p)
        res.append(r)
        print(f"{r['file'][:34]:34} shots {r['shots']:3} med {r['median_shot']:4}s types {r['shot_types']} trans {r['transitions']} long-moving {r['long_moving_shots']}", flush=True)
    OUT.write_text(json.dumps(res, indent=1), encoding="utf-8")
    tot = {k: sum(r["shot_types"][k] for r in res) for k in ("static", "push", "pan", "handheld")}
    tt = {k: sum(r["transitions"][k] for r in res) for k in ("cut", "whip/blur", "dip")}
    print("TOTAL shot types", tot, "transitions", tt)


if __name__ == "__main__":
    main()
