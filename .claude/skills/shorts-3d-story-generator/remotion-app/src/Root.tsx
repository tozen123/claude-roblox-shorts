import React from 'react';
import {Composition} from 'remotion';
import {Short} from './Composition';
import {storyboardSchema, type Storyboard} from './types/storyboard';

/** Minimal built-in storyboard so `remotion studio` opens without a pipeline run. */
const demo: Storyboard = storyboardSchema.parse({
	meta: {title: 'demo', fps: 60, width: 1080, height: 1920, durationSec: 4, durationInFrames: 240},
	audio: {dir: 'run', voice: 'voice.mp3', bgm: [], duckedVolume: 0.1, openVolume: 0.3, speech: [], sfx: []},
	captionStyle: {topPct: 0.72, fontSize: 92, maxWidthPct: 0.86},
	characters: [
		{id: 'a', name: 'Milo', skin: '#F2D3B1', shirt: '#2F6FED', pants: '#2B2F3A', hair: '#3B2A20', hairStyle: 'hood'},
		{id: 'b', name: 'June', skin: '#C98E63', shirt: '#F25C9A', pants: '#3A3F58', hair: '#1E1A17', hairStyle: 'long'},
	],
	captions: [],
	shots: [
		{
			id: 's1',
			start: 0,
			end: 4,
			act: 1,
			env: 'town_square',
			lighting: 'day',
			sky: {body: 'sun', emotion: 'smiling'},
			camera: {preset: 'wide_establishing', focus: [0, 0, 0]},
			actors: [
				{id: 'a', pos: [-1, 0, 0], anim: 'wave', expression: 'happy', tag: {text: '100'}},
				{id: 'b', pos: [1, 0, 0], anim: 'idle', expression: 'excited', tag: {text: '87'}},
			],
		},
	],
});

export const RemotionRoot: React.FC = () => (
	<Composition
		id="Short"
		component={Short}
		width={1080}
		height={1920}
		fps={60}
		durationInFrames={240}
		defaultProps={demo}
		calculateMetadata={({props}: {props: Storyboard}) => {
			const sb = storyboardSchema.parse(props);
			return {
				props: sb,
				fps: sb.meta.fps,
				width: sb.meta.width,
				height: sb.meta.height,
				durationInFrames: sb.meta.durationInFrames,
			};
		}}
	/>
);
