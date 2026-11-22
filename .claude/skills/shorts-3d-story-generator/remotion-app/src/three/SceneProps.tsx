import React from 'react';
import type {SceneProp} from '../types/storyboard';
import {Box} from './common';
import {Fire, HandFx} from './Elemental';
import {Car, Glow} from './Scenery';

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
		case 'stairs':
			// 8 steps rising along +x (run 3.2, rise 2.4); a railing; the planner walks actors up them
			body = (
				<group>
					{Array.from({length: 8}, (_, i) => (
						<Box key={i} size={[0.4, 0.3 * (i + 1), 2.2]} color={i % 2 ? '#C9B48E' : '#D9C7A3'} position={[0.2 + i * 0.4, 0.15 * (i + 1), 0]} r={0.02} />
					))}
					<Box size={[0.1, 1.0, 0.1]} color="#5A6372" position={[0, 0.5, -1.1]} r={0.02} />
					<Box size={[0.1, 1.0, 0.1]} color="#5A6372" position={[3.2, 2.9, -1.1]} r={0.02} />
					<Box size={[4.05, 0.08, 0.08]} color="#5A6372" position={[1.6, 2.15, -1.1]} rotation={[0, 0, Math.atan2(2.4, 3.2)]} r={0.02} />
					<Box size={[2.2, 0.3, 2.2]} color="#C9B48E" position={[4.3, 2.25, 0]} r={0.02} />
				</group>
			);
			break;
		case 'door':
			body = (
				<group>
					<Box size={[2.6, 4.4, 0.3]} color="#E8E3D9" position={[0, 2.2, 0]} r={0.04} />
					<group position={[-0.95, 0, 0.12]} rotation={[0, -0.5 * Math.min(1, Math.max(0, Math.sin(t * 0.6) + 0.3)), 0]}>
						<Box size={[1.9, 3.9, 0.15]} color="#9A6B43" position={[0.95, 1.95, 0]} r={0.04} />
						<Box size={[0.12, 0.12, 0.2]} color="#E8C25A" position={[1.6, 1.9, 0.12]} r={0.04} />
					</group>
				</group>
			);
			fireAt = [0, 1.5, 0.3];
			break;
		case 'bus':
			body = (
				<group>
					<Box size={[9, 3, 2.8]} color="#F2C14E" position={[0, 1.9, 0]} r={0.3} />
					<Box size={[8.6, 0.25, 2.9]} color="#1B1F2A" position={[0, 1.2, 0]} r={0.05} />
					{Array.from({length: 6}, (_, i) => (
						<Box key={i} size={[1.1, 0.9, 2.86]} color="#BFE3F7" position={[-3.4 + i * 1.35, 2.6, 0]} r={0.05} cast={false} />
					))}
					{[-3, 3].map((x) => [1.3, -1.3].map((z) => <Box key={`${x}${z}`} size={[1.1, 1.1, 0.35]} color="#15171C" position={[x, 0.55, z]} r={0.4} />))}
					<Box size={[1.6, 0.4, 0.06]} color="#1B1F2A" position={[0, 3.0, 1.42]} r={0.03} />
				</group>
			);
			fireAt = [0, 3, 0];
			break;
		case 'bike':
			body = (
				<group>
					{[-0.75, 0.75].map((x) => (
						<mesh key={x} position={[x, 0.5, 0]}>
							<torusGeometry args={[0.45, 0.06, 8, 20]} />
							<meshStandardMaterial color="#1B1F2A" />
						</mesh>
					))}
					<Box size={[1.5, 0.08, 0.08]} color="#E03A3A" position={[0, 0.85, 0]} rotation={[0, 0, 0.15]} r={0.02} />
					<Box size={[0.08, 0.7, 0.08]} color="#E03A3A" position={[0.6, 1.0, 0]} r={0.02} />
					<Box size={[0.4, 0.08, 0.6]} color="#1B1F2A" position={[0.6, 1.35, 0]} r={0.02} />
				</group>
			);
			break;
		case 'ball':
			body = (
				<mesh position={[0, 0.35 + Math.abs(Math.sin(t * 3)) * 0.6, 0]}>
					<sphereGeometry args={[0.35, 16, 12]} />
					<meshStandardMaterial color="#FF6B3D" roughness={0.5} />
				</mesh>
			);
			break;
		case 'books':
			body = (
				<group>
					{['#EF476F', '#118AB2', '#FFD166', '#06D6A0', '#B57BFF'].map((c, i) => (
						<Box key={i} size={[0.9 - i * 0.05, 0.22, 0.65]} color={char(c)} position={[0, 0.11 + i * 0.23, 0]} rotation={[0, (i - 2) * 0.12, 0]} r={0.03} />
					))}
				</group>
			);
			fireAt = [0, 0.8, 0];
			break;
		case 'dog':
		case 'cat': {
			const dog = p.type === 'dog';
			const col = dog ? '#C98E63' : '#8B93A6';
			body = (
				<group scale={dog ? 1 : 0.75}>
					<Box size={[1.2, 0.6, 0.55]} color={col} position={[0, 0.7, 0]} r={0.2} />
					<Box size={[0.6, 0.55, 0.55]} color={col} position={[0.75, 1.15, 0]} r={0.2} />
					{[[-0.4, 0.2], [-0.4, -0.2], [0.4, 0.2], [0.4, -0.2]].map(([x, z], i) => (
						<Box key={i} size={[0.18, 0.45, 0.18]} color={col} position={[x, 0.23, z]} r={0.05} />
					))}
					<Box size={[0.5, 0.1, 0.1]} color={col} position={[-0.75, 1.0, 0]} rotation={[0, 0, 0.6 + Math.sin(t * 12) * 0.35]} r={0.04} />
					<Box size={[0.15, dog ? 0.25 : 0.2, 0.12]} color={dog ? '#8A5A36' : col} position={[0.7, 1.5, 0.18]} rotation={[0, 0, dog ? -0.4 : 0]} r={0.04} />
					<Box size={[0.15, dog ? 0.25 : 0.2, 0.12]} color={dog ? '#8A5A36' : col} position={[0.7, 1.5, -0.18]} rotation={[0, 0, dog ? -0.4 : 0]} r={0.04} />
					<Box size={[0.08, 0.08, 0.08]} color="#141414" position={[1.06, 1.2, 0.13]} r={0.03} />
					<Box size={[0.08, 0.08, 0.08]} color="#141414" position={[1.06, 1.2, -0.13]} r={0.03} />
					{p.warm ? (
						<group>
							<Fire position={[-0.95, 1.15, 0]} size={0.32} t={t} seed={4} light={false} />
							<Glow position={[0, 0.9, 0]} color="#FF9A4D" size={2.6 + Math.sin(t * 5) * 0.15} opacity={0.55} />
							{[0, 1, 2].map((k) => {
								const ph = (t * 0.7 + k / 3) % 1;
								return (
									<mesh key={k} position={[Math.sin(t + k) * 0.2 - 0.2 + k * 0.3, 1.3 + ph * 1.1, 0]}>
										<sphereGeometry args={[0.1 + ph * 0.12, 8, 6]} />
										<meshBasicMaterial color="#FFFFFF" transparent opacity={0.35 * (1 - ph)} depthWrite={false} />
									</mesh>
								);
							})}
						</group>
					) : null}
				</group>
			);
			break;
		}
		case 'pumpkin':
			body = (
				<group>
					<mesh position={[0, 0.45, 0]} scale={[1, 0.8, 1]}>
						<sphereGeometry args={[0.55, 14, 10]} />
						<meshStandardMaterial color="#FF7A1A" emissive="#FF7A1A" emissiveIntensity={0.25} />
					</mesh>
					<Box size={[0.1, 0.25, 0.1]} color="#3F6B2F" position={[0, 0.95, 0]} r={0.03} />
				</group>
			);
			break;
		case 'gift':
			body = (
				<group>
					<Box size={[0.9, 0.8, 0.9]} color={char('#06D6A0')} position={[0, 0.4, 0]} r={0.05} />
					<Box size={[0.95, 0.82, 0.18]} color="#EF476F" position={[0, 0.41, 0]} r={0.03} />
					<Box size={[0.18, 0.82, 0.95]} color="#EF476F" position={[0, 0.41, 0]} r={0.03} />
				</group>
			);
			fireAt = [0, 0.8, 0];
			break;
		case 'trophy':
			body = (
				<group>
					<Box size={[0.8, 0.4, 0.8]} color="#5A3E2B" position={[0, 0.2, 0]} r={0.05} />
					<Box size={[0.2, 0.6, 0.2]} color="#FFC83D" position={[0, 0.7, 0]} r={0.05} />
					<mesh position={[0, 1.25, 0]}>
						<cylinderGeometry args={[0.45, 0.2, 0.6, 16]} />
						<meshStandardMaterial color="#FFC83D" metalness={0.6} roughness={0.25} />
					</mesh>
				</group>
			);
			break;
		case 'boat':
			body = (
				<group>
					<Box size={[4.2, 0.9, 1.8]} color="#E8E3D9" position={[0, 0.45, 0]} r={0.35} />
					<Box size={[4.25, 0.25, 1.85]} color="#3D7DD8" position={[0, 0.85, 0]} r={0.1} />
					<Box size={[0.12, 3.4, 0.12]} color="#8A5A36" position={[0, 2.4, 0]} r={0.03} />
					<mesh position={[0.6, 2.6, 0]} rotation={[0, Math.PI / 2, 0]}>
						<planeGeometry args={[0.1, 2.6]} />
						<meshStandardMaterial color="#FFFFFF" side={2} />
					</mesh>
				</group>
			);
			break;
		case 'tree':
			body = (
				<group>
					<Box size={[0.6, 2.4, 0.6]} color={char('#7B5133')} position={[0, 1.2, 0]} r={0.1} />
					<Box size={[2.6, 2.0, 2.6]} color={char('#4FB04A')} position={[0, 3.2, 0]} r={0.5} />
				</group>
			);
			fireAt = [0, 3.2, 0];
			break;
		case 'bench':
			body = (
				<group>
					<Box size={[2.6, 0.16, 0.8]} color={char('#A9713F')} position={[0, 0.62, 0]} r={0.05} />
					<Box size={[2.6, 0.7, 0.14]} color={char('#A9713F')} position={[0, 1.08, -0.36]} r={0.05} />
					<Box size={[0.16, 0.62, 0.7]} color="#3C4250" position={[-1.1, 0.31, 0]} r={0.03} />
					<Box size={[0.16, 0.62, 0.7]} color="#3C4250" position={[1.1, 0.31, 0]} r={0.03} />
				</group>
			);
			break;
		case 'sign':
			body = (
				<group>
					<Box size={[0.15, 2.2, 0.15]} color="#7A4B2A" position={[0, 1.1, 0]} r={0.03} />
					<Box size={[1.8, 0.9, 0.1]} color="#FFFFFF" position={[0, 2.1, 0.05]} r={0.04} />
					<Box size={[1.5, 0.12, 0.12]} color="#E03A3A" position={[0, 2.1, 0.1]} r={0.03} />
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
