import React, {useMemo} from 'react';
import {AbsoluteFill} from 'remotion';
import type {Shot, Storyboard} from '../types/storyboard';
import {seeded} from '../types/storyboard';

/**
 * Screen-space finishing layer (drawn under captions/UI): light leaks, speed lines on runs,
 * impact flashes, heartbeat pulses and an emotion grade. All driven by the global time t.
 */

type Cue = {t: number; kind: string};

/** Cues the post layer reacts to, from the storyboard's SFX timeline. */
export const useCues = (sb: Storyboard): Cue[] =>
	useMemo(
		() =>
			sb.audio.sfx
				.map((s) => ({t: s.t, kind: s.file.replace(/\.[a-z0-9]+$/i, '')}))
				.filter((c) => ['impact', 'thunder', 'heartbeat', 'magic_chime', 'sad_sting'].includes(c.kind)),
		[sb.audio.sfx],
	);

/** Deterministic camera shake offset (world units) + FOV pulse multiplier at time t. */
export const shakeAt = (cues: Cue[], shot: Shot, t: number): {dx: number; dy: number; fovMul: number} => {
	let amp = 0;
	let pulse = 0;
	for (const c of cues) {
		const a = t - c.t;
		if (a < 0 || a > 1.2) continue;
		if (c.kind === 'impact') amp += 0.32 * Math.exp(-a * 6);
		if (c.kind === 'thunder') amp += 0.22 * Math.exp(-a * 3.5);
		if (c.kind === 'heartbeat') pulse += Math.exp(-a * 14) * 0.035 + (a > 0.26 ? Math.exp(-(a - 0.26) * 14) * 0.025 : 0);
	}
	for (const f of shot.fx) {
		if (f.type !== 'shake') continue;
		const a = t - (f.start ?? shot.start);
		const e = (f.end ?? shot.end) - (f.start ?? shot.start);
		if (a >= 0 && a <= e) amp += 0.18 * Math.min(1, (e - a) / 0.3);
	}
	if (amp <= 0.0005) return {dx: 0, dy: 0, fovMul: 1 - pulse};
	const dx = (Math.sin(t * 71.3) + Math.sin(t * 43.7) * 0.6) * amp * 0.6;
	const dy = (Math.sin(t * 59.1 + 1.7) + Math.sin(t * 37.3) * 0.5) * amp * 0.45;
	return {dx, dy, fovMul: 1 - pulse};
};

export const SpeedLines: React.FC<{t: number; width: number; height: number; strength: number}> = ({t, width, height, strength}) => {
	const fr = Math.floor(t * 30);
	const lines = useMemo(() => {
		const r = seeded(fr + 4000);
		return Array.from({length: 26}, () => {
			const a = r() * Math.PI * 2;
			const len = 0.18 + r() * 0.22;
			return {a, len, w: 2 + r() * 5, o: 0.25 + r() * 0.45};
		});
	}, [fr]);
	const cx = width / 2;
	const cy = height * 0.48;
	const R = Math.hypot(width, height) * 0.62;
	return (
		<svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
			{lines.map((l, i) => {
				const r0 = R * (1 - l.len);
				return (
					<line
						key={i}
						x1={cx + Math.cos(l.a) * r0}
						y1={cy + Math.sin(l.a) * r0}
						x2={cx + Math.cos(l.a) * R}
						y2={cy + Math.sin(l.a) * R}
						stroke="#FFFFFF"
						strokeWidth={l.w}
						strokeLinecap="round"
						opacity={l.o * strength}
					/>
				);
			})}
		</svg>
	);
};

export const ScreenFx: React.FC<{shot: Shot; t: number; cues: Cue[]; width: number; height: number; flash: number; isCut?: boolean}> = ({shot, t, cues, width, height, isCut = true}) => {
	const localT = t - shot.start;
	const layers: React.ReactNode[] = [];
	const interior = shot.env === 'school_hallway' || shot.env === 'bedroom';

	// warm light leak drifting across the top corner at golden hour
	if (shot.lighting === 'golden' && !interior) {
		const o = 0.32 + 0.1 * Math.sin(t * 0.9);
		const x = 78 + Math.sin(t * 0.35) * 8;
		layers.push(
			<AbsoluteFill
				key="leak"
				style={{background: `radial-gradient(circle at ${x}% 8%, rgba(255,190,110,${o}) 0%, rgba(255,140,80,${o * 0.45}) 22%, rgba(0,0,0,0) 48%)`, mixBlendMode: 'screen'}}
			/>,
		);
	}
	// cool moonlight wash at night, cold blue grade in the storm
	if (shot.lighting === 'night' && !interior) {
		layers.push(<AbsoluteFill key="moon" style={{background: 'radial-gradient(circle at 25% 0%, rgba(150,170,255,0.18) 0%, rgba(0,0,0,0) 55%)', mixBlendMode: 'screen'}} />);
	}
	if (shot.lighting === 'storm') {
		layers.push(<AbsoluteFill key="storm" style={{backgroundColor: 'rgba(40,60,110,0.16)', mixBlendMode: 'multiply'}} />);
	}
	// emotion grade: drain colour when the sky is crying / frowning
	if (shot.sky.emotion === 'crying' || shot.sky.emotion === 'frowning') {
		layers.push(<AbsoluteFill key="desat" style={{backgroundColor: '#808080', mixBlendMode: 'saturation', opacity: shot.sky.emotion === 'crying' ? 0.28 : 0.14}} />);
	}
	// speed lines while someone sprints
	const runner = shot.actors.some((a) => a.anim === 'run' && a.to);
	if (runner) {
		const s = Math.min(1, localT / 0.25) * 0.9;
		layers.push(<SpeedLines key="speed" t={t} width={width} height={height} strength={s} />);
	}
	// cue-driven hits
	for (const c of cues) {
		const a = t - c.t;
		if (a < 0 || a > 1.0) continue;
		if (c.kind === 'impact' && a < 0.5) {
			layers.push(<AbsoluteFill key={`imp${c.t}`} style={{backgroundColor: '#FFFFFF', opacity: Math.max(0, 0.55 * (1 - a / 0.12))}} />);
			layers.push(
				<AbsoluteFill key={`impv${c.t}`} style={{background: 'radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.55) 100%)', opacity: 1 - a / 0.5}} />,
			);
		}
		if (c.kind === 'heartbeat') {
			const p = Math.exp(-a * 7) + (a > 0.26 ? Math.exp(-(a - 0.26) * 7) * 0.7 : 0);
			layers.push(
				<AbsoluteFill key={`hb${c.t}`} style={{background: 'radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 45%, rgba(140,0,20,0.55) 100%)', opacity: Math.min(1, p)}} />,
			);
		}
		if (c.kind === 'magic_chime' && a < 0.6) {
			layers.push(
				<AbsoluteFill
					key={`mc${c.t}`}
					style={{background: 'radial-gradient(circle at 50% 42%, rgba(255,240,170,0.5) 0%, rgba(255,240,170,0) 45%)', mixBlendMode: 'screen', opacity: 1 - a / 0.6}}
				/>,
			);
		}
	}
	// cut flash: a 2-frame bright pop on every cut keeps the rhythm readable
	if (isCut && localT < 0.07 && shot.start > 0.05) {
		layers.push(<AbsoluteFill key="cut" style={{backgroundColor: '#FFFFFF', opacity: 0.12 * (1 - localT / 0.07)}} />);
	}
	return <AbsoluteFill style={{pointerEvents: 'none'}}>{layers}</AbsoluteFill>;
};
