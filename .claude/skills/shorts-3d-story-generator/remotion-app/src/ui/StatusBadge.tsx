import React from 'react';
import {CAPTION_FONT} from './PopCaptions';

/** Floating world-rule / time badge ("HALF", "NIGHT 1", "LIVE"). Pops in top-center. */
export const StatusBadge: React.FC<{
	text: string;
	color: string;
	age: number;
	remaining: number;
	width: number;
	height: number;
}> = ({text, color, age, remaining, width, height}) => {
	const inS = age <= 0 ? 0 : 1 + Math.exp(-age * 13) * -Math.cos(age * 22);
	const outS = Math.min(1, Math.max(0, remaining / 0.12));
	const live = text.toUpperCase() === 'LIVE';
	const bg = live ? '#FF2D2D' : color;
	return (
		<div
			style={{
				position: 'absolute',
				left: 0,
				width,
				top: height * 0.07,
				display: 'flex',
				justifyContent: 'center',
			}}
		>
			<div
				style={{
					transform: `scale(${Math.max(0, inS) * outS}) rotate(-3deg)`,
					background: bg,
					color: live ? '#FFFFFF' : '#111111',
					border: '8px solid #111111',
					borderRadius: 30,
					padding: '10px 38px',
					fontFamily: CAPTION_FONT,
					fontWeight: 900,
					fontSize: 70,
					letterSpacing: 2,
					boxShadow: '0 12px 0 rgba(0,0,0,0.35)',
					display: 'flex',
					alignItems: 'center',
					gap: 22,
				}}
			>
				{live ? (
					<span
						style={{
							width: 34,
							height: 34,
							borderRadius: 17,
							background: '#FFFFFF',
							opacity: 0.55 + 0.45 * Math.sin(age * 8),
							display: 'inline-block',
						}}
					/>
				) : null}
				{text}
			</div>
		</div>
	);
};
