#!/usr/bin/env python3
"""Stage 7b — final outputs: an eye-catching thumbnail picked from the best moment of the video, and
the video + thumbnails saved under the story's title.

How the moment is chosen ("the best scene", not a random frame):
  1. every shot proposes its key instant: an impact / hit / power effect, an expression change once
     it has settled, or the middle of the shot (never inside a transition);
  2. each instant is scored from the storyboard: strong expressions on visible faces, face-friendly
     framing (close-up / hero low angle / two-shot), power effects and impacts, conflict (a fight or
     a villain on screen), the story position (climax > rising action > ending > hook), the hero in frame;
  3. the top candidates are rendered (thumbnail mode: no captions, punch-in, punchy grade) and
     re-scored on the image itself: colourfulness, contrast, sharpness;
  4. the winner is rendered at full size and composed: bold 2-4 word hook text with a highlighted
     word, outline and shadow, a top gradient so it pops, plus a 16:9 version (blurred backdrop +
     tilted vertical frame + text).
Override with story.json -> "thumbnail": {"text": "ZERO POWERS?", "highlight": "ZERO", "at": 88.6}
or --at / --text. A candidate sheet (thumbnail_candidates.jpg) shows what was considered.

Outputs in <workdir>: thumbnail.png (1080x1920), thumbnail_16x9.png (1280x720), thumbnail.json,
thumbnail_candidates.jpg, "<Title>.mp4", "<Title> - thumbnail.png", "<Title> - thumbnail 16x9.png".

    python 07_thumbnail.py --workdir shorts-output/<slug> [--video final_short.mp4] [--at 88.6] [--text "..."]
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pipeline_common as C  # noqa: E402

FPS = 60
IMPACT = {"explosion": 5, "shockwave": 4, "burst": 3, "fireball": 4, "beam": 4, "zap": 4, "ice": 3, "portal": 4, "fire": 3, "lightning": 3}
GLOW = {"aura": 2, "sparkles": 1.5, "orbs": 2, "hearts": 1.5, "confetti": 1.5, "smoke": 0.5}
STRONG = {"shocked": 3.5, "scared": 3.5, "furious": 3.5, "crying": 3, "excited": 3, "angry": 3, "laughing": 2.5, "surprised": 3,
          "love": 2.5, "determined": 2.5, "worried": 2, "happy": 1.5, "smug": 2, "sad": 1.5, "embarrassed": 1.5}
FRAMING = {"tight_face": 3, "low_angle_hero": 3.5, "medium_two": 3, "over_the_shoulder": 1.5, "side_tracking": 1.5,
           "wide_establishing": 0.5, "vertigo_top_down": -1}
ACT = {4: 3, 3: 2, 5: 1, 2: 0.5, 1: 1}
VILLAIN = ("villain", "bully", "drainer", "monster", "boss", "enemy")


def at_time(seq, t, key, default):
    v = default
    for e in sorted(seq or [], key=lambda e: e["t"]):
        if t >= e["t"]:
            v = e[key]
    return v


def candidates(sb: dict, story: dict) -> list[dict]:
    roles = {c["id"]: (C.resolve_character(c).get("role") or "").lower() for c in story.get("characters", [])}
    hero = story.get("narrator") or (story.get("characters") or [{}])[0].get("id")
    out = []
    for i, sh in enumerate(sb["shots"]):
        s0, s1 = sh["start"], sh["end"]
        lo = s0 + (0.45 if sh.get("transition", "cut") != "cut" else 0.2)
        hi = s1 - (0.6 if i + 1 < len(sb["shots"]) and sb["shots"][i + 1].get("transition", "cut") in ("sky", "floor", "pass", "whip", "zoom") else 0.15)
        if hi - lo < 0.15:
            continue
        mains = [a for a in sh["actors"] if not a.get("extra")]
        # who the camera actually frames: close presets hold the actors near the focus point
        fx_, fz_ = sh["camera"]["focus"][0], sh["camera"]["focus"][2]
        close = sh["camera"]["preset"] in ("tight_face", "low_angle_hero", "over_the_shoulder")
        framed = [a for a in mains if not close or abs(a["pos"][0] - fx_) < 1.8 and abs(a["pos"][2] - fz_) < 2.5] or mains[:1]
        moments = []
        for f in sh["fx"]:
            if f["type"] in IMPACT and f.get("start") is not None:
                moments.append((f["start"] + 0.15, f"{f['type']} impact"))
        for a in mains:
            for e in a.get("animTimeline") or []:
                if e["anim"] in ("hit", "strike", "fall", "duck", "lunge", "roll"):
                    moments.append((e["t"] + (0.3 if e["anim"] == "strike" else 0.1), f"{a['id']} {e['anim']}"))
            for e in a.get("exprTimeline") or []:
                moments.append((e["t"] + 0.45, f"{a['id']} turns {e['e']}"))
        moments.append((s0 + (s1 - s0) * 0.55, "mid-shot"))
        for t, why in moments:
            t = min(max(t, lo), hi)
            sc, notes = 0.0, [why]
            exprs = []
            for a in framed:
                ex = at_time(a.get("exprTimeline"), t, "e", a.get("expression", "neutral"))
                an = at_time(a.get("animTimeline"), t, "anim", a.get("anim", "idle"))
                exprs.append(ex)
                if an in ("lie",) or abs(abs(a.get("rotY", 0)) - 3.14159) < 0.6:
                    sc -= 1.5
            es = sorted((STRONG.get(e, 0) for e in exprs), reverse=True)[:2]
            sc += sum(es)
            if es and es[0] >= 3:
                notes.append("strong face")
            sc += FRAMING.get(sh["camera"]["preset"], 0)
            live = [f for f in sh["fx"] if (f.get("start") or s0) <= t <= (f.get("end") or s1)]
            imp = max((IMPACT.get(f["type"], 0) for f in live if abs((f.get("start") or s0) - t) < 0.8), default=0)
            sc += imp + min(4, sum(GLOW.get(f["type"], 0) + (1.5 if f["type"] in IMPACT else 0) for f in live))
            ids = {a["id"] for a in framed}
            if any(any(v in roles.get(x, x) for v in VILLAIN) for x in ids) and len(ids) >= 2:
                sc += 3
                notes.append("conflict")
            elif len(ids) >= 2:
                sc += 1
            if hero in ids:
                sc += 3.5  # the story's hero on the cover
            sc += ACT.get(sh.get("act", 1), 0)
            dr = sh.get("drama")
            if dr:  # the story's dramatic moments are the strongest covers (the hit, the shock, the reveal)
                sc += {"impact": 3, "shock": 2.5, "reveal": 2.5, "loss": 2, "chase": 1.5}.get(dr["kind"], 1)
                notes.append(f"drama:{dr['kind']}")
            if sh.get("lighting") in ("storm", "night") and imp:
                sc += 1
            if not mains:
                sc -= 5
            # the subject to aim at: hero if framed, else the framed face with the strongest expression
            aim = hero if hero in ids else (max(framed, key=lambda a: STRONG.get(at_time(a.get("exprTimeline"), t, "e", a.get("expression", "neutral")), 0))["id"] if framed else None)
            out.append({"t": round(t, 3), "shot": sh["id"], "score": round(sc, 2), "why": ", ".join(notes), "aim": aim,
                        "preset": sh["camera"]["preset"], "act": sh.get("act")})
    return out


def diverse_top(cands: list[dict], k: int) -> list[dict]:
    pick: list[dict] = []
    for c in sorted(cands, key=lambda c: -c["score"]):
        if any(c["shot"] == p["shot"] or abs(c["t"] - p["t"]) < 2.0 for p in pick):
            continue
        pick.append(c)
        if len(pick) >= k:
            break
    return pick


def image_score(path: Path) -> dict:
    import numpy as np
    from PIL import Image, ImageFilter
    im = Image.open(path).convert("RGB")
    a = np.asarray(im, dtype=np.float32)
    rg = a[..., 0] - a[..., 1]
    yb = 0.5 * (a[..., 0] + a[..., 1]) - a[..., 2]
    colorful = float(np.sqrt(rg.std() ** 2 + yb.std() ** 2) + 0.3 * np.sqrt(rg.mean() ** 2 + yb.mean() ** 2))
    lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    edges = np.asarray(im.convert("L").filter(ImageFilter.FIND_EDGES), dtype=np.float32)
    return {"colorful": colorful, "contrast": float(lum.std()), "sharp": float(edges.var()), "bright": float(lum.mean())}


def font(size: int):
    from PIL import ImageFont
    for f in ("C:/Windows/Fonts/impact.ttf", "C:/Windows/Fonts/ariblk.ttf", "C:/Windows/Fonts/arialbd.ttf",
              "/System/Library/Fonts/Supplemental/Impact.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
        if Path(f).exists():
            return ImageFont.truetype(f, size)
    return ImageFont.load_default()


def text_layer(words: list[str], highlight: set[str], max_w: int, max_lines: int, start: int):
    """Big outlined hook text, wrapped and fitted; returns an RGBA image."""
    from PIL import Image, ImageDraw, ImageFilter
    size = start
    while size > 40:
        f = font(size)
        lines, cur = [], []
        for w in words:
            test = " ".join(cur + [w])
            if cur and f.getlength(test) > max_w:
                lines.append(cur)
                cur = [w]
            else:
                cur.append(w)
        lines.append(cur)
        if len(lines) <= max_lines and all(f.getlength(" ".join(l)) <= max_w for l in lines):
            break
        size -= 8
    stroke = max(6, size // 11)
    lh = int(size * 1.08)
    W = max_w + stroke * 4
    H = lh * len(lines) + stroke * 4 + 20
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d, ds = ImageDraw.Draw(layer), ImageDraw.Draw(shadow)
    for li, line in enumerate(lines):
        total = f.getlength(" ".join(line))
        x = (W - total) / 2
        y = stroke * 2 + li * lh
        for w in line:
            hot = w.strip("?!.,").upper() in highlight
            ds.text((x + size * 0.06, y + size * 0.08), w, font=f, fill=(0, 0, 0, 200), stroke_width=stroke, stroke_fill=(0, 0, 0, 200))
            d.text((x, y), w, font=f, fill=(255, 214, 10) if hot else (255, 255, 255), stroke_width=stroke, stroke_fill=(15, 15, 20))
            x += f.getlength(w + " ")
    shadow = shadow.filter(ImageFilter.GaussianBlur(size // 14))
    return Image.alpha_composite(shadow, layer)


def compose(still: Path, text: str, highlight: str | None, out_v: Path, out_h: Path) -> None:
    from PIL import Image, ImageDraw, ImageEnhance, ImageFilter
    base = Image.open(still).convert("RGB").resize((1080, 1920), Image.LANCZOS)
    base = ImageEnhance.Color(base).enhance(1.08)
    words = text.upper().split()
    hl = {highlight.upper()} if highlight else {max(words, key=lambda w: (any(ch.isdigit() for ch in w), len(w)))}
    hl = {h.strip("?!.,") for h in hl}  # compared without punctuation
    # vertical cover: top gradient so the text pops, slightly tilted hook text
    v = base.convert("RGBA")
    grad = Image.new("L", (1, 1920))
    for y in range(1920):
        grad.putpixel((0, y), int(170 * max(0.0, 1 - y / 720) ** 1.6))
    shade = Image.new("RGBA", (1080, 1920), (0, 0, 0, 255))
    shade.putalpha(grad.resize((1080, 1920)))
    v = Image.alpha_composite(v, shade)
    tl = text_layer(words, hl, 980, 3, 300).rotate(3, expand=True, resample=Image.BICUBIC)
    v.alpha_composite(tl, ((1080 - tl.width) // 2, 120))
    v.convert("RGB").save(out_v, quality=95)
    # 16:9: blurred, darkened backdrop + the vertical frame tilted on the right + text on the left
    bg = base.crop((0, int(1920 * 0.42 - 304), 1080, int(1920 * 0.42 + 304))).resize((1280, 720), Image.LANCZOS)
    bg = ImageEnhance.Brightness(bg.filter(ImageFilter.GaussianBlur(14))).enhance(0.55).convert("RGBA")
    card = base.resize((370, 658), Image.LANCZOS)
    framed = Image.new("RGBA", (card.width + 16, card.height + 16), (255, 255, 255, 255))
    framed.paste(card, (8, 8))
    framed = framed.rotate(-4, expand=True, resample=Image.BICUBIC)
    bg.alpha_composite(framed, (1280 - framed.width - 40, (720 - framed.height) // 2))
    th = text_layer(words, hl, 740, 3, 220)
    bg.alpha_composite(th, (max(10, (840 - th.width) // 2), (720 - th.height) // 2))
    ImageDraw.Draw(bg)
    bg.convert("RGB").save(out_h, quality=95)


def link_or_copy(src: Path, dst: Path) -> None:
    if dst.exists():
        dst.unlink()
    try:
        os.link(src, dst)
    except OSError:
        shutil.copy2(src, dst)


def main() -> int:
    C.utf8_stdout()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workdir", required=True, type=Path)
    ap.add_argument("--video", type=Path, help="the rendered short (default <workdir>/final_short.mp4)")
    ap.add_argument("--at", type=float, help="force the thumbnail moment (seconds)")
    ap.add_argument("--text", help="hook text (2-4 words)")
    ap.add_argument("--highlight", help="word to colour")
    ap.add_argument("--top", type=int, default=6, help="candidates to render and compare")
    ap.add_argument("--aim", help="actor id, or 'a+b' to frame a pair")
    ap.add_argument("--no-aim", action="store_true", help="keep the shot's own framing (e.g. a two-shot face-off) instead of zooming onto one subject")
    a = ap.parse_args()
    wd = a.workdir.resolve()
    import preview_lib as P

    props = C.load_json(wd / "props.json")
    story = C.load_json(wd / "story.json")
    cfg = story.get("thumbnail") or {}
    title = story.get("title") or wd.name
    name = C.safe_title(title)

    at = a.at if a.at is not None else cfg.get("at")
    cands = candidates(props, story)
    no_aim = a.no_aim or cfg.get("aim", "") is None

    def tprops(c: dict) -> dict:
        aim = None if no_aim else (a.aim or c.get("aim"))
        return {**props, "thumbnail": {"punch": 1.12, "grade": 1, "dist": 7.2, **({"aim": aim} if aim else {})}}
    work = wd / "logs" / "thumbnail"
    if at is None:
        top = diverse_top(cands, a.top)
        paths = [P.stills(tprops(c), [int(round(c["t"] * FPS))], work, 0.35, f"props_thumb{i}.json")[0] for i, c in enumerate(top)]
        ims = [image_score(p) for p in paths]

        def z(key):
            xs = [m[key] for m in ims]
            mu = sum(xs) / len(xs)
            sd = (sum((x - mu) ** 2 for x in xs) / len(xs)) ** 0.5 or 1
            return [(x - mu) / sd for x in xs]
        zc, zk, zs = z("colorful"), z("contrast"), z("sharp")
        for i, c in enumerate(top):
            dark = -2.0 if ims[i]["bright"] < 45 else 0.0
            c["image"] = round(1.6 * zc[i] + 1.2 * zk[i] + 0.8 * zs[i] + dark, 2)
            c["total"] = round(c["score"] + c["image"], 2)
        best = max(top, key=lambda c: c["total"])
        P.sheet(paths, min(6, len(paths)), wd / "thumbnail_candidates.jpg",
                [f"{c['t']:.1f}s {c['total']:+.1f}{' *' if c is best else ''}" for c in top])
    else:
        near = min(cands, key=lambda c: abs(c["t"] - float(at)), default={})
        best = {"t": float(at), "why": "chosen", "score": None, "total": None, "aim": cfg.get("aim") or near.get("aim")}
        top = [best]
    t = best["t"]
    full = P.stills(tprops(best), [int(round(t * FPS))], work, 1.0, "props_thumb.json")[0]
    text = a.text or cfg.get("text") or " ".join(title.split()[:4])
    out_v, out_h = wd / "thumbnail.png", wd / "thumbnail_16x9.png"
    compose(full, text, a.highlight or cfg.get("highlight"), out_v, out_h)
    (wd / "thumbnail.json").write_text(json.dumps({"t": t, "text": text, "why": best.get("why"), "candidates": top}, indent=2), encoding="utf-8")

    # title-named final outputs
    video = (a.video or wd / "final_short.mp4").resolve()
    named = []
    if video.exists():
        link_or_copy(video, wd / f"{name}.mp4")
        named.append(f"{name}.mp4")
    for src, suffix in ((out_v, ""), (out_h, " 16x9")):
        link_or_copy(src, wd / f"{name} - thumbnail{suffix}.png")
    named.append(f"{name} - thumbnail.png")
    print(f"[thumbnail] best moment {t:.2f}s ({best.get('why')}) -> {out_v.name}, {out_h.name}; text \"{text}\"")
    print(f"[thumbnail] outputs: {', '.join(named)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
