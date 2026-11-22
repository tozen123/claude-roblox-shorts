import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {Lighting, SkyEmotion} from '../types/storyboard';
import {seeded} from '../types/storyboard';
import {Box, PALETTES} from './common';

const cache = new Map<string, THREE.CanvasTexture>();

const gradientTexture = (lighting: Lighting) => {
	const key = `sky|${lighting}`;
	let t = cache.get(key);
	if (!t) {
		const P = PALETTES[lighting];
		const c = document.createElement('canvas');
		c.width = 16;
		c.height = 512;
		const ctx = c.getContext('2d')!;
		const g = ctx.createLinearGradient(0, 0, 0, 512);
		g.addColorStop(0, P.skyTop);
		g.addColorStop(0.3, P.skyTop);
		g.addColorStop(0.46, P.skyMid);
		g.addColorStop(0.56, P.skyBottom);
		g.addColorStop(1, P.skyBottom);
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, 16, 512);
		t = new THREE.CanvasTexture(c);
		t.colorSpace = THREE.SRGBColorSpace;
		cache.set(key, t);
	}
	return t;
};

const drawBodyFace = (ctx: CanvasRenderingContext2D, e: SkyEmotion, moon: boolean) => {
	const ink = moon ? '#3B4A7A' : '#7A3B00';
	ctx.lineCap = 'round';
	ctx.strokeStyle = ink;
	ctx.fillStyle = ink;
	const ey = 232;
	// eyes
	for (const cx of [196, 316]) {
		ctx.beginPath();
		if (e === 'smiling') {
			ctx.lineWidth = 13;
			ctx.arc(cx, ey + 8, 24, Math.PI * 1.1, Math.PI * 1.9);
			ctx.stroke();
		} else if (e === 'crying') {
			ctx.lineWidth = 13;
			ctx.arc(cx, ey - 14, 24, Math.PI * 0.1, Math.PI * 0.9);
			ctx.stroke();
			ctx.fillStyle = '#5BB8FF';
			ctx.beginPath();
			ctx.roundRect(cx - 10, ey + 14, 20, 120, 10);
			ctx.fill();
			ctx.fillStyle = ink;
		} else {
			ctx.ellipse(cx, ey, 17, e === 'worried' ? 23 : 19, 0, 0, Math.PI * 2);
			ctx.fill();
			ctx.fillStyle = '#FFFFFF';
			ctx.beginPath();
			ctx.arc(cx - 5, ey - 7, 6, 0, Math.PI * 2);
			ctx.fill();
			ctx.fillStyle = ink;
		}
	}
	// brows
	ctx.lineWidth = 11;
	if (e === 'worried' || e === 'crying') {
		ctx.beginPath();
		ctx.moveTo(166, 190);
		ctx.lineTo(218, 172);
		ctx.moveTo(346, 190);
		ctx.lineTo(294, 172);
		ctx.stroke();
	} else if (e === 'frowning') {
		ctx.beginPath();
		ctx.moveTo(166, 176);
		ctx.lineTo(220, 196);
		ctx.moveTo(346, 176);
		ctx.lineTo(292, 196);
		ctx.stroke();
	}
	// mouth
	ctx.lineWidth = 14;
	ctx.beginPath();
	if (e === 'smiling') {
		ctx.moveTo(196, 300);
		ctx.quadraticCurveTo(256, 366, 316, 300);
	} else if (e === 'worried') {
		ctx.moveTo(214, 322);
		ctx.quadraticCurveTo(236, 306, 256, 322);
		ctx.quadraticCurveTo(276, 338, 298, 322);
	} else {
		ctx.moveTo(204, 338);
		ctx.quadraticCurveTo(256, 290, 308, 338);
	}
	ctx.stroke();
	// cheeks
	if (e === 'smiling') {
		ctx.fillStyle = moon ? 'rgba(150,170,255,0.5)' : 'rgba(255,110,80,0.45)';
		for (const cx of [150, 362]) {
			ctx.beginPath();
			ctx.ellipse(cx, 288, 26, 16, 0, 0, Math.PI * 2);
			ctx.fill();
		}
	}
};

const bodyTexture = (body: 'sun' | 'moon', e: SkyEmotion, dim: boolean) => {
	const key = `body|${body}|${e}|${dim}`;
	let t = cache.get(key);
	if (!t) {
		const c = document.createElement('canvas');
		c.width = 512;
		c.height = 512;
		const ctx = c.getContext('2d')!;
		const moon = body === 'moon';
		// soft glow
		const glow = ctx.createRadialGradient(256, 256, 120, 256, 256, 256);
		glow.addColorStop(0, moon ? 'rgba(200,215,255,0.55)' : dim ? 'rgba(220,225,235,0.4)' : 'rgba(255,225,120,0.7)');
		glow.addColorStop(1, 'rgba(255,255,255,0)');
		ctx.fillStyle = glow;
		ctx.fillRect(0, 0, 512, 512);
		// disc
		const disc = ctx.createRadialGradient(220, 210, 20, 256, 256, 170);
		if (moon) {
			disc.addColorStop(0, '#FFFFFF');
			disc.addColorStop(1, '#C9D4F5');
		} else if (dim) {
			disc.addColorStop(0, '#F1F1EA');
			disc.addColorStop(1, '#C9CCD3');
		} else {
			disc.addColorStop(0, '#FFF6A8');
			disc.addColorStop(1, '#FFC531');
		}
		ctx.fillStyle = disc;
		ctx.beginPath();
		ctx.arc(256, 256, 168, 0, Math.PI * 2);
		ctx.fill();
		ctx.lineWidth = 8;
		ctx.strokeStyle = moon ? '#9CAAD8' : dim ? '#9EA3AD' : '#F29A1F';
		ctx.stroke();
		if (moon) {
			ctx.fillStyle = 'rgba(150,165,215,0.45)';
			for (const [x, y, r] of [
				[330, 150, 22],
				[150, 330, 16],
				[360, 350, 12],
				[190, 140, 10],
			]) {
				ctx.beginPath();
				ctx.arc(x, y, r, 0, Math.PI * 2);
				ctx.fill();
			}
		}
		drawBodyFace(ctx, e, moon);
		t = new THREE.CanvasTexture(c);
		t.colorSpace = THREE.SRGBColorSpace;
		cache.set(key, t);
	}
	return t;
};

const Cloud: React.FC<{position: [number, number, number]; scale: number; color: string; seed: number}> = ({
	position,
	scale,
	color,
	seed,
}) => {
	const parts = useMemo(() => {
		const r = seeded(seed);
		return Array.from({length: 4}, (_, i) => ({
			x: (i - 1.5) * 1.5 + (r() - 0.5) * 0.5,
			y: r() * 0.7,
			z: (r() - 0.5) * 0.8,
			w: 2.0 + r() * 1.3,
			h: 1.1 + r() * 0.8,
		}));
	}, [seed]);
	return (
		<group position={position} scale={scale}>
			{parts.map((c, i) => (
				<mesh key={i} position={[c.x, c.y, c.z]}>
					<boxGeometry args={[c.w, c.h, 1.6]} />
					<meshBasicMaterial color={color} fog={false} />
				</mesh>
			))}
		</group>
	);
};

export type SkyProps = {
	lighting: Lighting;
	body: 'sun' | 'moon' | 'none';
	emotion: SkyEmotion;
	/** global time (seconds) */
	t: number;
	/** seconds since the current shot started (drives the emotion "pop") */
	localT: number;
	camPos: [number, number, number];
	camDir: [number, number, number];
	flash: number;
};

/**
 * Sky dome + drifting low-poly clouds + the signature expressive Sun/Moon.
 * The body is anchored relative to the camera so it stays in the upper-left of frame
 * in every exterior shot; everything is a pure function of `t`.
 */
export const ReactiveSky: React.FC<SkyProps> = ({lighting, body, emotion, t, localT, camPos, camDir, flash}) => {
	const P = PALETTES[lighting];
	const grad = gradientTexture(lighting);
	const tex = bodyTexture(body === 'none' ? 'moon' : body, emotion, lighting === 'storm');

	const clouds = useMemo(() => {
		const r = seeded(77);
		return Array.from({length: 11}, (_, i) => ({
			x: -90 + r() * 180,
			y: 26 + r() * 22,
			z: -70 - r() * 40,
			s: 1.6 + r() * 2.2,
			speed: 0.5 + r() * 0.8,
			seed: i + 3,
		}));
	}, []);

	const stars = useMemo(() => {
		const r = seeded(912);
		return Array.from({length: 70}, () => ({
			x: -120 + r() * 240,
			y: 30 + r() * 80,
			z: -118,
			s: 0.25 + r() * 0.5,
			ph: r() * 6.28,
		}));
	}, []);

	// Fixed world direction (like a real, infinitely distant sun): up-left of the default view axis.
	void camDir;
	const f = new THREE.Vector3(0, 0, -1);
	const bodyPos = new THREE.Vector3(camPos[0] - 17, camPos[1] + 35, camPos[2] - 118);
	const pop = 1 + Math.max(0, 1 - localT / 0.35) * 0.18;
	const bodyScale = 21 * pop * (1 + Math.sin(t * 1.5) * 0.02);
	const stormCloud = lighting === 'storm';

	return (
		<group>
			<mesh position={[camPos[0], 0, camPos[2]]} scale={[1, 1, 1]}>
				<sphereGeometry args={[190, 24, 24]} />
				<meshBasicMaterial map={grad} side={THREE.BackSide} fog={false} depthWrite={false} />
			</mesh>
			{lighting === 'night'
				? stars.map((s, i) => (
						<mesh key={i} position={[s.x + camPos[0], s.y, s.z + camPos[2]]}>
							<planeGeometry args={[s.s, s.s]} />
							<meshBasicMaterial
								color="#FFFFFF"
								fog={false}
								transparent
								opacity={0.55 + 0.45 * Math.sin(t * 2.2 + s.ph)}
							/>
						</mesh>
					))
				: null}
			{/* rays behind the sun */}
			{body === 'sun' && !stormCloud ? (
				<group position={[bodyPos.x, bodyPos.y, bodyPos.z]} rotation={[0, Math.atan2(-f.x, -f.z), 0]}>
					{Array.from({length: 10}, (_, i) => {
						const a = (i / 10) * Math.PI * 2 + t * 0.25;
						const R = 10.2 * pop;
						return (
							<mesh key={i} position={[Math.cos(a) * R, Math.sin(a) * R, -0.5]} rotation={[0, 0, a - Math.PI / 2]}>
								<planeGeometry args={[1.9, 3.8]} />
								<meshBasicMaterial color="#FFD44A" fog={false} transparent opacity={0.92} side={THREE.DoubleSide} depthWrite={false} />
							</mesh>
						);
					})}
				</group>
			) : null}
			{body === 'none' ? null : (
				<sprite position={[bodyPos.x, bodyPos.y, bodyPos.z]} scale={[bodyScale, bodyScale, 1]}>
					<spriteMaterial map={tex} transparent fog={false} depthWrite={false} toneMapped={false} />
				</sprite>
			)}
			{clouds.map((c, i) => {
				const x = ((c.x + t * c.speed + 90) % 180) - 90;
				return (
					<Cloud
						key={i}
						position={[x + camPos[0] * 0.5, c.y, c.z + camPos[2] * 0.5]}
						scale={c.s * (stormCloud ? 1.7 : 1)}
						color={flash > 0.3 ? '#DDE6F5' : P.cloud}
						seed={c.seed}
					/>
				);
			})}
			{stormCloud
				? Array.from({length: 8}, (_, i) => (
						<Box
							key={i}
							size={[26, 5, 14]}
							color={flash > 0.3 ? '#C9D4E8' : '#2B3442'}
							position={[-70 + i * 20 + Math.sin(t * 0.3 + i) * 2 + camPos[0], 30 + (i % 3) * 2.5, -40 - (i % 2) * 12 + camPos[2]]}
							r={2}
							cast={false}
							receive={false}
						/>
					))
				: null}
		</group>
	);
};
