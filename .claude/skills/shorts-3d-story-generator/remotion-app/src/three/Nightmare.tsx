import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {Actor, Character} from '../types/storyboard';
import {poseFor} from './BlockyCharacter';
import {actorPos} from './motion';

/**
 * The nightmare: a tall, thin, pitch-black humanoid (character "monster": "nightmare"). Built in
 * human units (~3.1 tall at scale 1, so give the character scale ~1.7) with stick-thin limbs, arms
 * that hang past the knees, long fingers, a small oval head, two glowing eyes and a huge pale grin.
 * It plays every anim of the normal rig (walk, run, reach, grab, point...) through poseFor, plus a
 * horror layer: a twitching head, trembling fingers, a stooped lean, dark wisps coming off it.
 * appear "stretch" (appearAt): grows up out of a smaller body (a transformation), with a jolt.
 */

let skinTex: THREE.CanvasTexture | null = null;
const skin = () => {
	if (skinTex) return skinTex;
	const c = document.createElement('canvas');
	c.width = c.height = 128;
	const g = c.getContext('2d')!;
	g.fillStyle = '#040405';
	g.fillRect(0, 0, 128, 128);
	let s = 7;
	const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
	for (let i = 0; i < 900; i++) {
		const v = 9 + Math.floor(rnd() * 16);
		g.fillStyle = `rgb(${v},${v},${v + 4})`;
		g.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 1.5, 1 + rnd() * 1.5);
	}
	skinTex = new THREE.CanvasTexture(c);
	skinTex.wrapS = skinTex.wrapT = THREE.RepeatWrapping;
	skinTex.repeat.set(2, 4);
	return skinTex;
};

const grinTexs = new Map<string, THREE.CanvasTexture>();
/** the grin: a wide pale crescent packed with teeth, cut into the black face */
const grin = (open: number) => {
	const key = open.toFixed(2);
	const hit = grinTexs.get(key);
	if (hit) return hit;
	const c = document.createElement('canvas');
	c.width = 256;
	c.height = 128;
	const g = c.getContext('2d')!;
	const lip = (y0: number, sag: number) => {
		g.moveTo(10, y0);
		g.quadraticCurveTo(128, y0 + sag, 246, y0);
	};
	g.beginPath();
	lip(22, 70);
	g.quadraticCurveTo(128, 22 + 70 + 34 * open + 30, 10, 22);
	g.closePath();
	g.fillStyle = '#1A0606';
	g.fill();
	g.save();
	g.clip();
	// two rows of uneven teeth
	g.fillStyle = '#E9E4D4';
	for (let i = 0; i < 17; i++) {
		const x = 14 + i * 14;
		const top = 22 + 70 * (1 - ((x - 128) / 118) ** 2) * 0.5;
		g.fillRect(x, top - 30, 11, 30 + 10 + (i % 3) * 3);
		const bot = top + 26 + 34 * open;
		g.fillRect(x + 4, bot - 4, 11, 40);
	}
	g.restore();
	g.strokeStyle = '#000000';
	g.lineWidth = 3;
	g.beginPath();
	lip(22, 70);
	g.stroke();
	const t = new THREE.CanvasTexture(c);
	grinTexs.set(key, t);
	return t;
};

const LIMB = new THREE.CylinderGeometry(1, 0.78, 1, 16, 1);
const BALL = new THREE.SphereGeometry(1, 28, 20);
/** a smooth tapering body: narrow hips, a pinched waist, a hollow ribcage, bony shoulders (flattened in z) */
const TORSO = new THREE.LatheGeometry(
	[
		[0.001, 1.46],
		[0.12, 1.5],
		[0.135, 1.58],
		[0.085, 1.78],
		[0.12, 1.96],
		[0.165, 2.14],
		[0.205, 2.3],
		[0.16, 2.4],
		[0.05, 2.45],
		[0.001, 2.46],
	].map(([r, y]) => new THREE.Vector2(r, y)),
	28,
);

const smooth = (x: number) => {
	const k = Math.max(0, Math.min(1, x));
	return k * k * (3 - 2 * k);
};

type Props = {character: Character; actor: Actor; t: number; p: number; index: number; shotStart?: number; lookTarget?: [number, number, number]};

export const Nightmare: React.FC<Props> = ({character, actor, t, p, index, shotStart = 0, lookTarget}) => {
	const mat = useMemo(() => new THREE.MeshStandardMaterial({color: '#FFFFFF', map: skin(), roughness: 0.72, metalness: 0.3}), []);
	const eyeCol = character.eyes ?? '#FF2A2A';
	const ph = index * 1.7 + 0.4;

	let anim = actor.anim;
	let start = actor.animStart ?? shotStart;
	for (const e of [...(actor.animTimeline ?? [])].sort((a, b) => a.t - b.t)) {
		if (e.t <= t) {
			anim = e.anim;
			start = e.t;
		}
	}
	const pose = poseFor(anim, t, ph, t - start);
	const pos = actorPos(actor, t, p);
	const sc = (actor.scale ?? 1) * character.scale;

	// ---- gait: walk / run are driven by the distance actually covered, so the long feet never slide
	const from = actor.path?.from ?? actor.pos;
	const dist = Math.hypot(pos[0] - from[0], pos[2] - from[2]);
	const running = anim === 'run';
	const gait = anim === 'walk' || running;
	let thighL = pose.legL;
	let thighR = pose.legR;
	let kneeL = 0.06;
	let kneeR = 0.06;
	let elbowL = 0.22;
	let elbowR = 0.22;
	let armL: [number, number] = [pose.armL[0], pose.armL[1] - 0.06];
	let armR: [number, number] = [pose.armR[0], pose.armR[1] + 0.06];
	let lean = 0.1;
	let bob = 0;
	let sway = 0;
	if (gait) {
		const stride = (running ? 4.6 : 3.0) * (sc / 1.7);
		const cyc = (dist > 0.05 ? (dist / stride) * Math.PI * 2 : (t - start) * (running ? 7 : 3.2)) + ph;
		const A = running ? 0.72 : 0.42;
		const kB = running ? 1.35 : 0.75;
		thighL = -A * Math.sin(cyc);
		thighR = A * Math.sin(cyc);
		kneeL = 0.06 + kB * Math.max(0, Math.cos(cyc)) ** 1.4;
		kneeR = 0.06 + kB * Math.max(0, -Math.cos(cyc)) ** 1.4;
		bob = -(running ? 0.06 : 0.035) * Math.abs(Math.cos(cyc));
		sway = (running ? 0.03 : 0.05) * Math.sin(cyc);
		if (running) {
			// arms trail behind, loose, swinging a little late
			armL = [0.95 + 0.25 * Math.sin(cyc - 0.6), -0.12];
			armR = [0.95 - 0.25 * Math.sin(cyc - 0.6), 0.12];
			elbowL = elbowR = 0.35;
			lean = 0.42;
		} else {
			// long arms dangle and swing with a lag, the hands drifting past the knees
			armL = [0.32 * Math.sin(cyc - 0.5), -0.07];
			armR = [-0.32 * Math.sin(cyc - 0.5), 0.07];
			elbowL = 0.18 + 0.12 * Math.max(0, -Math.sin(cyc - 0.5));
			elbowR = 0.18 + 0.12 * Math.max(0, Math.sin(cyc - 0.5));
			lean = 0.16;
		}
	} else if (anim === 'reach' || anim === 'grab' || anim === 'point') {
		elbowL = elbowR = 0.05; // reaching arms straighten
		lean = 0.18;
	}
	// arms hold in a slow, heavy drift (never a buzz)
	const drift = Math.sin(t * 1.1 + ph) * 0.03;
	armL = [armL[0] + drift, armL[1]];
	armR = [armR[0] - drift, armR[1]];

	// ---- horror layer, all smooth: a slow uneasy head roll, and every ~3.4 s a sharp tilt that eases back
	const cyc2 = (t + ph * 2) % 3.4;
	const snap = cyc2 < 0.18 ? smooth(cyc2 / 0.18) : cyc2 < 0.9 ? 1 : 1 - smooth((cyc2 - 0.9) / 0.7);
	const side = Math.floor((t + ph * 2) / 3.4) % 2 ? 1 : -1;
	pose.headZ += 0.38 * snap * side + Math.sin(t * 0.7 + ph) * 0.1;
	pose.headX += 0.1 + Math.sin(t * 0.5 + ph) * 0.04 - (running ? 0.25 : 0);
	pose.rotX += lean;
	const breath = 1 + Math.sin(t * 1.6 + ph) * 0.025;
	if (lookTarget) {
		let a = Math.atan2(lookTarget[0] - pos[0], lookTarget[2] - pos[2]) - actor.rotY;
		a = Math.atan2(Math.sin(a), Math.cos(a));
		pose.headY += Math.max(-1.1, Math.min(1.1, a));
	}

	// transformation: stretches up out of a short, wide body, overshoots, settles
	let sx = 1;
	let sy = 1;
	if (actor.appear === ('stretch' as never) && actor.appearAt !== undefined) {
		if (t < actor.appearAt) return null;
		const k = Math.max(0, Math.min(1, (t - actor.appearAt) / 1.3));
		const e = 1 - (1 - k) ** 3;
		sy = 0.42 + 0.58 * e + Math.sin(k * Math.PI) * 0.1;
		sx = 1.5 - 0.5 * e;
	}
	const act = anim === 'run' || anim === 'grab' || anim === 'reach' || anim === 'whisper' ? 0.4 : 0;
	const open = Math.min(1, 0.3 + 0.25 * (0.5 + 0.5 * Math.sin(t * 0.8 + ph)) + act);

	const seg = (len: number, r: number) => <mesh geometry={LIMB} material={mat} position={[0, -len / 2, 0]} scale={[r, len, r]} castShadow />;
	const joint = (r: number) => <mesh geometry={BALL} material={mat} scale={r} />;
	const hand = (sd: number) => (
		<group>
			<mesh geometry={BALL} material={mat} position={[0, -0.04, 0]} scale={[0.045, 0.075, 0.03]} />
			{[-0.03, -0.01, 0.01, 0.03].map((x, k) => {
				const curl = 0.15 + 0.18 * (0.5 + 0.5 * Math.sin(t * 1.3 + k * 0.7 + ph)) + (anim === 'grab' ? 0.5 : 0);
				return (
					<group key={k} position={[x * sd, -0.1, 0]} rotation={[-curl * 0.5, 0, x * 2.5 * sd]}>
						{seg(0.11, 0.011)}
						<group position={[0, -0.11, 0]} rotation={[-curl, 0, 0]}>
							{joint(0.011)}
							{seg(0.1 - Math.abs(k - 1.5) * 0.012, 0.009)}
						</group>
					</group>
				);
			})}
		</group>
	);
	const leg = (x: number, thigh: number, knee: number, key: number) => (
		<group key={key} position={[x, 1.5, 0]} rotation={[thigh, 0, 0]}>
			{joint(0.08)}
			{seg(0.76, 0.075)}
			<group position={[0, -0.76, 0]} rotation={[knee, 0, 0]}>
				{joint(0.058)}
				{seg(0.74, 0.058)}
				{/* a long narrow foot kept roughly flat to the ground */}
				<group position={[0, -0.74, 0]} rotation={[-(thigh + knee) * 0.85, 0, 0]}>
					<mesh geometry={BALL} material={mat} position={[0, -0.01, 0.07]} scale={[0.055, 0.03, 0.16]} />
				</group>
			</group>
		</group>
	);
	const arm = (x: number, a: [number, number], elbow: number, sd: number, key: number) => (
		<group key={key} position={[x, 2.33, 0]} rotation={[a[0], 0, a[1]]}>
			{joint(0.06)}
			{seg(0.78, 0.046)}
			<group position={[0, -0.78, 0]} rotation={[-elbow, 0, 0]}>
				{joint(0.04)}
				{seg(0.8, 0.036)}
				<group position={[0, -0.8, 0]}>{hand(sd)}</group>
			</group>
		</group>
	);
	const wisps = Array.from({length: 9}, (_, k) => {
		const c = (t * 0.35 + k / 9) % 1;
		return (
			<mesh key={k} position={[Math.sin(k * 2.4 + t * 0.6) * 0.3, 0.3 + c * 3.0, Math.cos(k * 1.7) * 0.2]} scale={0.12 + c * 0.28}>
				<sphereGeometry args={[1, 12, 10]} />
				<meshBasicMaterial color="#000000" transparent opacity={0.26 * (1 - c) * Math.min(1, c * 6)} depthWrite={false} />
			</mesh>
		);
	});

	return (
		<group position={pos} rotation={[0, actor.rotY, 0]} scale={[sc * sx, sc * sy, sc * sx]}>
			{wisps}
			<group position={[pose.x, pose.y + bob + pose.pivotY, pose.z]} rotation={[0, pose.yaw, pose.rotZ + sway]}>
				<group position={[0, -pose.pivotY, 0]}>
					{leg(-0.085, thighL, kneeL, 0)}
					{leg(0.085, thighR, kneeR, 1)}
					{/* the upper body leans from the hips */}
					<group position={[0, 1.5, 0]} rotation={[pose.rotX, 0, 0]}>
						<group position={[0, -1.5, 0]}>
							<mesh geometry={TORSO} material={mat} scale={[1, 1, 0.58 * breath]} castShadow />
							{arm(-0.215, armL, elbowL, -1, 0)}
							{arm(0.215, armR, elbowR, 1, 1)}
							{/* neck + small oval head */}
							<mesh geometry={LIMB} material={mat} position={[0, 2.53, 0]} scale={[0.038, 0.2, 0.038]} />
							<group position={[0, 2.62, 0]} rotation={[pose.headX, pose.headY, pose.headZ]}>
								<mesh geometry={BALL} material={mat} position={[0, 0.2, 0]} scale={[0.15, 0.23, 0.165]} castShadow />
								{[-1, 1].map((s) => (
									<group key={s} position={[s * 0.058, 0.26, 0.14]}>
										<mesh geometry={BALL} scale={[0.03, 0.021, 0.012]}>
											<meshBasicMaterial color={eyeCol} toneMapped={false} />
										</mesh>
										<mesh geometry={BALL} scale={0.07}>
											<meshBasicMaterial color={eyeCol} transparent opacity={0.2} depthWrite={false} toneMapped={false} />
										</mesh>
									</group>
								))}
								<mesh position={[0, 0.13, 0.158]} rotation={[-0.2, 0, 0]}>
									<planeGeometry args={[0.27, 0.135]} />
									<meshBasicMaterial map={grin(Math.round(open * 20) / 20)} transparent toneMapped={false} color="#BDB8AA" />
								</mesh>
							</group>
						</group>
					</group>
				</group>
			</group>
			<pointLight position={[0, 2.95, 0.5]} color={eyeCol} intensity={1.2} distance={3} decay={2} />
		</group>
	);
};
