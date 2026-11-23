import React, {useMemo} from 'react';
import type {Lighting} from '../types/storyboard';
import {surfaceTexture} from './surfaces';
import {seeded} from '../types/storyboard';
import {Box, PALETTES} from './common';
import {Fire} from './Elemental';
import {Bench, Ground, House, Lamp, Tree} from './Environments';
import {Environment} from './Environments';
import {Backdrop, Balloons, Building, Bunting, Bush, Car, GrassField, Glow, Stall, StringLights, isDark, type V3} from './Scenery';

/**
 * Scene kit: a story can describe its OWN sets (storyboard.sets[name]) instead of reusing a template.
 * A set = optional base set + ground + backdrop + a list of elements. Elements are high-level
 * building blocks (house, road, river, pool, water tower, bridge, campfire, playground...) or
 * freeform primitives / groups, so anything the story needs can be built (a lighthouse, a rocket,
 * a throne room). Coordinates: actors stand near the set's `stage` point (default 0,0) facing +z;
 * the camera looks toward -z, so put backdrop pieces at z < stage - 3.
 */

export type SetElement = {
	kind: string;
	at?: number[];
	to?: number[];
	rot?: number;
	scale?: number;
	size?: number[];
	color?: string;
	color2?: string;
	count?: number;
	seed?: number;
	height?: number;
	width?: number;
	radius?: number;
	text?: string;
	parts?: SetElement[];
	lit?: boolean;
	/** planner-only: actors may stand in/on it (not an obstacle) */
	walkable?: boolean;
	/** surface texture: brick stone planks wood shingles siding cobble tiles plaster metal concrete grass dirt sand snow asphalt carpet */
	texture?: string;
	/** story: "breakOn": "<word>" (the planner resolves it to breakAt, absolute seconds): from then on the piece
	 * gives way: pieces go one after another, drop to the water line, tilt and drift off with the current (+x) */
	breakOn?: string;
	breakAt?: number;
	/** 'drift' (default: drop to the water line and float off) or 'sink' (slide down and sink into the ground — earth sliding off a waking giant) */
	breakMode?: 'drift' | 'sink';
	/** gates / doors: swing open on a word ("swingOn", resolved to swingAt) by `swing` radians about the `hinge` edge; slam shut on "closeOn" */
	swingOn?: string;
	swingAt?: number;
	closeOn?: string;
	closeAt?: number;
	swing?: number;
	hinge?: 'left' | 'right';
	/** seconds the close takes (default 0.22: a slam); a long close creaks shut and lands on its last frame */
	closeTime?: number;
	/** [x, z] pivot shared by every part of one gate leaf (planks + studs + bars swing together); default: this piece's own hinge edge */
	hingeAt?: [number, number];
};
export type SetSpec = {
	base?: string;
	ground?: {color?: string; type?: string; size?: number};
	backdrop?: boolean;
	grass?: boolean;
	interior?: boolean;
	sky?: 'default' | 'none';
	fog?: {color?: string; near?: number; far?: number};
	bg?: string;
	floor?: number;
	/** planner-only: where the actors stand [x, z], and the walkable box (characters never leave it) */
	stage?: number[];
	bounds?: {x?: number[]; z?: number[]};
	elements?: SetElement[];
};

const GROUND_SURFACE: Record<string, string> = {grass: 'grass', sand: 'sand', stone: 'cobble', wood: 'planks', snow: 'snow', asphalt: 'asphalt', tiles: 'tiles', dirt: 'dirt', water: 'water'};
const GROUND: Record<string, string> = {
	grass: '#6CC24A', sand: '#F2DCA0', stone: '#B9B2A4', wood: '#B88A5A', snow: '#F4F8FC', asphalt: '#3A3F4A', tiles: '#E9DCC0', dirt: '#9C7A50', water: '#3FA2D8',
};
const xz = (a?: number[]): V3 => (!a ? [0, 0, 0] : a.length === 2 ? [a[0], 0, a[1]] : [a[0], a[1], a[2]]);

/** Freeform primitive (box / cylinder / cone / sphere) so anything can be modelled. */
const Prim: React.FC<{e: SetElement}> = ({e}) => {
	const rr = e.radius ?? 0.5;
	const s = e.size ?? (e.kind === 'box' ? [1, e.height ?? 1, 1] : [rr * 2, e.kind === 'sphere' ? rr * 2 : (e.height ?? 1), rr * 2]);
	const p = xz(e.at);
	const col = e.color ?? '#CCCCCC';
	const tex = e.texture && e.kind !== 'box' ? surfaceTexture(e.texture, col, 3, 2) : null;
	const mat = <meshStandardMaterial color={tex ? '#FFFFFF' : col} map={tex ?? undefined} roughness={0.6} emissive={e.lit ? col : '#000000'} emissiveIntensity={e.lit ? 0.8 : 0} />;
	const rot: [number, number, number] = [0, e.rot ?? 0, 0];
	if (e.kind === 'box') return <Box size={[s[0], s[1], s[2]]} color={col} position={[p[0], p[1] + s[1] / 2, p[2]]} rotation={rot} r={Math.min(0.15, Math.min(...s) * 0.1)} emissive={e.lit ? col : undefined} emissiveIntensity={e.lit ? 0.8 : 0} texture={e.texture} />;
	if (e.kind === 'cylinder')
		return (
			<mesh position={[p[0], p[1] + s[1] / 2, p[2]]} rotation={rot} castShadow receiveShadow>
				<cylinderGeometry args={[s[0] / 2, (s[2] ?? s[0]) / 2, s[1], 20]} />
				{mat}
			</mesh>
		);
	if (e.kind === 'cone')
		return (
			<mesh position={[p[0], p[1] + s[1] / 2, p[2]]} rotation={rot} castShadow>
				<coneGeometry args={[s[0] / 2, s[1], 16]} />
				{mat}
			</mesh>
		);
	return (
		<mesh position={[p[0], p[1] + s[1] / 2, p[2]]} scale={[s[0] / 2, s[1] / 2, (s[2] ?? s[0]) / 2]} castShadow>
			<sphereGeometry args={[1, 18, 12]} />
			{mat}
		</mesh>
	);
};

const between = (a: V3, b: V3) => {
	const dx = b[0] - a[0];
	const dz = b[2] - a[2];
	return {len: Math.hypot(dx, dz), ang: Math.atan2(dx, dz), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] as V3};
};

const Element: React.FC<{e: SetElement; t: number; lighting: Lighting; i: number}> = ({e, t, lighting, i}) => {
	const p = xz(e.at);
	const sc = e.scale ?? 1;
	const rot = e.rot ?? 0;
	const seed = e.seed ?? i * 17 + 3;
	const dark = isDark(lighting);
	switch (e.kind) {
		case 'box':
		case 'cylinder':
		case 'cone':
		case 'sphere':
			return <Prim e={e} />;
		case 'group':
			return (
				<group position={p} rotation={[0, rot, 0]} scale={sc}>
					{(e.parts ?? []).map((q, k) => (
						<Element key={k} e={q} t={t} lighting={lighting} i={i * 31 + k} />
					))}
				</group>
			);
		case 'house':
			return <House position={p} rotY={rot} seed={seed} lighting={lighting} scale={sc * 1.3} lightsOff={e.lit === false} />;
		case 'house_row':
		case 'tree_row':
		case 'lamp_row':
		case 'fence': {
			const a = xz(e.at);
			const b = xz(e.to ?? [a[0] + 20, a[2]]);
			const n = e.count ?? (e.kind === 'fence' ? Math.max(2, Math.round(between(a, b).len / 1.5)) : 5);
			const {ang, len} = between(a, b);
			return (
				<group>
					{Array.from({length: n}, (_, k) => {
						const u = n === 1 ? 0.5 : k / (n - 1);
						const q: V3 = [a[0] + (b[0] - a[0]) * u, 0, a[2] + (b[2] - a[2]) * u];
						if (e.kind === 'house_row') return <House key={k} position={q} rotY={rot} seed={seed + k} lighting={lighting} scale={sc * 1.3} lightsOff={e.lit === false} />;
						if (e.kind === 'tree_row') return <Tree key={k} position={q} seed={seed + k} scale={sc * 1.3} lighting={lighting} t={t} />;
						if (e.kind === 'lamp_row') return <Lamp key={k} position={q} lighting={lighting} t={t} />;
						return <Box key={k} size={[0.2, 1.0 * sc, 0.12]} color={e.color ?? '#FFFFFF'} position={[q[0], 0.5 * sc, q[2]]} rotation={[0, ang + Math.PI / 2, 0]} r={0.03} />;
					})}
					{e.kind === 'fence' ? (
						<Box size={[0.08, 0.12, len]} color={e.color ?? '#FFFFFF'} position={[(a[0] + b[0]) / 2, 0.7 * sc, (a[2] + b[2]) / 2]} rotation={[0, ang, 0]} r={0.02} />
					) : null}
				</group>
			);
		}
		case 'tree':
			return <Tree position={p} seed={seed} scale={sc * 1.3} lighting={lighting} t={t} />;
		case 'forest': {
			const r = seeded(seed);
			const R = e.radius ?? 12;
			return (
				<group>
					{Array.from({length: e.count ?? 18}, (_, k) => {
						const a = r() * Math.PI * 2;
						const d = Math.sqrt(r()) * R;
						return <Tree key={k} position={[p[0] + Math.cos(a) * d, 0, p[2] + Math.sin(a) * d]} seed={seed + k} scale={(1.1 + r() * 0.8) * sc} lighting={lighting} t={t} />;
					})}
				</group>
			);
		}
		case 'bush':
			return <Bush position={p} lighting={lighting} scale={sc} seed={seed} />;
		case 'lamp':
			return <Lamp position={p} lighting={lighting} t={t} />;
		case 'bench':
			return <Bench position={p} rotY={rot} />;
		case 'wall': {
			const a = xz(e.at);
			const b = xz(e.to ?? [a[0] + 10, a[2]]);
			const {len, ang, mid} = between(a, b);
			const h = e.height ?? 3;
			return <Box size={[e.width ?? 0.5, h, len]} color={e.color ?? '#D9D2C3'} position={[mid[0], h / 2, mid[2]]} rotation={[0, ang, 0]} r={0.03} texture={e.texture ?? 'plaster'} />;
		}
		case 'road':
		case 'path': {
			const a = xz(e.at);
			const b = xz(e.to ?? [a[0] + 40, a[2]]);
			const {len, ang, mid} = between(a, b);
			const w = e.width ?? (e.kind === 'road' ? 8 : 2.2);
			return (
				<group>
					<Box size={[w, 0.08, len]} color={e.color ?? (e.kind === 'road' ? '#3A3F4A' : '#CFC6B4')} position={[mid[0], 0.02, mid[2]]} rotation={[0, ang, 0]} r={0.01} cast={false} texture={e.texture ?? (e.kind === 'road' ? 'asphalt' : 'cobble')} />
					{e.kind === 'road'
						? Array.from({length: Math.floor(len / 6)}, (_, k) => {
								const u = (k + 0.5) / Math.floor(len / 6);
								return <Box key={k} size={[0.22, 0.02, 2.2]} color="#F4E285" position={[a[0] + (b[0] - a[0]) * u, 0.07, a[2] + (b[2] - a[2]) * u]} rotation={[0, ang, 0]} r={0.01} cast={false} />;
							})
						: null}
				</group>
			);
		}
		case 'water':
		case 'pond':
		case 'river': {
			const s = e.size ?? [e.radius ? e.radius * 2 : 10, 0, e.radius ? e.radius * 2 : 10];
			const col = e.color ?? (dark ? '#1D3F6E' : '#3FA8D8');
			const k = (t * 0.4) % 1;
			return (
				<group position={p} rotation={[0, rot, 0]}>
					{e.kind === 'pond' || e.radius ? (
						<mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
							<circleGeometry args={[e.radius ?? s[0] / 2, 40]} />
							<meshStandardMaterial color={col} roughness={0.12} metalness={0.25} emissive={col} emissiveIntensity={0.12} />
						</mesh>
					) : (
						<Box size={[s[0], 0.06, s[2]]} color={col} position={[0, 0.03, 0]} r={0.02} cast={false} roughness={0.25} texture="water" tile={4} />
					)}
					<mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
						<ringGeometry args={[0.4 + k * 2.5, 0.5 + k * 2.5, 36]} />
						<meshBasicMaterial color="#FFFFFF" transparent opacity={0.3 * (1 - k)} depthWrite={false} />
					</mesh>
				</group>
			);
		}
		case 'pool': {
			const s = e.size ?? [8, 0, 5];
			return (
				<group position={p} rotation={[0, rot, 0]}>
					<Box size={[s[0] + 1, 0.3, s[2] + 1]} color="#E8E3D9" position={[0, 0.15, 0]} r={0.05} />
					<Box size={[s[0], 0.32, s[2]]} color="#4FC3F7" emissive="#29B6F6" emissiveIntensity={0.25} position={[0, 0.17, 0]} r={0.02} roughness={0.08} />
					{[0, 1].map((k) => (
						<Box key={k} size={[0.08, 1.2, 0.08]} color="#C0C8D0" position={[s[0] / 2 - 0.4, 0.6, -0.4 + k * 0.8]} r={0.02} />
					))}
				</group>
			);
		}
		case 'water_tower': {
			// a REAL water tower: on its own fenced lot, legs on the ground, ladder, platform, tank
			const h = 7 * sc;
			return (
				<group position={p} rotation={[0, rot, 0]}>
					<Box size={[11, 0.06, 11]} color="#9C8F70" position={[0, 0.02, 0]} r={0.02} cast={false} />
					{[[-3, -3], [3, -3], [-3, 3], [3, 3]].map(([x, z], k) => (
						<Box key={k} size={[0.5, h, 0.5]} color="#8B95A5" position={[x, h / 2, z]} r={0.06} />
					))}
					<mesh position={[0, h - 0.15, 0]}>
						<cylinderGeometry args={[5.4, 5.4, 0.3, 28]} />
						<meshStandardMaterial color="#8E6B4A" roughness={0.9} />
					</mesh>
					<mesh position={[0, h + 2.6, -1.2]} castShadow>
						<cylinderGeometry args={[3, 3, 5.2, 24]} />
						<meshStandardMaterial color={e.color ?? (dark ? '#7C8AA0' : '#C9D3DE')} roughness={0.55} />
					</mesh>
					<mesh position={[0, h + 6.2, -1.2]} castShadow>
						<coneGeometry args={[3.4, 2, 24]} />
						<meshStandardMaterial color={e.color2 ?? '#B5463A'} />
					</mesh>
					{Array.from({length: 11}, (_, k) => (
						<Box key={k} size={[0.7, 0.08, 0.08]} color="#5A6372" position={[4.95, 0.5 + k * 0.62 * sc, 2.6]} r={0.02} />
					))}
					{Array.from({length: 4}, (_, k) => {
						const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
						return <Box key={`f${k}`} size={[0.12, 1.4, 11]} color="#7A7F8C" position={[Math.cos(a) * 5.5, 0.7, Math.sin(a) * 5.5]} rotation={[0, a, 0]} r={0.02} />;
					})}
				</group>
			);
		}
		case 'bridge': {
			const a = xz(e.at);
			const b = xz(e.to ?? [a[0] + 12, a[2]]);
			const {len, ang, mid} = between(a, b);
			const hgt = e.height ?? 1.5;
			return (
				<group position={[mid[0], 0, mid[2]]} rotation={[0, ang, 0]}>
					<Box size={[e.width ?? 3, 0.3, len]} color={e.color ?? '#9A6B43'} position={[0, hgt, 0]} r={0.05} />
					{[-1, 1].map((sd) => (
						<Box key={sd} size={[0.12, 0.9, len]} color="#7A4B2A" position={[sd * ((e.width ?? 3) / 2), hgt + 0.6, 0]} r={0.03} />
					))}
					{[-len / 2 + 0.5, len / 2 - 0.5].map((z, k) => (
						<Box key={k} size={[0.4, hgt, 0.4]} color="#7A4B2A" position={[0, hgt / 2, z]} r={0.05} />
					))}
				</group>
			);
		}
		case 'platform': {
			const s = e.size ?? [8, e.height ?? 2, 6];
			return (
				<group position={p} rotation={[0, rot, 0]}>
					<Box size={[s[0], s[1], s[2]]} color={e.color ?? '#8E6B4A'} position={[0, s[1] / 2, 0]} r={0.05} />
					{e.lit ? <StringLights segments={[[[-s[0] / 2, s[1] + 1.4, -s[2] / 2], [s[0] / 2, s[1] + 1.4, -s[2] / 2]]]} lighting={lighting} t={t} force /> : null}
				</group>
			);
		}
		case 'building':
			return <Building position={p} size={(e.size as V3) ?? [9, 12, 6]} color={e.color ?? '#3F4656'} lighting={lighting} seed={seed} awning={e.color2} sign={e.lit ? e.color2 ?? '#FF5CA8' : undefined} />;
		case 'car':
			return <Car position={p} rotY={rot} color={e.color ?? '#C83C3C'} lighting={lighting} />;
		case 'stall':
			return <Stall position={p} rotY={rot} stripe={e.color ?? '#EF476F'} seed={seed} />;
		case 'balloons':
			return <Balloons position={p} t={t} seed={seed} />;
		case 'bunting':
			return <Bunting a={xz(e.at).map((v, k) => (k === 1 ? e.height ?? 5 : v)) as V3} b={xz(e.to ?? [10, 0]).map((v, k) => (k === 1 ? e.height ?? 5 : v)) as V3} t={t} />;
		case 'campfire':
			return (
				<group position={p}>
					{Array.from({length: 6}, (_, k) => (
						<Box key={k} size={[0.3, 0.3, 0.3]} color="#7D8894" position={[Math.cos(k) * 0.7, 0.15, Math.sin(k) * 0.7]} r={0.1} />
					))}
					<Box size={[1.2, 0.18, 0.2]} color="#6E4A2E" position={[0, 0.15, 0]} rotation={[0, 0.6, 0]} r={0.06} />
					<Fire position={[0, 0.1, 0]} size={0.9 * sc} t={t} seed={seed} />
				</group>
			);
		case 'tent':
			return (
				<mesh position={[p[0], 1.1 * sc, p[2]]} rotation={[0, rot + Math.PI / 4, 0]} castShadow>
					<coneGeometry args={[1.8 * sc, 2.2 * sc, 4]} />
					<meshStandardMaterial color={e.color ?? '#E07A2E'} flatShading />
				</mesh>
			);
		case 'rock':
			return <Box size={[1.6 * sc, 1.2 * sc, 1.4 * sc]} color={e.color ?? '#8B8F98'} position={[p[0], 0.6 * sc, p[2]]} rotation={[0, rot, 0]} r={0.4 * sc} />;
		case 'mountain': {
			// a real mountain: rocky main peak + a side ridge, a grassy skirt (color2), a snow cap on tall peaks
			const h = e.height ?? 30;
			const r = e.radius ?? 25;
			const rock = e.color ?? '#7C8494';
			const skirt = e.color2 ?? '#5E9A4E';
			const snow = h >= 34;
			const rt = surfaceTexture('stone', rock, 4, 3);
			const gt = surfaceTexture('grass', skirt, 6, 2);
			const sk = (seed % 7) / 7;
			return (
				<group position={[p[0], -2, p[2]]} rotation={[0, sk * 3, 0]}>
					<mesh position={[0, h / 2, 0]}>
						<coneGeometry args={[r, h, 9]} />
						<meshStandardMaterial color={rt ? '#FFFFFF' : rock} map={rt ?? undefined} flatShading roughness={0.95} />
					</mesh>
					<mesh position={[r * 0.45, h * 0.33, r * 0.2]}>
						<coneGeometry args={[r * 0.62, h * 0.66, 8]} />
						<meshStandardMaterial color={rt ? '#E8E8E8' : rock} map={rt ?? undefined} flatShading roughness={0.95} />
					</mesh>
					<mesh position={[0, h * 0.12, 0]}>
						<coneGeometry args={[r * 1.18, h * 0.24, 12]} />
						<meshStandardMaterial color={gt ? '#FFFFFF' : skirt} map={gt ?? undefined} flatShading roughness={1} />
					</mesh>
					{snow ? (
						<mesh position={[0, h * 0.86, 0]}>
							<coneGeometry args={[r * 0.3, h * 0.28, 9]} />
							<meshStandardMaterial color="#F4F8FC" flatShading roughness={0.7} />
						</mesh>
					) : null}
				</group>
			);
		}
		case 'playground':
			return (
				<group position={p} rotation={[0, rot, 0]}>
					<Box size={[0.2, 3, 0.2]} color="#E03A3A" position={[-1.5, 1.5, 0]} r={0.04} />
					<Box size={[0.2, 3, 0.2]} color="#E03A3A" position={[1.5, 1.5, 0]} r={0.04} />
					<Box size={[3.2, 0.2, 0.2]} color="#E03A3A" position={[0, 3, 0]} r={0.04} />
					<group position={[0, 3, 0]} rotation={[Math.sin(t * 1.6 + seed) * 0.35, 0, 0]}>
						<Box size={[0.04, 2, 0.04]} color="#DDDDDD" position={[-0.3, -1, 0]} r={0.01} />
						<Box size={[0.04, 2, 0.04]} color="#DDDDDD" position={[0.3, -1, 0]} r={0.01} />
						<Box size={[0.8, 0.08, 0.4]} color="#FFD23F" position={[0, -2, 0]} r={0.02} />
					</group>
					<Box size={[1.2, 2.4, 1.2]} color="#3D7DD8" position={[4, 1.2, 0]} r={0.08} />
					<Box size={[0.9, 0.12, 3.6]} color="#FFD23F" position={[4, 1.2, 2.2]} rotation={[0.6, 0, 0]} r={0.04} />
				</group>
			);
		case 'statue':
			return (
				<group position={p} rotation={[0, rot, 0]}>
					<Box size={[2, 1.6, 2]} color="#B9B2A4" position={[0, 0.8, 0]} r={0.05} />
					<Box size={[1.0, 2.4, 0.6]} color={e.color ?? '#C9D3DE'} position={[0, 2.8, 0]} r={0.1} />
					<Box size={[0.7, 0.7, 0.7]} color={e.color ?? '#C9D3DE'} position={[0, 4.4, 0]} r={0.25} />
				</group>
			);
		case 'flag':
			return (
				<group position={p}>
					<Box size={[0.12, 6, 0.12]} color="#9AA3B0" position={[0, 3, 0]} r={0.03} />
					<Box size={[1.8, 1.1, 0.05]} color={e.color ?? '#EF476F'} position={[0.95, 5.3, 0]} rotation={[0, Math.sin(t * 3 + seed) * 0.25, 0]} r={0.02} />
				</group>
			);
		case 'string_lights': {
			const a = xz(e.at);
			const b = xz(e.to ?? [a[0] + 10, a[2]]);
			const hh = e.height ?? 4;
			return <StringLights segments={[[[a[0], hh, a[2]], [b[0], hh, b[2]]]]} lighting={lighting} t={t} force />;
		}
		case 'glow':
			return <Glow position={[p[0], p[1] || 2, p[2]]} color={e.color ?? '#FFD36B'} size={e.radius ?? 3} opacity={0.6} />;
		case 'light':
			return <pointLight position={[p[0], p[1] || 4, p[2]]} color={e.color ?? '#FFE2B0'} intensity={(e.scale ?? 1) * 20} distance={e.radius ?? 18} decay={1.6} />;
		case 'grass':
			return <GrassField lighting={lighting} seed={seed} count={e.count ?? 200} x={[p[0] - (e.radius ?? 15), p[0] + (e.radius ?? 15)]} z={[p[2] - (e.radius ?? 15), p[2] + (e.radius ?? 15)]} />;
		case 'sign':
			return (
				<group position={p} rotation={[0, rot, 0]}>
					<Box size={[0.15, 2.2, 0.15]} color="#7A4B2A" position={[-1, 1.1, 0]} r={0.03} />
					<Box size={[0.15, 2.2, 0.15]} color="#7A4B2A" position={[1, 1.1, 0]} r={0.03} />
					<Box size={[2.6, 1.0, 0.12]} color={e.color ?? '#FFFFFF'} position={[0, 2.1, 0]} r={0.04} />
				</group>
			);
	}
	return null;
};

export const CustomSet: React.FC<{spec: SetSpec; t: number; lighting: Lighting}> = ({spec, t, lighting}) => {
	const P = PALETTES[lighting];
	const gcol = spec.ground?.color ?? (spec.ground?.type ? GROUND[spec.ground.type] : P.grass);
	const els = useMemo(() => spec.elements ?? [], [spec]);
	return (
		<group>
			{spec.base ? <Environment env={spec.base as never} lighting={lighting} t={t} /> : <Ground color={gcol} size={spec.ground?.size ?? 320} surface={GROUND_SURFACE[spec.ground?.type ?? 'grass'] ?? 'ground'} />}
			{!spec.base && spec.backdrop !== false && !spec.interior ? <Backdrop lighting={lighting} seed={7} /> : null}
			{!spec.base && spec.grass && (spec.ground?.type ?? 'grass') === 'grass' ? <GrassField lighting={lighting} seed={5} count={300} x={[-35, 35]} z={[-35, 20]} /> : null}
			{els.map((e, i) => {
				if (e.swingAt !== undefined) {
					// hinge at one edge of the piece (in its own rotation), swing open / slam shut about it
					const w = (e.size ?? [1])[0] / 2;
					const sgn = e.hinge === 'right' ? 1 : -1;
					const at0 = e.at ?? [0, 0];
					const cx = at0[0] ?? 0;
					const cz = at0[at0.length - 1] ?? 0;
					const r0 = e.rot ?? 0;
					const hx = e.hingeAt ? e.hingeAt[0] : cx + sgn * w * Math.cos(r0);
					const hz = e.hingeAt ? e.hingeAt[1] : cz - sgn * w * Math.sin(r0);
					const ez = (k: number) => {
						const x = Math.max(0, Math.min(1, k));
						return x * x * (3 - 2 * x);
					};
					const open = ez((t - e.swingAt) / 1.6);
					const shut = e.closeAt !== undefined ? Math.min(1, Math.max(0, (t - e.closeAt) / (e.closeTime ?? 0.22))) ** 2 : 0;
					const ang = (e.swing ?? 1.3) * Math.max(0, open - shut);
					return (
						<group key={i} position={[hx, 0, hz]} rotation={[0, ang, 0]}>
							<group position={[-hx, 0, -hz]}>
								<Element e={e} t={t} lighting={lighting} i={i} />
							</group>
						</group>
					);
				}
				if (e.breakAt === undefined || t < e.breakAt) return <Element key={i} e={e} t={t} lighting={lighting} i={i} />;
				// breaking away: pivot about the piece itself, drop to the water line, tilt, drift downstream
				const h = Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1;
				const k = Math.max(0, t - e.breakAt - h * 0.3);
				if (k > 7) return null;
				const at = e.at ?? [0, 0];
				const px = at[0] ?? 0;
				const pz = at[at.length - 1] ?? 0;
				const py = at.length === 3 ? at[1] : 0;
				if (e.breakMode === 'sink') {
					// earth sliding off: tilt away, slide down and sink below the ground
					const kk = Math.min(1, k / 1.4);
					const sl = kk * kk;
					return (
						<group key={i} position={[px + Math.sin(i * 1.7) * sl * 2.2, py - sl * ((e.size?.[1] ?? 6) + Math.max(0, py) + 2), pz + Math.cos(i * 1.3) * sl * 1.6]} rotation={[Math.sin(i) * 0.6 * sl, 0, Math.cos(i) * 0.6 * sl]}>
							<group position={[-px, -py, -pz]}>
								<Element e={e} t={t} lighting={lighting} i={i} />
							</group>
						</group>
					);
				}
				const drop = Math.min(1, k * 2.4);
				const jolt = k < 0.15 ? Math.sin(k * 120) * 0.04 : 0;
				return (
					<group key={i} position={[px + k * (1.3 + h * 0.9) + jolt, py - drop * (py + 0.42) + Math.sin(k * 3 + i) * 0.05 * drop, pz + Math.sin(k * 0.8 + i) * 0.4 * drop]}
						rotation={[(h - 0.5) * 1.1 * drop, (h - 0.3) * 1.4 * drop * Math.min(1, k * 0.4), Math.sin(k * 1.7 + i) * 0.35 * drop]}>
						<group position={[-px, -py, -pz]}>
							<Element e={e} t={t} lighting={lighting} i={i} />
						</group>
					</group>
				);
			})}
		</group>
	);
};

