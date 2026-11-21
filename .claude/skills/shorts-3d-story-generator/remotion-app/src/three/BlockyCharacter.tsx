import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {Actor, Anim, Character, Expression} from '../types/storyboard';
import {Box, easeInOut, lerp} from './common';

/* ------------------------------------------------------------------ */
/* Canvas2D face textures (cached per expression + blink state)        */
/* ------------------------------------------------------------------ */

const texCache = new Map<string, THREE.CanvasTexture>();

const drawFace = (ctx: CanvasRenderingContext2D, e: Expression, blink: boolean) => {
	const S = 256;
	ctx.clearRect(0, 0, S, S);
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
	const eyeY = 112;
	const eyeDX = 56;
	const big = e === 'shocked' || e === 'excited';
	const eyeR = big ? 37 : 31;

	const eye = (cx: number) => {
		if (blink || e === 'crying') {
			// closed / squeezed eye
			ctx.strokeStyle = '#141414';
			ctx.lineWidth = 9;
			ctx.beginPath();
			if (e === 'crying') {
				ctx.moveTo(cx - 22, eyeY - 6);
				ctx.quadraticCurveTo(cx, eyeY + 14, cx + 22, eyeY - 6);
			} else {
				ctx.moveTo(cx - 22, eyeY);
				ctx.lineTo(cx + 22, eyeY);
			}
			ctx.stroke();
			return;
		}
		if (e === 'happy') {
			// smiling arcs ^ ^ would hide the signature big eyes; keep round eyes with a cheek lift
		}
		ctx.fillStyle = '#141414';
		ctx.beginPath();
		ctx.ellipse(cx, eyeY, eyeR * 0.92, eyeR, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = '#FFFFFF';
		ctx.beginPath();
		ctx.arc(cx - eyeR * 0.3, eyeY - eyeR * 0.35, eyeR * 0.28, 0, Math.PI * 2);
		ctx.fill();
		ctx.beginPath();
		ctx.arc(cx + eyeR * 0.3, eyeY + eyeR * 0.3, eyeR * 0.13, 0, Math.PI * 2);
		ctx.fill();
		if (e === 'sad') {
			// watery lower lid
			ctx.fillStyle = 'rgba(120,190,255,0.9)';
			ctx.beginPath();
			ctx.ellipse(cx, eyeY + eyeR * 0.72, eyeR * 0.6, eyeR * 0.22, 0, 0, Math.PI * 2);
			ctx.fill();
		}
	};
	eye(128 - eyeDX);
	eye(128 + eyeDX);

	// brows
	const brow = (cx: number, dir: number) => {
		ctx.strokeStyle = '#141414';
		ctx.lineWidth = 8;
		ctx.beginPath();
		const y = eyeY - eyeR - 16;
		let inner = 0;
		let outer = 0;
		if (e === 'angry') {
			inner = 16;
			outer = -8;
		} else if (e === 'sad' || e === 'crying') {
			inner = -12;
			outer = 8;
		} else if (e === 'shocked') {
			inner = -14;
			outer = -14;
		} else if (e === 'excited') {
			inner = -8;
			outer = -6;
		} else if (e === 'neutral') {
			inner = 2;
			outer = 2;
		}
		ctx.moveTo(cx - dir * 24, y + outer);
		ctx.lineTo(cx + dir * 22, y + inner);
		ctx.stroke();
	};
	brow(128 - eyeDX, 1);
	brow(128 + eyeDX, -1);

	// mouth
	ctx.strokeStyle = '#141414';
	ctx.fillStyle = '#141414';
	ctx.lineWidth = 9;
	const my = 196;
	ctx.beginPath();
	switch (e) {
		case 'happy':
			ctx.moveTo(92, my - 8);
			ctx.quadraticCurveTo(128, my + 28, 164, my - 8);
			ctx.stroke();
			break;
		case 'excited':
			ctx.moveTo(88, my - 12);
			ctx.quadraticCurveTo(128, my + 52, 168, my - 12);
			ctx.closePath();
			ctx.fill();
			ctx.fillStyle = '#FF6B81';
			ctx.beginPath();
			ctx.ellipse(128, my + 14, 18, 9, 0, 0, Math.PI * 2);
			ctx.fill();
			break;
		case 'neutral':
			ctx.moveTo(106, my);
			ctx.lineTo(150, my);
			ctx.stroke();
			break;
		case 'sad':
			ctx.moveTo(98, my + 12);
			ctx.quadraticCurveTo(128, my - 14, 158, my + 12);
			ctx.stroke();
			break;
		case 'shocked':
			ctx.ellipse(128, my + 4, 17, 24, 0, 0, Math.PI * 2);
			ctx.fill();
			break;
		case 'crying':
			ctx.moveTo(94, my + 16);
			ctx.quadraticCurveTo(128, my - 22, 162, my + 16);
			ctx.quadraticCurveTo(128, my + 2, 94, my + 16);
			ctx.fill();
			ctx.stroke();
			break;
		case 'angry':
			ctx.moveTo(98, my + 10);
			ctx.quadraticCurveTo(128, my - 8, 158, my + 10);
			ctx.stroke();
			break;
	}

	if (e === 'crying') {
		ctx.fillStyle = 'rgba(96,180,255,0.95)';
		for (const cx of [128 - eyeDX, 128 + eyeDX]) {
			ctx.beginPath();
			ctx.roundRect(cx - 9, eyeY + 6, 18, 86, 9);
			ctx.fill();
		}
	}
	if (e === 'happy' || e === 'excited') {
		ctx.fillStyle = 'rgba(255,120,140,0.42)';
		for (const cx of [128 - eyeDX - 28, 128 + eyeDX + 28]) {
			ctx.beginPath();
			ctx.ellipse(cx, eyeY + 44, 17, 10, 0, 0, Math.PI * 2);
			ctx.fill();
		}
	}
};

export const faceTexture = (e: Expression, blink: boolean) => {
	const key = `face|${e}|${blink ? 1 : 0}`;
	let t = texCache.get(key);
	if (!t) {
		const c = document.createElement('canvas');
		c.width = 256;
		c.height = 256;
		drawFace(c.getContext('2d')!, e, blink);
		t = new THREE.CanvasTexture(c);
		t.colorSpace = THREE.SRGBColorSpace;
		t.anisotropy = 4;
		texCache.set(key, t);
	}
	return t;
};

export const tagTexture = (text: string, color: string) => {
	const key = `tag|${text}|${color}`;
	let t = texCache.get(key);
	if (!t) {
		const c = document.createElement('canvas');
		c.width = 512;
		c.height = 256;
		const ctx = c.getContext('2d')!;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		const size = text.length > 4 ? 120 : text.length > 2 ? 150 : 180;
		ctx.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
		ctx.shadowColor = color;
		for (const blur of [60, 36, 18]) {
			ctx.shadowBlur = blur;
			ctx.fillStyle = color;
			ctx.fillText(text, 256, 132);
		}
		ctx.shadowBlur = 0;
		ctx.lineWidth = 10;
		ctx.strokeStyle = 'rgba(10,20,40,0.85)';
		ctx.strokeText(text, 256, 132);
		ctx.fillStyle = '#FFFFFF';
		ctx.fillText(text, 256, 132);
		t = new THREE.CanvasTexture(c);
		t.colorSpace = THREE.SRGBColorSpace;
		texCache.set(key, t);
	}
	return t;
};

/* ------------------------------------------------------------------ */
/* Procedural pose library — pure functions of time                    */
/* ------------------------------------------------------------------ */

type Pose = {
	y: number;
	rotX: number;
	rotZ: number;
	headX: number;
	headY: number;
	headZ: number;
	armL: [number, number];
	armR: [number, number];
	legL: number;
	legR: number;
	breathe: number;
};

const basePose = (t: number, ph: number): Pose => ({
	y: 0,
	rotX: 0,
	rotZ: 0,
	headX: 0,
	headY: Math.sin(t * 0.7 + ph) * 0.05,
	headZ: Math.sin(t * 0.9 + ph) * 0.02,
	armL: [Math.sin(t * 1.3 + ph) * 0.04, -0.07 - Math.sin(t * 2.1 + ph) * 0.02],
	armR: [-Math.sin(t * 1.3 + ph) * 0.04, 0.07 + Math.sin(t * 2.1 + ph) * 0.02],
	legL: 0,
	legR: 0,
	breathe: 1 + Math.sin(t * 2.1 + ph) * 0.018,
});

export const poseFor = (anim: Anim, t: number, ph: number): Pose => {
	const p = basePose(t, ph);
	const s = Math.sin;
	switch (anim) {
		case 'idle':
			break;
		case 'walk': {
			const w = s(t * 9 + ph);
			p.legL = w * 0.6;
			p.legR = -w * 0.6;
			p.armL = [-w * 0.5, -0.06];
			p.armR = [w * 0.5, 0.06];
			p.y = Math.abs(Math.cos(t * 9 + ph)) * 0.06;
			break;
		}
		case 'run': {
			const w = s(t * 15 + ph);
			p.legL = w * 0.95;
			p.legR = -w * 0.95;
			p.armL = [-w * 1.0, -0.1];
			p.armR = [w * 1.0, 0.1];
			p.y = Math.abs(Math.cos(t * 15 + ph)) * 0.12;
			p.rotX = 0.2;
			break;
		}
		case 'float':
			p.y = 0.9 + s(t * 1.7 + ph) * 0.22;
			p.rotX = 0.08 + s(t * 1.1 + ph) * 0.04;
			p.rotZ = s(t * 0.8 + ph) * 0.05;
			p.armL = [0.1, -0.75 - s(t * 1.7 + ph) * 0.12];
			p.armR = [0.1, 0.75 + s(t * 1.7 + ph) * 0.12];
			p.legL = 0.18 + s(t * 1.7 + ph) * 0.08;
			p.legR = 0.3 - s(t * 1.7 + ph) * 0.08;
			break;
		case 'wave':
			p.armR = [0, 2.55 + s(t * 10) * 0.32];
			p.headZ = -0.08;
			break;
		case 'cheer': {
			const j = Math.abs(s(t * 6 + ph));
			p.y = j * 0.38;
			p.armL = [-2.75 + s(t * 12 + ph) * 0.15, -0.25];
			p.armR = [-2.75 - s(t * 12 + ph) * 0.15, 0.25];
			p.legL = j * 0.15;
			p.legR = -j * 0.15;
			p.headX = -0.15;
			break;
		}
		case 'laugh':
			p.y = Math.abs(s(t * 11 + ph)) * 0.07;
			p.headX = -0.22 + s(t * 11 + ph) * 0.06;
			p.rotX = -0.06;
			p.armL = [-0.5, -0.25];
			p.armR = [-0.5, 0.25];
			break;
		case 'sit':
			p.y = -0.75;
			p.legL = -Math.PI / 2 + s(t * 2.4 + ph) * 0.1;
			p.legR = -Math.PI / 2 - s(t * 2.4 + ph) * 0.1;
			p.armL = [-0.25, -0.12];
			p.armR = [-0.25, 0.12];
			break;
		case 'talk':
			p.headX = s(t * 8 + ph) * 0.06;
			p.headY = s(t * 2.6 + ph) * 0.14;
			p.armR = [-0.85 + s(t * 5 + ph) * 0.25, 0.2];
			p.armL = [-0.2 + s(t * 4 + ph) * 0.1, -0.1];
			break;
		case 'sad':
			p.headX = 0.42 + s(t * 1.2 + ph) * 0.03;
			p.headY = 0;
			p.rotX = 0.09;
			p.armL = [0.03, -0.03];
			p.armR = [0.03, 0.03];
			p.breathe = 1 + s(t * 1.4 + ph) * 0.025;
			break;
		case 'reach':
			p.armR = [-1.5 + s(t * 2 + ph) * 0.06, 0.05];
			p.rotX = 0.12;
			p.headX = -0.05;
			break;
		case 'point':
			p.armR = [-1.45, 0.25];
			p.headX = -0.04;
			p.y = Math.abs(s(t * 7 + ph)) * 0.03;
			break;
		case 'hold_hands':
			p.armR = [-0.1, 0.62];
			p.y = Math.abs(s(t * 3 + ph)) * 0.03;
			break;
		case 'climb': {
			const w = s(t * 6 + ph);
			p.armL = [-2.6 + w * 0.45, -0.1];
			p.armR = [-2.6 - w * 0.45, 0.1];
			p.legL = -0.5 - w * 0.45;
			p.legR = -0.5 + w * 0.45;
			p.headX = -0.3;
			break;
		}
		case 'fall':
			p.rotX = -0.5 + s(t * 2.2 + ph) * 0.25;
			p.rotZ = s(t * 3.1 + ph) * 0.3;
			p.armL = [-2.4 + s(t * 14 + ph) * 0.5, -0.6];
			p.armR = [-2.4 - s(t * 14 + ph) * 0.5, 0.6];
			p.legL = s(t * 12 + ph) * 0.6;
			p.legR = -s(t * 12 + ph) * 0.6;
			break;
		case 'phone':
			p.armR = [-1.25 + Math.sin(t * 1.3 + ph) * 0.03, 0.3];
			p.armL = [-0.85, -0.22];
			p.headX = 0.16;
			p.headY = Math.sin(t * 0.8 + ph) * 0.04;
			break;
		case 'lie':
			p.rotX = -Math.PI / 2;
			p.y = 0.28;
			p.armL = [0, -0.3];
			p.armR = [0, 0.3];
			break;
	}
	return p;
};

/* ------------------------------------------------------------------ */
/* The rig                                                             */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Roblox R6 geometry (1 stud = 0.52 world units, height ~2.7)          */
/* ------------------------------------------------------------------ */

const STUD = 0.52;
/** Head: the classic Roblox "rounded can" (vertical cylinder with soft top/bottom edges). */
export const HEAD_R = 0.32;
export const HEAD_HALF = 0.3;
const NECK_Y = 4 * STUD; // top of the torso (legs 2 studs + torso 2 studs) = 2.08
const HEAD_CY = HEAD_HALF + 0.02; // head centre above the neck pivot

const geoCache = new Map<string, THREE.BufferGeometry>();
/** Rounded cylinder (lathe) — radius r, half-height h, edge radius c. */
const roundedCan = (r: number, h: number, c: number, seg = 40) => {
	const key = `can|${r}|${h}|${c}`;
	let g = geoCache.get(key);
	if (!g) {
		const pts: THREE.Vector2[] = [new THREE.Vector2(0, -h)];
		for (let i = 0; i <= 6; i++) {
			const a = (i / 6) * (Math.PI / 2);
			pts.push(new THREE.Vector2(r - c + Math.sin(a) * c, -h + c - Math.cos(a) * c));
		}
		for (let i = 0; i <= 6; i++) {
			const a = (i / 6) * (Math.PI / 2);
			pts.push(new THREE.Vector2(r - c + Math.cos(a) * c, h - c + Math.sin(a) * c));
		}
		pts.push(new THREE.Vector2(0, h));
		g = new THREE.LatheGeometry(pts, seg);
		g.rotateY(Math.PI); // lathe seam at the back of the head
		geoCache.set(key, g);
	}
	return g;
};
/** Curved decal surface wrapping the front of the head (like a Roblox face decal). */
const FACE_ARC = 2.05;
const faceGeo = () => {
	let g = geoCache.get('face');
	if (!g) {
		g = new THREE.CylinderGeometry(HEAD_R + 0.004, HEAD_R + 0.004, 0.5, 32, 1, true, -FACE_ARC / 2, FACE_ARC);
		geoCache.set('face', g);
	}
	return g;
};

const PLASTIC = 0.42; // Roblox "Plastic": smooth with a soft specular sheen

const Can: React.FC<{r: number; h: number; c: number; color: string; position?: [number, number, number]}> = ({r, h, c, color, position}) => (
	<mesh geometry={roundedCan(r, h, c)} position={position} castShadow receiveShadow>
		<meshStandardMaterial color={color} roughness={PLASTIC} metalness={0} />
	</mesh>
);

const HB: React.FC<{size: [number, number, number]; color: string; position: [number, number, number]; rotation?: [number, number, number]; r?: number}> = (p) => (
	<Box {...p} r={p.r ?? 0.05} roughness={PLASTIC} />
);

/** Hair / hats as Roblox-style accessories sitting on the rounded head (head spans y 0.02..0.62). */
const Hair: React.FC<{style: Character['hairStyle']; color: string; shirt: string}> = ({style, color, shirt}) => {
	const top = HEAD_CY + HEAD_HALF; // 0.62
	const cap = (col: string, extra = 0.035, h = 0.1) => <Can r={HEAD_R + extra} h={h} c={Math.min(0.09, h)} color={col} position={[0, top - h + 0.07, -0.01]} />;
	const fringe = <HB size={[0.5, 0.1, 0.08]} color={color} position={[-0.05, top - 0.1, HEAD_R - 0.02]} r={0.04} />;
	switch (style) {
		case 'bald':
			return null;
		case 'short':
			return (
				<group>
					{cap(color)}
					<HB size={[0.6, 0.36, 0.14]} color={color} position={[0, top - 0.2, -HEAD_R + 0.06]} />
					{fringe}
				</group>
			);
		case 'long':
			return (
				<group>
					{cap(color)}
					<HB size={[0.68, 0.74, 0.16]} color={color} position={[0, top - 0.4, -HEAD_R + 0.05]} />
					<HB size={[0.1, 0.56, 0.38]} color={color} position={[-HEAD_R - 0.01, top - 0.3, -0.08]} r={0.04} />
					<HB size={[0.1, 0.56, 0.38]} color={color} position={[HEAD_R + 0.01, top - 0.3, -0.08]} r={0.04} />
					{fringe}
				</group>
			);
		case 'spiky':
			return (
				<group>
					{cap(color)}
					{[-0.2, 0, 0.2].map((x, i) => (
						<HB key={i} size={[0.17, 0.28, 0.17]} color={color} position={[x, top + 0.14, 0.04 - i * 0.07]} rotation={[0.2, 0, (i - 1) * -0.35]} r={0.04} />
					))}
					<HB size={[0.6, 0.3, 0.14]} color={color} position={[0, top - 0.17, -HEAD_R + 0.06]} />
				</group>
			);
		case 'bun':
			return (
				<group>
					{cap(color)}
					<HB size={[0.62, 0.44, 0.14]} color={color} position={[0, top - 0.24, -HEAD_R + 0.06]} />
					<HB size={[0.3, 0.3, 0.3]} color={color} position={[0, top + 0.2, -0.12]} r={0.13} />
					{fringe}
				</group>
			);
		case 'cap':
			return (
				<group>
					{cap(color, 0.045, 0.13)}
					<HB size={[0.5, 0.05, 0.3]} color={color} position={[0, top - 0.05, HEAD_R + 0.1]} r={0.02} />
					<HB size={[0.08, 0.05, 0.08]} color={color} position={[0, top + 0.14, -0.01]} r={0.03} />
				</group>
			);
		case 'hood':
			return (
				<group>
					{cap(shirt, 0.07, 0.12)}
					<HB size={[0.74, 0.66, 0.18]} color={shirt} position={[0, top - 0.32, -HEAD_R + 0.02]} r={0.07} />
					<HB size={[0.12, 0.62, 0.56]} color={shirt} position={[-HEAD_R - 0.05, top - 0.3, -0.05]} r={0.05} />
					<HB size={[0.12, 0.62, 0.56]} color={shirt} position={[HEAD_R + 0.05, top - 0.3, -0.05]} r={0.05} />
				</group>
			);
	}
	return null;
};

export type CharacterProps = {
	character: Character;
	actor: Actor;
	/** global time in seconds (continuity across cuts) */
	t: number;
	/** progress through the current shot 0..1 */
	p: number;
	index: number;
	/** hide floating tags in close framings (tight_face / over_the_shoulder) */
	showTag?: boolean;
};

/** World-space height of the floating tag centre above the feet (shared with Composition for bubble anchoring). */
export const TAG_Y = 3.42;
export const TAG_H = 0.7;

export const BlockyCharacter: React.FC<CharacterProps> = ({character, actor, t, p, index, showTag = true}) => {
	const ph = index * 1.7 + character.id.length * 0.61;
	const pose = poseFor(actor.anim, t, ph);
	const flip = actor.flip ? -1 : 1;
	const armL = flip === 1 ? pose.armL : ([pose.armR[0], -pose.armR[1]] as [number, number]);
	const armR = flip === 1 ? pose.armR : ([pose.armL[0], -pose.armL[1]] as [number, number]);

	const e = easeInOut(p);
	const pos: [number, number, number] = actor.to
		? [
				lerp(actor.pos[0], actor.to[0], e),
				lerp(actor.pos[1], actor.to[1], e),
				lerp(actor.pos[2], actor.to[2], e),
			]
		: actor.pos;

	// deterministic blink: ~every 3.4s for 0.12s
	const blinkPhase = (t + ph * 0.37) % 3.4;
	const blink = blinkPhase < 0.12 && actor.expression !== 'shocked';
	const face = faceTexture(actor.expression, blink);

	const tagText = useMemo(() => {
		if (!actor.tag) return null;
		if (actor.tag.from !== undefined && actor.tag.to !== undefined) {
			const k = easeInOut(Math.min(1, p * 1.5));
			return String(Math.round(lerp(actor.tag.from, actor.tag.to, k)));
		}
		return actor.tag.text ?? null;
	}, [actor.tag, p]);

	const scale = (actor.scale ?? 1) * character.scale;
	const skin = character.skin;
	const tagPulse = 1 + Math.sin(t * 3.2 + ph) * 0.05;
	const tagBob = Math.sin(t * 1.9 + ph) * 0.07;

	return (
		<group position={pos} rotation={[0, actor.rotY, 0]} scale={scale}>
			<group position={[0, pose.y, 0]} rotation={[pose.rotX, 0, pose.rotZ]}>
				{/* torso: 2 x 2 x 1 studs */}
				<group position={[0, 3 * STUD, 0]} scale={[1, pose.breathe, 1]}>
					<HB size={[2 * STUD, 2 * STUD, STUD]} color={character.shirt} position={[0, 0, 0]} r={0.035} />
					{/* hoodie zipper (shirt-template style detail) */}
					<Box size={[0.05, 2 * STUD - 0.06, 0.02]} color="#FFFFFF" position={[0, 0, STUD / 2 + 0.003]} r={0.01} opacity={0.55} />
				</group>
				{/* head: rounded can + curved face decal */}
				<group position={[0, NECK_Y, 0]} rotation={[pose.headX, pose.headY, pose.headZ]}>
					<Can r={HEAD_R} h={HEAD_HALF} c={0.09} color={skin} position={[0, HEAD_CY, 0]} />
					<mesh geometry={faceGeo()} position={[0, HEAD_CY - 0.01, 0]}>
						<meshStandardMaterial map={face} transparent roughness={PLASTIC} depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
					</mesh>
					<Hair style={character.hairStyle} color={character.hair} shirt={character.shirt} />
				</group>
				{/* arms: 1 x 2 x 1 studs, sleeve over skin (shoulder pivot 0.1 below the top) */}
				{([
					[-1.5 * STUD, armL],
					[1.5 * STUD, armR],
				] as [number, [number, number]][]).map(([x, arm], i) => (
					<group key={i} position={[x, 4 * STUD - 0.1, 0]} rotation={[arm[0], 0, arm[1]]}>
						<HB size={[STUD, 1.22 * STUD, STUD]} color={character.shirt} position={[0, 0.1 - 0.61 * STUD, 0]} r={0.035} />
						<HB size={[STUD - 0.005, 0.78 * STUD, STUD - 0.005]} color={skin} position={[0, 0.1 - 1.22 * STUD - 0.39 * STUD, 0]} r={0.035} />
						{i === 1 && actor.prop === 'phone' ? (
							<group position={[0, -1.0, 0.16]}>
								<Box size={[0.26, 0.44, 0.06]} color="#1B1F2A" r={0.03} />
								<Box size={[0.21, 0.36, 0.02]} color="#9FE8FF" emissive="#9FE8FF" emissiveIntensity={1.4} position={[0, 0, 0.035]} r={0.01} />
							</group>
						) : null}
						{i === 1 && actor.prop === 'treat' ? (
							<group position={[0, -1.05, 0.14]}>
								<Box size={[0.14, 0.34, 0.14]} color="#E9B872" r={0.03} position={[0, -0.05, 0]} />
								<Box size={[0.3, 0.3, 0.3]} color="#FF8FB1" r={0.13} position={[0, 0.24, 0]} />
							</group>
						) : null}
					</group>
				))}
				{/* legs: 1 x 2 x 1 studs, hip pivots at the torso base */}
				{([
					[-STUD / 2, pose.legL],
					[STUD / 2, pose.legR],
				] as [number, number][]).map(([x, rot], i) => (
					<group key={i} position={[x, 2 * STUD, 0]} rotation={[rot, 0, 0]}>
						<HB size={[STUD - 0.004, 2 * STUD - 0.12, STUD]} color={character.pants} position={[0, -STUD + 0.06, 0]} r={0.035} />
						<HB size={[STUD - 0.004, 0.14, STUD + 0.02]} color="#2A2D34" position={[0, -2 * STUD + 0.07, 0.01]} r={0.03} />
					</group>
				))}
			</group>
			{/* floating world-rule tag (e.g. the glowing number) */}
			{tagText !== null && showTag ? (
				<group position={[0, TAG_Y + Math.max(0, pose.y) + tagBob, 0]}>
					<sprite scale={[TAG_H * 2 * tagPulse * (actor.tag?.size ?? 1), TAG_H * tagPulse * (actor.tag?.size ?? 1), 1]}>
						<spriteMaterial
							map={tagTexture(tagText, actor.tag?.color ?? '#7CF9FF')}
							transparent
							depthWrite={false}
							toneMapped={false}
						/>
					</sprite>
				</group>
			) : null}
		</group>
	);
};
