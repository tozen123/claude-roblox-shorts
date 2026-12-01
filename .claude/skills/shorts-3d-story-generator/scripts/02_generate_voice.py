#!/usr/bin/env python3
"""Stage 3 — voice generation with exact word-level timestamps.

Primary:  ElevenLabs  POST /v1/text-to-speech/{voice_id}/with-timestamps
          (character alignment -> word start/end times)
Fallback: used ONLY when ELEVENLABS_API_KEY is unset (or --fallback is passed):
          1. Windows SAPI voice with real word-boundary events (exact timings)
          2. estimated syllable timings + a soft placeholder tone bed (any OS)

Outputs  <workdir>/voice.mp3  and  <workdir>/timestamps.json
    {source, voice, duration, words:[{text,start,end}], beats:[{index,start,end}]}

NEVER run this before the user has approved the story (see SKILL.md, Stage 2).
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

API = "https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/with-timestamps"
from pipeline_common import DEFAULT_VOICE, load_dotenv  # noqa: E402
DEFAULT_MODEL = "eleven_multilingual_v2"
TAIL_SILENCE = 1.4  # seconds of room for the final callback shot
TARGET_WPM = 215


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")


def ffprobe_duration(p: Path) -> float:
    r = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)])
    return float(r.stdout.strip())


def _audio_len(f: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)],
                       capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


def stinger_need(b: dict, word: str) -> float:
    """Seconds a stinger sfx placed "after" this word needs (delay + clip length), so the pause can hold it
    completely and the sound never plays over the narration (or hides the next caption)."""
    norm = lambda x: re.sub(r"[^a-z0-9]", "", x.lower())  # noqa: E731
    audio = Path(__file__).resolve().parent.parent / "assets" / "audio"
    v = b.get("visual") or {}
    cues = list(v.get("sfx") or []) + [c for m in v.get("moments") or [] for c in (m.get("sfx") or [])]
    need = 0.0
    for c in cues:
        if not isinstance(c, dict) or not c.get("after") or norm(c["after"]) != norm(word):
            continue
        f = next((q for q in (audio / "meme" / f"{c['name']}.mp3", audio / f"{c['name']}.mp3") if q.exists()), None)
        if f is not None:
            need = max(need, float(c.get("delay", 0)) + _audio_len(f) + 0.2)
    return need


def insert_pauses(story: dict, beats: list[str], words: list[dict], mp3: Path, duration: float) -> float:
    """A beat with "pause_after": <seconds> gets that much silence after its last word (room for a stinger such as
    the whispered 'hush hush hush' after the hook). Every later word timestamp shifts by the gap."""
    gaps, idx = [], 0
    norm = lambda x: re.sub(r"[^a-z0-9]", "", x.lower())  # noqa: E731
    for b, txt in zip(story.get("beats", []), beats):
        toks = txt.split()
        for pz in b.get("pauses") or []:  # a gap after a word INSIDE the line (room for a meme stinger)
            want = norm(pz["after"])
            k = next((j for j, w in enumerate(toks) if norm(w) == want), None)
            if k is not None and k + 1 < len(toks):
                gaps.append((idx + k + 1, max(float(pz.get("sec", 1.5)), stinger_need(b, pz["after"]))))
        idx += len(toks)
        g = float(b.get("pause_after") or 0)
        if g > 0 and toks:
            g = max(g, stinger_need(b, toks[-1]))
        if g > 0 and 0 < idx <= len(words):
            gaps.append((idx, g))
    gaps.sort()
    if not gaps:
        return duration
    import numpy as np
    sr = 44100
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(mp3), "-f", "s16le", "-ac", "2", "-ar", str(sr), "-"], capture_output=True).stdout
    pcm = np.frombuffer(raw, dtype=np.int16).reshape(-1, 2)
    pieces, last, shift = [], 0, 0.0
    for idx, g in gaps:
        # word times are already shifted by the earlier gaps; the PCM is the original take
        cut_t = words[idx - 1]["end"] - shift + 0.06
        cut = min(len(pcm), max(last, int(cut_t * sr)))
        pieces += [pcm[last:cut], np.zeros((int(g * sr), 2), dtype=np.int16)]
        last = cut
        for w in words[idx:]:
            w["start"] = round(w["start"] + g, 3)
            w["end"] = round(w["end"] + g, 3)
        shift += g
        print(f"[voice] pause {g:.2f}s after word {idx} ('{words[idx - 1]['text']}') at {words[idx - 1]['end']:.2f}s")
    pieces.append(pcm[last:])
    out = np.concatenate(pieces)
    tmp = mp3.with_suffix(".paused.mp3")
    p = subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "s16le", "-ac", "2", "-ar", str(sr), "-i", "-", "-b:a", "192k", str(tmp)], input=out.tobytes())
    if p.returncode != 0:
        raise RuntimeError("ffmpeg failed while inserting pauses")
    tmp.replace(mp3)
    return duration + shift


def narration_from_story(story: dict) -> tuple[str, list[str]]:
    beats = [re.sub(r"\s+", " ", b["text"]).strip() for b in story["beats"]]
    return " ".join(beats), beats


def chars_to_words(chars: list[str], starts: list[float], ends: list[float]) -> list[dict]:
    """ElevenLabs returns per-character timings; fold them into whitespace-delimited words."""
    words, cur, s, e = [], "", None, None
    for ch, a, b in zip(chars, starts, ends):
        if ch.isspace():
            if cur:
                words.append({"text": cur, "start": round(s, 3), "end": round(e, 3)})
            cur, s, e = "", None, None
        else:
            if s is None:
                s = a
            cur += ch
            e = b
    if cur:
        words.append({"text": cur, "start": round(s, 3), "end": round(e, 3)})
    return words


def split_chunks(text: str, limit: int = 4500) -> list[str]:
    sents = re.split(r"(?<=[.!?])\s+", text)
    chunks, cur = [], ""
    for s in sents:
        if cur and len(cur) + 1 + len(s) > limit:
            chunks.append(cur)
            cur = s
        else:
            cur = f"{cur} {s}".strip()
    if cur:
        chunks.append(cur)
    return chunks


def elevenlabs(text: str, key: str, voice_id: str, model: str, speed: float, tmp: Path) -> tuple[Path, list[dict]]:
    import requests

    chunks = split_chunks(text)
    parts, words, offset = [], [], 0.0
    for i, chunk in enumerate(chunks):
        body = {
            "text": chunk,
            "model_id": model,
            "voice_settings": {"stability": 0.45, "similarity_boost": 0.8, "style": 0.35, "use_speaker_boost": True, "speed": speed},
        }
        if i > 0:
            body["previous_text"] = chunks[i - 1][-300:]
        if i + 1 < len(chunks):
            body["next_text"] = chunks[i + 1][:300]
        r = requests.post(
            API.format(voice_id=voice_id),
            params={"output_format": "mp3_44100_128"},
            headers={"xi-api-key": key, "Content-Type": "application/json"},
            json=body,
            timeout=300,
        )
        if r.status_code != 200:
            raise RuntimeError(f"ElevenLabs HTTP {r.status_code}: {r.text[:400]}")
        j = r.json()
        al = j.get("alignment") or j.get("normalized_alignment")
        if not al:
            raise RuntimeError("ElevenLabs response had no alignment block")
        part = tmp / f"part{i}.mp3"
        part.write_bytes(base64.b64decode(j["audio_base64"]))
        for w in chars_to_words(al["characters"], al["character_start_times_seconds"], al["character_end_times_seconds"]):
            words.append({"text": w["text"], "start": round(w["start"] + offset, 3), "end": round(w["end"] + offset, 3)})
        offset += ffprobe_duration(part)
        parts.append(part)
    if len(parts) == 1:
        return parts[0], words
    lst = tmp / "concat.txt"
    lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in parts), encoding="utf-8")
    joined = tmp / "joined.wav"
    r = run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lst), str(joined)])
    if r.returncode != 0:
        raise RuntimeError(r.stderr)
    return joined, words


SAPI_PS = r"""
param([string]$TextFile, [string]$WavFile, [string]$JsonFile, [int]$Rate, [string]$Voice)
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
if ($Voice) { try { $s.SelectVoice($Voice) } catch {} }
$s.Rate = $Rate
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile($WavFile, $fmt)
$text = [System.IO.File]::ReadAllText($TextFile, [System.Text.Encoding]::UTF8)
Register-ObjectEvent -InputObject $s -EventName SpeakProgress -SourceIdentifier sp | Out-Null
$s.Speak($text)
$s.SetOutputToNull()
$s.Dispose()
Start-Sleep -Milliseconds 300
$ev = Get-Event -SourceIdentifier sp | ForEach-Object {
  [pscustomobject]@{ t = $_.SourceEventArgs.AudioPosition.TotalSeconds; pos = $_.SourceEventArgs.CharacterPosition; n = $_.SourceEventArgs.CharacterCount; text = $_.SourceEventArgs.Text }
}
[System.IO.File]::WriteAllText($JsonFile, (ConvertTo-Json @($ev) -Compress), (New-Object System.Text.UTF8Encoding($false)))
"""


def sapi(text: str, tmp: Path, rate: int, voice: str) -> tuple[Path, list[dict]]:
    """Windows SAPI with real SpeakProgress word-boundary events."""
    ps1, txt, wav, js = tmp / "sapi.ps1", tmp / "text.txt", tmp / "sapi.wav", tmp / "events.json"
    ps1.write_text(SAPI_PS, encoding="utf-8")
    txt.write_text(text, encoding="utf-8")
    r = run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ps1), "-TextFile", str(txt),
             "-WavFile", str(wav), "-JsonFile", str(js), "-Rate", str(rate), "-Voice", voice])
    if not wav.exists() or not js.exists():
        raise RuntimeError(f"SAPI failed: {r.stderr[:400]}")
    events = json.loads(js.read_text(encoding="utf-8-sig") or "[]")
    total = ffprobe_duration(wav)
    # SAPI reports AudioPosition in the engine's native 16 kHz clock. We render at 16 kHz so the
    # clocks match; if a different engine still overshoots the file, rescale onto the real duration.
    if events and max(e["t"] for e in events) > total:
        k = (total - 0.35) / max(e["t"] for e in events)
        for e in events:
            e["t"] *= k
    # map each whitespace word of the script to the first boundary event that falls inside it
    spans = [(m.start(), m.end(), m.group()) for m in re.finditer(r"\S+", text)]
    events = sorted((e for e in events if e.get("n", 0) > 0), key=lambda e: e["pos"])
    starts: list[float | None] = []
    k = 0
    for a, b, _ in spans:
        while k < len(events) and events[k]["pos"] < a:
            k += 1
        starts.append(events[k]["t"] if k < len(events) and events[k]["pos"] < b else None)
    if sum(s is not None for s in starts) < 0.8 * len(spans):
        raise RuntimeError("SAPI returned too few word-boundary events")
    # fill gaps by interpolation, then derive ends from the next start
    for i, s in enumerate(starts):
        if s is None:
            prev = starts[i - 1] if i else 0.0
            nxt = next((x for x in starts[i + 1:] if x is not None), total)
            starts[i] = (prev + nxt) / 2
    words = []
    for i, (_, _, w) in enumerate(spans):
        nxt = starts[i + 1] if i + 1 < len(spans) else total
        dur_cap = 0.085 * len(w) + 0.16
        end = min(nxt - 0.01, starts[i] + dur_cap) if nxt > starts[i] else starts[i] + 0.05
        words.append({"text": w, "start": round(starts[i], 3), "end": round(max(end, starts[i] + 0.04), 3)})
    return wav, words


def syllables(word: str) -> int:
    w = re.sub(r"[^a-z]", "", word.lower())
    if not w:
        return 1
    n = len(re.findall(r"[aeiouy]+", w))
    if w.endswith("e") and n > 1 and not w.endswith(("le", "ee")):
        n -= 1
    return max(1, n)


def estimated(text: str, tmp: Path, wpm: float) -> tuple[Path, list[dict]]:
    """Last-resort realistic timing model: syllable-weighted word lengths + punctuation pauses."""
    import numpy as np
    import wave

    toks = text.split()
    units = [0.55 + 0.45 * syllables(w) for w in toks]
    pauses = [0.36 if re.search(r"[.!?]$", w) else 0.16 if re.search(r"[,;:]$", w) else 0.0 for w in toks]
    speak_time = len(toks) / wpm * 60 - sum(pauses)
    k = speak_time / sum(units)
    t, words = 0.05, []
    for w, u, p in zip(toks, units, pauses):
        d = u * k
        words.append({"text": w, "start": round(t, 3), "end": round(t + d * 0.92, 3)})
        t += d + p
    sr = 44100
    n = int((t + 0.2) * sr)
    y = np.zeros(n)
    for i, w in enumerate(words):  # soft pitched blips so sync is audible while auditioning
        a, b = int(w["start"] * sr), int(w["end"] * sr)
        tt = np.arange(b - a) / sr
        f = 170 + 40 * ((i * 7) % 5)
        y[a:b] += np.sin(2 * np.pi * f * tt) * np.hanning(b - a) * 0.5
    wav = tmp / "estimated.wav"
    with wave.open(str(wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes((y * 32767 * 0.6).astype("<i2").tobytes())
    return wav, words


def finalize(src: Path, dst: Path, tempo: float = 1.0) -> float:
    """Normalize peak to -3 dBFS, optional tempo trim, pad the tail, encode mp3. Start offset is untouched."""
    r = run(["ffmpeg", "-v", "info", "-i", str(src), "-af", "volumedetect", "-f", "null", "-"])
    m = re.search(r"max_volume:\s*(-?[0-9.]+) dB", r.stderr)
    gain = (-3.0 - float(m.group(1))) if m else 0.0
    af = []
    if abs(tempo - 1.0) > 0.005:
        has_rb = "rubberband" in run(["ffmpeg", "-hide_banner", "-filters"]).stdout
        # rubberband (formant-preserving, crisp transients) sounds far more natural than atempo on real voices
        af.append(f"rubberband=tempo={tempo:.4f}:transients=crisp:formant=preserved:pitchq=quality"
                  if has_rb else f"atempo={tempo:.4f}")
    af += [f"volume={gain:.2f}dB", f"apad=pad_dur={TAIL_SILENCE}"]
    r = run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-af", ",".join(af), "-ar", "44100", "-ac", "2",
             "-c:a", "libmp3lame", "-b:a", "192k", str(dst)])
    if r.returncode != 0:
        raise RuntimeError(r.stderr)
    return ffprobe_duration(dst)


def main() -> int:
    wd_arg = next((sys.argv[i + 1] for i, x in enumerate(sys.argv[:-1]) if x == "--workdir"), None)
    envs = load_dotenv(*([Path(wd_arg)] if wd_arg else []), Path.cwd())
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workdir", required=True, type=Path)
    ap.add_argument("--voice-id", default=os.environ.get("ELEVENLABS_VOICE_ID", DEFAULT_VOICE))
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--speed", type=float, default=1.08, help="ElevenLabs voice speed (0.7-1.2)")
    ap.add_argument("--fallback", action="store_true", help="force the offline fallback even if a key is set")
    ap.add_argument("--sapi-voice", default="Microsoft David Desktop")
    ap.add_argument("--wpm", type=float, default=TARGET_WPM, help="pace target (reference median 215 WPM)")
    ap.add_argument("--max-tempo", type=float, default=1.18,
                    help="cap on the time-stretch used to reach --wpm with ElevenLabs (1.0 = never stretch)")
    ap.add_argument("--no-cache", action="store_true", help="always request a fresh ElevenLabs take")
    ap.add_argument("--require-approval", action=argparse.BooleanOptionalAction, default=True)
    a = ap.parse_args()

    wd = a.workdir.resolve()
    story = json.loads((wd / "story.json").read_text(encoding="utf-8"))
    if a.require_approval and not story.get("approved"):
        print("[voice] BLOCKED: story.json is not approved. Present the story to the user (Stage 2) and, only after "
              "they approve, run: 01_generate_story.py --workdir <dir> --approve", file=sys.stderr)
        return 2
    text, beats = narration_from_story(story)
    key = os.environ.get("ELEVENLABS_API_KEY", "").strip()

    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        tempo = 1.0
        if key and not a.fallback:
            # cache the raw take so re-runs (pace tweaks, re-renders) never spend ElevenLabs credits twice
            h = hashlib.sha1(json.dumps([text, a.voice_id, a.model, a.speed]).encode()).hexdigest()[:16]
            cdir = wd / ".voice_cache"
            c_mp3, c_json = cdir / f"{h}.mp3", cdir / f"{h}.json"
            if c_mp3.exists() and c_json.exists() and not a.no_cache:
                print(f"[voice] ElevenLabs take reused from cache ({c_mp3.name})")
                src, words = c_mp3, json.loads(c_json.read_text(encoding="utf-8"))
            else:
                print(f"[voice] ElevenLabs voice={a.voice_id} model={a.model} (key from {'env' if not envs else 'env/.env'})")
                src, words = elevenlabs(text, key, a.voice_id, a.model, a.speed, tmp)
                cdir.mkdir(exist_ok=True)
                r = run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-c:a", "libmp3lame", "-b:a", "192k", str(c_mp3)])
                if r.returncode == 0:
                    c_json.write_text(json.dumps(words), encoding="utf-8")
            source, voice = "elevenlabs", a.voice_id
            # pace-fit toward the reference WPM; capped so the voice never sounds rushed
            span = words[-1]["end"] - words[0]["start"]
            tempo = max(1.0, min(a.max_tempo, a.wpm / max(1.0, len(words) / span * 60)))
        else:
            reason = "--fallback" if a.fallback else "ELEVENLABS_API_KEY is not set"
            print(f"[voice] {reason} -> offline timed fallback (set the key for the real ElevenLabs voice)")
            try:
                src, words = sapi(text, tmp, rate=2, voice=a.sapi_voice)
                source, voice = "sapi", a.sapi_voice
                # nudge the pace toward the reference WPM (clamped so it never sounds chipmunked)
                span = words[-1]["end"] - words[0]["start"]
                tempo = max(0.9, min(1.2, a.wpm / max(1.0, len(words) / span * 60)))
            except Exception as e:  # noqa: BLE001
                print(f"[voice] SAPI unavailable ({e}); using estimated timings")
                src, words = estimated(text, tmp, a.wpm)
                source, voice = "estimated", "placeholder-tone"
        if abs(tempo - 1.0) > 0.005:
            for w in words:
                w["start"] = round(w["start"] / tempo, 3)
                w["end"] = round(w["end"] / tempo, 3)
        duration = finalize(src, wd / "voice.mp3", tempo)
        duration = insert_pauses(story, beats, words, wd / "voice.mp3", duration)

    # sanity: the aligned words must be the script's words, in order
    script_tokens = text.split()
    if len(words) != len(script_tokens):
        print(f"[voice] WARNING: {len(words)} aligned words vs {len(script_tokens)} script tokens", file=sys.stderr)
    for i in range(1, len(words)):
        if words[i]["start"] < words[i - 1]["start"]:
            words[i]["start"] = words[i - 1]["start"]
        words[i]["end"] = max(words[i]["end"], words[i]["start"] + 0.03)

    # beat boundaries (first word of each beat) for the storyboard planner
    idx, beat_spans = 0, []
    for bi, b in enumerate(beats):
        n = len(b.split())
        seg = words[idx: idx + n]
        if seg:
            beat_spans.append({"index": bi, "first_word": idx, "word_count": n, "start": seg[0]["start"], "end": seg[-1]["end"]})
        idx += n

    span = words[-1]["end"] - words[0]["start"]
    out = {
        "source": source,
        "voice": voice,
        "duration": round(duration, 3),
        "speech_end": words[-1]["end"],
        "wpm": round(len(words) / span * 60, 1),
        "tempo": round(tempo, 4),
        "word_count": len(words),
        "words": words,
        "beats": beat_spans,
    }
    (wd / "timestamps.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    print(f"[voice] source={source} words={len(words)} wpm={out['wpm']} duration={duration:.2f}s -> {wd / 'voice.mp3'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
