import React from 'react';
import * as THREE from 'three';
import PETS from '../assets/pets.json';
import type {Actor, Character} from '../types/storyboard';
import {shade} from './clothing';
import {faceAt, type FaceParams} from './faces';
import {actorPos, appearScale} from './motion';

/**
 * Pets: smooth, fur-textured animals (dog / cat / parrot) — never blocks.
 *  - Bodies are ellipsoids and capsules with a procedural fur map (strands, belly gradient, breed
 *    pattern: mutt patches, husky mask, tabby stripes, spots, feathers) used as colour AND bump, on
 *    a sheen material so the fur catches the light.
 *  - The face is a real 3D rig driven by the same animated expression system as people (faces.ts):
 *    eyeballs with iris + pupil + highlight that dart and follow the look target, eyelids that blink
 *    and droop, brows, a jaw that opens to bark / pant / hiss, tongue, fangs on a snarl, tears.
 *  - Body language follows the emotion: ears perk / droop / pin back, the tail wags fast when happy,
 *    hangs when sad, tucks when scared; fear makes the whole animal shiver and crouch.
 *  - Anims: idle sit lie sleep walk run wag bark cower scratch guard jump lunge fall hit talk (+ fly
 *    for the parrot). Pure function of time -> deterministic renders.
 */

type V3 = [number, number, number];
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const bump = (a: number, b: number, x: number) => (x <= a || x >= b ? 0 : Math.sin(((x - a) / (b - a)) * Math.PI));
const ease = (k: number) => {
	const x = clamp(k);
	return x * x * (3 - 2 * x);
};

type Breed = {species?: string; fur?: string; fur2?: string; fur3?: string; eyes?: string; ears?: string; pattern?: string; size?: number; tail?: string};
const BREEDS = PETS.breeds as Record<string, Breed>;
const SPECIES = PETS.species as Record<string, {head: number}>;

export type PetChar = Character & {
	species?: string;
	breed?: string;
	fur?: string;
	fur2?: string;
	fur3?: string;
	eyes?: string;
	ears?: string;
	pattern?: string;
	size?: number;
	tail?: string;
	collar?: string;
	accessory?: string;
};

export const petSpec = (c: PetChar) => {
	const b = BREEDS[c.breed ?? ''] ?? {};
	const species = c.species ?? b.species ?? 'dog';
	return {
		species,
		fur: c.fur ?? b.fur ?? '#8A5A34',
		fur2: c.fur2 ?? b.fur2 ?? '#D9B48A',
		fur3: c.fur3 ?? b.fur3 ?? '#3A2A20',
		eyes: c.eyes ?? b.eyes ?? '#3B2412',
		ears: c.ears ?? b.ears ?? (species === 'dog' ? 'floppy' : 'pointed'),
		pattern: c.pattern ?? b.pattern ?? (species === 'parrot' ? 'feather' : 'solid'),
		size: c.size ?? b.size ?? 1,
		tail: c.tail ?? b.tail ?? (species === 'cat' ? 'long' : 'medium'),
		collar: c.collar,
		accessory: c.accessory,
	};
};
/** world height of the head centre (shared with the planner's camera sizing via the character scale) */
export const petHeadHeight = (c: PetChar) => {
	const s = petSpec(c);
	return (SPECIES[s.species]?.head ?? 1.5) * s.size;
};

/* ------------------------------------------------------------------ geometry + materials (cached) */
const geo = new Map<string, THREE.BufferGeometry>();
const g = (k: string, make: () => THREE.BufferGeometry) => {
	let x = geo.get(k);
	if (!x) {
		x = make();
		geo.set(k, x);
	}
	return x;
};
const SPH = () => g('sph', () => new THREE.SphereGeometry(1, 32, 22));
const LID = () => g('lid', () => new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2));
const CAP = (r: number, len: number) => g(`cap${r.toFixed(3)}_${len.toFixed(3)}`, () => new THREE.CapsuleGeometry(r, len, 8, 16));
const CONE = (r: number, h: number) => g(`cone${r}_${h}`, () => new THREE.ConeGeometry(r, h, 18, 1));
const ARC = () => g('arc', () => new THREE.TorusGeometry(1, 0.16, 8, 24, Math.PI));
const RING = (r: number, tube: number) => g(`ring${r}_${tube}`, () => new THREE.TorusGeometry(r, tube, 10, 32));

const rng = (seed: number) => {
	let s = seed >>> 0 || 1;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
};
const hashStr = (s: string) => {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
	return h >>> 0;
};

/** Procedural fur (or feathers): base gradient (back -> belly), breed pattern, then thousands of
 * short strands sampled from the painted colour. Canvas v=top is the animal's back. */
const texCache = new Map<string, THREE.CanvasTexture>();
const furTexture = (pattern: string, c1: string, c2: string, c3: string, part: 'body' | 'head' | 'limb', seed: number) => {
	const key = [pattern, c1, c2, c3, part, seed].join('|');
	const hit = texCache.get(key);
	if (hit) return hit;
	const W = 512;
	const H = 256;
	const cv = document.createElement('canvas');
	cv.width = W;
	cv.height = H;
	const x = cv.getContext('2d')!;
	const r = rng(seed);
	// base: back colour on top, belly colour underneath (husky/mutt), soft boundary
	const belly = part === 'limb' ? 0.62 : pattern === 'husky' ? 0.5 : 0.7;
	const gr = x.createLinearGradient(0, 0, 0, H);
	gr.addColorStop(0, shade(c1, -0.08));
	gr.addColorStop(Math.max(0, belly - 0.14), c1);
	gr.addColorStop(Math.min(1, belly + 0.06), pattern === 'solid' || pattern === 'spots' ? c1 : c2);
	gr.addColorStop(1, pattern === 'solid' || pattern === 'spots' ? shade(c1, 0.06) : c2);
	x.fillStyle = gr;
	x.fillRect(0, 0, W, H);
	if (pattern === 'mutt') {
		for (let i = 0; i < 4; i++) {
			x.fillStyle = shade(c1, -0.22);
			x.globalAlpha = 0.55;
			x.beginPath();
			x.ellipse(r() * W, H * (0.1 + r() * 0.35), 30 + r() * 50, 18 + r() * 30, r() * 3, 0, Math.PI * 2);
			x.fill();
		}
		x.globalAlpha = 1;
	}
	if (pattern === 'tabby') {
		x.strokeStyle = c3;
		x.globalAlpha = 0.6;
		for (let i = 0; i < 16; i++) {
			const u = (i / 16) * W + r() * 8;
			x.lineWidth = 6 + r() * 6;
			x.beginPath();
			x.moveTo(u, 0);
			x.bezierCurveTo(u + 14, H * 0.2, u - 14, H * 0.35, u + 6, H * 0.55);
			x.stroke();
		}
		x.globalAlpha = 1;
	}
	if (pattern === 'spots') {
		x.fillStyle = c3;
		for (let i = 0; i < 70; i++) {
			x.beginPath();
			x.ellipse(r() * W, r() * H * 0.9, 5 + r() * 9, 4 + r() * 7, r() * 3, 0, Math.PI * 2);
			x.fill();
		}
	}
	if (pattern === 'husky' && part === 'head') {
		// white face mask around the eyes and muzzle (front of the head sphere is u = 0.25)
		x.fillStyle = c2;
		x.beginPath();
		x.ellipse(W * 0.25, H * 0.62, W * 0.13, H * 0.36, 0, 0, Math.PI * 2);
		x.fill();
		x.beginPath();
		x.ellipse(W * 0.25, H * 0.3, W * 0.03, H * 0.2, 0, 0, Math.PI * 2); // the stripe up the forehead stays grey
		x.fillStyle = c1;
		x.fill();
	}
	if (pattern === 'mask' && part === 'head') {
		x.fillStyle = c3;
		x.globalAlpha = 0.85;
		x.beginPath();
		x.ellipse(W * 0.25, H * 0.62, W * 0.1, H * 0.3, 0, 0, Math.PI * 2);
		x.fill();
		x.globalAlpha = 1;
	}
	if (pattern === 'feather') {
		// overlapping feather scallops, accent colour toward the bottom (wing tips / tail)
		for (let row = 0; row < 14; row++) {
			for (let col = 0; col < 26; col++) {
				const u = (col + (row % 2) * 0.5) * (W / 26);
				const v = row * (H / 14);
				x.strokeStyle = shade(row > 10 ? c3 : c1, -0.25);
				x.globalAlpha = 0.45;
				x.lineWidth = 2;
				x.beginPath();
				x.arc(u, v, W / 52, 0, Math.PI);
				x.stroke();
			}
		}
		x.globalAlpha = 1;
	}
	// fur strands: short strokes along the lie of the fur, tinted from the colour under them
	if (pattern !== 'feather') {
		const img = x.getImageData(0, 0, W, H).data;
		const n = part === 'limb' ? 2600 : 5200;
		x.lineCap = 'round';
		for (let i = 0; i < n; i++) {
			const px = r() * W;
			const py = r() * H;
			const o = (Math.floor(py) * W + Math.floor(px)) * 4;
			const k = r() < 0.5 ? -0.18 - r() * 0.15 : 0.12 + r() * 0.15;
			const base = `#${[img[o], img[o + 1], img[o + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
			x.strokeStyle = shade(base, k);
			x.globalAlpha = 0.35 + r() * 0.35;
			x.lineWidth = 1 + r() * 1.4;
			const len = 4 + r() * 7;
			const a = Math.PI / 2 + (r() - 0.5) * 0.7;
			x.beginPath();
			x.moveTo(px, py);
			x.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
			x.stroke();
		}
		x.globalAlpha = 1;
	}
	const tex = new THREE.CanvasTexture(cv);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.wrapS = THREE.RepeatWrapping;
	tex.anisotropy = 4;
	texCache.set(key, tex);
	return tex;
};
const matCache = new Map<string, THREE.Material>();
const furMat = (pattern: string, c1: string, c2: string, c3: string, part: 'body' | 'head' | 'limb', seed: number) => {
	const key = ['fur', pattern, c1, c2, c3, part, seed].join('|');
	let m = matCache.get(key);
	if (!m) {
		const tex = furTexture(pattern, c1, c2, c3, part, seed);
		m = new THREE.MeshPhysicalMaterial({map: tex, bumpMap: tex, bumpScale: 0.55, roughness: 0.86, sheen: 0.7, sheenRoughness: 0.55, sheenColor: new THREE.Color(shade(c1, 0.35))});
		matCache.set(key, m);
	}
	return m;
};
const plain = (color: string, rough = 0.5, gloss = 0, emissive?: string) => {
	const key = ['p', color, rough, gloss, emissive ?? ''].join('|');
	let m = matCache.get(key);
	if (!m) {
		m = new THREE.MeshPhysicalMaterial({color, roughness: rough, clearcoat: gloss, clearcoatRoughness: 0.1, emissive: emissive ?? '#000000', emissiveIntensity: emissive ? 1 : 0});
		matCache.set(key, m);
	}
	return m;
};
const tearMat = () => {
	let m = matCache.get('tear');
	if (!m) {
		m = new THREE.MeshPhysicalMaterial({color: '#9FD8FF', roughness: 0.05, transmission: 0.2, transparent: true, opacity: 0.85, clearcoat: 1});
		matCache.set('tear', m);
	}
	return m;
};

const Ell: React.FC<{r: V3; p?: V3; rot?: V3; m: THREE.Material; shadow?: boolean}> = ({r, p = [0, 0, 0], rot = [0, 0, 0], m, shadow = true}) => (
	<mesh geometry={SPH()} material={m} position={p} rotation={rot} scale={r} castShadow={shadow} />
);

/* ------------------------------------------------------------------ emotion -> body language */
type Emo = {joy: number; sad: number; fear: number; anger: number; arousal: number};
const emotionOf = (F: FaceParams): Emo => {
	const joy = clamp(F.mouthCurve);
	const fear = clamp((F.eyeScale - 1.06) * 5) * (F.mouthCurve < 0.35 ? 1 : 0.3);
	const sad = clamp(F.browOut / 8) * (F.mouthCurve < 0 ? 1 : 0.2) + F.tears * 0.4;
	const anger = clamp(F.browIn / 14);
	return {joy, sad: clamp(sad), fear, anger, arousal: clamp(F.mouthOpen + (F.eyeScale - 1) * 2 + anger * 0.4)};
};

/* ------------------------------------------------------------------ quadruped pose */
type Leg = [number, number]; // hip swing (negative = forward), knee bend
type QPose = {
	y: number; // hip height above the ground (rig units)
	pitch: number; // body pitch about the hind hips (negative = front up)
	roll: number;
	bob: number;
	FL: Leg;
	FR: Leg;
	HL: Leg;
	HR: Leg;
	headPitch: number; // positive = nose down
	headYaw: number;
	neck: number;
	tailRise: number;
	tailCurl: number;
	wagAmp: number;
	wagFreq: number;
	earLift: number;
	earBack: number;
	jaw: number;
	tongue: number;
	snarl: number;
	shiver: number;
	eyesShut: number;
	arch: number;
};

const quadPose = (anim: string, t: number, at: number, ph: number, emo: Emo, cat: boolean): QPose => {
	const HIP = cat ? 0.66 : 0.8;
	const p: QPose = {
		y: HIP + Math.sin(t * 2.2 + ph) * 0.006,
		pitch: 0,
		roll: 0,
		bob: 0,
		FL: [0, 0],
		FR: [0, 0],
		HL: [0, 0],
		HR: [0, 0],
		headPitch: 0.05 + Math.sin(t * 0.9 + ph) * 0.05,
		headYaw: Math.sin(t * 0.43 + ph) * 0.12,
		neck: 0,
		tailRise: 0.45 + emo.joy * 0.45 + emo.anger * 0.35 - emo.sad * 0.75 - emo.fear * 1.35,
		tailCurl: cat ? 0.5 : 0.25,
		wagAmp: 0.12 + emo.joy * 0.55 - emo.sad * 0.08,
		wagFreq: 4 + emo.joy * 10,
		earLift: 0.25 + emo.joy * 0.45 + emo.anger * 0.2 - emo.sad * 0.75 - emo.fear * 0.4,
		earBack: emo.fear * 0.9 + emo.sad * 0.25 + emo.anger * 0.3,
		jaw: 0,
		tongue: 0,
		snarl: emo.anger > 0.6 ? (emo.anger - 0.6) * 2.5 : 0,
		shiver: emo.fear * 0.6,
		eyesShut: 0,
		arch: 0,
	};
	// a happy dog pants: mouth a little open, tongue out, breathing in the chest
	if (!cat && emo.joy > 0.55 && emo.sad < 0.3) {
		p.jaw = 0.22 + Math.abs(Math.sin(t * 9 + ph)) * 0.1;
		p.tongue = 0.8;
	}
	// sadness: head low, ears down
	p.headPitch += emo.sad * 0.45 + emo.fear * 0.2;
	p.y -= emo.fear * 0.12 + emo.sad * 0.03;
	const walkCycle = (speed: number, amp: number) => {
		const w = t * speed + ph;
		p.FL = [Math.sin(w) * amp, Math.max(0, Math.sin(w + 1.4)) * amp * 1.4];
		p.HR = [Math.sin(w) * amp, -Math.max(0, Math.sin(w + 1.4)) * amp * 1.2];
		p.FR = [Math.sin(w + Math.PI) * amp, Math.max(0, Math.sin(w + Math.PI + 1.4)) * amp * 1.4];
		p.HL = [Math.sin(w + Math.PI) * amp, -Math.max(0, Math.sin(w + Math.PI + 1.4)) * amp * 1.2];
		p.bob = Math.abs(Math.sin(w)) * 0.04;
		p.headPitch += Math.sin(w * 2) * 0.04;
	};
	switch (anim) {
		case 'walk':
			walkCycle(7.5, 0.42);
			p.wagFreq = Math.max(p.wagFreq, 6);
			break;
		case 'run': {
			// bounding gallop: front pair and hind pair together, spine flexes, ears stream back
			const w = t * 13 + ph;
			p.FL = [Math.sin(w) * 0.85, Math.max(0, Math.sin(w + 1.2)) * 1.1];
			p.FR = [Math.sin(w + 0.4) * 0.85, Math.max(0, Math.sin(w + 1.6)) * 1.1];
			p.HL = [Math.sin(w + Math.PI) * 0.8, -Math.max(0, Math.sin(w + Math.PI + 1.2)) * 0.9];
			p.HR = [Math.sin(w + Math.PI + 0.4) * 0.8, -Math.max(0, Math.sin(w + Math.PI + 1.6)) * 0.9];
			p.pitch = Math.sin(w) * 0.12;
			p.bob = Math.max(0, Math.sin(w)) * 0.16;
			p.earBack += 0.6;
			p.headPitch -= 0.15;
			p.tailRise = Math.max(p.tailRise, 0.1);
			p.jaw = Math.max(p.jaw, cat ? 0 : 0.25);
			p.tongue = Math.max(p.tongue, cat || emo.sad > 0.3 || emo.fear > 0.3 ? 0 : 0.6);
			break;
		}
		case 'sit':
		case 'talk':
		case 'listen':
		case 'nod': {
			p.y = 0.3;
			p.pitch = -0.62;
			p.FL = [0.05, 0];
			p.FR = [0.05, 0];
			p.HL = [-1.25, 2.3];
			p.HR = [-1.25, 2.3];
			p.headPitch += 0.62 - 0.1;
			p.tailRise = Math.min(p.tailRise, cat ? -0.9 : -0.2);
			p.tailCurl = cat ? 1.2 : p.tailCurl;
			if (anim === 'talk') p.jaw = Math.max(p.jaw, Math.abs(Math.sin(t * 10)) * 0.35);
			break;
		}
		case 'lie':
		case 'sleep': {
			p.y = 0.3;
			p.FL = [-1.45, 0.2];
			p.FR = [-1.35, 0.15];
			p.HL = [-1.3, 1.9];
			p.HR = [-1.2, 1.8];
			p.headPitch = anim === 'sleep' ? 0.5 : 0.15 + emo.sad * 0.25;
			p.neck = anim === 'sleep' ? 0.35 : 0.1;
			p.headYaw *= 0.3;
			p.roll = anim === 'sleep' ? 0.12 : 0;
			p.tailRise = -0.2;
			p.wagAmp *= 0.3;
			p.y += Math.sin(t * (anim === 'sleep' ? 1.4 : 2)) * 0.01;
			if (anim === 'sleep') {
				p.eyesShut = 1;
				p.earLift = -0.4;
			}
			break;
		}
		case 'wag':
		case 'cheer':
		case 'laugh': {
			// overjoyed: bouncing on the front paws, tail going like mad, panting
			p.wagAmp = 0.75;
			p.wagFreq = 16;
			p.tailRise = Math.max(p.tailRise, 0.85);
			const hop = Math.abs(Math.sin(t * 5.5 + ph));
			p.pitch = -hop * 0.12;
			p.bob = hop * 0.06;
			p.FL = [-hop * 0.25, hop * 0.3];
			p.FR = [-hop * 0.25, hop * 0.3];
			if (!cat && emo.sad < 0.3 && emo.fear < 0.3) {
				p.jaw = Math.max(p.jaw, 0.3);
				p.tongue = 0.9;
			}
			p.earLift += 0.2;
			break;
		}
		case 'bark': {
			// each bark: head thrusts up/forward, jaw snaps open, front paws brace, ears flick
			const k = (at * 2.3) % 1;
			const b = bump(0, 0.38, k);
			p.headPitch -= b * 0.35;
			p.neck = -b * 0.15;
			p.jaw = Math.max(p.jaw, b * (cat ? 0.55 : 0.75));
			p.tongue = Math.max(0, p.tongue - b);
			p.pitch = -b * 0.08;
			p.FL = [-0.12, 0.1];
			p.FR = [-0.12, 0.1];
			p.earLift += b * 0.2;
			p.earBack += b * 0.15;
			p.wagAmp = Math.max(p.wagAmp, 0.25);
			break;
		}
		case 'cower':
		case 'sad': {
			// scared small: crouched low, head down, tail tucked, ears pinned, trembling
			const sc = anim === 'cower' ? 1 : 0.4;
			p.y = HIP - 0.3 * sc;
			p.HL = [-0.55 * sc, 1.1 * sc];
			p.HR = [-0.55 * sc, 1.1 * sc];
			p.FL = [0.25 * sc, -0.45 * sc];
			p.FR = [0.25 * sc, -0.45 * sc];
			p.pitch = 0.08 * sc;
			p.headPitch += 0.35 * sc;
			p.tailRise = Math.min(p.tailRise, -1.25 * sc);
			p.earBack += 0.8 * sc;
			p.earLift -= 0.4 * sc;
			p.shiver = Math.max(p.shiver, 0.8 * sc);
			p.wagAmp = 0.04;
			break;
		}
		case 'scratch': {
			// up on the hind legs, front paws raking the door one after the other
			p.y = 0.62;
			p.pitch = -1.05;
			p.HL = [-0.7, 1.0];
			p.HR = [-0.7, 1.0];
			const w = t * 11;
			p.FL = [-0.2 + Math.sin(w) * 0.45, 0.6 + Math.sin(w) * 0.3];
			p.FR = [-0.2 + Math.sin(w + Math.PI) * 0.45, 0.6 + Math.sin(w + Math.PI) * 0.3];
			p.headPitch += 0.9;
			p.jaw = Math.max(p.jaw, bump(0, 0.3, (t * 1.3) % 1) * 0.5); // a whine every so often
			p.tailRise = Math.min(p.tailRise, 0.1);
			break;
		}
		case 'guard': {
			// standing between its human and the threat: low front, braced legs, hackles, snarl
			p.y = HIP - 0.06;
			p.pitch = 0.1;
			p.FL = [-0.25, 0.25];
			p.FR = [-0.25, 0.25];
			p.HL = [0.25, -0.3];
			p.HR = [0.25, -0.3];
			p.headPitch = 0.15;
			p.tailRise = cat ? 0.9 : 0.7;
			p.tailCurl = cat ? 0 : p.tailCurl;
			p.wagAmp = 0.03;
			p.earBack = cat ? 1.1 : 0.2;
			p.earLift = cat ? 0 : 0.6;
			p.snarl = 1;
			p.jaw = Math.max(p.jaw, cat ? 0.5 : 0.14 + Math.abs(Math.sin(t * 17)) * 0.04);
			p.tongue = 0;
			p.arch = cat ? 1 : 0.3;
			break;
		}
		case 'jump':
		case 'lunge': {
			// a leap: crouch, spring (front up), legs stretched in the air, land
			const k = clamp(at / 0.7);
			const up = bump(0.15, 0.85, k);
			p.bob = up * 0.9;
			p.pitch = k < 0.15 ? 0.1 : -0.35 * up + (k > 0.8 ? 0.15 : 0);
			p.FL = [-1.0 * up, 0.2];
			p.FR = [-0.9 * up, 0.2];
			p.HL = [0.9 * up, -0.2];
			p.HR = [0.8 * up, -0.2];
			p.earBack += 0.5 * up;
			p.jaw = Math.max(p.jaw, 0.3 * up);
			break;
		}
		case 'fall':
		case 'hit': {
			const k = clamp(at / 0.5);
			p.roll = ease(k) * 1.35;
			p.y = lerp(HIP, 0.45, ease(k));
			p.FL = [-0.6 * k, 0.3];
			p.HL = [0.6 * k, -0.3];
			p.earBack += 0.6;
			p.eyesShut = k > 0.9 ? 0.6 : 0;
			break;
		}
		default:
			break;
	}
	return p;
};

/* ------------------------------------------------------------------ face pieces */
const Eye: React.FC<{side: -1 | 1; F: FaceParams; iris: string; lid: THREE.Material; r: number; cat: boolean; shut: number; t: number; sclera?: string}> = ({side, F, iris, lid, r, cat, shut, t, sclera}) => {
	const open = clamp(F.eyeOpen * (1 - F.squint * 0.35) * (1 - shut));
	const dil = 0.8 + (F.eyeScale - 1) * 1.6;
	const gx = F.lookX * 0.42;
	const gy = F.lookY * 0.3;
	return (
		<group scale={[1, 1, 1].map((v) => v * (0.94 + F.eyeScale * 0.06)) as V3}>
			<mesh geometry={SPH()} material={plain(sclera ?? (cat ? shade(iris, 0.45) : '#F3EEE6'), 0.15, 1)} scale={[r, r, r]} />
			<group rotation={[gy, gx, 0]}>
				<mesh geometry={SPH()} material={plain(iris, 0.25, 1)} position={[0, 0, r * 0.6]} scale={[r * (cat ? 0.9 : 0.84), r * (cat ? 0.9 : 0.84), r * 0.45]} />
				<mesh geometry={SPH()} material={plain('#050505', 0.1, 1)} position={[0, 0, r * 0.9]} scale={cat ? [r * 0.16 * dil, r * 0.66, r * 0.14] : [r * 0.46 * dil, r * 0.46 * dil, r * 0.16]} />
				<mesh geometry={SPH()} material={plain('#FFFFFF', 0.1, 0, '#FFFFFF')} position={[r * 0.28, r * 0.3, r * 0.98]} scale={[r * (0.14 + F.sparkle * 0.08), r * (0.14 + F.sparkle * 0.08), r * 0.05]} />
			</group>
			{/* upper lid: rotates down over the eye to blink / droop; tilts with the brows */}
			<mesh geometry={LID()} material={lid} scale={[r * 1.12, r * 1.12, r * 1.12]} rotation={[lerp(1.62, -1.0, open), 0, side * (F.browOut * 0.012 - F.browIn * 0.008)]} />
			{F.tears > 0.05
				? [0, 1].map((i) => {
						const k = (t * 0.9 + i * 0.5 + (side > 0 ? 0.25 : 0)) % 1;
						return <mesh key={i} geometry={SPH()} material={tearMat()} position={[side * r * 0.15, -r * 0.8 - k * r * 3.2, r * 0.75 - k * r * 0.4]} scale={[r * 0.22 * F.tears, r * 0.3 * F.tears, r * 0.22 * F.tears]} />;
					})
				: null}
		</group>
	);
};

/* ------------------------------------------------------------------ quadruped (dog / cat) */
const Quadruped: React.FC<{spec: ReturnType<typeof petSpec>; pose: QPose; F: FaceParams; t: number; seed: number; lookYaw: number; ph: number; carry?: string}> = ({spec, pose, F, t, seed, lookYaw, ph, carry}) => {
	const cat = spec.species === 'cat';
	const body = furMat(spec.pattern, spec.fur, spec.fur2, spec.fur3, 'body', seed);
	const head = furMat(spec.pattern, spec.fur, spec.fur2, spec.fur3, 'head', seed + 1);
	const limb = furMat(spec.pattern, spec.fur, spec.fur2, spec.fur3, 'limb', seed + 2);
	const light = furMat('solid', spec.fur2, spec.fur2, spec.fur2, 'head', seed + 3);
	const lidMat = spec.pattern === 'husky' ? light : head;
	// proportions (dog / cat)
	const D = cat
		? {bodyR: [0.31, 0.3, 0.62] as V3, legR: 0.085, upper: 0.27, lower: 0.27, shoulderX: 0.16, shoulderZ: 0.38, hipZ: -0.42, headR: 0.31, neckL: 0.16, muzzle: [0.11, 0.08, 0.1] as V3, earH: 0.24, tailSeg: 9, tailR: 0.06, tailL: 0.13}
		: {bodyR: [0.36, 0.34, 0.68] as V3, legR: 0.105, upper: 0.36, lower: 0.36, shoulderX: 0.2, shoulderZ: 0.4, hipZ: -0.42, headR: 0.31, neckL: 0.3, muzzle: [0.14, 0.12, 0.27] as V3, earH: 0.27, tailSeg: 6, tailR: spec.tail === 'fluffy' ? 0.11 : 0.075, tailL: 0.12};
	const shiverX = pose.shiver ? Math.sin(t * 47 + ph) * 0.012 * pose.shiver : 0;
	const fluff = spec.tail === 'fluffy';

	const leg = (side: -1 | 1, front: boolean, L: Leg) => {
		const z = front ? D.shoulderZ - D.hipZ : 0;
		return (
			<group position={[side * D.shoulderX, 0, z]} rotation={[L[0] - pose.pitch, 0, 0]}>
				<mesh geometry={CAP(D.legR * (front ? 1 : 1.15), D.upper)} material={limb} position={[0, -D.upper / 2, 0]} castShadow />
				<group position={[0, -D.upper, 0]} rotation={[L[1], 0, 0]}>
					<mesh geometry={CAP(D.legR * 0.85, D.lower)} material={limb} position={[0, -D.lower / 2, 0]} castShadow />
					<Ell r={[D.legR * 1.25, D.legR * 0.8, D.legR * 1.6]} p={[0, -D.lower - D.legR * 0.2, D.legR * 0.45]} m={light} />
				</group>
			</group>
		);
	};

	// tail: a chain that rises / tucks with the mood and wags as a travelling wave
	const tail = (() => {
		const segs: React.ReactNode[] = [];
		let node: React.ReactNode = null;
		for (let i = D.tailSeg - 1; i >= 0; i--) {
			const rr = D.tailR * (1 - i / (D.tailSeg + 2)) * (fluff ? 1.2 : 1);
			const wag = Math.sin(t * pose.wagFreq - i * 0.55 + ph) * pose.wagAmp * (0.6 + i * 0.12);
			const rise = i === 0 ? pose.tailRise : (pose.tailCurl * (cat ? 0.35 : 0.5)) / D.tailSeg * (spec.tail === 'curl' ? 4 : 1);
			node = (
				<group key={i} rotation={[rise, wag, 0]}>
					<mesh geometry={CAP(rr, D.tailL)} material={i > D.tailSeg - 3 && spec.pattern === 'husky' ? light : body} position={[0, 0, -D.tailL / 2]} rotation={[-Math.PI / 2, 0, 0]} castShadow />
					<group position={[0, 0, -D.tailL * 0.92]}>{node}</group>
				</group>
			);
		}
		segs.push(node);
		return segs;
	})();

	const earLift = clamp(pose.earLift, -0.6, 1.2);
	const ear = (side: -1 | 1) =>
		spec.ears === 'floppy' ? (
			<group position={[side * D.headR * 0.8, D.headR * 0.6, 0.0]} rotation={[-pose.earBack * 0.6 + Math.sin(t * 13 + side) * pose.bob * 0.6, side * 0.15, side * (0.25 + earLift * 0.75)]}>
				<Ell r={[0.055, 0.25, 0.15]} p={[side * 0.03, -0.2, 0]} m={head} />
			</group>
		) : (
			<group position={[side * D.headR * 0.55, D.headR * 0.78, -0.02]} rotation={[-pose.earBack * 0.95, 0, side * (-0.12 + (0.5 - earLift) * 0.4)]}>
				<mesh geometry={CONE(cat ? 0.1 : 0.115, D.earH)} material={head} position={[0, D.earH / 2, 0]} scale={[1, 1, 0.55]} castShadow />
				<mesh geometry={CONE(cat ? 0.065 : 0.07, D.earH * 0.75)} material={plain('#F2A7B5', 0.7)} position={[0, D.earH * 0.42, 0.035]} scale={[1, 1, 0.3]} />
			</group>
		);

	const jaw = carry === 'ball' ? 0.42 : clamp(pose.jaw + F.mouthOpen * 0.4, 0, 0.9);
	const muzzleM = spec.pattern === 'husky' || cat ? light : furMat('solid', spec.pattern === 'mask' ? spec.fur3 : spec.fur2, spec.fur2, spec.fur2, 'head', seed + 4);
	const mz = D.muzzle;
	const headR = D.headR;
	return (
		<group position={[shiverX, pose.y + pose.bob, 0]}>
			{/* everything above the hind hips pitches about them (sit, jump, scratch) */}
			<group position={[0, 0, D.hipZ]} rotation={[pose.pitch, 0, pose.roll]}>
				{/* torso: chest, ribs, haunch, belly (one fur material, ellipsoids — no blocks) */}
				<Ell r={[D.bodyR[0], D.bodyR[1] * (1 + pose.arch * 0.15), D.bodyR[2]]} p={[0, 0.15 + pose.arch * 0.06, -D.hipZ]} m={body} />
				<Ell r={[D.bodyR[0] * 1.05, D.bodyR[1] * 1.08, D.bodyR[0] * 1.1]} p={[0, 0.17, D.shoulderZ - D.hipZ - 0.02]} m={body} />
				<Ell r={[D.bodyR[0] * 1.02, D.bodyR[1] * 0.98, D.bodyR[0] * 1.05]} p={[0, 0.14, 0.04]} m={body} />
				{leg(-1, true, pose.FL)}
				{leg(1, true, pose.FR)}
				{leg(-1, false, pose.HL)}
				{leg(1, false, pose.HR)}
				<group position={[0, 0.27, -0.12]}>{tail}</group>
				{/* collar */}
				{spec.collar ? (
					<group position={[0, 0.4, D.shoulderZ - D.hipZ + 0.19]} rotation={[0.6, 0, 0]}>
						<mesh geometry={RING(cat ? 0.13 : 0.19, 0.03)} material={plain(spec.collar, 0.45, 0.6)} rotation={[Math.PI / 2, 0, 0]} />
						<mesh geometry={SPH()} material={plain('#F2C14E', 0.25, 1)} position={[0, -0.04, (cat ? 0.14 : 0.2)]} scale={[0.045, 0.055, 0.015]} />
					</group>
				) : null}
				{/* neck + head: the head turns toward what the pet attends to */}
				<group position={[0, 0.3, D.shoulderZ - D.hipZ + 0.12]} rotation={[0.6 + pose.neck, lookYaw * 0.5 + pose.headYaw * 0.5, 0]}>
					<mesh geometry={CAP(cat ? 0.12 : 0.165, D.neckL)} material={body} position={[0, D.neckL / 2, 0]} castShadow />
					<group position={[0, D.neckL + 0.02, 0]} rotation={[-0.6 + pose.headPitch, lookYaw * 0.5 + pose.headYaw * 0.5, (F.wobble ?? 0) * 0.01]}>
						<Ell r={[headR * (cat ? 1.05 : 0.93), headR * (cat ? 0.92 : 0.9), headR * (cat ? 0.92 : 1.12)]} p={[0, 0.05, 0.02]} m={head} />
						{cat ? [-1, 1].map((sd) => <Ell key={sd} r={[headR * 0.2, headR * 0.17, headR * 0.17]} p={[sd * headR * 0.17, -0.07, headR * 0.83]} m={light} />) : null}
						{/* muzzle + nose */}
						<group position={[0, -0.03 + pose.snarl * 0.01, headR * 0.72]}>
							<Ell r={mz} p={[0, 0, mz[2] * 0.6]} m={muzzleM} />
							<Ell r={cat ? [0.035, 0.025, 0.025] : [0.062, 0.048, 0.045]} p={[0, mz[1] * 0.55, mz[2] * 1.45]} m={plain(cat ? '#F28CA0' : '#1A1414', 0.2, 1)} />
							{/* fangs on a snarl */}
							{pose.snarl > 0.05
								? [-1, 1].map((s) => <mesh key={s} geometry={CONE(0.018, 0.07)} material={plain('#FFFFF4', 0.3)} position={[s * mz[0] * 0.45, -mz[1] * 0.55, mz[2] * 1.15]} rotation={[Math.PI, 0, 0]} scale={[1, pose.snarl, 1]} />)
								: null}
							{/* lower jaw (muzzle-coloured chin) hinged under the back of the muzzle: opens to pant, bark, hiss */}
							<group position={[0, -mz[1] * 0.55, mz[2] * 0.15]} rotation={[jaw * 0.7, 0, 0]}>
								<Ell r={[mz[0] * 0.78, mz[1] * 0.38, mz[2] * 0.78]} p={[0, -mz[1] * 0.12, mz[2] * 0.6]} m={muzzleM} />
								<Ell r={[mz[0] * 0.6, mz[1] * 0.14, mz[2] * 0.62]} p={[0, mz[1] * 0.18, mz[2] * 0.62]} m={plain('#7A2E36', 0.6)} shadow={false} />
								{(() => {
									// tongue: from the front-centre of the mouth, draping over the chin and swaying while panting
									const T = Math.max(pose.tongue, F.tongue > 0.2 ? F.tongue : 0);
									if (T < 0.05) return null;
									const len = mz[2] * (0.16 + 0.24 * T);
									return (
										<group position={[0, mz[1] * 0.24, mz[2] * 1.12]} rotation={[0.3 + 0.75 * T + Math.sin(t * 9) * 0.06 * T, 0, Math.sin(t * 4.5) * 0.05 * T]}>
											<Ell r={[mz[0] * 0.42, mz[1] * 0.09, len]} p={[0, 0, len * 0.85]} m={plain('#F06C8A', 0.35, 0.6)} />
											<mesh geometry={CAP(0.006, len * 1.2)} material={plain('#C94C6B', 0.5)} position={[0, mz[1] * 0.07, len * 0.85]} rotation={[Math.PI / 2, 0, 0]} />
										</group>
									);
								})()}
							</group>
							{/* carried in the mouth (a ball for fetch) */}
							{carry === 'ball' ? <mesh geometry={SPH()} material={plain('#D7263D', 0.45, 0.6)} position={[0, -mz[1] * 0.55, mz[2] * 1.25]} scale={[0.14, 0.14, 0.14]} castShadow /> : null}
							{/* mouth line: smile / frown on the muzzle */}
							<mesh geometry={ARC()} material={plain('#2A1B16', 0.6)} position={[0, -mz[1] * 0.35, mz[2] * 1.32]} scale={[mz[0] * 0.45, -F.mouthCurve * mz[1] * 0.35 + 0.001, 0.012]} />
							{cat
								? [-1, 1].map((s) =>
										[0, 1, 2].map((k) => (
											<mesh key={`${s}${k}`} geometry={CAP(0.004, 0.22)} material={plain('#FFFFFF', 0.4)} position={[s * 0.12, mz[1] * 0.2 - k * 0.02, mz[2] * 1.1]} rotation={[0, 0, s * (1.4 + (k - 1) * 0.15)]} />
										)),
									)
								: null}
						</group>
						{/* eyes, lids, brows */}
						{[-1, 1].map((s) => {
							// eyes sit ON the skull surface (centre pushed out to the sphere, a third of the eye proud)
							const er = cat ? headR * 0.2 : headR * 0.2;
							const ex = headR * (cat ? 0.38 : 0.42);
							const ey = headR * 0.28;
							const ez = 0.04 + Math.sqrt(Math.max(0.01, (headR * 1.02) ** 2 - ex * ex - (ey - 0.05) ** 2)) - er * (cat ? 0.8 : 0.62);
							return (
							<group key={s} position={[s * ex, ey, ez]} rotation={[0, s * 0.32, 0]}>
								<Eye side={s as -1 | 1} F={F} iris={spec.eyes} lid={lidMat} r={er} cat={cat} shut={pose.eyesShut} t={t} />
								<mesh geometry={CAP(cat ? 0.011 : 0.016, cat ? 0.06 : 0.075)} material={plain(shade(spec.fur, spec.fur === '#FAFAFA' || spec.pattern === 'husky' ? -0.12 : -0.3), 0.8)} position={[s * 0.01, er * 1.28 - F.browY * 0.004, -er * 0.1]} rotation={[0, 0, Math.PI / 2 + s * (F.browIn * 0.028 - F.browOut * 0.01)]} />
							</group>
							);
						})}
						{ear(-1)}
						{ear(1)}
						{spec.accessory === 'bow' ? (
							<group position={[headR * 0.5, headR * 0.75, 0.05]} rotation={[0, 0, -0.4]}>
								<Ell r={[0.07, 0.05, 0.03]} p={[-0.06, 0, 0]} m={plain('#FF5FA2', 0.4, 0.5)} />
								<Ell r={[0.07, 0.05, 0.03]} p={[0.06, 0, 0]} m={plain('#FF5FA2', 0.4, 0.5)} />
								<Ell r={[0.03, 0.03, 0.03]} m={plain('#FF8FC0', 0.4, 0.5)} />
							</group>
						) : null}
					</group>
				</group>
			</group>
		</group>
	);
};

/* ------------------------------------------------------------------ parrot */
const Parrot: React.FC<{spec: ReturnType<typeof petSpec>; anim: string; F: FaceParams; emo: Emo; t: number; at: number; seed: number; lookYaw: number; ph: number; talking: boolean}> = ({spec, anim, F, emo, t, at, seed, lookYaw, ph, talking}) => {
	const body = furMat('feather', spec.fur, spec.fur, spec.fur3, 'body', seed);
	const wingM = furMat('feather', spec.fur, spec.fur3, spec.fur2, 'limb', seed + 1);
	const headM = furMat('feather', spec.fur2, spec.fur2, spec.fur, 'head', seed + 2);
	const flying = anim === 'fly';
	const flap = flying ? Math.sin(t * 22) : anim === 'cheer' || anim === 'laugh' ? Math.sin(t * 14) * 0.6 : anim === 'bark' || anim === 'guard' ? Math.sin(t * 18) * 0.3 * bump(0, 0.6, (at * 1.5) % 1) : 0;
	const bob = Math.sin(t * (talking || anim === 'talk' ? 9 : 2.2) + ph) * (talking || anim === 'talk' ? 0.05 : 0.015);
	const beak = clamp((talking || anim === 'talk' || anim === 'bark' ? Math.abs(Math.sin(t * 11)) * 0.6 : 0) + F.mouthOpen * 0.5, 0, 0.8);
	const puff = 1 + emo.fear * 0.12 + emo.anger * 0.1;
	const crest = 0.3 + emo.arousal * 0.9 + emo.anger * 0.4 - emo.sad * 0.4;
	return (
		<group position={[0, (flying ? 0.35 + Math.sin(t * 3) * 0.08 : 0) + bob, 0]} rotation={[flying ? 0.5 : emo.sad * 0.2, 0, 0]} scale={[puff, puff, puff]}>
			{/* feet + perch grip */}
			{!flying
				? [-1, 1].map((s) => (
						<group key={s} position={[s * 0.08, 0.06, 0.02]}>
							<mesh geometry={CAP(0.02, 0.1)} material={plain('#7A7A80', 0.6)} position={[0, 0.03, 0]} />
							<Ell r={[0.05, 0.02, 0.07]} p={[0, -0.02, 0.03]} m={plain('#6A6A70', 0.6)} />
						</group>
					))
				: null}
			<Ell r={[0.2, 0.3, 0.2]} p={[0, 0.38, 0]} rot={[-0.25, 0, 0]} m={body} />
			<Ell r={[0.15, 0.17, 0.12]} p={[0, 0.27, 0.08]} m={furMat('feather', spec.fur3, spec.fur3, spec.fur, 'body', seed + 3)} />
			{/* wings fold at the sides, open to flap */}
			{[-1, 1].map((s) => (
				<group key={s} position={[s * 0.17, 0.5, -0.02]} rotation={[0.2, 0, s * (0.1 + Math.abs(flap) * 1.25 + (flap > 0 ? 0.2 : 0))]}>
					<Ell r={[0.05, 0.26, 0.15]} p={[s * 0.03, -0.17, -0.02]} m={wingM} />
				</group>
			))}
			{/* tail feathers */}
			{[-1, 0, 1].map((k) => (
				<Ell key={k} r={[0.05, 0.3, 0.025]} p={[k * 0.05, 0.08, -0.17]} rot={[0.6, 0, k * 0.15]} m={wingM} />
			))}
			{/* head */}
			<group position={[0, 0.72, 0.04]} rotation={[-bob * 2 + emo.sad * 0.35, lookYaw * 0.6 + Math.sin(t * 0.7 + ph) * 0.25, Math.sin(t * 0.5 + ph) * 0.12]}>
				<Ell r={[0.16, 0.16, 0.16]} m={headM} />
				{[-1, 0, 1].map((k) => (
					<Ell key={k} r={[0.02, 0.1, 0.04]} p={[k * 0.04, 0.17, -0.04]} rot={[-0.4 - crest * 0.6, 0, k * 0.3]} m={headM} />
				))}
				{/* eyes with a white ring */}
				{[-1, 1].map((s) => (
					<group key={s} position={[s * 0.11, 0.03, 0.08]} rotation={[0, s * 0.9, 0]}>
						<mesh geometry={SPH()} material={plain('#F4F4F0', 0.5)} scale={[0.055, 0.055, 0.03]} />
						<group position={[0, 0, 0.012]}>
							<Eye side={s as -1 | 1} F={F} iris={'#F2B33D'} lid={headM} r={0.035} cat={false} shut={0} t={t} />
						</group>
					</group>
				))}
				{/* hooked beak: upper + lower (opens to talk / squawk) */}
				<group position={[0, -0.02, 0.13]}>
					<Ell r={[0.045, 0.05, 0.045]} p={[0, 0.0, 0.0]} m={plain('#EDE3D1', 0.35, 0.7)} />
					<mesh geometry={CONE(0.042, 0.11)} material={plain('#EDE3D1', 0.35, 0.7)} position={[0, -0.025, 0.05]} rotation={[Math.PI / 2 + 0.75, 0, 0]} />
					<group position={[0, -0.03, 0.0]} rotation={[beak * 0.6, 0, 0]}>
						<Ell r={[0.045, 0.035, 0.05]} p={[0, -0.03, 0.02]} m={plain('#2B2B2E', 0.4, 0.6)} />
					</group>
				</group>
			</group>
		</group>
	);
};

/* ------------------------------------------------------------------ the pet actor */
export const Pet: React.FC<{character: PetChar; actor: Actor; t: number; p: number; index: number; shotStart?: number; lookTarget?: V3; talking?: boolean}> = ({character, actor, t, p, index, shotStart = 0, lookTarget, talking = false}) => {
	const spec = petSpec(character);
	const seed = hashStr(character.id);
	const ph = index * 1.3 + (seed % 100) * 0.07;
	let anim: string = actor.anim;
	let start = actor.animStart ?? shotStart;
	for (const e of actor.animTimeline ?? []) {
		if (t >= e.t) {
			anim = e.anim;
			start = e.t;
		}
	}
	const at = t - start;
	const pos = actorPos(actor, t, p);
	const appear = appearScale(actor, t);
	let lookYaw = 0;
	let attend = 0;
	if (lookTarget) {
		let a = Math.atan2(lookTarget[0] - pos[0], lookTarget[2] - pos[2]) - actor.rotY;
		a = Math.atan2(Math.sin(a), Math.cos(a));
		lookYaw = Math.max(-1.0, Math.min(1.0, a));
		attend = Math.max(-1, Math.min(1, a / 1.2));
	}
	const speaking = talking || anim === 'talk' || anim === 'bark' || (actor.talk ?? []).some(([a, b]) => t >= a && t < b);
	const F = faceAt({expression: actor.expression, timeline: actor.exprTimeline, t, seed: ph * 3.1, talking: speaking && spec.species === 'parrot', attend, blink: 1.1});
	const emo = emotionOf(F);
	const S = spec.size * (spec.species === 'cat' ? 0.62 : spec.species === 'parrot' ? 1 : 1) * appear;
	return (
		<group position={pos} rotation={[0, actor.rotY, 0]} scale={[S, S, S]}>
			{spec.species === 'parrot' ? (
				<Parrot spec={spec} anim={anim} F={F} emo={emo} t={t} at={at} seed={seed} lookYaw={lookYaw} ph={ph} talking={speaking} />
			) : (
				<Quadruped spec={spec} pose={quadPose(anim, t, at, ph, emo, spec.species === 'cat')} F={F} t={t} seed={seed} lookYaw={lookYaw} ph={ph}
					carry={(actor.propFrom === undefined || t >= actor.propFrom) && (actor.propUntil === undefined || t < actor.propUntil) ? actor.prop : 'none'} />
			)}
		</group>
	);
};
