import React from 'react';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type {Lighting} from '../types/storyboard';
import {TILE, surfaceTexture} from './surfaces';

/** Lighting palettes (hex codes mirrored in STYLE_BIBLE.md). */
export const PALETTES: Record<
	Lighting,
	{
		skyTop: string;
		skyMid: string;
		skyBottom: string;
		ambient: string;
		ambientI: number;
		key: string;
		keyI: number;
		hemiGround: string;
		fog: string;
		fogNear: number;
		fogFar: number;
		cloud: string;
		grass: string;
		keyDir: [number, number, number];
		exposure: number;
	}
> = {
	day: {
		skyTop: '#2F80ED',
		skyMid: '#6DB8FF',
		skyBottom: '#CDEBFF',
		ambient: '#FFFFFF',
		ambientI: 0.85,
		key: '#FFF3D6',
		keyI: 2.3,
		hemiGround: '#8FCB6B',
		fog: '#CDEBFF',
		fogNear: 45,
		fogFar: 150,
		cloud: '#FFFFFF',
		grass: '#6CC24A',
		keyDir: [8, 14, 9],
		exposure: 1.0,
	},
	golden: {
		skyTop: '#5B6FD6',
		skyMid: '#FF9E6B',
		skyBottom: '#FFD9A0',
		ambient: '#FFD2A8',
		ambientI: 0.75,
		key: '#FF9D4D',
		keyI: 2.4,
		hemiGround: '#B88A4A',
		fog: '#FFC998',
		fogNear: 40,
		fogFar: 140,
		cloud: '#FFD1B0',
		grass: '#8DB64A',
		keyDir: [-12, 6, 7],
		exposure: 1.0,
	},
	night: {
		skyTop: '#070B24',
		skyMid: '#14215A',
		skyBottom: '#2B3F8C',
		ambient: '#8FA4FF',
		ambientI: 0.75,
		key: '#B4C8FF',
		keyI: 1.25,
		hemiGround: '#1B2A4A',
		fog: '#16224F',
		fogNear: 35,
		fogFar: 130,
		cloud: '#3A4A8A',
		grass: '#2F6B4F',
		keyDir: [-7, 13, 8],
		exposure: 1.0,
	},
	storm: {
		skyTop: '#1B2230',
		skyMid: '#343E50',
		skyBottom: '#5A6678',
		ambient: '#9FB0C8',
		ambientI: 0.8,
		key: '#B8C8E0',
		keyI: 1.0,
		hemiGround: '#2A3340',
		fog: '#4A5568',
		fogNear: 22,
		fogFar: 90,
		cloud: '#3C4656',
		grass: '#3F6B45',
		keyDir: [5, 14, 6],
		exposure: 1.0,
	},
};

const geoCache = new Map<string, THREE.BufferGeometry>();

/** Cached beveled box geometry — the core "blocky" primitive. */
export const roundedBox = (w: number, h: number, d: number, r = 0.06) => {
	const key = `${w}|${h}|${d}|${r}`;
	let g = geoCache.get(key);
	if (!g) {
		g = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2));
		geoCache.set(key, g);
	}
	return g;
};

type BoxProps = {
	size: [number, number, number];
	color: string;
	position?: [number, number, number];
	rotation?: [number, number, number];
	r?: number;
	emissive?: string;
	emissiveIntensity?: number;
	roughness?: number;
	cast?: boolean;
	receive?: boolean;
	opacity?: number;
	/** surface texture (brick, planks, shingles, cobble, grass…) tinted by `color`; `tile` = world size of one tile */
	texture?: string;
	tile?: number;
};

export const Box: React.FC<BoxProps> = ({
	size,
	color,
	position,
	rotation,
	r = 0.05,
	emissive,
	emissiveIntensity = 0,
	roughness = 0.6,
	cast = true,
	receive = true,
	opacity,
	texture,
	tile,
}) => {
	const T = tile ?? (texture ? TILE[texture] ?? 2.5 : 1);
	// flat slabs (floors, causeways) tile across their top face; walls / blocks across their side
	const flat = size[1] < Math.min(size[0], size[2]) * 0.25;
	const map = texture ? surfaceTexture(texture, color, (flat ? size[0] : Math.max(size[0], size[2])) / T, (flat ? size[2] : size[1]) / T) : null;
	return (
	<mesh
		geometry={roundedBox(size[0], size[1], size[2], r)}
		position={position}
		rotation={rotation}
		castShadow={cast}
		receiveShadow={receive}
	>
		<meshStandardMaterial
			color={map ? '#FFFFFF' : color}
			roughness={roughness}
			metalness={0}
			emissive={emissive ?? '#000000'}
			emissiveIntensity={emissiveIntensity}
			transparent={opacity !== undefined}
			opacity={opacity ?? 1}
			map={map}
		/>
	</mesh>
	);
};

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
export const easeInOut = (t: number) => {
	const x = clamp01(t);
	return x * x * (3 - 2 * x);
};
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
