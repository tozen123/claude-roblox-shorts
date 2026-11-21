import React, {useLayoutEffect, useMemo} from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import type {Lighting} from '../types/storyboard';
import {PALETTES} from './common';

/**
 * Roblox-style lighting ("ShadowMap"/"Future" look):
 *  - one strong sun casting crisp, slightly cool shadows,
 *  - sky-tinted ambient coming from an environment map built from the palette's own sky gradient
 *    (Roblox's EnvironmentDiffuseScale / EnvironmentSpecularScale), which also gives plastic parts
 *    their soft specular sheen,
 *  - modest flat ambient so shadowed sides stay readable and saturated.
 * The environment map is generated once per palette with PMREM (deterministic).
 */

/** Per-palette strengths. env = sky-map intensity; amb = flat ambient multiplier; sun = key multiplier. */
export const ROBLOX_LIGHT: Record<Lighting, {env: number; amb: number; sun: number}> = {
	day: {env: 0.5, amb: 0.3, sun: 1.0},
	golden: {env: 0.5, amb: 0.32, sun: 1.0},
	night: {env: 0.75, amb: 0.5, sun: 1.1},
	storm: {env: 0.8, amb: 0.5, sun: 1.0},
};

const envCache = new Map<string, THREE.Texture>();

const skyEnvScene = (lighting: Lighting) => {
	const P = PALETTES[lighting];
	const scene = new THREE.Scene();
	const geo = new THREE.SphereGeometry(10, 48, 24);
	const top = new THREE.Color(P.skyTop);
	const mid = new THREE.Color(P.skyMid);
	const hor = new THREE.Color(P.skyBottom);
	const ground = new THREE.Color(P.hemiGround);
	const sun = new THREE.Color(P.key);
	const pos = geo.attributes.position;
	const cols: number[] = [];
	const c = new THREE.Color();
	// brighten the sky dome a little so it acts like Roblox's bright outdoor ambient
	const lift = lighting === 'night' ? 1.6 : lighting === 'storm' ? 1.25 : 1.0;
	for (let i = 0; i < pos.count; i++) {
		const y = pos.getY(i) / 10;
		if (y >= 0.25) c.copy(mid).lerp(top, (y - 0.25) / 0.75);
		else if (y >= 0) c.copy(hor).lerp(mid, y / 0.25);
		else c.copy(hor).lerp(ground, Math.min(1, -y / 0.2));
		c.multiplyScalar(y >= -0.05 ? lift : 0.9);
		// warm sun-side glow on the dome (gives directional specular on plastic)
		const sx = pos.getX(i) / 10;
		const sz = pos.getZ(i) / 10;
		const d = new THREE.Vector3(sx, y, sz).normalize().dot(new THREE.Vector3(...P.keyDir).normalize());
		if (d > 0.8) c.lerp(sun, (d - 0.8) * 2.2);
		cols.push(c.r, c.g, c.b);
	}
	geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
	scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.BackSide})));
	return scene;
};

/** Installs the palette's sky environment map on the scene (diffuse fill + plastic reflections). */
export const SkyEnvironment: React.FC<{lighting: Lighting; interior: boolean}> = ({lighting, interior}) => {
	const gl = useThree((s) => s.gl);
	const scene = useThree((s) => s.scene);
	const tex = useMemo(() => {
		let t = envCache.get(lighting);
		if (!t) {
			const pm = new THREE.PMREMGenerator(gl);
			const src = skyEnvScene(lighting);
			t = pm.fromScene(src, 0.02).texture;
			pm.dispose();
			envCache.set(lighting, t);
		}
		return t;
	}, [gl, lighting]);
	const k = ROBLOX_LIGHT[lighting].env * (interior ? 0.7 : 1);
	useLayoutEffect(() => {
		scene.environment = tex;
		scene.environmentIntensity = k;
	}, [scene, tex, k]);
	return null;
};
