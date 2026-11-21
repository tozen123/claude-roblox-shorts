import React, {useMemo} from 'react';
import {Audio, Sequence, staticFile, useVideoConfig} from 'remotion';
import type {Storyboard} from '../types/storyboard';

/** Duck timing — mirrored in scripts/06_qa_validator.py (ATTACK / RELEASE). */
export const DUCK_ATTACK = 0.18; // seconds the music starts dipping before a word
export const DUCK_RELEASE = 0.45; // seconds it takes to swell back after speech

/**
 * BGM duck envelope (0 = fully ducked, 1 = open) for every frame, built from the exact
 * speech intervals in the storyboard. Pure + deterministic.
 */
export const buildDuckEnvelope = (speech: [number, number][], frames: number, fps: number) => {
	const env = new Float32Array(frames).fill(1);
	for (const [s, e] of speech) {
		const a = Math.max(0, Math.floor((s - DUCK_ATTACK) * fps));
		const b = Math.min(frames - 1, Math.ceil((e + DUCK_RELEASE) * fps));
		for (let f = a; f <= b; f++) {
			const t = f / fps;
			const v = t < s ? (s - t) / DUCK_ATTACK : t > e ? (t - e) / DUCK_RELEASE : 0;
			env[f] = Math.min(env[f], Math.max(0, Math.min(1, v)));
		}
	}
	return env;
};

/**
 * Voiceover + auto-ducked music bed + timestamp-triggered SFX.
 *
 * The music bed is ONE full-length file pre-mixed by Stage 5a (warm -> tension -> melancholic
 * sections + storm ambience). It is deliberately not a looped <Audio>: Remotion's loop wraps the
 * media in <Loop>, which hands the volume callback per-iteration (fractional) frames and would
 * misalign the duck envelope after the first loop.
 */
export const AudioTrack: React.FC<{audio: Storyboard['audio']}> = ({audio}) => {
	const {fps, durationInFrames} = useVideoConfig();
	const env = useMemo(
		() => buildDuckEnvelope(audio.speech as [number, number][], durationInFrames, fps),
		[audio.speech, durationInFrames, fps],
	);
	const src = (f: string) => staticFile(`${audio.dir}/${f}`);
	const bed = audio.bed;
	return (
		<>
			<Audio src={src(audio.voice)} volume={audio.voiceVolume} />
			{bed ? (
				<Audio
					src={src(bed.file)}
					volume={(f) => {
						const i = Math.min(durationInFrames - 1, Math.max(0, Math.round(Number.isFinite(f) ? f : 0)));
						const duck = audio.duckedVolume + (audio.openVolume - audio.duckedVolume) * env[i];
						return Math.max(0, Math.min(1, duck * bed.volume));
					}}
				/>
			) : null}
			{audio.sfx.map((s, i) => (
				<Sequence key={`sfx${i}`} from={Math.max(0, Math.round(s.t * fps))} layout="none">
					<Audio src={src(s.file)} volume={Math.max(0, Math.min(1, s.volume))} />
				</Sequence>
			))}
		</>
	);
};
