import React, {useMemo} from 'react';
import type {Actor, Anim, Character, EnvName, Expression, Lighting, Vec3} from '../types/storyboard';
import {seeded} from '../types/storyboard';
import {BlockyCharacter} from './BlockyCharacter';
import {Box} from './common';

/**
 * The "life" layer: background people going about their day so every set feels inhabited — walkers
 * and joggers crossing, friends chatting, kids playing, someone on a bench, a dog walker, skaters,
 * students at lockers, an audience. Agents stay out of the action area (|x| < 4 near the actors) and
 * are pure functions of time.
 */

type Path = {kind: 'pingpong' | 'circle' | 'static'; a: Vec3; b?: Vec3; speed?: number; radius?: number; face?: number};
type Agent = {seed: number; anim: Anim; path: Path; expr?: Expression; prop?: Actor['prop']; scale?: number; lookAt?: number; dog?: boolean};

const SKIN = ['#F2D3B1', '#E8B98F', '#C98E63', '#8D5A3B', '#FFE0C2', '#F6E7D8'];
const SHIRT = ['#2F6FED', '#F25C9A', '#FFC83D', '#35C27B', '#8E5BEF', '#F2643D', '#27B5C9', '#E84855', '#6C7A89'];
const PANTS = ['#2B2F3A', '#3A3F58', '#4A5568', '#5B4636', '#1F2937'];
const HAIR = ['#3B2A20', '#1E1A17', '#C98B3A', '#8C3B1E', '#E8D08A', '#5A4636'];
const STYLES: Character['hairStyle'][] = ['short', 'long', 'spiky', 'bun', 'cap', 'short', 'long', 'ponytail', 'curly'];
// extras wear the same textured wardrobe as the cast (src/assets/wardrobe.json)
const TOPS = ['tee', 'graphic_tee', 'hoodie', 'zip_hoodie', 'plaid', 'stripes', 'jacket', 'sweater', 'polo', 'denim_jacket', 'floral', 'tee'];
const BOTTOMS = ['jeans', 'jeans', 'slacks', 'cargo', 'sweatpants', 'shorts', 'ripped_jeans'];
const LOGOS = ['star', 'bolt', 'heart', 'flame', 'number:8', 'number:21'];
const FACE_LOOKS = ['classic', 'classic', 'chill', 'cute', 'anime'];
const EXTRAS = ['glasses', 'sunglasses', 'headband', 'backpack', 'scarf', 'beard'];

const person = (seed: number): Character => {
	const r = seeded(seed * 7 + 3);
	const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
	const shirt = pick(SHIRT);
	return {
		id: `life${seed}`, name: 'extra', skin: pick(SKIN), shirt, shirt2: pick(SHIRT), pants: pick(PANTS), hair: pick(HAIR), hairStyle: pick(STYLES), scale: 1,
		shirtStyle: pick(TOPS), shirtLogo: pick(LOGOS), pantsStyle: pick(BOTTOMS), face: pick(FACE_LOOKS), accessories: r() < 0.18 ? [pick(EXTRAS)] : [],
	};
};

const A = (seed: number, anim: Anim, path: Path, extra: Partial<Agent> = {}): Agent => ({seed, anim, path, ...extra});
const walk = (seed: number, a: Vec3, b: Vec3, speed = 1.3, anim: Anim = 'walk', extra: Partial<Agent> = {}) => A(seed, anim, {kind: 'pingpong', a, b, speed}, extra);
const still = (seed: number, anim: Anim, at: Vec3, face = 0, extra: Partial<Agent> = {}) => A(seed, anim, {kind: 'static', a: at, face}, extra);

/** Who lives in each set (positions in set space, floor at y = 0). */
const CAST: Partial<Record<EnvName, Agent[]>> = {
	town_square: [
		walk(1, [-16, 0, -9], [16, 0, -9.5], 1.2),
		walk(2, [15, 0, -12], [-15, 0, -11], 1.0),
		walk(3, [-14, 0, 3], [-14, 0, -16], 2.6, 'run'),
		still(4, 'talk', [9.6, 0, -8], -1.2),
		still(5, 'laugh', [8.4, 0, -8.6], 1.0),
		still(6, 'sit', [-6, 0, -5.5], 0.5),
		still(7, 'cheer', [4.6, 0, -10.5], 0.3),
		still(8, 'wave', [-11.2, 0, -6.6], 0.6),
		walk(9, [12, 0, 2], [12, 0, -14], 1.1, 'walk', {dog: true}),
	],
	suburban_street: [
		walk(11, [8, 0, 0.8], [24, 0, 0.8], 2.4, 'run'),
		walk(12, [-24, 0, 1.2], [-8, 0, 1.2], 1.1, 'walk', {dog: true}),
		still(13, 'wave', [-12, 0, -6.5], 0.2),
		still(14, 'talk', [14, 0, -6], -0.9),
		still(15, 'nod', [15.3, 0, -6.4], 0.9),
		walk(16, [-30, 0, -5.5], [-18, 0, -5.5], 1.0),
	],
	park_tree: [
		walk(21, [-18, 0, -10], [18, 0, -12], 2.2, 'run'),
		still(22, 'sit', [3.6, 0.15, -2.6], -0.25),
		still(23, 'sit', [-7.5, -0.45, 1.5], 0.3),
		still(24, 'talk', [-8.6, -0.45, 1.0], 1.1),
		still(25, 'cheer', [11, 0, -6], -0.4),
		still(26, 'laugh', [13, 0, -7], -1.6),
		walk(27, [-14, 0, -4], [-6, 0, -9], 1.0, 'walk', {dog: true}),
	],
	school_hallway: [
		walk(31, [-3.6, 0, -40], [-3.4, 0, -8], 1.2),
		walk(32, [3.4, 0, -10], [3.6, 0, -42], 1.3),
		still(33, 'talk', [-3.8, 0, -14], 1.6),
		still(34, 'laugh', [-3.0, 0, -15.2], -0.6),
		still(35, 'phone', [3.8, 0, -18], -1.4, {prop: 'phone'}),
		walk(36, [-2.6, 0, -50], [2.6, 0, -24], 1.0),
		still(37, 'reach', [3.9, 0, -26], -1.5),
	],
	storm_sky: [
		walk(41, [-22, 0, 5.6], [-9, 0, 5.6], 2.2, 'run', {prop: 'umbrella'}),
		walk(42, [10, 0, -9.6], [24, 0, -9.6], 1.6, 'walk', {prop: 'umbrella'}),
		walk(43, [-12.5, 0, -16], [-12.5, 0, -40], 1.8, 'run'),
	],
	classroom: [
		still(51, 'sit', [-6, 0.2, -5], 0),
		still(52, 'sit', [6, 0.2, -5], 0),
		still(53, 'talk', [-2, 0.2, -8.2], 0.2),
		still(54, 'laugh', [2, 0.2, -8.2], -0.2),
		still(55, 'sit', [-6, 0.2, -11.4], 0),
		still(56, 'nod', [6, 0.2, -11.4], 0),
		still(57, 'point', [0, 0, -14.4], 0),
	],
	beach: [
		walk(61, [-20, 0, -3], [20, 0, -3.5], 1.0),
		still(62, 'sit', [-6, -0.45, 2], 0.5),
		still(63, 'cheer', [11, 0, -6], -0.3),
		walk(64, [6, 0, -7], [16, 0, -7], 2.4, 'run'),
		still(65, 'lie', [-9, 0, -1], 0.4),
	],
	museum: [
		still(71, 'point', [7.5, 0, -7.5], -0.8),
		still(72, 'nod', [6.3, 0, -6.7], 0.6),
		walk(73, [-16, 0, -6], [-9, 0, -12], 0.8),
	],
	frozen_lake: [
		A(81, 'float', {kind: 'circle', a: [0, -0.9, -10], radius: 7, speed: 0.35}),
		A(82, 'float', {kind: 'circle', a: [0, -0.9, -10], radius: 9, speed: -0.28}),
		still(83, 'wave', [-9, 0, -4], 0.5),
		walk(84, [12, 0, -16], [4, 0, -20], 1.6),
	],
	stage: [
		...Array.from({length: 8}, (_, i) => still(91 + i, i % 3 === 0 ? 'cheer' : i % 3 === 1 ? 'sit' : 'laugh', [-9 + i * 2.5, 0, 9 + (i % 2) * 2], Math.PI)),
	],
};

const loopPos = (p: Path, t: number, seed: number): {pos: Vec3; rot: number} => {
	if (p.kind === 'static' || !p.b) {
		if (p.kind === 'circle') {
			const sp = p.speed ?? 0.3;
			const ang = t * sp + seed;
			const R = p.radius ?? 5;
			return {pos: [p.a[0] + Math.cos(ang) * R, p.a[1], p.a[2] + Math.sin(ang) * R], rot: -ang + (sp > 0 ? Math.PI : 0)};
		}
		return {pos: p.a, rot: p.face ?? 0};
	}
	const len = Math.hypot(p.b[0] - p.a[0], p.b[2] - p.a[2]) || 1;
	const period = (2 * len) / (p.speed ?? 1.2);
	const ph = ((t + seed * 1.37) % period) / period;
	const fwd = ph < 0.5;
	const u = fwd ? ph * 2 : 2 - ph * 2;
	const pos: Vec3 = [p.a[0] + (p.b[0] - p.a[0]) * u, p.a[1], p.a[2] + (p.b[2] - p.a[2]) * u];
	const dir = fwd ? [p.b[0] - p.a[0], p.b[2] - p.a[2]] : [p.a[0] - p.b[0], p.a[2] - p.b[2]];
	return {pos, rot: Math.atan2(dir[0], dir[1])};
};

const Dog: React.FC<{pos: Vec3; rot: number; t: number}> = ({pos, rot, t}) => (
	<group position={[pos[0] + Math.cos(rot) * 0.9, 0, pos[2] - Math.sin(rot) * 0.9]} rotation={[0, rot - Math.PI / 2, 0]}>
		<Box size={[1.0, 0.5, 0.45]} color="#C98E63" position={[0, 0.55 + Math.abs(Math.sin(t * 12)) * 0.05, 0]} r={0.18} />
		<Box size={[0.5, 0.45, 0.45]} color="#C98E63" position={[0.62, 0.9, 0]} r={0.18} />
		{[[-0.32, 0.16], [-0.32, -0.16], [0.32, 0.16], [0.32, -0.16]].map(([x, z], i) => (
			<Box key={i} size={[0.15, 0.38, 0.15]} color="#B07A50" position={[x, 0.19, z]} rotation={[0, 0, Math.sin(t * 12 + i * 1.6) * 0.4]} r={0.05} />
		))}
		<Box size={[0.4, 0.08, 0.08]} color="#C98E63" position={[-0.62, 0.8, 0]} rotation={[0, 0, 0.6 + Math.sin(t * 14) * 0.4]} r={0.03} />
	</group>
);

const LIGHT_ONLY: Partial<Record<EnvName, Lighting[]>> = {museum: ['day', 'golden'], classroom: ['day', 'golden']};

export const Life: React.FC<{env: EnvName; lighting: Lighting; t: number; busy?: number}> = ({env, lighting, t, busy = 1}) => {
	const cast = CAST[env] ?? [];
	const chars = useMemo(() => cast.map((a) => person(a.seed)), [cast]);
	const allowed = LIGHT_ONLY[env];
	if (!cast.length || (allowed && !allowed.includes(lighting))) return null;
	// fewer people out at night and in storms
	const keep = lighting === 'storm' ? 1 : lighting === 'night' ? Math.ceil(cast.length * 0.4) : Math.ceil(cast.length * busy);
	return (
		<group>
			{cast.slice(0, keep).map((ag, i) => {
				const {pos, rot} = loopPos(ag.path, t, ag.seed);
				const actor: Actor = {
					id: chars[i].id,
					pos,
					rotY: rot,
					anim: ag.anim,
					expression: ag.expr ?? (ag.anim === 'laugh' || ag.anim === 'cheer' ? 'happy' : 'neutral'),
					prop: ag.prop ?? 'none',
					flip: false,
					extra: true,
					appear: 'none',
					handFx: 'none',
					frozen: false,
				};
				return (
					<group key={i}>
						<BlockyCharacter character={chars[i]} actor={actor} t={t} p={0} index={i + 20} showTag={false} />
						{ag.dog ? <Dog pos={pos} rot={rot} t={t} /> : null}
					</group>
				);
			})}
		</group>
	);
};
