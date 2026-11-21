import * as THREE from 'three';

/** Cached Canvas2D textures shared by effects, ambience and scenery (built once, deterministic). */
const cache = new Map<string, THREE.CanvasTexture>();

const make = (key: string, size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void) => {
	let t = cache.get(key);
	if (!t) {
		const c = document.createElement('canvas');
		c.width = size;
		c.height = size;
		draw(c.getContext('2d')!, size);
		t = new THREE.CanvasTexture(c);
		t.colorSpace = THREE.SRGBColorSpace;
		cache.set(key, t);
	}
	return t;
};

/** Soft radial glow (white, alpha falloff) — tint with the sprite material colour. */
export const glowTexture = () =>
	make('glow', 128, (ctx, s) => {
		const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
		g.addColorStop(0, 'rgba(255,255,255,1)');
		g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
		g.addColorStop(1, 'rgba(255,255,255,0)');
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, s, s);
	});

/** Very soft wide puff (mist, smoke, dust). */
export const puffTexture = () =>
	make('puff', 128, (ctx, s) => {
		const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
		g.addColorStop(0, 'rgba(255,255,255,0.55)');
		g.addColorStop(0.5, 'rgba(255,255,255,0.22)');
		g.addColorStop(1, 'rgba(255,255,255,0)');
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, s, s);
	});

/** Four-point twinkle star. */
export const starTexture = () =>
	make('star', 128, (ctx, s) => {
		ctx.translate(s / 2, s / 2);
		ctx.fillStyle = '#FFFFFF';
		ctx.shadowColor = '#FFFFFF';
		ctx.shadowBlur = 14;
		ctx.beginPath();
		for (let i = 0; i < 8; i++) {
			const r = i % 2 === 0 ? 56 : 12;
			const a = (i / 8) * Math.PI * 2;
			ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
		}
		ctx.closePath();
		ctx.fill();
	});

/** Chunky cartoon heart with a white outline. */
export const heartTexture = () =>
	make('heart', 128, (ctx, s) => {
		const k = s / 128;
		ctx.scale(k, k);
		const path = () => {
			ctx.beginPath();
			ctx.moveTo(64, 108);
			ctx.bezierCurveTo(20, 78, 8, 52, 22, 32);
			ctx.bezierCurveTo(36, 14, 58, 20, 64, 38);
			ctx.bezierCurveTo(70, 20, 92, 14, 106, 32);
			ctx.bezierCurveTo(120, 52, 108, 78, 64, 108);
			ctx.closePath();
		};
		path();
		ctx.lineWidth = 10;
		ctx.strokeStyle = '#FFFFFF';
		ctx.stroke();
		ctx.fillStyle = '#FFFFFF';
		ctx.fill();
		ctx.globalAlpha = 0.35;
		ctx.fillStyle = '#FFFFFF';
		ctx.beginPath();
		ctx.ellipse(40, 42, 10, 6, -0.6, 0, Math.PI * 2);
		ctx.fill();
	});

/** Expanding shock ring (thin bright ring, soft edges). */
export const ringTexture = () =>
	make('ring', 256, (ctx, s) => {
		const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.3, s / 2, s / 2, s / 2);
		g.addColorStop(0, 'rgba(255,255,255,0)');
		g.addColorStop(0.72, 'rgba(255,255,255,0.0)');
		g.addColorStop(0.86, 'rgba(255,255,255,1)');
		g.addColorStop(1, 'rgba(255,255,255,0)');
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, s, s);
	});

/** Light shaft: vertical gradient, bright at the top, transparent at the bottom and edges. */
export const beamTexture = () =>
	make('beam', 128, (ctx, s) => {
		const v = ctx.createLinearGradient(0, 0, 0, s);
		v.addColorStop(0, 'rgba(255,255,255,0.9)');
		v.addColorStop(1, 'rgba(255,255,255,0)');
		ctx.fillStyle = v;
		ctx.fillRect(0, 0, s, s);
		ctx.globalCompositeOperation = 'destination-in';
		const h = ctx.createLinearGradient(0, 0, s, 0);
		h.addColorStop(0, 'rgba(0,0,0,0)');
		h.addColorStop(0.5, 'rgba(0,0,0,1)');
		h.addColorStop(1, 'rgba(0,0,0,0)');
		ctx.fillStyle = h;
		ctx.fillRect(0, 0, s, s);
	});

/** Flame tongue: bright base fading to a pointed, transparent tip (tint with the sprite colour). */
export const flameTexture = () =>
	make('flame', 128, (ctx, s) => {
		const g = ctx.createRadialGradient(s / 2, s * 0.72, 2, s / 2, s * 0.6, s * 0.5);
		g.addColorStop(0, 'rgba(255,255,255,1)');
		g.addColorStop(0.35, 'rgba(255,255,255,0.8)');
		g.addColorStop(1, 'rgba(255,255,255,0)');
		ctx.fillStyle = g;
		ctx.beginPath();
		ctx.moveTo(s / 2, s * 0.04);
		ctx.bezierCurveTo(s * 0.62, s * 0.3, s * 0.86, s * 0.55, s * 0.8, s * 0.78);
		ctx.bezierCurveTo(s * 0.74, s * 0.97, s * 0.26, s * 0.97, s * 0.2, s * 0.78);
		ctx.bezierCurveTo(s * 0.14, s * 0.55, s * 0.38, s * 0.3, s / 2, s * 0.04);
		ctx.fill();
	});
