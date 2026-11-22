import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type {Lighting} from '../types/storyboard';
import {seeded} from '../types/storyboard';
import {Box, PALETTES} from './common';
import {glowTexture} from './textures';

/**
 * Shared set dressing. Repetitive pieces (grass, distant trees, window grids, bulbs) are drawn as
 * InstancedMesh so a richer world costs a handful of draw calls. Everything is a pure function of
 * props + seeded PRNG, so every frame is deterministic.
 */

export type V3 = [number, number, number];
export const isDark = (l: Lighting) => l === 'night' || l === 'storm';

export type Inst = {p: V3; s: V3; c: string; ry?: number; rz?: number};

const unitGeo = new Map<string, THREE.BufferGeometry>();
const unit = (kind: 'box' | 'round' | 'sphere' | 'cone') => {
	let g = unitGeo.get(kind);
	if (!g) {
		g =
			kind === 'round'
				? new RoundedBoxGeometry(1, 1, 1, 2, 0.12)
				: kind === 'sphere'
					? new THREE.SphereGeometry(0.5, 14, 10)
					: kind === 'cone'
						? new THREE.ConeGeometry(0.5, 1, 6)
						: new THREE.BoxGeometry(1, 1, 1);
		unitGeo.set(kind, g);
	}
	return g;
};

/** Many boxes/spheres in one draw call. `unlit` = MeshBasic (glowing windows, bulbs). */
export const Instanced: React.FC<{
	items: Inst[];
	kind?: 'box' | 'round' | 'sphere' | 'cone';
	unlit?: boolean;
	cast?: boolean;
	receive?: boolean;
	roughness?: number;
	opacity?: number;
}> = ({items, kind = 'round', unlit = false, cast = false, receive = true, roughness = 0.85, opacity}) => {
	const mesh = useMemo(() => {
		const mat = unlit
			? new THREE.MeshBasicMaterial({color: '#FFFFFF', toneMapped: false, transparent: opacity !== undefined, opacity: opacity ?? 1})
			: new THREE.MeshStandardMaterial({color: '#FFFFFF', roughness, metalness: 0});
		const m = new THREE.InstancedMesh(unit(kind), mat, Math.max(1, items.length));
		const o = new THREE.Object3D();
		const col = new THREE.Color();
		items.forEach((it, i) => {
			o.position.set(it.p[0], it.p[1], it.p[2]);
			o.rotation.set(0, it.ry ?? 0, it.rz ?? 0);
			o.scale.set(it.s[0], it.s[1], it.s[2]);
			o.updateMatrix();
			m.setMatrixAt(i, o.matrix);
			m.setColorAt(i, col.set(it.c));
		});
		m.count = items.length;
		m.castShadow = cast;
		m.receiveShadow = receive;
		m.instanceMatrix.needsUpdate = true;
		if (m.instanceColor) m.instanceColor.needsUpdate = true;
		m.frustumCulled = false;
		return m;
	}, [items, kind, unlit, cast, receive, roughness, opacity]);
	useEffect(() => () => (mesh.material as THREE.Material).dispose(), [mesh]);
	return <primitive object={mesh} />;
};

/** Additive glow halo (lamps, windows, bulbs, neon). */
export const Glow: React.FC<{position: V3; color: string; size: number; opacity?: number}> = ({position, color, size, opacity = 0.85}) => (
	<sprite position={position} scale={[size, size, 1]}>
		<spriteMaterial map={glowTexture()} color={color} transparent opacity={opacity} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
	</sprite>
);

const mix = (a: string, b: string, k: number) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();

/** Layered distant hills + a blocky tree line: depth and parallax behind every exterior set. */
export const Backdrop: React.FC<{lighting: Lighting; seed?: number; radius?: number; treeRadius?: number; floor?: number}> = ({
	lighting,
	seed = 1,
	radius = 105,
	treeRadius = 62,
	floor = 0,
}) => {
	const P = PALETTES[lighting];
	const items = useMemo(() => {
		const r = seeded(seed * 97 + 3);
		const hills: Inst[] = [];
		for (let ring = 0; ring < 2; ring++) {
			const R = radius + ring * 38;
			const n = 16;
			for (let i = 0; i < n; i++) {
				const a = (i / n) * Math.PI * 2 + r() * 0.3;
				const w = 46 + r() * 40;
				const h = 16 + r() * 22 + ring * 12;
				hills.push({
					p: [Math.cos(a) * R, -h * 0.18, Math.sin(a) * R - 10],
					s: [w, h, w * 0.7],
					c: mix(P.grass, P.fog, 0.35 + ring * 0.25 + r() * 0.08),
					ry: -a,
				});
			}
		}
		const trunks: Inst[] = [];
		const leaves: Inst[] = [];
		const leafCols = isDark(lighting) ? ['#24563F', '#2C6448', '#1F4A37'] : lighting === 'golden' ? ['#7DA83F', '#8FB84A', '#6E9A3A'] : ['#3E9E48', '#4BAE50', '#358C3F', '#5CBF5A'];
		const n = 70;
		for (let i = 0; i < n; i++) {
			const a = (i / n) * Math.PI * 2 + r() * 0.06;
			const d = treeRadius + r() * 16;
			const x = Math.cos(a) * d;
			const z = Math.sin(a) * d - 8;
			const sc = 1.6 + r() * 1.4;
			trunks.push({p: [x, sc * 1.1, z], s: [0.6 * sc, 2.2 * sc, 0.6 * sc], c: '#6E4A2E'});
			const c = leafCols[Math.floor(r() * leafCols.length)];
			leaves.push({p: [x, sc * 3.0, z], s: [2.6 * sc, 2.2 * sc, 2.6 * sc], c, ry: r() * 3});
			leaves.push({p: [x + 0.3 * sc, sc * 4.4, z], s: [1.7 * sc, 1.5 * sc, 1.7 * sc], c, ry: r() * 3});
		}
		return {hills, trunks, leaves};
	}, [lighting, seed, radius, treeRadius, P.grass, P.fog]);
	return (
		<group position={[0, -floor, 0]}>
			<Instanced items={items.hills} kind="sphere" roughness={1} />
			<Instanced items={items.trunks} kind="box" />
			<Instanced items={items.leaves} kind="round" />
		</group>
	);
};

/** Scattered grass tufts and tiny flowers; `keepOut` returns true for points that must stay clear (roads, plazas). */
export const GrassField: React.FC<{
	lighting: Lighting;
	seed: number;
	count?: number;
	x: [number, number];
	z: [number, number];
	keepOut?: (x: number, z: number) => boolean;
	flowers?: boolean;
}> = ({lighting, seed, count = 260, x, z, keepOut, flowers = true}) => {
	const P = PALETTES[lighting];
	const items = useMemo(() => {
		const r = seeded(seed);
		const tufts: Inst[] = [];
		const blooms: Inst[] = [];
		const g1 = mix(P.grass, '#000000', 0.12);
		const g2 = mix(P.grass, '#FFFFFF', 0.12);
		const fc = isDark(lighting) ? ['#C9A6E8', '#E8E0B0', '#9EC2E8'] : ['#FF6B9D', '#FFD23F', '#FFFFFF', '#B57BFF', '#FF8C42'];
		let guard = 0;
		while (tufts.length < count && guard++ < count * 6) {
			const px = x[0] + r() * (x[1] - x[0]);
			const pz = z[0] + r() * (z[1] - z[0]);
			if (keepOut?.(px, pz)) continue;
			const h = 0.25 + r() * 0.3;
			tufts.push({p: [px, h / 2, pz], s: [0.14 + r() * 0.12, h, 0.14 + r() * 0.12], c: r() > 0.5 ? g1 : g2, ry: r() * 3, rz: (r() - 0.5) * 0.4});
			if (flowers && r() < 0.16) blooms.push({p: [px + 0.15, h + 0.1, pz], s: [0.2, 0.2, 0.2], c: fc[Math.floor(r() * fc.length)]});
		}
		return {tufts, blooms};
	}, [lighting, seed, count, x[0], x[1], z[0], z[1], keepOut, flowers, P.grass]);
	return (
		<>
			<Instanced items={items.tufts} kind="box" roughness={1} />
			{items.blooms.length ? <Instanced items={items.blooms} kind="round" /> : null}
		</>
	);
};

export const Bush: React.FC<{position: V3; lighting: Lighting; scale?: number; seed?: number}> = ({position, lighting, scale = 1, seed = 1}) => {
	const r = seeded(seed + 300);
	const c = isDark(lighting) ? '#285A40' : lighting === 'golden' ? '#7AA53D' : ['#3FA34D', '#4DB35A', '#368F44'][Math.floor(r() * 3)];
	return (
		<group position={position} scale={scale}>
			<Box size={[1.6, 1.1, 1.3]} color={c} position={[0, 0.55, 0]} r={0.4} />
			<Box size={[1.1, 0.9, 1.0]} color={c} position={[0.55, 0.85, 0.1]} r={0.35} />
			<Box size={[0.9, 0.8, 0.9]} color={c} position={[-0.55, 0.75, -0.05]} r={0.3} />
		</group>
	);
};

/** Parked / passing car; headlights glow at night. */
export const Car: React.FC<{position: V3; rotY?: number; color?: string; lighting: Lighting; lights?: boolean}> = ({
	position,
	rotY = 0,
	color = '#C83C3C',
	lighting,
	lights,
}) => {
	const on = lights ?? isDark(lighting);
	const dark = mix(color, '#000000', 0.2);
	return (
		<group position={position} rotation={[0, rotY, 0]}>
			<Box size={[4.4, 1.1, 2.0]} color={color} position={[0, 0.85, 0]} r={0.25} />
			<Box size={[2.4, 0.95, 1.8]} color={dark} position={[-0.3, 1.75, 0]} r={0.25} />
			<Box size={[2.1, 0.6, 1.84]} color="#9FD3F0" position={[-0.3, 1.8, 0]} r={0.1} cast={false} roughness={0.2} />
			{[-1.4, 1.4].map((x, i) => (
				<group key={i}>
					<Box size={[0.8, 0.8, 0.3]} color="#15171C" position={[x, 0.4, 1.0]} r={0.3} />
					<Box size={[0.8, 0.8, 0.3]} color="#15171C" position={[x, 0.4, -1.0]} r={0.3} />
				</group>
			))}
			<Box size={[0.12, 0.3, 0.5]} color="#FFF6C8" emissive="#FFF0A0" emissiveIntensity={on ? 4 : 0.2} position={[2.22, 0.9, 0.6]} r={0.05} cast={false} />
			<Box size={[0.12, 0.3, 0.5]} color="#FFF6C8" emissive="#FFF0A0" emissiveIntensity={on ? 4 : 0.2} position={[2.22, 0.9, -0.6]} r={0.05} cast={false} />
			<Box size={[0.1, 0.24, 0.4]} color="#FF5A4A" emissive="#FF2A1A" emissiveIntensity={on ? 2.5 : 0.3} position={[-2.22, 0.95, 0.65]} r={0.04} cast={false} />
			<Box size={[0.1, 0.24, 0.4]} color="#FF5A4A" emissive="#FF2A1A" emissiveIntensity={on ? 2.5 : 0.3} position={[-2.22, 0.95, -0.65]} r={0.04} cast={false} />
			{on ? (
				<>
					<Glow position={[2.5, 0.9, 0.6]} color="#FFF0B0" size={2.2} opacity={0.7} />
					<Glow position={[2.5, 0.9, -0.6]} color="#FFF0B0" size={2.2} opacity={0.7} />
				</>
			) : null}
		</group>
	);
};

/** Catenary between two points (n samples, sag in world units). */
export const catenary = (a: V3, b: V3, n: number, sag: number): V3[] =>
	Array.from({length: n}, (_, i) => {
		const u = n === 1 ? 0.5 : i / (n - 1);
		return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - Math.sin(u * Math.PI) * sag, a[2] + (b[2] - a[2]) * u];
	});

const BULB_COLORS = ['#FFD36B', '#FF8FB1', '#8FE3FF', '#B8FF8F', '#FFB36B'];

/** Fairy lights: warm bulbs on a sagging wire; they glow (and twinkle) when it is dark. */
export const StringLights: React.FC<{segments: [V3, V3][]; lighting: Lighting; t: number; colors?: string[]; sag?: number; per?: number; force?: boolean}> = ({
	segments,
	lighting,
	t,
	colors = BULB_COLORS,
	sag = 0.7,
	per = 12,
	force = false,
}) => {
	const on = force || isDark(lighting) || lighting === 'golden';
	const pts = useMemo(() => segments.flatMap(([a, b]) => catenary(a, b, per, sag)), [segments, per, sag]);
	const bulbs = useMemo<Inst[]>(() => pts.map((p, i) => ({p: [p[0], p[1] - 0.12, p[2]], s: [0.16, 0.2, 0.16], c: colors[i % colors.length]})), [pts, colors]);
	const wire = useMemo<Inst[]>(
		() =>
			pts.slice(0, -1).flatMap((p, i) => {
				const q = pts[i + 1];
				const dx = q[0] - p[0];
				const dy = q[1] - p[1];
				const dz = q[2] - p[2];
				const len = Math.hypot(dx, dy, dz);
				if (len > 3) return [];
				return [{p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2] as V3, s: [len, 0.03, 0.03] as V3, c: '#2B2F38', ry: -Math.atan2(dz, dx), rz: Math.atan2(dy, Math.hypot(dx, dz))}];
			}),
		[pts],
	);
	return (
		<group>
			<Instanced items={wire} kind="box" />
			<Instanced items={bulbs} kind="sphere" unlit={on} />
			{on
				? pts.map((p, i) => {
						const tw = 0.75 + 0.25 * Math.sin(t * 2.3 + i * 1.7);
						return <Glow key={i} position={[p[0], p[1] - 0.12, p[2]]} color={colors[i % colors.length]} size={0.9 * tw} opacity={0.75} />;
					})
				: null}
		</group>
	);
};

const FLAG_COLORS = ['#EF476F', '#FFD166', '#06D6A0', '#118AB2', '#B57BFF'];

/** Party bunting: triangular pennants on a rope, fluttering in the wind. */
export const Bunting: React.FC<{a: V3; b: V3; t: number; n?: number; sag?: number; colors?: string[]}> = ({a, b, t, n = 14, sag = 0.9, colors = FLAG_COLORS}) => {
	const pts = useMemo(() => catenary(a, b, n, sag), [a, b, n, sag]);
	const tri = useMemo(() => {
		const g = new THREE.BufferGeometry();
		g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.32, 0, 0, 0.32, 0, 0, 0, -0.62, 0]), 3));
		g.computeVertexNormals();
		return g;
	}, []);
	const dir = Math.atan2(b[2] - a[2], b[0] - a[0]);
	return (
		<group>
			{pts.map((p, i) => (
				<mesh key={i} geometry={tri} position={p} rotation={[Math.sin(t * 3.1 + i * 0.9) * 0.35, -dir, 0]}>
					<meshStandardMaterial color={colors[i % colors.length]} side={THREE.DoubleSide} roughness={0.8} />
				</mesh>
			))}
		</group>
	);
};

/** Market stall with a striped awning and produce crates. */
export const Stall: React.FC<{position: V3; rotY?: number; stripe?: string; seed?: number}> = ({position, rotY = 0, stripe = '#EF476F', seed = 1}) => {
	const r = seeded(seed + 77);
	const fruit = ['#FF4D4D', '#FFB13B', '#7ED957', '#FFE14D'];
	return (
		<group position={position} rotation={[0, rotY, 0]}>
			<Box size={[3.6, 1.1, 1.5]} color="#A9713F" position={[0, 0.55, 0]} r={0.05} />
			{[-1.65, 1.65].map((x, i) => (
				<Box key={i} size={[0.14, 3.2, 0.14]} color="#7A4B2A" position={[x, 1.6, -0.6]} r={0.03} />
			))}
			{Array.from({length: 6}, (_, i) => (
				<Box key={i} size={[0.62, 0.12, 2.0]} color={i % 2 ? '#FFFFFF' : stripe} position={[-1.55 + i * 0.62, 3.15, 0.1]} rotation={[0.28, 0, 0]} r={0.03} />
			))}
			{Array.from({length: 3}, (_, i) => (
				<group key={i} position={[-1.1 + i * 1.1, 1.2, 0.1]}>
					<Box size={[0.9, 0.3, 0.9]} color="#C89B62" r={0.04} />
					{Array.from({length: 4}, (_, k) => (
						<Box key={k} size={[0.26, 0.26, 0.26]} color={fruit[Math.floor(r() * fruit.length)]} position={[-0.2 + (k % 2) * 0.4, 0.26, -0.2 + Math.floor(k / 2) * 0.4]} r={0.12} />
					))}
				</group>
			))}
		</group>
	);
};

/** Floating balloon cluster (gently bobbing). */
export const Balloons: React.FC<{position: V3; t: number; colors?: string[]; seed?: number; height?: number}> = ({
	position,
	t,
	colors = ['#EF476F', '#FFD166', '#06D6A0', '#118AB2', '#B57BFF'],
	seed = 1,
	height = 3.2,
}) => {
	const rnd = useMemo(() => {
		const r = seeded(seed + 900);
		return colors.map(() => [(r() - 0.5) * 1.1, r() * 0.7, (r() - 0.5) * 0.8, r() * 6.28]);
	}, [colors, seed]);
	return (
		<group position={position}>
			{rnd.map((q, i) => {
				const x = q[0] + Math.sin(t * 1.1 + q[3]) * 0.08;
				const y = height + q[1] + Math.sin(t * 1.6 + q[3]) * 0.1;
				const z = q[2];
				const len = Math.hypot(x, y, z);
				return (
					<group key={i}>
						<mesh position={[x, y, z]} scale={[0.5, 0.6, 0.5]} castShadow>
							<sphereGeometry args={[1, 16, 12]} />
							<meshStandardMaterial color={colors[i % colors.length]} roughness={0.35} />
						</mesh>
						<mesh position={[x / 2, (y - 0.6) / 2, z / 2]} rotation={[Math.atan2(z, y), 0, -Math.atan2(x, y)]}>
							<boxGeometry args={[0.02, len - 0.6, 0.02]} />
							<meshBasicMaterial color="#EDEDED" />
						</mesh>
					</group>
				);
			})}
		</group>
	);
};

/** Wooden power poles with drooping wires (suburban depth cue). */
export const PowerLine: React.FC<{xs: number[]; z: number}> = ({xs, z}) => {
	const segs = useMemo<Inst[]>(() => {
		const out: Inst[] = [];
		for (let i = 0; i < xs.length - 1; i++) {
			for (const dz of [-0.6, 0.6]) {
				const pts = catenary([xs[i], 7.6, z + dz], [xs[i + 1], 7.6, z + dz], 10, 0.8);
				pts.slice(0, -1).forEach((p, k) => {
					const q = pts[k + 1];
					const dx = q[0] - p[0];
					const dy = q[1] - p[1];
					out.push({p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, p[2]], s: [Math.hypot(dx, dy), 0.04, 0.04], c: '#2B2F38', rz: Math.atan2(dy, dx)});
				});
			}
		}
		return out;
	}, [xs, z]);
	return (
		<group>
			{xs.map((x, i) => (
				<group key={i} position={[x, 0, z]}>
					<Box size={[0.3, 8, 0.3]} color="#7A5A3C" position={[0, 4, 0]} r={0.05} />
					<Box size={[0.16, 0.16, 1.8]} color="#6B4E33" position={[0, 7.6, 0]} r={0.03} />
				</group>
			))}
			<Instanced items={segs} kind="box" />
		</group>
	);
};

/** City block facade with a grid of lit / dark windows (one instanced draw for all windows). */
export const Building: React.FC<{position: V3; size: V3; color: string; lighting: Lighting; seed: number; awning?: string; sign?: string}> = ({
	position,
	size,
	color,
	lighting,
	seed,
	awning,
	sign,
}) => {
	const [w, h, d] = size;
	const dark = isDark(lighting);
	const wins = useMemo(() => {
		const r = seeded(seed);
		const lit: Inst[] = [];
		const off: Inst[] = [];
		const cols = Math.max(2, Math.floor(w / 1.6));
		const rows = Math.max(1, Math.floor((h - 3.4) / 1.9));
		for (let i = 0; i < cols; i++)
			for (let j = 0; j < rows; j++) {
				const x = -w / 2 + (i + 0.5) * (w / cols);
				const y = 3.8 + j * 1.9;
				const on = r() < (dark ? 0.55 : 0.0);
				(on ? lit : off).push({p: [x, y, d / 2 + 0.03], s: [0.85, 1.1, 0.08], c: on ? (r() < 0.8 ? '#FFD977' : '#BFE3FF') : dark ? '#2C3445' : '#9ED4F5'});
			}
		return {lit, off};
	}, [w, h, d, seed, dark]);
	return (
		<group position={position}>
			<Box size={[w, h, d]} color={color} position={[0, h / 2, 0]} r={0.08} texture={seed % 2 ? 'brick' : 'concrete'} />
			<Box size={[w + 0.3, 0.35, d + 0.3]} color={mix(color, '#000000', 0.25)} position={[0, h + 0.17, 0]} r={0.05} />
			<Instanced items={wins.off} kind="box" />
			{wins.lit.length ? <Instanced items={wins.lit} kind="box" unlit /> : null}
			{/* shopfront */}
			<Box size={[w * 0.8, 2.3, 0.1]} color={dark ? '#FFE2A8' : '#BFE3F7'} emissive={dark ? '#FFC870' : '#000000'} emissiveIntensity={dark ? 1.1 : 0} position={[0, 1.4, d / 2 + 0.05]} r={0.03} cast={false} />
			{awning ? (
				<>
					{Array.from({length: Math.floor(w * 0.8 / 0.6)}, (_, i) => (
						<Box key={i} size={[0.6, 0.1, 1.4]} color={i % 2 ? '#FFFFFF' : awning} position={[-w * 0.4 + 0.3 + i * 0.6, 2.95, d / 2 + 0.6]} rotation={[0.3, 0, 0]} r={0.02} />
					))}
				</>
			) : null}
			{sign ? (
				<>
					<Box size={[w * 0.5, 0.7, 0.12]} color={sign} emissive={sign} emissiveIntensity={dark ? 2.2 : 0.3} position={[0, 3.55, d / 2 + 0.08]} r={0.15} cast={false} />
					{dark ? <Glow position={[0, 3.55, d / 2 + 0.4]} color={sign} size={w * 0.8} opacity={0.5} /> : null}
				</>
			) : null}
		</group>
	);
};

/** Halo for a street lamp head at night. */
export const LampGlow: React.FC<{position: V3; lighting: Lighting; t?: number}> = ({position, lighting, t = 0}) =>
	isDark(lighting) || lighting === 'golden' ? (
		<>
			<Glow position={[position[0] + 0.62, position[1] + 3.95, position[2]]} color="#FFD36B" size={lighting === 'golden' ? 1.6 : 3.2 + Math.sin(t * 7) * 0.05} opacity={0.8} />
			{isDark(lighting) ? (
				<mesh position={[position[0] + 0.62, 0.03, position[2]]} rotation={[-Math.PI / 2, 0, 0]}>
					<circleGeometry args={[2.6, 24]} />
					<meshBasicMaterial color="#FFD36B" transparent opacity={0.16} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
				</mesh>
			) : null}
		</>
	) : null;
