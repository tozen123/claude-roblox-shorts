"""Shot probe: replays the camera rig's math for every shot (no render) and reports what each camera
actually sees, so bad framing is caught in seconds instead of after a preview render.

For each shot (at its middle, or at --at times) it reports:
  - where the subject lands on the 9:16 frame, or OFF-FRAME
  - camera INSIDE something (a giant's body, a wall, a hill)
  - the subject BLOCKED by something between the camera and them
  - FILLS: a near object that covers the middle of the frame (a hay pile, a leg, a wall)
  - SKY: the camera looks up at nothing (no actor or set piece in the middle of the frame)

    python shot_probe.py --workdir shorts-output/<slug> [--at 9.0,35.2] [--all]

Approximations: characters are boxes sized by scale and pose (lying / sitting), set pieces are their
bounding boxes. It is a sanity check, not a renderer: trust a preview render for the final word.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

PRESETS = {  # CameraRig.tsx CAMERA_PRESET_TABLE (from, to, lookY, fov)
    "wide_establishing": ((0, 4.6, 17.5), (0, 4.0, 14.5), 3.7, 52), "low_angle_hero": ((1.3, 0.75, 6.9), (0.8, 0.85, 5.9), 3.05, 50),
    "medium_two": ((0, 2.95, 10.6), (0, 2.85, 9.2), 2.55, 46), "tight_face": ((0.3, 2.45, 3.9), (0.12, 2.43, 3.25), 2.47, 32),
    "vertigo_top_down": ((0, 19, 7.5), (0, 15, 6.2), 0.4, 50), "side_tracking": ((-3.6, 2.75, 11.0), (3.6, 2.75, 11.0), 2.5, 44),
    "worms_eye": ((0.7, 0.22, 3.8), (0.4, 0.28, 2.9), 6.2, 72), "birds_eye": ((0, 36, 12), (0, 31, 9), 0.0, 55)}
ASPECT = 1080 / 1920


def lerp(a, b, k):
    return a + (b - a) * k


def ease(k):
    k = max(0.0, min(1.0, k))
    return k * k * (3 - 2 * k)


def rot_y(v, yaw):
    c, s = math.cos(yaw), math.sin(yaw)
    return (v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c)


def camera(cam: dict, p: float, floor: float):
    if cam.get("at") and cam.get("aim"):  # an authored camera: exact position and look point
        a_, b_ = cam["at"], cam["aim"]
        pos = [a_[0] + (b_[0] - a_[0]) * 0.12 * p, a_[1] + floor, a_[2] + (b_[2] - a_[2]) * 0.12 * p]
        return pos, [b_[0], b_[1] + floor, b_[2]], float(cam.get("fov") or 40)
    f = (cam["focus"][0], cam["focus"][1] + floor, cam["focus"][2])
    z = cam.get("zoom", 1.0)
    if cam["preset"] == "over_the_shoulder" and cam.get("target"):
        b = (cam["target"][0], cam["target"][1] + floor, cam["target"][2])
        dx, dz = b[0] - f[0], b[2] - f[2]
        n = math.hypot(dx, dz) or 1.0
        d = (dx / n, dz / n)
        perp = (d[1], -d[0])
        osz = cam.get("size") or 1.0
        back = lerp(3.0, 2.5, p) * z * osz
        side = lerp(0.7 if n > 8 else 1.25, 0.55 if n > 8 else 1.0, p) * osz
        sg = 1 if perp[1] >= 0 else -1
        pos = (f[0] - d[0] * back + perp[0] * side * sg, f[1] + 2.75 * osz, f[2] - d[1] * back + perp[1] * side * sg + (0 if n > 8 else 1.2))
        return pos, (b[0], b[1] + 2.35 * (cam.get("lookScale") or 1.0), b[2]), 44
    fr, to, ly, fov = PRESETS.get(cam["preset"], PRESETS["medium_two"])
    sz = cam.get("size") or 1.0
    off = (lerp(fr[0], to[0], p) * z * sz, lerp(fr[1], to[1], p) * (z if cam["preset"] == "vertigo_top_down" else 1) * sz, lerp(fr[2], to[2], p) * z * sz)
    if cam.get("move") == "push":
        k = 1 - 0.2 * ease(p)
        off = (off[0] * k, off[1], off[2] * k)
    o = rot_y(off, cam.get("yaw", 0.0) + ((ease(p) - 0.5) * 0.55 if cam.get("move") == "orbit" else 0))
    pos = (f[0] + o[0], max(f[1] + o[1], floor + 0.3), f[2] + o[2])
    return pos, (f[0], f[1] + ly * sz, f[2]), fov


def basis(pos, look):
    fw = [look[i] - pos[i] for i in range(3)]
    n = math.sqrt(sum(c * c for c in fw)) or 1.0
    fw = [c / n for c in fw]
    rt = [fw[2] * 0 - fw[1] * 0, 0, 0]
    up0 = (0, 1, 0)
    rt = [fw[1] * up0[2] - fw[2] * up0[1], fw[2] * up0[0] - fw[0] * up0[2], fw[0] * up0[1] - fw[1] * up0[0]]
    rn = math.sqrt(sum(c * c for c in rt)) or 1.0
    rt = [c / rn for c in rt]
    up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]]
    return fw, rt, up


def project(pt, pos, fw, rt, up, fov):
    d = [pt[i] - pos[i] for i in range(3)]
    zc = sum(d[i] * fw[i] for i in range(3))
    if zc <= 0.05:
        return None
    th = math.tan(math.radians(fov) / 2)
    x = sum(d[i] * rt[i] for i in range(3)) / (zc * th * ASPECT)
    y = sum(d[i] * up[i] for i in range(3)) / (zc * th)
    return (x + 1) / 2, (1 - y) / 2, zc


def actor_at(a: dict, t: float):
    pa = a.get("path")
    if pa:
        k = (t - pa["start"]) / max(1e-3, pa["end"] - pa["start"])
        k = max(0.0, min(1.0, k))
        e = pa.get("ease", "inout")
        k = ease(k) if e == "inout" else k * k if e == "in" else 1 - (1 - k) * (1 - k) if e == "out" else k
        return [lerp(pa["from"][i], pa["to"][i], k) for i in range(3)]
    return list(a["pos"])


class OBox:
    """A character's body as a box in its own frame (rotY), by pose."""

    def __init__(self, a: dict, q, sc: float, floor: float):
        anim = a.get("anim")
        self.ry = a.get("rotY", 0.0)
        y = q[1] + floor
        if anim in ("lie", "sleep"):  # on the back, head ~2.8 x scale behind the feet
            self.c, self.h, self.y = (q[0], q[2]), (1.05 * sc, 1.45 * sc), (y, y + 0.75 * sc)
            self.off = -1.4 * sc
        elif anim == "sit":
            self.c, self.h, self.y = (q[0], q[2]), (1.05 * sc, 0.95 * sc), (y, y + 2.3 * sc)
            self.off = 0.45 * sc
        else:
            self.c, self.h, self.y = (q[0], q[2]), (1.0 * sc, 0.45 * sc), (y, y + 2.75 * sc)
            self.off = 0.0

    def local(self, p):
        dx, dz = p[0] - self.c[0], p[2] - self.c[1]
        c, s = math.cos(self.ry), math.sin(self.ry)
        return (dx * c - dz * s, p[1], dx * s + dz * c - self.off)

    def aabb(self):
        return (-self.h[0], self.y[0], -self.h[1], self.h[0], self.y[1], self.h[1])

    def center(self):
        c, s = math.cos(self.ry), math.sin(self.ry)
        return (self.c[0] + s * self.off, (self.y[0] + self.y[1]) / 2, self.c[1] + c * self.off)


def ob_inside(p, o: OBox, m=0.0):
    return inside(o.local(p), o.aabb(), m)


def ob_hit(p0, p1, o: OBox):
    return seg_hit(o.local(p0), o.local(p1), o.aabb())


def element_boxes(set_: dict, t: float = 0.0):
    """Bounding boxes of a custom set's solid pieces (approximate); pieces that already broke away / sank are gone."""
    out = []

    def add(e, ox=0.0, oy=0.0, oz=0.0):
        k = e.get("kind")
        if e.get("breakAt") is not None and t >= float(e["breakAt"]) + 0.8:
            return
        at = e.get("at") or [0, 0]
        x, y, z = (at[0], 0.0, at[1]) if len(at) == 2 else tuple(at)
        x, y, z = x + ox, y + oy, z + oz
        if k == "group":
            for pt in e.get("parts", []):
                add(pt, x, y, z)
            return
        if k == "box":
            sx, sy, sz = e.get("size", [1, 1, 1])
            out.append((k, (x - sx / 2, y, z - sz / 2, x + sx / 2, y + sy, z + sz / 2)))
        elif k == "sphere":
            sx, sy, sz = e.get("size") or [2 * e.get("radius", 1)] * 3
            out.append((k, (x - sx / 2, y, z - sz / 2, x + sx / 2, y + sy, z + sz / 2)))  # "at" y is the base (CustomSet)
        elif k in ("cylinder", "cone"):
            r, h = e.get("radius", 1), e.get("height", 2)
            out.append((k, (x - r, y, z - r, x + r, y + h, z + r)))
        elif k == "wall":
            a2, b2 = e["at"], e.get("to", e["at"])
            w = e.get("width", 1.0) / 2
            out.append(("wall", (min(a2[0], b2[0]) - w, oy, min(a2[-1], b2[-1]) - w, max(a2[0], b2[0]) + w, oy + e.get("height", 4), max(a2[-1], b2[-1]) + w)))
        elif k == "mountain":
            r = e.get("radius", 40)
            out.append(("mountain", (x - r * 0.7, 0, z - r * 0.7, x + r * 0.7, e.get("height", 50) * 0.6, z + r * 0.7)))
        elif k in ("tree", "house", "building", "stall", "rock", "bush"):
            s = e.get("scale", 1.0)
            r, h = {"tree": (2.2, 7.5), "house": (4.5, 8), "building": (6, 14), "stall": (2, 3), "rock": (1.5, 1.6), "bush": (1.4, 1.6)}[k]
            out.append((k, (x - r * s, y, z - r * s, x + r * s, y + h * s, z + r * s)))
        elif k == "house_row":
            a2, b2 = e["at"], e.get("to", e["at"])
            out.append((k, (min(a2[0], b2[0]) - 3, 0, min(a2[-1], b2[-1]) - 3, max(a2[0], b2[0]) + 3, 8, max(a2[-1], b2[-1]) + 3)))

    for e in set_.get("elements", []):
        add(e)
    return out


def inside(p, b, m=0.0):
    return b[0] - m <= p[0] <= b[3] + m and b[1] - m <= p[1] <= b[4] + m and b[2] - m <= p[2] <= b[5] + m


def seg_hit(p0, p1, b):
    """Fraction along p0->p1 where it enters box b, or None."""
    t0, t1 = 0.0, 1.0
    for i, (lo, hi) in enumerate(((b[0], b[3]), (b[1], b[4]), (b[2], b[5]))):
        d = p1[i] - p0[i]
        if abs(d) < 1e-9:
            if not lo <= p0[i] <= hi:
                return None
            continue
        a, c = (lo - p0[i]) / d, (hi - p0[i]) / d
        a, c = min(a, c), max(a, c)
        t0, t1 = max(t0, a), min(t1, c)
        if t0 > t1:
            return None
    return t0


def probe(sb: dict, shot: dict, t: float) -> list[str]:
    chars = {c["id"]: c for c in sb["characters"]}
    floor = float(shot.get("floor", 0) or 0)
    dur = max(1e-3, shot["end"] - shot["start"])
    p = ease((t - shot["start"]) / dur)
    cam = dict(shot["camera"])
    tr = next((a for a in shot["actors"] if a["id"] == cam.get("track")), None)
    if tr is not None and (tr.get("path") or tr.get("to")):  # transitions.ts shotCamera: the focus follows the tracked actor
        cur = actor_at(tr, t)
        st, en = (tr["path"]["from"], tr["path"]["to"]) if tr.get("path") else (tr["pos"], tr["to"])
        cam["focus"] = [cur[0], cam["focus"][1] - (st[1] + en[1]) / 2 + cur[1], cur[2]]
    pos, look, fov = camera(cam, p, floor)
    fw, rt, up = basis(pos, look)
    things = []
    for a in shot["actors"]:
        sc = float(a.get("scale") or 1.0) * float((chars.get(a["id"]) or {}).get("scale") or 1.0)
        q = actor_at(a, t)
        things.append((a["id"], OBox(a, q, sc, floor), a, q, sc))
    boxes = [(k, b) for k, b in element_boxes((sb.get("sets") or {}).get(shot["env"]) or {}, t)]
    notes = []
    for nm, b, *_ in things:
        if ob_inside(pos, b, 0.1):
            notes.append(f"camera INSIDE {nm}")
    for k, b in boxes:
        if inside(pos, b, 0.05) and k not in ("mountain",):
            notes.append(f"camera INSIDE a {k}")
    # the subject: the first non-extra actor (the camera's focus actor if it tracks one)
    mains = [x for x in things if not x[2].get("extra")]
    track = shot["camera"].get("track")
    fc = shot["camera"]["focus"]
    near = sorted(mains, key=lambda x: math.hypot(x[1].center()[0] - fc[0], x[1].center()[2] - fc[2]))
    subj = next((x for x in mains if x[0] == track), None) or (near[0] if near else None)
    if subj:
        nm, b, a, q, sc = subj
        cx, cy, cz = b.center()
        head = (cx, b.y[1] - 0.35 * sc if a.get("anim") not in ("lie", "sleep") else cy, cz)
        pr = project(head, pos, fw, rt, up, fov)
        if pr is None or not (-0.05 <= pr[0] <= 1.05 and -0.05 <= pr[1] <= 1.05):
            notes.append(f"subject {nm} OFF-FRAME" + (f" ({pr[0]:.2f}, {pr[1]:.2f})" if pr else " (behind the camera)"))
        else:
            for onm, ob, *_ in things:
                if onm == nm:
                    continue
                h = ob_hit(pos, head, ob)
                if h is not None and h < 0.9:
                    notes.append(f"{nm} BLOCKED by {onm}")
                    break
            for k, ob in boxes:
                h = seg_hit(pos, head, ob)
                if h is not None and h < 0.9 and not inside(head, ob):
                    notes.append(f"{nm} BLOCKED by a {k}")
                    break
    # what fills the middle of the frame
    far = [pos[i] + fw[i] * 400 for i in range(3)]
    hits = []
    for nm, b, *_ in things:
        h = ob_hit(pos, far, b)
        if h is not None:
            hits.append((h * 400, nm))
    for k, b in boxes:
        h = seg_hit(pos, far, b)
        if h is not None:
            hits.append((h * 400, f"a {k}"))
    gy = -pos[1] / fw[1] if fw[1] < -1e-6 else None  # distance to the ground plane (y = 0) along the view
    if gy is not None:
        hits.append((gy, "ground"))
    hits.sort()
    # empty background: sample the frame; a ray is "bare" if it only reaches flat ground far away (> 45) or empty
    # sky right at the horizon (no mountain / tree / building skyline). Rich frames have something everywhere.
    bare = total = 0
    th = math.tan(math.radians(fov) / 2)
    for iy in range(-3, 4):
        for ix in range(-2, 3):
            dx, dy = ix / 2.5 * th * ASPECT, iy / 3.5 * th
            dv = [fw[i] + rt[i] * dx + up[i] * dy for i in range(3)]
            n = math.sqrt(sum(c * c for c in dv))
            dv = [c / n for c in dv]
            end = [pos[i] + dv[i] * 400 for i in range(3)]
            near = 1e9
            for _, b, *_r in things:
                h = ob_hit(pos, end, b)
                if h is not None:
                    near = min(near, h * 400)
            for _, b in boxes:
                h = seg_hit(pos, end, b)
                if h is not None:
                    near = min(near, h * 400)
            g = -(pos[1]) / dv[1] if dv[1] < -1e-6 else None
            horizon = -0.12 < dv[1] < 0.18
            if g is not None and g < near:
                total += 1
                bare += g > 22 and near > 1e8 and dv[1] > -0.6  # only flat ground out there (bare mid-ground counts; looking straight down is not "far")
            elif near > 1e8:
                if horizon:
                    total += 1
                    bare += 1  # a bare skyline
            else:
                total += 1
    custom = shot["env"] in (sb.get("sets") or {})  # built-in sets' scenery is not modelled here: no EMPTY verdict on them
    if custom and total and bare / total > 0.34:
        notes.append(f"EMPTY: {bare}/{total} of the frame is bare far land or a bare skyline (add hills, trees, town, mountains there)")
    if not hits:
        notes.append("SKY: nothing in the middle of the frame")
    elif subj and hits[0][1] not in (subj[0], "ground"):
        sd = math.dist(pos, subj[3])
        if hits[0][0] < 0.45 * sd:
            notes.append(f"FILLS: {hits[0][1]} {hits[0][0]:.1f} away covers the middle (subject {sd:.0f} away)")
    return notes, pos


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workdir", required=True)
    ap.add_argument("--at", default="", help="comma-separated times (default: the middle of every shot)")
    ap.add_argument("--all", action="store_true", help="also list shots with no problem")
    args = ap.parse_args()
    sb = json.loads((Path(args.workdir) / "storyboard.json").read_text(encoding="utf-8"))
    times = [float(x) for x in args.at.split(",") if x.strip()]
    bad = 0
    for sh in sb["shots"]:
        ts = [t for t in times if sh["start"] <= t < sh["end"]] if times else [(sh["start"] + sh["end"]) / 2]
        for t in ts:
            notes, pos = probe(sb, sh, t)
            if notes or args.all:
                words = (sh.get("text") or "")[:44]
                print(f"{sh['id']:7} {t:6.2f}s {sh['camera']['preset'][:13]:13} cam({pos[0]:.0f},{pos[1]:.0f},{pos[2]:.0f}) | {words:44} | {'; '.join(notes) or 'ok'}")
            bad += bool(notes)
    print(f"[probe] {bad} shot(s) flagged")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
