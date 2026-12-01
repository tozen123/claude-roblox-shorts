import React, {useMemo} from 'react';
import * as THREE from 'three';
import {surfaceTexture} from './surfaces';

/** Waterfall + avalanche for the scene kit (CustomSet kinds "waterfall" and "avalanche"). */

const streakCanvas = () => {
	const c = document.createElement('canvas');
	c.width = 128;
	c.height = 256;
	const g = c.getContext('2d')!;
	g.fillStyle = '#7CC4EA';
	g.fillRect(0, 0, 128, 256);
	let s = 11;
	const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
	for (let i = 0; i < 140; i++) {
		const x = rnd() * 128;
		const w = 1 + rnd() * 3;
		const y = rnd() * 256;
		const h = 30 + rnd() * 120;
		g.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.6})`;
		g.fillRect(x, y, w, h);
		g.fillRect(x, y - 256, w, h); // wraps vertically
	}
	return c;
};

/** A cliff with a sheet of falling water (scrolling streaks), a foaming plunge pool and drifting mist. */
export const Waterfall: React.FC<{position: [number, number, number]; rotY?: number; width?: number; height?: number; t: number}> = ({position, rotY = 0, width = 8, height = 14, t}) => {
	const tex = useMemo(() => {
		const tx = new THREE.CanvasTexture(streakCanvas());
		tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
		tx.repeat.set(width / 4, height / 6);
		return tx;
	}, [width, height]);
	tex.offset.y = (t * 1.6) % 1;
	const rock = surfaceTexture('stone', '#6E6A66', 4, 4);
	const W = width;
	const H = height;
	return (
		<group position={position} rotation={[0, rotY, 0]}>
			{/* the cliff, with shoulders either side of the fall */}
			<mesh position={[0, H / 2, -2.6]} castShadow receiveShadow>
				<boxGeometry args={[W + 14, H + 1, 5]} />
				<meshStandardMaterial color={rock ? '#FFFFFF' : '#6E6A66'} map={rock ?? undefined} roughness={0.95} />
			</mesh>
			{[-1, 1].map((sd) => (
				<mesh key={sd} position={[sd * (W / 2 + 4), H * 0.45, -0.6]} castShadow>
					<boxGeometry args={[7, H * 0.9, 3]} />
					<meshStandardMaterial color={rock ? '#FFFFFF' : '#6E6A66'} map={rock ?? undefined} roughness={0.95} />
				</mesh>
			))}
			{/* the falling sheet, curling over the lip */}
			<mesh position={[0, H / 2 + 0.2, -0.05]}>
				<planeGeometry args={[W, H, 1, 1]} />
				<meshStandardMaterial map={tex} color="#FFFFFF" transparent opacity={0.92} roughness={0.2} emissive="#3A7FA8" emissiveIntensity={0.25} />
			</mesh>
			<mesh position={[0, H + 0.2, -0.4]} rotation={[Math.PI / 2.6, 0, 0]}>
				<cylinderGeometry args={[0.6, 0.6, W, 16, 1, false, 0, Math.PI]} />
				<meshStandardMaterial color="#9AD4F2" roughness={0.2} />
			</mesh>
			{/* plunge pool */}
			<mesh position={[0, 0.05, 2.6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
				<circleGeometry args={[W * 0.75, 40]} />
				<meshStandardMaterial color="#3E9CCB" roughness={0.15} metalness={0.1} />
			</mesh>
			{/* foam and mist: puffs that boil up at the foot and drift off */}
			{Array.from({length: 18}, (_, k) => {
				const c = (t * 0.6 + k / 18) % 1;
				const x = (((k * 37) % 18) / 17 - 0.5) * W * 0.95;
				return (
					<mesh key={k} position={[x, 0.3 + c * 3.2, 0.6 + c * 2.2]} scale={0.6 + c * 1.6}>
						<sphereGeometry args={[1, 12, 10]} />
						<meshStandardMaterial color="#FFFFFF" transparent opacity={0.55 * (1 - c)} depthWrite={false} roughness={1} />
					</mesh>
				);
			})}
		</group>
	);
};

/** An avalanche: from `from` toward `to` (world x,z) a boiling white front rolls down and leaves deep snow behind.
 * start = seconds the slide begins (showOn word), dur = seconds to reach `to`, depth = how deep it buries. */
export const Avalanche: React.FC<{from: [number, number, number]; to: [number, number, number]; width?: number; depth?: number; start: number; dur?: number; t: number}> = ({
	from,
	to,
	width = 60,
	depth = 7,
	start,
	dur = 4,
	t,
}) => {
	if (t < start) return null;
	const k = Math.min(1, (t - start) / dur);
	const e = k * k * (3 - 2 * k);
	const dx = to[0] - from[0];
	const dz = to[2] - from[2];
	const len = Math.hypot(dx, dz);
	const ang = Math.atan2(dx, dz);
	const travelled = len * e;
	const y = from[1] + (to[1] - from[1]) * e;
	const settle = Math.min(1, Math.max(0, (t - start - dur * 0.85) / 2.5)); // the cloud settles and clears after it stops
	return (
		<group position={[from[0], 0, from[2]]} rotation={[0, ang, 0]}>
			{/* deep snow left behind */}
			<mesh position={[0, Math.max(0, y * 0.5) + depth / 2 - 0.4, travelled / 2]} scale={[width, depth, Math.max(0.01, travelled)]} receiveShadow castShadow>
				<boxGeometry args={[1, 1, 1]} />
				<meshStandardMaterial color="#F6F9FC" roughness={0.95} />
			</mesh>
			{/* its rounded leading edge (a quarter-round lip, never a sheer white wall) */}
			<mesh position={[0, 0, travelled]} rotation={[0, 0, Math.PI / 2]} scale={[depth, width, depth * 1.6]} receiveShadow>
				<cylinderGeometry args={[1, 1, 1, 24, 1]} />
				<meshStandardMaterial color="#F6F9FC" roughness={0.95} />
			</mesh>
			{/* the boiling front */}
			{Array.from({length: 46}, (_, i) => {
				const h = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
				const x = ((i % 23) / 22 - 0.5) * width;
				const row = i < 23 ? 0 : 1;
				const boil = (t * (0.9 + h) + h * 5) % 1;
				if (settle >= 1) return null;
				const r = (3 + h * 4) * (1 - 0.6 * settle) * (row ? 1.3 : 1);
				return (
					<mesh key={i} position={[x + Math.sin(t * 2 + i) * 0.8, depth * 0.6 + r * 0.6 + boil * 3 * (1 - settle), travelled - row * 4 + Math.sin(t * 3 + i) * 0.6]} scale={r}>
						<sphereGeometry args={[1, 14, 12]} />
						<meshStandardMaterial color={row ? '#EEF2F7' : '#FFFFFF'} transparent opacity={(row ? 0.75 : 0.95) * (1 - settle)} roughness={1} depthWrite={!row} />
					</mesh>
				);
			})}
		</group>
	);
};
