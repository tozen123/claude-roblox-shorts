import React from 'react';
import type {Caption} from '../types/storyboard';

/** Shared caption geometry — mirrored by scripts/06_qa_validator.py for the safe-margin check. */
export const CAPTION_FONT = '"Arial Black", "Segoe UI Black", Impact, Arial, sans-serif';

/** Damped overshoot: 0.55 -> 1.0 with a single bounce, purely a function of elapsed time. */
const pop = (x: number) => {
	if (x <= 0) return 0.55;
	return 1 + Math.exp(-x * 16) * (-0.45 * Math.cos(x * 30));
};

export const PopCaptions: React.FC<{
	captions: Caption[];
	t: number;
	width: number;
	height: number;
	style: {topPct: number; fontSize: number; maxWidthPct: number};
}> = ({captions, t, width, height, style}) => {
	// binary search for the active chunk
	let lo = 0;
	let hi = captions.length - 1;
	let cur: Caption | null = null;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		const c = captions[mid];
		if (t < c.start) hi = mid - 1;
		else if (t >= c.end) lo = mid + 1;
		else {
			cur = c;
			break;
		}
	}
	if (!cur) return null;
	const chunkScale = pop(t - cur.start);
	// auto-fit: never let a long word overflow the safe width (mirrored in 06_qa_validator.py)
	const maxW = width * style.maxWidthPct;
	const est = cur.words.reduce((a, w) => a + w.text.length * 0.72 * style.fontSize * (w.emph ? 1.28 : 1), 0) +
		Math.max(0, cur.words.length - 1) * 0.28 * style.fontSize;
	const fontSize = style.fontSize * Math.min(1, maxW / 1.12 / Math.max(1, est)); // room for the pop overshoot (x1.12)
	return (
		<div
			style={{
				position: 'absolute',
				left: (width * (1 - style.maxWidthPct)) / 2,
				width: width * style.maxWidthPct,
				top: height * style.topPct,
				transform: `translateY(-50%) scale(${chunkScale})`,
				display: 'flex',
				flexWrap: 'wrap',
				justifyContent: 'center',
				gap: '0 0.28em',
				fontFamily: CAPTION_FONT,
				fontWeight: 900,
				fontSize,
				lineHeight: 1.08,
				textAlign: 'center',
				letterSpacing: '-0.01em',
			}}
		>
			{cur.words.map((w, i) => {
				const spoken = t >= w.start;
				const active = t >= w.start && t < w.end + 0.06;
				const s = (cur!.words.length > 1 ? (spoken ? pop(t - w.start) : 0.9) : 1) * (w.emph ? 1.28 : 1);
				return (
					<span
						key={i}
						style={{
							display: 'inline-block',
							transform: `scale(${s})`,
							color: active && cur!.words.length > 1 ? '#FFE94A' : '#FFFFFF',
							opacity: spoken ? 1 : 0.0,
							WebkitTextStroke: `${Math.round(fontSize * 0.13)}px #000000`,
							paintOrder: 'stroke fill',
							textShadow: `0 ${Math.round(fontSize * 0.07)}px 0 #000000, 0 ${Math.round(fontSize * 0.1)}px ${Math.round(fontSize * 0.16)}px rgba(0,0,0,0.55)`,
						}}
					>
						{w.text}
					</span>
				);
			})}
		</div>
	);
};
