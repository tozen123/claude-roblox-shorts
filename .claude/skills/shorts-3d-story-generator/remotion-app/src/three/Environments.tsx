import React, {useMemo} from 'react';
import {TILE, surfaceTexture} from './surfaces';
import * as THREE from 'three';
import type {EnvName, Lighting} from '../types/storyboard';
import {seeded} from '../types/storyboard';
import {Box, PALETTES} from './common';
import {
	Backdrop,
	Balloons,
	Building,
	Bunting,
	Bush,
	Car,
	Glow,
	GrassField,
	Instanced,
	LampGlow,
	PowerLine,
	Stall,
	StringLights,
	isDark,
	type Inst,
	type V3,
} from './Scenery';
import {beamTexture} from './textures';
import {ExtraEnvironment} from './Environments2';

/** Height of the walkable floor per environment (actors + camera are offset by this). */
export const ENV_FLOOR: Record<EnvName, number> = {
	classroom: 0,
	beach: 0,
	underwater: 0,
	forest: 0,
	cliff: 0.3,
	museum: 0,
	frozen_lake: 0,
	rooftop: 0,
	stage: 1.3,
	town_square: 0,
	suburban_street: 0,
	water_tower: 7,
	school_hallway: 0,
	park_tree: 0,
	storm_sky: 0,
	bedroom: 0,
};
/** floor height of a shot's set (custom sets carry their own) */
export const floorOf = (shot: {env: string; floor?: number}): number =>
	shot.floor ?? (ENV_FLOOR as Record<string, number>)[shot.env] ?? 0;
export const interiorOf = (shot: {env: string; interior?: boolean}): boolean =>
	shot.interior ?? (ENV_INTERIOR as Record<string, boolean>)[shot.env] ?? false;

export const ENV_INTERIOR: Record<EnvName, boolean> = {
	classroom: true,
	beach: false,
	underwater: false,
	forest: false,
	cliff: false,
	museum: true,
	frozen_lake: false,
	rooftop: false,
	stage: true,
	town_square: false,
	suburban_street: false,
	water_tower: false,
	school_hallway: true,
	park_tree: false,
	storm_sky: false,
	bedroom: true,
};

type EnvProps = {lighting: Lighting; t: number};

const HOUSE_COLORS = ['#F7C8A0', '#F2E3B3', '#BFE3F2', '#F5B7B1', '#C9E8B5', '#E8D3F0', '#FFE08A'];
const ROOF_COLORS = ['#C0503B', '#8E4A35', '#5C6F8F', '#A8452E', '#6B7F56'];

export const Ground: React.FC<{color: string; size?: number; surface?: string}> = ({color, size = 320, surface = 'ground'}) => {
	const map = surfaceTexture(surface, color, size / (TILE[surface] ?? 6), size / (TILE[surface] ?? 6));
	return (
		<mesh position={[0, -0.5, 0]} receiveShadow>
			<boxGeometry args={[size, 1, size]} />
			<meshStandardMaterial color={map ? '#FFFFFF' : color} map={map} roughness={1} />
		</mesh>
	);
};

export const House: React.FC<{
	position: [number, number, number];
	seed: number;
	lighting: Lighting;
	rotY?: number;
	scale?: number;
	detail?: boolean;
	/** a blackout: every window dark */
	lightsOff?: boolean;
}> = ({position, seed, lighting, rotY = 0, scale = 1, detail = true, lightsOff = false}) => {
	const r = seeded(seed);
	const w = 4.4 + r() * 1.6;
	const h = 3.2 + r() * 1.4;
	const d = 4.2 + r() * 1.0;
	const wall = HOUSE_COLORS[Math.floor(r() * HOUSE_COLORS.length)];
	const roof = ROOF_COLORS[Math.floor(r() * ROOF_COLORS.length)];
	const lit = isDark(lighting) || lighting === 'golden';
	const winOn = lit && r() > 0.25 && !lightsOff;
	const win = winOn ? '#FFD977' : lighting === 'day' ? '#9ED4F5' : '#3B4A6B';
	const shutter = ['#4A7BB7', '#3E8E5E', '#B5503B', '#6B5B95'][Math.floor(r() * 4)];
	return (
		<group position={position} rotation={[0, rotY, 0]} scale={scale}>
			<Box size={[w, h, d]} color={wall} position={[0, h / 2, 0]} r={0.1} texture={seed % 3 === 0 ? 'brick' : 'siding'} />
			<Box size={[w + 0.25, 0.3, d + 0.25]} color="#FFFFFF" position={[0, h, 0]} r={0.06} cast={false} />
			<mesh position={[0, h + 1.05, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
				<coneGeometry args={[Math.max(w, d) * 0.82, 2.1, 4]} />
				<meshStandardMaterial color="#FFFFFF" map={surfaceTexture('shingles', roof, 3, 1.5)} roughness={0.9} flatShading />
			</mesh>
			<Box size={[0.6, 1.3, 0.6]} color="#8A6F5C" position={[w * 0.25, h + 1.4, -0.4]} r={0.05} />
			<Box size={[0.9, 1.7, 0.12]} color="#7A4B2A" position={[-w * 0.2, 0.85, d / 2 + 0.03]} r={0.05} />
			{detail ? (
				<>
					<Box size={[1.5, 0.12, 0.7]} color="#D9D2C3" position={[-w * 0.2, 0.06, d / 2 + 0.4]} r={0.03} cast={false} />
					<Box size={[1.3, 0.1, 0.5]} color={roof} position={[-w * 0.2, 1.9, d / 2 + 0.25]} rotation={[0.35, 0, 0]} r={0.03} />
					<Box size={[0.08, 0.08, 0.08]} color="#E8C25A" position={[-w * 0.2 + 0.3, 0.85, d / 2 + 0.1]} r={0.03} cast={false} />
				</>
			) : null}
			{[w * 0.22, -w * 0.2].map((x, i) => (
				<group key={i} position={[x, i === 0 ? 1.5 : h - 0.9, d / 2 + 0.04]}>
					<Box size={[1.15, 1.05, 0.08]} color="#FFFFFF" r={0.04} />
					<Box size={[0.95, 0.85, 0.1]} color={win} emissive={winOn ? '#FFC94D' : '#000000'} emissiveIntensity={winOn ? 1.6 : 0} r={0.03} />
					{detail ? (
						<>
							<Box size={[0.3, 1.05, 0.06]} color={shutter} position={[-0.75, 0, 0]} r={0.03} cast={false} />
							<Box size={[0.3, 1.05, 0.06]} color={shutter} position={[0.75, 0, 0]} r={0.03} cast={false} />
							{i === 0 ? <Box size={[1.2, 0.3, 0.3]} color="#8A5A36" position={[0, -0.65, 0.15]} r={0.04} cast={false} /> : null}
							{i === 0 ? <Box size={[1.0, 0.2, 0.2]} color={['#FF6B9D', '#FFD23F', '#B57BFF'][seed % 3]} position={[0, -0.45, 0.17]} r={0.08} cast={false} /> : null}
						</>
					) : null}
				</group>
			))}
		</group>
	);
};

export const Tree: React.FC<{position: [number, number, number]; seed: number; scale?: number; lighting: Lighting; t?: number}> = ({
	position,
	seed,
	scale = 1,
	lighting,
	t = 0,
}) => {
	const r = seeded(seed);
	const leaf = isDark(lighting) ? '#2E6B4A' : lighting === 'golden' ? '#7DB341' : ['#4FB04A', '#5DC255', '#43A047'][Math.floor(r() * 3)];
	const leaf2 = new THREE.Color(leaf).multiplyScalar(0.85).getStyle();
	const h = 1.6 + r() * 0.8;
	const sway = Math.sin(t * 1.1 + seed) * 0.025;
	return (
		<group position={position} scale={scale}>
			<Box size={[0.5, h, 0.5]} color="#7B5133" position={[0, h / 2, 0]} r={0.08} />
			<group rotation={[0, 0, sway]} position={[0, h, 0]}>
				<Box size={[2.3, 1.7, 2.3]} color={leaf} position={[0, 0.7, 0]} r={0.45} />
				<Box size={[1.5, 1.2, 1.5]} color={leaf} position={[0.25, 1.9, 0.1]} r={0.4} />
				<Box size={[1.2, 0.9, 1.2]} color={leaf2} position={[-0.8, 0.5, 0.5]} r={0.35} />
			</group>
		</group>
	);
};

export const Lamp: React.FC<{position: [number, number, number]; lighting: Lighting; t?: number}> = ({position, lighting, t = 0}) => {
	const on = isDark(lighting) || lighting === 'golden';
	return (
		<group>
			<group position={position}>
				<Box size={[0.4, 0.3, 0.4]} color="#39414F" position={[0, 0.15, 0]} r={0.05} />
				<Box size={[0.18, 4.2, 0.18]} color="#39414F" position={[0, 2.1, 0]} r={0.04} />
				<Box size={[0.9, 0.14, 0.3]} color="#39414F" position={[0.36, 4.2, 0]} r={0.04} />
				<Box size={[0.5, 0.3, 0.4]} color={on ? '#FFE9A8' : '#E8ECF2'} emissive={on ? '#FFD36B' : '#000000'} emissiveIntensity={on ? 2.2 : 0} position={[0.62, 4.02, 0]} r={0.08} />
			</group>
			<LampGlow position={position} lighting={lighting} t={t} />
		</group>
	);
};

export const Bench: React.FC<{position: [number, number, number]; rotY?: number}> = ({position, rotY = 0}) => (
	<group position={position} rotation={[0, rotY, 0]}>
		<Box size={[2.6, 0.16, 0.8]} color="#A9713F" position={[0, 0.62, 0]} r={0.05} />
		<Box size={[2.6, 0.7, 0.14]} color="#A9713F" position={[0, 1.08, -0.36]} r={0.05} />
		<Box size={[0.16, 0.62, 0.7]} color="#3C4250" position={[-1.1, 0.31, 0]} r={0.03} />
		<Box size={[0.16, 0.62, 0.7]} color="#3C4250" position={[1.1, 0.31, 0]} r={0.03} />
	</group>
);

const Planter: React.FC<{position: V3; seed: number}> = ({position, seed}) => {
	const r = seeded(seed + 40);
	const c = ['#FF6B9D', '#FFD23F', '#FFFFFF', '#B57BFF', '#FF8C42'];
	return (
		<group position={position}>
			<Box size={[1.6, 0.7, 1.6]} color="#B9A98A" position={[0, 0.35, 0]} r={0.08} />
			<Box size={[1.4, 0.2, 1.4]} color="#5B3F2A" position={[0, 0.7, 0]} r={0.05} cast={false} />
			{Array.from({length: 7}, (_, i) => (
				<Box key={i} size={[0.28, 0.28, 0.28]} color={c[Math.floor(r() * c.length)]} position={[(r() - 0.5) * 1.1, 0.95 + r() * 0.2, (r() - 0.5) * 1.1]} r={0.12} />
			))}
			<Box size={[1.2, 0.35, 1.2]} color="#4DB35A" position={[0, 0.85, 0]} r={0.15} cast={false} />
		</group>
	);
};

/** Little pigeons pecking around the plaza (deterministic hop + peck cycle). */
const Pigeons: React.FC<{t: number; spots: V3[]}> = ({t, spots}) => (
	<>
		{spots.map((p, i) => {
			const k = (t * 0.9 + i * 0.37) % 2;
			const peck = k > 1.4 ? Math.sin((k - 1.4) * Math.PI * 5) * 0.35 : 0;
			const hop = k < 0.3 ? Math.sin((k / 0.3) * Math.PI) * 0.12 : 0;
			const x = p[0] + Math.floor(t * 0.45 + i) % 3 * 0.25;
			return (
				<group key={i} position={[x, hop, p[2]]} rotation={[0, i * 1.9, 0]}>
					<Box size={[0.36, 0.26, 0.22]} color={i % 3 === 0 ? '#E8E8E8' : '#8B93A6'} position={[0, 0.22, 0]} r={0.1} />
					<group position={[0.18, 0.38, 0]} rotation={[0, 0, -peck]}>
						<Box size={[0.16, 0.16, 0.15]} color="#6E7A8E" r={0.06} />
						<Box size={[0.07, 0.04, 0.04]} color="#F2A65A" position={[0.1, -0.02, 0]} r={0.01} cast={false} />
					</group>
					<Box size={[0.12, 0.06, 0.18]} color="#5F687A" position={[-0.22, 0.26, 0]} r={0.02} cast={false} />
				</group>
			);
		})}
	</>
);

/* ------------------------------ sets ------------------------------ */

const TS_KEEP = (x: number, z: number) => Math.hypot(x, z) < 12.8 || Math.hypot(x, z + 27) < 4;
const TS_BUNTING: [V3, V3][] = [
	[[-13, 7.2, -9], [0, 8.6, -14]],
	[[0, 8.6, -14], [13, 7.2, -9]],
];
const TS_PIGEONS: V3[] = [
	[3.4, 0, -4.9],
	[4.4, 0, -5.4],
	[-4.3, 0, -5.2],
	[5.6, 0, -4.6],
];

const TownSquare: React.FC<EnvProps> = ({lighting, t}) => {
	const P = PALETTES[lighting];
	const houses = useMemo(() => {
		const out: {p: [number, number, number]; rot: number; seed: number}[] = [];
		for (let i = 0; i < 9; i++) {
			const a = Math.PI * (0.08 + (i / 8) * 0.84);
			out.push({p: [Math.cos(a) * 22, 0, -Math.sin(a) * 19 - 2], rot: Math.cos(a) * -0.6, seed: 100 + i});
		}
		for (let i = 0; i < 7; i++) out.push({p: [-33 + i * 11, 0, -36], rot: 0, seed: 140 + i});
		return out;
	}, []);
	const cobbles = useMemo<Inst[]>(() => {
		const r = seeded(321);
		const out: Inst[] = [];
		const a = isDark(lighting) ? ['#7E7868', '#8C8674'] : ['#E0D0A8', '#D6C49A', '#EADCB8'];
		for (let ring = 0; ring < 5; ring++) {
			const R = 8.3 + ring * 0.8;
			const n = Math.floor((2 * Math.PI * R) / 0.9);
			for (let i = 0; i < n; i++) {
				const ang = (i / n) * Math.PI * 2 + ring * 0.3;
				out.push({p: [Math.cos(ang) * R, 0.075, Math.sin(ang) * R], s: [0.72, 0.03, 0.6], c: a[Math.floor(r() * a.length)], ry: -ang});
			}
		}
		return out;
	}, [lighting]);
	return (
		<group>
			<Ground color={P.grass} surface="grass" />
			<Backdrop lighting={lighting} seed={1} />
			<GrassField lighting={lighting} seed={11} count={320} x={[-40, 40]} z={[-34, 22]} keepOut={TS_KEEP} />
			<mesh position={[0, 0.03, 0]} receiveShadow>
				<cylinderGeometry args={[12, 12, 0.08, 40]} />
				<meshStandardMaterial color={isDark(lighting) ? '#8C8674' : '#EADCB8'} roughness={0.95} />
			</mesh>
			<Instanced items={cobbles} kind="box" roughness={1} />
			<mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
				<ringGeometry args={[7.2, 7.7, 48]} />
				<meshStandardMaterial color="#C9B88E" />
			</mesh>
			{/* fountain */}
			<group position={[0, 0, -6.5]}>
				<mesh position={[0, 0.35, 0]} castShadow receiveShadow>
					<cylinderGeometry args={[2.6, 2.8, 0.7, 20]} />
					<meshStandardMaterial color="#C8CCD4" roughness={0.8} />
				</mesh>
				<mesh position={[0, 0.66, 0]}>
					<cylinderGeometry args={[2.3, 2.3, 0.12, 20]} />
					<meshStandardMaterial color="#59C3F0" roughness={0.2} emissive="#2A8BC0" emissiveIntensity={0.25} />
				</mesh>
				<Box size={[0.6, 2.2, 0.6]} color="#C8CCD4" position={[0, 1.4, 0]} r={0.12} />
				<Box size={[1.4, 0.25, 1.4]} color="#C8CCD4" position={[0, 2.5, 0]} r={0.1} />
				{Array.from({length: 12}, (_, i) => {
					const k = (t * 0.9 + i / 12) % 1;
					const a = (i / 12) * Math.PI * 2;
					return (
						<Box
							key={i}
							size={[0.14, 0.14, 0.14]}
							color="#BEEBFF"
							position={[Math.cos(a) * k * 1.7, 2.7 + Math.sin(k * Math.PI) * 0.9 - k * 1.7, Math.sin(a) * k * 1.7]}
							r={0.06}
							cast={false}
						/>
					);
				})}
				{/* ripples in the basin */}
				{[0, 1, 2].map((i) => {
					const k = (t * 0.6 + i / 3) % 1;
					return (
						<mesh key={i} position={[0, 0.73, 0]} rotation={[-Math.PI / 2, 0, 0]}>
							<ringGeometry args={[0.4 + k * 1.7, 0.5 + k * 1.7, 32]} />
							<meshBasicMaterial color="#FFFFFF" transparent opacity={0.45 * (1 - k)} depthWrite={false} />
						</mesh>
					);
				})}
			</group>
			{houses.map((h, i) => (
				<House key={i} position={h.p} rotY={h.rot} seed={h.seed} lighting={lighting} scale={1.25} detail={i < 9} />
			))}
			{[-15, -10, 10, 15].map((x, i) => (
				<Tree key={i} position={[x, 0, -9 - (i % 2) * 3]} seed={20 + i} lighting={lighting} scale={1.3} t={t} />
			))}
			<Stall position={[-10.8, 0, -5.4]} rotY={0.65} stripe="#EF476F" seed={1} />
			<Stall position={[10.8, 0, -5.4]} rotY={-0.65} stripe="#118AB2" seed={2} />
			<Balloons position={[-9.2, 0, -3.6]} t={t} seed={3} height={3.6} />
			<Planter position={[-8.6, 0, 1.6]} seed={1} />
			<Planter position={[8.6, 0, 1.6]} seed={2} />
			<Bunting a={TS_BUNTING[0][0]} b={TS_BUNTING[0][1]} t={t} />
			<Bunting a={TS_BUNTING[1][0]} b={TS_BUNTING[1][1]} t={t + 0.7} />
			<Pigeons t={t} spots={TS_PIGEONS} />
			<Lamp position={[-7.5, 0, -3]} lighting={lighting} t={t} />
			<Lamp position={[7.5, 0, -3]} lighting={lighting} t={t} />
			<Bench position={[-6, 0, -5.5]} rotY={0.5} />
			<Bench position={[6, 0, -5.5]} rotY={-0.5} />
			{[-12, 12].map((x, i) => (
				<Bush key={i} position={[x, 0, -1]} lighting={lighting} seed={i} scale={1.2} />
			))}
			{/* clock tower */}
			<group position={[0, 0, -27]}>
				<Box size={[5, 15, 5]} color="#E9D5B0" position={[0, 7.5, 0]} r={0.15} />
				<Box size={[5.6, 0.6, 5.6]} color="#C9B48E" position={[0, 14.7, 0]} r={0.1} />
				<Box size={[5.4, 0.5, 5.4]} color="#C9B48E" position={[0, 0.25, 0]} r={0.1} />
				<mesh position={[0, 17, 0]} rotation={[0, Math.PI / 4, 0]}>
					<coneGeometry args={[4.6, 4.5, 4]} />
					<meshStandardMaterial color="#B5503B" flatShading />
				</mesh>
				<mesh position={[0, 12, 2.56]}>
					<circleGeometry args={[1.5, 24]} />
					<meshStandardMaterial color="#FFFFFF" emissive="#FFF2C2" emissiveIntensity={isDark(lighting) ? 1.2 : 0} />
				</mesh>
				<Box size={[0.12, 1.1, 0.05]} color="#222" position={[0, 12.45, 2.6]} r={0.02} />
				<Box size={[0.8, 0.12, 0.05]} color="#222" position={[0.34, 12, 2.6]} r={0.02} />
				{/* flag on the spire */}
				<Box size={[0.08, 2.2, 0.08]} color="#5A6372" position={[0, 20.2, 0]} r={0.02} />
				<Box size={[1.3, 0.75, 0.05]} color="#EF476F" position={[0.68, 20.9, 0]} rotation={[0, Math.sin(t * 3) * 0.3, 0]} r={0.02} />
				{isDark(lighting) ? <Glow position={[0, 12, 3.2]} color="#FFF2C2" size={4.5} opacity={0.55} /> : null}
			</group>
		</group>
	);
};

const SS_KEEP = (_x: number, z: number) => z > -3.6 && z < 13; // sidewalk + road stay clear
const SS_POLES = [-40, -20, 0, 20, 40];

const SuburbanStreet: React.FC<EnvProps> = ({lighting, t}) => {
	const P = PALETTES[lighting];
	return (
		<group>
			<Ground color={P.grass} surface="grass" />
			<Backdrop lighting={lighting} seed={2} />
			<GrassField lighting={lighting} seed={22} count={300} x={[-45, 45]} z={[-34, 26]} keepOut={SS_KEEP} />
			{/* sidewalk */}
			<Box size={[120, 0.14, 5]} color={isDark(lighting) ? '#7E8490' : '#D9DCE2'} position={[0, 0.02, 0.5]} r={0.02} cast={false} />
			{Array.from({length: 30}, (_, i) => (
				<Box key={i} size={[0.06, 0.02, 5]} color={isDark(lighting) ? '#6A707C' : '#BFC3CC'} position={[-58 + i * 4, 0.1, 0.5]} r={0.005} cast={false} />
			))}
			<Box size={[120, 0.22, 0.4]} color="#B9BDC6" position={[0, 0.06, 3.1]} r={0.03} cast={false} />
			{/* road */}
			<Box size={[120, 0.1, 9]} color="#3A3F4A" position={[0, 0, 7.6]} r={0.02} cast={false} />
			{Array.from({length: 16}, (_, i) => (
				<Box key={i} size={[2.2, 0.02, 0.24]} color="#F4E285" position={[-48 + i * 6.4, 0.07, 7.6]} r={0.01} cast={false} />
			))}
			<Car position={[-15, 0, 5.2]} color="#3D7DD8" lighting={lighting} lights={false} />
			<Car position={[16, 0, 5.2]} rotY={Math.PI} color="#F2C14E" lighting={lighting} lights={false} />
			{Array.from({length: 7}, (_, i) => (
				<group key={i}>
					<House position={[-33 + i * 11, 0, -11]} seed={300 + i} lighting={lighting} scale={1.35} />
					<Box size={[1.6, 0.06, 7]} color="#CFC6B4" position={[-34.2 + i * 11, 0.03, -5]} r={0.01} cast={false} />
					{/* mailbox */}
					<Box size={[0.14, 1.0, 0.14]} color="#6B4A2F" position={[-31.6 + i * 11, 0.5, -2.6]} r={0.02} />
					<Box size={[0.5, 0.34, 0.7]} color="#D8452F" position={[-31.6 + i * 11, 1.12, -2.6]} r={0.08} />
					<Box size={[0.05, 0.3, 0.05]} color="#FFD23F" position={[-31.35 + i * 11, 1.4, -2.4]} r={0.01} cast={false} />
					<Bush position={[-29 + i * 11, 0, -4.6]} lighting={lighting} seed={i} scale={0.9} />
					<Bush position={[-37.5 + i * 11, 0, -4.6]} lighting={lighting} seed={i + 7} scale={0.8} />
				</group>
			))}
			{/* picket fence */}
			{Array.from({length: 50}, (_, i) =>
				i % 7 === 3 ? null : <Box key={i} size={[0.22, 0.95, 0.08]} color="#FFFFFF" position={[-36 + i * 1.5, 0.48, -3.4]} r={0.03} />,
			)}
			<Box size={[76, 0.12, 0.06]} color="#FFFFFF" position={[0, 0.62, -3.44]} r={0.02} />
			{[-27, -16, -5, 6, 17, 28].map((x, i) => (
				<Tree key={i} position={[x, 0, -6.2]} seed={50 + i} lighting={lighting} scale={1.15} t={t} />
			))}
			{[-12, 0, 12].map((x, i) => (
				<Lamp key={i} position={[x - 6, 0, 2.6]} lighting={lighting} t={t} />
			))}
			{/* hydrant */}
			<group position={[9.5, 0, 2.2]}>
				<Box size={[0.5, 0.9, 0.5]} color="#E03A3A" position={[0, 0.45, 0]} r={0.15} />
				<Box size={[0.7, 0.16, 0.2]} color="#C42F2F" position={[0, 0.6, 0]} r={0.05} />
				<Box size={[0.36, 0.2, 0.36]} color="#C42F2F" position={[0, 0.98, 0]} r={0.12} />
			</group>
			<PowerLine xs={SS_POLES} z={-20} />
			{Array.from({length: 6}, (_, i) => (
				<House key={`b${i}`} position={[-30 + i * 12, 0, -30]} seed={350 + i} lighting={lighting} scale={1.5} detail={false} />
			))}
		</group>
	);
};

const WT_LIGHTS: [V3, V3][] = (() => {
	const out: [V3, V3][] = [];
	const n = 7;
	for (let i = 0; i < n; i++) {
		const a0 = Math.PI * (1.0 + (i / n) * 1.0);
		const a1 = Math.PI * (1.0 + ((i + 1) / n) * 1.0);
		out.push([
			[Math.cos(a0) * 5.2, 8.15, Math.sin(a0) * 5.2],
			[Math.cos(a1) * 5.2, 8.15, Math.sin(a1) * 5.2],
		]);
	}
	return out;
})();
const WT_KEEP = (x: number, z: number) => Math.abs(z - 10) < 2.4 || Math.abs(x + 11) < 2.4 || Math.hypot(x, z) < 4;

const WaterTower: React.FC<EnvProps> = ({lighting, t}) => {
	const P = PALETTES[lighting];
	const town = useMemo(() => {
		const r = seeded(4242);
		// the town sits around the tower's lot, never under it: keep >= 14 units of clear ground
		const out: {p: [number, number, number]; seed: number; rot: number}[] = [];
		for (let i = 0; i < 80 && out.length < 34; i++) {
			const a = r() * Math.PI * 2;
			const d = 16 + r() * 46;
			const p: [number, number, number] = [Math.cos(a) * d, 0, Math.sin(a) * d - 14];
			if (Math.hypot(p[0], p[2]) < 14 || (Math.abs(p[2] - 10) < 4.5) || Math.abs(p[0] + 11) < 4.5) continue; // lot + roads stay clear
			out.push({p, seed: 500 + i, rot: r() * 3});
		}
		return out;
	}, []);
	const streetGlows = useMemo<V3[]>(() => Array.from({length: 12}, (_, i) => [-60 + i * 11, 4.2, 12] as V3), []);
	const metal = isDark(lighting) ? '#7C8AA0' : '#C9D3DE';
	const dark = isDark(lighting);
	return (
		<group>
			<Ground color={P.grass} surface="grass" />
			<Backdrop lighting={lighting} seed={3} />
			<GrassField lighting={lighting} seed={33} count={360} x={[-36, 36]} z={[-30, 30]} keepOut={WT_KEEP} />
			{town.map((h, i) => (
				<House key={i} position={h.p} rotY={h.rot} seed={h.seed} lighting={lighting} detail={false} />
			))}
			{[-9, 10, -14, 15, 3].map((x, i) => (
				<Tree key={i} position={[x, 0, 8 + (i % 3) * 5]} seed={70 + i} lighting={lighting} scale={1.2} t={t} />
			))}
			{/* roads far below for the vertigo shot, with street lights */}
			<Box size={[140, 0.06, 4]} color="#454B57" position={[0, 0.03, 10]} cast={false} r={0.01} />
			<Box size={[4, 0.06, 140]} color="#454B57" position={[-11, 0.03, 0]} cast={false} r={0.01} />
			{dark ? streetGlows.map((p, i) => <Glow key={i} position={p} color="#FFD36B" size={3} opacity={0.7} />) : null}
			{/* the tower's own fenced gravel lot */}
			<Box size={[13, 0.06, 13]} color={dark ? '#6E6A5E' : '#B8AE94'} position={[0, 0.03, 0]} r={0.02} cast={false} />
			{Array.from({length: 4}, (_, k) => {
				const ang = (k / 4) * Math.PI * 2;
				return <Box key={`lf${k}`} size={[0.1, 1.3, 13]} color="#7A7F8C" position={[Math.cos(ang) * 6.5, 0.65, Math.sin(ang) * 6.5]} rotation={[0, ang, 0]} r={0.02} />;
			})}
			{/* legs */}
			{[
				[-3, -3],
				[3, -3],
				[-3, 3],
				[3, 3],
			].map(([x, z], i) => (
				<Box key={i} size={[0.5, 7, 0.5]} color="#8B95A5" position={[x, 3.5, z]} r={0.06} />
			))}
			{[1.8, 4.4].map((y, i) => (
				<group key={i}>
					<Box size={[6.4, 0.22, 0.22]} color="#7A8494" position={[0, y, 3]} r={0.04} />
					<Box size={[6.4, 0.22, 0.22]} color="#7A8494" position={[0, y, -3]} r={0.04} />
					<Box size={[0.22, 0.22, 6.4]} color="#7A8494" position={[3, y, 0]} r={0.04} />
					<Box size={[0.22, 0.22, 6.4]} color="#7A8494" position={[-3, y, 0]} r={0.04} />
				</group>
			))}
			{/* platform (floor at y = 7) */}
			<mesh position={[0, 6.85, 0]} castShadow receiveShadow>
				<cylinderGeometry args={[5.4, 5.4, 0.3, 28]} />
				<meshStandardMaterial color="#8E6B4A" roughness={0.9} />
			</mesh>
			{Array.from({length: 9}, (_, i) => (
				<Box key={i} size={[0.05, 0.02, 10.4]} color="#6E5238" position={[-4.4 + i * 1.1, 7.01, 0]} r={0.005} cast={false} />
			))}
			{/* tank */}
			<mesh position={[0, 9.6, -1.2]} castShadow receiveShadow>
				<cylinderGeometry args={[3.0, 3.0, 5.2, 24]} />
				<meshStandardMaterial color={metal} roughness={0.55} metalness={0.15} />
			</mesh>
			<mesh position={[0, 10.2, -1.2]}>
				<cylinderGeometry args={[3.04, 3.04, 0.9, 24]} />
				<meshStandardMaterial color="#E4572E" roughness={0.6} />
			</mesh>
			{/* hand-painted heart on the tank */}
			<Box size={[0.5, 0.5, 0.06]} color="#FF5A7A" position={[-0.17, 8.25, 1.82]} rotation={[0, 0, Math.PI / 4]} r={0.2} cast={false} />
			<Box size={[0.5, 0.5, 0.06]} color="#FF5A7A" position={[0.17, 8.25, 1.82]} rotation={[0, 0, Math.PI / 4]} r={0.2} cast={false} />
			<mesh position={[0, 13.2, -1.2]} castShadow>
				<coneGeometry args={[3.4, 2.0, 24]} />
				<meshStandardMaterial color="#B5463A" roughness={0.7} />
			</mesh>
			{/* back railing */}
			{Array.from({length: 13}, (_, i) => {
				const a = Math.PI * (1.0 + (i / 12) * 1.0);
				return <Box key={i} size={[0.12, 1.1, 0.12]} color="#5A6372" position={[Math.cos(a) * 5.2, 7.55, Math.sin(a) * 5.2]} r={0.03} />;
			})}
			{/* their spot: fairy lights on the railing, a blanket and two cherry sodas */}
			<StringLights segments={WT_LIGHTS} lighting={lighting} t={t} sag={0.22} per={6} />
			<Box size={[3.4, 0.05, 2.3]} color="#D64545" position={[0, 7.03, 3.6]} r={0.02} cast={false} />
			{Array.from({length: 4}, (_, i) => (
				<Box key={i} size={[0.12, 0.06, 2.3]} color="#F2E3B3" position={[-1.2 + i * 0.8, 7.05, 3.6]} r={0.01} cast={false} />
			))}
			{[
				[-2.9, 3.0],
				[-2.55, 3.3],
			].map(([x, z], i) => (
				<group key={i} position={[x, 7.0, z]}>
					<mesh position={[0, 0.22, 0]} castShadow>
						<cylinderGeometry args={[0.13, 0.13, 0.44, 14]} />
						<meshStandardMaterial color="#C8102E" roughness={0.35} metalness={0.3} />
					</mesh>
					<mesh position={[0, 0.25, 0]}>
						<cylinderGeometry args={[0.135, 0.135, 0.12, 14]} />
						<meshStandardMaterial color="#FFFFFF" roughness={0.4} />
					</mesh>
				</group>
			))}
			{/* ladder */}
			<Box size={[0.1, 7, 0.1]} color="#5A6372" position={[4.6, 3.5, 2.6]} r={0.02} />
			<Box size={[0.1, 7, 0.1]} color="#5A6372" position={[5.3, 3.5, 2.6]} r={0.02} />
			{Array.from({length: 11}, (_, i) => (
				<Box key={i} size={[0.7, 0.08, 0.08]} color="#5A6372" position={[4.95, 0.5 + i * 0.62, 2.6]} r={0.02} />
			))}
			{/* blinking aviation light on the roof */}
			<Box size={[0.25, 0.25, 0.25]} color="#FF3B30" emissive="#FF3B30" emissiveIntensity={dark ? 3 : 1} position={[0, 14.3, -1.2]} r={0.1} cast={false} />
			{dark && Math.sin(t * 3.2) > 0.2 ? <Glow position={[0, 14.3, -1.2]} color="#FF4B3E" size={2.4} opacity={0.8} /> : null}
		</group>
	);
};

/** A long school corridor running away from the camera: lockers both sides, classroom doors,
 * ceiling lights receding into the distance, a bright exit at the far end. */
const HALL_W = 5.2; // half width (lockers at x = +-HALL_W)
const SchoolHallway: React.FC<EnvProps> = ({lighting, t}) => {
	const dark = isDark(lighting);
	const wall = dark ? '#8C8FA3' : '#F1E7D0';
	const sky = dark ? '#2B3F8C' : lighting === 'golden' ? '#FFB37A' : '#8FD0FF';
	const lockers = useMemo<Inst[]>(() => {
		const out: Inst[] = [];
		const r = seeded(91);
		for (const side of [-1, 1]) {
			for (let i = 0; i < 44; i++) {
				const z = 4 - i * 1.5;
				if (i % 9 === 4 || i % 9 === 5) continue; // door gaps
				const c = i % 2 ? '#3D7DD8' : '#2F66B8';
				out.push({p: [side * (HALL_W + 0.35), 2.15, z], s: [0.7, 4.3, 1.42], c});
				out.push({p: [side * HALL_W, 3.6, z], s: [0.06, 0.08, 0.9], c: '#1E3F7A'});
				out.push({p: [side * HALL_W, 2.2, z + 0.45], s: [0.08, 0.3, 0.12], c: '#D8DCE4'});
				if (r() < 0.25) out.push({p: [side * (HALL_W - 0.02), 1.6 + r() * 0.8, z + (r() - 0.5) * 0.4], s: [0.03, 0.7, 0.55], c: ['#FFD23F', '#EF476F', '#06D6A0', '#FFFFFF', '#B57BFF'][Math.floor(r() * 5)]});
			}
		}
		return out;
	}, []);
	const tiles = useMemo<Inst[]>(() => {
		const out: Inst[] = [];
		for (let i = 0; i < 6; i++) for (let j = 0; j < 36; j++) if ((i + j) % 2 === 0) out.push({p: [-HALL_W + 0.9 + i * 1.75, 0.02, 6 - j * 1.9], s: [1.75, 0.04, 1.9], c: dark ? '#6F7488' : '#E9DCC0'});
		return out;
	}, [dark]);
	return (
		<group>
			<Ground color={dark ? '#5E6276' : '#D6C8A6'} size={160} surface="sand" />
			<Instanced items={tiles} kind="box" roughness={0.3} />
			{/* walls above the lockers, ceiling, far end with bright double doors */}
			{[-1, 1].map((sd) => (
				<Box key={sd} size={[0.6, 12, 80]} color={wall} position={[sd * (HALL_W + 0.95), 6, -30]} r={0.02} cast={false} />
			))}
			<Box size={[2 * HALL_W + 2, 0.4, 80]} color={dark ? '#6A6E80' : '#FFFFFF'} position={[0, 9.6, -30]} r={0.02} cast={false} />
			<Box size={[2 * HALL_W + 2, 12, 0.6]} color={wall} position={[0, 6, -62]} r={0.02} cast={false} />
			<Box size={[4.2, 5, 0.3]} color={sky} emissive={sky} emissiveIntensity={dark ? 0.7 : 1.1} position={[0, 2.5, -61.6]} r={0.04} cast={false} />
			<Box size={[0.2, 5, 0.4]} color="#9AA3B0" position={[0, 2.5, -61.4]} r={0.02} cast={false} />
			<Glow position={[0, 2.8, -60]} color={dark ? '#9FB4FF' : '#FFF4D0'} size={12} opacity={0.35} />
			{/* blue stripe + banners + clocks + windows high on the walls */}
			{[-1, 1].map((sd) => (
				<Box key={`s${sd}`} size={[0.08, 0.45, 80]} color="#3D7DD8" position={[sd * (HALL_W + 0.62), 5.0, -30]} r={0.01} cast={false} />
			))}
			{[[-1, -8, '#FFD23F'], [1, -20, '#EF476F'], [-1, -34, '#06D6A0']].map(([sd, z, c], i) => (
				<Box key={`b${i}`} size={[0.08, 1.3, 5]} color={c as string} position={[(sd as number) * (HALL_W + 0.6), 6.8, z as number]} r={0.04} cast={false} />
			))}
			{[-1, 1].map((sd) =>
				[-4, -16, -28, -40].map((z, i) => (
					<group key={`w${sd}${i}`} position={[sd * (HALL_W + 0.6), 7.9, z]}>
						<Box size={[0.1, 1.7, 3.2]} color="#FFFFFF" r={0.03} cast={false} />
						<Box size={[0.14, 1.4, 2.9]} color={sky} emissive={sky} emissiveIntensity={0.6} r={0.02} cast={false} />
					</group>
				)),
			)}
			{/* classroom doors in the locker gaps */}
			{[-1, 1].map((sd) =>
				[0, 1, 2, 3].map((k) => {
					const z = 4 - (k * 9 + 4.5) * 1.5;
					return (
						<group key={`d${sd}${k}`} position={[sd * (HALL_W + 0.55), 0, z]}>
							<Box size={[0.3, 4.6, 2.6]} color="#9A6B43" position={[0, 2.3, 0]} r={0.05} />
							<Box size={[0.34, 1.2, 1.0]} color={dark ? '#FFE9A8' : '#BFE3F7'} emissive={dark ? '#FFD36B' : '#000000'} emissiveIntensity={dark ? 1.2 : 0} position={[0, 3.3, 0]} r={0.04} />
							<Box size={[0.36, 0.4, 1.4]} color="#FFFFFF" position={[0, 4.95, 0]} r={0.03} cast={false} />
						</group>
					);
				}),
			)}
			<Instanced items={lockers} kind="round" />
			{/* ceiling lights receding */}
			{Array.from({length: 12}, (_, i) => (
				<group key={`l${i}`}>
					<Box size={[2.6, 0.2, 1.2]} color="#FFFFFF" emissive="#FFF7D6" emissiveIntensity={1.5} position={[0, 9.35, 2 - i * 5.5]} r={0.05} cast={false} />
					{i < 6 ? <Glow position={[0, 9.0, 2.4 - i * 5.5]} color="#FFF4D0" size={5 + Math.sin(t * 40 + i) * 0.04} opacity={0.3} /> : null}
				</group>
			))}
			{/* trophy case, water fountain, a plant, a bin */}
			<group position={[-HALL_W + 0.5, 0, -9]}>
				<Box size={[1.0, 2.6, 2.6]} color="#7A4B2A" position={[0, 1.3, 0]} r={0.04} />
				<Box size={[0.9, 2.2, 2.3]} color="#CFEFFF" position={[0.08, 1.5, 0]} r={0.02} opacity={0.35} cast={false} />
				{[-0.7, 0, 0.7].map((z) => (
					<Box key={z} size={[0.25, 0.5, 0.25]} color="#FFC83D" position={[0, 1.4, z]} r={0.08} />
				))}
			</group>
			<group position={[HALL_W - 0.3, 0, -6]}>
				<Box size={[0.7, 0.5, 1.1]} color="#D8DCE4" position={[0, 2.0, 0]} r={0.12} />
				<Box size={[0.3, 1.8, 0.3]} color="#B8BDC8" position={[0.1, 0.9, 0]} r={0.05} />
			</group>
			<group position={[-HALL_W + 0.6, 0, 2]}>
				<Box size={[0.8, 0.9, 0.8]} color="#C46A3F" position={[0, 0.45, 0]} r={0.1} />
				<Box size={[1.2, 1.1, 1.2]} color="#3FA34D" position={[0, 1.5, 0]} r={0.45} />
			</group>
			<Box size={[0.8, 1.1, 0.8]} color="#5A6372" position={[HALL_W - 0.6, 0.55, 1]} r={0.12} />
		</group>
	);
};

const PK_KEEP = (x: number, z: number) => Math.hypot(x - 9, z + 8) < 4.6 || Math.hypot(x + 3.4, z + 4.5) < 1.4 || Math.abs(x) < 6 && z > -3 && z < 4;
const PK_LIGHTS: [V3, V3][] = [[[-1.5, 6.4, -3.2], [5.2, 5.0, -2.6]]];

const ParkTree: React.FC<EnvProps> = ({lighting, t}) => {
	const P = PALETTES[lighting];
	const leaf = isDark(lighting) ? '#2E6B4A' : lighting === 'golden' ? '#86B83F' : '#4CAF50';
	const sway = Math.sin(t * 0.9) * 0.02;
	return (
		<group>
			<Ground color={P.grass} surface="grass" />
			<Backdrop lighting={lighting} seed={4} />
			<GrassField lighting={lighting} seed={44} count={380} x={[-30, 30]} z={[-30, 22]} keepOut={PK_KEEP} />
			{/* hill */}
			<mesh position={[0, -13.6, -4]} receiveShadow>
				<sphereGeometry args={[14, 28, 16]} />
				<meshStandardMaterial color={P.grass} roughness={1} />
			</mesh>
			{/* stepping-stone path */}
			{Array.from({length: 8}, (_, i) => (
				<Box key={i} size={[0.9, 0.08, 0.6]} color={isDark(lighting) ? '#8C8674' : '#D9CFB8'} position={[6 + i * 1.4, 0.04, 2.5 - i * 0.9]} rotation={[0, 0.5, 0]} r={0.04} cast={false} />
			))}
			{/* big tree */}
			<group position={[-3.4, 0, -4.5]} rotation={[0, 0, sway]}>
				<Box size={[1.5, 6, 1.5]} color="#7B5133" position={[0, 3, 0]} r={0.2} />
				<Box size={[0.6, 2.6, 0.6]} color="#7B5133" position={[1.4, 5.2, 0]} rotation={[0, 0, -0.9]} r={0.12} />
				<Box size={[8, 4.2, 7]} color={leaf} position={[0.3, 8, 0]} r={1.2} />
				<Box size={[5.4, 3.2, 5]} color={leaf} position={[1.4, 10.6, 0.3]} r={1.0} />
				<Box size={[4.4, 2.6, 4.2]} color={leaf} position={[-2.8, 9.6, 1.0]} r={0.9} />
				{/* swing (gently moving) */}
				<group position={[2.5, 6.0, 0.6]} rotation={[Math.sin(t * 1.3) * 0.12, 0, 0]}>
					<Box size={[0.05, 3.2, 0.05]} color="#D9C7A3" position={[-0.5, -1.6, 0]} r={0.01} />
					<Box size={[0.05, 3.2, 0.05]} color="#D9C7A3" position={[0.5, -1.6, 0]} r={0.01} />
					<Box size={[1.3, 0.1, 0.5]} color="#A9713F" position={[0, -3.2, 0]} r={0.03} />
				</group>
				{/* roots */}
				<Box size={[2.6, 0.4, 0.5]} color="#6E4A2E" position={[0, 0.15, 0.4]} rotation={[0, 0.4, 0]} r={0.15} />
				<Box size={[2.2, 0.35, 0.5]} color="#6E4A2E" position={[0, 0.15, -0.3]} rotation={[0, -0.6, 0]} r={0.15} />
			</group>
			<StringLights segments={PK_LIGHTS} lighting={lighting} t={t} sag={0.6} per={10} />
			<Bench position={[3.6, 0, -2.4]} rotY={-0.25} />
			{/* picnic blanket + basket */}
			<Box size={[3.0, 0.04, 2.2]} color="#F28FAD" position={[-7.5, 0.03, 1.5]} rotation={[0, 0.3, 0]} r={0.02} cast={false} />
			<Box size={[0.9, 0.55, 0.6]} color="#B98A55" position={[-7.9, 0.3, 1.3]} rotation={[0, 0.3, 0]} r={0.08} />
			{/* pond with lily pads + ripples */}
			<mesh position={[9, 0.04, -8]}>
				<cylinderGeometry args={[4.2, 4.2, 0.06, 28]} />
				<meshStandardMaterial color="#4FB9E8" roughness={0.15} emissive="#1F6FA0" emissiveIntensity={0.2} />
			</mesh>
			{[
				[8, -7],
				[10.4, -9.2],
				[9.6, -6.2],
			].map(([x, z], i) => (
				<mesh key={i} position={[x, 0.09, z]} rotation={[-Math.PI / 2, 0, i]}>
					<circleGeometry args={[0.45, 12, 0.4, Math.PI * 1.8]} />
					<meshStandardMaterial color="#3E9E48" />
				</mesh>
			))}
			{[0, 1].map((i) => {
				const k = (t * 0.4 + i / 2) % 1;
				return (
					<mesh key={i} position={[8.6, 0.09, -8.4]} rotation={[-Math.PI / 2, 0, 0]}>
						<ringGeometry args={[0.3 + k * 2.6, 0.38 + k * 2.6, 36]} />
						<meshBasicMaterial color="#FFFFFF" transparent opacity={0.35 * (1 - k)} depthWrite={false} />
					</mesh>
				);
			})}
			{[-18, -12, 14, 20, 24, -24].map((x, i) => (
				<Tree key={i} position={[x, 0, -16 - (i % 3) * 4]} seed={90 + i} lighting={lighting} scale={1.6} t={t} />
			))}
			{[
				[-10, -6],
				[-13, -2],
				[13, -2],
				[4.5, -9],
			].map(([x, z], i) => (
				<Bush key={i} position={[x, 0, z]} lighting={lighting} seed={i + 20} scale={1.1} />
			))}
			<Lamp position={[6.8, 0, -1.2]} lighting={lighting} t={t} />
			{Array.from({length: 5}, (_, i) => (
				<House key={i} position={[-30 + i * 15, 0, -40]} seed={700 + i} lighting={lighting} scale={1.5} detail={false} />
			))}
			{/* kite on a breezy day */}
			{lighting === 'day' ? (
				<group position={[14 + Math.sin(t * 0.7) * 0.8, 21 + Math.sin(t * 1.1) * 0.6, -30]} rotation={[0, 0, Math.sin(t * 1.4) * 0.2]}>
					<Box size={[1.6, 1.6, 0.05]} color="#EF476F" rotation={[0, 0, Math.PI / 4]} r={0.02} cast={false} />
					{Array.from({length: 5}, (_, i) => (
						<Box key={i} size={[0.25, 0.12, 0.04]} color={['#FFD166', '#06D6A0', '#118AB2'][i % 3]} position={[Math.sin(t * 3 + i) * 0.2, -1.4 - i * 0.45, 0]} r={0.02} cast={false} />
					))}
				</group>
			) : null}
		</group>
	);
};

const STORM_BUILDINGS: {x: number; z: number; w: number; h: number; c: string; awning?: string; sign?: string}[] = [
	// front row across the intersection
	{x: -24, z: -17, w: 9, h: 14, c: '#3F4656', awning: '#2E86AB', sign: '#FF5CA8'},
	{x: -14, z: -17, w: 9, h: 11, c: '#46404A', awning: '#C0392B', sign: '#FFD23F'},
	{x: 14, z: -17, w: 9, h: 15, c: '#3C4454', awning: '#27AE60', sign: '#5CE1FF'},
	{x: 24, z: -17, w: 9, h: 12, c: '#4B4350'},
	// the avenue receding into the rain (both sides)
	...Array.from({length: 10}, (_, i) => ({x: -13, z: -28 - i * 11, w: 8, h: 10 + ((i * 5) % 4) * 4, c: i % 2 ? '#394050' : '#44404C', awning: i % 3 === 0 ? '#8E44AD' : undefined, sign: i % 4 === 1 ? '#FF9F1C' : undefined})),
	...Array.from({length: 10}, (_, i) => ({x: 13, z: -28 - i * 11, w: 8, h: 12 + ((i * 3) % 4) * 4, c: i % 2 ? '#3F4656' : '#383F4E', awning: i % 3 === 1 ? '#16A085' : undefined, sign: i % 4 === 2 ? '#5CE1FF' : undefined})),
];
const AVENUE_LAMPS = Array.from({length: 9}, (_, i) => -16 - i * 12);

const StormSky: React.FC<EnvProps> = ({lighting, t}) => {
	const carX = ((t * 16) % 110) - 55;
	return (
		<group>
			<Ground color={PALETTES[lighting].grass} surface="grass" />
			{/* wet road + crosswalk */}
			<Box size={[140, 0.1, 12]} color="#262A33" position={[0, 0, -2]} r={0.02} cast={false} roughness={0.18} />
			<Box size={[140, 0.14, 3]} color="#6F7682" position={[0, 0.02, 5.6]} r={0.02} cast={false} roughness={0.3} />
			<Box size={[140, 0.14, 3]} color="#6F7682" position={[0, 0.02, -9.6]} r={0.02} cast={false} roughness={0.3} />
			{Array.from({length: 7}, (_, i) => (
				<Box key={i} size={[0.8, 0.02, 10]} color="#D9DEE6" position={[-4.5 + i * 1.5, 0.07, -2]} r={0.01} cast={false} />
			))}
			{Array.from({length: 12}, (_, i) =>
				Math.abs(-52 + i * 9) < 9 ? null : <Box key={i} size={[3, 0.02, 0.24]} color="#F4E285" position={[-52 + i * 9, 0.07, -2]} r={0.01} cast={false} />,
			)}
			{/* puddles reflecting the street lights */}
			{[
				[-6.5, 2.5, 1.6],
				[5.5, 3.2, 1.2],
				[2, -5.5, 2.0],
				[-11, -3.5, 1.4],
				[9.5, -1.0, 1.1],
			].map(([x, z, r], i) => (
				<group key={i}>
					<mesh position={[x, 0.065, z]} rotation={[-Math.PI / 2, 0, 0]}>
						<circleGeometry args={[r, 20]} />
						<meshStandardMaterial color="#3E4C66" roughness={0.05} metalness={0.6} />
					</mesh>
					<mesh position={[x + 0.2, 0.07, z]} rotation={[-Math.PI / 2, 0, 0]}>
						<circleGeometry args={[r * 0.45, 16]} />
						<meshBasicMaterial color="#FFD36B" transparent opacity={0.14} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
					</mesh>
				</group>
			))}
			{/* traffic light (cycles red -> green -> amber) */}
			<group position={[7.5, 0, -8.6]}>
				<Box size={[0.22, 5.2, 0.22]} color="#2B303A" position={[0, 2.6, 0]} r={0.04} />
				<Box size={[0.7, 1.9, 0.5]} color="#1C2028" position={[0, 5.6, 0]} r={0.1} />
				{(() => {
					const ph = t % 9;
					const st = ph < 5 ? 0 : ph < 8 ? 2 : 1;
					const cols = ['#FF4B3E', '#FFC23E', '#3EFF7A'];
					return [6.15, 5.6, 5.05].map((y, i) => (
						<group key={i}>
							<Box size={[0.36, 0.36, 0.1]} color={st === i ? cols[i] : '#3A3A34'} emissive={st === i ? cols[i] : '#000000'} emissiveIntensity={st === i ? 2.5 : 0} position={[0, y, 0.26]} r={0.15} />
							{st === i ? <Glow position={[0, y, 0.5]} color={cols[i]} size={1.8} opacity={0.75} /> : null}
						</group>
					));
				})()}
			</group>
			{/* street sign */}
			<group position={[-9.8, 0, -8.4]}>
				<Box size={[0.14, 4.2, 0.14]} color="#5A6372" position={[0, 2.1, 0]} r={0.03} />
				<Box size={[2.2, 0.5, 0.06]} color="#2E7D32" position={[0.9, 4.0, 0]} r={0.05} />
			</group>
			<Lamp position={[-8.5, 0, 4.6]} lighting="night" t={t} />
			<Lamp position={[11, 0, 4.6]} lighting="night" t={t} />
			<Lamp position={[-17, 0, -9.6]} lighting="night" t={t} />
			<Lamp position={[18, 0, -9.6]} lighting="night" t={t} />
			{/* passing car with headlights + parked car */}
			<Car position={[carX, 0, -4.4]} color="#C83C3C" lighting="night" />
			<Car position={[-20, 0, 1.6]} rotY={Math.PI} color="#5B6C8F" lighting="night" lights={false} />
			{/* the avenue running away from camera, with lamps down both sides */}
			<Box size={[12, 0.1, 130]} color="#262A33" position={[0, 0, -72]} r={0.02} cast={false} roughness={0.18} />
			{Array.from({length: 18}, (_, i) => (
				<Box key={`ad${i}`} size={[0.24, 0.02, 2.4]} color="#F4E285" position={[0, 0.07, -14 - i * 7]} r={0.01} cast={false} />
			))}
			{AVENUE_LAMPS.map((z, i) => (
				<group key={`al${i}`}>
					<Lamp position={[-7.2, 0, z]} lighting="night" t={t} />
					<Lamp position={[7.2, 0, z - 6]} lighting="night" t={t} />
				</group>
			))}
			{[-30, -55, -80].map((z, i) => (
				<Car key={`ac${i}`} position={[2.6 * (i % 2 ? 1 : -1), 0, z + ((t * 9 * (i % 2 ? 1 : -1)) % 30)]} rotY={i % 2 ? Math.PI / 2 : -Math.PI / 2} color={['#3D7DD8', '#F2C14E', '#5B6C8F'][i]} lighting="night" />
			))}
			{/* storefronts and apartment blocks with lit windows */}
			{STORM_BUILDINGS.map((b, i) => (
				<Building key={i} position={[b.x, 0, b.z]} size={[b.w, b.h, 6]} color={b.c} lighting={lighting} seed={60 + i} awning={b.awning} sign={b.sign} />
			))}
			{/* far skyline at the end of the avenue */}
			{Array.from({length: 9}, (_, i) => (
				<Box key={i} size={[10, 18 + (i % 4) * 8, 6]} color="#2C3240" position={[-40 + i * 10, (18 + (i % 4) * 8) / 2, -150]} r={0.1} cast={false} />
			))}
		</group>
	);
};

const BR_FAIRY: [V3, V3][] = [
	[[-8.6, 7.8, -4.25], [-4.2, 7.4, -4.25]],
	[[-4.2, 7.4, -4.25], [0.2, 7.8, -4.25]],
];

const Bedroom: React.FC<EnvProps> = ({lighting, t}) => {
	const dark = isDark(lighting);
	const P = PALETTES[lighting];
	const wall = dark ? '#5B6390' : lighting === 'golden' ? '#F3C9A5' : '#BFD9F2';
	return (
		<group>
			<Ground color="#B88A5A" size={120} surface="dirt" />
			{Array.from({length: 9}, (_, i) => (
				<Box key={i} size={[0.06, 0.03, 12]} color="#9A7248" position={[-8 + i * 2, 0.02, 1]} r={0.005} cast={false} />
			))}
			{/* walls */}
			<Box size={[26, 16, 0.5]} color={wall} position={[0, 8, -4.6]} r={0.02} cast={false} />
			<Box size={[0.5, 16, 30]} color={wall} position={[-13, 8, 6]} r={0.02} cast={false} />
			<Box size={[0.5, 16, 30]} color={wall} position={[13, 8, 6]} r={0.02} cast={false} />
			<Box size={[18, 0.5, 0.6]} color="#FFFFFF" position={[0, 0.25, -4.4]} r={0.02} cast={false} />
			{/* polka-dot wallpaper band */}
			{Array.from({length: 16}, (_, i) => (
				<Box key={i} size={[0.3, 0.3, 0.04]} color={dark ? '#6C76A8' : '#FFFFFF'} position={[-7.8 + i * 1.04, 9.6 + (i % 2) * 0.5, -4.33]} r={0.14} cast={false} />
			))}
			{/* window showing the sky (+ moonbeam / sunbeam) */}
			<group position={[1.6, 5.2, -4.36]}>
				<Box size={[4.6, 4.0, 0.2]} color="#FFFFFF" r={0.06} cast={false} />
				<Box size={[4.1, 3.5, 0.24]} color={P.skyMid} emissive={P.skyMid} emissiveIntensity={dark ? 0.9 : 0.55} r={0.03} cast={false} />
				<Box size={[0.14, 3.5, 0.3]} color="#FFFFFF" r={0.02} cast={false} />
				<Box size={[4.1, 0.14, 0.3]} color="#FFFFFF" r={0.02} cast={false} />
				<Box size={[0.9, 4.2, 0.2]} color="#EF8FA9" position={[-2.7, 0, 0.15]} rotation={[0, 0, Math.sin(t * 0.8) * 0.015]} r={0.1} cast={false} />
				<Box size={[0.9, 4.2, 0.2]} color="#EF8FA9" position={[2.7, 0, 0.15]} rotation={[0, 0, -Math.sin(t * 0.8) * 0.015]} r={0.1} cast={false} />
				<mesh position={[0.6, -3.0, 2.4]} rotation={[-0.75, 0, 0.12]}>
					<planeGeometry args={[3.6, 7.5]} />
					<meshBasicMaterial map={beamTexture()} color={dark ? '#9FB4FF' : '#FFF1C8'} transparent opacity={dark ? 0.16 : 0.2} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} />
				</mesh>
			</group>
			{/* bed */}
			<group position={[-5.2, 0, -1.6]}>
				<Box size={[4.4, 0.7, 5.6]} color="#8A5A36" position={[0, 0.35, 0]} r={0.08} />
				<Box size={[4.1, 0.55, 5.3]} color="#FFFFFF" position={[0, 0.95, 0]} r={0.15} />
				<Box size={[4.2, 0.3, 3.4]} color="#5B8DEF" position={[0, 1.25, 0.95]} r={0.12} />
				{Array.from({length: 4}, (_, i) => (
					<Box key={i} size={[4.22, 0.31, 0.3]} color="#FFFFFF" position={[0, 1.26, -0.3 + i * 0.8]} r={0.05} cast={false} />
				))}
				<Box size={[2.2, 0.4, 1.1]} color="#FFF5E1" position={[0, 1.35, -1.9]} r={0.16} />
				<Box size={[4.4, 2.6, 0.3]} color="#7A4B2A" position={[0, 1.3, -2.85]} r={0.1} />
				{/* teddy bear */}
				<group position={[1.3, 1.55, -1.6]}>
					<Box size={[0.6, 0.6, 0.45]} color="#B9864F" position={[0, 0.3, 0]} r={0.2} />
					<Box size={[0.48, 0.44, 0.4]} color="#B9864F" position={[0, 0.82, 0]} r={0.18} />
					<Box size={[0.16, 0.16, 0.1]} color="#B9864F" position={[-0.2, 1.08, 0]} r={0.06} />
					<Box size={[0.16, 0.16, 0.1]} color="#B9864F" position={[0.2, 1.08, 0]} r={0.06} />
				</group>
			</group>
			<StringLights segments={BR_FAIRY} lighting={lighting} t={t} sag={0.35} per={9} force />
			{/* desk + lamp + gifts */}
			<group position={[6, 0, -3]}>
				<Box size={[4.2, 0.2, 2]} color="#A9713F" position={[0, 2.0, 0]} r={0.05} />
				<Box size={[0.2, 2, 0.2]} color="#7A4B2A" position={[-1.9, 1, 0.8]} r={0.03} />
				<Box size={[0.2, 2, 0.2]} color="#7A4B2A" position={[1.9, 1, 0.8]} r={0.03} />
				<Box size={[0.5, 0.1, 0.5]} color="#39414F" position={[1.2, 2.15, -0.2]} r={0.03} />
				<Box size={[0.1, 1.1, 0.1]} color="#39414F" position={[1.2, 2.7, -0.2]} r={0.02} />
				<Box size={[0.8, 0.5, 0.8]} color="#FFE08A" emissive="#FFD36B" emissiveIntensity={dark ? 2.6 : 0.4} position={[1.2, 3.4, -0.2]} r={0.15} />
				{dark ? <Glow position={[1.2, 3.3, 0.2]} color="#FFD36B" size={3.6} opacity={0.6} /> : null}
				<Box size={[1.2, 0.12, 0.9]} color="#EF476F" position={[-0.8, 2.16, 0]} r={0.03} />
				{/* birthday gifts */}
				{[
					[-1.1, '#06D6A0', 0.6],
					[-0.3, '#FFD166', 0.45],
				].map(([x, c, s], i) => (
					<group key={i} position={[x as number, 2.1 + (s as number) / 2 + 0.12, 0.3]}>
						<Box size={[s as number, s as number, s as number]} color={c as string} r={0.04} />
						<Box size={[(s as number) + 0.02, (s as number) + 0.02, 0.1]} color="#EF476F" r={0.02} cast={false} />
					</group>
				))}
			</group>
			<Balloons position={[7.6, 0, -1.2]} t={t} seed={8} height={4.4} />
			{/* plant */}
			<group position={[-8.0, 0, 2.6]}>
				<Box size={[0.9, 1.0, 0.9]} color="#E8E3D9" position={[0, 0.5, 0]} r={0.12} />
				<Box size={[1.3, 1.4, 1.3]} color="#3FA34D" position={[0, 1.7, 0]} r={0.5} />
			</group>
			{/* rug + posters + shelf */}
			<mesh position={[1.2, 0.04, 1.6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
				<circleGeometry args={[3.2, 28]} />
				<meshStandardMaterial color="#F2A65A" roughness={1} />
			</mesh>
			<mesh position={[1.2, 0.05, 1.6]} rotation={[-Math.PI / 2, 0, 0]}>
				<ringGeometry args={[2.4, 2.7, 28]} />
				<meshStandardMaterial color="#FFFFFF" roughness={1} />
			</mesh>
			<Box size={[2.2, 3, 0.06]} color="#FFD23F" position={[-5.2, 6.6, -4.3]} r={0.03} cast={false} />
			<Box size={[1.6, 1.6, 0.08]} color="#06D6A0" position={[-5.2, 6.8, -4.26]} r={0.5} cast={false} />
			<Box size={[1.4, 1.1, 0.06]} color="#FFFFFF" position={[5.0, 4.6, -4.3]} r={0.03} cast={false} />
			<Box size={[1.2, 0.9, 0.07]} color="#118AB2" position={[5.0, 4.6, -4.27]} r={0.02} cast={false} />
			<Box size={[3.4, 0.16, 0.8]} color="#A9713F" position={[6.2, 6.4, -4.1]} r={0.03} />
			{['#EF476F', '#118AB2', '#FFD166', '#06D6A0'].map((c, i) => (
				<Box key={i} size={[0.3, 1.0 + (i % 2) * 0.2, 0.6]} color={c} position={[5.2 + i * 0.36, 7.0 + (i % 2) * 0.1, -4.1]} r={0.02} />
			))}
		</group>
	);
};

export const Environment: React.FC<{env: EnvName} & EnvProps> = ({env, ...p}) => {
	switch (env) {
		case 'town_square':
			return <TownSquare {...p} />;
		case 'suburban_street':
			return <SuburbanStreet {...p} />;
		case 'water_tower':
			return <WaterTower {...p} />;
		case 'school_hallway':
			return <SchoolHallway {...p} />;
		case 'park_tree':
			return <ParkTree {...p} />;
		case 'storm_sky':
			return <StormSky {...p} />;
		case 'bedroom':
			return <Bedroom {...p} />;
	}
	return <ExtraEnvironment env={env} {...p} />;
};
