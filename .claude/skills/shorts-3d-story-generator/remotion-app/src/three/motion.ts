import type {Actor, Vec3} from '../types/storyboard';
import {easeInOut, lerp} from './common';

const EASES: Record<string, (k: number) => number> = {
	inout: easeInOut,
	in: (k) => k * k, // gravity: accelerates into the ground
	out: (k) => 1 - (1 - k) * (1 - k),
	linear: (k) => k,
};

/** Where an actor is at global time t (p = shot progress for legacy pos/to slices). Shared by the
 * character, the camera tracker and the speech-bubble anchor so they always agree. */
export const actorPos = (a: Actor, t: number, p: number): Vec3 => {
	if (a.path) {
		const {from, to, start, end, ease} = a.path;
		const k = Math.max(0, Math.min(1, (t - start) / Math.max(0.001, end - start)));
		const e = (EASES[ease] ?? easeInOut)(k);
		return [lerp(from[0], to[0], e), lerp(from[1], to[1], e), lerp(from[2], to[2], e)];
	}
	if (!a.to) return a.pos;
	const e = easeInOut(p);
	return [lerp(a.pos[0], a.to[0], e), lerp(a.pos[1], a.to[1], e), lerp(a.pos[2], a.to[2], e)];
};

/** Entrance scale 0..1 (portal / poof appearances). */
export const appearScale = (a: Actor, t: number): number => {
	if (!a.appear || a.appear === 'none' || a.appear === 'stretch' || a.appearAt === undefined) return 1;
	const k = (t - a.appearAt) / 0.45;
	if (k <= 0) return 0;
	if (k >= 1) return 1;
	return 1 + Math.sin(k * Math.PI) * 0.25 * (1 - k) - (1 - k) * (1 - k) * (1 - k); // pop with overshoot
};
