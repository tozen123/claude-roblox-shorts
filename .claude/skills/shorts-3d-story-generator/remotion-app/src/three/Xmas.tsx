import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {Lighting} from '../types/storyboard';
import {seeded} from '../types/storyboard';
import {Box} from './common';
import {isDark} from './Scenery';

/* Christmas kit: wearables (elf hat + pointy ears, Santa hat + belt), a decorated tree, a sleigh pulled by
 * reindeer (parked or flying), presents, coal sacks, a snowman and a door wreath. */

type V = [number, number, number];

/* ------------------------------------------------------------------ wearables */
/** Head wearables. Dimensions come from the rig (head radius, head centre above the neck, half height). */
export const XmasHead: React.FC<{list: string[]; skin: string; hr: number; cy: number; hh: number; t: number}> = ({list, skin, hr, cy, hh, t}) => {
	const top = cy + hh;
	return (
		<group>
			{list.includes('elf_ears')
				? [-1, 1].map((sd) => (
						<group key={sd} position={[sd * (hr - 0.02), cy + 0.03, -0.02]} rotation={[0, 0, sd * -1.05]}>
							<mesh position={[0, 0.16, 0]} scale={[1, 1, 0.45]}>
								<coneGeometry args={[0.095, 0.36, 12]} />
								<meshStandardMaterial color={skin} roughness={0.6} />
							</mesh>
						</group>
					))
				: null}
			{list.includes('elf_hat') ? (
				<group position={[0, top - 0.05, -0.02]} rotation={[-0.32 + Math.sin(t * 2.3) * 0.04, 0, Math.sin(t * 1.7) * 0.05]}>
					<mesh position={[0, 0.02, 0]}>
						<cylinderGeometry args={[hr + 0.04, hr + 0.045, 0.12, 28]} />
						<meshStandardMaterial color="#D62828" roughness={0.6} />
					</mesh>
					<mesh position={[0, 0.46, 0]}>
						<coneGeometry args={[hr + 0.03, 0.78, 28]} />
						<meshStandardMaterial color="#2D9B4E" roughness={0.7} />
					</mesh>
					<mesh position={[0, 0.88, 0]}>
						<sphereGeometry args={[0.07, 12, 10]} />
						<meshStandardMaterial color="#F2C14E" metalness={0.8} roughness={0.2} />
					</mesh>
				</group>
			) : null}
			{list.includes('santa_hat') ? (
				<group position={[0, top - 0.06, 0]} rotation={[-0.15, 0, 0]}>
					<mesh position={[0, 0.03, 0]}>
						<torusGeometry args={[hr + 0.03, 0.08, 10, 30]} />
						<meshStandardMaterial color="#FFFFFF" roughness={0.95} />
					</mesh>
					<mesh position={[0, 0.03, 0]} rotation={[Math.PI / 2, 0, 0]}>
						<torusGeometry args={[hr + 0.03, 0.08, 10, 30]} />
						<meshStandardMaterial color="#FFFFFF" roughness={0.95} />
					</mesh>
					{/* a floppy tip: two cone segments, the second bent over to the side */}
					<mesh position={[0, 0.28, -0.02]}>
						<cylinderGeometry args={[0.15, hr + 0.02, 0.42, 24]} />
						<meshStandardMaterial color="#C8102E" roughness={0.75} />
					</mesh>
					<group position={[0, 0.48, -0.03]} rotation={[0, 0, -1.0 + Math.sin(t * 2) * 0.05]}>
						<mesh position={[0, 0.17, 0]}>
							<coneGeometry args={[0.15, 0.36, 20]} />
							<meshStandardMaterial color="#C8102E" roughness={0.75} />
						</mesh>
						<mesh position={[0, 0.36, 0]}>
							<sphereGeometry args={[0.1, 14, 10]} />
							<meshStandardMaterial color="#FFFFFF" roughness={0.95} />
						</mesh>
					</group>
				</group>
			) : null}
		</group>
	);
};

/** Body wearables: Santa's black belt with a gold buckle and white fur trim down the coat front + hem. */
export const XmasBody: React.FC<{list: string[]; stud: number}> = ({list, stud}) =>
	list.includes('santa_belt') ? (
		<group position={[0, 2.35 * stud, 0]}>
			<Box size={[2 * stud + 0.04, 0.16, stud + 0.04]} color="#15161A" r={0.03} roughness={0.35} />
			<Box size={[0.24, 0.2, 0.05]} color="#F2C14E" position={[0, 0, stud / 2 + 0.03]} r={0.02} roughness={0.2} />
			<Box size={[0.14, 0.1, 0.06]} color="#15161A" position={[0, 0, stud / 2 + 0.045]} r={0.01} />
			<Box size={[0.2, 1.55 * stud, 0.04]} color="#FFFFFF" position={[0, 0.62 * stud, stud / 2 + 0.03]} r={0.02} roughness={0.95} />
			<Box size={[2 * stud + 0.06, 0.14, stud + 0.06]} color="#FFFFFF" position={[0, -0.32 * stud, 0]} r={0.04} roughness={0.95} />
		</group>
	) : null;

const noteCache = new Map<string, THREE.CanvasTexture>();
const noteTexture = (text: string) => {
	const hit = noteCache.get(text);
	if (hit) return hit;
	const c = document.createElement('canvas');
	c.width = 512;
	c.height = 680;
	const g = c.getContext('2d')!;
	g.fillStyle = '#FFFDF4';
	g.fillRect(0, 0, 512, 680);
	g.strokeStyle = '#A9C7EA';
	g.lineWidth = 3;
	for (let y = 120; y < 680; y += 56) {
		g.beginPath();
		g.moveTo(24, y);
		g.lineTo(488, y);
		g.stroke();
	}
	g.strokeStyle = '#E98A8A';
	g.beginPath();
	g.moveTo(70, 0);
	g.lineTo(70, 680);
	g.stroke();
	g.fillStyle = '#9AA0A6';
	g.fillRect(230, 6, 52, 14); // the staple
	const lines = text.split('\n');
	lines.forEach((ln, i) => {
		const head = i === 0;
		g.fillStyle = head ? '#1B3A8C' : ln.includes('!') || ln.includes('<3') ? '#D62828' : '#1B1B1F';
		g.font = `${head ? 800 : 700} ${head ? 52 : 46}px "Comic Sans MS", "Segoe Print", cursive`;
		g.fillText(ln, head ? 90 : 90, 100 + i * 56 + (head ? 0 : 6), 400);
	});
	const tex = new THREE.CanvasTexture(c);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.anisotropy = 8;
	noteCache.set(text, tex);
	return tex;
};

/** A sheet of lined paper with handwritten lines (first line = the heading); `\n` separates lines. */
export const Note: React.FC<{position: V; rotY?: number; tilt?: number; text: string; size?: number; t?: number}> = ({position, rotY = 0, tilt = 0, text, size = 1, t = 0}) => (
	<group position={position} rotation={[tilt, rotY, Math.sin(t * 2.1) * 0.03]} scale={size}>
		<mesh>
			<planeGeometry args={[1.5, 2.0]} />
			<meshStandardMaterial map={noteTexture(text)} roughness={0.9} side={2} />
		</mesh>
		{[0.012, 0.024, 0.036].map((d, k) => (
			<mesh key={k} position={[0.02 * (k + 1), -0.02 * (k + 1), -d]}>
				<planeGeometry args={[1.5, 2.0]} />
				<meshStandardMaterial color="#F1EDE0" roughness={1} side={2} />
			</mesh>
		))}
	</group>
);

/* ------------------------------------------------------------------ tree */
/** A big decorated Christmas tree: layered pine tiers dusted with snow, ornaments, a spiral of twinkling
 * lights, a glowing star and presents underneath. Base at y 0; ~ (scale x 4.6) tall. */
export const XmasTree: React.FC<{position: V; scale?: number; t: number; lighting: Lighting; seed?: number}> = ({position, scale = 1, t, lighting, seed = 3}) => {
	const night = isDark(lighting) || lighting === 'golden';
	const tiers = [
		[1.75, 1.5, 0.75],
		[1.42, 1.35, 1.65],
		[1.08, 1.2, 2.45],
		[0.74, 1.05, 3.15],
		[0.42, 0.8, 3.75],
	];
	const orn = useMemo(() => {
		const r = seeded(seed);
		return Array.from({length: 46}, () => {
			const y = 0.6 + r() * 3.3;
			const rad = Math.max(0.15, 1.75 * (1 - (y - 0.4) / 3.9)) * 0.98;
			const a = r() * Math.PI * 2;
			return {p: [Math.sin(a) * rad, y, Math.cos(a) * rad] as V, c: ['#D62828', '#F2C14E', '#3A86FF', '#E9ECEF', '#B983FF'][Math.floor(r() * 5)], s: 0.08 + r() * 0.05};
		});
	}, [seed]);
	const bulbs = useMemo(
		() =>
			Array.from({length: 70}, (_, i) => {
				const u = i / 70;
				const y = 0.55 + u * 3.4;
				const rad = Math.max(0.12, 1.75 * (1 - (y - 0.4) / 3.9)) + 0.02;
				const a = u * Math.PI * 2 * 5.5;
				return [Math.sin(a) * rad, y, Math.cos(a) * rad] as V;
			}),
		[],
	);
	const star = useMemo(() => {
		const sh = new THREE.Shape();
		for (let i = 0; i < 10; i++) {
			const r = i % 2 ? 0.14 : 0.34;
			const a = (i / 10) * Math.PI * 2;
			if (i === 0) sh.moveTo(Math.sin(a) * r, Math.cos(a) * r);
			else sh.lineTo(Math.sin(a) * r, Math.cos(a) * r);
		}
		sh.closePath();
		const g = new THREE.ExtrudeGeometry(sh, {depth: 0.1, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1});
		g.translate(0, 0, -0.05);
		return g;
	}, []);
	return (
		<group position={position} scale={scale}>
			<mesh position={[0, 0.3, 0]} castShadow>
				<cylinderGeometry args={[0.22, 0.26, 0.6, 12]} />
				<meshStandardMaterial color="#6B4426" roughness={0.9} />
			</mesh>
			<Box size={[1.0, 0.35, 1.0]} color="#C0392B" position={[0, 0.18, 0]} r={0.06} />
			{tiers.map(([r, h, y], i) => (
				<group key={i}>
					<mesh position={[0, y, 0]} castShadow>
						<coneGeometry args={[r, h, 10]} />
						<meshStandardMaterial color={i % 2 ? '#1F6B3A' : '#24793F'} roughness={0.85} flatShading />
					</mesh>
					<mesh position={[0, y + h * 0.18, 0]}>
						<coneGeometry args={[r * 0.66, h * 0.64, 10, 1, true]} />
						<meshStandardMaterial color="#F4F8FC" roughness={1} transparent opacity={0.55} side={2} />
					</mesh>
				</group>
			))}
			{orn.map((o, i) => (
				<mesh key={i} position={o.p}>
					<sphereGeometry args={[o.s, 12, 10]} />
					<meshStandardMaterial color={o.c} metalness={0.6} roughness={0.2} />
				</mesh>
			))}
			{bulbs.map((p, i) => {
				const tw = (Math.sin(t * 4 + i * 1.7) + 1) / 2;
				const c = ['#FFE08A', '#FF6FA8', '#7FE7FF', '#9BFF8A'][i % 4];
				return (
					<mesh key={`b${i}`} position={p}>
						<sphereGeometry args={[0.05, 8, 6]} />
						<meshStandardMaterial color={c} emissive={c} emissiveIntensity={night ? 0.8 + tw * 2.6 : 0.3 + tw * 0.6} />
					</mesh>
				);
			})}
			<group position={[0, 4.55, 0]} rotation={[0, t * 0.6, 0]}>
				<mesh geometry={star}>
					<meshStandardMaterial color="#FFD23F" emissive="#FFC400" emissiveIntensity={night ? 2.6 : 0.9} metalness={0.5} roughness={0.25} />
				</mesh>
			</group>
			{night ? <pointLight position={[0, 2.2, 1.8]} color="#FFD9A0" intensity={18} distance={14} decay={1.6} /> : null}
			{[
				[-1.3, 0.9, '#3A86FF', '#FFD23F'],
				[1.25, 1.1, '#D62828', '#FFFFFF'],
				[0.1, 1.55, '#2D9B4E', '#D62828'],
				[-0.7, -1.3, '#B983FF', '#F2C14E'],
				[1.0, -1.0, '#F2C14E', '#D62828'],
			].map(([x, z, c, rb], i) => (
				<Present key={i} position={[x as number, 0, z as number]} color={c as string} ribbon={rb as string} size={0.5 + (i % 3) * 0.12} rotY={i * 0.7} />
			))}
		</group>
	);
};

export const Present: React.FC<{position: V; color?: string; ribbon?: string; size?: number; rotY?: number}> = ({position, color = '#D62828', ribbon = '#F2C14E', size = 0.6, rotY = 0}) => (
	<group position={position} rotation={[0, rotY, 0]}>
		<Box size={[size, size * 0.8, size]} color={color} position={[0, size * 0.4, 0]} r={0.03} />
		<Box size={[size + 0.02, size * 0.8 + 0.02, size * 0.16]} color={ribbon} position={[0, size * 0.4, 0]} r={0.01} cast={false} />
		<Box size={[size * 0.16, size * 0.8 + 0.02, size + 0.02]} color={ribbon} position={[0, size * 0.4, 0]} r={0.01} cast={false} />
		{[-1, 1].map((sd) => (
			<mesh key={sd} position={[sd * size * 0.13, size * 0.86, 0]} rotation={[0, 0, sd * 0.6]}>
				<torusGeometry args={[size * 0.12, size * 0.035, 6, 14]} />
				<meshStandardMaterial color={ribbon} roughness={0.4} />
			</mesh>
		))}
	</group>
);

/** A burlap sack of coal, lumps spilling out of the top. */
export const CoalSack: React.FC<{position: V; rotY?: number}> = ({position, rotY = 0}) => (
	<group position={position} rotation={[0, rotY, 0]}>
		<mesh position={[0, 0.42, 0]} scale={[0.5, 0.48, 0.42]} castShadow>
			<sphereGeometry args={[1, 14, 10]} />
			<meshStandardMaterial color="#8A6A45" roughness={1} />
		</mesh>
		<mesh position={[0, 0.86, 0]}>
			<cylinderGeometry args={[0.2, 0.3, 0.16, 10]} />
			<meshStandardMaterial color="#7A5C3A" roughness={1} />
		</mesh>
		{Array.from({length: 6}, (_, i) => (
			<mesh key={i} position={[Math.sin(i * 2.1) * 0.13, 0.96 + (i % 2) * 0.05, Math.cos(i * 2.1) * 0.13]} rotation={[i, i * 0.5, 0]}>
				<dodecahedronGeometry args={[0.09, 0]} />
				<meshStandardMaterial color="#1B1B1F" roughness={0.6} />
			</mesh>
		))}
	</group>
);

export const Snowman: React.FC<{position: V; rotY?: number; t: number}> = ({position, rotY = 0, t}) => (
	<group position={position} rotation={[0, rotY, 0]}>
		{[
			[0.75, 0.68],
			[0.55, 1.75],
			[0.4, 2.5],
		].map(([r, y], i) => (
			<mesh key={i} position={[0, y, 0]} castShadow>
				<sphereGeometry args={[r, 20, 16]} />
				<meshStandardMaterial color="#F7FAFD" roughness={1} />
			</mesh>
		))}
		<mesh position={[0, 2.5, 0.42]} rotation={[Math.PI / 2, 0, 0]}>
			<coneGeometry args={[0.06, 0.34, 10]} />
			<meshStandardMaterial color="#F77F00" roughness={0.6} />
		</mesh>
		{[-0.13, 0.13].map((x) => (
			<mesh key={x} position={[x, 2.62, 0.35]}>
				<sphereGeometry args={[0.045, 8, 6]} />
				<meshStandardMaterial color="#111" />
			</mesh>
		))}
		<group position={[0, 2.82, 0]} rotation={[0, 0, Math.sin(t * 1.3) * 0.03]}>
			<mesh position={[0, 0.02, 0]}>
				<cylinderGeometry args={[0.42, 0.42, 0.05, 18]} />
				<meshStandardMaterial color="#1B1B1F" />
			</mesh>
			<mesh position={[0, 0.25, 0]}>
				<cylinderGeometry args={[0.27, 0.27, 0.45, 18]} />
				<meshStandardMaterial color="#1B1B1F" />
			</mesh>
		</group>
		<Box size={[0.85, 0.15, 0.85]} color="#D62828" position={[0, 2.13, 0]} r={0.07} />
		{[-1, 1].map((sd) => (
			<mesh key={sd} position={[sd * 0.8, 1.95, 0]} rotation={[0, 0, sd * -0.9]}>
				<cylinderGeometry args={[0.03, 0.04, 0.9, 6]} />
				<meshStandardMaterial color="#5B3A22" />
			</mesh>
		))}
	</group>
);

/** Door wreath (hang it on a front door). */
export const Wreath: React.FC<{position: V}> = ({position}) => (
	<group position={position}>
		<mesh>
			<torusGeometry args={[0.24, 0.08, 10, 22]} />
			<meshStandardMaterial color="#1F6B3A" roughness={0.9} />
		</mesh>
		{Array.from({length: 7}, (_, i) => (
			<mesh key={i} position={[Math.sin((i / 7) * 6.28) * 0.24, Math.cos((i / 7) * 6.28) * 0.24, 0.07]}>
				<sphereGeometry args={[0.035, 8, 6]} />
				<meshStandardMaterial color="#D62828" />
			</mesh>
		))}
		<Box size={[0.2, 0.12, 0.05]} color="#D62828" position={[0, -0.24, 0.08]} r={0.03} />
	</group>
);

/* ------------------------------------------------------------------ reindeer + sleigh */
/** A reindeer facing +z. `fly` = galloping legs + bobbing (pulling a flying sleigh); otherwise it stands,
 * breathing, ears and tail flicking. Feet at y 0. */
export const Reindeer: React.FC<{position?: V; rotY?: number; t: number; fly?: boolean; seed?: number}> = ({position = [0, 0, 0], rotY = 0, t, fly = false, seed = 0}) => {
	const ph = seed * 1.3;
	const g = fly ? t * 9 + ph : 0;
	const bob = fly ? Math.sin(g * 2) * 0.06 : Math.sin(t * 1.6 + ph) * 0.015;
	const fur = '#8B5A33';
	const dark = '#5C3A1E';
	const leg = (x: number, z: number, k: number) => (
		<group position={[x, 0.95, z]} rotation={[fly ? Math.sin(g + k) * 0.75 : 0, 0, 0]}>
			<mesh position={[0, -0.45, 0]} castShadow>
				<cylinderGeometry args={[0.07, 0.055, 0.9, 8]} />
				<meshStandardMaterial color={fur} roughness={0.8} />
			</mesh>
			<mesh position={[0, -0.9, 0.02]}>
				<boxGeometry args={[0.12, 0.08, 0.16]} />
				<meshStandardMaterial color="#2B1B12" />
			</mesh>
		</group>
	);
	const antler = (sd: number) => (
		<group position={[sd * 0.12, 0.2, -0.05]} rotation={[-0.3, 0, sd * -0.45]}>
			<mesh position={[0, 0.25, 0]}>
				<cylinderGeometry args={[0.025, 0.035, 0.5, 6]} />
				<meshStandardMaterial color="#D9C6A0" roughness={0.8} />
			</mesh>
			{[0.15, 0.3, 0.45].map((y, i) => (
				<mesh key={i} position={[sd * 0.07, y + 0.05, 0.03]} rotation={[0.5, 0, sd * -0.9]}>
					<cylinderGeometry args={[0.018, 0.024, 0.22, 5]} />
					<meshStandardMaterial color="#D9C6A0" roughness={0.8} />
				</mesh>
			))}
		</group>
	);
	return (
		<group position={position} rotation={[0, rotY, 0]}>
			<group position={[0, bob, 0]}>
				<mesh position={[0, 1.15, 0]} scale={[0.36, 0.38, 0.78]} castShadow>
					<sphereGeometry args={[1, 16, 12]} />
					<meshStandardMaterial color={fur} roughness={0.85} />
				</mesh>
				<mesh position={[0, 1.08, 0.05]} scale={[0.3, 0.28, 0.6]}>
					<sphereGeometry args={[1, 14, 10]} />
					<meshStandardMaterial color="#C9A27A" roughness={0.9} />
				</mesh>
				{fly
					? [0, 1, 2].map((k) => (
							<mesh key={`h${k}`} position={[Math.sin(t * 7 + k * 2 + ph) * 0.3, 0.05 - ((t * 1.4 + k / 3) % 1) * 0.6, -0.3 - ((t * 1.4 + k / 3) % 1) * 1.4]}>
								<sphereGeometry args={[0.05, 6, 5]} />
								<meshBasicMaterial color="#FFE9A8" transparent opacity={1 - ((t * 1.4 + k / 3) % 1)} depthWrite={false} />
							</mesh>
						))
					: null}
				{leg(-0.17, 0.42, 0)}
				{leg(0.17, 0.42, Math.PI)}
				{leg(-0.17, -0.45, Math.PI)}
				{leg(0.17, -0.45, 0)}
				<mesh position={[0, 1.35, -0.78]}>
					<sphereGeometry args={[0.1, 10, 8]} />
					<meshStandardMaterial color="#FFFFFF" roughness={1} />
				</mesh>
				{/* neck + head */}
				<group position={[0, 1.35, 0.6]} rotation={[-0.5 + (fly ? Math.sin(g * 2) * 0.05 : 0), 0, 0]}>
					<mesh position={[0, 0.25, 0]}>
						<cylinderGeometry args={[0.13, 0.17, 0.55, 10]} />
						<meshStandardMaterial color={fur} roughness={0.85} />
					</mesh>
					<group position={[0, 0.55, 0.05]} rotation={[0.9, 0, 0]}>
						<mesh scale={[0.17, 0.17, 0.3]}>
							<sphereGeometry args={[1, 14, 10]} />
							<meshStandardMaterial color={fur} roughness={0.85} />
						</mesh>
						<mesh position={[0, -0.02, 0.27]}>
							<sphereGeometry args={[0.06, 10, 8]} />
							<meshStandardMaterial color="#2B1B12" roughness={0.4} />
						</mesh>
						{[-1, 1].map((sd) => (
							<group key={sd}>
								<mesh position={[sd * 0.11, 0.06, 0.1]}>
									<sphereGeometry args={[0.03, 8, 6]} />
									<meshStandardMaterial color="#111" roughness={0.2} />
								</mesh>
								<mesh position={[sd * 0.17, 0.08, -0.05]} rotation={[0, 0, sd * (-1.1 + Math.sin(t * 3 + ph + sd) * 0.15)]}>
									<coneGeometry args={[0.05, 0.18, 8]} />
									<meshStandardMaterial color={dark} roughness={0.85} />
								</mesh>
								{antler(sd)}
							</group>
						))}
					</group>
				</group>
				{/* harness: red collar with gold bells */}
				<mesh position={[0, 1.42, 0.55]} rotation={[1.1, 0, 0]}>
					<torusGeometry args={[0.18, 0.04, 8, 18]} />
					<meshStandardMaterial color="#C8102E" roughness={0.5} />
				</mesh>
				{[-0.12, 0, 0.12].map((x) => (
					<mesh key={x} position={[x, 1.3, 0.68]}>
						<sphereGeometry args={[0.04, 8, 6]} />
						<meshStandardMaterial color="#F2C14E" metalness={0.8} roughness={0.2} />
					</mesh>
				))}
				<Box size={[0.76, 0.08, 0.12]} color="#C8102E" position={[0, 1.15, 0]} r={0.03} cast={false} />
			</group>
		</group>
	);
};

/**
 * Santa's sleigh facing +z: a curled red body with gold trim and scroll runners, a two-seat bench, a sack of
 * presents behind, and (team > 0) reindeer in pairs in front on red reins. Bench top at local y 1.13 (a
 * character sitting in it stands at sleigh y + 1.1). `fly` = galloping team.
 */
export const Sleigh: React.FC<{t: number; fly?: boolean; team?: number; lighting?: Lighting}> = ({t, fly = false, team = 4, lighting = 'day'}) => {
	const night = isDark(lighting) || lighting === 'golden';
	const body = useMemo(() => {
		// side profile (z forward, y up): low seat area, high curled front, raised back
		const sh = new THREE.Shape();
		sh.moveTo(-1.3, 0.45);
		sh.lineTo(1.0, 0.45);
		sh.quadraticCurveTo(1.6, 0.45, 1.65, 1.1);
		sh.quadraticCurveTo(1.7, 1.75, 1.25, 1.85);
		sh.quadraticCurveTo(1.05, 1.6, 1.2, 1.35);
		sh.quadraticCurveTo(1.15, 1.05, 0.65, 1.05);
		sh.lineTo(-0.85, 1.05);
		sh.quadraticCurveTo(-1.05, 1.05, -1.1, 1.7);
		sh.lineTo(-1.35, 1.7);
		sh.closePath();
		const g = new THREE.ExtrudeGeometry(sh, {depth: 1.9, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 12});
		g.translate(0, 0, -0.95);
		g.rotateY(-Math.PI / 2); // profile x -> world z, extrusion -> world x
		return g;
	}, []);
	const runner = useMemo(() => {
		const c = new THREE.CatmullRomCurve3([
			new THREE.Vector3(0, 0.45, -1.2),
			new THREE.Vector3(0, 0.05, -1.0),
			new THREE.Vector3(0, 0.03, 0.9),
			new THREE.Vector3(0, 0.25, 1.6),
			new THREE.Vector3(0, 0.6, 1.75),
			new THREE.Vector3(0, 0.65, 1.5),
		]);
		return new THREE.TubeGeometry(c, 40, 0.05, 8, false);
	}, []);
	return (
		<group>
			<mesh geometry={body} castShadow>
				<meshPhysicalMaterial color="#C1121F" roughness={0.28} clearcoat={1} clearcoatRoughness={0.12} />
			</mesh>
			{/* gold curl on the front scroll + a gold star emblem and a gold band on each side */}
			<mesh position={[0, 1.62, 1.33]} rotation={[0, Math.PI / 2, 0]}>
				<torusGeometry args={[0.22, 0.05, 8, 24, Math.PI * 1.6]} />
				<meshStandardMaterial color="#F2C14E" metalness={0.85} roughness={0.2} />
			</mesh>
			{[-1.0, 1.0].map((x) => (
				<group key={`e${x}`} position={[x, 0.78, 0.1]} rotation={[0, x > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
					<mesh>
						<torusGeometry args={[0.3, 0.035, 8, 28]} />
						<meshStandardMaterial color="#F2C14E" metalness={0.85} roughness={0.2} />
					</mesh>
					<mesh position={[0, 0, 0.01]} rotation={[0, 0, Math.PI / 2]}>
						<cylinderGeometry args={[0.16, 0.16, 0.02, 5]} />
						<meshStandardMaterial color="#FFD23F" emissive="#FFC400" emissiveIntensity={night ? 1.2 : 0.3} metalness={0.6} roughness={0.25} />
					</mesh>
					<Box size={[2.3, 0.07, 0.04]} color="#F2C14E" position={[-0.2, -0.28, 0]} r={0.02} cast={false} />
				</group>
			))}
			{/* front lanterns */}
			{[-0.85, 0.85].map((x) => (
				<group key={`l${x}`} position={[x, 1.3, 0.95]}>
					<mesh position={[0, 0.25, 0]}>
						<cylinderGeometry args={[0.025, 0.025, 0.5, 6]} />
						<meshStandardMaterial color="#2B2B2E" metalness={0.6} />
					</mesh>
					<mesh position={[0, 0.58, 0]}>
						<boxGeometry args={[0.2, 0.26, 0.2]} />
						<meshStandardMaterial color="#FFF1C1" emissive="#FFC94D" emissiveIntensity={night ? 3 : 1.2} />
					</mesh>
					<mesh position={[0, 0.75, 0]}>
						<coneGeometry args={[0.16, 0.12, 4]} />
						<meshStandardMaterial color="#2B2B2E" metalness={0.6} />
					</mesh>
				</group>
			))}
			{/* gold trim along the top edges */}
			{[-0.98, 0.98].map((x) => (
				<Box key={x} size={[0.06, 0.08, 2.0]} color="#F2C14E" position={[x, 1.08, -0.1]} r={0.02} cast={false} />
			))}
			{[-0.8, 0.8].map((x) => (
				<group key={x}>
					<mesh geometry={runner} position={[x, 0, 0]}>
						<meshStandardMaterial color="#F2C14E" metalness={0.8} roughness={0.25} />
					</mesh>
					{[-0.7, 0.6].map((z) => (
						<Box key={z} size={[0.06, 0.45, 0.06]} color="#F2C14E" position={[x, 0.25, z]} r={0.02} cast={false} />
					))}
				</group>
			))}
			{/* bench + backrest (velvet green) */}
			{[-0.46, 0.46].map((x) => (
				<group key={`c${x}`}>
					<Box size={[0.88, 0.2, 0.8]} color="#1F6B3A" position={[x, 1.04, -0.35]} r={0.09} roughness={0.9} />
					<Box size={[0.88, 0.72, 0.18]} color="#1F6B3A" position={[x, 1.46, -0.78]} r={0.09} roughness={0.9} />
					{[-0.2, 0.2].map((dx) => (
						<mesh key={dx} position={[x + dx, 1.5, -0.68]}>
							<sphereGeometry args={[0.035, 8, 6]} />
							<meshStandardMaterial color="#F2C14E" metalness={0.8} roughness={0.2} />
						</mesh>
					))}
				</group>
			))}
			<Box size={[1.95, 0.08, 0.2]} color="#F2C14E" position={[0, 1.84, -0.78]} r={0.03} cast={false} />
			{/* sack of presents */}
			<mesh position={[0, 1.55, -1.12]} scale={[0.6, 0.55, 0.38]} castShadow>
				<sphereGeometry args={[1, 14, 10]} />
				<meshStandardMaterial color="#8A6A45" roughness={1} />
			</mesh>
			<Present position={[-0.3, 1.85, -1.1]} color="#3A86FF" size={0.32} rotY={0.4} />
			<Present position={[0.3, 1.9, -1.05]} color="#2D9B4E" ribbon="#D62828" size={0.28} rotY={-0.3} />
			{night ? <pointLight position={[0, 1.6, 1.6]} color="#FFE1A8" intensity={6} distance={6} decay={1.8} /> : null}
			{fly
				? Array.from({length: 46}, (_, i) => {
						// magic dust streaming back from the runners: born at the sleigh, drifting back + down, twinkling out
						const u = ((t * 0.9 + i / 46) % 1 + 1) % 1;
						const sd = i % 2 ? 1 : -1;
						const c = ['#FFE08A', '#FFFFFF', '#9FE8FF', '#FFC6E0'][i % 4];
						const tw = (Math.sin(t * 9 + i * 2.3) + 1) / 2;
						return (
							<mesh key={`m${i}`} position={[sd * (0.8 + Math.sin(i * 1.7) * 0.25 * u * 3), 0.25 - u * 1.6 + Math.sin(i * 2.1) * 0.3, -1.3 - u * 9]}>
								<sphereGeometry args={[0.07 * (1 - u) + 0.02, 6, 5]} />
								<meshBasicMaterial color={c} transparent opacity={(1 - u) * (0.5 + tw * 0.5)} depthWrite={false} />
							</mesh>
						);
					})
				: null}
			{team > 0 ? (
				<group>
					{Array.from({length: team}, (_, i) => {
						const row = Math.floor(i / 2);
						const x = i % 2 ? 0.55 : -0.55;
						return <Reindeer key={i} position={[x, fly ? Math.sin(t * 2 + row) * 0.08 : 0, 3.0 + row * 2.0]} t={t} fly={fly} seed={i} />;
					})}
					{[-0.55, 0.55].map((x) => (
						<group key={x}>
							<mesh position={[x * 0.9, 1.25, 1.6 + team * 0.5]} rotation={[Math.PI / 2, 0, 0]}>
								<cylinderGeometry args={[0.02, 0.02, 2.6 + team * 1.0, 5]} />
								<meshStandardMaterial color="#C8102E" />
							</mesh>
							{Array.from({length: 6}, (_, k) => (
								<mesh key={k} position={[x * 0.9, 1.2, 0.9 + k * ((1.4 + team) / 6)]}>
									<sphereGeometry args={[0.05, 8, 6]} />
									<meshStandardMaterial color="#F2C14E" metalness={0.85} roughness={0.2} />
								</mesh>
							))}
						</group>
					))}
				</group>
			) : null}
		</group>
	);
};
