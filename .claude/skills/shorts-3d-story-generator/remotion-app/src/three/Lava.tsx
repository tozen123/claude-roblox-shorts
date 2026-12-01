import React, {useMemo} from 'react';
import * as THREE from 'three';
import {surfaceTexture} from './surfaces';
import {seeded} from '../types/storyboard';

const maskCache = new Map<string, THREE.CanvasTexture>();
/** Alpha mask for lava streams on a cone (u = around, v = up): `n` wavy streams from the crater, widening downhill. */
export const lavaStreamMask = (n: number, seed: number): THREE.CanvasTexture => {
	const key = `${n}|${seed}`;
	let t = maskCache.get(key);
	if (t) return t;
	const c = document.createElement('canvas');
	c.width = 512;
	c.height = 256;
	const ctx = c.getContext('2d')!;
	ctx.fillStyle = '#000';
	ctx.fillRect(0, 0, 512, 256);
	ctx.fillStyle = '#FFF';
	const r = seeded(seed * 5 + 1);
	for (let k = 0; k < n; k++) {
		const u0 = (0.5 + (k - (n - 1) / 2) * (0.07 + r() * 0.03)) * 512; // streams face the front (u ~ 0.5)
		const ph = r() * 6.28;
		const left: [number, number][] = [];
		const right: [number, number][] = [];
		for (let y = 0; y <= 256; y += 8) {
			const f = y / 256; // 0 = crater (canvas top = apex), 1 = foot
			const cx = u0 + Math.sin(f * 7 + ph) * 10 * f + (k - (n - 1) / 2) * 40 * f * f;
			const w = 3 + f * (16 + r() * 4) + Math.sin(f * 13 + ph) * 2 * f;
			left.push([cx - w, y]);
			right.push([cx + w, y]);
		}
		ctx.beginPath();
		left.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
		right.reverse().forEach(([x, y]) => ctx.lineTo(x, y));
		ctx.closePath();
		ctx.fill();
		ctx.beginPath(); // a spreading fan at the foot
		ctx.ellipse(left[left.length - 1][0] + 18, 250, 30, 10, 0, 0, Math.PI * 2);
		ctx.fill();
	}
	t = new THREE.CanvasTexture(c);
	maskCache.set(key, t);
	return t;
};

/** Lava streams painted ON a mountain cone (same geometry, a hair larger): they hug every facet and glow. */
export const LavaStreams: React.FC<{r: number; h: number; n: number; seed: number; t: number; at?: number; segments: number}> = ({r, h, n, seed, t, at, segments}) => {
	const mask = useMemo(() => lavaStreamMask(n, seed), [n, seed]);
	const tex = useMemo(() => {
		const base = surfaceTexture('lava', '#FF5A1F', 1, 1);
		if (!base) return null;
		const c = base.clone();
		c.needsUpdate = true;
		c.wrapS = c.wrapT = THREE.RepeatWrapping;
		c.repeat.set(14, 5);
		return c;
	}, []);
	if (at !== undefined && t < at) return null;
	const k = at === undefined ? 1 : Math.min(1, (t - at) / 1.2); // flares up when it erupts
	if (tex) tex.offset.set(0, t * 0.08); // pours downhill
	return (
		<mesh position={[0, h / 2, 0]} scale={[1.012, 1.004, 1.012]}>
			<coneGeometry args={[r, h, segments, 1, true]} />
			<meshStandardMaterial color="#FFFFFF" map={tex ?? undefined} emissive="#FFFFFF" emissiveMap={tex ?? undefined}
				emissiveIntensity={1.3 * k} alphaMap={mask} alphaTest={0.5} transparent={false} roughness={0.7} side={THREE.FrontSide} />
		</mesh>
	);
};

/**
 * Molten lava flow (scene-kit "lava"): an irregular, lumpy blob with a thick bevelled edge, dark crust
 * plates drifting over glowing cracks (texture scrolls along the flow), a hot rim, bubbles that swell and
 * pop, and a heat light. size = [width, thickness, length]; it flows toward +z of its own rotation.
 */
export const Lava: React.FC<{size: number[]; t: number; seed: number; color?: string; flow?: number}> = ({size, t, seed, color, flow = 0.06}) => {
	const w = size[0] ?? 8;
	const th = Math.max(0.15, size[1] || 0.35);
	const l = size[2] ?? 8;
	const col = color ?? '#FF5A1F';
	const {geo, rim} = useMemo(() => {
		const rnd = seeded(seed * 7 + 11);
		const make = (grow: number) => {
			const sh = new THREE.Shape();
			const n = 48;
			const wob: number[] = [];
			for (let k = 0; k < 6; k++) wob.push(rnd() * Math.PI * 2);
			for (let k = 0; k <= n; k++) {
				const a = (k / n) * Math.PI * 2;
				// superellipse (a fat rounded rectangle) with a wavy, uneven edge
				const c = Math.cos(a);
				const s = Math.sin(a);
				const ex = Math.sign(c) * Math.pow(Math.abs(c), 0.55);
				const ey = Math.sign(s) * Math.pow(Math.abs(s), 0.55);
				const r = 1 + 0.09 * Math.sin(a * 3 + wob[0]) + 0.06 * Math.sin(a * 5 + wob[1]) + 0.04 * Math.sin(a * 9 + wob[2]);
				const x = ex * (w / 2) * r * grow;
				const y = ey * (l / 2) * r * grow;
				if (k === 0) sh.moveTo(x, y);
				else sh.lineTo(x, y);
			}
			return sh;
		};
		const bev = Math.min(0.5, Math.min(w, l) * 0.08);
		const g = new THREE.ExtrudeGeometry(make(1), {depth: th * 0.4, bevelEnabled: true, bevelThickness: th * 0.6, bevelSize: bev, bevelSegments: 3, curveSegments: 4});
		const rg = new THREE.ShapeGeometry(make(1.08));
		return {geo: g, rim: rg};
	}, [w, l, th, seed]);
	const tex = useMemo(() => {
		const base = surfaceTexture('lava', col, 1, 1);
		if (!base) return null;
		const c = base.clone();
		c.needsUpdate = true;
		c.wrapS = c.wrapT = THREE.RepeatWrapping;
		c.repeat.set(1 / 5, 1 / 5); // extrude UVs are in world units: one crust tile ~5 m
		return c;
	}, [col]);
	if (tex) tex.offset.set(Math.sin(t * 0.3 + seed) * 0.01, -t * flow); // the crust drifts with the flow
	const bubbles = useMemo(() => {
		const rnd = seeded(seed * 13 + 5);
		return Array.from({length: Math.max(3, Math.round((w * l) / 14))}, () => ({
			x: (rnd() - 0.5) * w * 0.7,
			z: (rnd() - 0.5) * l * 0.7,
			ph: rnd(),
			sp: 0.5 + rnd() * 0.5,
			r: 0.18 + rnd() * 0.22,
		}));
	}, [w, l, seed]);
	const pulse = 1 + 0.15 * Math.sin(t * 2.1 + seed);
	return (
		<group>
			{/* hot glowing rim where the molten edge meets the ground */}
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
				<primitive object={rim} attach="geometry" />
				<meshBasicMaterial color="#FF8A2A" transparent opacity={0.75} depthWrite={false} toneMapped={false} />
			</mesh>
			<mesh geometry={geo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
				<meshStandardMaterial
					color="#FFFFFF"
					map={tex ?? undefined}
					emissive="#FFFFFF"
					emissiveMap={tex ?? undefined}
					emissiveIntensity={1.05 * pulse}
					roughness={0.75}
					metalness={0}
				/>
			</mesh>
			{bubbles.map((b, k) => {
				const ph = (t * b.sp + b.ph) % 1; // swell, then pop
				const s = ph < 0.8 ? (ph / 0.8) * b.r : b.r * (1 - (ph - 0.8) / 0.2) * 1.4;
				return (
					<mesh key={k} position={[b.x, th + 0.05, b.z]} scale={[s, s * 0.7, s]}>
						<sphereGeometry args={[1, 10, 8]} />
						<meshBasicMaterial color={ph < 0.8 ? '#FFB347' : '#FFE08A'} toneMapped={false} />
					</mesh>
				);
			})}
			<pointLight position={[0, 1.5, 0]} color="#FF6A1F" intensity={6 * pulse * Math.min(3, (w * l) / 40)} distance={Math.max(w, l) * 1.6} decay={1.5} />
		</group>
	);
};
