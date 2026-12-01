import React, {useMemo} from 'react';
import * as THREE from 'three';

/**
 * A breaking wave (scene-kit "wave"): a curling crest profile extruded along x, with a lighter face, a white
 * foam lip and spray. size = [length, height]; it rolls toward +z of its own rotation. Use moves to send it in.
 */
export const BreakingWave: React.FC<{size: number[]; t: number; color?: string}> = ({size, t, color}) => {
	const len = size[0] ?? 40;
	const h = size[1] ?? 5;
	const {body, foam} = useMemo(() => {
		const k = h / 5.2;
		const P = (pts: number[][]) => {
			const s = new THREE.Shape();
			pts.forEach(([x, y], i) => (i ? s.lineTo(x * k, y * k) : s.moveTo(x * k, y * k)));
			return s;
		};
		const bodyShape = P([[-8, 0], [2.6, 0], [1.7, 1.1], [1.25, 2.3], [1.5, 3.2], [2.3, 3.7], [2.7, 4.3], [1.9, 5.0], [0.4, 5.2], [-1.6, 4.3], [-4.2, 2.3], [-8, 0.5]]);
		const foamShape = P([[2.3, 3.7], [2.75, 4.25], [2.35, 4.95], [1.6, 5.3], [0.6, 5.38], [1.6, 5.1], [2.2, 4.75], [2.4, 4.2]]); // a thin white lip on the crest
		const opts = {depth: len, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.12, bevelSegments: 2, curveSegments: 6};
		const b = new THREE.ExtrudeGeometry(bodyShape, opts);
		const f = new THREE.ExtrudeGeometry(foamShape, opts);
		b.translate(0, 0, -len / 2);
		f.translate(0, 0, -len / 2);
		return {body: b, foam: f};
	}, [len, h]);
	const spray = useMemo(() => Array.from({length: Math.round(len / 2)}, (_, i) => ({x: -len / 2 + (i + 0.5) * 2, ph: (i * 0.37) % 1})), [len]);
	const col = color ?? '#2FA8D8';
	return (
		<group rotation={[0, -Math.PI / 2, 0]}>
			<mesh geometry={body} castShadow>
				<meshStandardMaterial color={col} roughness={0.15} metalness={0.15} emissive={col} emissiveIntensity={0.18} />
			</mesh>
			<mesh geometry={foam}>
				<meshStandardMaterial color="#F4FBFF" roughness={0.6} emissive="#FFFFFF" emissiveIntensity={0.25} />
			</mesh>
			{spray.map((s, i) => {
				const p = (t * 1.6 + s.ph) % 1;
				const k = h / 5.2;
				return (
					<mesh key={i} position={[(2.6 + p * 1.2) * k, (5.0 + p * 1.4 - p * p * 2.2) * k, s.x]} scale={0.35 * (1 - p) + 0.1}>
						<sphereGeometry args={[1, 8, 6]} />
						<meshBasicMaterial color="#FFFFFF" transparent opacity={0.85 * (1 - p)} />
					</mesh>
				);
			})}
		</group>
	);
};
