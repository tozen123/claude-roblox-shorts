import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {AudioTrack} from './audio/AudioTrack';
import {Ambience} from './three/Ambience';
import {BlockyCharacter, TAG_H, TAG_Y} from './three/BlockyCharacter';
import {CameraRig, cameraState, projectToScreen} from './three/CameraRig';
import {PALETTES} from './three/common';
import {actorPos} from './three/motion';
import {SceneProps} from './three/SceneProps';
import {Effects, lightningFlash} from './three/Effects';
import {ENV_FLOOR, ENV_INTERIOR, Environment} from './three/Environments';
import {ReactiveSky} from './three/ReactiveSky';
import {ROBLOX_LIGHT, SkyEnvironment} from './three/RobloxLighting';
import type {Shot, Storyboard, Vec3} from './types/storyboard';
import {PhoneOverlay} from './ui/PhoneOverlay';
import {PopCaptions} from './ui/PopCaptions';
import {ScreenFx, shakeAt, useCues} from './ui/ScreenFx';
import {SpeechBubble} from './ui/SpeechBubble';
import {StatusBadge} from './ui/StatusBadge';

const findShot = (shots: Shot[], t: number): Shot => {
	let lo = 0;
	let hi = shots.length - 1;
	let ans = 0;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if (shots[mid].start <= t) {
			ans = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	return shots[ans];
};

const Lights: React.FC<{shot: Shot; flash: number; floorY: number}> = ({shot, flash, floorY}) => {
	const P = PALETTES[shot.lighting];
	const interior = ENV_INTERIOR[shot.env];
	const target = useMemo(() => new THREE.Object3D(), []);
	const f = shot.camera.focus;
	const k = interior ? 0.55 : 1;
	const RL = ROBLOX_LIGHT[shot.lighting];
	return (
		<>
			<SkyEnvironment lighting={shot.lighting} interior={interior} />
			<ambientLight color={P.ambient} intensity={P.ambientI * RL.amb * (interior ? 1.5 : 1) + flash * 2.2} />
			<hemisphereLight args={[P.skyMid, P.hemiGround, 0.3]} />
			<primitive object={target} position={[f[0], f[1] + floorY, f[2]]} />
			<directionalLight
				color={P.key}
				intensity={P.keyI * RL.sun * k + flash * 3}
				position={[f[0] + P.keyDir[0] * 2.2, f[1] + floorY + P.keyDir[1] * 2.2, f[2] + P.keyDir[2] * 2.2]}
				target={target}
				castShadow
				shadow-mapSize-width={4096}
				shadow-mapSize-height={4096}
				shadow-camera-left={-24}
				shadow-camera-right={24}
				shadow-camera-top={24}
				shadow-camera-bottom={-24}
				shadow-camera-near={1}
				shadow-camera-far={120}
				shadow-bias={-0.0006}
				shadow-normalBias={0.03}
			/>
			{/* soft camera-side fill so faces never go muddy (warmer + stronger at night so skin keeps its colour) */}
			<directionalLight
				color={shot.lighting === 'night' || shot.lighting === 'storm' ? '#FFE3C8' : '#FFFFFF'}
				intensity={shot.lighting === 'night' || shot.lighting === 'storm' ? 0.95 : 0.4}
				position={[f[0], f[1] + floorY + 4, f[2] + 14]}
			/>
		</>
	);
};

/** Master timeline orchestrator: one deterministic 3D scene + HTML overlays per frame. */
export const Short: React.FC<Storyboard> = (sb) => {
	const frame = useCurrentFrame();
	const {fps, width, height} = useVideoConfig();
	const t = frame / fps;
	const shot = findShot(sb.shots, t);
	const localT = Math.max(0, t - shot.start);
	const dur = Math.max(0.001, shot.end - shot.start);
	const p = Math.min(1, localT / dur);
	const floorY = ENV_FLOOR[shot.env];
	// tracking shots: the focus follows the moving actor so it never leaves the frame
	const camSpec = useMemo(() => {
		const id = shot.camera.track;
		const a = id ? shot.actors.find((x) => x.id === id) : undefined;
		if (!a || (!a.to && !a.path)) return shot.camera;
		const cur = actorPos(a, t, p);
		const st = a.path ? a.path.from : a.pos;
		const en = a.path ? a.path.to : a.to!;
		const midY = (st[1] + en[1]) / 2;
		return {...shot.camera, focus: [cur[0], shot.camera.focus[1] - midY + cur[1], cur[2]] as Vec3};
	}, [shot, p, t]);
	const cues = useCues(sb);
	const baseCam = cameraState(camSpec, localT, dur, t, floorY);
	// impact / thunder shake + heartbeat FOV pulse (deterministic, from the SFX timeline)
	const sh = shakeAt(cues, shot, t);
	const cam = {
		pos: [baseCam.pos[0] + sh.dx, baseCam.pos[1] + sh.dy, baseCam.pos[2]] as Vec3,
		look: [baseCam.look[0] + sh.dx * 0.6, baseCam.look[1] + sh.dy * 0.6, baseCam.look[2]] as Vec3,
		fov: baseCam.fov * sh.fovMul,
	};
	const P = PALETTES[shot.lighting];
	const lightning = shot.fx.find((f) => f.type === 'lightning');
	const flash = lightning ? lightningFlash(t, lightning.start ?? shot.start) : 0;
	const charMap = useMemo(() => new Map(sb.characters.map((c) => [c.id, c])), [sb.characters]);
	const camDir: Vec3 = [cam.look[0] - cam.pos[0], cam.look[1] - cam.pos[1], cam.look[2] - cam.pos[2]];

	// floating tags are hidden in close framings where they would be huge or off-frame
	const showTags = shot.camera.preset !== 'tight_face' && shot.camera.preset !== 'over_the_shoulder';
	const showExtraTags = shot.camera.preset === 'wide_establishing' || shot.camera.preset === 'vertigo_top_down';

	/** World point the speech-bubble tail should touch: top of the speaker's tag (or head). */
	const bubbleAnchor = (actorId: string): Vec3 | null => {
		const a = shot.actors.find((x) => x.id === actorId);
		if (!a) return null;
		const pos = actorPos(a, t, p);
		const sc = (a.scale ?? 1) * (charMap.get(a.id)?.scale ?? 1);
		const lift = a.anim === 'sit' ? -0.75 : a.anim === 'float' ? 0.9 : 0;
		const top = (a.extra ? showExtraTags : showTags) && a.tag ? TAG_Y + (TAG_H * (a.tag.size ?? 1)) / 2 + 0.12 : 2.95;
		return [pos[0], pos[1] + floorY + (top + lift) * sc, pos[2]];
	};

	return (
		<AbsoluteFill style={{backgroundColor: P.skyBottom}}>
			<ThreeCanvas
				width={width}
				height={height}
				shadows="percentage"
				flat
				dpr={1}
				gl={{antialias: true, alpha: false, powerPreference: 'high-performance'}}
				camera={{fov: 50, near: 0.1, far: 500, position: [0, 4, 16]}}
			>
				<CameraRig state={cam} />
				<color attach="background" args={[P.skyBottom]} />
				<fog attach="fog" args={[P.fog, P.fogNear, P.fogFar]} />
				<Lights shot={shot} flash={flash} floorY={floorY} />
				<ReactiveSky
					lighting={shot.lighting}
					body={shot.sky.body}
					emotion={shot.sky.emotion}
					t={t}
					localT={localT}
					camPos={cam.pos}
					camDir={camDir}
					flash={flash}
				/>
				<Environment env={shot.env} lighting={shot.lighting} t={t} />
				<group position={[0, floorY, 0]}>
					{shot.actors.map((a, i) => {
						const c = charMap.get(a.id);
						return c ? (
							<BlockyCharacter
								key={`${a.id}-${i}`}
								character={c}
								actor={a}
								t={t}
								p={p}
								index={i}
								showTag={a.extra ? showExtraTags : showTags}
								shotStart={shot.start}
							/>
						) : null;
					})}
				</group>
				<group position={[0, floorY, 0]}>
					<SceneProps props={shot.props} t={t} />
				</group>
				<Ambience env={shot.env} lighting={shot.lighting} t={t} focus={shot.camera.focus} floorY={floorY} />
					<Effects fx={shot.fx} t={t} shotStart={shot.start} shotEnd={shot.end} floorY={floorY} center={shot.camera.focus} actors={shot.actors} p={p} />
			</ThreeCanvas>

			{/* grade: vignette + storm tint + lightning flash */}
			<AbsoluteFill
				style={{
					background: 'radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.38) 100%)',
					pointerEvents: 'none',
				}}
			/>
			{flash > 0.02 ? <AbsoluteFill style={{backgroundColor: '#EAF2FF', opacity: flash * 0.55}} /> : null}
			<ScreenFx shot={shot} t={t} cues={cues} width={width} height={height} flash={flash} />

			{shot.ui.map((u, i) => {
				if (t < u.start || t >= u.end) return null;
				const age = t - u.start;
				const remaining = u.end - t;
				if (u.type === 'badge') {
					return <StatusBadge key={i} text={u.text} color={u.color} age={age} remaining={remaining} width={width} height={height} />;
				}
				if (u.type === 'phone') {
					return <PhoneOverlay key={i} mode={u.mode} name={u.name} text={u.text} age={age} remaining={remaining} width={width} height={height} />;
				}
				const anchor = bubbleAnchor(u.actor);
				const scr = anchor ? projectToScreen(cam, anchor, width / height) : {x: 0.5, y: 0.4, visible: false};
				const onScreen = scr.visible && scr.x > 0.04 && scr.x < 0.96 && scr.y > 0.2 && scr.y < 0.95;
				return (
					<SpeechBubble
						key={i}
						text={u.text}
						anchorX={scr.x * width}
						anchorY={scr.y * height}
						visible={onScreen}
						age={age}
						remaining={remaining}
						width={width}
						height={height}
					/>
				);
			})}

			<PopCaptions captions={sb.captions} t={t} width={width} height={height} style={sb.captionStyle} />
			<AudioTrack audio={sb.audio} />
		</AbsoluteFill>
	);
};
