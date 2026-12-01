import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {Fx, Vec3} from '../types/storyboard';
import {glowTexture, ringTexture} from './textures';

/**
 * Water powers, the counterpart of the fire effects:
 *  water_orb a>b     a wobbling ball of water (inner swirl, droplet trail) arcs from a's hand and
 *                    bursts into a splash on b
 *  water_stream a>b  a jet of water grows out of a's hand along an arc and pours onto b (or a point,
 *                    e.g. a garden), splashing where it lands
 *  tsunami a>b       a curling wave with a foam crest rises behind a, rolls toward b and crashes
 *  bubbles:id        floating bubbles drift up around someone and pop
 * Pure functions of time (seeded), like every other effect.
 */

type P = {fx: Fx; t: number; shotStart: number; shotEnd: number; floorY: number};
const WATER = '#3FB6F2';
const DEEP = '#1B6FB8';
const FOAM = '#F2FBFF';

const hash = (n: number) => {
	const x = Math.sin(n * 91.345 + 7.13) * 43758.5453;
	return x - Math.floor(x);
};
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const lerp3 = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** point on an arc between a and b (quadratic, lifted by h at the middle) */
const arc = (a: Vec3, b: Vec3, k: number, h: number): Vec3 => {
	const p = lerp3(a, b, k);
	return [p[0], p[1] + Math.sin(k * Math.PI) * h, p[2]];
};

/** Splash: droplets thrown out and falling back, a ground ring and a soft mist. `age` from impact. */
export const Splash: React.FC<{at: Vec3; age: number; size?: number; seed?: number}> = ({at, age, size = 1, seed = 1}) => {
	if (age < 0 || age > 1.1) return null;
	const k = age / 1.1;
	return (
		<group position={at}>
			{Array.from({length: 18}, (_, i) => {
				const a = hash(seed * 31 + i) * Math.PI * 2;
				const sp = (1.2 + hash(seed * 17 + i) * 1.6) * size;
				const up = (2.2 + hash(seed * 7 + i) * 2.2) * size;
				const x = Math.cos(a) * sp * age;
				const z = Math.sin(a) * sp * age;
				const y = up * age - 4.9 * age * age;
				if (y < -0.3) return null;
				const r = (0.07 + hash(i + seed) * 0.08) * size * (1 - k * 0.5);
				return (
					<mesh key={i} position={[x, y, z]}>
						<sphereGeometry args={[r, 8, 6]} />
						<meshStandardMaterial color={i % 4 ? WATER : FOAM} transparent opacity={0.85 * (1 - k)} roughness={0.1} emissive={WATER} emissiveIntensity={0.25} />
					</mesh>
				);
			})}
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05 - at[1] + at[1] * 0, 0]} scale={(0.4 + k * 2.2) * size}>
				<planeGeometry args={[1, 1]} />
				<meshBasicMaterial map={ringTexture()} color={FOAM} transparent opacity={0.8 * (1 - k)} depthWrite={false} toneMapped={false} />
			</mesh>
			<sprite scale={[(1 + k * 2) * size, (1 + k * 2) * size, 1]}>
				<spriteMaterial map={glowTexture()} color="#CFEFFF" transparent opacity={0.45 * (1 - k)} depthWrite={false} toneMapped={false} />
			</sprite>
		</group>
	);
};

export const WaterOrb: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const from = add(fx.from ?? [0, 1.9, 0], [0, floorY, 0]);
	const to = add(fx.to ?? [2, 1.6, 0], [0, floorY, 0]);
	const age = t - (fx.start ?? shotStart);
	const fly = 0.65;
	const k = clamp01(age / fly);
	const e = 1 - (1 - k) * (1 - k);
	const pos = arc(from, to, e, 0.7);
	const grow = clamp01(age / 0.18);
	return (
		<group>
			{age < fly ? (
				<group position={pos} scale={grow}>
					<mesh scale={[1 + Math.sin(t * 22) * 0.08, 1 - Math.sin(t * 22) * 0.08, 1]}>
						<sphereGeometry args={[0.36, 20, 14]} />
						<meshStandardMaterial color={WATER} transparent opacity={0.72} roughness={0.05} metalness={0.1} emissive={WATER} emissiveIntensity={0.35} />
					</mesh>
					<mesh rotation={[t * 9, t * 7, 0]}>
						<torusGeometry args={[0.2, 0.05, 8, 20]} />
						<meshBasicMaterial color={FOAM} transparent opacity={0.8} toneMapped={false} />
					</mesh>
					<sprite scale={[1.3, 1.3, 1]}>
						<spriteMaterial map={glowTexture()} color="#8FDCFF" transparent opacity={0.55} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
					</sprite>
				</group>
			) : null}
			{age < fly
				? Array.from({length: 7}, (_, i) => {
						const kk = Math.max(0, e - (i + 1) * 0.06);
						const q = arc(from, to, kk, 0.7);
						return (
							<mesh key={i} position={[q[0], q[1] - i * 0.03, q[2]]}>
								<sphereGeometry args={[0.12 - i * 0.012, 8, 6]} />
								<meshStandardMaterial color={WATER} transparent opacity={0.6 - i * 0.07} roughness={0.1} />
							</mesh>
						);
					})
				: null}
			<Splash at={to} age={age - fly} size={0.9} seed={7} />
		</group>
	);
};

/** stripes that scroll along the jet so the water visibly flows */
let flowTex: THREE.CanvasTexture | null = null;
const flowTexture = () => {
	if (!flowTex) {
		const c = document.createElement('canvas');
		c.width = 64;
		c.height = 256;
		const g = c.getContext('2d')!;
		g.fillStyle = WATER;
		g.fillRect(0, 0, 64, 256);
		for (let i = 0; i < 18; i++) {
			g.fillStyle = `rgba(255,255,255,${0.25 + hash(i) * 0.5})`;
			g.fillRect(hash(i * 3) * 60, hash(i * 7) * 256, 3 + hash(i * 11) * 6, 18 + hash(i * 5) * 40);
		}
		flowTex = new THREE.CanvasTexture(c);
		flowTex.wrapS = flowTex.wrapT = THREE.RepeatWrapping;
		flowTex.colorSpace = THREE.SRGBColorSpace;
	}
	return flowTex;
};

export const WaterStream: React.FC<P> = ({fx, t, shotStart, shotEnd, floorY}) => {
	const from = add(fx.from ?? [0, 1.9, 0], [0, floorY, 0]);
	const to = add(fx.to ?? [2, 0.4, 0], [0, floorY, 0]);
	const age = t - (fx.start ?? shotStart);
	const end = (fx.end ?? shotEnd) - (fx.start ?? shotStart);
	const grow = clamp01(age / 0.35);
	const fade = clamp01((end - age) / 0.3);
	const h = 0.9 + Math.hypot(to[0] - from[0], to[2] - from[2]) * 0.12;
	const curve = useMemo(() => {
		const n = 20;
		const pts = Array.from({length: n + 1}, (_, i) => new THREE.Vector3(...arc(from, to, (i / n) * Math.max(0.02, grow), h)));
		return new THREE.CatmullRomCurve3(pts);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [from[0], from[1], from[2], to[0], to[1], to[2], Math.round(grow * 40)]);
	const tex = flowTexture();
	tex.offset.y = -t * 2.4;
	tex.repeat.set(1, 3);
	const tip = arc(from, to, grow, h);
	return (
		<group>
			<mesh>
				<tubeGeometry args={[curve, 40, 0.13 * fade + 0.02, 10, false]} />
				<meshStandardMaterial map={tex} color="#FFFFFF" transparent opacity={0.85 * fade} roughness={0.08} emissive={WATER} emissiveIntensity={0.35} />
			</mesh>
			<mesh>
				<tubeGeometry args={[curve, 40, 0.24 * fade + 0.02, 10, false]} />
				<meshBasicMaterial color="#9FE3FF" transparent opacity={0.18 * fade} depthWrite={false} toneMapped={false} />
			</mesh>
			{Array.from({length: 10}, (_, i) => {
				const u = ((t * 1.7 + hash(i) ) % 1) * grow;
				const q = arc(from, to, u, h);
				return (
					<mesh key={i} position={[q[0] + (hash(i * 3) - 0.5) * 0.3, q[1] + (hash(i * 5) - 0.5) * 0.3, q[2] + (hash(i * 7) - 0.5) * 0.3]}>
						<sphereGeometry args={[0.05, 6, 5]} />
						<meshStandardMaterial color={FOAM} transparent opacity={0.8 * fade} />
					</mesh>
				);
			})}
			{grow >= 1 ? <Splash at={tip} age={((age - 0.35) % 0.9) + 0.05} size={0.6 * fade} seed={Math.floor((age - 0.35) / 0.9) + 3} /> : null}
		</group>
	);
};

/** curling wave profile in the wave's local frame: x = forward, y = up (unit height) */
const PROFILE: [number, number][] = [[-1.6, 0], [-1.1, 0.35], [-0.6, 0.85], [-0.15, 1.35], [0.3, 1.75], [0.8, 1.98], [1.25, 1.9], [1.55, 1.65], [1.6, 1.35], [1.35, 1.12]];
const waveGeo = (() => {
	let g: THREE.BufferGeometry | null = null;
	return () => {
		if (g) return g;
		const W = 16;
		const pos: number[] = [];
		const col: number[] = [];
		const idx: number[] = [];
		const deep = new THREE.Color(DEEP);
		const light = new THREE.Color('#7FD8FF');
		for (let i = 0; i <= W; i++) {
			const z = (i / W - 0.5) * 2;
			for (let j = 0; j < PROFILE.length; j++) {
				const [x, y] = PROFILE[j];
				const wob = Math.sin(i * 1.3 + j) * 0.04;
				pos.push(x + wob, y, z);
				const c = deep.clone().lerp(light, j / (PROFILE.length - 1));
				col.push(c.r, c.g, c.b);
			}
		}
		const n = PROFILE.length;
		for (let i = 0; i < W; i++)
			for (let j = 0; j < n - 1; j++) {
				const a = i * n + j;
				idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
			}
		g = new THREE.BufferGeometry();
		g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
		g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
		g.setIndex(idx);
		g.computeVertexNormals();
		return g;
	};
})();

export const Tsunami: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const from: Vec3 = [(fx.from ?? [0, 0, 0])[0], floorY, (fx.from ?? [0, 0, 0])[2]];
	const to: Vec3 = [(fx.to ?? [4, 0, 0])[0], floorY, (fx.to ?? [4, 0, 0])[2]];
	const age = t - (fx.start ?? shotStart);
	const rise = clamp01(age / 0.45);
	const roll = clamp01((age - 0.3) / 1.2);
	const crash = clamp01((age - 1.5) / 0.6);
	const dir = Math.atan2(to[2] - from[2], to[0] - from[0]);
	// starts a little behind the caster, rolls to just short of the target
	const back: Vec3 = [from[0] - Math.cos(dir) * 1.2, floorY, from[2] - Math.sin(dir) * 1.2];
	const stop: Vec3 = [to[0] - Math.cos(dir) * 1.0, floorY, to[2] - Math.sin(dir) * 1.0];
	const e = roll * roll * (3 - 2 * roll);
	const p = lerp3(back, stop, e);
	const H = 2.4 * rise * (1 - crash * 0.85);
	const width = 3.2;
	return (
		<group>
			<group position={p} rotation={[0, -dir, 0]}>
				<mesh geometry={waveGeo()} scale={[1.1, H, width]}>
					<meshStandardMaterial vertexColors transparent opacity={0.88 * (1 - crash * 0.6)} roughness={0.15} side={THREE.DoubleSide} emissive={DEEP} emissiveIntensity={0.25} />
				</mesh>
				{/* foam crest + spray */}
				{Array.from({length: 12}, (_, i) => {
					const z = (i / 11 - 0.5) * 2 * width;
					const bob = Math.sin(t * 9 + i) * 0.06;
					return (
						<mesh key={i} position={[1.15 * 1.1, 1.85 * H + bob, z]}>
							<sphereGeometry args={[0.22 + hash(i) * 0.12, 8, 6]} />
							<meshStandardMaterial color={FOAM} transparent opacity={0.92 * rise * (1 - crash)} roughness={0.6} />
						</mesh>
					);
				})}
				{Array.from({length: 16}, (_, i) => {
					const ph = (t * 1.3 + hash(i * 3)) % 1;
					return (
						<mesh key={`s${i}`} position={[1.3 + ph * 1.2, H * (1.9 + ph * 0.5) - ph * ph * 1.5, (hash(i) - 0.5) * 2 * width]}>
							<sphereGeometry args={[0.06, 6, 5]} />
							<meshStandardMaterial color={FOAM} transparent opacity={0.8 * (1 - ph) * rise * (1 - crash)} />
						</mesh>
					);
				})}
				{/* churned water at the foot of the wave */}
				<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
					<planeGeometry args={[3.6, width * 2.1]} />
					<meshStandardMaterial color={WATER} transparent opacity={0.7 * rise * (1 - crash)} roughness={0.1} emissive={WATER} emissiveIntensity={0.2} />
				</mesh>
			</group>
			{crash > 0 ? <Splash at={[stop[0], floorY + 0.8, stop[2]]} age={(age - 1.5)} size={1.8} seed={11} /> : null}
		</group>
	);
};

export const Bubbles: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const c = add(fx.from ?? [0, 2, 0], [0, floorY, 0]);
	const age = t - (fx.start ?? shotStart);
	return (
		<group>
			{Array.from({length: 22}, (_, i) => {
				const born = hash(i * 13) * 1.2;
				const life = 1.6 + hash(i * 7) * 0.8;
				const a = age - born;
				if (a < 0 || a > life) return null;
				const k = a / life;
				const r = 0.16 + hash(i * 3) * 0.22; // big enough to read in a two-shot
				const x = c[0] + (hash(i) - 0.5) * 1.6 + Math.sin(a * 3 + i) * 0.15;
				const z = c[2] + (hash(i * 5) - 0.5) * 1.0 + 0.5;
				const y = c[1] - 0.6 + a * 0.9;
				const pop = k > 0.92 ? 1 + (k - 0.92) * 8 : 1;
				return (
					<group key={i} position={[x, y, z]} scale={pop}>
						<mesh>
							<sphereGeometry args={[r, 14, 10]} />
							<meshStandardMaterial color="#BFEFFF" transparent opacity={k > 0.92 ? 0.3 : 0.35} roughness={0.02} metalness={0.2} emissive="#5EC8FF" emissiveIntensity={0.15} />
						</mesh>
						<mesh position={[-r * 0.35, r * 0.35, r * 0.7]}>
							<sphereGeometry args={[r * 0.18, 6, 5]} />
							<meshBasicMaterial color="#FFFFFF" toneMapped={false} />
						</mesh>
					</group>
				);
			})}
		</group>
	);
};

/** splash:  a big water impact at a point (something breaks / falls into the water): two waves of
 * droplets, a foam ring, mist, and wooden debris carried off by the current (+x) — e.g. a bridge
 * breaking into a flooded creek. */
export const SplashFx: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const at = add(fx.from ?? [0, 0.3, 0], [0, floorY, 0]);
	const age = t - (fx.start ?? shotStart);
	if (age < 0) return null;
	return (
		<group>
			<Splash at={at} age={age} size={1.7} seed={3} />
			<Splash at={[at[0] + 0.8, at[1], at[2] + 0.4]} age={age - 0.18} size={1.2} seed={9} />
			{Array.from({length: fx.planks ? 5 : 0}, (_, i) => {
				const k = Math.max(0, age - 0.1 * i);
				const x = at[0] - 0.8 + i * 0.4 + k * (1.6 + hash(i) * 0.8);
				const bob = Math.sin(k * 3 + i) * 0.08;
				const tilt = Math.sin(k * 1.7 + i) * 0.35;
				return (
					<mesh key={i} position={[x, at[1] - 0.1 + bob + Math.max(0, 0.6 - k) * (0.8 - 0.5 * i * 0.2), at[2] + (hash(i * 3) - 0.5) * 1.2]} rotation={[tilt, hash(i * 7) * 3, tilt * 0.5]} castShadow>
						<boxGeometry args={[1.1 + hash(i) * 0.6, 0.12, 0.42]} />
						<meshStandardMaterial color="#6B4A2E" roughness={0.85} />
					</mesh>
				);
			})}
		</group>
	);
};
