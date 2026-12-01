import React from 'react';
import * as THREE from 'three';
import {surfaceTexture} from './surfaces';

/** Horror kit: a bedside digital clock and a town clock tower, both able to jump to a new time on a word. */

const digitTexs = new Map<string, THREE.CanvasTexture>();
const digits = (text: string, color: string) => {
	const key = text + color;
	const hit = digitTexs.get(key);
	if (hit) return hit;
	const c = document.createElement('canvas');
	c.width = 256;
	c.height = 112;
	const g = c.getContext('2d')!;
	g.fillStyle = '#050505';
	g.fillRect(0, 0, 256, 112);
	g.font = 'bold 84px "Courier New", monospace';
	g.textAlign = 'center';
	g.textBaseline = 'middle';
	g.fillStyle = color + '22';
	g.fillText('88:88', 128, 60);
	g.shadowColor = color;
	g.shadowBlur = 18;
	g.fillStyle = color;
	g.fillText(text, 128, 60);
	const t = new THREE.CanvasTexture(c);
	digitTexs.set(key, t);
	return t;
};

/** A black bedside alarm clock with glowing digits; on swapAt it flickers, then reads textTo. */
export const DigitalClock: React.FC<{position: [number, number, number]; rotY?: number; text: string; textTo?: string; swapAt?: number; color?: string; scale?: number; t: number}> = ({
	position,
	rotY = 0,
	text,
	textTo,
	swapAt,
	color = '#FF2A2A',
	scale = 1,
	t,
}) => {
	let shown = text;
	let on = 1;
	if (textTo && swapAt !== undefined && t >= swapAt) {
		const d = t - swapAt;
		on = d < 0.5 ? (Math.floor(d * 22) % 3 === 0 ? 0.15 : 1) : 0.85 + 0.15 * Math.abs(Math.sin(t * 9));
		shown = d < 0.25 ? '--:--' : textTo;
	}
	return (
		<group position={position} rotation={[0, rotY, 0]} scale={scale}>
			<mesh position={[0, 0.2, 0]} castShadow>
				<boxGeometry args={[0.72, 0.4, 0.3]} />
				<meshStandardMaterial color="#141416" roughness={0.5} />
			</mesh>
			<mesh position={[0, 0.21, 0.152]}>
				<planeGeometry args={[0.62, 0.27]} />
				<meshBasicMaterial map={digits(shown, color)} toneMapped={false} color={new THREE.Color(on, on, on)} />
			</mesh>
			<pointLight position={[0, 0.25, 0.5]} color={color} intensity={0.9 * on} distance={3.5} decay={2} />
		</group>
	);
};

const parse = (s: string): number => {
	const [h, m] = s.split(':').map(Number);
	return ((h % 12) + (m || 0) / 60) * 60; // minutes on a 12-hour dial
};

/** A stone clock tower with a glowing face. `text` "9:10" sets the hands; on swapAt the hands spin to textTo. */
export const ClockTower: React.FC<{position: [number, number, number]; rotY?: number; text: string; textTo?: string; swapAt?: number; scale?: number; t: number; dark?: boolean}> = ({
	position,
	rotY = 0,
	text,
	textTo,
	swapAt,
	scale = 1,
	t,
	dark,
}) => {
	let mins = parse(text);
	if (textTo && swapAt !== undefined && t >= swapAt) {
		const k = Math.min(1, (t - swapAt) / 1.2);
		const e = 1 - (1 - k) ** 3;
		let to = parse(textTo);
		while (to < mins + 720) to += 720; // spins forward at least one full turn
		mins = mins + (to - mins) * e;
	}
	const hourA = -((mins / 720) * Math.PI * 2);
	const minA = -(((mins % 60) / 60) * Math.PI * 2);
	const stone = surfaceTexture('stone', '#8C8478', 2, 6);
	const H = 14;
	return (
		<group position={position} rotation={[0, rotY, 0]} scale={scale}>
			<mesh position={[0, H / 2, 0]} castShadow receiveShadow>
				<boxGeometry args={[3, H, 3]} />
				<meshStandardMaterial color={stone ? '#FFFFFF' : '#8C8478'} map={stone ?? undefined} roughness={0.95} />
			</mesh>
			<mesh position={[0, H + 1.6, 0]} castShadow>
				<coneGeometry args={[2.4, 3.2, 4]} />
				<meshStandardMaterial color="#3B3A44" roughness={0.8} />
			</mesh>
			<group position={[0, H - 2.4, 1.52]}>
				<mesh>
					<circleGeometry args={[1.25, 40]} />
					<meshStandardMaterial color="#F1E9D2" emissive="#F6E7B8" emissiveIntensity={dark ? 0.7 : 0.15} />
				</mesh>
				<mesh position={[0, 0, -0.01]}>
					<circleGeometry args={[1.4, 40]} />
					<meshStandardMaterial color="#2B2420" />
				</mesh>
				{Array.from({length: 12}, (_, k) => (
					<mesh key={k} position={[Math.sin((k / 12) * Math.PI * 2) * 1.08, Math.cos((k / 12) * Math.PI * 2) * 1.08, 0.01]} rotation={[0, 0, -(k / 12) * Math.PI * 2]}>
						<planeGeometry args={[0.07, k % 3 === 0 ? 0.24 : 0.13]} />
						<meshBasicMaterial color="#1B1B1B" />
					</mesh>
				))}
				<group rotation={[0, 0, hourA]}>
					<mesh position={[0, 0.33, 0.03]}>
						<planeGeometry args={[0.13, 0.66]} />
						<meshBasicMaterial color="#111111" />
					</mesh>
				</group>
				<group rotation={[0, 0, minA]}>
					<mesh position={[0, 0.47, 0.04]}>
						<planeGeometry args={[0.08, 0.94]} />
						<meshBasicMaterial color="#111111" />
					</mesh>
				</group>
				<mesh position={[0, 0, 0.05]}>
					<circleGeometry args={[0.08, 16]} />
					<meshBasicMaterial color="#111111" />
				</mesh>
			</group>
		</group>
	);
};
