import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import type {Vec3} from '../types/storyboard';
import {seeded} from '../types/storyboard';
import {flameTexture, glowTexture, puffTexture, ringTexture, starTexture} from './textures';

/**
 * Elemental effects built to read clearly at Shorts size: layered additive sprites for light,
 * real geometry for solids (ice shards, debris), and a flickering point light so fire and sparks
 * actually light the characters. All pure functions of t (+ fixed seeds).
 */

const ADD = {transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false} as const;

/* ------------------------------------------------------------------ fire */

/** A living flame: flickering tongues, a white-hot core, rising embers and a warm light. */
export const Fire: React.FC<{position?: Vec3; size?: number; t: number; seed?: number; light?: boolean; intensity?: number}> = ({
	position = [0, 0, 0],
	size = 1,
	t,
	seed = 1,
	light = true,
	intensity = 1,
}) => {
	const N = 14;
	const rnd = useMemo(() => {
		const r = seeded(seed * 31 + 7);
		return Array.from({length: N}, () => [r() - 0.5, r() - 0.5, 0.55 + r() * 0.45, r() * 6.28, r()]);
	}, [seed]);
	const embers = useMemo(() => {
		const r = seeded(seed * 17 + 3);
		return Array.from({length: 10}, () => [r() - 0.5, r() - 0.5, 0.7 + r() * 0.6, r()]);
	}, [seed]);
	const flame = flameTexture();
	const glow = glowTexture();
	const cols = ['#FF3D00', '#FF7A00', '#FFB300', '#FFE066'];
	const flick = 0.85 + 0.15 * Math.sin(t * 23 + seed) * Math.sin(t * 13.7 + seed * 2);
	return (
		<group position={position} scale={size}>
			{rnd.map((q, i) => {
				const cyc = (t / (0.55 * q[2]) + q[4]) % 1;
				const h = cyc * 1.25;
				const w = (1 - cyc) * 0.75 + 0.2;
				const sway = Math.sin(t * 9 + q[3]) * 0.07 * cyc;
				const col = cols[Math.min(3, Math.floor((1 - cyc) * 3.2 + (i % 2) * 0.4))];
				return (
					<sprite key={i} position={[q[0] * 0.35 + sway, 0.05 + h * 0.8, q[1] * 0.3]} scale={[w * 0.7, w * 1.05, 1]}>
						<spriteMaterial map={flame} color={col} opacity={(1 - cyc) * 0.9 * intensity} {...ADD} />
					</sprite>
				);
			})}
			<sprite position={[0, 0.28, 0.05]} scale={[0.55 * flick, 0.75 * flick, 1]}>
				<spriteMaterial map={flame} color="#FFF4C2" opacity={0.95 * intensity} {...ADD} />
			</sprite>
			<sprite position={[0, 0.4, 0]} scale={[2.2 * flick, 2.2 * flick, 1]}>
				<spriteMaterial map={glow} color="#FF8A1E" opacity={0.35 * intensity} {...ADD} />
			</sprite>
			{embers.map((q, i) => {
				const cyc = (t / (1.1 * q[2]) + q[3]) % 1;
				return (
					<sprite key={`e${i}`} position={[q[0] * 0.6 + Math.sin(t * 3 + i) * 0.15 * cyc, 0.3 + cyc * 1.9, q[1] * 0.4]} scale={[0.07, 0.07, 1]}>
						<spriteMaterial map={glow} color="#FFC266" opacity={(1 - cyc) * intensity} {...ADD} />
					</sprite>
				);
			})}
			{light ? <pointLight position={[0, 0.6, 0.3]} color="#FF8A2A" intensity={6 * flick * intensity * size} distance={6 * size} decay={2} /> : null}
		</group>
	);
};

/* ------------------------------------------------------------------ ice */

const shardGeo = new THREE.ConeGeometry(0.16, 1, 5);

/** Ice crystals erupting from a point, frost mist and glitter; `grow` 0..1 controls the eruption. */
export const IceBurst: React.FC<{position?: Vec3; size?: number; t: number; grow: number; seed?: number}> = ({position = [0, 0, 0], size = 1, t, grow, seed = 1}) => {
	const shards = useMemo(() => {
		const r = seeded(seed * 41 + 9);
		return Array.from({length: 13}, (_, i) => {
			const a = (i / 13) * Math.PI * 2 + r() * 0.4;
			return {a, tilt: 0.35 + r() * 0.6, len: 0.6 + r() * 1.1, d: 0.15 + r() * 0.5, delay: r() * 0.35};
		});
	}, [seed]);
	const glow = glowTexture();
	const puff = puffTexture();
	const star = starTexture();
	return (
		<group position={position} scale={size}>
			{shards.map((s, i) => {
				const k = Math.max(0, Math.min(1, (grow - s.delay) / (1 - s.delay)));
				if (k <= 0) return null;
				const e = 1 - (1 - k) * (1 - k) * (1 - k);
				const L = s.len * e;
				return (
					<mesh
						key={i}
						geometry={shardGeo}
						position={[Math.cos(s.a) * s.d, (L / 2) * Math.cos(s.tilt), Math.sin(s.a) * s.d]}
						rotation={[Math.sin(s.a) * s.tilt, 0, -Math.cos(s.a) * s.tilt]}
						scale={[1 + e * 0.4, L, 1 + e * 0.4]}
					>
						<meshStandardMaterial color="#CFF6FF" emissive="#5FD0FF" emissiveIntensity={0.55} transparent opacity={0.82} roughness={0.05} metalness={0.15} />
					</mesh>
				);
			})}
			<sprite position={[0, 0.5, 0]} scale={[2.6 * grow, 2.6 * grow, 1]}>
				<spriteMaterial map={glow} color="#7FDBFF" opacity={0.45} {...ADD} />
			</sprite>
			{[0, 1, 2, 3].map((i) => (
				<sprite key={`m${i}`} position={[Math.sin(i * 1.7 + t * 0.6) * 0.8, 0.25 + i * 0.1, Math.cos(i * 2.1) * 0.5]} scale={[2.4 * grow, 1.1 * grow, 1]}>
					<spriteMaterial map={puff} color="#E8FBFF" transparent opacity={0.55 * grow} depthWrite={false} />
				</sprite>
			))}
			{[0, 1, 2, 3, 4, 5].map((i) => {
				const tw = Math.max(0, Math.sin(t * 7 + i * 2.3));
				return (
					<sprite key={`s${i}`} position={[Math.cos(i * 1.1) * 0.9, 0.4 + (i % 3) * 0.5, Math.sin(i * 1.1) * 0.5]} scale={[0.35 * tw * grow, 0.35 * tw * grow, 1]}>
						<spriteMaterial map={star} color="#FFFFFF" transparent opacity={tw} depthWrite={false} toneMapped={false} />
					</sprite>
				);
			})}
		</group>
	);
};

/* ------------------------------------------------------------------ electricity */

/** Jagged lightning arcs between two points (re-rolled 30x per second, deterministic per frame). */
export const Arcs: React.FC<{from: Vec3; to: Vec3; t: number; count?: number; color?: string; jitter?: number}> = ({from, to, t, count = 3, color = '#A8F0FF', jitter = 0.45}) => {
	const frame = Math.floor(t * 30);
	const geometry = useMemo(() => {
		const pts: number[] = [];
		for (let c = 0; c < count; c++) {
			const r = seeded(frame * 7 + c * 101);
			const n = 9;
			let prev = from;
			for (let i = 1; i <= n; i++) {
				const k = i / n;
				const off = i === n ? 0 : jitter * Math.sin(k * Math.PI);
				const cur: Vec3 = [
					from[0] + (to[0] - from[0]) * k + (r() - 0.5) * off,
					from[1] + (to[1] - from[1]) * k + (r() - 0.5) * off,
					from[2] + (to[2] - from[2]) * k + (r() - 0.5) * off,
				];
				pts.push(...prev, ...cur);
				prev = cur;
			}
		}
		const g = new THREE.BufferGeometry();
		g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
		return g;
	}, [frame, count, from[0], from[1], from[2], to[0], to[1], to[2], jitter]);
	useEffect(() => () => geometry.dispose(), [geometry]);
	const glow = glowTexture();
	const mid: Vec3 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
	return (
		<group>
			<lineSegments geometry={geometry} frustumCulled={false}>
				<lineBasicMaterial color={color} toneMapped={false} />
			</lineSegments>
			{[from, mid, to].map((q, i) => (
				<sprite key={i} position={q} scale={[0.9, 0.9, 1]}>
					<spriteMaterial map={glow} color={color} opacity={0.7 + 0.3 * Math.sin(t * 60 + i)} {...ADD} />
				</sprite>
			))}
			<pointLight position={mid} color={color} intensity={3 + 2 * Math.abs(Math.sin(t * 41))} distance={5} decay={2} />
		</group>
	);
};

/* ------------------------------------------------------------------ drain beam */

/** A stream of energy pulled from `from` (victim) into `to` (the drainer), with a pulsing core. */
export const Beam: React.FC<{from: Vec3; to: Vec3; t: number; age: number; color?: string}> = ({from, to, t, age, color = '#B57BFF'}) => {
	const N = 26;
	const rnd = useMemo(() => {
		const r = seeded(77);
		return Array.from({length: N}, () => [r(), r() - 0.5, r() - 0.5, 0.8 + r() * 0.6]);
	}, []);
	const fade = Math.min(1, age / 0.25);
	const glow = glowTexture();
	const dx = to[0] - from[0];
	const dy = to[1] - from[1];
	const dz = to[2] - from[2];
	const len = Math.hypot(dx, dy, dz) || 1;
	const mid: Vec3 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 0.35, (from[2] + to[2]) / 2];
	const q = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize()), [dx, dy, dz]);
	return (
		<group>
			<mesh position={[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]} quaternion={q}>
				<cylinderGeometry args={[0.07, 0.07, len, 8, 1, true]} />
				<meshBasicMaterial color={color} opacity={(0.55 + 0.3 * Math.sin(t * 18)) * fade} {...ADD} />
			</mesh>
			{rnd.map((r, i) => {
				const k = (r[0] + t * 1.6 * r[3]) % 1;
				const arc = Math.sin(k * Math.PI);
				const x = from[0] + dx * k + r[1] * 0.4 * arc;
				const y = from[1] + dy * k + 0.35 * arc + r[2] * 0.3 * arc;
				const z = from[2] + dz * k + r[2] * 0.4 * arc;
				const sc = (0.18 + 0.16 * arc) * fade;
				return (
					<sprite key={i} position={[x, y, z]} scale={[sc, sc, 1]}>
						<spriteMaterial map={glow} color={i % 3 ? color : '#FFFFFF'} opacity={0.9 * fade} {...ADD} />
					</sprite>
				);
			})}
			<sprite position={from} scale={[1.4 * fade, 1.4 * fade, 1]}>
				<spriteMaterial map={glow} color={color} opacity={0.6} {...ADD} />
			</sprite>
			<pointLight position={mid} color={color} intensity={3 * fade} distance={6} decay={2} />
		</group>
	);
};

/* ------------------------------------------------------------------ portal */

/** A swirling dark portal: grows open, spins, closes. `k` 0..1 is open-ness. */
export const Portal: React.FC<{position: Vec3; t: number; k: number; color?: string; size?: number}> = ({position, t, k, color = '#9B5CFF', size = 1.6}) => {
	const ring = ringTexture();
	const puff = puffTexture();
	const glow = glowTexture();
	if (k <= 0.001) return null;
	const S = size * k;
	return (
		<group position={position}>
			<sprite scale={[S * 1.9, S * 2.6, 1]}>
				<spriteMaterial map={puff} color="#14051F" transparent opacity={0.95} depthWrite={false} />
			</sprite>
			{[0, 1, 2].map((i) => (
				<sprite key={i} scale={[S * (2.4 - i * 0.35), S * (3.1 - i * 0.45), 1]}>
					<spriteMaterial map={ring} color={i === 1 ? '#FFFFFF' : color} rotation={t * (2.2 + i) * (i % 2 ? -1 : 1)} opacity={0.9} {...ADD} />
				</sprite>
			))}
			<sprite scale={[S * 4, S * 4, 1]}>
				<spriteMaterial map={glow} color={color} opacity={0.35} {...ADD} />
			</sprite>
			<pointLight color={color} intensity={5 * k} distance={7} decay={2} />
		</group>
	);
};

/* ------------------------------------------------------------------ explosion */

const debrisGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);

/** Flash, expanding fireball turning to smoke, flying debris. `age` = seconds since the blast. */
export const Explosion: React.FC<{position: Vec3; age: number; size?: number; color?: string; seed?: number}> = ({position, age, size = 1, color = '#FF9A2E', seed = 1}) => {
	const rnd = useMemo(() => {
		const r = seeded(seed * 13 + 5);
		return Array.from({length: 12}, () => [r() * 6.28, 0.6 + r() * 1.2, 2 + r() * 3, r()]);
	}, [seed]);
	if (age < 0 || age > 1.8) return null;
	const glow = glowTexture();
	const puff = puffTexture();
	const flame = flameTexture();
	const k = Math.min(1, age / 0.35);
	return (
		<group position={position} scale={size}>
			<sprite scale={[5 * (1 - Math.min(1, age / 0.25)) + 0.01, 5 * (1 - Math.min(1, age / 0.25)) + 0.01, 1]}>
				<spriteMaterial map={glow} color="#FFFFFF" opacity={1} {...ADD} />
			</sprite>
			{rnd.slice(0, 8).map((q, i) => {
				const d = k * 1.1 * q[1];
				const sc = (0.8 + age * 1.6) * (0.7 + q[3] * 0.6);
				const smoke = Math.min(1, age / 0.9);
				return (
					<group key={i} position={[Math.cos(q[0]) * d, 0.5 + Math.sin(q[0]) * d * 0.6 + age * 0.8, Math.sin(q[0] * 1.3) * d * 0.5]}>
						<sprite scale={[sc, sc, 1]}>
							<spriteMaterial map={flame} color={color} opacity={(1 - smoke) * 0.9} {...ADD} />
						</sprite>
						<sprite scale={[sc * 1.2, sc * 1.2, 1]}>
							<spriteMaterial map={puff} color="#3B3B44" transparent opacity={smoke * (1 - age / 1.8) * 0.8} depthWrite={false} />
						</sprite>
					</group>
				);
			})}
			{rnd.map((q, i) => {
				const v = q[2];
				const x = Math.cos(q[0]) * v * age;
				const z = Math.sin(q[0]) * v * age * 0.6;
				const y = 0.4 + v * 1.2 * age - 9.8 * 0.5 * age * age;
				if (y < 0) return null;
				return <mesh key={`d${i}`} geometry={debrisGeo} position={[x, y, z]} rotation={[age * 9 * q[3], age * 7, 0]}>
					<meshStandardMaterial color={i % 2 ? '#5A4A3A' : '#8A8A8A'} />
				</mesh>;
			})}
			{age < 0.6 ? <pointLight position={[0, 0.8, 0]} color={color} intensity={14 * (1 - age / 0.6)} distance={10} decay={2} /> : null}
		</group>
	);
};

/* ------------------------------------------------------------------ hand fx */

/** Small effect held in a fist (rendered inside the arm, so it follows every pose). */
export const HandFx: React.FC<{type: 'fire' | 'ice' | 'zap' | 'glow'; t: number; seed?: number}> = ({type, t, seed = 1}) => {
	const hand: Vec3 = [0, -1.12, 0];
	const glow = glowTexture();
	if (type === 'fire') return <Fire position={[hand[0], hand[1] - 0.3, hand[2]]} size={0.85} t={t} seed={seed} intensity={1.1} />;
	if (type === 'ice') return <IceBurst position={[hand[0], hand[1] - 0.25, hand[2]]} size={0.28} t={t} grow={1} seed={seed} />;
	if (type === 'zap')
		return (
			<group position={hand}>
				<Arcs from={[-0.25, 0, 0]} to={[0.25, -0.15, 0.1]} t={t + seed} count={2} jitter={0.35} />
			</group>
		);
	return (
		<sprite position={hand} scale={[0.9, 0.9, 1]}>
			<spriteMaterial map={glow} color="#FFE66D" opacity={0.75 + 0.25 * Math.sin(t * 6 + seed)} {...ADD} />
		</sprite>
	);
};
