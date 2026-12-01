import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {AudioTrack} from './audio/AudioTrack';
import {Ambience} from './three/Ambience';
import {registerExpressions} from './three/faces';
import {BlockyCharacter, TAG_H, TAG_Y} from './three/BlockyCharacter';
import {Pet} from './three/Pet';
import {Nightmare} from './three/Nightmare';
import {CameraRig, projectToScreen} from './three/CameraRig';
import {SceneWipe} from './three/SceneWipe';
import {transitionState} from './three/transitions';
import {PALETTES} from './three/common';
import {actorPos} from './three/motion';
import {SceneProps} from './three/SceneProps';
import {Life} from './three/Life';
import {Effects, lightningFlash} from './three/Effects';
import {Environment, floorOf, interiorOf} from './three/Environments';
import {CustomSet, type SetSpec} from './three/CustomSet';
import {Decor, ENV_ATMOS} from './three/Environments2';
import {ReactiveSky} from './three/ReactiveSky';
import {ROBLOX_LIGHT, SkyEnvironment} from './three/RobloxLighting';
import type {EnvName, Shot, Storyboard, Vec3} from './types/storyboard';
import {PhoneOverlay} from './ui/PhoneOverlay';
import {PopCaptions} from './ui/PopCaptions';
import {ScreenFx, SpeedLines, shakeAt, useCues} from './ui/ScreenFx';
import {dramaAt, dramaShake, slowTime} from './three/drama';
import {SpeechBubble} from './ui/SpeechBubble';
import {StatusBadge} from './ui/StatusBadge';

const findShotIndex = (shots: Shot[], t: number): number => {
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
	return ans;
};

const Lights: React.FC<{shot: Shot; flash: number; floorY: number}> = ({shot, flash, floorY}) => {
	const P = PALETTES[shot.lighting];
	const interior = interiorOf(shot);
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
	const shotIndex = findShotIndex(sb.shots, t);
	const shot = sb.shots[shotIndex];
	const localT = Math.max(0, t - shot.start);
	const dur = Math.max(0.001, shot.end - shot.start);
	const p = Math.min(1, localT / dur);
	// dramatic slow motion: the world runs slower through the hit; camera, sky, sound and captions keep real time
	const tw = slowTime(shot, t);
	const pw = Math.min(1, Math.max(0, tw - shot.start) / dur);
	const floorY = floorOf(shot);
	const custom = (sb.sets ?? {})[shot.env] as SetSpec | undefined;
	const cues = useCues(sb);
	// camera incl. transitions: pans glide from the previous framing, whips/zooms/dips bridge scenes
	const trs = transitionState(sb.shots, shotIndex, t);
	const baseCam = trs.cam;
	// impact / thunder shake + heartbeat FOV pulse (deterministic, from the SFX timeline)
	const sh = shakeAt(cues, shot, t);
	const thumb = sb.thumbnail;
	let cam = {
		pos: [baseCam.pos[0] + sh.dx, baseCam.pos[1] + sh.dy, baseCam.pos[2]] as Vec3,
		look: [baseCam.look[0] + sh.dx * 0.6, baseCam.look[1] + sh.dy * 0.6, baseCam.look[2]] as Vec3,
		fov: (baseCam.fov * sh.fovMul) / (thumb ? thumb.punch : 1),
	} as {pos: Vec3; look: Vec3; fov: number; roll?: number};
	// dramatic moment: punch / crash zoom / push-in, shake, dutch tilt (the thumbnail keeps a clean frame)
	const dr = dramaAt(shot, t);
	if (!thumb) {
		const [ddx, ddy] = dramaShake(dr.shake, t);
		cam = {pos: [cam.pos[0] + ddx, cam.pos[1] + ddy, cam.pos[2]] as Vec3, look: [cam.look[0] + ddx * 0.6, cam.look[1] + ddy * 0.6, cam.look[2]] as Vec3, fov: cam.fov * dr.fov, roll: dr.roll};
	}
	// thumbnail: re-aim on the chosen subject's face and dolly in so it reads at phone size
	// aim = one id, or "a+b" to frame a pair (their midpoint)
	const aimIds = thumb?.aim ? thumb.aim.split('+') : [];
	const aimedAll = aimIds.map((id) => shot.actors.find((x) => x.id === id)).filter(Boolean) as typeof shot.actors;
	const aimed = aimedAll[0];
	if (thumb && aimed) {
		const pts = aimedAll.map((x) => actorPos(x, tw, pw));
		const ap: Vec3 = [pts.reduce((s0, q) => s0 + q[0], 0) / pts.length, pts.reduce((s0, q) => s0 + q[1], 0) / pts.length, pts.reduce((s0, q) => s0 + q[2], 0) / pts.length];
		// action poses lean / lunge forward: aim a little ahead along the facing direction
		const lead = aimedAll.length > 1 ? 0 : 0.55 * (aimed.scale ?? 1);
		const tgt: Vec3 = [ap[0] + Math.sin(aimed.rotY) * lead, ap[1] + floorY + 2.0 * (aimed.scale ?? 1), ap[2] + Math.cos(aimed.rotY) * lead];
		const d = [cam.pos[0] - tgt[0], cam.pos[1] - tgt[1], cam.pos[2] - tgt[2]];
		const len = Math.hypot(d[0], d[1], d[2]) || 1;
		const k = Math.min(1, thumb.dist / len);
		cam = {...cam, pos: [tgt[0] + d[0] * k, tgt[1] + d[1] * k, tgt[2] + d[2] * k] as Vec3, look: [tgt[0], tgt[1] + 0.8, tgt[2]] as Vec3}; // faces sit below the hook text
	}
	const P = PALETTES[shot.lighting];
	const atmos = custom
		? {fog: custom.fog?.color, near: custom.fog?.near, far: custom.fog?.far, bg: custom.bg, noSky: custom.sky === 'none' || !!custom.interior}
		: (ENV_ATMOS[shot.env] ?? {});
	const lightning = shot.fx.find((f) => f.type === 'lightning');
	const flash = lightning ? lightningFlash(t, lightning.start ?? shot.start) : 0;
	const charMap = useMemo(() => new Map(sb.characters.map((c) => [c.id, c])), [sb.characters]);
	registerExpressions(sb.expressions); // story-defined reusable expressions for the face rig
	const camDir: Vec3 = [cam.look[0] - cam.pos[0], cam.look[1] - cam.pos[1], cam.look[2] - cam.pos[2]];

	// floating tags are hidden in close framings where they would be huge or off-frame
	const showTags = shot.camera.preset !== 'tight_face' && shot.camera.preset !== 'over_the_shoulder';
	const showExtraTags = shot.camera.preset === 'wide_establishing' || shot.camera.preset === 'vertigo_top_down';

	// attention: explicit lookAt, else listeners look at whoever is speaking (active bubble), crowds look at the lead
	const speaker = shot.ui.find((u) => u.type === 'bubble' && t >= u.start && t < u.end) as {actor?: string} | undefined;
	const lead = shot.actors.find((x) => !x.extra);
	const lookTargetFor = (a: (typeof shot.actors)[number]): [number, number, number] | undefined => {
		const id = a.lookAt ?? (speaker?.actor && speaker.actor !== a.id ? speaker.actor : a.extra && lead ? lead.id : undefined);
		if (!id) return undefined;
		const b = shot.actors.find((x) => x.id === id);
		if (!b) return undefined;
		return actorPos(b, tw, pw);
	};

	/** World contact points for an actor's hands (reach), so hands meet instead of passing through bodies. */
	const reachFor = (a: (typeof shot.actors)[number]): {L?: Vec3; R?: Vec3; w: number; partner?: {pos: Vec3; rotY: number; scale: number}} | undefined => {
		const r = a.reach;
		if (!r) return undefined;
		if (r.at) {
			// a fixed point (floor-relative): the arm aims at it and stops at full length (a giant's arm resting on the grass)
			const P0 = r.at as Vec3;
			const w0 = Math.min(1, Math.max(0, (t - (a.animStart ?? shot.start)) / 0.3));
			return {L: r.hand === 'R' ? undefined : P0, R: r.hand === 'L' ? undefined : P0, w: r.hand === 'both' ? w0 : 1};
		}
		const b = shot.actors.find((x) => x.id === r.to);
		if (!b) return undefined;
		const pa = actorPos(a, tw, pw);
		const pb = actorPos(b, tw, pw);
		const dx = pb[0] - pa[0];
		const dz = pb[2] - pa[2];
		const d = Math.hypot(dx, dz) || 1;
		const ux = dx / d;
		const uz = dz / d;
		const sx = -uz; // lateral (perpendicular) direction
		const sz = ux;
		const sc = a.scale ?? 1;
		const fy = pa[1]; // floor-relative, like the character rig (the floor offset is applied by the parent group)
		const at = (along: number, lat: number, y: number): Vec3 => [pa[0] + ux * along + sx * lat, fy + y * sc, pa[2] + uz * along + sz * lat];
		let L: Vec3 | undefined;
		let R: Vec3 | undefined;
		switch (r.point) {
			case 'mid': // holding hands: the two inner hands meet palm-to-palm half-way (each stops on its side)
				L = R = at(d / 2 - 0.14, 0, 1.12);
				break;
			case 'mid_high': // high five: palms meet above the heads
				L = R = at(d / 2 - 0.14, 0, 2.75);
				break;
			case 'give': // hands either side of the held object
				L = at(d / 2 - 0.1, 0.22, 1.45);
				R = at(d / 2 - 0.1, -0.22, 1.45);
				break;
			case 'shoulder': // a hand resting ON TOP of the partner's near shoulder
				L = R = at(d - 0.78 * sc, 0, 2.36);
				break;
			case 'chest': // palms against the partner's chest surface (hand thickness kept outside)
				L = at(d - 0.56 * sc, 0.32, 1.62);
				R = at(d - 0.56 * sc, -0.32, 1.62);
				break;
			case 'arm': // grabbing the partner's arm/wrist: palm in front of the arm on the same side
				L = at(d - 0.55 * sc, 0.78, 1.5);
				R = at(d - 0.55 * sc, -0.78, 1.5);
				break;
			case 'back': // arms around the partner, hands wrapping outside their arms
				L = at(d + 0.05, 1.42, 1.78);
				R = at(d + 0.05, -1.42, 1.78);
				break;
		}
		const w = Math.min(1, Math.max(0, (t - (a.animStart ?? shot.start)) / 0.3));
		return {L: r.hand === 'R' ? undefined : L, R: r.hand === 'L' ? undefined : R, w, partner: {pos: pb, rotY: b.rotY, scale: (b.scale ?? 1) * (sb.characters.find((c) => c.id === b.id)?.scale ?? 1)}};
	};

	/** World point the speech-bubble tail should touch: top of the speaker's tag (or head). */
	const bubbleAnchor = (actorId: string): Vec3 | null => {
		const a = shot.actors.find((x) => x.id === actorId);
		if (!a) return null;
		const pos = actorPos(a, tw, pw);
		const sc = (a.scale ?? 1) * (charMap.get(a.id)?.scale ?? 1);
		const lift = a.anim === 'sit' ? -0.75 : a.anim === 'float' ? 0.9 : 0;
		const top = (a.extra ? showExtraTags : showTags) && a.tag ? TAG_Y + (TAG_H * (a.tag.size ?? 1)) / 2 + 0.12 : 2.95;
		return [pos[0], pos[1] + floorY + (top + lift) * sc, pos[2]];
	};

	return (
		<AbsoluteFill style={{backgroundColor: P.skyBottom}}>
			<AbsoluteFill
				style={{
					filter:
						[trs.blur > 0.02 ? `blur(${(trs.blur * 10).toFixed(2)}px)` : '', !thumb && dr.sat < 0.99 ? `saturate(${dr.sat.toFixed(3)})` : '', thumb ? `saturate(${1 + 0.32 * thumb.grade}) contrast(${1 + 0.14 * thumb.grade}) brightness(${1 + 0.05 * thumb.grade})` : '']
							.filter(Boolean)
							.join(' ') || undefined,
				}}
			>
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
				<color attach="background" args={[atmos.bg ?? P.skyBottom]} />
				<fog attach="fog" args={[atmos.fog ?? P.fog, atmos.near ?? P.fogNear, atmos.far ?? P.fogFar]} />
				<Lights shot={shot} flash={flash} floorY={floorY} />
				{atmos.noSky ? null : <ReactiveSky
					lighting={shot.lighting}
					body={shot.sky.body}
					emotion={shot.sky.emotion}
					t={t}
					localT={localT}
					camPos={cam.pos}
					camDir={camDir}
					flash={flash}
				/>}
				{custom ? <CustomSet spec={custom} t={tw} lighting={shot.lighting} /> : <Environment env={shot.env as EnvName} lighting={shot.lighting} t={tw} />}
				{shot.decor && shot.decor !== 'none' ? (
					<group position={[0, floorY, 0]}>
						<Decor decor={shot.decor} t={tw} lighting={shot.lighting} />
					</group>
				) : null}
				<group position={[0, floorY, 0]}>
					{shot.actors.map((a, i) => {
						const c = charMap.get(a.id);
						if (a.vanishAt !== undefined && tw >= a.vanishAt) return null;
						if (c && c.monster)
							return <Nightmare key={`${a.id}-${i}`} character={c} actor={a} t={tw} p={pw} index={i} shotStart={shot.start} lookTarget={lookTargetFor(a)} />;
						if (c && c.species)
							return <Pet key={`${a.id}-${i}`} character={c} actor={a} t={tw} p={pw} index={i} shotStart={shot.start} lookTarget={lookTargetFor(a)} talking={speaker?.actor === a.id} />;
						return c ? (
							<BlockyCharacter
								key={`${a.id}-${i}`}
								character={c}
								actor={a}
								t={a.still ? 0 : tw}
								p={a.still ? 0 : pw}
								index={i}
								showTag={a.extra ? showExtraTags : showTags}
								lookTarget={lookTargetFor(a)}
								reachTargets={reachFor(a)}
								talking={speaker?.actor === a.id}
								shotStart={shot.start}
							/>
						) : null;
					})}
				</group>
				<group position={[0, floorY, 0]}>
					<SceneProps props={shot.props} t={tw} />
					{shot.life > 0.01 ? <Life env={(custom?.base ?? (custom as {life?: string} | undefined)?.life ?? shot.env) as EnvName} lighting={shot.lighting} t={tw} busy={shot.life} /> : null}
				</group>
				<Ambience decor={shot.decor} env={(custom?.base ?? shot.env) as EnvName} lighting={shot.lighting} t={tw} focus={shot.camera.focus} floorY={floorY} />
					<Effects fx={shot.fx} t={tw} shotStart={shot.start} shotEnd={shot.end} floorY={floorY} center={shot.camera.focus} actors={shot.actors} p={pw} />
				<SceneWipe occ={trs.occluder} cam={cam} aspect={width / height} />
			</ThreeCanvas>
			</AbsoluteFill>

			{/* grade: vignette + storm tint + lightning flash */}
			<AbsoluteFill
				style={{
					background: `radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) ${thumb ? 45 : 55}%, rgba(0,0,0,${thumb ? 0.5 : 0.38}) 100%)`,
					pointerEvents: 'none',
				}}
			/>
			{flash > 0.02 ? <AbsoluteFill style={{backgroundColor: '#EAF2FF', opacity: flash * 0.55}} /> : null}
			{!thumb && dr.vignette > 0 ? <AbsoluteFill style={{background: `radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 40%, rgba(0,0,0,${dr.vignette}) 100%)`, pointerEvents: 'none'}} /> : null}
			{!thumb && dr.speed > 0.02 ? <SpeedLines t={t} width={width} height={height} strength={dr.speed} /> : null}
			{!thumb && dr.flash > 0.02 ? <AbsoluteFill style={{backgroundColor: shot.drama?.flashColor ?? '#FFFFFF', opacity: dr.flash}} /> : null}
			{!thumb && dr.bars > 0.01 ? (
				<>
					<div style={{position: 'absolute', left: 0, right: 0, top: 0, height: `${(6.5 * dr.bars).toFixed(2)}%`, background: '#000'}} />
					<div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: `${(6.5 * dr.bars).toFixed(2)}%`, background: '#000'}} />
				</>
			) : null}
			<ScreenFx shot={shot} t={t} cues={cues} width={width} height={height} flash={flash} isCut={trs.isCut} />
			{trs.streak > 0.02 ? (
				<AbsoluteFill style={{background: 'repeating-linear-gradient(0deg, rgba(255,255,255,0) 0px, rgba(255,255,255,0.10) 3px, rgba(255,255,255,0) 9px)', opacity: trs.streak}} />
			) : null}
			{trs.zoomBlur > 0.02 ? (
				<AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 50%, rgba(255,255,255,0) 30%, rgba(255,255,255,0.55) 100%)', opacity: trs.zoomBlur}} />
			) : null}
			{trs.dip ? <AbsoluteFill style={{backgroundColor: trs.dip.color, opacity: Math.min(1, trs.dip.a)}} /> : null}

			{(thumb ? [] : shot.ui).map((u, i) => {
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

			{thumb ? null : <PopCaptions captions={sb.captions} t={t} width={width} height={height} style={sb.captionStyle} />}
			<AudioTrack audio={sb.audio} />
		</AbsoluteFill>
	);
};
