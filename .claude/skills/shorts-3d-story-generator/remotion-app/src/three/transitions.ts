import type {Shot, Vec3} from '../types/storyboard';
import {CameraState, cameraState} from './CameraRig';
import {PALETTES, easeInOut, lerp} from './common';
import {ENV_INTERIOR, floorOf} from './Environments';
import {actorPos} from './motion';

/**
 * Shot-to-shot transitions, decided by the planner (03 / scene_director) and rendered here:
 *  cut        hard cut with a 7 % punch-in (rhythm)
 *  pan        NO cut: the camera glides from the previous shot's final framing to the new action
 *             in the same set (one continuous move, then the new shot's own motion continues)
 *  whip       fast sideways swing out of the old shot and into the new one, with motion blur
 *  zoom       crash zoom into the old shot, the new one settles from wide
 *  dip_black / dip_white  a short fade for time jumps / flashbacks
 *  sky        SCENE transition through the shared sky: the camera tilts up into the sky (the Sun/Moon
 *             face carries over), the cut happens in the sky, the new shot tilts down onto its place
 *  floor      the same through the floor (interiors / no sky)
 *  pass       an object of the OUTGOING set (tree trunk, lamp post, wall edge, rock, ice pillar)
 *             sweeps across the lens while the camera trucks sideways; the cut hides behind it
 * Everything is a pure function of t.
 */

export type Transition = 'cut' | 'pan' | 'whip' | 'zoom' | 'dip_black' | 'dip_white' | 'sky' | 'floor' | 'pass';
export const WHIP_T = 0.16;
export const ZOOM_OUT_T = 0.22;
export const ZOOM_IN_T = 0.32;
export const DIP_T = 0.28;
export const TILT_OUT_T = 0.55;
export const TILT_IN_T = 0.75;
export const PASS_T = 0.26;

/** pitch the view up (+) or down (-) around the camera position */
const pitch = (c: CameraState, delta: number, rise: number): CameraState => {
	const d = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]];
	const h = Math.hypot(d[0], d[2]) || 1e-6;
	const len = Math.hypot(h, d[1]);
	const p0 = Math.atan2(d[1], h);
	const p1 = Math.max(-1.45, Math.min(1.45, p0 + delta));
	const nh = Math.cos(p1) * len;
	const pos: Vec3 = [c.pos[0], c.pos[1] + rise, c.pos[2]];
	return {...c, pos, look: [pos[0] + (d[0] / h) * nh, pos[1] + Math.sin(p1) * len, pos[2] + (d[2] / h) * nh]};
};
/** slide camera + target sideways (camera-right = +) */
const truck = (c: CameraState, dist: number): CameraState => {
	const dx = c.look[0] - c.pos[0];
	const dz = c.look[2] - c.pos[2];
	const h = Math.hypot(dx, dz) || 1e-6;
	const rx = -dz / h;
	const rz = dx / h;
	return {...c, pos: [c.pos[0] + rx * dist, c.pos[1], c.pos[2] + rz * dist], look: [c.look[0] + rx * dist, c.look[1], c.look[2] + rz * dist]};
};
const smooth = (x: number) => easeInOut(Math.max(0, Math.min(1, x)));

/** The foreground object a `pass` transition sweeps across the lens, chosen from the outgoing set. */
export type Occluder = {k: number; kind: 'trunk' | 'pole' | 'wall' | 'rock' | 'ice' | 'curtain'; env: string};
export const occluderKind = (env: string, interior: boolean): Occluder['kind'] => {
	if (interior) return env === 'stage' ? 'curtain' : 'wall';
	if (/forest|park|tree|suburban|beach|camp|yard|garden/.test(env)) return 'trunk';
	if (/cliff|canyon|mountain|underwater|cave/.test(env)) return 'rock';
	if (/frozen|snow|ice|winter/.test(env)) return 'ice';
	return 'pole';
};
const isInterior = (s: Shot) => s.interior ?? (ENV_INTERIOR as Record<string, boolean>)[s.env] ?? false;

/** The camera of one shot at absolute time t (with actor tracking). */
export const shotCamera = (shot: Shot, t: number, punch: boolean): CameraState => {
	const localT = Math.max(0, t - shot.start);
	const dur = Math.max(0.001, shot.end - shot.start);
	const p = Math.min(1, localT / dur);
	const floorY = floorOf(shot);
	let spec = shot.camera;
	const id = shot.camera.track;
	const a = id ? shot.actors.find((x) => x.id === id) : undefined;
	if (a && (a.to || a.path)) {
		const cur = actorPos(a, t, p);
		const st = a.path ? a.path.from : a.pos;
		const en = a.path ? a.path.to : a.to!;
		const midY = (st[1] + en[1]) / 2;
		spec = {...shot.camera, focus: [cur[0], shot.camera.focus[1] - midY + cur[1], cur[2]] as Vec3};
	}
	return cameraState(spec, localT, dur, t, floorY, punch);
};

const panTime = (shot: Shot) => Math.max(0.45, Math.min(1.1, (shot.end - shot.start) * 0.55));

const rotateLook = (c: CameraState, ang: number): CameraState => {
	const dx = c.look[0] - c.pos[0];
	const dz = c.look[2] - c.pos[2];
	const cs = Math.cos(ang);
	const sn = Math.sin(ang);
	return {...c, look: [c.pos[0] + dx * cs - dz * sn, c.look[1], c.pos[2] + dx * sn + dz * cs]};
};

export type TransitionState = {cam: CameraState; blur: number; streak: number; zoomBlur: number; dip: {color: string; a: number} | null; isCut: boolean; occluder: Occluder | null};

/** Camera + overlay state for shot i at time t, including the in/out halves of its transitions. */
export const transitionState = (shots: Shot[], i: number, t: number): TransitionState => {
	const shot = shots[i];
	const prev = i > 0 ? shots[i - 1] : null;
	const next = i + 1 < shots.length ? shots[i + 1] : null;
	const tr = (shot.transition ?? 'cut') as Transition;
	const localT = t - shot.start;
	let cam = shotCamera(shot, t, tr === 'cut');
	let blur = 0;
	let streak = 0;
	let zoomBlur = 0;
	let dip: {color: string; a: number} | null = null;
	let occluder: Occluder | null = null;
	const tiltDir = (x: Transition) => (x === 'floor' ? -1 : 1);

	// ---- incoming half (this shot's own transition)
	if (prev && tr === 'pan' && prev.env === shot.env) {
		const T = panTime(shot);
		if (localT < T) {
			const from = shotCamera(prev, prev.end - 1e-3, false);
			const k = easeInOut(localT / T);
			cam = {
				pos: [lerp(from.pos[0], cam.pos[0], k), lerp(from.pos[1], cam.pos[1], k) + Math.sin(k * Math.PI) * 0.25, lerp(from.pos[2], cam.pos[2], k)],
				look: [lerp(from.look[0], cam.look[0], k), lerp(from.look[1], cam.look[1], k), lerp(from.look[2], cam.look[2], k)],
				fov: lerp(from.fov, cam.fov, k),
			};
		}
	} else if (tr === 'whip' && localT < WHIP_T) {
		const w = (1 - localT / WHIP_T) ** 2;
		cam = rotateLook(cam, -w * 0.9);
		blur = w;
		streak = w;
	} else if (tr === 'zoom' && localT < ZOOM_IN_T) {
		const k = 1 - localT / ZOOM_IN_T;
		cam = {...cam, fov: cam.fov * (1 + 0.45 * k * k)};
		zoomBlur = k * k;
	} else if ((tr === 'dip_black' || tr === 'dip_white') && localT < DIP_T) {
		dip = {color: tr === 'dip_black' ? '#000000' : '#FFFFFF', a: 1 - localT / DIP_T};
	} else if ((tr === 'sky' || tr === 'floor') && localT < TILT_IN_T) {
		// arrive from the sky / floor: start tilted, settle onto the new place
		const w = 1 - smooth(localT / TILT_IN_T);
		cam = pitch(cam, tiltDir(tr) * 0.8 * w, 0.5 * w * tiltDir(tr));
		blur = Math.max(blur, 0.25 * w * w);
		if (tr === 'sky') dip = {color: PALETTES[shot.lighting].skyMid, a: 0.35 * w * w};
	} else if (tr === 'pass' && prev && localT < PASS_T) {
		const k = localT / PASS_T;
		occluder = {k: -1.25 * k, kind: occluderKind(prev.env, isInterior(prev)), env: prev.env};
		cam = truck(cam, 0.6 * (1 - k));
		blur = Math.max(blur, 0.2 * (1 - k));
	}

	// ---- outgoing half (the next shot's transition starts inside this one)
	if (next) {
		const nt = (next.transition ?? 'cut') as Transition;
		const left = shot.end - t;
		if (nt === 'whip' && left < WHIP_T) {
			const w = (1 - left / WHIP_T) ** 2;
			cam = rotateLook(cam, w * 0.9);
			blur = Math.max(blur, w);
			streak = Math.max(streak, w);
		} else if (nt === 'zoom' && left < ZOOM_OUT_T) {
			const w = (1 - left / ZOOM_OUT_T) ** 2;
			cam = {...cam, fov: cam.fov * (1 - 0.55 * w)};
			zoomBlur = Math.max(zoomBlur, w);
		} else if ((nt === 'dip_black' || nt === 'dip_white') && left < DIP_T) {
			const a = 1 - left / DIP_T;
			if (!dip || a > dip.a) dip = {color: nt === 'dip_black' ? '#000000' : '#FFFFFF', a};
		} else if ((nt === 'sky' || nt === 'floor') && left < TILT_OUT_T) {
			// leave through the sky / floor: tilt away from the action, the next place shares the sky
			const w = smooth(1 - left / TILT_OUT_T);
			cam = pitch(cam, tiltDir(nt) * 0.8 * w, 0.5 * w * tiltDir(nt));
			blur = Math.max(blur, 0.25 * w * w);
			if (nt === 'sky') {
				const a = 0.35 * w * w;
				if (!dip || a > dip.a) dip = {color: PALETTES[next.lighting].skyMid, a};
			}
		} else if (nt === 'pass' && left < PASS_T) {
			const k = 1 - left / PASS_T;
			occluder = {k: 1.25 * (1 - k), kind: occluderKind(shot.env, isInterior(shot)), env: shot.env};
			cam = truck(cam, -0.6 * k);
			blur = Math.max(blur, 0.2 * k);
		}
	}
	return {cam, blur, streak, zoomBlur, dip, isCut: tr === 'cut', occluder};
};
