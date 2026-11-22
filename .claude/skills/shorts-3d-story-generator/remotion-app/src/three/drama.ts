import type {Shot} from '../types/storyboard';

/**
 * Dramatic moments (shot.drama, decided by the planner from the script): the camera, the frame and the
 * grade react so a key moment grabs attention. All pure functions of time.
 *   impact  — the hit: white flash frame, hard shake, FOV punch-in, speed lines (a slam, a crash, "Crack!")
 *   shock   — crash zoom + a dutch tilt on the realisation / the hook question ("Except me.")
 *   reveal  — slow push-in through the shot, darker vignette (the truth, the giant, the turn)
 *   loss    — slow push-in, colour drains (the sad payoff: "Milo never came.")
 *   chase   — handheld shake, speed lines, sway (running, fleeing, racing)
 * Every dramatic shot also gets cinematic letterbox bars.
 */
export type DramaFx = {flash: number; fov: number; shake: number; roll: number; speed: number; bars: number; sat: number; vignette: number};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (k: number) => {
	const x = clamp01(k);
	return x * x * (3 - 2 * x);
};

export const dramaAt = (shot: Shot, t: number): DramaFx => {
	const out: DramaFx = {flash: 0, fov: 1, shake: 0, roll: 0, speed: 0, bars: 0, sat: 1, vignette: 0};
	const d = shot.drama;
	if (!d) return out;
	const L = d.level ?? 1;
	const local = t - shot.start;
	const dur = Math.max(0.2, shot.end - shot.start);
	const a = t - d.at; // seconds since the dramatic beat
	out.bars = Math.min(1, local / 0.3) * Math.min(1, (shot.end - t) / 0.25);
	switch (d.kind) {
		case 'impact':
			if (a < 0 && a > -0.5) out.fov = 1 + 0.05 * (1 + a / 0.5) * L; // a breath of pull-back before the hit
			if (a >= 0 && a < 1.2) {
				out.flash = Math.exp(-a * 11) * 0.85 * L;
				out.shake = 0.55 * Math.exp(-a * 3.8) * L;
				out.fov = 1 - 0.16 * Math.exp(-a * 4.5) * L;
				out.speed = a < 0.45 ? 1 - a / 0.45 : 0;
			}
			break;
		case 'shock':
			if (a >= 0) {
				const k = ease(a / 0.16);
				out.fov = 1 - 0.3 * k * L;
				out.roll = 0.09 * k * L;
				out.flash = a < 0.18 ? 0.45 * (1 - a / 0.18) : 0;
				out.shake = a < 0.4 ? 0.12 * (1 - a / 0.4) : 0;
			}
			break;
		case 'reveal': {
			const k = ease(local / dur);
			out.fov = 1 - 0.22 * k * L;
			out.vignette = 0.22;
			if (a >= 0 && a < 0.6) out.shake = 0.08 * (1 - a / 0.6);
			break;
		}
		case 'loss': {
			const k = ease(local / dur);
			out.fov = 1 - 0.14 * k * L;
			out.sat = 1 - 0.5 * L * ease(local / 0.6);
			out.vignette = 0.3;
			break;
		}
		case 'chase':
			out.shake = 0.13 * L;
			out.speed = 0.55;
			out.roll = Math.sin(t * 2.4) * 0.035;
			break;
	}
	return out;
};

/** deterministic shake offset for an amplitude (matches the impact shake character) */
export const dramaShake = (amp: number, t: number): [number, number] =>
	amp <= 0.0005 ? [0, 0] : [(Math.sin(t * 73.1) + Math.sin(t * 41.9) * 0.6) * amp * 0.6, (Math.sin(t * 57.7 + 1.3) + Math.sin(t * 35.3) * 0.5) * amp * 0.45];

/** Slow motion through an impact: from just before the hit the world (actors, their motion, props, effects,
 * set pieces, rain) runs at drama.slowmo speed for the rest of the shot, ramping down over 0.15 s. The planner
 * only allows it when the next shot starts with a cut, so the time jump back to real time is never seen. */
export const slowTime = (shot: Shot, t: number): number => {
	const d = shot.drama;
	if (!d || !d.slowmo || d.slowmo >= 1) return t;
	const s0 = d.at - 0.12;
	if (t <= s0) return t;
	const k = d.slowmo;
	const r = 0.15;
	const x = t - s0;
	if (x < r) return s0 + x - ((1 - k) * x * x) / (2 * r);
	return s0 + r - ((1 - k) * r) / 2 + k * (x - r);
};
