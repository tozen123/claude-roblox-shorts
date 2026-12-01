import React, {useEffect, useMemo} from 'react';
import {Bubbles, SplashFx, Tsunami, WaterOrb, WaterStream} from './Water';
import * as THREE from 'three';
import type {Actor, Fx, Vec3} from '../types/storyboard';
import {Arcs, Beam, Explosion, Fire, IceBurst, Portal} from './Elemental';
import {seeded} from '../types/storyboard';
import {clamp01, easeInOut, easeOut} from './common';
import {glowTexture, heartTexture, puffTexture, ringTexture, starTexture} from './textures';

/** Deterministic lightning envelope 0..1 at global time t (strikes every ~2.6s, double flicker). */
/** debris: an impact throws chunks and splinters outward (they arc, tumble and settle) and a dust cloud rolls out. */
const Debris: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const c = fx.from ?? [0, 0.2, 0];
	const age = t - (fx.start ?? shotStart);
	const stone = fx.material === 'stone' || (fx.material !== 'wood' && fx.color !== undefined && !/^#[5-8][0-9A-F][4-6]/i.test(fx.color));
	const col = fx.color ?? (stone ? '#9A9890' : '#7A5A3C');
	const shade = (k: number) => {
		const c = new THREE.Color(col);
		return '#' + c.multiplyScalar(k).getHexString();
	};
	const chunks = useMemo(() => {
		const r = seeded(Math.round(c[0] * 13 + c[2] * 7) + 31);
		return Array.from({length: 18}, () => ({a: r() * Math.PI * 2, sp: 1.6 + r() * 3.2, up: 2.2 + r() * 3.4, s: 0.06 + r() * 0.16, spin: (r() - 0.5) * 14, k: r()}));
	}, [c[0], c[2]]);
	if (age < 0 || age > 2.4) return null;
	const fade = Math.min(1, (2.4 - age) / 0.6);
	return (
		<group position={[c[0], c[1] + floorY, c[2]]}>
			{chunks.map((q, i) => {
				const ta = Math.min(age, 1.4);
				const y = Math.max(-c[1] + q.s, q.up * ta - 4.9 * ta * ta);
				return (
					<mesh key={i} position={[Math.cos(q.a) * q.sp * ta, y, Math.sin(q.a) * q.sp * ta]} rotation={[q.spin * ta, q.spin * 0.7 * ta, 0]} scale={stone ? [q.s * (0.9 + q.k * 0.6), q.s * (0.8 + q.k * 0.5), q.s * (1.0 + q.k * 0.4)] : [q.s * (q.k > 0.5 ? 2.4 : 1), q.s, q.s * 1.2]} castShadow>
						<boxGeometry args={[1, 1, 1]} />
						<meshStandardMaterial color={stone ? (i % 3 === 0 ? shade(0.72) : i % 3 === 1 ? col : shade(1.12)) : i % 3 ? col : '#5C4630'} roughness={0.95} transparent opacity={fade} />
					</mesh>
				);
			})}
			{Array.from({length: 9}, (_, i) => {
				const a = (i / 9) * Math.PI * 2;
				const k = easeOut(Math.min(1, age / 1.6));
				const sz = (0.6 + k * 2.2) * (0.8 + (i % 3) * 0.2);
				return (
					<sprite key={`d${i}`} position={[Math.cos(a) * k * 2.4, 0.3 + k * 0.5, Math.sin(a) * k * 2.4]} scale={[sz, sz, 1]}>
						<spriteMaterial map={puffTexture()} color={stone ? '#B7B5AE' : '#B9A890'} transparent opacity={0.55 * (1 - k) * fade} depthWrite={false} />
					</sprite>
				);
			})}
		</group>
	);
};

/** rays: shafts of light fall on a point and swell (a reveal, the truth, a hero moment); motes drift in them. */
const Rays: React.FC<P> = ({fx, t, shotStart, shotEnd, floorY}) => {
	const c = fx.from ?? [0, 0, 0];
	const s0 = fx.start ?? shotStart;
	const e0 = fx.end ?? shotEnd;
	const age = t - s0;
	if (age < 0 || t > e0) return null;
	const k = easeInOut(Math.min(1, age / 0.8)) * Math.min(1, (e0 - t) / 0.4);
	const col = fx.color ?? '#FFE9B0';
	return (
		<group position={[c[0], floorY, c[2]]}>
			{[-0.9, -0.3, 0.35, 0.95].map((x, i) => (
				<mesh key={i} position={[x * 1.1, 5.5, -0.6 + i * 0.2]} rotation={[0, 0, x * 0.18]}>
					<cylinderGeometry args={[0.18 + i * 0.05, 0.9 + i * 0.15, 11, 16, 1, true]} />
					<meshBasicMaterial color={col} transparent opacity={(0.1 + 0.04 * Math.sin(t * 2 + i)) * k} depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} toneMapped={false} />
				</mesh>
			))}
			{Array.from({length: 14}, (_, i) => {
				const ph = (t * 0.25 + i / 14) % 1;
				return (
					<sprite key={i} position={[Math.sin(i * 2.3) * 1.4, 0.4 + ph * 5, Math.cos(i * 1.7) * 0.8]} scale={[0.12, 0.12, 1]}>
						<spriteMaterial map={glowTexture()} color={col} transparent opacity={0.7 * k * Math.sin(ph * Math.PI)} depthWrite={false} toneMapped={false} />
					</sprite>
				);
			})}
		</group>
	);
};

export const lightningFlash = (t: number, start = 0): number => {
	const period = 2.6;
	const k = t - start - 0.35;
	if (k < 0) return 0;
	const n = Math.floor(k / period);
	const jitter = seeded(n + 11)() * 0.9;
	const x = k - n * period - jitter;
	if (x < 0) return 0;
	const a = Math.exp(-x * 14);
	const b = x > 0.16 ? Math.exp(-(x - 0.16) * 18) * 0.7 : 0;
	return Math.min(1, a + b);
};

type P = {fx: Fx; t: number; shotStart: number; shotEnd: number; floorY: number};

const span = (fx: Fx, shotStart: number, shotEnd: number) => ({
	s: fx.start ?? shotStart,
	e: fx.end ?? shotEnd,
});

/** Glowing energy-transfer orbs arcing from `from` to `to`. */
const Orbs: React.FC<P> = ({fx, t, shotStart, shotEnd, floorY}) => {
	const {s, e} = span(fx, shotStart, shotEnd);
	const from = fx.from ?? [-1, 2.6, 0];
	const to = fx.to ?? [1, 2.6, 0];
	const color = fx.color ?? '#7CF9FF';
	const N = 14;
	const rnd = useMemo(() => {
		const r = seeded(31);
		return Array.from({length: N}, () => [r() - 0.5, r() - 0.5, r() - 0.5, r()]);
	}, []);
	const k = clamp01((t - s) / Math.max(0.2, e - s));
	const glow = glowTexture();
	return (
		<group position={[0, floorY, 0]}>
			{rnd.map((r, i) => {
				const u = easeInOut(clamp01(k * 1.9 - (i / N) * 0.9));
				if (u <= 0 || u >= 1) return null;
				const arc = Math.sin(u * Math.PI);
				const x = from[0] + (to[0] - from[0]) * u + r[0] * 0.9 * arc;
				const y = from[1] + (to[1] - from[1]) * u + arc * (1.3 + r[1] * 0.8);
				const z = from[2] + (to[2] - from[2]) * u + r[2] * 0.9 * arc + 0.3;
				const sc = (0.22 + r[3] * 0.16) * (0.7 + arc * 0.5) * (1 + Math.sin(t * 20 + i) * 0.12);
				return (
					<group key={i} position={[x, y, z]}>
						<sprite scale={[sc * 1.9, sc * 1.9, 1]}>
							<spriteMaterial map={glow} color={color} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
						</sprite>
						<sprite scale={[sc * 0.7, sc * 0.7, 1]}>
							<spriteMaterial map={glow} color="#FFFFFF" transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
						</sprite>
					</group>
				);
			})}
		</group>
	);
};

/** Twinkling stars rising around a point. */
const Sparkles: React.FC<P> = ({fx, t, floorY}) => {
	const c = fx.from ?? [0, 2.4, 0];
	const color = fx.color ?? '#FFE66D';
	const N = 18;
	const rnd = useMemo(() => {
		const r = seeded(57);
		return Array.from({length: N}, () => [r() * Math.PI * 2, 0.8 + r() * 1.3, r(), r() * 6.28]);
	}, []);
	const star = starTexture();
	return (
		<group position={[c[0], c[1] + floorY, c[2]]}>
			{rnd.map((r, i) => {
				const cyc = (t * 0.55 + r[2]) % 1;
				const tw = Math.max(0, Math.sin(cyc * Math.PI)) * (0.6 + 0.4 * Math.sin(t * 9 + r[3]));
				const sc = 0.5 * tw;
				return (
					<sprite key={i} position={[Math.cos(r[0]) * r[1], -0.9 + cyc * 2.4, Math.sin(r[0]) * r[1] * 0.6 + 0.4]} scale={[sc, sc, 1]}>
						<spriteMaterial map={star} color={color} transparent depthWrite={false} toneMapped={false} rotation={t * 1.5 + r[3]} />
					</sprite>
				);
			})}
		</group>
	);
};

const CONFETTI = ['#EF476F', '#FFD166', '#06D6A0', '#118AB2', '#B57BFF', '#FFFFFF'];
const Confetti: React.FC<P> = ({fx, t, floorY}) => {
	const c = fx.from ?? [0, 0, 0];
	const N = 70;
	const rnd = useMemo(() => {
		const r = seeded(99);
		return Array.from({length: N}, () => [(r() - 0.5) * 9, r(), (r() - 0.5) * 5, r() * 6.28, 0.6 + r() * 0.6, Math.floor(r() * CONFETTI.length)]);
	}, []);
	return (
		<group position={[c[0], c[1] + floorY, c[2]]}>
			{rnd.map((r, i) => {
				const cyc = (t * 0.33 * r[4] + r[1]) % 1;
				return (
					<mesh
						key={i}
						position={[r[0] + Math.sin(t * 2 + r[3]) * 0.3, 7.5 - cyc * 7.5, r[2]]}
						rotation={[t * 5 * r[4] + r[3], t * 3 + r[3], r[3]]}
					>
						<planeGeometry args={[0.2, 0.12]} />
						<meshBasicMaterial color={CONFETTI[r[5]]} side={THREE.DoubleSide} toneMapped={false} />
					</mesh>
				);
			})}
		</group>
	);
};

/** Rain: a single LineSegments buffer rebuilt per frame from seeded drops. */
const Rain: React.FC<P & {center: Vec3}> = ({t, center, floorY}) => {
	const N = 1100;
	const base = useMemo(() => {
		const r = seeded(2024);
		const a = new Float32Array(N * 4);
		for (let i = 0; i < N; i++) {
			a[i * 4] = (r() - 0.5) * 40;
			a[i * 4 + 1] = r() * 26;
			a[i * 4 + 2] = -24 + r() * 44;
			a[i * 4 + 3] = 24 + r() * 14;
		}
		return a;
	}, []);
	const geometry = useMemo(() => {
		const pos = new Float32Array(N * 6);
		for (let i = 0; i < N; i++) {
			const sp = base[i * 4 + 3];
			const y = 26 - ((26 - base[i * 4 + 1] + t * sp) % 26);
			const x = base[i * 4] + center[0] + (26 - y) * 0.12;
			const z = base[i * 4 + 2] + center[2];
			pos[i * 6] = x;
			pos[i * 6 + 1] = y + floorY;
			pos[i * 6 + 2] = z;
			pos[i * 6 + 3] = x + 0.09;
			pos[i * 6 + 4] = y + floorY - 0.75;
			pos[i * 6 + 5] = z;
		}
		const g = new THREE.BufferGeometry();
		g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
		return g;
	}, [t, base, center[0], center[2], floorY]);
	useEffect(() => () => geometry.dispose(), [geometry]);
	return (
		<lineSegments geometry={geometry} frustumCulled={false}>
			<lineBasicMaterial color="#CFE4FF" transparent opacity={0.62} toneMapped={false} />
		</lineSegments>
	);
};

/** Jagged bolt visible only at the peak of a flash. */
const Lightning: React.FC<P & {center: Vec3}> = ({fx, t, shotStart, center}) => {
	const flash = lightningFlash(t, fx.start ?? shotStart);
	const strike = Math.floor(Math.max(0, t - (fx.start ?? shotStart) - 0.35) / 2.6);
	const pts = useMemo(() => {
		const r = seeded(strike + 500);
		const x0 = (r() - 0.5) * 22;
		const out: [number, number][] = [];
		let x = x0;
		for (let i = 0; i <= 9; i++) {
			out.push([x, 44 - i * 4.6]);
			x += (r() - 0.5) * 5.5;
		}
		return out;
	}, [strike]);
	if (flash < 0.35) return null;
	return (
		<group position={[center[0], 0, center[2] - 34]}>
			{pts.slice(0, -1).map((a, i) => {
				const b = pts[i + 1];
				const dx = b[0] - a[0];
				const dy = b[1] - a[1];
				const len = Math.hypot(dx, dy);
				return (
					<mesh key={i} position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0]} rotation={[0, 0, Math.atan2(dy, dx)]}>
						<planeGeometry args={[len, 0.55]} />
						<meshBasicMaterial color="#F4F8FF" fog={false} toneMapped={false} side={THREE.DoubleSide} />
					</mesh>
				);
			})}
		</group>
	);
};

/** Cartoon hearts floating up and swaying (love, kindness, cheering). */
const Hearts: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const c = fx.from ?? [0, 2.2, 0];
	const color = fx.color ?? '#FF5A8A';
	const s0 = fx.start ?? shotStart;
	const N = 12;
	const rnd = useMemo(() => {
		const r = seeded(808);
		// spawn beside / above the head, never across the face
		return Array.from({length: N}, (_, i) => [(i % 2 ? 1 : -1) * (0.85 + r() * 0.9), r() * 1.6, r() * 6.28, 0.7 + r() * 0.5, (r() - 0.5) * 0.8]);
	}, []);
	const heart = heartTexture();
	return (
		<group position={[c[0], c[1] + floorY, c[2] + 0.4]}>
			{rnd.map((r, i) => {
				const age = t - s0 - r[1] * 0.6;
				if (age < 0) return null;
				const k = (age * 0.45 * r[3]) % 1;
				const pop = easeOut(Math.min(1, k * 6));
				const sc = 0.42 * pop * (1 - k * 0.3);
				return (
					<sprite key={i} position={[r[0] + Math.sin(age * 2.4 + r[2]) * 0.3, 0.2 + k * 2.1, r[4]]} scale={[sc, sc, 1]}>
						<spriteMaterial map={heart} color={color} transparent opacity={1 - k * k} depthWrite={false} toneMapped={false} />
					</sprite>
				);
			})}
		</group>
	);
};

/** One expanding ground shock ring + a bright flash sphere (impacts, revelations). */
const Shockwave: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const c = fx.from ?? [0, 0, 0];
	const color = fx.color ?? '#FFFFFF';
	const age = t - (fx.start ?? shotStart);
	if (age < 0 || age > 0.9) return null;
	const k = easeOut(age / 0.9);
	const ring = ringTexture();
	const glow = glowTexture();
	return (
		<group position={[c[0], floorY, c[2]]}>
			<mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[1 + k * 11, 1 + k * 11, 1]}>
				<planeGeometry args={[1, 1]} />
				<meshBasicMaterial map={ring} color={color} transparent opacity={1 - k} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
			</mesh>
			<sprite position={[0, 1.8, 0.3]} scale={[1 + k * 7, 1 + k * 7, 1]}>
				<spriteMaterial map={ring} color={color} transparent opacity={(1 - k) * 0.45} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
			</sprite>
			<sprite position={[0, 1.8, 0.3]} scale={[4 * (1 - k), 4 * (1 - k), 1]}>
				<spriteMaterial map={glow} color={color} transparent opacity={(1 - k) * 0.6} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
			</sprite>
		</group>
	);
};

/** Radial sparkle burst with light rays (magic moments: a number drops, a word is spent). */
const Burst: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const c = fx.from ?? [0, 2.6, 0];
	const color = fx.color ?? '#FFE66D';
	const age = t - (fx.start ?? shotStart);
	const N = 16;
	const rnd = useMemo(() => {
		const r = seeded(1313);
		return Array.from({length: N}, (_, i) => [(i / N) * Math.PI * 2 + r() * 0.3, 0.8 + r() * 0.8, r() * 6.28]);
	}, []);
	if (age < 0 || age > 1.4) return null;
	const k = age / 1.4;
	const star = starTexture();
	const glow = glowTexture();
	const e = easeOut(Math.min(1, k * 1.6));
	return (
		<group position={[c[0], c[1] + floorY, c[2] + 0.5]}>
			<sprite scale={[1.6 * (1 - k) + 0.3, 1.6 * (1 - k) + 0.3, 1]}>
				<spriteMaterial map={glow} color={color} transparent opacity={0.5 * (1 - k)} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
			</sprite>
			{rnd.map((r, i) => {
				const d = e * 2.1 * r[1];
				const sc = 0.45 * (1 - k) * (0.8 + 0.4 * Math.sin(t * 20 + r[2]));
				return (
					<sprite key={i} position={[Math.cos(r[0]) * d, Math.sin(r[0]) * d - k * k * 0.8, 0]} scale={[sc, sc, 1]}>
						<spriteMaterial map={star} color={color} transparent opacity={1 - k} depthWrite={false} toneMapped={false} rotation={t * 3 + r[2]} />
					</sprite>
				);
			})}
		</group>
	);
};

/** Soft dust/smoke puffs rising from a point (landings, falls, a car pulling away). */
const Smoke: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const c = fx.from ?? [0, 0, 0];
	const color = fx.color ?? '#D8D2C4';
	const s0 = fx.start ?? shotStart;
	const N = 10;
	const rnd = useMemo(() => {
		const r = seeded(4545);
		return Array.from({length: N}, () => [(r() - 0.5) * 1.6, r() * 0.9, (r() - 0.5) * 0.8, 0.8 + r() * 0.6]);
	}, []);
	const puff = puffTexture();
	return (
		<group position={[c[0], floorY + 0.3, c[2]]}>
			{rnd.map((r, i) => {
				const age = t - s0 - r[1];
				if (age < 0) return null;
				const k = (age / 1.6) % 1;
				const sc = (0.6 + k * 2.2) * r[3];
				return (
					<sprite key={i} position={[r[0] * (1 + k), k * 1.6, r[2]]} scale={[sc, sc, 1]}>
						<spriteMaterial map={puff} color={color} transparent opacity={0.75 * (1 - k)} depthWrite={false} />
					</sprite>
				);
			})}
		</group>
	);
};

/** Pulsing aura around a character (power, a gift of words, a glowing number). */
const Aura: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const c = fx.from ?? [0, 2.0, 0];
	const color = fx.color ?? '#7CF9FF';
	const age = t - (fx.start ?? shotStart);
	const fade = Math.min(1, age / 0.4);
	const glow = glowTexture();
	return (
		<group position={[c[0], floorY + 1.6, c[2] - 0.3]}>
			{[0, 1, 2].map((i) => {
				const k = ((t * 0.8 + i / 3) % 1 + 1) % 1;
				return (
					<sprite key={i} scale={[2.6 + k * 2.2, 3.6 + k * 2.6, 1]}>
						<spriteMaterial map={glow} color={color} transparent opacity={0.45 * (1 - k) * fade} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
					</sprite>
				);
			})}
		</group>
	);
};

/** Fireball thrown from `from` to `to` over 0.55 s, then bursts. */
const Fireball: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const from = fx.from ?? [0, 2, 0];
	const to = fx.to ?? [2, 2, 0];
	const age = t - (fx.start ?? shotStart);
	const fly = 0.55;
	const k = Math.min(1, Math.max(0, age / fly));
	const e = 1 - (1 - k) * (1 - k);
	const pos: Vec3 = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e + Math.sin(e * Math.PI) * 0.5 + floorY, from[2] + (to[2] - from[2]) * e];
	return (
		<group>
			{age < fly ? <Fire position={[pos[0], pos[1] - 0.4, pos[2]]} size={0.55} t={t * 2} seed={3} /> : null}
			{age < fly
				? [1, 2, 3, 4].map((i) => {
						const kk = Math.max(0, e - i * 0.07);
						return (
							<sprite key={i} position={[from[0] + (to[0] - from[0]) * kk, from[1] + (to[1] - from[1]) * kk + Math.sin(kk * Math.PI) * 0.5 + floorY, from[2] + (to[2] - from[2]) * kk]} scale={[0.5 - i * 0.08, 0.5 - i * 0.08, 1]}>
								<spriteMaterial map={glowTexture()} color="#FF8A1E" transparent opacity={0.7 - i * 0.15} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
							</sprite>
						);
					})
				: null}
			<Explosion position={[to[0], to[1] - 0.6 + floorY, to[2]]} age={age - fly} size={0.6} seed={9} />
		</group>
	);
};

const FireFx: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const c = fx.from ?? [0, 0, 0];
	const age = t - (fx.start ?? shotStart);
	const grow = Math.min(1, age / 0.35);
	return <Fire position={[c[0], c[1] + floorY, c[2]]} size={0.4 + 0.9 * grow} t={t} seed={Math.round(c[0] * 7 + c[2] * 3)} />;
};

const IceFx: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const c = fx.from ?? [0, 0, 0];
	const age = t - (fx.start ?? shotStart);
	return <IceBurst position={[c[0], c[1] + floorY, c[2]]} size={1.2} t={t} grow={Math.min(1, age / 0.6)} seed={2} />;
};

const ZapFx: React.FC<P> = ({fx, t, floorY}) => {
	const a = fx.from ?? [0, 2, 0];
	const b = fx.to ?? [a[0] + 2.5, a[1], a[2]];
	return <Arcs from={[a[0], a[1] + floorY, a[2]]} to={[b[0], b[1] + floorY, b[2]]} t={t} count={3} />;
};

const BeamFx: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const a = fx.from ?? [0, 2, 0];
	const b = fx.to ?? [2, 2, 0];
	return <Beam from={[a[0], a[1] + floorY, a[2]]} to={[b[0], b[1] + floorY, b[2]]} t={t} age={t - (fx.start ?? shotStart)} color={fx.color ?? '#B57BFF'} />;
};

const PortalFx: React.FC<P> = ({fx, t, shotStart, shotEnd, floorY}) => {
	const c = fx.from ?? [0, 1.5, 0];
	const s = fx.start ?? shotStart;
	const e = fx.end ?? shotEnd;
	const k = Math.min(1, (t - s) / 0.4) * Math.min(1, Math.max(0, (e - t) / 0.4));
	return <Portal position={[c[0], c[1] + floorY + 1.75, c[2] - 0.5]} t={t} k={Math.max(0, k)} color={fx.color ?? '#9B5CFF'} size={2.3} />;
};

const ExplosionFx: React.FC<P> = ({fx, t, shotStart, floorY}) => {
	const c = fx.from ?? [0, 0, 0];
	return <Explosion position={[c[0], c[1] + floorY, c[2]]} age={t - (fx.start ?? shotStart)} size={1} seed={4} color={fx.color ?? '#FF9A2E'} />;
};

export const Effects: React.FC<{
	fx: Fx[];
	t: number;
	shotStart: number;
	shotEnd: number;
	floorY: number;
	center: Vec3;
	actors?: Actor[];
	p?: number;
}> = ({fx, t, shotStart, shotEnd, floorY, center}) => (
	<>
		{fx.map((f, i) => {
			const s = f.start ?? shotStart;
			const e = f.end ?? shotEnd;
			if (t < s || t > e) return null;
			const p = {fx: f, t, shotStart, shotEnd, floorY};
			switch (f.type) {
				case 'orbs':
					return <Orbs key={i} {...p} />;
				case 'sparkles':
					return <Sparkles key={i} {...p} />;
				case 'confetti':
					return <Confetti key={i} {...p} />;
				case 'rain':
					return <Rain key={i} {...p} center={center} />;
				case 'lightning':
					return <Lightning key={i} {...p} center={center} />;
				case 'hearts':
					return <Hearts key={i} {...p} />;
				case 'shockwave':
					return <Shockwave key={i} {...p} />;
				case 'burst':
					return <Burst key={i} {...p} />;
				case 'smoke':
					return <Smoke key={i} {...p} />;
				case 'aura':
					return <Aura key={i} {...p} />;
				case 'fire':
					return <FireFx key={i} {...p} />;
				case 'fireball':
					return <Fireball key={i} {...p} />;
				case 'ice':
					return <IceFx key={i} {...p} />;
				case 'zap':
					return <ZapFx key={i} {...p} />;
				case 'beam':
					return <BeamFx key={i} {...p} />;
				case 'portal':
					return <PortalFx key={i} {...p} />;
				case 'explosion':
					return <ExplosionFx key={i} {...p} />;
				case 'water_orb':
					return <WaterOrb key={i} {...p} />;
				case 'water_stream':
					return <WaterStream key={i} {...p} />;
				case 'tsunami':
					return <Tsunami key={i} {...p} />;
				case 'bubbles':
					return <Bubbles key={i} {...p} />;
				case 'splash':
					return <SplashFx key={i} {...p} />;
				case 'debris':
					return <Debris key={i} {...p} />;
				case 'rays':
					return <Rays key={i} {...p} />;
			}
			return null;
		})}
	</>
);
