import React from 'react';
import type {SceneProp} from '../types/storyboard';
import {Box} from './common';
import {Fire, HandFx} from './Elemental';
import {Car} from './Scenery';

/** Story objects the script talks about (the car Mrs. Pell lifts, the curtains that catch fire...).
 * Placed by the planner on the floor (y = 0); `burnAt` sets them alight at that absolute time. */
const Prop: React.FC<{p: SceneProp; t: number}> = ({p, t}) => {
	const burning = p.burnAt !== undefined && t >= p.burnAt;
	const burnK = burning ? Math.min(1, (t - (p.burnAt ?? 0)) / 0.5) : 0;
	const char = (c: string) => (burnK > 0.6 ? '#2B2420' : c);
	let body: React.ReactNode = null;
	let fireAt: [number, number, number] = [0, 0.4, 0];
	switch (p.type) {
		case 'car':
			body = <Car position={[0, 0, 0]} color="#3D7DD8" lighting="day" lights={false} />;
			fireAt = [0, 1.2, 0];
			break;
		case 'crib':
			body = (
				<group>
					<Box size={[1.9, 0.12, 1.1]} color="#F2E3B3" position={[0, 0.75, 0]} r={0.03} />
					<Box size={[1.7, 0.18, 0.95]} color="#BFE3F2" position={[0, 0.88, 0]} r={0.06} />
					{Array.from({length: 7}, (_, i) => (
						<Box key={i} size={[0.07, 0.75, 0.07]} color="#FFFFFF" position={[-0.9 + i * 0.3, 1.15, 0.52]} r={0.02} />
					))}
					<Box size={[1.95, 0.08, 0.08]} color="#FFFFFF" position={[0, 1.52, 0.52]} r={0.02} />
					{[-0.92, 0.92].map((x) => (
						<Box key={x} size={[0.1, 1.6, 1.1]} color="#F2E3B3" position={[x, 0.8, 0]} r={0.03} />
					))}
				</group>
			);
			break;
		case 'curtains':
			body = (
				<group>
					<Box size={[2.4, 2.4, 0.1]} color="#BFE3F7" emissive="#BFE3F7" emissiveIntensity={0.35} position={[0, 2.6, -0.05]} r={0.03} cast={false} />
					<Box size={[2.6, 0.12, 0.12]} color="#8A5A36" position={[0, 3.9, 0.05]} r={0.03} />
					{[-1.0, 1.0].map((x) => (
						<Box key={x} size={[0.8, 2.8, 0.12]} color={char('#EF8FA9')} position={[x, 2.45, 0.1]} rotation={[0, 0, Math.sin(t * 1.3 + x) * 0.02]} r={0.06} />
					))}
				</group>
			);
			fireAt = [-1.0, 1.6, 0.25];
			break;
		case 'jar':
			body = (
				<group position={[0, 0.9, 0]}>
					<mesh>
						<cylinderGeometry args={[0.35, 0.35, 0.7, 20]} />
						<meshStandardMaterial color="#B9F3FF" transparent opacity={0.45} roughness={0.08} />
					</mesh>
					<group position={[0, 1.12, 0]}>
						<HandFx type="glow" t={t} seed={3} />
					</group>
				</group>
			);
			break;
		case 'backpack':
			body = <Box size={[0.8, 0.9, 0.4]} color={char('#E8B04A')} position={[0, 0.45, 0]} r={0.1} />;
			fireAt = [0, 0.5, 0];
			break;
		case 'table':
			body = (
				<group>
					<Box size={[2.2, 0.14, 1.2]} color={char('#A9713F')} position={[0, 1.1, 0]} r={0.03} />
					{[-0.95, 0.95].map((x) => [-0.5, 0.5].map((z) => <Box key={`${x}${z}`} size={[0.12, 1.1, 0.12]} color="#7A4B2A" position={[x, 0.55, z]} r={0.02} />))}
				</group>
			);
			fireAt = [0, 1.2, 0];
			break;
		case 'cake':
			body = (
				<group>
					<Box size={[1.0, 0.45, 1.0]} color="#FFE3EC" position={[0, 0.23, 0]} r={0.12} />
					<Box size={[1.02, 0.12, 1.02]} color="#FF6B9D" position={[0, 0.46, 0]} r={0.06} />
					{[-0.25, 0, 0.25].map((x) => (
						<group key={x} position={[x, 0.62, 0]}>
							<Box size={[0.06, 0.24, 0.06]} color="#FFFFFF" r={0.02} />
							<Fire position={[0, 0.1, 0]} size={0.12} t={t} seed={Math.round(x * 10) + 5} light={false} />
						</group>
					))}
				</group>
			);
			break;
		case 'boulder':
			body = <Box size={[1.6, 1.3, 1.4]} color="#8B8F98" position={[0, 0.65, 0]} r={0.4} />;
			break;
	}
	return (
		<group position={p.pos} rotation={[0, p.rotY, 0]} scale={p.scale}>
			{body}
			{burning ? <Fire position={fireAt} size={0.6 + 0.8 * burnK} t={t} seed={7} /> : null}
		</group>
	);
};

export const SceneProps: React.FC<{props: SceneProp[]; t: number}> = ({props, t}) => (
	<>
		{props.map((p, i) => (
			<Prop key={i} p={p} t={t} />
		))}
	</>
);
