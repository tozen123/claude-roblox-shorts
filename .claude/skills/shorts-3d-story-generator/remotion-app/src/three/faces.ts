import * as THREE from 'three';
import FACES from '../assets/faces.json';

/**
 * Animated face rig. An expression is a set of rig parameters (src/assets/faces.json), not an
 * image: the face is redrawn from parameters every frame, so expressions BLEND into each other
 * (eased, with a little overshoot), eyelids close and open on a natural blink curve (sometimes a
 * double blink), the eyes dart and lead the head toward what the character looks at, the mouth
 * shapes syllables while the character talks, and each expression adds its own idle motion
 * (fear trembles, laughter bounces, anger twitches the brows, tears flow, shock pulses the eyes).
 * Pure function of time + seeded randomness -> deterministic renders. Textures are cached on
 * quantised parameters.
 */

export type FaceParams = {
	eyeOpen: number;
	eyeScale: number;
	squint: number;
	lookX: number;
	lookY: number;
	browIn: number;
	browOut: number;
	browY: number;
	mouthCurve: number;
	mouthOpen: number;
	mouthWidth: number;
	teeth: number;
	tongue: number;
	blush: number;
	tears: number;
	sweat: number;
	sparkle: number;
	heartEyes: number;
	/** 0..1 glowing red monster eyes (a slit pupil, no highlights) */
	redEyes: number;
	/** derived per frame */
	wobble: number;
	flow: number;
};
type Motion = {tremble?: number; bounce?: number; twitch?: number; pulse?: number; dart?: number; flow?: number};
export type ExpressionDef = Partial<FaceParams> & {motion?: Motion};
export type FaceStyle = {eyeR: number; eyeDX: number; eyeY: number; mouthY: number; brow: number; lashes: number; iris: string | null; eyeRound: number; ink?: string; eyesOnly?: number};

const KEYS = ['eyeOpen', 'eyeScale', 'squint', 'lookX', 'lookY', 'browIn', 'browOut', 'browY', 'mouthCurve', 'mouthOpen', 'mouthWidth', 'teeth', 'tongue', 'blush', 'tears', 'sweat', 'sparkle', 'heartEyes', 'redEyes'] as const;
const MKEYS = ['tremble', 'bounce', 'twitch', 'pulse', 'dart', 'flow'] as const;
const BASE: FaceParams = {eyeOpen: 1, eyeScale: 1, squint: 0, lookX: 0, lookY: 0, browIn: 0, browOut: 0, browY: 0, mouthCurve: 0, mouthOpen: 0, mouthWidth: 0.9, teeth: 0, tongue: 0, blush: 0, tears: 0, sweat: 0, sparkle: 0, heartEyes: 0, redEyes: 0, wobble: 0, flow: 0};

const BUILTIN = FACES.expressions as Record<string, ExpressionDef>;
const STYLES = FACES.styles as unknown as Record<string, FaceStyle>;
export const EXPRESSION_NAMES = Object.keys(BUILTIN);
export const FACE_STYLES = Object.keys(STYLES).filter((k) => !k.startsWith('_'));
export const faceStyle = (name?: string): FaceStyle => STYLES[name ?? 'classic'] ?? STYLES.classic;

/** Story-level reusable expressions (storyboard.expressions), registered by the Composition. */
let custom: Record<string, ExpressionDef & {base?: string}> = {};
export const registerExpressions = (defs: Record<string, ExpressionDef & {base?: string}> | undefined) => {
	custom = defs ?? {};
};
const defOf = (name: string): ExpressionDef => {
	const c = custom[name];
	if (c) {
		const b = c.base ? BUILTIN[c.base] ?? {} : {};
		return {...b, ...c, motion: {...(b.motion ?? {}), ...(c.motion ?? {})}};
	}
	return BUILTIN[name] ?? BUILTIN.neutral;
};

/* ---------------- deterministic helpers ---------------- */
const h1 = (n: number) => {
	const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
	return x - Math.floor(x);
};
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const easeBlend = (k: number) => (k >= 1 ? 1 : 1 - Math.pow(1 - k, 3) + Math.sin(k * Math.PI) * 0.1);

export type FaceInput = {
	expression: string;
	timeline?: {t: number; e: string}[];
	t: number;
	seed: number;
	talking?: boolean;
	/** -1..1: where the character is attending, relative to where the head points */
	attend?: number;
	/** personality: blink rate multiplier (1 = normal) */
	blink?: number;
	frozen?: boolean;
	/** seconds an expression change takes */
	blendT?: number;
};

/** Rig parameters at time t. */
export const faceAt = (f: FaceInput): FaceParams => {
	const t = f.frozen ? 0 : f.t;
	// ---- expression blend along the timeline
	const tl = [{t: -1e9, e: f.expression}, ...(f.timeline ?? [])].sort((a, b) => a.t - b.t);
	let ci = 0;
	for (let i = 0; i < tl.length; i++) if (f.t >= tl[i].t) ci = i;
	const cur = defOf(tl[ci].e);
	const prev = ci > 0 ? defOf(tl[ci - 1].e) : cur;
	const k = ci > 0 ? easeBlend(clamp((f.t - tl[ci].t) / (f.blendT ?? 0.32), 0, 1)) : 1;
	const P = {...BASE};
	for (const key of KEYS) {
		const a = (prev[key] as number | undefined) ?? BASE[key];
		const b = (cur[key] as number | undefined) ?? BASE[key];
		P[key] = a + (b - a) * k;
	}
	const M: Required<Motion> = {tremble: 0, bounce: 0, twitch: 0, pulse: 0, dart: 0, flow: 0};
	for (const key of MKEYS) {
		const a = prev.motion?.[key] ?? 0;
		const b = cur.motion?.[key] ?? 0;
		M[key] = a + (b - a) * k;
	}
	const s = f.seed;
	// a fresh change reads as a reaction: brief brow lift + eye widen on the switch
	if (ci > 0 && f.t - tl[ci].t < 0.25) {
		const r = Math.sin(((f.t - tl[ci].t) / 0.25) * Math.PI);
		P.browY -= 4 * r;
		P.eyeScale += 0.06 * r;
	}

	// ---- breathing micro-motion
	P.browY += Math.sin(t * 1.7 + s) * 0.8;
	P.mouthCurve += Math.sin(t * 0.9 + s * 2) * 0.03;

	// ---- blinks: irregular, sometimes doubled, eyelids close fast and open slower
	if (!f.frozen) {
		const per = 3.6 / Math.max(0.3, f.blink ?? 1);
		const tt = t + h1(s) * per;
		const n = Math.floor(tt / per);
		for (const m of [n, n - 1]) {
			const start = m * per + h1(m + s * 13) * per * 0.45;
			for (const st of h1(m * 7 + s) < 0.18 ? [start, start + 0.24] : [start]) {
				const d = tt - st;
				if (d >= 0 && d < 0.2) {
					const c = d < 0.07 ? d / 0.07 : 1 - (d - 0.07) / 0.13;
					P.eyeOpen *= 1 - 0.96 * clamp(c, 0, 1) * (1 - M.pulse * 0.7);
				}
			}
		}
	}

	// ---- gaze: lead the head toward the target, plus saccades (more when nervous)
	const seg = Math.floor((t + h1(s + 3)) / (1.1 - M.dart * 0.6));
	const gx = (h1(seg * 3.1 + s) - 0.5) * 2;
	const gy = (h1(seg * 5.7 + s) - 0.5) * 2;
	P.lookX = clamp(P.lookX + (f.attend ?? 0) * 0.7 + gx * (0.18 + M.dart * 0.5), -1, 1);
	P.lookY = clamp(P.lookY + gy * (0.12 + M.dart * 0.3), -1, 1);

	// ---- expression motion
	if (M.tremble) {
		P.wobble = M.tremble * 3 * Math.sin(t * 41 + s);
		P.lookX = clamp(P.lookX + M.tremble * 0.08 * Math.sin(t * 53 + s), -1, 1);
	}
	if (M.bounce) {
		const b = 0.5 + 0.5 * Math.sin(t * 15 + s);
		P.mouthOpen = clamp(P.mouthOpen * (0.65 + 0.35 * b) + M.bounce * 0.1 * b, 0, 1);
		P.browY += M.bounce * 2.5 * Math.sin(t * 15 + s);
	}
	if (M.twitch) {
		const c = (t * (0.9 + M.twitch * 0.5) + h1(s)) % 1;
		P.browIn += 5 * M.twitch * (c < 0.12 ? Math.sin((c / 0.12) * Math.PI) : 0);
	}
	if (M.pulse) P.eyeScale *= 1 + M.pulse * 0.06 * Math.sin(t * 9 + s);
	P.flow = ((t * (0.8 + M.flow * 0.8)) % 1 + 1) % 1;

	// ---- talking: syllable-like mouth shapes (open/close, width changes), stronger on stressed beats
	if (f.talking && !f.frozen) {
		const syl = Math.abs(Math.sin(t * 11.5 + s)) * (0.55 + 0.45 * Math.sin(t * 3.3 + s * 1.7));
		const vowel = 0.5 + 0.5 * Math.sin(t * 6.9 + s * 0.7);
		P.mouthOpen = clamp(P.mouthOpen * 0.75 + 0.06 + 0.5 * Math.max(0, syl), 0, 1); // syllables ride on the expression's own mouth
		P.mouthWidth = clamp(P.mouthWidth * (0.82 + 0.3 * vowel), 0.5, Math.max(1.4, P.mouthWidth));
		P.browY -= 1.5 * Math.max(0, Math.sin(t * 2.3 + s));
	}
	return P;
};

/* ---------------- drawing ---------------- */
const INK_DEFAULT = '#141414';

const heart = (ctx: CanvasRenderingContext2D, x: number, y: number, s: number) => {
	ctx.beginPath();
	ctx.moveTo(x, y + s * 0.8);
	ctx.bezierCurveTo(x - s * 1.25, y - s * 0.1, x - s * 0.55, y - s * 1.05, x, y - s * 0.35);
	ctx.bezierCurveTo(x + s * 0.55, y - s * 1.05, x + s * 1.25, y - s * 0.1, x, y + s * 0.8);
	ctx.fill();
};
const star4 = (ctx: CanvasRenderingContext2D, x: number, y: number, s: number) => {
	ctx.beginPath();
	for (let i = 0; i < 8; i++) {
		const a = (i * Math.PI) / 4;
		const r = i % 2 ? s * 0.32 : s;
		ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
	}
	ctx.closePath();
	ctx.fill();
};

/** Shadow beings: a face of smoke where only two glowing eyes show. The eyes still act: they blink,
 * follow the gaze, slant down when angry, droop when sad, widen when scared, close to slits when happy. */
const drawGlowEyes = (ctx: CanvasRenderingContext2D, P: FaceParams, st: FaceStyle, ink: string) => {
	const eyeY = st.eyeY + P.lookY * 4;
	const R = st.eyeR * P.eyeScale;
	const rx = R * st.eyeRound;
	const open = Math.max(0.06, P.eyeOpen * (1 - P.squint * 0.55));
	const ry = R * 0.62 * open;
	const ang = Math.max(-1, Math.min(1, P.browIn / 16)); // + angry slant, - sad droop
	ctx.save();
	ctx.shadowColor = ink;
	ctx.shadowBlur = 26;
	for (const side of [-1, 1]) {
		const cx = 128 + side * st.eyeDX + P.lookX * 6;
		ctx.fillStyle = ink;
		ctx.beginPath();
		ctx.ellipse(cx, eyeY, rx, ry, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.fill();
		// lid cut: a slanted line over the top of the eye (inner corner down when angry, outer when sad)
		if (Math.abs(ang) > 0.1) {
			ctx.save();
			ctx.shadowBlur = 0;
			ctx.globalCompositeOperation = 'destination-out';
			const inner = cx - side * rx; // toward the nose
			const outer = cx + side * rx;
			const dy = ang * ry * 1.1;
			ctx.beginPath();
			ctx.moveTo(inner - side * 6, eyeY - ry - 20);
			ctx.lineTo(outer + side * 6, eyeY - ry - 20);
			ctx.lineTo(outer + side * 6, eyeY - ry * 0.35 - dy);
			ctx.lineTo(inner - side * 6, eyeY - ry * 0.35 + dy);
			ctx.closePath();
			ctx.fill();
			ctx.restore();
		}
		// hot core
		ctx.save();
		ctx.shadowBlur = 0;
		ctx.fillStyle = 'rgba(255,255,255,0.85)';
		ctx.beginPath();
		ctx.ellipse(cx + P.lookX * rx * 0.25, eyeY, rx * 0.35, Math.max(1.5, ry * 0.4), 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.restore();
	}
	ctx.restore();
};

export const drawFace = (ctx: CanvasRenderingContext2D, P: FaceParams, st: FaceStyle) => {
	const S = 256;
	const INK = st.ink ?? INK_DEFAULT;
	ctx.clearRect(0, 0, S, S);
	if (st.eyesOnly) {
		drawGlowEyes(ctx, P, st, INK);
		return;
	}
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
	const eyeY = st.eyeY + P.lookY * 3;
	const R = st.eyeR * P.eyeScale;
	const rx = R * st.eyeRound;
	const shift = P.lookX * 4;

	// ---- eyes
	for (const side of [-1, 1]) {
		const cx = 128 + side * st.eyeDX + shift;
		if (P.heartEyes > 0.5) {
			ctx.fillStyle = '#E8384F';
			heart(ctx, cx, eyeY, R * 0.95);
			ctx.fillStyle = 'rgba(255,255,255,0.8)';
			ctx.beginPath();
			ctx.arc(cx - R * 0.35, eyeY - R * 0.3, R * 0.16, 0, Math.PI * 2);
			ctx.fill();
			continue;
		}
		if (P.eyeOpen < 0.18) {
			// closed: happy ^ when squinting/laughing, squeezed when crying, flat when blinking
			ctx.strokeStyle = INK;
			ctx.lineWidth = Math.max(6, st.brow + 1);
			ctx.beginPath();
			if (P.squint > 0.5 && P.mouthCurve > 0.2) {
				ctx.moveTo(cx - rx * 0.75, eyeY + 6);
				ctx.quadraticCurveTo(cx, eyeY - R * 0.55, cx + rx * 0.75, eyeY + 6);
			} else if (P.tears > 0.5) {
				ctx.moveTo(cx - rx * 0.75, eyeY - 6);
				ctx.quadraticCurveTo(cx, eyeY + R * 0.45, cx + rx * 0.75, eyeY - 6);
			} else {
				ctx.moveTo(cx - rx * 0.72, eyeY);
				ctx.quadraticCurveTo(cx, eyeY + R * 0.18, cx + rx * 0.72, eyeY);
			}
			ctx.stroke();
			continue;
		}
		const ry = R * P.eyeOpen;
		const ey = eyeY + (R - ry) * 0.35; // the lid comes down from the top
		if ((P.redEyes ?? 0) > 0.1) {
			// monster eyes: a burning red ball (hot centre), a thin dark slit, no friendly highlights
			const k = Math.min(1, P.redEyes);
			const g = ctx.createRadialGradient(cx, ey, 0, cx, ey, Math.max(rx, ry) * 1.05);
			g.addColorStop(0, k > 0.6 ? '#FFE0C0' : '#FF8A70');
			g.addColorStop(0.35, '#FF2A1A');
			g.addColorStop(1, '#7A0008');
			ctx.fillStyle = g;
			ctx.beginPath();
			ctx.ellipse(cx, ey, rx * (1 + 0.15 * k), ry * (1 + 0.15 * k), 0, 0, Math.PI * 2);
			ctx.fill();
			ctx.fillStyle = '#140000';
			ctx.beginPath();
			ctx.ellipse(cx + P.lookX * rx * 0.25, ey, rx * 0.09, ry * 0.62, 0, 0, Math.PI * 2);
			ctx.fill();
			continue;
		}
		ctx.fillStyle = INK;
		ctx.beginPath();
		ctx.ellipse(cx, ey, rx, ry, 0, 0, Math.PI * 2);
		ctx.fill();
		if (st.iris) {
			ctx.fillStyle = st.iris;
			ctx.beginPath();
			ctx.ellipse(cx + P.lookX * rx * 0.2, ey + ry * 0.18, rx * 0.62, ry * 0.62, 0, 0, Math.PI * 2);
			ctx.fill();
			ctx.fillStyle = INK;
			ctx.beginPath();
			ctx.ellipse(cx + P.lookX * rx * 0.25, ey + ry * 0.15, rx * 0.3, ry * 0.32, 0, 0, Math.PI * 2);
			ctx.fill();
		}
		// highlights follow the gaze
		const hx = cx - rx * 0.3 + P.lookX * rx * 0.28;
		const hy = ey - ry * 0.35 + P.lookY * ry * 0.15;
		ctx.fillStyle = '#FFFFFF';
		if (P.sparkle > 0.5) star4(ctx, hx, hy, R * 0.42);
		else {
			ctx.beginPath();
			ctx.arc(hx, hy, R * 0.28, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.beginPath();
		ctx.arc(cx + rx * 0.3 + P.lookX * rx * 0.2, ey + ry * 0.3, R * 0.13, 0, Math.PI * 2);
		ctx.fill();
		// lower lid (smiling / squinting eyes): cut the bottom of the eye away
		if (P.squint > 0.05) {
			ctx.save();
			ctx.globalCompositeOperation = 'destination-out';
			ctx.beginPath();
			ctx.ellipse(cx, ey + ry * (1.35 - P.squint * 0.75), rx * 1.4, ry * 0.85, 0, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
		}
		if (st.lashes) {
			ctx.strokeStyle = INK;
			ctx.lineWidth = 4;
			for (let i = 0; i < 3; i++) {
				const a = -Math.PI / 2 + side * (0.5 + i * 0.28);
				ctx.beginPath();
				ctx.moveTo(cx + Math.cos(a) * rx, ey + Math.sin(a) * ry);
				ctx.lineTo(cx + Math.cos(a) * (rx + 10), ey + Math.sin(a) * (ry + 10));
				ctx.stroke();
			}
		}
		if (P.tears > 0.05 && P.tears < 0.6) {
			// watery lower lid
			ctx.fillStyle = `rgba(120,190,255,${0.5 + P.tears})`;
			ctx.beginPath();
			ctx.ellipse(cx, ey + ry * 0.75, rx * 0.65, ry * 0.22, 0, 0, Math.PI * 2);
			ctx.fill();
		}
	}

	// ---- brows
	ctx.strokeStyle = INK;
	ctx.lineWidth = st.brow;
	for (const side of [-1, 1]) {
		const cx = 128 + side * st.eyeDX + shift * 0.5;
		const y = eyeY - R - 14 + P.browY;
		const dir = -side; // inner end points toward the nose
		ctx.beginPath();
		ctx.moveTo(cx - dir * 24, y + P.browOut);
		ctx.quadraticCurveTo(cx, y + (P.browIn + P.browOut) / 2 - 3, cx + dir * 22, y + P.browIn);
		ctx.stroke();
	}

	// ---- mouth
	const my = st.mouthY;
	const W = 30 * P.mouthWidth;
	const c = P.mouthCurve * 24;
	const o = P.mouthOpen * 32;
	const wob = P.wobble;
	const L: [number, number] = [128 - W, my - c * 0.35];
	const Rr: [number, number] = [128 + W, my - c * 0.35];
	ctx.lineWidth = 9;
	ctx.strokeStyle = INK;
	if (o < 3) {
		ctx.beginPath();
		ctx.moveTo(L[0], L[1] + wob * 0.5);
		ctx.quadraticCurveTo(128, my + c * 0.9 + wob, Rr[0], Rr[1] - wob * 0.5);
		ctx.stroke();
	} else {
		const path = new Path2D();
		path.moveTo(L[0], L[1]);
		path.quadraticCurveTo(128, my - o * 0.45 + c * 0.3 + wob * 0.5, Rr[0], Rr[1]);
		path.quadraticCurveTo(128, my + c * 0.7 + o * 1.35 + wob, L[0], L[1]);
		ctx.fillStyle = '#2A0E10';
		ctx.fill(path);
		ctx.save();
		ctx.clip(path);
		if (P.teeth > 0.1 && P.mouthWidth > 1.3) {
			// a wide grin: two full rows of separate teeth that follow both lips, ear to ear
			const topMid = (L[1] + (my - o * 0.45 + c * 0.3)) / 2;
			const botMid = (L[1] + (my + c * 0.7 + o * 1.35)) / 2;
			const h = 7 + 7 * P.teeth;
			ctx.fillStyle = '#F2EEDF';
			for (let x = L[0]; x < Rr[0]; x += 10) {
				const u = (x + 5 - 128) / W; // -1..1 across the mouth
				const bend = 1 - u * u;
				ctx.fillRect(x + 1, L[1] + (topMid - L[1]) * 2 * bend * 0.5 - 4, 8, h + 4);
				ctx.fillRect(x + 1, L[1] + (botMid - L[1]) * 2 * bend * 0.5 - h, 8, h + 4);
			}
		} else if (P.teeth > 0.1) {
			ctx.fillStyle = '#FFFFFF';
			ctx.fillRect(L[0], my - o * 0.4 + c * 0.2, W * 2, 6 + 6 * P.teeth);
		}
		if (P.tongue > 0.1) {
			ctx.fillStyle = '#FF6B81';
			ctx.beginPath();
			ctx.ellipse(128, my + c * 0.6 + o * 1.0, W * 0.55, o * 0.35 + 4, 0, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.restore();
		ctx.lineWidth = 5;
		ctx.stroke(path);
	}

	// ---- tears, sweat, blush
	if (P.tears > 0.5) {
		for (const side of [-1, 1]) {
			const cx = 128 + side * st.eyeDX;
			ctx.fillStyle = 'rgba(96,180,255,0.9)';
			ctx.beginPath();
			ctx.roundRect(cx - 8, eyeY + 4, 16, 40 + 46 * P.tears, 8);
			ctx.fill();
			for (let k = 0; k < 3; k++) {
				const ph = (P.flow + k / 3) % 1;
				ctx.fillStyle = `rgba(150,210,255,${0.9 * (1 - ph)})`;
				ctx.beginPath();
				ctx.ellipse(cx + side * 2, eyeY + 20 + ph * 100, 7, 10, 0, 0, Math.PI * 2);
				ctx.fill();
			}
		}
	}
	if (P.sweat > 0.2) {
		const y = 52 + P.flow * 26;
		ctx.fillStyle = `rgba(140,205,255,${0.6 + 0.4 * P.sweat})`;
		ctx.beginPath();
		ctx.moveTo(206, y - 16);
		ctx.quadraticCurveTo(218, y + 4, 206, y + 8);
		ctx.quadraticCurveTo(194, y + 4, 206, y - 16);
		ctx.fill();
	}
	if (P.blush > 0.05) {
		ctx.fillStyle = `rgba(255,120,140,${0.5 * P.blush})`;
		for (const side of [-1, 1]) {
			ctx.beginPath();
			ctx.ellipse(128 + side * (st.eyeDX + 28), eyeY + R + 14, 17, 10, 0, 0, Math.PI * 2);
			ctx.fill();
		}
	}
};

/* ---------------- cache ---------------- */
const cache = new Map<string, THREE.CanvasTexture>();
const MAX = 360;
const q = (x: number, s: number) => Math.round(x / s) * s;

export const faceTexture = (P: FaceParams, style = 'classic'): THREE.CanvasTexture => {
	const st = STYLES[style] ?? STYLES.classic;
	const Q: FaceParams = {
		eyeOpen: q(P.eyeOpen, 0.08), eyeScale: q(P.eyeScale, 0.02), squint: q(P.squint, 0.1), lookX: q(P.lookX, 0.125), lookY: q(P.lookY, 0.2),
		browIn: q(P.browIn, 1), browOut: q(P.browOut, 1), browY: q(P.browY, 1), mouthCurve: q(P.mouthCurve, 0.05), mouthOpen: q(P.mouthOpen, 0.06),
		mouthWidth: q(P.mouthWidth, 0.05), teeth: q(P.teeth, 0.25), tongue: q(P.tongue, 0.25), blush: q(P.blush, 0.1), tears: q(P.tears, 0.1),
		sweat: q(P.sweat, 0.25), sparkle: q(P.sparkle, 0.5), heartEyes: q(P.heartEyes, 0.5), redEyes: q(P.redEyes ?? 0, 0.25), wobble: q(P.wobble, 1), flow: P.tears > 0.5 || P.sweat > 0.2 ? q(P.flow, 1 / 12) : 0,
	};
	const key = style + '|' + Object.values(Q).map((v) => v.toFixed(3)).join(',');
	let tex = cache.get(key);
	if (tex) {
		cache.delete(key); // LRU refresh
		cache.set(key, tex);
		return tex;
	}
	const c = document.createElement('canvas');
	c.width = 256;
	c.height = 256;
	drawFace(c.getContext('2d')!, Q, st);
	tex = new THREE.CanvasTexture(c);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.anisotropy = 4;
	cache.set(key, tex);
	if (cache.size > MAX) {
		const old = cache.keys().next().value as string;
		cache.get(old)?.dispose();
		cache.delete(old);
	}
	return tex;
};
