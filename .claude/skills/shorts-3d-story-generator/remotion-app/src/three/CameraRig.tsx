import React, {useLayoutEffect} from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import type {CameraSpec, Vec3} from '../types/storyboard';
import {easeInOut, easeOut, lerp} from './common';

export type CameraState = {pos: Vec3; look: Vec3; fov: number; roll?: number};

type Preset = {
	from: Vec3;
	to: Vec3;
	lookY: number;
	fov: number;
};

/**
 * Offsets are relative to the focus point, in a frame where the subject faces +Z.
 * Framing rule (tuned numerically): heads/tags stay below 33% of frame height so the
 * caption band (16-24%) and badges (7-14%) never collide with the action.
 */
export const CAMERA_PRESET_TABLE: Record<Exclude<CameraSpec['preset'], 'over_the_shoulder'>, Preset> = {
	wide_establishing: {from: [0, 4.6, 17.5], to: [0, 4.0, 14.5], lookY: 3.7, fov: 52},
	low_angle_hero: {from: [1.3, 0.75, 6.9], to: [0.8, 0.85, 5.9], lookY: 3.05, fov: 50},
	medium_two: {from: [0, 2.95, 10.6], to: [0, 2.85, 9.2], lookY: 2.55, fov: 46},
	tight_face: {from: [0.3, 2.45, 3.9], to: [0.12, 2.43, 3.25], lookY: 2.47, fov: 32},
	vertigo_top_down: {from: [0, 19, 7.5], to: [0, 15, 6.2], lookY: 0.4, fov: 50},
	side_tracking: {from: [-3.6, 2.75, 11.0], to: [3.6, 2.75, 11.0], lookY: 2.5, fov: 44},
	// at ankle height close in front, looking steeply up: walls and giants tower (sized with the subject)
	worms_eye: {from: [0.7, 0.22, 3.8], to: [0.4, 0.28, 2.9], lookY: 6.2, fov: 72},
	// high above, looking down on the whole place (a town inside its wall, a crowd streaming to a gate)
	birds_eye: {from: [0, 36, 12], to: [0, 31, 9], lookY: 0, fov: 55},
};

const rotY = (v: Vec3, yaw: number): Vec3 => {
	const c = Math.cos(yaw);
	const s = Math.sin(yaw);
	return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
};

/**
 * Pure, deterministic camera solver. `localT` = seconds since the shot started,
 * `dur` = shot length, `t` = global seconds (drift phase), `floorY` = environment floor height.
 * No shot is ever static: every preset pushes/tracks and adds a subtle handheld drift.
 */
export const cameraState = (cam: CameraSpec, localT: number, dur: number, t: number, floorY: number, punch = true): CameraState => {
	const p = easeInOut(Math.min(1, Math.max(0, localT / Math.max(0.001, dur))));
	const z = cam.zoom;
	const f: Vec3 = [cam.focus[0], cam.focus[1] + floorY, cam.focus[2]];
	let pos: Vec3;
	let look: Vec3;
	let fov: number;

	if (cam.at && cam.aim) {
		const a = cam.at;
		const b = cam.aim;
		const k = 0.12 * p;
		pos = [a[0] + (b[0] - a[0]) * k, a[1] + floorY + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
		look = [b[0], b[1] + floorY, b[2]];
		fov = cam.fov ?? 40;
	} else 	if (cam.preset === 'over_the_shoulder' && cam.target) {
		const b: Vec3 = [cam.target[0], cam.target[1] + floorY, cam.target[2]];
		const dx = b[0] - f[0];
		const dz = b[2] - f[2];
		const len = Math.hypot(dx, dz) || 1;
		const dir: Vec3 = [dx / len, 0, dz / len];
		const perp: Vec3 = [dir[2], 0, -dir[0]];
		const osz = cam.size ?? 1; // a giant's shoulder is higher and wider
		const back = lerp(3.0, 2.5, p) * z * osz;
		const side = lerp(len > 8 ? 0.7 : 1.25, len > 8 ? 0.55 : 1.0, p) * osz; // far target (a giant): keep the shoulder inside the narrow 9:16 frame
		// keep the camera on the +Z side of the action so interior sets stay open
		const sgn = perp[2] >= 0 ? 1 : -1;
		pos = [f[0] - dir[0] * back + perp[0] * side * sgn, f[1] + 2.75 * osz, f[2] - dir[2] * back + perp[2] * side * sgn + (len > 8 ? 0 : 1.2)];
		look = [b[0], b[1] + 2.35 * (cam.lookScale ?? 1), b[2]];
		fov = 44;
	} else {
		const pr = CAMERA_PRESET_TABLE[cam.preset === 'over_the_shoulder' ? 'medium_two' : cam.preset];
		const sz = cam.size ?? 1;
		const off: Vec3 = [
			lerp(pr.from[0], pr.to[0], p) * z * sz,
			lerp(pr.from[1], pr.to[1], p) * (cam.preset === 'vertigo_top_down' ? z : 1) * sz,
			lerp(pr.from[2], pr.to[2], p) * z * sz,
		];
		// moving take on a dramatic shot: orbit around the subject, or dolly in
		const mv = cam.move ?? 'none';
		if (mv === 'push') {
			const k = 1 - 0.2 * easeInOut(p);
			off[0] *= k;
			off[2] *= k;
		}
		const o = rotY(off, cam.yaw + (mv === 'orbit' ? (easeInOut(p) - 0.5) * 0.55 : 0));
		pos = [f[0] + o[0], f[1] + o[1], f[2] + o[2]];
		look = [f[0], f[1] + pr.lookY * sz, f[2]];
		fov = pr.fov;
	}

	// subtle deterministic handheld drift
	const s = cam.seed * 1.37;
	const amp = cam.preset === 'tight_face' ? 0.03 : 0.09;
	pos = [pos[0] + Math.sin(t * 0.7 + s) * amp, pos[1] + Math.sin(t * 0.53 + s * 2.1) * amp * 0.6, pos[2] + Math.cos(t * 0.41 + s) * amp];
	// never let the camera sink below the floor
	pos[1] = Math.max(pos[1], floorY + 0.3);
	// punch-in on every cut
	if (punch) fov *= 1 + 0.07 * (1 - easeOut(localT / 0.28));
	return {pos, look, fov};
};

/** Applies the solved camera imperatively before @remotion/three advances the frame. */
export const CameraRig: React.FC<{state: CameraState}> = ({state}) => {
	const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
	const {pos, look, fov} = state;
	const roll = state.roll ?? 0;
	useLayoutEffect(() => {
		camera.position.set(pos[0], pos[1], pos[2]);
		camera.up.set(0, 1, 0);
		camera.fov = fov;
		camera.near = 0.1;
		camera.far = 500;
		camera.lookAt(look[0], look[1], look[2]);
		if (roll) camera.rotateZ(roll); // dutch tilt on a dramatic beat
		camera.updateProjectionMatrix();
		camera.updateMatrixWorld();
	}, [camera, pos[0], pos[1], pos[2], look[0], look[1], look[2], fov, roll]);
	return null;
};

/** Projects a world point to 0..1 screen coordinates using the same solved camera (for HTML overlays). */
export const projectToScreen = (state: CameraState, point: Vec3, aspect: number): {x: number; y: number; visible: boolean} => {
	const cam = new THREE.PerspectiveCamera(state.fov, aspect, 0.1, 500);
	cam.position.set(...state.pos);
	cam.lookAt(...state.look);
	cam.updateMatrixWorld();
	cam.updateProjectionMatrix();
	const v = new THREE.Vector3(...point).project(cam);
	return {x: (v.x + 1) / 2, y: (1 - v.y) / 2, visible: v.z < 1 && v.z > -1};
};
