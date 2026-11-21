import React from 'react';

const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';

/** Diegetic smartphone banner: incoming call / IGNORED / SMS. Drops in like a phone notification at the top. */
export const PhoneOverlay: React.FC<{
	mode: 'incoming' | 'ignored' | 'sms';
	name: string;
	text: string;
	age: number;
	remaining: number;
	width: number;
	height: number;
}> = ({mode, name, text, age, remaining, width, height}) => {
	const inK = 1 - Math.exp(-Math.max(0, age) * 12);
	const outK = Math.min(1, Math.max(0, remaining / 0.18));
	// top band (12-23 %): the captions own the bottom and faces/tags sit around 25-45 %
const y = height * 0.12 - (1 - inK * outK) * 220;
	const shake = mode === 'incoming' ? Math.sin(age * 55) * 7 * (0.5 + 0.5 * Math.sin(age * 6.5)) : 0;
	const w = width * 0.86;
	const initial = name.trim().charAt(0).toUpperCase() || '?';
	const stamp = mode === 'ignored' ? Math.min(1, Math.max(0, (age - 0.25) / 0.14)) : 0;
	return (
		<div
			style={{
				position: 'absolute',
				left: (width - w) / 2 + shake,
				top: y,
				opacity: inK * outK,
				width: w,
				boxSizing: 'border-box',
				padding: '30px 34px',
				borderRadius: 54,
				background: 'rgba(22,24,32,0.94)',
				boxShadow: '0 18px 50px rgba(0,0,0,0.5), inset 0 0 0 3px rgba(255,255,255,0.12)',
				fontFamily: FONT,
				color: '#FFFFFF',
				display: 'flex',
				alignItems: 'center',
				gap: 28,
			}}
		>
			<div
				style={{
					width: 118,
					height: 118,
					borderRadius: 59,
					flex: '0 0 auto',
					background: mode === 'sms' ? '#34C759' : 'linear-gradient(135deg,#6C8CFF,#B57BFF)',
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
					fontSize: 62,
					fontWeight: 800,
				}}
			>
				{mode === 'sms' ? '✉' : initial}
			</div>
			<div style={{flex: 1, minWidth: 0}}>
				<div style={{fontSize: 34, opacity: 0.7, fontWeight: 600, letterSpacing: 1}}>
					{mode === 'incoming' ? 'INCOMING CALL' : mode === 'ignored' ? 'MISSED CALL' : 'MESSAGE'}
				</div>
				<div style={{fontSize: 58, fontWeight: 800, lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>
					{name}
				</div>
				{text ? <div style={{fontSize: 42, lineHeight: 1.2, marginTop: 6, opacity: 0.95}}>{text}</div> : null}
			</div>
			{mode === 'incoming' ? (
				<div style={{display: 'flex', gap: 20}}>
					{['#FF3B30', '#34C759'].map((c, i) => (
						<div
							key={c}
							style={{
								width: 100,
								height: 100,
								borderRadius: 50,
								background: c,
								transform: `scale(${i === 1 ? 1 + Math.sin(age * 9) * 0.08 : 1})`,
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'center',
								fontSize: 50,
							}}
						>
							{i === 0 ? '✕' : '✆'}
						</div>
					))}
				</div>
			) : null}
			{mode === 'ignored' ? (
				<div
					style={{
						position: 'absolute',
						right: 30,
						top: '50%',
						transform: `translateY(-50%) rotate(-9deg) scale(${stamp === 0 ? 0 : 2.2 - 1.2 * stamp})`,
						opacity: stamp,
						border: '9px solid #FF3B30',
						color: '#FF3B30',
						borderRadius: 18,
						padding: '6px 22px',
						fontSize: 64,
						fontWeight: 900,
						letterSpacing: 3,
						background: 'rgba(22,24,32,0.9)',
					}}
				>
					IGNORED
				</div>
			) : null}
		</div>
	);
};
