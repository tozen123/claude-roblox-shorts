import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {Lighting} from '../types/storyboard';
import {seeded} from '../types/storyboard';
import {Box} from './common';
import {surfaceTexture} from './surfaces';
import {isDark} from './Scenery';
import {Wreath} from './Xmas';

const HOUSE_COLORS = ['#F7C8A0', '#F2E3B3', '#BFE3F2', '#F5B7B1', '#C9E8B5', '#E8D3F0', '#FFE08A'];
const ROOF_COLORS = ['#C0503B', '#8E4A35', '#5C6F8F', '#A8452E', '#6B7F56'];
const DOOR_COLORS = ['#7A4B2A', '#C0392B', '#2E5E8C', '#3E7D5A', '#F2C14E'];
const TRIM = '#FFFFFF';

/** Triangular gable wall (in the y/z plane, extruded `thick` along x), apex `rh` above its base. */
const gableGeo = (span: number, rh: number, thick: number) => {
	const sh = new THREE.Shape();
	sh.moveTo(-span / 2, 0);
	sh.lineTo(span / 2, 0);
	sh.lineTo(0, rh);
	sh.closePath();
	const g = new THREE.ExtrudeGeometry(sh, {depth: thick, bevelEnabled: false});
	g.translate(0, 0, -thick / 2);
	g.rotateY(Math.PI / 2);
	return g;
};

/** Framed window: white casing, sill, glass with a cross mullion, optional shutters + flower box. */
const Window: React.FC<{pos: [number, number, number]; w?: number; h?: number; glass: string; on: boolean; shutter?: string; flowers?: string}> = ({
	pos,
	w = 1.0,
	h = 1.1,
	glass,
	on,
	shutter,
	flowers,
}) => (
	<group position={pos}>
		<Box size={[w + 0.2, h + 0.2, 0.08]} color={TRIM} r={0.03} cast={false} />
		<Box size={[w, h, 0.1]} color={glass} emissive={on ? '#FFC94D' : '#000000'} emissiveIntensity={on ? 1.6 : 0} roughness={0.15} r={0.02} cast={false} />
		<Box size={[0.06, h, 0.14]} color={TRIM} r={0.01} cast={false} />
		<Box size={[w, 0.06, 0.14]} color={TRIM} r={0.01} cast={false} />
		<Box size={[w + 0.36, 0.1, 0.22]} color={TRIM} position={[0, -h / 2 - 0.12, 0.06]} r={0.03} cast={false} />
		{shutter
			? [-1, 1].map((sd) => (
					<group key={sd} position={[sd * (w / 2 + 0.28), 0, 0.02]}>
						<Box size={[0.3, h + 0.1, 0.06]} color={shutter} r={0.02} cast={false} />
						{[-0.3, 0, 0.3].map((y) => (
							<Box key={y} size={[0.22, 0.04, 0.08]} color={new THREE.Color(shutter).multiplyScalar(0.8).getStyle()} position={[0, y * h, 0]} r={0.01} cast={false} />
						))}
					</group>
				))
			: null}
		{flowers ? (
			<group position={[0, -h / 2 - 0.32, 0.2]}>
				<Box size={[w + 0.1, 0.26, 0.28]} color="#8A5A36" r={0.04} cast={false} texture="planks" />
				{Array.from({length: 5}, (_, i) => (
					<Box key={i} size={[0.17, 0.17, 0.17]} color={i % 2 ? flowers : '#FFFFFF'} position={[(i - 2) * (w / 5), 0.2, 0]} r={0.08} cast={false} />
				))}
				<Box size={[w, 0.14, 0.22]} color="#4DB35A" position={[0, 0.14, 0]} r={0.07} cast={false} />
			</group>
		) : null}
	</group>
);

/**
 * Suburban house (Roblox build style): concrete foundation, siding/brick walls with corner boards,
 * a pitched shingle roof with overhanging eaves, white fascia, ridge cap and gable ends, a front
 * cross-gable over a covered porch (columns, railing, steps), a panelled door with a light and
 * knob, framed windows with mullions, sills, shutters and flower boxes, a brick chimney and shrubs.
 * `detail` = false keeps the silhouette + windows only (far rows).
 */
export const House: React.FC<{
	position: [number, number, number];
	seed: number;
	lighting: Lighting;
	rotY?: number;
	scale?: number;
	detail?: boolean;
	/** a blackout: every window dark */
	lightsOff?: boolean;
	/** Christmas: snow on the roof, coloured bulbs along the front eave, a wreath on the door */
	xmas?: boolean;
	t?: number;
}> = ({position, seed, lighting, rotY = 0, scale = 1, detail = true, lightsOff = false, xmas = false, t = 0}) => {
	const r = seeded(seed);
	const w = 4.6 + r() * 1.6;
	const h = 3.4 + r() * 1.2;
	const d = 4.2 + r() * 1.0;
	const wall = HOUSE_COLORS[Math.floor(r() * HOUSE_COLORS.length)];
	const roof = ROOF_COLORS[Math.floor(r() * ROOF_COLORS.length)];
	const lit = isDark(lighting) || lighting === 'golden';
	const winOn = lit && r() > 0.25 && !lightsOff;
	const glass = winOn ? '#FFD977' : lighting === 'day' ? '#9ED4F5' : '#3B4A6B';
	const shutter = ['#4A7BB7', '#3E8E5E', '#B5503B', '#6B5B95'][Math.floor(r() * 4)];
	const door = DOOR_COLORS[Math.floor(r() * DOOR_COLORS.length)];
	const flowers = ['#FF6B9D', '#FFD23F', '#B57BFF'][seed % 3];
	const brick = seed % 3 === 0;
	const twoStorey = h > 3.9;
	const rh = 1.7 + r() * 0.5; // roof height above the walls
	const ov = 0.45; // eave overhang
	const th = Math.atan(rh / (d / 2));
	const slab = (d / 2 + ov) / Math.cos(th);
	const doorX = -w * 0.22;
	const roofMap = surfaceTexture('shingles', roof, w / 1.6, slab / 1.2);
	const gable = useMemo(() => gableGeo(d, rh, 0.16), [d, rh]);
	const cross = useMemo(() => gableGeo(2.6, 1.15, 0.2), []);
	const wallTex = brick ? 'brick' : 'siding';
	return (
		<group position={position} rotation={[0, rotY, 0]} scale={scale}>
			{/* foundation + walls + corner boards */}
			<Box size={[w + 0.16, 0.36, d + 0.16]} color="#B9B2A4" position={[0, 0.18, 0]} r={0.04} texture="concrete" />
			<Box size={[w, h - 0.3, d]} color={wall} position={[0, 0.3 + (h - 0.3) / 2, 0]} r={0.05} texture={wallTex} />
			{[-1, 1].map((sx) => [-1, 1].map((sz) => <Box key={`${sx}${sz}`} size={[0.16, h - 0.3, 0.16]} color={TRIM} position={[sx * (w / 2), 0.3 + (h - 0.3) / 2, sz * (d / 2)]} r={0.03} cast={false} />))}
			{twoStorey ? <Box size={[w + 0.06, 0.14, d + 0.06]} color={TRIM} position={[0, h * 0.52, 0]} r={0.03} cast={false} /> : null}
			{/* gable ends (side walls up to the ridge) */}
			{[-1, 1].map((sx) => (
				<mesh key={sx} geometry={gable} position={[sx * (w / 2 - 0.08), h, 0]} castShadow>
					<meshStandardMaterial color={wall} roughness={0.8} />
				</mesh>
			))}
			{/* roof: two shingle slabs with overhang, white fascia boards, ridge cap */}
			{[-1, 1].map((sz) => (
				<group key={sz} position={[0, h + rh / 2 - (ov * Math.tan(th)) / 2 + 0.08, sz * ((d / 2 + ov) / 2 - ov / 2 + ov / 2)]} rotation={[sz * th, 0, 0]}>
					<mesh position={[0, 0, sz * 0.02]} castShadow receiveShadow>
						<boxGeometry args={[w + 0.9, 0.18, slab]} />
						<meshStandardMaterial color="#FFFFFF" map={roofMap} roughness={0.9} />
					</mesh>
					<Box size={[w + 0.94, 0.26, 0.1]} color={TRIM} position={[0, -0.06, sz * (slab / 2)]} r={0.03} cast={false} />
				</group>
			))}
			<Box size={[w + 1.0, 0.2, 0.34]} color={new THREE.Color(roof).multiplyScalar(0.75).getStyle()} position={[0, h + rh + 0.08, 0]} r={0.06} />
			{xmas ? (
				<>
					{[-1, 1].map((sz) => (
						<group key={`s${sz}`} position={[0, h + rh / 2 - (ov * Math.tan(th)) / 2 + 0.08, sz * ((d / 2 + ov) / 2)]} rotation={[sz * th, 0, 0]}>
							<Box size={[w + 0.96, 0.16, slab * 0.97]} color="#F7FAFD" position={[0, 0.13, sz * 0.02]} r={0.07} roughness={1} />
						</group>
					))}
					{Array.from({length: 18}, (_, i) => {
						const c = ['#FF3B30', '#FFD23F', '#34C759', '#3A86FF'][i % 4];
						const on = (Math.sin(t * 3 + i * 1.3) + 1) / 2;
						return (
							<mesh key={`l${i}`} position={[-(w + 0.8) / 2 + (i / 17) * (w + 0.8), h - ov * Math.tan(th) - 0.12 - Math.abs(Math.sin(i * 1.7)) * 0.04, d / 2 + ov + 0.04]}>
								<sphereGeometry args={[0.07, 8, 6]} />
								<meshStandardMaterial color={c} emissive={c} emissiveIntensity={lit ? 0.9 + on * 2.2 : 0.35 + on * 0.4} />
							</mesh>
						);
					})}
					<Wreath position={[doorX, 2.05, d / 2 + 0.2]} />
				</>
			) : null}
			{/* chimney */}
			<Box size={[0.75, rh + 1.1, 0.75]} color="#9C5B45" position={[w * 0.28, h + (rh + 1.1) / 2 + 0.2, -d * 0.12]} r={0.04} texture="brick" />
			<Box size={[0.95, 0.16, 0.95]} color="#6B6F78" position={[w * 0.28, h + rh + 1.38, -d * 0.12]} r={0.03} />
			{/* front windows: ground floor beside the door, upper floor under the eaves */}
			<Window pos={[w * 0.23, 1.55, d / 2 + 0.05]} w={1.15} h={1.15} glass={glass} on={winOn} shutter={detail ? shutter : undefined} flowers={detail ? flowers : undefined} />
			{twoStorey || !detail ? null : <Window pos={[-w * 0.43, 1.55, d / 2 + 0.05]} w={0.6} h={1.0} glass={glass} on={winOn} />}
			{twoStorey
				? [-w * 0.22, w * 0.23].map((x) => <Window key={x} pos={[x, h - 0.95, d / 2 + 0.05]} w={0.95} h={0.95} glass={glass} on={winOn && x > 0} shutter={detail ? shutter : undefined} />)
				: null}
			{/* side windows */}
			{[-1, 1].map((sx) => (
				<group key={sx} position={[sx * (w / 2 + 0.05), 1.6, 0]} rotation={[0, sx * (Math.PI / 2), 0]}>
					<Window pos={[0, 0, 0]} w={0.9} h={1.0} glass={glass} on={winOn && sx > 0} />
				</group>
			))}
			{/* door with casing, glass light, panels, knob */}
			<group position={[doorX, 0.5, d / 2 + 0.04]}>
				<Box size={[1.2, 2.15, 0.08]} color={TRIM} position={[0, 1.07, 0]} r={0.03} cast={false} />
				<Box size={[0.95, 1.95, 0.12]} color={door} position={[0, 0.98, 0.02]} r={0.03} cast={false} />
				<Box size={[0.5, 0.36, 0.14]} color={glass} emissive={winOn ? '#FFC94D' : '#000000'} emissiveIntensity={winOn ? 1.4 : 0} position={[0, 1.6, 0.03]} r={0.03} cast={false} />
				{[0.45, 0.95].map((y) => (
					<Box key={y} size={[0.6, 0.36, 0.14]} color={new THREE.Color(door).multiplyScalar(0.85).getStyle()} position={[0, y, 0.035]} r={0.03} cast={false} />
				))}
				<mesh position={[0.34, 0.95, 0.12]}>
					<sphereGeometry args={[0.055, 10, 8]} />
					<meshStandardMaterial color="#E8C25A" metalness={0.8} roughness={0.25} />
				</mesh>
				<mesh position={[0.78, 1.65, 0.12]}>
					<sphereGeometry args={[0.1, 10, 8]} />
					<meshStandardMaterial color="#FFF4D0" emissive="#FFD36B" emissiveIntensity={lit ? 2.2 : 0.2} />
				</mesh>
			</group>
			{detail ? (
				<>
					{/* covered porch: deck, steps, columns, railing, cross-gable roof */}
					<Box size={[2.8, 0.3, 1.6]} color="#C9B79C" position={[doorX, 0.36, d / 2 + 0.8]} r={0.04} texture="planks" />
					{[0, 1].map((k) => (
						<Box key={k} size={[1.4, 0.16, 0.42]} color="#B9B2A4" position={[doorX, 0.08 + k * 0.14, d / 2 + 1.82 - k * 0.3]} r={0.03} />
					))}
					{[-1.25, 1.25].map((x) => (
						<group key={x}>
							<Box size={[0.2, 2.3, 0.2]} color={TRIM} position={[doorX + x, 0.51 + 1.15, d / 2 + 1.45]} r={0.05} />
							<Box size={[0.32, 0.14, 0.32]} color={TRIM} position={[doorX + x, 0.58, d / 2 + 1.45]} r={0.03} />
							<Box size={[0.06, 0.55, 1.2]} color={TRIM} position={[doorX + x, 0.85, d / 2 + 0.85]} r={0.02} cast={false} />
						</group>
					))}
					<group position={[doorX, 2.75, d / 2 + 0.85]}>
						<Box size={[2.9, 0.22, 2.0]} color={TRIM} position={[0, 0, 0]} r={0.04} />
						<mesh geometry={cross} rotation={[0, Math.PI / 2, 0]} position={[0, 0.1, 0.9]}>
							<meshStandardMaterial color={wall} roughness={0.8} />
						</mesh>
						{[-1, 1].map((sx) => (
							<mesh key={sx} position={[sx * 0.72, 0.68, -0.1]} rotation={[0, 0, -sx * Math.atan(1.15 / 1.3)]} castShadow>
								<boxGeometry args={[1.8, 0.14, 2.4]} />
								<meshStandardMaterial color="#FFFFFF" map={roofMap} roughness={0.9} />
							</mesh>
						))}
					</group>
					{/* shrubs */}
					{[doorX - 2.0, w * 0.23].map((x, i) => (
						<group key={i} position={[x, 0, d / 2 + 0.7]}>
							<Box size={[1.1, 0.75, 0.8]} color={isDark(lighting) ? '#285A40' : '#3FA34D'} position={[0, 0.38, 0]} r={0.3} />
							<Box size={[0.7, 0.45, 0.6]} color={isDark(lighting) ? '#2E6B4A' : '#4DB35A'} position={[0.2, 0.82, 0.05]} r={0.2} />
						</group>
					))}
				</>
			) : null}
		</group>
	);
};
