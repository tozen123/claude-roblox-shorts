import React from 'react';
import * as THREE from 'three';
import type {Vec3} from '../types/storyboard';
import type {CameraState} from './CameraRig';
import {Box} from './common';
import type {Occluder} from './transitions';

/**
 * `pass` transition: a piece of the outgoing set (tree trunk, lamp post, wall edge with a door frame,
 * rock, ice pillar, stage curtain) sweeps across the lens just in front of the camera while the
 * camera trucks the other way — the cut happens while it fills the frame, so the place changes
 * "behind" something that belongs to the world instead of with a hard cut.
 */
const LOOK: Record<Occluder['kind'], {color: string; texture: string; tile: number; trim?: string}> = {
	trunk: {color: '#5E4029', texture: 'wood', tile: 0.35},
	pole: {color: '#2E333D', texture: 'metal', tile: 0.3, trim: '#5A6272'},
	wall: {color: '#CFC6B4', texture: 'plaster', tile: 0.6, trim: '#8A5A36'},
	rock: {color: '#6E737C', texture: 'stone', tile: 0.5},
	ice: {color: '#BFE6F7', texture: 'snow', tile: 0.5, trim: '#E8F7FF'},
	curtain: {color: '#8E1F2F', texture: 'carpet', tile: 0.3, trim: '#E8C25A'},
};

const UP = new THREE.Vector3(0, 1, 0);

export const SceneWipe: React.FC<{occ: Occluder | null; cam: CameraState; aspect: number}> = ({occ, cam, aspect}) => {
	if (!occ) return null;
	const pos = new THREE.Vector3(...cam.pos);
	const f = new THREE.Vector3(...cam.look).sub(pos).normalize();
	const r = new THREE.Vector3().crossVectors(f, UP).normalize();
	const u = new THREE.Vector3().crossVectors(r, f).normalize();
	const D = 0.8;
	const hh = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * D;
	const hw = hh * aspect;
	const c = pos.clone().addScaledVector(f, D).addScaledVector(r, occ.k * 1.8 * hw);
	const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, f.clone().negate()));
	const L = LOOK[occ.kind];
	const W = 2.4 * hw;
	const H = 2.8 * hh;
	return (
		<group position={c.toArray() as Vec3} quaternion={q}>
			<Box size={[W, H, 0.04]} color={L.color} texture={L.texture} tile={L.tile} r={0.01} cast={false} receive={false} />
			{L.trim ? (
				<>
					<Box size={[W * 0.08, H, 0.05]} color={L.trim} position={[-W / 2 + W * 0.04, 0, 0.005]} r={0.01} cast={false} receive={false} />
					<Box size={[W * 0.08, H, 0.05]} color={L.trim} position={[W / 2 - W * 0.04, 0, 0.005]} r={0.01} cast={false} receive={false} />
				</>
			) : null}
			{occ.kind === 'trunk'
				? [-0.3, 0.05, 0.32].map((x, i) => (
						<Box key={i} size={[W * 0.05, H, 0.05]} color="#3E2A1A" position={[x * W, 0, 0.004]} r={0.01} cast={false} receive={false} />
					))
				: null}
			{occ.kind === 'curtain'
				? [-0.35, -0.12, 0.12, 0.35].map((x, i) => (
						<Box key={i} size={[W * 0.06, H, 0.05]} color="#5E1220" position={[x * W, 0, 0.004]} r={0.01} cast={false} receive={false} />
					))
				: null}
		</group>
	);
};
