import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {Lighting} from '../types/storyboard';
import {seeded} from '../types/storyboard';
import {Box, PALETTES} from './common';
import {Ground, House, Tree} from './Environments';
import {Backdrop, Balloons, Building, Bunting, GrassField, Glow, Instanced, StringLights, isDark, type Inst, type V3} from './Scenery';
import {beamTexture, glowTexture} from './textures';

/**
 * Story-relative sets: the references build whatever place the script names (an undersea kingdom,
 * cliffs over a canyon, a museum at night, a frozen lake, a classroom...). Actors stand around the
 * origin facing +Z; the camera looks toward -Z, so set dressing lives at z < -3 or |x| > 7.
 */

type P = {lighting: Lighting; t: number; opts?: Record<string, unknown>};
export const EXTRA_ENVS = ['classroom', 'beach', 'underwater', 'forest', 'cliff', 'museum', 'frozen_lake', 'rooftop', 'stage'] as const;
export type ExtraEnv = (typeof EXTRA_ENVS)[number];

/** Per-set atmosphere overrides (fog colour/range, background, hide the sky dome). */
export const ENV_ATMOS: Partial<Record<string, {fog?: string; near?: number; far?: number; bg?: string; noSky?: boolean}>> = {
	underwater: {fog: '#0F5C86', near: 4, far: 46, bg: '#0B3F63', noSky: true},
	forest: {near: 14, far: 75},
	frozen_lake: {fog: '#DCE9F5', near: 30, far: 120},
	museum: {noSky: true},
	classroom: {noSky: true},
	stage: {noSky: true, bg: '#14121C'},
};

/* ------------------------------------------------------------------ classroom */
const Classroom: React.FC<P> = ({lighting, t}) => {
	const dark = isDark(lighting);
	const desks = useMemo<Inst[]>(() => {
		const out: Inst[] = [];
		for (let r = 0; r < 3; r++)
			for (let c = 0; c < 4; c++) {
				const x = -6 + c * 4;
				const z = -6 - r * 3.2;
				if (Math.abs(x) < 3 && r === 0) continue;
				out.push({p: [x, 1.05, z], s: [1.9, 0.12, 1.2], c: '#C89B62'});
				out.push({p: [x, 0.5, z], s: [1.7, 1.0, 0.1], c: '#5A6372'});
				out.push({p: [x, 0.65, z + 1.0], s: [0.9, 0.1, 0.9], c: '#3D7DD8'});
			}
		return out;
	}, []);
	return (
		<group>
			<Ground color="#B88A5A" size={100} surface="dirt" />
			<Box size={[40, 14, 0.5]} color={dark ? '#7C8094' : '#F3E6C9'} position={[0, 7, -16]} r={0.02} cast={false} />
			<Box size={[40, 0.5, 40]} color={dark ? '#6A6E80' : '#FFFFFF'} position={[0, 14, 2]} r={0.02} cast={false} />
			<Box size={[0.5, 14, 40]} color={dark ? '#7C8094' : '#F3E6C9'} position={[-13, 7, 2]} r={0.02} cast={false} />
			<Box size={[0.5, 14, 40]} color={dark ? '#7C8094' : '#F3E6C9'} position={[13, 7, 2]} r={0.02} cast={false} />
			{/* chalkboard with doodles */}
			<Box size={[12, 4.2, 0.2]} color="#2F5D46" position={[0, 5.2, -15.7]} r={0.05} cast={false} />
			<Box size={[12.4, 0.25, 0.4]} color="#8A5A36" position={[0, 3.05, -15.6]} r={0.03} />
			{[[-4, 6], [-1, 5.6], [2.5, 6.3], [4.2, 4.6]].map(([x, y], i) => (
				<Box key={i} size={[1.6 - i * 0.2, 0.08, 0.05]} color="#F2F2F2" position={[x, y, -15.55]} rotation={[0, 0, (i - 1.5) * 0.15]} r={0.02} cast={false} />
			))}
			{/* windows down the left wall with light shafts */}
			{[-6, 0, 6].map((z, i) => (
				<group key={i} position={[-12.7, 6.5, z]}>
					<Box size={[0.2, 3.6, 3]} color={dark ? '#2B3F8C' : '#9ED4F5'} emissive={dark ? '#2B3F8C' : '#9ED4F5'} emissiveIntensity={0.5} r={0.02} cast={false} />
					{!dark ? (
						<mesh position={[4, -3, 0]} rotation={[0, 0, 0.9]}>
							<planeGeometry args={[9, 3]} />
							<meshBasicMaterial map={beamTexture()} color="#FFF1C8" transparent opacity={0.18} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} />
						</mesh>
					) : null}
				</group>
			))}
			<Instanced items={desks} kind="round" />
			{/* teacher desk, globe, clock, bookshelf */}
			<Box size={[4, 1.4, 1.6]} color="#7A4B2A" position={[7, 0.7, -12]} r={0.05} />
			<mesh position={[7.8, 1.85, -12]}>
				<sphereGeometry args={[0.4, 16, 12]} />
				<meshStandardMaterial color="#3D7DD8" roughness={0.5} />
			</mesh>
			<mesh position={[7, 9.5, -15.6]}>
				<circleGeometry args={[0.9, 24]} />
				<meshStandardMaterial color="#FFFFFF" />
			</mesh>
			<Box size={[0.08, 0.7, 0.04]} color="#222" position={[7, 9.7, -15.5]} rotation={[0, 0, -t * 0.05]} r={0.01} cast={false} />
			<Box size={[3, 4.5, 1]} color="#8A5A36" position={[-10.5, 2.25, -13]} r={0.04} />
			{['#EF476F', '#118AB2', '#FFD166', '#06D6A0', '#B57BFF', '#FF8C42'].map((c, i) => (
				<Box key={i} size={[0.35, 1.1, 0.7]} color={c} position={[-11.6 + i * 0.42, 3.2 - (i % 2) * 1.6, -12.5]} r={0.03} />
			))}
			{[-8, 8].map((x, i) => (
				<Box key={i} size={[3, 0.25, 1.2]} color="#FFFFFF" emissive="#FFF7D6" emissiveIntensity={1.4} position={[x, 13.6, -6]} r={0.05} cast={false} />
			))}
		</group>
	);
};

/* ------------------------------------------------------------------ beach */
const Beach: React.FC<P> = ({lighting, t, opts}) => {
	const P_ = PALETTES[lighting];
	const sea = isDark(lighting) ? '#1D3F6E' : lighting === 'golden' ? '#3F8FB8' : '#2FA8D8';
	// set "baseOpts": {"seaLevel": 1.5, "seaOpacity": 0.5, "omit": ["hut", "pier"]}: a see-through sea people can wade in
	const L = Number(opts?.seaLevel ?? 0);
	const op = Number(opts?.seaOpacity ?? 0.5);
	const omit = (opts?.omit as string[] | undefined) ?? [];
	const deep = L > 0.1;
	const SHORE = -4.6;
	const FLAT = -8.5;
	const slope = Math.hypot(FLAT - SHORE, L);
	const yAt = (z: number) => (!deep ? 0.1 : z <= FLAT ? L + 0.05 : 0.06 + ((SHORE - z) / (SHORE - FLAT)) * L);
	return (
		<group>
			<Ground color={isDark(lighting) ? '#9C8F70' : '#F2DCA0'} surface="sand" />
			{deep ? (
				<group>
					{/* the seabed, seen through the water */}
					<mesh position={[0, 0.02, -40 + (SHORE + 5) / 2]} rotation={[-Math.PI / 2, 0, 0]}>
						<planeGeometry args={[300, 70 + Math.abs(SHORE + 5)]} />
						<meshStandardMaterial color={isDark(lighting) ? '#3E6A73' : '#8FC9C2'} roughness={0.9} />
					</mesh>
					{/* the shelf sloping into the water, then the open sea: translucent, people wade in it */}
					<mesh position={[0, L / 2 + 0.06, (SHORE + FLAT) / 2]} rotation={[-Math.PI / 2 + Math.atan2(L, SHORE - FLAT), 0, 0]} renderOrder={2}>
						<planeGeometry args={[300, slope]} />
						<meshStandardMaterial color={sea} roughness={0.1} metalness={0.15} transparent opacity={op} depthWrite={false} />
					</mesh>
					<mesh position={[0, L + 0.05, FLAT - 35]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
						<planeGeometry args={[300, 70]} />
						<meshStandardMaterial color={sea} roughness={0.1} metalness={0.15} transparent opacity={op} depthWrite={false} />
					</mesh>
				</group>
			) : (
				<mesh position={[0, 0.05, -40]} rotation={[-Math.PI / 2, 0, 0]}>
					<planeGeometry args={[300, 70]} />
					<meshStandardMaterial color={sea} roughness={0.15} metalness={0.2} />
				</mesh>
			)}
			{[0, 1, 2, 3].map((i) => {
				const k = (t * 0.25 + i / 4) % 1;
				const z = -6 - (1 - k) * 22;
				return (
					<Box key={i} size={[120, 0.06, 0.5 + k * 0.4]} color="#FFFFFF" opacity={0.75 * (1 - k)} position={[0, yAt(z), z]} r={0.02} cast={false} />
				);
			})}
			<Box size={[120, 0.04, 1.8]} color="#E2C98D" position={[0, 0.03, -4.5]} r={0.01} cast={false} />
			{/* cliffs at the side, a pier, palm trees, a hut */}
			{[-1, 1].map((sgn) => (
				<group key={sgn} position={[sgn * 26, 0, -18]}>
					<Box size={[16, 14, 30]} color="#A78A6A" position={[0, 7, 0]} r={1.2} />
					<Box size={[16.5, 1.2, 30.5]} color={P_.grass} position={[0, 14.2, 0]} r={0.5} />
				</group>
			))}
			{omit.includes('pier') ? null : <group position={[9, 0, -10]}>
				{Array.from({length: 7}, (_, i) => (
					<Box key={i} size={[2.4, 0.2, 1.4]} color="#9A6B43" position={[0, 1.2, -i * 1.5]} r={0.03} />
				))}
				{Array.from({length: 4}, (_, i) => (
					<Box key={i} size={[0.3, 2.4, 0.3]} color="#7A4B2A" position={[i % 2 ? 1 : -1, 0.2, -i * 3]} r={0.05} />
				))}
			</group>}
			{[[-9, -6], [-13, -2], [12, -1]].map(([x, z], i) => (
				<group key={i} position={[x, 0, z]} rotation={[0, 0, Math.sin(t * 0.8 + i) * 0.03]}>
					{Array.from({length: 6}, (_, k) => (
						<Box key={k} size={[0.55, 1.1, 0.55]} color="#9A7248" position={[k * 0.08, 0.55 + k * 1.05, 0]} r={0.12} />
					))}
					{Array.from({length: 6}, (_, k) => (
						<Box key={`l${k}`} size={[3.2, 0.12, 0.9]} color="#3FA34D" position={[Math.cos(k * 1.05) * 1.3 + 0.5, 6.6, Math.sin(k * 1.05) * 1.3]} rotation={[0, -k * 1.05, -0.35]} r={0.05} />
					))}
				</group>
			))}
			{omit.includes('hut') ? null : <group position={[-6, 0, -12]}>
				<Box size={[4, 2.6, 3]} color="#E8C27A" position={[0, 1.3, 0]} r={0.08} />
				<mesh position={[0, 3.6, 0]} rotation={[0, Math.PI / 4, 0]}>
					<coneGeometry args={[3.4, 2, 4]} />
					<meshStandardMaterial color="#B5503B" flatShading />
				</mesh>
			</group>}
			{omit.includes('umbrellas') ? null : [[4, 3, '#EF476F'], [-3.5, 4.5, '#FFD166']].map(([x, z, c], i) => (
				<group key={i} position={[x as number, 0, z as number]}>
					<Box size={[0.08, 2.6, 0.08]} color="#DDDDDD" position={[0, 1.3, 0]} r={0.02} />
					<mesh position={[0, 2.7, 0]}>
						<coneGeometry args={[1.6, 0.7, 8]} />
						<meshStandardMaterial color={c as string} />
					</mesh>
				</group>
			))}
		</group>
	);
};

/* ------------------------------------------------------------------ underwater */
const Underwater: React.FC<P> = ({t}) => {
	const coral = useMemo<Inst[]>(() => {
		const r = seeded(808);
		const cols = ['#FF6B9D', '#FFB13B', '#B57BFF', '#FF5A5A', '#5CE1C6', '#FFD166'];
		return Array.from({length: 70}, () => {
			const x = (r() - 0.5) * 50;
			const z = -6 - r() * 40;
			const h = 0.6 + r() * 2.6;
			return {p: [x, h / 2, z] as V3, s: [0.4 + r() * 0.8, h, 0.4 + r() * 0.8] as V3, c: cols[Math.floor(r() * cols.length)], ry: r() * 3};
		}).filter((i) => Math.abs(i.p[0]) > 3 || i.p[2] < -9);
	}, []);
	const kelp = useMemo(() => {
		const r = seeded(909);
		return Array.from({length: 22}, () => [(r() - 0.5) * 46, -4 - r() * 30, 4 + r() * 5, r() * 6]);
	}, []);
	return (
		<group>
			<Ground color="#D9C48E" surface="sand" />
			{Array.from({length: 7}, (_, i) => (
				<Box key={i} size={[3 + (i % 3), 1.8, 2.6]} color="#7D8894" position={[-20 + i * 7, 0.6, -14 - (i % 2) * 6]} r={0.8} />
			))}
			<Instanced items={coral} kind="round" />
			{kelp.map((k, i) => (
				<group key={i} position={[k[0], 0, k[1]]} rotation={[0, 0, Math.sin(t * 1.2 + k[3]) * 0.12]}>
					<Box size={[0.25, k[2], 0.12]} color="#3F9E5A" position={[0, k[2] / 2, 0]} r={0.06} />
				</group>
			))}
			{/* sunken ship */}
			<group position={[10, 0, -22]} rotation={[0, -0.5, 0.25]}>
				<Box size={[16, 4, 5]} color="#5B4636" position={[0, 2, 0]} r={0.3} />
				<Box size={[0.4, 9, 0.4]} color="#4A3A2C" position={[-2, 7, 0]} r={0.05} />
			</group>
			{/* palace of shells in the distance */}
			<group position={[-12, 0, -34]}>
				{[0, 1, 2].map((i) => (
					<group key={i} position={[(i - 1) * 6, 0, 0]}>
						<Box size={[3.6, 10 + i * 3, 3.6]} color="#F2D9E6" position={[0, (10 + i * 3) / 2, 0]} r={0.5} />
						<mesh position={[0, 10 + i * 3 + 1.6, 0]}>
							<coneGeometry args={[2.4, 3.4, 12]} />
							<meshStandardMaterial color="#FF9EC0" emissive="#FF9EC0" emissiveIntensity={0.25} />
						</mesh>
					</group>
				))}
			</group>
			{/* god rays from the surface */}
			{[-8, -2, 5, 11].map((x, i) => (
				<mesh key={i} position={[x, 9, -10 - i * 3]} rotation={[0, 0, 0.18 + Math.sin(t * 0.4 + i) * 0.04]}>
					<planeGeometry args={[3.5, 22]} />
					<meshBasicMaterial map={beamTexture()} color="#BFF4FF" transparent opacity={0.16} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} />
				</mesh>
			))}
		</group>
	);
};

/* ------------------------------------------------------------------ forest */
const Forest: React.FC<P> = ({lighting, t}) => {
	const P_ = PALETTES[lighting];
	const trees = useMemo(() => {
		const r = seeded(4040);
		const out: {p: V3; s: number; seed: number}[] = [];
		for (let i = 0; i < 46; i++) {
			const x = (r() - 0.5) * 60;
			const z = -4 - r() * 45;
			if (Math.abs(x) < 4.5 && z > -14) continue;
			out.push({p: [x, 0, z], s: 1.4 + r() * 1.4, seed: 600 + i});
		}
		return out;
	}, []);
	return (
		<group>
			<Ground color={isDark(lighting) ? '#22402F' : '#4C8A3E'} surface="grass" />
			<GrassField lighting={lighting} seed={77} count={260} x={[-25, 25]} z={[-30, 15]} />
			<Box size={[3.2, 0.06, 60]} color={isDark(lighting) ? '#4A4030' : '#9C7A50'} position={[0, 0.03, -20]} r={0.01} cast={false} />
			{trees.map((tr, i) => (
				<Tree key={i} position={tr.p} seed={tr.seed} scale={tr.s} lighting={lighting} t={t} />
			))}
			<Box size={[4.2, 0.8, 0.8]} color="#6E4A2E" position={[5.5, 0.4, -6]} rotation={[0, 0.4, 0]} r={0.35} />
			{[[-4, -5], [3.5, -9], [-6, -11]].map(([x, z], i) => (
				<group key={i} position={[x, 0, z]}>
					<Box size={[0.2, 0.5, 0.2]} color="#F2E3B3" position={[0, 0.25, 0]} r={0.05} />
					<mesh position={[0, 0.55, 0]}>
						<sphereGeometry args={[0.35, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
						<meshStandardMaterial color="#E03A3A" />
					</mesh>
				</group>
			))}
			<Backdrop lighting={lighting} seed={9} treeRadius={55} />
			{isDark(lighting) ? <Glow position={[0, 14, -40]} color="#9FB4FF" size={20} opacity={0.25} /> : <Glow position={[0, 12, -40]} color={P_.key} size={18} opacity={0.2} />}
		</group>
	);
};

/* ------------------------------------------------------------------ cliff over a canyon */
const Cliff: React.FC<P> = ({lighting}) => {
	const P_ = PALETTES[lighting];
	const rock = isDark(lighting) ? '#5A5048' : lighting === 'golden' ? '#C98B5A' : '#B98E68';
	return (
		<group>
			{/* our side: a ledge ending at z = -4.5, then a deep drop */}
			<Box size={[80, 40, 40]} color={rock} position={[0, -20, 15.5]} r={0.6} />
			<Box size={[80, 0.6, 40]} color={P_.grass} position={[0, 0.0, 15.5]} r={0.2} />
			{/* the far side across the gap, with a school/buildings on top */}
			<Box size={[80, 40, 30]} color={rock} position={[0, -27, -48]} r={0.6} />
			<Box size={[80, 0.6, 30]} color={P_.grass} position={[0, -6.7, -48]} r={0.2} />
			{[-12, 0, 12].map((x, i) => (
				<House key={i} position={[x, -6.4, -44]} seed={900 + i} lighting={lighting} scale={1.4} detail={false} />
			))}
			{[-1, 1].map((sgn) => (
				<Box key={sgn} size={[14, 30, 40]} color={rock} position={[sgn * 30, -14, -20]} r={0.8} />
			))}
			{/* river far below */}
			<mesh position={[0, -24, -18]} rotation={[-Math.PI / 2, 0, 0]}>
				<planeGeometry args={[120, 16]} />
				<meshStandardMaterial color="#3FA2D8" roughness={0.2} emissive="#1F6FA0" emissiveIntensity={0.15} />
			</mesh>
			{/* rock strata + a lone tree + a warning sign at the edge */}
			{Array.from({length: 4}, (_, i) => (
				<Box key={i} size={[80.4, 0.5, 0.5]} color="#8A6A4E" position={[0, -2 - i * 3.2, -4.3]} r={0.1} cast={false} />
			))}
			<Tree position={[-6, 0.3, -2.5]} seed={44} scale={1.6} lighting={lighting} />
			<group position={[3.5, 0.3, -3.6]}>
				<Box size={[0.15, 1.6, 0.15]} color="#7A4B2A" position={[0, 0.8, 0]} r={0.03} />
				<Box size={[1.2, 0.7, 0.08]} color="#FFD23F" position={[0, 1.6, 0]} rotation={[0, 0, Math.PI / 4]} r={0.05} />
			</group>
			<Backdrop lighting={lighting} seed={12} radius={130} treeRadius={90} />
		</group>
	);
};

/* ------------------------------------------------------------------ museum at night */
const Museum: React.FC<P> = ({lighting, t}) => {
	const dark = isDark(lighting);
	const floor = useMemo<Inst[]>(() => {
		const out: Inst[] = [];
		for (let i = 0; i < 14; i++) for (let j = 0; j < 10; j++) if ((i + j) % 2 === 0) out.push({p: [-26 + i * 4, 0.02, 8 - j * 4], s: [4, 0.04, 4], c: dark ? '#4A4E5C' : '#E8E4DA'});
		return out;
	}, [dark]);
	return (
		<group>
			<Ground color={dark ? '#30333D' : '#CFCAC0'} size={120} surface="concrete" />
			<Instanced items={floor} kind="box" roughness={0.25} />
			<Box size={[60, 18, 0.6]} color={dark ? '#5A5E70' : '#EDE6D6'} position={[0, 9, -26]} r={0.02} cast={false} />
			<pointLight position={[0, 12, -6]} color={dark ? '#BFD0FF' : '#FFF4D0'} intensity={dark ? 60 : 30} distance={40} decay={1.6} />
			{[-1, 1].map((sgn) => (
				<Box key={sgn} size={[0.6, 18, 60]} color={dark ? '#3C3F4A' : '#EDE6D6'} position={[sgn * 22, 9, -4]} r={0.02} cast={false} />
			))}
			{/* columns */}
			{[-15, -7, 7, 15].map((x, i) => (
				<group key={i} position={[x, 0, -16]}>
					<Box size={[1.6, 14, 1.6]} color={dark ? '#5A5E6C' : '#F5F0E4'} position={[0, 7, 0]} r={0.3} />
					<Box size={[2.2, 0.6, 2.2]} color={dark ? '#4A4E5C' : '#E2DCCD'} position={[0, 14, 0]} r={0.1} />
				</group>
			))}
			{/* dinosaur skeleton */}
			<group position={[-4.5, 0, -14]} rotation={[0, 0.35, 0]}>
				{Array.from({length: 9}, (_, i) => (
					<Box key={i} size={[0.5, 0.5, 0.7]} color="#EFE6D0" position={[-3 + i * 0.8, 4.2 + Math.sin(i * 0.5) * 0.6 + (i === 8 ? 1.2 : 0), 0]} r={0.15} />
				))}
				{Array.from({length: 5}, (_, i) => (
					<Box key={`r${i}`} size={[0.15, 1.6, 1.4]} color="#EFE6D0" position={[-1.5 + i * 0.7, 3.4, 0]} r={0.05} />
				))}
				<Box size={[1.6, 1.0, 0.9]} color="#EFE6D0" position={[4.1, 5.8, 0]} r={0.25} />
				{[[-1.6, 0.4], [-1.6, -0.4], [1.6, 0.4], [1.6, -0.4]].map(([x, z], i) => (
					<Box key={`l${i}`} size={[0.35, 3.8, 0.35]} color="#EFE6D0" position={[x, 1.9, z]} r={0.1} />
				))}
				<Box size={[7.5, 0.4, 3]} color="#5A5E6C" position={[0.5, 0.2, 0]} r={0.05} />
			</group>
			{/* pedestals with a crown under a glass dome, a vase, armour */}
			{[[4.5, -9, 'crown'], [9, -12, 'vase'], [-9, -8, 'armor']].map(([x, z, kind], i) => (
				<group key={i} position={[x as number, 0, z as number]}>
					<Box size={[1.6, 2.2, 1.6]} color={dark ? '#6A6E7C' : '#FFFFFF'} position={[0, 1.1, 0]} r={0.05} />
					{kind === 'crown' ? (
						<>
							<Box size={[0.9, 0.5, 0.9]} color="#FFC83D" position={[0, 2.5, 0]} r={0.08} />
							<mesh position={[0, 2.8, 0]}>
								<sphereGeometry args={[0.9, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
								<meshStandardMaterial color="#CFEFFF" transparent opacity={0.3} roughness={0.05} />
							</mesh>
							<Glow position={[0, 2.6, 0.3]} color="#FFD36B" size={2.2} opacity={0.5} />
						</>
					) : kind === 'vase' ? (
						<Box size={[0.7, 1.1, 0.7]} color="#3D7DD8" position={[0, 2.75, 0]} r={0.3} />
					) : (
						<group position={[0, 2.2, 0]}>
							<Box size={[0.9, 1.0, 0.5]} color="#9AA3B0" position={[0, 1.0, 0]} r={0.1} />
							<Box size={[0.6, 0.6, 0.6]} color="#9AA3B0" position={[0, 1.8, 0]} r={0.15} />
						</group>
					)}
				</group>
			))}
			{/* velvet rope */}
			{[-3, 3].map((x) => (
				<Box key={x} size={[0.15, 1.1, 0.15]} color="#C9A43A" position={[x, 0.55, -4]} r={0.04} />
			))}
			<Box size={[6, 0.12, 0.12]} color="#B2283A" position={[0, 0.9, -4]} r={0.05} />
			{/* moonlight / spotlights */}
			{[-10, 0, 10].map((x, i) => (
				<group key={i}>
					<Box size={[2, 0.3, 1]} color="#FFFFFF" emissive="#FFF4D0" emissiveIntensity={dark ? 0.6 : 1.4} position={[x, 17.5, -8]} r={0.05} cast={false} />
					<mesh position={[x, 9, -8]}>
						<planeGeometry args={[4, 17]} />
						<meshBasicMaterial map={beamTexture()} color={dark ? '#9FB4FF' : '#FFF1C8'} transparent opacity={0.1 + 0.02 * Math.sin(t + i)} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} />
					</mesh>
				</group>
			))}
		</group>
	);
};

/* ------------------------------------------------------------------ frozen lake */
const FrozenLake: React.FC<P> = ({lighting}) => {
	const pines = useMemo(() => {
		const r = seeded(5150);
		return Array.from({length: 38}, () => [(r() - 0.5) * 70, -14 - r() * 30, 1.2 + r() * 1.4] as V3).filter((p) => Math.abs(p[0]) > 4 || p[1] < -18);
	}, []);
	const dark = isDark(lighting);
	return (
		<group>
			<Ground color={dark ? '#B8C6D8' : '#F4F8FC'} surface="snow" />
			<mesh position={[0, 0.03, -6]} rotation={[-Math.PI / 2, 0, 0]}>
				<circleGeometry args={[18, 48]} />
				<meshStandardMaterial color={dark ? '#6F8FB8' : '#BFE3F7'} roughness={0.08} metalness={0.25} />
			</mesh>
			{/* cracks + warning flags */}
			{[[2, -4, 0.4], [-3, -9, -0.7], [5, -12, 1.1]].map(([x, z, r], i) => (
				<Box key={i} size={[3.5, 0.02, 0.06]} color="#FFFFFF" position={[x, 0.06, z]} rotation={[0, r, 0]} r={0.01} cast={false} />
			))}
			{[[-6, -12], [7, -15], [0, -20]].map(([x, z], i) => (
				<group key={i} position={[x, 0, z]}>
					<Box size={[0.1, 1.8, 0.1]} color="#5A6372" position={[0, 0.9, 0]} r={0.02} />
					<Box size={[0.8, 0.5, 0.04]} color="#E03A3A" position={[0.4, 1.55, 0]} r={0.02} />
				</group>
			))}
			{pines.map((p, i) => (
				<group key={i} position={[p[0], 0, p[1]]} scale={p[2]}>
					<Box size={[0.4, 1.2, 0.4]} color="#6E4A2E" position={[0, 0.6, 0]} r={0.08} />
					{[0, 1, 2].map((k) => (
						<mesh key={k} position={[0, 1.6 + k * 1.1, 0]}>
							<coneGeometry args={[1.6 - k * 0.4, 1.6, 6]} />
							<meshStandardMaterial color={k === 2 ? '#F4F8FC' : '#2F6B4F'} flatShading />
						</mesh>
					))}
				</group>
			))}
			<group position={[-11, 0, 4]}>
				<Box size={[5, 2.2, 3]} color="#E8B04A" position={[0, 1.6, 0]} r={0.2} />
				{[-1.6, 1.6].map((x) => (
					<Box key={x} size={[0.9, 0.9, 0.4]} color="#1B1F2A" position={[x, 0.45, 1.5]} r={0.3} />
				))}
				<Box size={[4.6, 0.6, 0.1]} color="#1B1F2A" position={[0, 2.1, 1.52]} r={0.05} />
			</group>
			<Backdrop lighting={lighting} seed={15} />
		</group>
	);
};

/* ------------------------------------------------------------------ city rooftop */
const ROOF_LIGHTS: [V3, V3][] = [[[-6, 3.2, -5], [6, 3.4, -5]]];
const Rooftop: React.FC<P> = ({lighting, t}) => {
	const dark = isDark(lighting);
	return (
		<group>
			<Box size={[30, 1, 22]} color="#7A7F8C" position={[0, -0.5, -3]} r={0.05} />
			<Box size={[30, 40, 22]} color="#4A4E5C" position={[0, -21, -3]} r={0.05} cast={false} />
			{[-1, 1].map((sgn) => (
				<Box key={sgn} size={[0.3, 1.1, 22]} color="#5A6372" position={[sgn * 15, 0.55, -3]} r={0.03} />
			))}
			<Box size={[30, 1.1, 0.3]} color="#5A6372" position={[0, 0.55, -14]} r={0.03} />
			{[[-9, -9], [-5, -11], [8, -10]].map(([x, z], i) => (
				<group key={i} position={[x, 0, z]}>
					<Box size={[2.4, 1.6, 2]} color="#B8BDC8" position={[0, 0.8, 0]} r={0.1} />
					<mesh position={[0, 1.65, 0]} rotation={[-Math.PI / 2, 0, t * 6 + i]}>
						<circleGeometry args={[0.7, 6]} />
						<meshStandardMaterial color="#5A6372" />
					</mesh>
				</group>
			))}
			<group position={[10, 0, -6]}>
				{[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => (
					<Box key={i} size={[0.25, 3, 0.25]} color="#5A3E2B" position={[x, 1.5, z]} r={0.04} />
				))}
				<mesh position={[0, 4.4, 0]}>
					<cylinderGeometry args={[1.8, 1.8, 2.8, 16]} />
					<meshStandardMaterial color="#8A5A36" roughness={0.9} />
				</mesh>
			</group>
			<Box size={[0.15, 7, 0.15]} color="#5A6372" position={[-12, 3.5, -12]} r={0.03} />
			<Box size={[0.3, 0.3, 0.3]} color="#FF3B30" emissive="#FF3B30" emissiveIntensity={2} position={[-12, 7.1, -12]} r={0.1} cast={false} />
			<StringLights segments={ROOF_LIGHTS} lighting={lighting} t={t} sag={0.5} per={12} force={dark} />
			{/* skyline all around */}
			{Array.from({length: 14}, (_, i) => {
				const a = (i / 14) * Math.PI * 2;
				const d = 45 + (i % 3) * 8;
				return <Building key={i} position={[Math.cos(a) * d, -18, Math.sin(a) * d - 8]} size={[10, 30 + (i % 4) * 8, 8]} color={dark ? '#2C3240' : '#7C8494'} lighting={lighting} seed={i + 30} />;
			})}
		</group>
	);
};

/* ------------------------------------------------------------------ stage (talent show / parade / ceremony) */
const STAGE_BUNT: [V3, V3] = [[-9, 9.5, -5], [9, 9.5, -5]];
const Stage: React.FC<P> = ({lighting, t}) => {
	const seats = useMemo<Inst[]>(() => {
		const out: Inst[] = [];
		for (let r = 0; r < 5; r++) for (let c = 0; c < 14; c++) out.push({p: [-13 + c * 2, 0.5, 9 + r * 2], s: [1.6, 1.0, 1.4], c: '#8E2A3A'});
		return out;
	}, []);
	return (
		<group>
			<Ground color="#2A2530" size={120} />
			<Box size={[24, 1.2, 12]} color="#8A5A36" position={[0, 0.6, -3]} r={0.05} />
			<Box size={[24.4, 0.2, 12.4]} color="#6E4A2E" position={[0, 1.25, -3]} r={0.03} cast={false} />
			<Box size={[30, 18, 0.5]} color="#3B1020" position={[0, 9, -9.5]} r={0.02} cast={false} />
			{[-1, 1].map((sgn) => (
				<group key={sgn}>
					{Array.from({length: 5}, (_, i) => (
						<Box key={i} size={[1.2, 15, 0.6]} color="#B2283A" position={[sgn * (13 - i * 1.1), 7.5, -8.5 + i * 0.1]} rotation={[0, 0, Math.sin(t * 0.7 + i) * 0.01]} r={0.3} />
					))}
				</group>
			))}
			<Bunting a={STAGE_BUNT[0]} b={STAGE_BUNT[1]} t={t} n={16} sag={1.2} />
			{/* spotlights sweeping */}
			{[-6, 6].map((x, i) => {
				const sw = Math.sin(t * 0.8 + i * 2) * 0.35;
				return (
					<group key={i} position={[x, 16, 6]} rotation={[0.55, 0, sw]}>
						<mesh position={[0, -9, 0]}>
							<coneGeometry args={[2.6, 18, 20, 1, true]} />
							<meshBasicMaterial color="#FFF4D0" transparent opacity={0.08} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} />
						</mesh>
					</group>
				);
			})}
			<mesh position={[0, 1.36, -2]} rotation={[-Math.PI / 2, 0, 0]}>
				<circleGeometry args={[3.2, 32]} />
				<meshBasicMaterial map={glowTexture()} color="#FFF4D0" transparent opacity={0.4} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
			</mesh>
			<Instanced items={seats} kind="round" />
			<Balloons position={[-10, 1.2, -6]} t={t} seed={4} height={4.4} />
			<Balloons position={[10, 1.2, -6]} t={t} seed={5} height={4.4} />
			<Glow position={[0, 10, -8]} color={lighting === 'night' ? '#FF9EC0' : '#FFD36B'} size={14} opacity={0.18} />
		</group>
	);
};

export const ENV2_FLOOR: Record<ExtraEnv, number> = {
	classroom: 0, beach: 0, underwater: 0, forest: 0, cliff: 0.3, museum: 0, frozen_lake: 0, rooftop: 0, stage: 1.3,
};
export const ENV2_INTERIOR: Record<ExtraEnv, boolean> = {
	classroom: true, beach: false, underwater: false, forest: false, cliff: false, museum: true, frozen_lake: false, rooftop: false, stage: true,
};

export const ExtraEnvironment: React.FC<{env: string} & P> = ({env, ...p}) => {
	switch (env) {
		case 'classroom':
			return <Classroom {...p} />;
		case 'beach':
			return <Beach {...p} />;
		case 'underwater':
			return <Underwater {...p} />;
		case 'forest':
			return <Forest {...p} />;
		case 'cliff':
			return <Cliff {...p} />;
		case 'museum':
			return <Museum {...p} />;
		case 'frozen_lake':
			return <FrozenLake {...p} />;
		case 'rooftop':
			return <Rooftop {...p} />;
		case 'stage':
			return <Stage {...p} />;
	}
	return null;
};

/* ------------------------------------------------------------------ decor themes (any set) */
export const DECOR = ['halloween', 'winter', 'party', 'spooky'] as const;
const HALLOWEEN_LIGHTS: [V3, V3][] = [[[-10, 5, -6], [10, 5, -6]]];
const HALLOWEEN_COLORS = ['#FF7A1A', '#B57BFF'];

export const Decor: React.FC<{decor: string; t: number; lighting: Lighting}> = ({decor, t, lighting}) => {
	if (decor === 'halloween') {
		return (
			<group>
				{[[-4.2, -3], [4.4, -3.4], [-5.5, 0.8], [5.6, 0.6], [-2.2, -5.5], [2.6, -5.8]].map(([x, z], i) => (
					<group key={i} position={[x, 0, z]}>
						<mesh position={[0, 0.45, 0]} scale={[1, 0.8, 1]}>
							<sphereGeometry args={[0.55, 14, 10]} />
							<meshStandardMaterial color="#FF7A1A" emissive="#FF7A1A" emissiveIntensity={isDark(lighting) ? 0.5 : 0.1} roughness={0.6} />
						</mesh>
						<Box size={[0.1, 0.25, 0.1]} color="#3F6B2F" position={[0, 0.95, 0]} r={0.03} />
						{isDark(lighting) ? <Glow position={[0, 0.5, 0.4]} color="#FFA24A" size={1.6 + Math.sin(t * 9 + i) * 0.1} opacity={0.8} /> : null}
					</group>
				))}
				<StringLights segments={HALLOWEEN_LIGHTS} lighting={lighting} t={t} colors={HALLOWEEN_COLORS} force />
			</group>
		);
	}
	if (decor === 'party') {
		return (
			<group>
				<Bunting a={[-10, 6, -5]} b={[10, 6, -5]} t={t} n={16} />
				<Balloons position={[-7.5, 0, -3]} t={t} seed={2} />
				<Balloons position={[7.5, 0, -3]} t={t} seed={6} />
			</group>
		);
	}
	if (decor === 'winter') {
		return (
			<group>
				{Array.from({length: 10}, (_, i) => (
					<Box key={i} size={[3 + (i % 3), 0.5, 2]} color="#F4F8FC" position={[-18 + i * 4, 0.2, -6 - (i % 2) * 3]} r={0.25} cast={false} />
				))}
			</group>
		);
	}
	if (decor === 'spooky') {
		return (
			<group>
				{[[-8, -6], [8, -7], [-12, -12]].map(([x, z], i) => (
					<group key={i} position={[x, 0, z]}>
						<Box size={[0.5, 5, 0.5]} color="#3A3330" position={[0, 2.5, 0]} r={0.1} />
						<Box size={[2.2, 0.25, 0.25]} color="#3A3330" position={[0.8, 4.2, 0]} rotation={[0, 0, 0.6]} r={0.06} />
						<Box size={[1.8, 0.22, 0.22]} color="#3A3330" position={[-0.7, 3.4, 0]} rotation={[0, 0, -0.7]} r={0.06} />
					</group>
				))}
			</group>
		);
	}
	return null;
};

