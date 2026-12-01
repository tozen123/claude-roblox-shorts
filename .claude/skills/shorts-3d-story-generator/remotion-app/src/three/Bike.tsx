import React, {useMemo} from 'react';
import * as THREE from 'three';

/**
 * A proper bicycle (front = +z, wheels touch y = 0): diamond frame of round tubes, fork, spoked wheels
 * with tyre + metal rim + hub, chainring, chain, cranks with pedals, saddle on a seat post, stem and
 * swept handlebar with grips, fenders, reflectors, optional basket and kickstand (parked).
 */
type V = [number, number, number];

const Tube: React.FC<{a: V; b: V; r?: number; color: string; metal?: number}> = ({a, b, r = 0.04, color, metal = 0.35}) => {
	const {pos, q, len} = useMemo(() => {
		const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
		const len = d.length() || 1e-3;
		const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
		return {pos: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] as V, q, len};
	}, [a[0], a[1], a[2], b[0], b[1], b[2]]); // eslint-disable-line react-hooks/exhaustive-deps
	return (
		<mesh position={pos} quaternion={q} castShadow>
			<cylinderGeometry args={[r, r, len, 12]} />
			<meshStandardMaterial color={color} roughness={0.3} metalness={metal} />
		</mesh>
	);
};

const R_WHEEL = 0.5;

const Wheel: React.FC<{z: number; spin: number; accent: string}> = ({z, spin, accent}) => (
	<group position={[0, R_WHEEL, z]} rotation={[spin, 0, 0]}>
		{/* tyre (fat, dark, with a lighter sidewall stripe) + metal rim */}
		<mesh rotation={[0, Math.PI / 2, 0]} castShadow>
			<torusGeometry args={[R_WHEEL - 0.05, 0.06, 12, 40]} />
			<meshStandardMaterial color="#1D1E22" roughness={0.85} />
		</mesh>
		{[-1, 1].map((sd) => (
			<mesh key={sd} position={[sd * 0.035, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
				<torusGeometry args={[R_WHEEL - 0.1, 0.012, 6, 40]} />
				<meshStandardMaterial color="#8A7A63" roughness={0.8} />
			</mesh>
		))}
		<mesh rotation={[0, Math.PI / 2, 0]}>
			<torusGeometry args={[R_WHEEL - 0.115, 0.022, 8, 40]} />
			<meshStandardMaterial color="#D9DDE2" metalness={0.85} roughness={0.2} />
		</mesh>
		{/* hub + 16 spokes laced to both flanges */}
		<mesh rotation={[0, 0, Math.PI / 2]}>
			<cylinderGeometry args={[0.045, 0.045, 0.16, 12]} />
			<meshStandardMaterial color="#C9CDD2" metalness={0.8} roughness={0.25} />
		</mesh>
		{Array.from({length: 16}, (_, k) => {
			const a = (k / 16) * Math.PI * 2;
			const x0 = k % 2 ? 0.05 : -0.05;
			return <Tube key={k} a={[x0, 0, 0]} b={[0, Math.cos(a) * (R_WHEEL - 0.12), Math.sin(a) * (R_WHEEL - 0.12)]} r={0.007} color="#C9CDD2" metal={0.8} />;
		})}
		{/* reflector clipped to the spokes */}
		<mesh position={[0, R_WHEEL * 0.55, 0]}>
			<boxGeometry args={[0.03, 0.08, 0.05]} />
			<meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.35} />
		</mesh>
	</group>
);

export const BikeModel: React.FC<{t: number; moving?: boolean; color?: string; parked?: boolean; basket?: boolean}> = ({
	t,
	moving = false,
	color = '#D7263D',
	parked = false,
	basket = false,
}) => {
	const spin = moving ? t * (9.2 / R_WHEEL / 2) : 0;
	const crank = moving ? t * 4.6 : 0.6;
	const dark = '#25262B';
	const chrome = '#D0D4DA';
	// frame key points (side view y/z)
	const RA: V = [0, R_WHEEL, -0.95]; // rear axle
	const FA: V = [0, R_WHEEL, 0.95]; // front axle
	const BB: V = [0, 0.56, -0.05]; // bottom bracket
	const ST: V = [0, 1.26, -0.32]; // seat cluster
	const HT: V = [0, 1.3, 0.62]; // head tube top
	const HB: V = [0, 1.04, 0.7]; // head tube bottom
	const side = (p: V, x: number): V => [x, p[1], p[2]];
	return (
		<group rotation={[0, 0, parked ? 0.09 : 0]}>
			<Wheel z={RA[2]} spin={spin} accent="#FF3B30" />
			<Wheel z={FA[2]} spin={spin} accent="#FFB020" />
			{/* main triangle + head tube */}
			<Tube a={BB} b={ST} r={0.042} color={color} />
			<Tube a={ST} b={HT} r={0.04} color={color} />
			<Tube a={BB} b={HB} r={0.05} color={color} />
			<Tube a={HB} b={[0, 1.4, 0.58]} r={0.055} color={color} />
			{/* rear triangle, both sides */}
			{[-0.075, 0.075].map((x) => (
				<group key={x}>
					<Tube a={side(BB, x * 0.6)} b={side(RA, x)} r={0.025} color={color} />
					<Tube a={side([0, 1.2, -0.36], x * 0.5)} b={side(RA, x)} r={0.022} color={color} />
					{/* fork blades, slightly raked */}
					<Tube a={side(HB, x * 0.7)} b={side([0, 0.75, 0.86], x)} r={0.026} color={color} />
					<Tube a={side([0, 0.75, 0.86], x)} b={side(FA, x)} r={0.024} color={color} />
				</group>
			))}
			{/* seat post + saddle (wide back, narrow nose) */}
			<Tube a={ST} b={[0, 1.42, -0.37]} r={0.026} color={chrome} metal={0.85} />
			<mesh position={[0, 1.47, -0.42]} scale={[0.17, 0.055, 0.15]} castShadow>
				<sphereGeometry args={[1, 16, 10]} />
				<meshStandardMaterial color="#2A221D" roughness={0.6} />
			</mesh>
			<mesh position={[0, 1.47, -0.26]} scale={[0.06, 0.045, 0.14]} castShadow>
				<sphereGeometry args={[1, 12, 8]} />
				<meshStandardMaterial color="#2A221D" roughness={0.6} />
			</mesh>
			{/* stem + swept handlebar + grips + bell */}
			<Tube a={[0, 1.4, 0.58]} b={[0, 1.58, 0.56]} r={0.03} color={chrome} metal={0.85} />
			<Tube a={[0, 1.58, 0.56]} b={[0, 1.6, 0.66]} r={0.028} color={chrome} metal={0.85} />
			<Tube a={[-0.3, 1.62, 0.6]} b={[0.3, 1.62, 0.6]} r={0.022} color={chrome} metal={0.85} />
			{[-1, 1].map((sd) => (
				<group key={sd}>
					<Tube a={[sd * 0.3, 1.62, 0.6]} b={[sd * 0.38, 1.62, 0.48]} r={0.022} color={chrome} metal={0.85} />
					<Tube a={[sd * 0.38, 1.62, 0.48]} b={[sd * 0.44, 1.62, 0.36]} r={0.034} color={dark} metal={0} />
				</group>
			))}
			<mesh position={[0.14, 1.66, 0.6]}>
				<sphereGeometry args={[0.04, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
				<meshStandardMaterial color="#F2C14E" metalness={0.7} roughness={0.25} />
			</mesh>
			{/* fenders */}
			{[RA, FA].map((c, k) => (
				<mesh key={k} position={c} rotation={[k === 0 ? Math.PI * 0.42 : -Math.PI * 0.18, Math.PI / 2, 0]}>
					<torusGeometry args={[R_WHEEL + 0.06, 0.035, 6, 24, Math.PI * 0.75]} />
					<meshStandardMaterial color={chrome} metalness={0.7} roughness={0.3} />
				</mesh>
			))}
			{/* drivetrain: chainring + cog + chain runs + cranks with pedals */}
			<group position={[0.1, BB[1], BB[2]]} rotation={[crank, 0, 0]}>
				<mesh rotation={[0, 0, Math.PI / 2]}>
					<cylinderGeometry args={[0.17, 0.17, 0.02, 24]} />
					<meshStandardMaterial color={chrome} metalness={0.85} roughness={0.25} />
				</mesh>
				{[0, 1].map((k) => {
					const sd = k ? 1 : -1;
					return (
						<group key={k} position={[k ? 0.02 : -0.22, 0, 0]}>
							<Tube a={[0, 0, 0]} b={[0, sd * 0.2, 0]} r={0.02} color={chrome} metal={0.85} />
							<group position={[k ? 0.06 : -0.06, sd * 0.2, 0]} rotation={[-crank, 0, 0]}>
								<mesh>
									<boxGeometry args={[0.12, 0.035, 0.1]} />
									<meshStandardMaterial color={dark} />
								</mesh>
							</group>
						</group>
					);
				})}
			</group>
			<mesh position={[0.1, RA[1], RA[2]]} rotation={[0, 0, Math.PI / 2]}>
				<cylinderGeometry args={[0.08, 0.08, 0.03, 16]} />
				<meshStandardMaterial color={chrome} metalness={0.85} roughness={0.25} />
			</mesh>
			<Tube a={[0.1, BB[1] + 0.17, BB[2]]} b={[0.1, RA[1] + 0.08, RA[2]]} r={0.012} color="#4A4C52" metal={0.6} />
			<Tube a={[0.1, BB[1] - 0.17, BB[2]]} b={[0.1, RA[1] - 0.08, RA[2]]} r={0.012} color="#4A4C52" metal={0.6} />
			{/* rear reflector + front lamp */}
			<mesh position={[0, 1.05, -1.38]} rotation={[0.4, 0, 0]}>
				<boxGeometry args={[0.1, 0.05, 0.02]} />
				<meshStandardMaterial color="#FF3B30" emissive="#FF3B30" emissiveIntensity={0.5} />
			</mesh>
			<mesh position={[0, 1.3, 0.72]} rotation={[Math.PI / 2, 0, 0]}>
				<cylinderGeometry args={[0.05, 0.06, 0.08, 14]} />
				<meshStandardMaterial color="#F4F4F4" emissive="#FFF4C2" emissiveIntensity={0.4} />
			</mesh>
			{basket ? (
				<group position={[0, 1.42, 0.85]}>
					<mesh>
						<boxGeometry args={[0.44, 0.28, 0.32]} />
						<meshStandardMaterial color="#C8A26B" roughness={0.9} />
					</mesh>
					<mesh position={[0, 0.03, 0]}>
						<boxGeometry args={[0.38, 0.28, 0.26]} />
						<meshStandardMaterial color="#8A6A3E" roughness={0.9} />
					</mesh>
				</group>
			) : null}
			{parked ? <Tube a={[-0.07, BB[1] - 0.05, BB[2] - 0.15]} b={[-0.25, 0.01, BB[2] - 0.4]} r={0.018} color={chrome} metal={0.85} /> : null}
		</group>
	);
};
