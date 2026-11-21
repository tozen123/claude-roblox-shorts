import React from 'react';
import {CAPTION_FONT} from './PopCaptions';

/** Top of the area bubbles may occupy (just under the status badges; captions sit at the bottom). */
export const BUBBLE_MIN_TOP = 0.15;

const PAD_X = 30;
const PAD_Y = 18;
const BORDER = 7;
const TAIL = 34;

/** Rough Arial Black wrap estimate so the bubble can be sized before layout. */
const layout = (text: string, maxW: number, font: number) => {
	const charW = font * 0.66;
	const words = text.split(/\s+/);
	const lines: string[] = [];
	let cur = '';
	for (const w of words) {
		const next = cur ? `${cur} ${w}` : w;
		if (next.length * charW > maxW - 2 * PAD_X && cur) {
			lines.push(cur);
			cur = w;
		} else cur = next;
	}
	if (cur) lines.push(cur);
	const longest = Math.max(...lines.map((l) => l.length));
	return {
		lines: lines.length,
		w: Math.min(maxW, longest * charW + 2 * PAD_X + 2 * BORDER),
		h: lines.length * font * 1.12 + 2 * PAD_Y + 2 * BORDER,
	};
};

/**
 * Cartoon dialogue bubble. Stacks between the status badges and the speaker: its tail tip
 * touches (anchorX, anchorY) — the top of the speaker's floating tag, or of the head when
 * no tag is shown. Shrinks its font when space is tight; never rises into the caption band.
 */
export const SpeechBubble: React.FC<{
	text: string;
	anchorX: number;
	anchorY: number;
	visible: boolean;
	age: number;
	remaining: number;
	width: number;
	height: number;
}> = ({text, anchorX, anchorY, visible, age, remaining, width, height}) => {
	const inS = age <= 0 ? 0 : 1 + Math.exp(-age * 14) * -Math.cos(age * 24);
	const outS = Math.min(1, Math.max(0, remaining / 0.12));
	const s = Math.max(0, inS) * outS;
	const minTop = height * BUBBLE_MIN_TOP;
	const maxW = width * 0.66;
	const ax = visible ? anchorX : width / 2;
	const ay = visible ? Math.min(height * 0.6, Math.max(minTop + 140, anchorY)) : minTop + 170;
	let font = 48;
	let box = layout(text, maxW, font);
	while (font > 34 && ay - TAIL - box.h < minTop) {
		font -= 4;
		box = layout(text, maxW, font);
	}
	const bottom = Math.max(minTop + box.h, ay - TAIL);
	const top = bottom - box.h;
	const cx = Math.min(width - box.w / 2 - 36, Math.max(box.w / 2 + 36, ax));
	const tailX = Math.max(cx - box.w / 2 + 44, Math.min(cx + box.w / 2 - 44, ax));
	const tipX = visible ? ax : tailX;
	const tipY = bottom + TAIL - 4;
	return (
		<div
			style={{
				position: 'absolute',
				left: 0,
				top: 0,
				width,
				height,
				transform: `scale(${s})`,
				transformOrigin: `${tipX}px ${tipY}px`,
				pointerEvents: 'none',
			}}
		>
			<svg width={width} height={height} style={{position: 'absolute', left: 0, top: 0, overflow: 'visible'}}>
				<path
					d={`M ${tailX - 22} ${bottom - BORDER - 2} L ${tipX} ${tipY} L ${tailX + 22} ${bottom - BORDER - 2} Z`}
					fill="#FFFFFF"
					stroke="#111111"
					strokeWidth={BORDER}
					strokeLinejoin="round"
				/>
			</svg>
			<div
				style={{
					position: 'absolute',
					left: cx - box.w / 2,
					top,
					width: box.w,
					height: box.h,
					boxSizing: 'border-box',
					padding: `${PAD_Y}px ${PAD_X}px`,
					background: '#FFFFFF',
					border: `${BORDER}px solid #111111`,
					borderRadius: 40,
					fontFamily: CAPTION_FONT,
					fontWeight: 900,
					fontSize: font,
					lineHeight: 1.12,
					color: '#111111',
					textAlign: 'center',
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
					boxShadow: '0 10px 0 rgba(0,0,0,0.25)',
				}}
			>
				{text}
			</div>
			{/* cover the tail's top stroke so the tail joins the bubble seamlessly */}
			<div
				style={{
					position: 'absolute',
					left: tailX - 18,
					top: bottom - BORDER - 3,
					width: 36,
					height: BORDER + 2,
					background: '#FFFFFF',
				}}
			/>
		</div>
	);
};
