import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {Lighting} from '../types/storyboard';
import {Box} from './common';
import {isDark} from './Scenery';

type V = [number, number, number];

const Beam: React.FC<{a: V; b: V; r?: number; color: string; metal?: number; emissive?: string; ei?: number}> = ({a, b, r = 0.12, color, metal = 0.3, emissive, ei = 0}) => {
	const {pos, q, len} = useMemo(() => {
		const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
		return {
			pos: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] as V,
			q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()),
			len: d.length() || 1e-3,
		};
	}, [a[0], a[1], a[2], b[0], b[1], b[2]]); // eslint-disable-line react-hooks/exhaustive-deps
	return (
		<mesh position={pos} quaternion={q} castShadow>
			<cylinderGeometry args={[r, r, len, 10]} />
			<meshStandardMaterial color={color} roughness={0.35} metalness={metal} emissive={emissive ?? '#000000'} emissiveIntensity={ei} />
		</mesh>
	);
};

const CABIN_COLORS = ['#EF476F', '#FFD166', '#06D6A0', '#118AB2', '#F78C6B', '#B983FF'];

/** Seat height of the gondola at the top of a wheel (riders sit here: actor y = this). */
export const ferrisSeatY = (hub: number, radius: number) => hub + radius - 2.35;

/** An open gondola: floor, bench + backrest facing +z, corner posts, a striped canopy, a lap bar. The
 * pivot (where it hangs from the wheel) is at the local origin; the seat top is 2.35 below it. */
const Gondola: React.FC<{color: string; sway: number; lit: boolean; t: number}> = ({color, sway, lit, t}) => {
	const seat = -2.35;
	return (
		<group rotation={[sway, 0, sway * 0.4]}>
			<Beam a={[0, 0, 0]} b={[0, -0.25, 0]} r={0.08} color="#E9ECEF" metal={0.6} />
			{/* canopy */}
			<Box size={[2.7, 0.16, 1.9]} color={color} position={[0, -0.32, 0]} r={0.08} />
			<Box size={[2.9, 0.08, 2.1]} color="#FFFFFF" position={[0, -0.42, 0]} r={0.04} />
			{/* corner posts */}
			{[-1.25, 1.25].map((x) => [-0.8, 0.8].map((z) => <Beam key={`${x}${z}`} a={[x, -0.42, z]} b={[x, seat - 0.6, z]} r={0.045} color="#E9ECEF" metal={0.6} />))}
			{/* floor, bench, backrest, side panels, lap bar */}
			<Box size={[2.6, 0.14, 1.8]} color="#3A3F4A" position={[0, seat - 0.62, 0]} r={0.05} />
			<Box size={[2.5, 0.2, 0.75]} color={color} position={[0, seat - 0.1, -0.42]} r={0.06} />
			<Box size={[2.5, 1.0, 0.14]} color={color} position={[0, seat + 0.42, -0.82]} r={0.06} />
			{[-1.27, 1.27].map((x) => (
				<Box key={x} size={[0.1, 0.75, 1.7]} color={color} position={[x, seat - 0.22, 0]} r={0.04} />
			))}
			<Box size={[2.5, 0.42, 0.08]} color="#FFFFFF" position={[0, seat - 0.4, 0.86]} r={0.03} />
			{lit ? (
				<mesh position={[0, -0.52, 0]}>
					<sphereGeometry args={[0.09, 10, 8]} />
					<meshStandardMaterial color="#FFF1C1" emissive="#FFD36B" emissiveIntensity={2.4 + Math.sin(t * 3) * 0.3} />
				</mesh>
			) : null}
		</group>
	);
};

/**
 * Ferris wheel (scene kit kind 'ferris_wheel'): two tubular rims joined by cross-ties, spokes from the
 * hub (between the gondolas, so the top cabin is never hidden), A-frame legs on both sides, an axle,
 * open gondolas that always hang level (and sway), chasing rim lights, a boarding platform with steps.
 * `spin` rad/s (0 = stopped, e.g. while two people sit in the top cabin).
 */
export const FerrisWheel: React.FC<{
	position: V;
	rotY?: number;
	hub?: number;
	radius?: number;
	count?: number;
	spin?: number;
	color?: string;
	t: number;
	lighting: Lighting;
}> = ({position, rotY = 0, hub = 10.8, radius = 8, count = 10, spin = 0, color = '#F4F5F7', t, lighting}) => {
	const night = isDark(lighting) || lighting === 'golden';
	const rot = spin * t;
	const W = 1.25; // half-width between the two rims
	const nb = 56;
	const bulbs = useMemo(() => Array.from({length: nb}, (_, i) => (i / nb) * Math.PI * 2), []);
	const legX = radius * 0.72;
	return (
		<group position={position} rotation={[0, rotY, 0]}>
			{/* boarding platform + steps + fence */}
			<Box size={[7, 0.5, 4.6]} color="#C9B79C" position={[0, 0.25, 0]} r={0.08} texture="planks" />
			{[0, 1, 2].map((k) => (
				<Box key={k} size={[2.4, 0.17, 0.5]} color="#B5A285" position={[0, 0.085 + k * 0.17 - 0.0, 2.55 + (2 - k) * 0.45]} r={0.03} />
			))}
			{[-3.4, 3.4].map((x) => (
				<Box key={x} size={[0.1, 0.9, 4.4]} color="#E63946" position={[x, 0.95, 0]} r={0.03} />
			))}
			{/* A-frame legs on both sides + cross braces + axle */}
			{[-W - 0.7, W + 0.7].map((z) => (
				<group key={z}>
					<Beam a={[-legX, 0.5, z * 1.25]} b={[0, hub, z]} r={0.22} color={color} metal={0.45} />
					<Beam a={[legX, 0.5, z * 1.25]} b={[0, hub, z]} r={0.22} color={color} metal={0.45} />
					<Beam a={[-legX * 0.55, hub * 0.42, z * 1.12]} b={[legX * 0.55, hub * 0.42, z * 1.12]} r={0.1} color={color} metal={0.45} />
				</group>
			))}
			<Beam a={[0, hub, -W - 1.1]} b={[0, hub, W + 1.1]} r={0.32} color="#ADB5BD" metal={0.8} />
			{/* the turning wheel */}
			<group position={[0, hub, 0]} rotation={[0, 0, rot]}>
				{[-W, W].map((z) => (
					<group key={z} position={[0, 0, z]}>
						<mesh castShadow>
							<torusGeometry args={[radius, 0.13, 8, 96]} />
							<meshStandardMaterial color={color} metalness={0.45} roughness={0.35} />
						</mesh>
						<mesh>
							<torusGeometry args={[radius * 0.55, 0.08, 6, 72]} />
							<meshStandardMaterial color={color} metalness={0.45} roughness={0.35} />
						</mesh>
						<mesh rotation={[Math.PI / 2, 0, 0]}>
							<cylinderGeometry args={[0.9, 0.9, 0.3, 24]} />
							<meshStandardMaterial color="#E63946" metalness={0.3} roughness={0.4} />
						</mesh>
						{/* spokes sit BETWEEN the gondola hangers */}
						{Array.from({length: count * 2}, (_, k) => {
							const a = ((k + 0.5) / (count * 2)) * Math.PI * 2;
							return <Beam key={k} a={[Math.sin(a) * 0.8, Math.cos(a) * 0.8, 0]} b={[Math.sin(a) * radius, Math.cos(a) * radius, 0]} r={0.06} color={color} metal={0.45} />;
						})}
						{/* chasing rim lights */}
						{bulbs.map((a, i) => {
							const ph = (Math.sin(t * 5 - i * 0.55) + 1) / 2;
							const c = ['#FFE08A', '#FF6FA8', '#7FE7FF'][i % 3];
							return (
								<mesh key={i} position={[Math.sin(a) * radius, Math.cos(a) * radius, z > 0 ? 0.16 : -0.16]}>
									<sphereGeometry args={[0.13, 8, 6]} />
									<meshStandardMaterial color={c} emissive={c} emissiveIntensity={night ? 0.6 + ph * 2.4 : 0.15 + ph * 0.3} />
								</mesh>
							);
						})}
					</group>
				))}
				{/* cross-ties between the rims at each hanger + the hanger axles */}
				{Array.from({length: count}, (_, k) => {
					const a = (k / count) * Math.PI * 2;
					return <Beam key={k} a={[Math.sin(a) * radius, Math.cos(a) * radius, -W]} b={[Math.sin(a) * radius, Math.cos(a) * radius, W]} r={0.08} color="#ADB5BD" metal={0.8} />;
				})}
			</group>
			{/* gondolas: hang from the rotating hangers but stay level */}
			{Array.from({length: count}, (_, k) => {
				const a = (k / count) * Math.PI * 2 + rot;
				const px = -Math.sin(a) * radius;
				const py = hub + Math.cos(a) * radius;
				const sway = Math.sin(t * 1.3 + k * 1.7) * 0.035;
				return (
					<group key={k} position={[px, py, 0]}>
						<Gondola color={CABIN_COLORS[k % CABIN_COLORS.length]} sway={sway} lit={night} t={t + k} />
					</group>
				);
			})}
			{night ? <pointLight position={[0, hub, radius * 0.4]} color="#FFC6E0" intensity={30} distance={30} decay={1.6} /> : null}
		</group>
	);
};

const signTexCache = new Map<string, THREE.CanvasTexture>();
const signTexture = (text: string, bg: string) => {
	const key = `${text}|${bg}`;
	const hit = signTexCache.get(key);
	if (hit) return hit;
	const c = document.createElement('canvas');
	c.width = 1024;
	c.height = 200;
	const g = c.getContext('2d')!;
	g.fillStyle = bg;
	g.fillRect(0, 0, 1024, 200);
	g.strokeStyle = '#FFFFFF';
	g.lineWidth = 12;
	g.beginPath();
	g.roundRect(16, 16, 992, 168, 26);
	g.stroke();
	g.fillStyle = '#FFFFFF';
	let fs = 124;
	g.font = `900 ${fs}px Arial, Helvetica, sans-serif`;
	while (g.measureText(text).width > 900 && fs > 40) {
		fs -= 4;
		g.font = `900 ${fs}px Arial, Helvetica, sans-serif`;
	}
	g.textAlign = 'center';
	g.textBaseline = 'middle';
	g.fillText(text, 512, 106);
	const tex = new THREE.CanvasTexture(c);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.anisotropy = 8;
	signTexCache.set(key, tex);
	return tex;
};

/**
 * Street-name sign (kind 'street_sign'): a green post with two crossed name blades on top. `text` is
 * the main blade (facing the camera, +z), `text2` the cross street. With `textTo` + "swapOn" (word ->
 * swapAt) the main blade flips over and shows the new name (a street renamed on screen).
 */
export const StreetSign: React.FC<{position: V; rotY?: number; text: string; text2?: string; textTo?: string; swapAt?: number; color?: string; t: number}> = ({
	position,
	rotY = 0,
	text,
	text2,
	textTo,
	swapAt,
	color = '#1E7B3C',
	t,
}) => {
	const k = swapAt === undefined || !textTo ? 0 : Math.max(0, Math.min(1, (t - swapAt) / 0.55));
	const e = k < 1 ? 1 - Math.pow(1 - k, 3) : 1;
	const flip = e * Math.PI;
	const bounce = k > 0 && k < 1 ? Math.sin(k * Math.PI) * 0.12 : 0;
	const front = signTexture(text, color);
	const back = signTexture(textTo ?? text, color);
	// flipBack: the back face reads upright after the blade turns over about its long (x) axis
	const blade = (tex: THREE.Texture, texBack: THREE.Texture, flipBack = false) => (
		<>
			<mesh castShadow>
				<boxGeometry args={[2.3, 0.44, 0.05]} />
				<meshStandardMaterial color={color} roughness={0.45} metalness={0.2} />
			</mesh>
			<mesh position={[0, 0, 0.027]}>
				<planeGeometry args={[2.3, 0.44]} />
				<meshStandardMaterial map={tex} roughness={0.4} />
			</mesh>
			<mesh position={[0, 0, -0.027]} rotation={flipBack ? [Math.PI, 0, 0] : [0, Math.PI, 0]}>
				<planeGeometry args={[2.3, 0.44]} />
				<meshStandardMaterial map={texBack} roughness={0.4} />
			</mesh>
		</>
	);
	return (
		<group position={position} rotation={[0, rotY, 0]}>
			<mesh position={[0, 0.12, 0]} castShadow>
				<cylinderGeometry args={[0.16, 0.2, 0.24, 16]} />
				<meshStandardMaterial color="#B9B2A4" roughness={0.9} />
			</mesh>
			{/* the pole stops UNDER the blades: they sit on top of it on a bracket, so it never crosses the text */}
			{/* with no cross blade the pole runs right up to the name blade's bottom edge */}
			<mesh position={[0, (text2 ? 2.56 : 3.0) / 2, 0]} castShadow>
				<cylinderGeometry args={[0.065, 0.075, text2 ? 2.56 : 3.0, 14]} />
				<meshStandardMaterial color="#2F6B3A" metalness={0.5} roughness={0.35} />
			</mesh>
			<mesh position={[0, text2 ? 2.6 : 3.02, 0]}>
				<cylinderGeometry args={[0.1, 0.09, 0.1, 14]} />
				<meshStandardMaterial color="#2F6B3A" metalness={0.5} roughness={0.35} />
			</mesh>
			<mesh position={[0, 3.04, 0]}>
				<boxGeometry args={[0.16, 0.05, 0.16]} />
				<meshStandardMaterial color="#2F6B3A" metalness={0.5} roughness={0.35} />
			</mesh>
			{/* main blade: front shows the old name, the back the new one; it flips about its long axis */}
			{/* both faces read the current name except while it turns over (then old front, new back) */}
			<group position={[0, 3.3 + bounce, 0]} rotation={[k > 0 && k < 1 ? flip : 0, 0, 0]}>
				{k <= 0 ? blade(front, front) : k >= 1 ? blade(back, back) : blade(front, back, true)}
			</group>
			{text2 ? (
				<group position={[0, 2.86, 0]} rotation={[0, Math.PI / 2, 0]}>
					{blade(signTexture(text2, color), signTexture(text2, color))}
				</group>
			) : null}
		</group>
	);
};
