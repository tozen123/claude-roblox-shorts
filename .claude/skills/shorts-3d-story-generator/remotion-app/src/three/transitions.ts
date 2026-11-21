import type {Shot, Vec3} from '../types/storyboard';
import {CameraState, cameraState} from './CameraRig';
import {easeInOut, lerp} from './common';
import {floorOf} from './Environments';
import {actorPos} from './motion';

/**
 * Shot-to-shot transitions, decided by the planner (03 / scene_director) and rendered here:
 *  cut        hard cut with a 7 % punch-in (rhythm)
 *  pan        NO cut: the camera glides from the previous shot's final framing to the new action
 *             in the same set (one continuous move, then the new shot's own motion continues)
 *  whip       fast sideways swing out of the old shot and into the new one, with motion blur
 *  zoom       crash zoom into the old shot, the new one settles from wide
 *  dip_black / dip_white  a short fade for time jumps / flashbacks
 * Everything is a pure function of t.
 */

export type Transition = 'cut' | 'pan' | 'whip' | 'zoom' | 'dip_black' | 'dip_white';
export const WHIP_T = 0.16;
export const ZOOM_OUT_T = 0.22;
export const ZOOM_IN_T = 0.32;
export const DIP_T = 0.28;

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

export type TransitionState = {cam: CameraState; blur: number; streak: number; zoomBlur: number; dip: {color: string; a: number} | null; isCut: boolean};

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
		}
	}
	return {cam, blur, streak, zoomBlur, dip, isCut: tr === 'cut'};
};
