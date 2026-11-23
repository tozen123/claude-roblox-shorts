import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {Actor, Anim, Character} from '../types/storyboard';
import {legMaterials, sleeveMaterials, torsoMaterials, type Outfit} from './clothing';
import {Box, easeInOut, lerp, roundedBox} from './common';
import {faceAt, faceStyle, faceTexture} from './faces';
import {HandFx} from './Elemental';
import {actorPos, appearScale} from './motion';
import {Car, Glow} from './Scenery';

/* ------------------------------------------------------------------ */
/* Canvas2D tag textures (faces: three/faces.ts, clothes: three/clothing.ts) */
/* ------------------------------------------------------------------ */

const texCache = new Map<string, THREE.CanvasTexture>();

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
	/** local offsets (actor space): step aside / forward during an action */
	x: number;
	z: number;
	rotX: number;
	rotZ: number;
	yaw: number;
	/** height of the rotation pivot (0 = feet; ~0.75 = tucked centre for rolls) */
	pivotY: number;
	squash: number;
	headX: number;
	headY: number;
	headZ: number;
	armL: [number, number];
	armR: [number, number];
	legL: number;
	legR: number;
	breathe: number;
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** smoothstep of x between a and b */
const ss = (a: number, b: number, x: number) => {
	const k = clamp01((x - a) / Math.max(1e-6, b - a));
	return k * k * (3 - 2 * k);
};
/** 0 -> 1 -> 0 bump over [a, b] */
const bump = (a: number, b: number, x: number) => (x <= a || x >= b ? 0 : Math.sin(((x - a) / (b - a)) * Math.PI));

const basePose = (t: number, ph: number): Pose => ({
	y: 0,
	x: 0,
	z: 0,
	rotX: 0,
	rotZ: 0,
	yaw: 0,
	pivotY: 0,
	squash: 1,
	headX: 0,
	headY: Math.sin(t * 0.7 + ph) * 0.05,
	headZ: Math.sin(t * 0.9 + ph) * 0.02,
	armL: [Math.sin(t * 1.3 + ph) * 0.04, -0.07 - Math.sin(t * 2.1 + ph) * 0.02],
	armR: [-Math.sin(t * 1.3 + ph) * 0.04, 0.07 + Math.sin(t * 2.1 + ph) * 0.02],
	legL: 0,
	legR: 0,
	breathe: 1 + Math.sin(t * 2.1 + ph) * 0.018,
});

/** LIE_Y lifts a body lying on its back/front so it rests on the floor instead of sinking into it. */
const LIE_Y = 0.27;

/**
 * Pose library — pure functions of (t = global time, at = seconds since the action started).
 * Loops (walk, run, punch...) use t; one-shot actions (fall, trip, roll, sneeze, throw, land...) use
 * `at` so they play from the moment the script says they happen, then hold a natural end pose.
 */
export const poseFor = (anim: Anim, t: number, ph: number, at = 99): Pose => {
	const p = basePose(t, ph);
	const s = Math.sin;
	switch (anim) {
		case 'idle': {
			// alive idle: weight shift, an occasional look around, small fidget
			p.rotZ = Math.sin(t * 0.45 + ph) * 0.025;
			p.y = Math.abs(Math.sin(t * 0.45 + ph)) * 0.015;
			const look = Math.max(0, Math.sin(t * 0.37 + ph * 2.1)) ** 8;
			p.headY += look * 0.45 * (Math.sin(ph * 5.3) > 0 ? 1 : -1);
			p.armR = [p.armR[0] - Math.max(0, Math.sin(t * 0.29 + ph)) ** 10 * 0.35, p.armR[1]];
			break;
		}
		case 'hug': {
			// arms wrapped around the partner, slow happy sway
			const k = ss(0, 0.3, at);
			p.armL = [-1.3 * k, 0.55 * k];
			p.armR = [-1.3 * k, -0.55 * k];
			p.rotX = 0.12 * k;
			p.z = 0.18 * k;
			p.rotZ = Math.sin(t * 2.2 + ph) * 0.05 * k;
			p.headZ = 0.18 * k;
			p.headX = 0.12 * k;
			break;
		}
		case 'give': {
			const k = ss(0, 0.4, at);
			p.armR = [-1.35 * k, 0.05];
			p.rotX = 0.1 * k;
			p.z = 0.2 * k;
			p.headX = 0.08 * k;
			break;
		}
		case 'receive': {
			const k = ss(0.15, 0.5, at);
			p.armL = [-1.15 * k, -0.08];
			p.armR = [-1.15 * k, 0.08];
			p.rotX = 0.06 * k;
			p.headX = 0.1 * k;
			break;
		}
		case 'high_five': {
			const up = ss(0, 0.25, at);
			const hit = bump(0.25, 0.55, at);
			p.armR = [-2.55 * up * (1 - ss(0.9, 1.3, at)), 0.25];
			p.y = 0.16 * hit;
			p.rotZ = -0.08 * hit;
			p.headX = -0.15 * up;
			break;
		}
		case 'push': {
			const k = ss(0.05, 0.2, at);
			p.armL = [-1.55 * k, -0.12];
			p.armR = [-1.55 * k, 0.12];
			p.rotX = 0.28 * bump(0.05, 0.6, at) + 0.08;
			p.z = 0.45 * k;
			p.legL = -0.45 * k;
			p.legR = 0.35 * k;
			break;
		}
		case 'whisper': {
			const k = ss(0, 0.3, at);
			p.rotX = 0.16 * k;
			p.headZ = 0.28 * k;
			p.armR = [-2.15 * k, -0.6 * k];
			p.z = 0.12 * k;
			break;
		}
		case 'comfort': {
			// the touching arm is driven by the reach solver (hand on the partner's shoulder)
			const k = ss(0, 0.35, at);
			p.headZ = -0.18 * k;
			p.headX = 0.1 * k;
			break;
		}
		case 'nod':
			p.headX = 0.05 + Math.max(0, Math.sin(t * 6 + ph)) * 0.22;
			break;
		case 'listen':
			p.headZ = 0.12 + Math.sin(t * 0.9 + ph) * 0.03;
			p.headX = Math.max(0, Math.sin(t * 2.3 + ph)) ** 6 * 0.2;
			p.armL = [-0.25, -0.15];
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
		case 'fly': {
			// superhero flight: body horizontal, one fist forward, cape-like legs
			const k = ss(0, 0.35, at);
			p.y = (1.4 + s(t * 2.2 + ph) * 0.15) * k;
			p.pivotY = 1.3;
			p.rotX = 1.25 * k;
			p.headX = -0.95 * k;
			p.armR = [-2.95 * k, 0.05];
			p.armL = [0.25 * k, -0.12];
			p.legL = 0.12 + s(t * 6 + ph) * 0.06;
			p.legR = 0.05 - s(t * 6 + ph) * 0.06;
			break;
		}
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
		case 'ride': {
			// on a bike: seated on the saddle, leaning in, hands on the bars, legs pedalling
			const w = t * 9 + ph;
			p.y = 0.3;
			p.rotX = 0.18;
			p.legL = -0.95 + s(w) * 0.38;
			p.legR = -0.95 - s(w) * 0.38;
			p.armL = [-1.2, -0.1];
			p.armR = [-1.2, 0.1];
			p.headX = -0.12;
			break;
		}
		case 'slide':
			// seated, legs out in front, leaning back, both arms thrown up (wheee)
			p.y = -0.75;
			p.rotX = -0.32;
			p.legL = -1.78 + s(t * 9 + ph) * 0.06;
			p.legR = -1.78 - s(t * 9 + ph) * 0.06;
			p.armL = [-2.7 + s(t * 7 + ph) * 0.18, -0.38];
			p.armR = [-2.7 - s(t * 7 + ph) * 0.18, 0.38];
			p.headX = -0.18;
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
		case 'fall': {
			// knocked off the feet: topples backwards in 0.45 s, bounces once, lies there
			const k = ss(0, 0.45, at);
			const settle = at > 0.45 ? Math.exp(-(at - 0.45) * 7) * s((at - 0.45) * 22) * 0.12 : 0;
			p.rotX = -1.5 * k + settle;
			p.y = LIE_Y * k;
			p.armL = [-2.4 * bump(0, 0.6, at) - 0.2 * k, -0.9 * k];
			p.armR = [-2.4 * bump(0, 0.6, at) - 0.2 * k, 0.9 * k];
			p.legL = -0.5 * bump(0, 0.55, at);
			p.legR = -0.25 * bump(0, 0.55, at);
			p.headX = -0.35 * bump(0, 0.5, at) + 0.15 * k;
			p.breathe = 1;
			break;
		}
		case 'trip': {
			// stumble forward, arms out to catch, land face-down
			const k = ss(0.15, 0.55, at);
			p.rotX = 0.35 * bump(0, 0.3, at) + 1.5 * k;
			p.y = LIE_Y * k;
			p.armL = [-2.7 * ss(0.05, 0.4, at), -0.25];
			p.armR = [-2.7 * ss(0.05, 0.4, at), 0.25];
			p.legL = 0.6 * bump(0, 0.35, at);
			p.legR = -0.4 * bump(0, 0.35, at);
			p.headX = -0.7 * k;
			break;
		}
		case 'roll': {
			// tucked forward roll around the body centre, ends crouched and ready
			const k = ss(0, 0.7, at);
			p.pivotY = 0.75;
			p.rotX = Math.PI * 2 * k;
			p.squash = 1 - 0.28 * bump(0, 0.7, at);
			p.z = 1.3 * k;
			p.y = -0.18 * bump(0, 0.7, at) - 0.08 * ss(0.7, 0.9, at);
			p.legL = -1.3 * bump(0, 0.7, at);
			p.legR = -1.3 * bump(0, 0.7, at);
			p.armL = [-1.1 * bump(0, 0.7, at) - 0.9 * ss(0.7, 1.0, at), -0.2];
			p.armR = [-1.1 * bump(0, 0.7, at) - 0.9 * ss(0.7, 1.0, at), 0.2];
			break;
		}
		case 'dodge': {
			// repeated side-steps with a deep lean, guard up
			const cyc = 1.0;
			const n = Math.floor(Math.max(0, at) / cyc);
			const f = (Math.max(0, at) % cyc) / cyc;
			const side = n % 2 === 0 ? 1 : -1;
			const b = bump(0, 0.75, f);
			p.x = side * 0.75 * b;
			p.rotZ = -side * 0.5 * b;
			p.y = -0.12 * b;
			p.armL = [-1.3, -0.35];
			p.armR = [-1.3, 0.35];
			p.headZ = side * 0.2 * b;
			p.legL = side * 0.2 * b;
			p.legR = -side * 0.2 * b;
			break;
		}
		case 'punch': {
			// alternating jabs with hip turn
			const cyc = 0.42;
			const n = Math.floor(Math.max(0, at) / cyc);
			const f = (Math.max(0, at) % cyc) / cyc;
			const jab = bump(0, 0.7, f);
			const right = n % 2 === 0;
			const guard: [number, number] = [-1.2, 0.3];
			p.armR = right ? [-1.57 * (0.75 + 0.25 * jab) - 0.1, 0.02] : [guard[0], guard[1]];
			p.armL = right ? [guard[0], -guard[1]] : [-1.57 * (0.75 + 0.25 * jab) - 0.1, -0.02];
			if (right) p.armR[0] = -0.9 - 0.75 * jab;
			else p.armL[0] = -0.9 - 0.75 * jab;
			p.yaw = (right ? -0.3 : 0.3) * jab;
			p.z = 0.12 * jab;
			p.rotX = 0.1;
			p.legL = -0.25;
			p.legR = 0.2;
			break;
		}
		case 'kick': {
			const cyc = 0.9;
			const f = (Math.max(0, at) % cyc) / cyc;
			const k = bump(0.05, 0.6, f);
			p.legR = -1.55 * k;
			p.rotX = -0.25 * k;
			p.armL = [-0.6, -0.9 * k];
			p.armR = [-0.6, 0.9 * k];
			p.y = 0.05 * k;
			break;
		}
		case 'grab': {
			const k = ss(0, 0.22, at);
			p.armL = [-1.45 * k, -0.12];
			p.armR = [-1.45 * k, 0.12];
			p.rotX = 0.15 * k;
			p.z = 0.35 * k;
			p.headX = -0.1 * k;
			p.legL = -0.35 * k;
			break;
		}
		case 'throw': {
			// wind-up, release at 0.32 s, follow-through
			const wind = ss(0, 0.28, at) * (1 - ss(0.28, 0.4, at));
			const rel = ss(0.28, 0.42, at);
			p.armR = [2.2 * wind - 1.75 * rel, 0.1];
			p.armL = [-0.8 * rel, -0.25];
			p.yaw = 0.45 * wind - 0.35 * rel;
			p.rotX = -0.12 * wind + 0.22 * rel;
			p.legL = -0.45 * rel;
			p.legR = 0.3 * rel;
			break;
		}
		case 'cast': {
			// both hands thrust forward, trembling with power
			const k = ss(0, 0.25, at);
			const tr = s(t * 47) * 0.03;
			p.armL = [-1.52 * k + tr, -0.15];
			p.armR = [-1.52 * k - tr, 0.15];
			p.rotX = -0.06 * k;
			p.legL = -0.3 * k;
			p.legR = 0.25 * k;
			p.headX = -0.08 * k;
			break;
		}
		case 'land': {
			if (at < 0) {
				// free fall before the impact
				p.armL = [-2.8, -0.35];
				p.armR = [-2.8, 0.35];
				p.legL = 0.15;
				p.legR = -0.1;
				break;
			}
			const b = bump(0, 0.55, at);
			p.y = -0.3 * b;
			p.squash = 1 - 0.12 * b;
			p.rotX = 0.35 * b;
			p.armL = [-0.4 * b, -1.25 * b];
			p.armR = [-0.4 * b, 1.25 * b];
			p.legL = -0.7 * b;
			p.legR = 0.5 * b;
			p.headX = -0.25 * b;
			break;
		}
		case 'hit': {
			const k = Math.exp(-Math.max(0, at) * 3.5);
			p.rotX = -0.5 * k * ss(0, 0.08, at);
			p.z = -0.7 * ss(0, 0.35, at);
			p.armL = [-1.0 * k, -0.9 * k];
			p.armR = [-1.0 * k, 0.9 * k];
			p.headX = -0.4 * k;
			break;
		}
		case 'pushup': {
			const u = 0.5 + 0.5 * s(t * 5 + ph);
			p.rotX = 1.47;
			p.y = 0.3 + 0.16 * u;
			p.armL = [-1.62 + 0.25 * (1 - u), -0.15];
			p.armR = [-1.62 + 0.25 * (1 - u), 0.15];
			p.headX = -0.7;
			p.breathe = 1;
			break;
		}
		case 'stance': {
			// fighting stance: low, guard up, bouncing on the balls of the feet
			const b = Math.abs(s(t * 6.5 + ph));
			p.y = -0.12 - 0.05 * b;
			p.rotX = 0.1;
			p.armL = [-1.4, -0.38];
			p.armR = [-1.15, 0.32];
			p.legL = -0.32;
			p.legR = 0.22;
			p.headX = 0.06;
			break;
		}
		case 'strike': {
			// ONE big haymaker: wind-up (0-0.2 s), fist lands at 0.3 s, follow-through, back to guard
			const wind = bump(0, 0.3, at);
			const ext = ss(0.18, 0.3, at) * (1 - ss(0.55, 0.9, at));
			p.armR = [-1.2 + 0.9 * wind - 0.45 * ext, 0.32 * (1 - ext)];
			p.armL = [-1.35, -0.4];
			p.z = 0.5 * ext;
			p.rotX = 0.18 * ext - 0.08 * wind;
			p.legL = -0.45 * ext - 0.25;
			p.legR = 0.3 * ext + 0.15;
			p.headX = 0.08;
			break;
		}
		case 'duck': {
			// drop under a swing (0-0.14 s), stay low, come back up by 0.9 s
			const k = ss(0, 0.14, at) * (1 - ss(0.6, 0.9, at));
			p.y = -0.75 * k;
			p.rotX = 0.42 * k;
			p.armL = [-1.7 * k - 0.3, -0.5 * k];
			p.armR = [-1.7 * k - 0.3, 0.5 * k];
			p.legL = -0.6 * k;
			p.legR = -0.6 * k;
			break;
		}
		case 'lunge': {
			// throw the whole body forward with grabbing hands, then over-reach and stumble
			const k = ss(0, 0.28, at);
			const st = bump(0.3, 0.9, at);
			p.z = 0.9 * k + 0.25 * st;
			p.rotX = 0.38 * k + 0.15 * st;
			p.armL = [-1.55 * k, -0.15];
			p.armR = [-1.55 * k, 0.15];
			p.legL = -0.55 * k;
			p.legR = 0.35 * k;
			p.headX = -0.15 * k;
			break;
		}
		case 'block': {
			const k = ss(0, 0.18, at);
			p.armL = [-1.95 * k, -0.55 * k];
			p.armR = [-1.95 * k, 0.55 * k];
			p.rotX = -0.12 * k;
			p.z = -0.15 * k;
			p.legL = -0.3 * k;
			break;
		}
		case 'sneeze': {
			// "ah... ah..." (head tips back) then CHOO! (snap forward, little hop), then recover
			const build = ss(0, 0.75, at) * (1 - ss(0.75, 0.82, at));
			const snap = bump(0.75, 1.25, at);
			p.headX = -0.45 * build + 0.5 * snap;
			p.rotX = -0.14 * build + 0.28 * snap;
			p.y = 0.12 * bump(0.75, 1.0, at);
			p.armL = [-0.5 * build - 0.4 * snap, -0.3 - 0.4 * snap];
			p.armR = [-0.5 * build - 0.4 * snap, 0.3 + 0.4 * snap];
			break;
		}
		case 'lift': {
			// holding something heavy overhead, wobbling
			const tr = s(t * 31 + ph) * 0.025;
			p.armL = [-2.95 + tr, -0.28];
			p.armR = [-2.95 - tr, 0.28];
			p.y = -0.04 + Math.abs(s(t * 2.2 + ph)) * 0.03;
			p.headX = -0.25;
			p.legL = -0.12;
			p.legR = 0.12;
			break;
		}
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
		case 'ponytail':
			return (
				<group>
					{cap(color)}
					<HB size={[0.6, 0.4, 0.14]} color={color} position={[0, top - 0.22, -HEAD_R + 0.06]} />
					<HB size={[0.14, 0.12, 0.14]} color={shirt} position={[0, top - 0.12, -HEAD_R - 0.06]} r={0.05} />
					<HB size={[0.24, 0.62, 0.22]} color={color} position={[0, top - 0.42, -HEAD_R - 0.16]} rotation={[0.25, 0, 0]} r={0.1} />
					{fringe}
				</group>
			);
		case 'curly':
			return (
				<group>
					{cap(color, 0.05, 0.12)}
					{[[-0.24, 0.02, 0.1], [0, 0.07, 0.16], [0.24, 0.02, 0.1], [-0.18, 0.05, -0.18], [0.18, 0.05, -0.18], [0, 0.1, -0.02], [-0.3, -0.12, -0.08], [0.3, -0.12, -0.08]].map(([x, y, z], i) => (
						<HB key={i} size={[0.24, 0.22, 0.24]} color={color} position={[x, top + y, z]} r={0.1} />
					))}
				</group>
			);
		case 'mohawk':
			return (
				<group>
					{[0.16, 0.0, -0.16, -0.3].map((z, i) => (
						<HB key={i} size={[0.12, 0.3 - i * 0.03, 0.16]} color={color} position={[0, top + 0.1, z]} rotation={[-0.2, 0, 0]} r={0.04} />
					))}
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


/** Wearable accessories (src/assets/wardrobe.json): head pieces sit on the rounded head, body pieces on the torso. */
const EYE_Y = HEAD_CY + 0.02;
const EYE_X = 0.14;
/** face-texture pixel row -> head-local height (decal spans HEAD_CY+0.24 .. HEAD_CY-0.26 over 256 px) */
const rowY = (px: number) => HEAD_CY + 0.24 - (px / 256) * 0.5;
const SMOKE = Array.from({length: 16}, (_, i) => {
	const r = (n: number) => {
		const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
		return x - Math.floor(x);
	};
	return {a: r(1) * Math.PI * 2, y: r(2), s: 0.14 + r(3) * 0.16, sp: 0.4 + r(4) * 0.6, ph: r(5) * 6};
});
/** smoke face: dark wisps hug the edges of the face and rise off the hood; the eye band stays clear */
const SmokeHead: React.FC<{t: number; eyeY: number}> = ({t, eyeY}) => (
	<group>
		{SMOKE.map((p, i) => {
			const rise = (t * p.sp + p.ph) % 1;
			const around = p.a + Math.sin(t * 0.8 + p.ph) * 0.3;
			// keep the front band around the eyes clear: puffs live at the sides, the chin and above
			const front = Math.cos(around) > 0.55;
			const y = front ? (p.y < 0.5 ? HEAD_CY - 0.32 + rise * 0.1 : HEAD_CY + HEAD_HALF - 0.05 + rise * 0.6) : HEAD_CY - 0.25 + p.y * 0.7 + rise * 0.5;
			const rad = HEAD_R + 0.06 + rise * 0.12;
			return (
				<mesh key={i} position={[Math.sin(around) * rad, y, Math.cos(around) * rad - 0.02]} scale={p.s * (1 + rise * 0.8)}>
					<sphereGeometry args={[1, 10, 8]} />
					<meshStandardMaterial color="#0B0C14" transparent opacity={0.6 * (1 - rise)} roughness={1} depthWrite={false} />
				</mesh>
			);
		})}
		{[-1, 1].map((sd) => (
			<Glow key={sd} position={[sd * 0.13, eyeY, HEAD_R + 0.06]} color="#FFE66D" size={0.32 + Math.sin(t * 3 + sd) * 0.03} opacity={0.75} />
		))}
	</group>
);
const HeadAccessories: React.FC<{list: string[]; hair: string; accent: string; mouthY: number; t: number}> = ({list, hair, accent, mouthY, t}) => (
	<group>
		{list.includes('smoke') ? <SmokeHead t={t} eyeY={rowY(116)} /> : null}
		{list.includes('glasses') || list.includes('sunglasses')
			? [-1, 1].map((sd) => (
					<group key={sd} position={[sd * EYE_X, EYE_Y, HEAD_R + 0.03]}>
						{list.includes('sunglasses') ? (
							<Box size={[0.2, 0.13, 0.03]} color="#111317" r={0.04} roughness={0.15} />
						) : (
							<mesh>
								<torusGeometry args={[0.085, 0.014, 8, 24]} />
								<meshStandardMaterial color="#2B2F38" roughness={0.3} />
							</mesh>
						)}
					</group>
				))
			: null}
		{list.includes('glasses') || list.includes('sunglasses') ? <Box size={[0.08, 0.025, 0.025]} color="#2B2F38" position={[0, EYE_Y + 0.01, HEAD_R + 0.035]} r={0.01} /> : null}
		{list.includes('mustache') ? <HB size={[0.28, 0.06, 0.06]} color={hair} position={[0, rowY(mouthY - 24), HEAD_R + 0.01]} r={0.03} /> : null}
		{list.includes('beard') ? (
			<group>
				<HB size={[0.56, 0.18, 0.2]} color={hair} position={[0, HEAD_CY - 0.24, HEAD_R - 0.08]} r={0.07} />
				<HB size={[0.08, 0.3, 0.3]} color={hair} position={[-HEAD_R + 0.02, HEAD_CY - 0.13, 0.06]} r={0.04} />
				<HB size={[0.08, 0.3, 0.3]} color={hair} position={[HEAD_R - 0.02, HEAD_CY - 0.13, 0.06]} r={0.04} />
			</group>
		) : null}
		{list.includes('headband') ? (
			<mesh position={[0, HEAD_CY + 0.19, 0]}>
				<cylinderGeometry args={[HEAD_R + 0.02, HEAD_R + 0.02, 0.08, 32, 1, true]} />
				<meshStandardMaterial color={accent} side={2} roughness={0.6} />
			</mesh>
		) : null}
		{list.includes('crown') ? (
			<group position={[0, HEAD_CY + HEAD_HALF + 0.06, 0]}>
				<mesh>
					<cylinderGeometry args={[0.22, 0.22, 0.12, 20, 1, true]} />
					<meshStandardMaterial color="#F2C14E" metalness={0.6} roughness={0.25} side={2} />
				</mesh>
				{Array.from({length: 5}, (_, i) => {
					const a = (i / 5) * Math.PI * 2;
					return <HB key={i} size={[0.07, 0.12, 0.07]} color="#F2C14E" position={[Math.sin(a) * 0.21, 0.1, Math.cos(a) * 0.21]} r={0.03} />;
				})}
			</group>
		) : null}
		{list.includes('bow') ? (
			<group position={[HEAD_R * 0.55, HEAD_CY + HEAD_HALF + 0.02, 0.05]} rotation={[0, 0, -0.3]}>
				<HB size={[0.14, 0.12, 0.06]} color={accent} position={[-0.08, 0, 0]} r={0.04} />
				<HB size={[0.14, 0.12, 0.06]} color={accent} position={[0.08, 0, 0]} r={0.04} />
				<HB size={[0.06, 0.06, 0.07]} color={accent} position={[0, 0, 0]} r={0.02} />
			</group>
		) : null}
		{list.includes('mask') ? (
			<mesh position={[0, HEAD_CY - 0.15, 0]}>
				<cylinderGeometry args={[HEAD_R + 0.012, HEAD_R + 0.03, 0.24, 32, 1, true, -1.25, 2.5]} />
				<meshStandardMaterial color="#1B1F2A" side={2} roughness={0.8} />
			</mesh>
		) : null}
		{list.includes('earmuffs') ? (
			<group position={[0, HEAD_CY, 0]}>
				{[-1, 1].map((sd) => (
					<HB key={sd} size={[0.12, 0.22, 0.22]} color={accent} position={[sd * (HEAD_R + 0.05), 0, 0]} r={0.1} />
				))}
				<HB size={[0.7, 0.05, 0.06]} color="#2B2F38" position={[0, HEAD_HALF + 0.03, 0]} r={0.02} />
			</group>
		) : null}
	</group>
);
const BodyAccessories: React.FC<{list: string[]; accent: string; t: number; ph: number}> = ({list, accent, t, ph}) => (
	<group>
		{list.includes('cape') ? (
			<group position={[0, 4 * STUD - 0.05, -STUD / 2 - 0.04]} rotation={[0.12 + Math.sin(t * 2.4 + ph) * 0.06, 0, 0]}>
				<Box size={[2 * STUD + 0.1, 2.9 * STUD, 0.05]} color={accent} position={[0, -1.45 * STUD, 0]} r={0.02} />
			</group>
		) : null}
		{list.includes('scarf') ? (
			<group>
				<Box size={[2 * STUD + 0.08, 0.2, STUD + 0.1]} color={accent} position={[0, 4 * STUD - 0.06, 0]} r={0.08} texture="carpet" tile={0.6} />
				<Box size={[0.24, 0.62, 0.08]} color={accent} position={[0.3, 4 * STUD - 0.42, STUD / 2 + 0.06]} rotation={[0, 0, Math.sin(t * 2 + ph) * 0.05]} r={0.04} texture="carpet" tile={0.6} />
			</group>
		) : null}
		{list.includes('backpack') ? (
			<group position={[0, 3 * STUD, -STUD / 2 - 0.18]}>
				<Box size={[0.8, 0.9, 0.34]} color={accent} r={0.09} />
				<Box size={[0.6, 0.32, 0.06]} color={accent} position={[0, -0.2, -0.19]} r={0.04} />
			</group>
		) : null}
	</group>
);

/** A bicycle ridden by the character (held prop 'bike' + anim 'ride'): spoked wheels that spin while
 * the rider moves, a tube frame, saddle, bars and a turning crank. */
const Bike: React.FC<{t: number; moving: boolean; color: string}> = ({t, moving, color}) => {
	const spin = moving ? t * 9 : 0;
	const tube = (a: [number, number, number], b: [number, number, number], r = 0.045, c = color) => {
		const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const len = Math.hypot(d[0], d[1], d[2]);
		const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(d[0] / len, d[1] / len, d[2] / len));
		return (
			<mesh position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]} quaternion={q} castShadow>
				<cylinderGeometry args={[r, r, len, 10]} />
				<meshStandardMaterial color={c} roughness={0.35} metalness={0.3} />
			</mesh>
		);
	};
	const wheel = (z: number) => (
		<group position={[0, 0.55, z]} rotation={[spin, 0, 0]}>
			<mesh rotation={[0, Math.PI / 2, 0]} castShadow>
				<torusGeometry args={[0.52, 0.065, 10, 32]} />
				<meshStandardMaterial color="#1E1E22" roughness={0.8} />
			</mesh>
			{Array.from({length: 8}, (_, k) => (
				<mesh key={k} rotation={[(k / 8) * Math.PI, 0, 0]}>
					<cylinderGeometry args={[0.012, 0.012, 1.0, 6]} />
					<meshStandardMaterial color="#C9CDD2" metalness={0.6} roughness={0.3} />
				</mesh>
			))}
		</group>
	);
	const crank: [number, number, number] = [0, 0.6, 0.05];
	return (
		<group>
			{wheel(-0.95)}
			{wheel(0.95)}
			{tube([0, 0.55, -0.95], crank)}
			{tube(crank, [0, 1.22, -0.3])}
			{tube([0, 1.22, -0.3], [0, 1.32, 0.62])}
			{tube(crank, [0, 1.32, 0.62])}
			{tube([0, 1.32, 0.62], [0, 0.55, 0.95])}
			{tube([0, 0.55, -0.95], [0, 1.22, -0.3], 0.035)}
			{tube([0, 1.32, 0.62], [0, 1.6, 0.58], 0.04, '#2B2B2E')}
			{tube([-0.35, 1.6, 0.58], [0.35, 1.6, 0.58], 0.035, '#2B2B2E')}
			<mesh position={[0, 1.3, -0.33]} scale={[0.17, 0.06, 0.28]} castShadow>
				<sphereGeometry args={[1, 14, 10]} />
				<meshStandardMaterial color="#1E1E22" roughness={0.7} />
			</mesh>
			<group position={crank} rotation={[spin, 0, 0]}>
				{[-1, 1].map((sd) => (
					<mesh key={sd} position={[sd * 0.14, sd * 0.16, 0]}>
						<boxGeometry args={[0.18, 0.05, 0.1]} />
						<meshStandardMaterial color="#2B2B2E" />
					</mesh>
				))}
			</group>
		</group>
	);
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
	/** shot start (fallback action clock when the planner gave no animStart) */
	shotStart?: number;
	/** world point the head turns toward (speaker, partner, a crowd's centre of attention) */
	lookTarget?: [number, number, number];
	/** world-space hand targets for contact with another character */
	reachTargets?: {L?: [number, number, number]; R?: [number, number, number]; w: number; partner?: {pos: [number, number, number]; rotY: number; scale: number}};
	/** this character is speaking right now (bubble / dialogue): the mouth shapes syllables */
	talking?: boolean;
};

/** World-space height of the floating tag centre above the feet (shared with Composition for bubble anchoring). */
export const TAG_Y = 3.42;
export const TAG_H = 0.7;

export const BlockyCharacter: React.FC<CharacterProps> = ({character, actor, t, p, index, showTag = true, shotStart = 0, lookTarget, reachTargets, talking = false}) => {
	const ph = index * 1.7 + character.id.length * 0.61;
	// a timeline lets one shot hold a sequence of actions (stance -> strike -> recoil ...)
	let anim = actor.anim;
	let start = actor.animStart ?? shotStart;
	for (const e of actor.animTimeline ?? []) {
		if (t >= e.t) {
			anim = e.anim;
			start = e.t;
		}
	}
	// frozen actors hold the pose they had when the ice hit
	const tt = actor.frozen ? start + 0.4 : t;
	const pose = poseFor(anim, tt, ph, tt - start);
	const flip = actor.flip ? -1 : 1;
	let armL = flip === 1 ? pose.armL : ([pose.armR[0], -pose.armR[1]] as [number, number]);
	let armR = flip === 1 ? pose.armR : ([pose.armL[0], -pose.armL[1]] as [number, number]);
	// Roblox tool hold: a held weapon is carried with the arm forward and the weapon upright (never
	// pointed at the camera from a hanging arm); a cheer raises it overhead; the shield arm comes up
	{
		const held = (actor.propFrom === undefined || t >= actor.propFrom) && (actor.propUntil === undefined || t < actor.propUntil) ? actor.prop : 'none';
		if (held === 'sword' || held === 'spear' || held === 'hammer' || held === 'bow') {
			if (anim === 'cheer') armR = [-2.55, 0.12];
			else if (['idle', 'talk', 'listen', 'nod', 'sad', 'walk', 'run', 'point', 'laugh', 'wave'].includes(anim)) {
				const sw = anim === 'walk' || anim === 'run' ? Math.sin(t * (anim === 'run' ? 11 : 7)) * 0.12 : Math.sin(t * 1.3 + ph) * 0.03;
				armR = [-1.45 + sw, 0.08];
			}
		}
		if (held === 'shield' && !['strike', 'cast', 'throw', 'hit', 'fall', 'roll'].includes(anim)) armL = [-1.25, -0.25];
	}

	const pos = actorPos(actor, t, p);
	// hand contact: aim each arm at its target from the shoulder; if the target is closer than the
	// arm, drop the arm so the hand LANDS on the point (no hand sinking into the other body)
	if (reachTargets && reachTargets.w > 0) {
		const sc0 = (actor.scale ?? 1) * character.scale;
		const cy = Math.cos(-actor.rotY);
		const sy = Math.sin(-actor.rotY);
		const solve = (target: [number, number, number], side: -1 | 1): [number, number] => {
			const wx = (target[0] - pos[0]) / sc0;
			const wz = (target[2] - pos[2]) / sc0;
			const lx = wx * cy + wz * sy - side * 1.5 * STUD; // actor-local, relative to the shoulder
			const lz = -wx * sy + wz * cy;
			const ly = (target[1] - pos[1]) / sc0 - (4 * STUD - 0.1) - pose.y;
			const L = 1.0; // shoulder pivot -> palm
			const h = Math.hypot(lx, lz);
			let dx = lx;
			let dy = ly;
			let dz = lz;
			if (Math.hypot(h, ly) < L) {
				// target inside reach: keep its horizontal reach, hang the rest below the shoulder
				dy = h < L ? -Math.sqrt(L * L - h * h) : ly;
			}
			const n = Math.hypot(dx, dy, dz) || 1;
			dx /= n;
			dy /= n;
			dz /= n;
			// surface guard: the arm is rigid (R6), so if the palm or forearm would end INSIDE the
			// partner's body box, ease the arm back toward a relaxed hang (slightly outward) until clear
			const pt = reachTargets.partner;
			if (pt) {
				const ox = side * 0.25;
				const on = Math.hypot(ox, 1);
				const rest: [number, number, number] = [ox / on, -1 / on, 0];
				const inside = (u: number, v: [number, number, number]) => {
					const lpx = side * 1.5 * STUD + v[0] * L * u;
					const lpy = 4 * STUD - 0.1 + pose.y + v[1] * L * u;
					const lpz = v[2] * L * u;
					const cr = Math.cos(actor.rotY);
					const sr = Math.sin(actor.rotY);
					const wx2 = pos[0] + sc0 * (lpx * cr + lpz * sr);
					const wz2 = pos[2] + sc0 * (-lpx * sr + lpz * cr);
					const wy2 = pos[1] + sc0 * lpy;
					const rx2 = wx2 - pt.pos[0];
					const rz2 = wz2 - pt.pos[2];
					const cp = Math.cos(-pt.rotY);
					const sp = Math.sin(-pt.rotY);
					const px = (rx2 * cp + rz2 * sp) / pt.scale;
					const pz = (-rx2 * sp + rz2 * cp) / pt.scale;
					const py = (wy2 - pt.pos[1]) / pt.scale;
					// partner body (torso + arms + head) grown by half a hand
					return Math.abs(px) < 2 * STUD + 0.24 && Math.abs(pz) < STUD / 2 + 0.24 && py > -0.1 && py < 6 * STUD;
				};
				for (let k = 1; k <= 10; k++) {
					const v: [number, number, number] = [dx, dy, dz];
					if (!inside(1, v) && !inside(0.6, v)) break;
					const f = k / 10;
					const m = [lerp(dx, rest[0], f), lerp(dy, rest[1], f), lerp(dz, rest[2], f)];
					const mn = Math.hypot(m[0], m[1], m[2]) || 1;
					dx = m[0] / mn;
					dy = m[1] / mn;
					dz = m[2] / mn;
				}
			}
			const rz = Math.asin(Math.max(-1, Math.min(1, dx)));
			const rx = Math.atan2(-dz, -dy);
			return [rx, rz];
		};
		const blend = (a: [number, number], b: [number, number]): [number, number] => [lerp(a[0], b[0], reachTargets.w), lerp(a[1], b[1], reachTargets.w)];
		if (reachTargets.L) armL = blend(armL, solve(reachTargets.L, -1));
		if (reachTargets.R) armR = blend(armR, solve(reachTargets.R, 1));
	}
	const appear = appearScale(actor, t);

	// head turns toward what the character is attending to (eased, clamped like a real neck); the
	// eyes lead the head, so whatever the neck cannot cover the gaze does
	let attend = 0;
	if (lookTarget) {
		const dx = lookTarget[0] - pos[0];
		const dz = lookTarget[2] - pos[2];
		let a = Math.atan2(dx, dz) - actor.rotY;
		a = Math.atan2(Math.sin(a), Math.cos(a));
		pose.headY += Math.max(-0.85, Math.min(0.85, a)) * 0.85;
		attend = Math.max(-1, Math.min(1, a / 1.2));
	}
	// animated face rig: blended expressions, blinks, gaze, talking mouth, expression motion
	const speaking =
		talking || anim === 'talk' || anim === 'whisper' || (actor.talk ?? []).some(([a, b]) => t >= a && t < b);
	const face = faceTexture(
		faceAt({
			expression: actor.expression,
			timeline: actor.exprTimeline,
			t,
			seed: ph * 3.7,
			talking: speaking,
			attend,
			blink: character.personality?.blink,
			frozen: actor.frozen,
		}),
		character.face,
	);
	const outfit: Outfit = {skin: character.skin, shirt: character.shirt, shirt2: character.shirt2, shirtStyle: character.shirtStyle, shirtLogo: character.shirtLogo, pants: character.pants, pantsStyle: character.pantsStyle};
	const acc = character.accessories ?? [];
	const accent = character.shirt2 ?? character.shirt;
	const holding = (actor.propFrom === undefined || t >= actor.propFrom) && (actor.propUntil === undefined || t < actor.propUntil);
	const prop = holding ? actor.prop : 'none';

	const tagText = useMemo(() => {
		if (!actor.tag) return null;
		if (actor.tag.from !== undefined && actor.tag.to !== undefined) {
			const k = easeInOut(Math.min(1, p * 1.5));
			return String(Math.round(lerp(actor.tag.from, actor.tag.to, k)));
		}
		return actor.tag.text ?? null;
	}, [actor.tag, p]);

	const scale = (actor.scale ?? 1) * character.scale * appear;
	const skin = character.skin;
	const tagPulse = 1 + Math.sin(t * 3.2 + ph) * 0.05;
	const tagBob = Math.sin(t * 1.9 + ph) * 0.07;

	return (
		<group position={pos} rotation={[0, actor.rotY, 0]} scale={Math.max(0.0001, scale)}>
			{prop === 'bike' ? <Bike t={t} moving={Boolean(actor.to || actor.path)} color={character.shirt2 ?? '#D7263D'} /> : null}
			{/* rotation happens around (0, pivotY): feet for falls, the tucked centre for rolls */}
			<group position={[pose.x, pose.y + pose.pivotY, pose.z]} rotation={[pose.rotX, pose.yaw, pose.rotZ]}>
			<group position={[0, -pose.pivotY, 0]} scale={[1, pose.squash, 1]}>
				{/* torso: 2 x 2 x 1 studs */}
				<group position={[0, 3 * STUD, 0]} scale={[1, pose.breathe, 1]}>
					{/* textured shirt (shirt-template style: fabric, seams, pockets, prints per face) */}
					<mesh geometry={roundedBox(2 * STUD, 2 * STUD, STUD, 0.035)} material={torsoMaterials(outfit)} castShadow receiveShadow />
				</group>
				<BodyAccessories list={acc} accent={accent} t={t} ph={ph} />
				{/* head: rounded can + curved face decal */}
				<group position={[0, NECK_Y, 0]} rotation={[pose.headX, pose.headY, pose.headZ]}>
					<Can r={HEAD_R} h={HEAD_HALF} c={0.09} color={skin} position={[0, HEAD_CY, 0]} />
					<mesh geometry={faceGeo()} position={[0, HEAD_CY - 0.01, 0]}>
						<meshStandardMaterial map={face} transparent roughness={PLASTIC} depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
					</mesh>
					<Hair style={character.hairStyle} color={character.hair} shirt={character.shirt} />
					<HeadAccessories list={acc} hair={character.hair} accent={accent} mouthY={faceStyle(character.face).mouthY} t={t} />
				</group>
				{/* arms: 1 x 2 x 1 studs, sleeve over skin (shoulder pivot 0.1 below the top) */}
				{([
					[-1.5 * STUD, armL],
					[1.5 * STUD, armR],
				] as [number, [number, number]][]).map(([x, arm], i) => (
					<group key={i} position={[x, 4 * STUD - 0.1, 0]} rotation={[arm[0], 0, arm[1]]}>
						<mesh geometry={roundedBox(STUD, 1.22 * STUD, STUD, 0.035)} material={sleeveMaterials(outfit)} position={[0, 0.1 - 0.61 * STUD, 0]} castShadow receiveShadow />
						<HB size={[STUD - 0.005, 0.78 * STUD, STUD - 0.005]} color={skin} position={[0, 0.1 - 1.22 * STUD - 0.39 * STUD, 0]} r={0.035} />
						{actor.handFx && actor.handFx !== 'none' ? <HandFx type={actor.handFx} t={t} seed={i + index * 3} /> : null}
						{i === 1 && prop === 'phone' ? (
							<group position={[0, -1.0, 0.16]}>
								<Box size={[0.26, 0.44, 0.06]} color="#1B1F2A" r={0.03} />
								<Box size={[0.21, 0.36, 0.02]} color="#9FE8FF" emissive="#9FE8FF" emissiveIntensity={1.4} position={[0, 0, 0.035]} r={0.01} />
							</group>
						) : null}
						{i === 1 && prop === 'ball' ? (
							<mesh position={[0, -1.08, 0.12]} castShadow>
								<sphereGeometry args={[0.2, 20, 14]} />
								<meshPhysicalMaterial color="#D7263D" roughness={0.45} clearcoat={0.6} />
							</mesh>
						) : null}
						{i === 1 && prop === 'cup' ? (
							<group position={[0, -1.05, 0.2]}>
								<mesh>
									<cylinderGeometry args={[0.15, 0.12, 0.32, 14]} />
									<meshStandardMaterial color="#FFFFFF" roughness={0.4} />
								</mesh>
								<mesh position={[0, 0.15, 0]}>
									<cylinderGeometry args={[0.13, 0.13, 0.02, 14]} />
									<meshStandardMaterial color="#6B3E26" />
								</mesh>
								<Box size={[0.06, 0.16, 0.12]} color="#FFFFFF" position={[0.17, 0, 0]} r={0.03} />
								{Array.from({length: 3}, (_, k) => {
									const cyc = (t * 0.6 + k / 3) % 1;
									return (
										<mesh key={k} position={[Math.sin(t * 2 + k) * 0.05, 0.25 + cyc * 0.45, 0]}>
											<sphereGeometry args={[0.04 + cyc * 0.05, 8, 6]} />
											<meshBasicMaterial color="#FFFFFF" transparent opacity={0.35 * (1 - cyc)} depthWrite={false} />
										</mesh>
									);
								})}
							</group>
						) : null}
						{i === 1 && prop === 'umbrella' ? (
							<group position={[0, -1.0, 0]}>
								<Box size={[0.05, 1.6, 0.05]} color="#2B2F38" position={[0, 0.75, 0]} r={0.02} />
								<mesh position={[0, 1.6, 0]}>
									<coneGeometry args={[1.0, 0.45, 8, 1, true]} />
									<meshStandardMaterial color="#E03A3A" side={2} roughness={0.5} />
								</mesh>
							</group>
						) : null}
						{i === 1 && prop === 'sword' ? (
							<group position={[0, -1.05, 0.12]} rotation={[Math.PI / 2 - 0.25, 0, 0]}>
								<Box size={[0.12, 0.34, 0.12]} color="#5A3A26" position={[0, -0.12, 0]} r={0.03} />
								<Box size={[0.5, 0.08, 0.12]} color="#E8C25A" position={[0, 0.07, 0]} r={0.03} />
								<Box size={[0.14, 1.5, 0.05]} color="#FFF3C4" emissive="#FFD34D" emissiveIntensity={1.4} position={[0, 0.85, 0]} r={0.03} />
								<Glow position={[0, 0.9, 0]} color="#FFD34D" size={1.6} opacity={0.45} />
							</group>
						) : null}
						{i === 1 && prop === 'spear' ? (
							<group position={[0, -1.05, 0.1]}>
								<Box size={[0.08, 2.8, 0.08]} color="#8A5A36" position={[0, 0.5, 0]} r={0.02} />
								<mesh position={[0, 2.05, 0]}>
									<coneGeometry args={[0.14, 0.5, 4]} />
									<meshStandardMaterial color="#FFF3C4" emissive="#FFD34D" emissiveIntensity={1.4} />
								</mesh>
								<Glow position={[0, 2.0, 0]} color="#FFD34D" size={1.1} opacity={0.5} />
							</group>
						) : null}
						{i === 1 && prop === 'hammer' ? (
							<group position={[0, -1.05, 0.12]} rotation={[Math.PI / 2 - 0.3, 0, 0]}>
								<Box size={[0.1, 1.2, 0.1]} color="#6B4A2E" position={[0, 0.35, 0]} r={0.03} />
								<Box size={[0.62, 0.38, 0.38]} color="#E8C25A" emissive="#FFB000" emissiveIntensity={0.6} position={[0, 1.0, 0]} r={0.06} />
								<Glow position={[0, 1.0, 0]} color="#FFB000" size={1.4} opacity={0.45} />
							</group>
						) : null}
						{i === 1 && prop === 'bow' ? (
							<group position={[0, -1.0, 0.12]} rotation={[0, Math.PI / 2, 0]}>
								<mesh rotation={[0, 0, Math.PI / 2]}>
									<torusGeometry args={[0.65, 0.04, 8, 24, Math.PI]} />
									<meshStandardMaterial color="#FFF3C4" emissive="#FFD34D" emissiveIntensity={1.2} />
								</mesh>
								<Box size={[0.015, 1.3, 0.015]} color="#FFFFFF" position={[0, 0, 0]} r={0.005} />
								<Glow position={[0.3, 0, 0]} color="#FFD34D" size={1.4} opacity={0.4} />
							</group>
						) : null}
						{i === 0 && prop === 'shield' ? (
							<group position={[0, -0.8, 0.32]} rotation={[Math.PI / 2, 0, 0]}>
								<mesh>
									<cylinderGeometry args={[0.6, 0.6, 0.08, 24]} />
									<meshStandardMaterial color="#E8C25A" metalness={0.5} roughness={0.3} />
								</mesh>
								<mesh position={[0, 0.05, 0]}>
									<cylinderGeometry args={[0.25, 0.25, 0.04, 16]} />
									<meshStandardMaterial color="#FFF3C4" emissive="#FFD34D" emissiveIntensity={1.2} />
								</mesh>
							</group>
						) : null}
						{i === 1 && prop === 'bell' ? (
							// a brass hand bell: it swings and rings while the arm is up (wave / cheer), hangs still otherwise
							<group position={[0, -1.12, 0.05]} rotation={[(anim === 'wave' || anim === 'cheer' ? Math.sin(t * 16) * 0.55 : 0) + Math.PI, 0, 0]}>
								<mesh position={[0, -0.1, 0]}>
									<cylinderGeometry args={[0.05, 0.06, 0.26, 12]} />
									<meshStandardMaterial color="#5B3A1E" roughness={0.6} />
								</mesh>
								<mesh position={[0, 0.18, 0]} castShadow>
									<cylinderGeometry args={[0.1, 0.3, 0.38, 20, 1, true]} />
									<meshStandardMaterial color="#D4A43A" metalness={0.85} roughness={0.25} side={THREE.DoubleSide} />
								</mesh>
								<mesh position={[0, 0.0, 0]}>
									<sphereGeometry args={[0.1, 12, 8]} />
									<meshStandardMaterial color="#D4A43A" metalness={0.85} roughness={0.25} />
								</mesh>
								<mesh position={[Math.sin(t * 16 + 1) * 0.06, 0.36, 0]}>
									<sphereGeometry args={[0.06, 10, 8]} />
									<meshStandardMaterial color="#8A6A2A" metalness={0.7} roughness={0.4} />
								</mesh>
							</group>
						) : null}
						{i === 1 && prop === 'lantern' ? (
							<group position={[0, -1.15, 0.12]}>
								<Box size={[0.04, 0.3, 0.04]} color="#2B2F38" position={[0, 0.05, 0]} r={0.01} />
								<Box size={[0.36, 0.06, 0.36]} color="#2B2F38" position={[0, -0.12, 0]} r={0.02} />
								<Box size={[0.3, 0.4, 0.3]} color="#FFE7A3" emissive="#FFC94D" emissiveIntensity={2.2} position={[0, -0.36, 0]} r={0.04} />
								<Box size={[0.36, 0.06, 0.36]} color="#2B2F38" position={[0, -0.6, 0]} r={0.02} />
								<Glow position={[0, -0.36, 0]} color="#FFC94D" size={2.6 + Math.sin(t * 6 + index) * 0.15} opacity={0.75} />
								<pointLight position={[0, -0.36, 0.2]} color="#FFC94D" intensity={6} distance={7} decay={1.6} />
							</group>
						) : null}
						{i === 1 && prop === 'pan' ? (
							<group position={[0, -1.02, 0.45]}>
								<Box size={[0.08, 0.06, 0.5]} color="#2B2F38" position={[0, 0, -0.2]} r={0.02} />
								<mesh position={[0, 0.02, 0.2]}>
									<cylinderGeometry args={[0.36, 0.3, 0.1, 18]} />
									<meshStandardMaterial color="#2B2F38" metalness={0.5} roughness={0.35} />
								</mesh>
								<mesh position={[0, 0.08, 0.2]} scale={[1 + Math.sin(t * 9) * 0.03, 1, 1 + Math.cos(t * 8) * 0.03]}>
									<cylinderGeometry args={[0.2, 0.2, 0.03, 16]} />
									<meshStandardMaterial color="#FFFFFF" roughness={0.6} />
								</mesh>
								<mesh position={[0.02, 0.11, 0.22]}>
									<sphereGeometry args={[0.08, 12, 8]} />
									<meshStandardMaterial color="#FFC21A" roughness={0.4} emissive="#FFB000" emissiveIntensity={0.2} />
								</mesh>
								{[0, 1, 2, 3].map((k) => {
									const ph = (t * 0.9 + k / 4) % 1;
									return (
										<mesh key={k} position={[Math.sin(t * 2 + k) * 0.12, 0.2 + ph * 0.9, 0.2]}>
											<sphereGeometry args={[0.05 + ph * 0.1, 8, 6]} />
											<meshBasicMaterial color="#FFFFFF" transparent opacity={0.4 * (1 - ph)} depthWrite={false} />
										</mesh>
									);
								})}
							</group>
						) : null}
						{i === 1 && prop === 'treat' ? (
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
						<mesh geometry={roundedBox(STUD - 0.004, 2 * STUD - 0.12, STUD, 0.035)} material={legMaterials(outfit)} position={[0, -STUD + 0.06, 0]} castShadow receiveShadow />
						<HB size={[STUD - 0.004, 0.14, STUD + 0.02]} color="#2A2D34" position={[0, -2 * STUD + 0.07, 0.01]} r={0.03} />
					</group>
				))}
			</group>
			</group>
			{/* props carried by the whole body */}
			{prop === 'car' ? (
				<group position={[0, 2.95 + pose.y, 0]} scale={0.42} rotation={[0, Math.PI / 2, 0]}>
					<Car position={[0, 0, 0]} color="#3D7DD8" lighting="day" lights={false} />
				</group>
			) : null}
			{prop === 'jar' ? (
				<group position={[0, 2.0 + pose.y, 0.75]}>
					<mesh>
						<cylinderGeometry args={[0.32, 0.32, 0.6, 20]} />
						<meshStandardMaterial color="#B9F3FF" transparent opacity={0.45} roughness={0.1} />
					</mesh>
					<HandFx type="glow" t={t} seed={7} />
				</group>
			) : null}
			{prop === 'backpack' ? <Box size={[0.8, 0.85, 0.35]} color="#E8B04A" position={[0, 1.6 + pose.y, -0.45]} r={0.08} /> : null}
			{actor.frozen ? (
				<mesh position={[0, 1.45, 0]}>
					<boxGeometry args={[1.85, 3.1, 1.1]} />
					<meshStandardMaterial color="#BFEFFF" transparent opacity={0.42} roughness={0.08} metalness={0.1} emissive="#5FC8FF" emissiveIntensity={0.25} />
				</mesh>
			) : null}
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
