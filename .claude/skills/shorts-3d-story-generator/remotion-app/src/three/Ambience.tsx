import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {EnvName, Lighting, Vec3} from '../types/storyboard';
import {seeded} from '../types/storyboard';
import {glowTexture, puffTexture} from './textures';

/**
 * Automatic, always-on atmosphere chosen from the set + lighting (no storyboard entry needed):
 * pollen / dust motes, birds, butterflies, fireflies, drifting leaves, storm mist and rain
 * ripples. Every particle is a closed-form function of global time t and a fixed seed.
 */

type P = {env: EnvName; lighting: Lighting; t: number; focus: Vec3; floorY: number; decor?: string};

const wrap = (v: number, lo: number, hi: number) => lo + ((((v - lo) % (hi - lo)) + (hi - lo)) % (hi - lo));

/** Tiny glowing specks drifting in the light around the subject. */
const Motes: React.FC<P & {color: string; n: number; size: number; opacity: number}> = ({t, focus, floorY, color, n, size, opacity}) => {
	const rnd = useMemo(() => {
		const r = seeded(4711);
		return Array.from({length: n}, () => [r() * 16 - 8, r() * 6, r() * 10 - 6, r() * 6.28, 0.08 + r() * 0.12]);
	}, [n]);
	const glow = glowTexture();
	return (
		<group position={[focus[0], floorY, focus[2]]}>
			{rnd.map((q, i) => {
				const x = wrap(q[0] + Math.sin(t * 0.3 + q[3]) * 0.8 + t * 0.15, -8, 8);
				const y = 0.4 + wrap(q[1] + t * q[4], 0, 6);
				const z = q[2] + Math.cos(t * 0.25 + q[3]) * 0.6;
				const tw = 0.55 + 0.45 * Math.sin(t * 2.2 + q[3] * 3);
				return (
					<sprite key={i} position={[x, y, z]} scale={[size, size, 1]}>
						<spriteMaterial map={glow} color={color} transparent opacity={opacity * tw} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
					</sprite>
				);
			})}
		</group>
	);
};

/** A small flock crossing the sky with flapping wings. */
const Birds: React.FC<P & {color: string}> = ({t, focus, color}) => {
	const period = 16;
	const k = (t % period) / period;
	const cycle = Math.floor(t / period);
	const r = seeded(cycle + 801);
	const dir = r() > 0.5 ? 1 : -1;
	const y = 15 + r() * 6;
	const z = focus[2] - 28 - r() * 10;
	const x0 = focus[0] - dir * 45 + dir * k * 90;
	return (
		<group position={[x0, y, z]} scale={[dir, 1, 1]}>
			{Array.from({length: 5}, (_, i) => {
				const row = Math.ceil(i / 2);
				const side = i === 0 ? 0 : i % 2 ? 1 : -1;
				const flap = Math.sin(t * 11 + i * 1.3) * 0.55;
				return (
					<group key={i} position={[-row * 1.6, side * row * 0.5 + Math.sin(t * 2 + i) * 0.2, side * row * 1.4]}>
						<mesh position={[0, 0, 0.32]} rotation={[flap, 0, 0]}>
							<boxGeometry args={[0.38, 0.05, 0.7]} />
							<meshBasicMaterial color={color} fog />
						</mesh>
						<mesh position={[0, 0, -0.32]} rotation={[-flap, 0, 0]}>
							<boxGeometry args={[0.38, 0.05, 0.7]} />
							<meshBasicMaterial color={color} fog />
						</mesh>
						<mesh>
							<boxGeometry args={[0.6, 0.16, 0.18]} />
							<meshBasicMaterial color={color} fog />
						</mesh>
					</group>
				);
			})}
		</group>
	);
};

const BUTTERFLY = ['#FF8FB1', '#FFD23F', '#8FE3FF', '#C59BFF'];
const Butterflies: React.FC<P> = ({t, focus, floorY}) => {
	const rnd = useMemo(() => {
		const r = seeded(2525);
		return Array.from({length: 5}, () => [r() * 14 - 7, r() * 6.28, 0.5 + r() * 0.5, -4 - r() * 5]); // kept behind the actors
	}, []);
	return (
		<group position={[focus[0], floorY, focus[2]]}>
			{rnd.map((q, i) => {
				const a = t * q[2] + q[1];
				const x = q[0] + Math.sin(a) * 2.2;
				const z = q[3] + Math.sin(a * 0.7) * 1.4;
				const y = 1.2 + Math.abs(Math.sin(a * 1.9)) * 1.2;
				const flap = Math.abs(Math.sin(t * 18 + i)) * 1.1;
				const c = BUTTERFLY[i % BUTTERFLY.length];
				return (
					<group key={i} position={[x, y, z]} rotation={[0, a, 0]}>
						<mesh position={[0, 0, 0.14]} rotation={[flap, 0, 0]}>
							<planeGeometry args={[0.32, 0.3]} />
							<meshBasicMaterial color={c} side={THREE.DoubleSide} />
						</mesh>
						<mesh position={[0, 0, -0.14]} rotation={[-flap, 0, 0]}>
							<planeGeometry args={[0.32, 0.3]} />
							<meshBasicMaterial color={c} side={THREE.DoubleSide} />
						</mesh>
					</group>
				);
			})}
		</group>
	);
};

/** Blinking fireflies wandering at knee-to-head height. */
const Fireflies: React.FC<P & {n?: number}> = ({t, focus, floorY, n = 26}) => {
	const rnd = useMemo(() => {
		const r = seeded(909);
		return Array.from({length: n}, () => [r() * 18 - 9, r() * 2.6 + 0.5, r() * 12 - 9, r() * 6.28, 0.3 + r() * 0.5]);
	}, [n]);
	const glow = glowTexture();
	return (
		<group position={[focus[0], floorY, focus[2]]}>
			{rnd.map((q, i) => {
				const a = t * q[4] + q[3];
				const blink = Math.max(0, Math.sin(t * 1.7 + q[3] * 5)) ** 2;
				const x = q[0] + Math.sin(a) * 1.3;
				const y = q[1] + Math.sin(a * 1.6) * 0.5;
				const z = q[2] + Math.cos(a * 0.8) * 1.1;
				return (
					<group key={i} position={[x, y, z]}>
						<sprite scale={[0.55, 0.55, 1]}>
							<spriteMaterial map={glow} color="#D9FF6B" transparent opacity={0.85 * blink} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
						</sprite>
						<sprite scale={[0.13, 0.13, 1]}>
							<spriteMaterial map={glow} color="#FFFFFF" transparent opacity={blink} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
						</sprite>
					</group>
				);
			})}
		</group>
	);
};

const LEAF = {golden: ['#E8913A', '#D9622B', '#F2C14E', '#B5462E'], day: ['#6CC24A', '#8BD15E', '#4FA43A'], storm: ['#4F6B3A', '#6B5A3A', '#3E5A3A'], night: ['#2F5A40']};
/** Tumbling leaves carried by the wind (strong and fast in a storm). */
const Leaves: React.FC<P & {wind: number; n?: number}> = ({t, focus, floorY, lighting, wind, n = 22}) => {
	const cols = LEAF[lighting];
	const rnd = useMemo(() => {
		const r = seeded(6060);
		return Array.from({length: n}, () => [r() * 24 - 12, r() * 9, r() * 10 - 6, r() * 6.28, 0.6 + r() * 0.6, Math.floor(r() * 8)]);
	}, [n]);
	return (
		<group position={[focus[0], floorY, focus[2]]}>
			{rnd.map((q, i) => {
				const fall = 0.55 * q[4];
				const y = 0.2 + wrap(q[1] - t * fall, 0, 9);
				const x = wrap(q[0] + t * wind * q[4] + Math.sin(t * 1.3 + q[3]) * 0.9, -12, 12);
				const z = q[2] + Math.cos(t * 0.9 + q[3]) * 0.5;
				return (
					<mesh key={i} position={[x, y, z]} rotation={[t * 2.1 * q[4] + q[3], t * 1.4 + q[3], Math.sin(t * 2 + q[3])]}>
						<planeGeometry args={[0.32, 0.2]} />
						<meshStandardMaterial color={cols[q[5] % cols.length]} side={THREE.DoubleSide} roughness={0.9} />
					</mesh>
				);
			})}
		</group>
	);
};

/** Low drifting fog sheets (storm / night). */
const Mist: React.FC<P & {color: string; opacity: number}> = ({t, focus, floorY, color, opacity}) => {
	const rnd = useMemo(() => {
		const r = seeded(3131);
		return Array.from({length: 9}, () => [r() * 40 - 20, r() * 1.5, -6 - r() * 14, 9 + r() * 8]);
	}, []);
	const puff = puffTexture();
	return (
		<group position={[focus[0], floorY, focus[2]]}>
			{rnd.map((q, i) => (
				<sprite key={i} position={[wrap(q[0] + t * 0.9, -22, 22), 0.8 + q[1], q[2]]} scale={[q[3], q[3] * 0.4, 1]}>
					<spriteMaterial map={puff} color={color} transparent opacity={opacity} depthWrite={false} fog={false} />
				</sprite>
			))}
		</group>
	);
};

/** Raindrop rings popping on the wet ground. */
const Ripples: React.FC<P> = ({t, focus, floorY}) => {
	const rnd = useMemo(() => {
		const r = seeded(7272);
		return Array.from({length: 34}, () => [r() * 20 - 10, r() * 14 - 9, r(), 0.5 + r() * 0.5]);
	}, []);
	return (
		<group position={[focus[0], floorY + 0.09, focus[2]]}>
			{rnd.map((q, i) => {
				const per = 0.55 * q[3] + 0.35;
				const k = ((t / per + q[2]) % 1 + 1) % 1;
				const cyc = Math.floor(t / per + q[2]);
				const rr = seeded(cyc * 31 + i)();
				const x = q[0] + (rr - 0.5) * 3;
				const z = q[1] + (seeded(cyc * 17 + i)() - 0.5) * 3;
				return (
					<mesh key={i} position={[x, 0, z]} rotation={[-Math.PI / 2, 0, 0]}>
						<ringGeometry args={[0.05 + k * 0.45, 0.09 + k * 0.45, 18]} />
						<meshBasicMaterial color="#DDEBFF" transparent opacity={0.6 * (1 - k)} depthWrite={false} />
					</mesh>
				);
			})}
		</group>
	);
};

/** Rising bubbles (underwater). */
const Bubbles: React.FC<P> = ({t, focus, floorY}) => {
	const rnd = useMemo(() => {
		const r = seeded(1212);
		return Array.from({length: 40}, () => [r() * 20 - 10, r() * 12 - 9, 0.6 + r() * 0.9, r(), 0.05 + r() * 0.12]);
	}, []);
	const glow = glowTexture();
	return (
		<group position={[focus[0], floorY, focus[2]]}>
			{rnd.map((q, i) => {
				const y = wrap(q[3] * 10 + t * q[2], 0, 10);
				return (
					<sprite key={i} position={[q[0] + Math.sin(t * 2 + i) * 0.15, y, q[1]]} scale={[q[4] * 2, q[4] * 2, 1]}>
						<spriteMaterial map={glow} color="#DFF7FF" transparent opacity={0.7} depthWrite={false} toneMapped={false} />
					</sprite>
				);
			})}
		</group>
	);
};

/** Falling snow. */
const Snow: React.FC<P> = ({t, focus, floorY}) => {
	const rnd = useMemo(() => {
		const r = seeded(1313);
		return Array.from({length: 70}, () => [r() * 30 - 15, r() * 12, r() * 20 - 14, 0.5 + r() * 0.6, r() * 6.28]);
	}, []);
	const glow = glowTexture();
	return (
		<group position={[focus[0], floorY, focus[2]]}>
			{rnd.map((q, i) => (
				<sprite key={i} position={[q[0] + Math.sin(t * 0.8 + q[4]) * 0.5, wrap(q[1] - t * q[3], 0, 12), q[2]]} scale={[0.14, 0.14, 1]}>
					<spriteMaterial map={glow} color="#FFFFFF" transparent opacity={0.9} depthWrite={false} toneMapped={false} />
				</sprite>
			))}
		</group>
	);
};

export const Ambience: React.FC<P> = (p) => {
	const {env, lighting} = p;
	if (env === 'underwater') return <Bubbles {...p} />;
	if (env === 'frozen_lake' || p.decor === 'winter') return <Snow {...p} />;
	const interior = env === 'school_hallway' || env === 'bedroom' || env === 'classroom' || env === 'museum' || env === 'stage';
	const out: React.ReactNode[] = [];
	if (interior) {
		out.push(<Motes key="m" {...p} color={lighting === 'night' ? '#C9D6FF' : '#FFF1C8'} n={34} size={0.09} opacity={0.75} />);
		return <>{out}</>;
	}
	if (lighting === 'day') {
		out.push(<Motes key="m" {...p} color="#FFFBE6" n={22} size={0.08} opacity={0.6} />);
		out.push(<Birds key="b" {...p} color="#3A4150" />);
		if (env === 'park_tree' || env === 'suburban_street') out.push(<Butterflies key="bf" {...p} />);
		if (env === 'park_tree') out.push(<Leaves key="l" {...p} wind={0.35} n={10} />);
	} else if (lighting === 'golden') {
		out.push(<Motes key="m" {...p} color="#FFC27A" n={30} size={0.1} opacity={0.8} />);
		out.push(<Birds key="b" {...p} color="#4A3A40" />);
		out.push(<Leaves key="l" {...p} wind={0.5} />);
	} else if (lighting === 'night') {
		out.push(<Fireflies key="f" {...p} n={env === 'water_tower' ? 18 : 26} />);
		out.push(<Mist key="mi" {...p} color="#6F7FC0" opacity={0.12} />);
	} else {
		out.push(<Mist key="mi" {...p} color="#B8C4D6" opacity={0.22} />);
		out.push(<Ripples key="r" {...p} />);
		out.push(<Leaves key="l" {...p} wind={3.2} n={16} />);
	}
	return <>{out}</>;
};
