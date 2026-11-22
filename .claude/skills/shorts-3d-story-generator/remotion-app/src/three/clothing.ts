import * as THREE from 'three';

/**
 * Procedural clothing textures, drawn like Roblox shirt / pants templates: every body part gets
 * per-face canvases (front, back, sides, top, bottom) with a woven fabric, seams, folds/shading and
 * the garment's details (pockets, zippers, collars, prints). Deterministic and cached per outfit.
 * Styles + accessories are listed in src/assets/wardrobe.json (shared with the Python pipeline).
 */

export type Outfit = {
	skin: string;
	shirt: string;
	shirt2?: string;
	shirtStyle?: string;
	shirtLogo?: string;
	pants: string;
	pantsStyle?: string;
};

type Ctx = CanvasRenderingContext2D;
type Draw = (ctx: Ctx, w: number, h: number) => void;

/* ---------------- colour + rng helpers ---------------- */
const hex = (c: string) => new THREE.Color(c);
export const shade = (c: string, k: number) => {
	// k < 0 darker, k > 0 lighter
	const col = hex(c);
	const t = k < 0 ? new THREE.Color('#000000') : new THREE.Color('#FFFFFF');
	return '#' + col.lerp(t, Math.abs(k)).getHexString();
};
const rgba = (c: string, a: number) => {
	const col = hex(c);
	return `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},${a})`;
};
const rng = (seed: number) => {
	let s = seed >>> 0 || 1;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
};
const hash = (s: string) => {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
	return h >>> 0;
};

/* ---------------- fabrics (fill a whole face) ---------------- */
const grain = (ctx: Ctx, w: number, h: number, c: string, seed: number, n = 900, a = 0.07) => {
	const r = rng(seed);
	for (let i = 0; i < n; i++) {
		ctx.fillStyle = rgba(r() < 0.5 ? shade(c, -0.35) : shade(c, 0.35), a * (0.5 + r()));
		ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1);
	}
};

export const fabric = (ctx: Ctx, w: number, h: number, kind: string, c1: string, c2: string, seed = 1) => {
	ctx.fillStyle = c1;
	ctx.fillRect(0, 0, w, h);
	switch (kind) {
		case 'plaid': {
			const step = 34;
			for (let x = -step; x < w + step; x += step) {
				ctx.fillStyle = rgba(c2, 0.45);
				ctx.fillRect(x, 0, 12, h);
				ctx.fillStyle = rgba(shade(c1, -0.45), 0.5);
				ctx.fillRect(x + 20, 0, 3, h);
			}
			for (let y = -step; y < h + step; y += step) {
				ctx.fillStyle = rgba(c2, 0.45);
				ctx.fillRect(0, y, w, 12);
				ctx.fillStyle = rgba(shade(c1, -0.45), 0.5);
				ctx.fillRect(0, y + 20, w, 3);
			}
			ctx.strokeStyle = rgba('#FFFFFF', 0.06);
			ctx.lineWidth = 1;
			for (let d = -h; d < w; d += 4) {
				ctx.beginPath();
				ctx.moveTo(d, 0);
				ctx.lineTo(d + h, h);
				ctx.stroke();
			}
			break;
		}
		case 'stripes': {
			for (let y = 0; y < h; y += 28) {
				ctx.fillStyle = c2;
				ctx.fillRect(0, y + 14, w, 14);
			}
			grain(ctx, w, h, c1, seed, 500, 0.06);
			break;
		}
		case 'denim': {
			ctx.lineWidth = 1;
			for (let d = -h; d < w + h; d += 3) {
				ctx.strokeStyle = rgba(d % 2 ? shade(c1, 0.3) : shade(c1, -0.3), 0.18);
				ctx.beginPath();
				ctx.moveTo(d, 0);
				ctx.lineTo(d - h * 0.5, h);
				ctx.stroke();
			}
			grain(ctx, w, h, c1, seed, 1400, 0.1);
			break;
		}
		case 'knit': {
			ctx.strokeStyle = rgba(shade(c1, -0.35), 0.35);
			ctx.lineWidth = 2;
			for (let y = 4; y < h; y += 9)
				for (let x = 0; x < w; x += 10) {
					ctx.beginPath();
					ctx.moveTo(x, y);
					ctx.lineTo(x + 5, y + 5);
					ctx.lineTo(x + 10, y);
					ctx.stroke();
				}
			// cable twists
			ctx.strokeStyle = rgba(shade(c1, 0.25), 0.35);
			ctx.lineWidth = 4;
			for (let x = w * 0.2; x < w; x += w * 0.3) {
				ctx.beginPath();
				for (let y = 0; y <= h; y += 6) ctx.lineTo(x + Math.sin(y / 9) * 7, y);
				ctx.stroke();
			}
			break;
		}
		case 'floral': {
			const r = rng(seed + 7);
			grain(ctx, w, h, c1, seed, 400, 0.05);
			for (let i = 0; i < (w * h) / 1500; i++) {
				const x = r() * w;
				const y = r() * h;
				const s = 5 + r() * 6;
				ctx.fillStyle = r() < 0.5 ? c2 : shade(c2, 0.35);
				for (let k = 0; k < 5; k++) {
					const a = (k / 5) * Math.PI * 2 + r();
					ctx.beginPath();
					ctx.arc(x + Math.cos(a) * s, y + Math.sin(a) * s, s * 0.7, 0, Math.PI * 2);
					ctx.fill();
				}
				ctx.fillStyle = '#F7D154';
				ctx.beginPath();
				ctx.arc(x, y, s * 0.5, 0, Math.PI * 2);
				ctx.fill();
				ctx.fillStyle = rgba('#4F9A4A', 0.8);
				ctx.beginPath();
				ctx.ellipse(x + s * 1.6, y + s, s * 0.8, s * 0.35, 0.6, 0, Math.PI * 2);
				ctx.fill();
			}
			break;
		}
		case 'pique': {
			ctx.fillStyle = rgba(shade(c1, -0.3), 0.25);
			for (let y = 0; y < h; y += 5) for (let x = (y / 5) % 2 ? 2 : 0; x < w; x += 5) ctx.fillRect(x, y, 2, 2);
			break;
		}
		case 'metal': {
			const g = ctx.createLinearGradient(0, 0, w, h);
			g.addColorStop(0, shade(c1, 0.35));
			g.addColorStop(0.5, c1);
			g.addColorStop(1, shade(c1, -0.3));
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, w, h);
			ctx.strokeStyle = rgba('#FFFFFF', 0.08);
			for (let y = 0; y < h; y += 2) {
				ctx.beginPath();
				ctx.moveTo(0, y);
				ctx.lineTo(w, y);
				ctx.stroke();
			}
			break;
		}
		case 'heavy': {
			for (let x = 0; x < w; x += 22) {
				const g = ctx.createLinearGradient(x, 0, x + 22, 0);
				g.addColorStop(0, rgba(shade(c1, -0.4), 0.35));
				g.addColorStop(0.5, rgba(shade(c1, 0.15), 0.15));
				g.addColorStop(1, rgba(shade(c1, -0.4), 0.35));
				ctx.fillStyle = g;
				ctx.fillRect(x, 0, 22, h);
			}
			grain(ctx, w, h, c1, seed, 700, 0.08);
			break;
		}
		default: // cotton
			ctx.strokeStyle = rgba(shade(c1, -0.25), 0.07);
			ctx.lineWidth = 1;
			for (let d = -h; d < w; d += 3) {
				ctx.beginPath();
				ctx.moveTo(d, 0);
				ctx.lineTo(d + h, h);
				ctx.stroke();
			}
			grain(ctx, w, h, c1, seed, 700, 0.06);
	}
};

/** soft template shading: lit from above, folds darker at the hem and the edges */
const shadeFace = (ctx: Ctx, w: number, h: number, k = 1) => {
	const g = ctx.createLinearGradient(0, 0, 0, h);
	g.addColorStop(0, `rgba(255,255,255,${0.1 * k})`);
	g.addColorStop(0.55, 'rgba(0,0,0,0)');
	g.addColorStop(1, `rgba(0,0,0,${0.18 * k})`);
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, w, h);
	const v = ctx.createLinearGradient(0, 0, w, 0);
	v.addColorStop(0, `rgba(0,0,0,${0.1 * k})`);
	v.addColorStop(0.12, 'rgba(0,0,0,0)');
	v.addColorStop(0.88, 'rgba(0,0,0,0)');
	v.addColorStop(1, `rgba(0,0,0,${0.1 * k})`);
	ctx.fillStyle = v;
	ctx.fillRect(0, 0, w, h);
};

const stitch = (ctx: Ctx, pts: [number, number][], c: string, a = 0.55) => {
	ctx.save();
	ctx.setLineDash([5, 4]);
	ctx.strokeStyle = rgba(c, a);
	ctx.lineWidth = 2;
	ctx.beginPath();
	pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
	ctx.stroke();
	ctx.restore();
};
const seam = (ctx: Ctx, x0: number, y0: number, x1: number, y1: number, c: string, a = 0.35, lw = 3) => {
	ctx.strokeStyle = rgba(c, a);
	ctx.lineWidth = lw;
	ctx.beginPath();
	ctx.moveTo(x0, y0);
	ctx.lineTo(x1, y1);
	ctx.stroke();
};
const button = (ctx: Ctx, x: number, y: number, c: string, r = 5) => {
	ctx.fillStyle = c;
	ctx.beginPath();
	ctx.arc(x, y, r, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = rgba('#000000', 0.35);
	ctx.fillRect(x - 2, y - 1, 1.5, 1.5);
	ctx.fillRect(x + 1, y - 1, 1.5, 1.5);
};
const rib = (ctx: Ctx, x: number, y: number, w: number, h: number, c: string) => {
	ctx.fillStyle = shade(c, -0.12);
	ctx.fillRect(x, y, w, h);
	ctx.strokeStyle = rgba(shade(c, -0.4), 0.45);
	ctx.lineWidth = 2;
	for (let i = x + 2; i < x + w; i += 5) {
		ctx.beginPath();
		ctx.moveTo(i, y);
		ctx.lineTo(i, y + h);
		ctx.stroke();
	}
};

/** chest print: star bolt heart flame skull number:N text:ABC */
export const emblem = (ctx: Ctx, logo: string, cx: number, cy: number, s: number, c: string) => {
	ctx.save();
	ctx.translate(cx, cy);
	ctx.fillStyle = c;
	ctx.strokeStyle = rgba('#000000', 0.45);
	ctx.lineWidth = 4;
	ctx.lineJoin = 'round';
	const [kind, arg] = logo.split(':');
	ctx.beginPath();
	if (kind === 'star') {
		for (let i = 0; i < 10; i++) {
			const a = -Math.PI / 2 + (i * Math.PI) / 5;
			const r = i % 2 ? s * 0.42 : s;
			ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
		}
		ctx.closePath();
	} else if (kind === 'bolt') {
		const p = [[0.2, -1], [-0.5, 0.1], [-0.05, 0.1], [-0.25, 1], [0.5, -0.15], [0.05, -0.15], [0.35, -1]];
		p.forEach(([x, y], i) => (i ? ctx.lineTo(x * s, y * s) : ctx.moveTo(x * s, y * s)));
		ctx.closePath();
	} else if (kind === 'heart') {
		ctx.moveTo(0, s * 0.8);
		ctx.bezierCurveTo(-s * 1.2, -s * 0.1, -s * 0.5, -s * 1.0, 0, -s * 0.35);
		ctx.bezierCurveTo(s * 0.5, -s * 1.0, s * 1.2, -s * 0.1, 0, s * 0.8);
	} else if (kind === 'flame') {
		ctx.moveTo(0, s);
		ctx.bezierCurveTo(-s * 0.9, s * 0.6, -s * 0.6, -s * 0.2, -s * 0.1, -s);
		ctx.bezierCurveTo(0, -s * 0.4, s * 0.3, -s * 0.5, s * 0.25, -s * 0.85);
		ctx.bezierCurveTo(s * 0.9, -s * 0.2, s * 0.8, s * 0.6, 0, s);
	} else if (kind === 'skull') {
		ctx.arc(0, -s * 0.1, s * 0.75, 0, Math.PI * 2);
		ctx.rect(-s * 0.45, s * 0.4, s * 0.9, s * 0.45);
	} else {
		const text = kind === 'number' || kind === 'text' ? arg ?? '1' : logo;
		ctx.font = `900 ${Math.round(s * (text.length > 2 ? 1.0 : 1.7))}px "Arial Black", Arial, sans-serif`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.lineWidth = 7;
		ctx.strokeText(text, 0, 0);
		ctx.fillText(text, 0, 0);
		ctx.restore();
		return;
	}
	ctx.fill();
	ctx.stroke();
	if (kind === 'skull') {
		ctx.fillStyle = rgba('#000000', 0.8);
		ctx.beginPath();
		ctx.arc(-s * 0.3, -s * 0.1, s * 0.2, 0, Math.PI * 2);
		ctx.arc(s * 0.3, -s * 0.1, s * 0.2, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.restore();
};

/* ---------------- garments ---------------- */
type Garment = {fabric: string; sleeve?: 'long' | 'short' | 'none'; c1?: (o: Outfit) => string; front: Draw; back?: Draw; cuff?: boolean};

const S = (o: Outfit) => o.shirt;
const A = (o: Outfit) => o.shirt2 ?? shade(o.shirt, -0.35);

const collarBand = (ctx: Ctx, w: number, c: string) => {
	ctx.strokeStyle = shade(c, -0.25);
	ctx.lineWidth = 9;
	ctx.beginPath();
	ctx.arc(w / 2, -8, w * 0.2, 0.15 * Math.PI, 0.85 * Math.PI);
	ctx.stroke();
};
const pointedCollar = (ctx: Ctx, w: number, c: string) => {
	ctx.fillStyle = c;
	ctx.strokeStyle = rgba('#000000', 0.25);
	ctx.lineWidth = 2;
	for (const d of [-1, 1]) {
		ctx.beginPath();
		ctx.moveTo(w / 2, 6);
		ctx.lineTo(w / 2 + d * w * 0.24, 0);
		ctx.lineTo(w / 2 + d * w * 0.17, 38);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
	}
};
const hoodBack = (ctx: Ctx, w: number, c: string) => {
	ctx.fillStyle = shade(c, -0.12);
	ctx.beginPath();
	ctx.moveTo(w * 0.12, 0);
	ctx.quadraticCurveTo(w * 0.5, w * 0.62, w * 0.88, 0);
	ctx.fill();
	ctx.strokeStyle = rgba(shade(c, -0.5), 0.4);
	ctx.lineWidth = 3;
	ctx.stroke();
};
const lapels = (ctx: Ctx, w: number, h: number, c: string, inner: string) => {
	ctx.fillStyle = inner;
	ctx.beginPath();
	ctx.moveTo(w * 0.3, 0);
	ctx.lineTo(w * 0.7, 0);
	ctx.lineTo(w * 0.56, h);
	ctx.lineTo(w * 0.44, h);
	ctx.closePath();
	ctx.fill();
	ctx.fillStyle = shade(c, -0.15);
	for (const d of [-1, 1]) {
		ctx.beginPath();
		ctx.moveTo(w / 2 + d * w * 0.2, 0);
		ctx.lineTo(w / 2 + d * w * 0.06, h * 0.45);
		ctx.lineTo(w / 2 + d * w * 0.17, h * 0.3);
		ctx.lineTo(w / 2 + d * w * 0.3, h * 0.12);
		ctx.closePath();
		ctx.fill();
	}
};
const tie = (ctx: Ctx, w: number, h: number, c: string) => {
	ctx.fillStyle = c;
	ctx.beginPath();
	ctx.moveTo(w / 2 - 9, 8);
	ctx.lineTo(w / 2 + 9, 8);
	ctx.lineTo(w / 2 + 6, 22);
	ctx.lineTo(w / 2 + 12, h * 0.6);
	ctx.lineTo(w / 2, h * 0.68);
	ctx.lineTo(w / 2 - 12, h * 0.6);
	ctx.lineTo(w / 2 - 6, 22);
	ctx.closePath();
	ctx.fill();
	ctx.strokeStyle = rgba('#000000', 0.25);
	ctx.lineWidth = 2;
	ctx.stroke();
};

const GARMENTS: Record<string, (o: Outfit) => Garment> = {
	tee: (o) => ({fabric: 'cotton', sleeve: 'short', front: (c, w) => collarBand(c, w, S(o))}),
	graphic_tee: (o) => ({
		fabric: 'cotton',
		sleeve: 'short',
		front: (c, w, h) => {
			collarBand(c, w, S(o));
			emblem(c, o.shirtLogo ?? 'star', w / 2, h * 0.45, w * 0.2, A(o));
		},
	}),
	hoodie: (o) => ({
		fabric: 'cotton',
		cuff: true,
		front: (c, w, h) => {
			collarBand(c, w, S(o));
			// drawstrings
			for (const d of [-1, 1]) {
				seam(c, w / 2 + d * 18, 6, w / 2 + d * 22, h * 0.36, '#FFFFFF', 0.9, 4);
				c.fillStyle = shade(A(o), 0);
				c.fillRect(w / 2 + d * 22 - 3, h * 0.36, 6, 10);
			}
			// kangaroo pocket
			c.fillStyle = rgba(shade(S(o), -0.18), 0.9);
			c.beginPath();
			c.moveTo(w * 0.22, h * 0.86);
			c.lineTo(w * 0.3, h * 0.58);
			c.lineTo(w * 0.7, h * 0.58);
			c.lineTo(w * 0.78, h * 0.86);
			c.closePath();
			c.fill();
			stitch(c, [[w * 0.3, h * 0.6], [w * 0.7, h * 0.6]], shade(S(o), 0.4));
			rib(c, 0, h - 16, w, 16, S(o));
		},
		back: (c, w) => hoodBack(c, w, S(o)),
	}),
	zip_hoodie: (o) => ({
		fabric: 'cotton',
		cuff: true,
		front: (c, w, h) => {
			collarBand(c, w, S(o));
			c.fillStyle = '#BFC5CE';
			c.fillRect(w / 2 - 3, 0, 6, h);
			c.fillStyle = '#7E8794';
			for (let y = 2; y < h; y += 6) c.fillRect(w / 2 - 5, y, 10, 2);
			for (const d of [-1, 1]) {
				seam(c, w / 2 + d * 16, 6, w / 2 + d * 20, h * 0.34, A(o), 0.95, 4);
				stitch(c, [[w / 2 + d * w * 0.12, h * 0.62], [w / 2 + d * w * 0.3, h * 0.9]], shade(S(o), -0.5));
			}
			rib(c, 0, h - 16, w, 16, S(o));
		},
		back: (c, w) => hoodBack(c, w, S(o)),
	}),
	plaid: (o) => ({
		fabric: 'plaid',
		front: (c, w, h) => {
			pointedCollar(c, w, shade(S(o), -0.1));
			c.fillStyle = rgba(shade(S(o), -0.2), 0.6);
			c.fillRect(w / 2 - 8, 0, 16, h);
			for (let y = 50; y < h; y += 46) button(c, w / 2, y, '#EDE6D6');
			for (const d of [-1, 1]) {
				c.strokeStyle = rgba('#000000', 0.3);
				c.lineWidth = 3;
				c.strokeRect(w / 2 + d * w * 0.24 - 22, h * 0.26, 44, 40);
				button(c, w / 2 + d * w * 0.24, h * 0.26 + 8, '#EDE6D6', 4);
			}
		},
	}),
	stripes: (o) => ({fabric: 'stripes', front: (c, w) => collarBand(c, w, S(o))}),
	jacket: (o) => ({
		fabric: 'cotton',
		front: (c, w, h) => {
			fabric(c, w, h, 'cotton', S(o), A(o), 3);
			c.fillStyle = A(o);
			c.fillRect(w * 0.36, 0, w * 0.28, h);
			grain(c, w, h, A(o), 5, 200, 0.05);
			for (const d of [-1, 1]) {
				c.fillStyle = shade(S(o), -0.12);
				c.beginPath();
				c.moveTo(w / 2 + d * w * 0.14, 0);
				c.lineTo(w / 2 + d * w * 0.3, 0);
				c.lineTo(w / 2 + d * w * 0.17, h * 0.42);
				c.closePath();
				c.fill();
				seam(c, w / 2 + d * w * 0.14, 0, w / 2 + d * w * 0.14, h, '#C9CED6', 0.9, 4);
				stitch(c, [[w / 2 + d * w * 0.22, h * 0.7], [w / 2 + d * w * 0.4, h * 0.7]], '#000000', 0.4);
			}
			rib(c, 0, h - 14, w * 0.36, 14, S(o));
			rib(c, w * 0.64, h - 14, w * 0.36, 14, S(o));
		},
	}),
	denim_jacket: (o) => ({
		fabric: 'denim',
		front: (c, w, h) => {
			pointedCollar(c, w, shade(S(o), -0.1));
			stitch(c, [[0, h * 0.24], [w, h * 0.24]], '#E8A65A', 0.9);
			stitch(c, [[w / 2 - 10, 0], [w / 2 - 10, h]], '#E8A65A', 0.9);
			for (let y = 40; y < h; y += 44) button(c, w / 2, y, '#C98B3A');
			for (const d of [-1, 1]) {
				c.fillStyle = shade(S(o), -0.12);
				c.fillRect(w / 2 + d * w * 0.25 - 24, h * 0.3, 48, 22);
				stitch(c, [[w / 2 + d * w * 0.25 - 22, h * 0.3 + 20], [w / 2 + d * w * 0.25 + 22, h * 0.3 + 20]], '#E8A65A', 0.9);
				button(c, w / 2 + d * w * 0.25, h * 0.3 + 12, '#C98B3A', 4);
			}
		},
	}),
	sweater: (o) => ({
		fabric: 'knit',
		cuff: true,
		front: (c, w, h) => {
			rib(c, w * 0.3, 0, w * 0.4, 14, S(o));
			rib(c, 0, h - 18, w, 18, S(o));
		},
	}),
	polo: (o) => ({
		fabric: 'pique',
		sleeve: 'short',
		front: (c, w, h) => {
			pointedCollar(c, w, shade(S(o), 0.1));
			c.fillStyle = rgba(shade(S(o), -0.2), 0.7);
			c.fillRect(w / 2 - 7, 8, 14, h * 0.32);
			for (let i = 0; i < 3; i++) button(c, w / 2, 24 + i * 22, '#FFFFFF', 4);
		},
	}),
	blouse: (o) => ({
		fabric: 'cotton',
		front: (c, w, h) => {
			c.fillStyle = A(o);
			for (let x = w * 0.22; x < w * 0.78; x += 14) {
				c.beginPath();
				c.arc(x + 7, 12, 9, 0, Math.PI);
				c.fill();
			}
			for (let y = 44; y < h; y += 42) button(c, w / 2, y, A(o), 5);
		},
	}),
	floral: (o) => ({fabric: 'floral', front: (c, w) => pointedCollar(c, w, shade(S(o), 0.15))}),
	suit: (o) => ({
		fabric: 'cotton',
		front: (c, w, h) => {
			lapels(c, w, h, S(o), '#F4F4F4');
			tie(c, w, h, A(o));
			c.fillStyle = '#FFFFFF';
			c.fillRect(w * 0.12, h * 0.3, 24, 7);
			button(c, w / 2 + 16, h * 0.78, shade(S(o), -0.4), 5);
		},
	}),
	uniform: (o) => ({
		fabric: 'cotton',
		front: (c, w, h) => {
			lapels(c, w, h, S(o), '#F4F4F4');
			tie(c, w, h, A(o));
			// crest
			c.fillStyle = A(o);
			c.beginPath();
			c.moveTo(w * 0.2, h * 0.26);
			c.lineTo(w * 0.32, h * 0.26);
			c.lineTo(w * 0.32, h * 0.38);
			c.lineTo(w * 0.26, h * 0.44);
			c.lineTo(w * 0.2, h * 0.38);
			c.closePath();
			c.fill();
			seam(c, 0, h - 4, w, h - 4, A(o), 0.9, 6);
		},
	}),
	armor: (o) => ({
		fabric: 'metal',
		front: (c, w, h) => {
			for (let y = h * 0.3; y < h; y += h * 0.22) {
				seam(c, 6, y, w - 6, y, '#000000', 0.35, 4);
				for (let x = 14; x < w; x += 34) button(c, x, y - 7, '#E5E7EB', 4);
			}
			c.fillStyle = A(o);
			c.fillRect(0, h * 0.84, w, 18);
			c.fillStyle = '#E8C25A';
			c.fillRect(w / 2 - 12, h * 0.84 - 2, 24, 22);
		},
	}),
	robe: (o) => ({
		fabric: 'heavy',
		front: (c, w, h) => {
			c.fillStyle = rgba('#000000', 0.45);
			c.beginPath();
			c.moveTo(w * 0.3, 0);
			c.lineTo(w / 2, h * 0.42);
			c.lineTo(w * 0.7, 0);
			c.fill();
			seam(c, 0, h * 0.7, w, h * 0.7, A(o), 0.95, 7);
			c.fillStyle = A(o);
			c.fillRect(w * 0.56, h * 0.7, 6, h * 0.25);
		},
		back: (c, w) => hoodBack(c, w, S(o)),
	}),
	overalls: (o) => ({
		fabric: 'cotton',
		sleeve: 'short',
		front: (c, w, h) => {
			collarBand(c, w, S(o));
			const d = A(o);
			c.save();
			c.beginPath();
			c.rect(w * 0.22, h * 0.38, w * 0.56, h * 0.62);
			c.clip();
			fabric(c, w, h, 'denim', d, d, 9);
			c.restore();
			stitch(c, [[w * 0.24, h * 0.4], [w * 0.76, h * 0.4], [w * 0.76, h], [w * 0.24, h], [w * 0.24, h * 0.4]], '#E8A65A', 0.9);
			for (const x of [w * 0.28, w * 0.72]) {
				c.fillStyle = shade(d, -0.1);
				c.fillRect(x - 8, 0, 16, h * 0.4);
				button(c, x, h * 0.42, '#C9CED6', 6);
			}
			c.strokeStyle = rgba('#000000', 0.3);
			c.lineWidth = 3;
			c.strokeRect(w * 0.38, h * 0.55, w * 0.24, h * 0.16);
		},
	}),
	sports: (o) => ({
		fabric: 'pique',
		sleeve: 'short',
		front: (c, w, h) => {
			collarBand(c, w, A(o));
			emblem(c, o.shirtLogo ?? 'number:7', w / 2, h * 0.52, w * 0.22, A(o));
			c.fillStyle = A(o);
			c.fillRect(0, 0, 10, h);
			c.fillRect(w - 10, 0, 10, h);
		},
		back: (c, w, h) => emblem(c, o.shirtLogo ?? 'number:7', w / 2, h * 0.5, w * 0.26, A(o)),
	}),
};

const PANTS: Record<string, {fabric: string; skinBelow?: number; front?: (o: Outfit) => Draw; side?: (o: Outfit) => Draw}> = {
	slacks: {fabric: 'cotton', front: (o) => (c, w, h) => {
		seam(c, w / 2, 14, w / 2, h, shade(o.pants, 0.25), 0.5, 2);
		c.fillStyle = shade(o.pants, -0.45);
		c.fillRect(0, 0, w, 12);
	}},
	jeans: {fabric: 'denim', front: (o) => (c, w, h) => {
		c.fillStyle = rgba('#FFFFFF', 0.12);
		c.beginPath();
		c.ellipse(w / 2, h * 0.55, w * 0.32, h * 0.14, 0, 0, Math.PI * 2);
		c.fill();
		stitch(c, [[0, 18], [w * 0.55, 18], [w * 0.75, 0]], '#E8A65A', 0.85);
		c.fillStyle = shade(o.pants, -0.35);
		c.fillRect(0, 0, w, 10);
	}, side: () => (c, w, h) => stitch(c, [[w / 2, 0], [w / 2, h]], '#E8A65A', 0.85)},
	ripped_jeans: {fabric: 'denim', front: (o) => (c, w, h) => {
		c.fillStyle = shade(o.skin, 0);
		c.beginPath();
		c.ellipse(w / 2, h * 0.56, w * 0.22, h * 0.05, 0, 0, Math.PI * 2);
		c.fill();
		c.strokeStyle = '#F2F2F2';
		c.lineWidth = 2;
		for (let x = w * 0.3; x < w * 0.7; x += 6) seam(c, x, h * 0.51, x + 2, h * 0.61, '#FFFFFF', 0.9, 2);
		stitch(c, [[0, 18], [w * 0.55, 18], [w * 0.75, 0]], '#E8A65A', 0.85);
	}, side: () => (c, w, h) => stitch(c, [[w / 2, 0], [w / 2, h]], '#E8A65A', 0.85)},
	cargo: {fabric: 'cotton', side: (o) => (c, w, h) => {
		c.fillStyle = shade(o.pants, -0.12);
		c.fillRect(w * 0.12, h * 0.42, w * 0.76, h * 0.22);
		c.fillStyle = shade(o.pants, -0.22);
		c.fillRect(w * 0.12, h * 0.42, w * 0.76, h * 0.06);
		button(c, w / 2, h * 0.45, shade(o.pants, -0.5), 4);
	}},
	sweatpants: {fabric: 'cotton', side: (o) => (c, w, h) => {
		c.fillStyle = shade(o.pants, 0.6);
		c.fillRect(w / 2 - 5, 0, 10, h);
	}, front: (o) => (c, w, h) => rib(c, 0, h - 16, w, 16, o.pants)},
	shorts: {fabric: 'cotton', skinBelow: 0.48},
	skirt: {fabric: 'cotton', skinBelow: 0.45, front: (o) => (c, w, h) => {
		for (let x = 6; x < w; x += 14) seam(c, x, 0, x, h * 0.45, shade(o.pants, -0.45), 0.5, 2);
	}},
	armor: {fabric: 'metal', front: () => (c, w, h) => {
		for (let y = h * 0.25; y < h; y += h * 0.25) seam(c, 4, y, w - 4, y, '#000000', 0.35, 4);
	}},
};

export const SHIRT_STYLES = Object.keys(GARMENTS);
export const PANTS_STYLES = Object.keys(PANTS);

/* ---------------- canvases -> cached materials ---------------- */
const matCache = new Map<string, THREE.Material[]>();
const canvasTex = (w: number, h: number, draw: Draw) => {
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	draw(c.getContext('2d')!, w, h);
	const t = new THREE.CanvasTexture(c);
	t.colorSpace = THREE.SRGBColorSpace;
	t.anisotropy = 4;
	return t;
};
const mat = (map: THREE.Texture, metal = false) =>
	new THREE.MeshStandardMaterial({map, color: '#FFFFFF', roughness: metal ? 0.35 : 0.62, metalness: metal ? 0.45 : 0});

const garmentOf = (o: Outfit) => (GARMENTS[o.shirtStyle ?? 'tee'] ?? GARMENTS.tee)(o);

/** BoxGeometry face order: +x, -x, +y, -y, +z (front), -z (back). */
export const torsoMaterials = (o: Outfit): THREE.Material[] => {
	const key = `torso|${o.shirtStyle}|${o.shirt}|${o.shirt2}|${o.shirtLogo}`;
	let m = matCache.get(key);
	if (!m) {
		const g = garmentOf(o);
		const seed = hash(key);
		const metal = g.fabric === 'metal';
		const base: Draw = (c, w, h) => fabric(c, w, h, g.fabric, S(o), A(o), seed);
		const front = canvasTex(256, 256, (c, w, h) => {
			base(c, w, h);
			g.front(c, w, h);
			shadeFace(c, w, h);
		});
		const back = canvasTex(256, 256, (c, w, h) => {
			base(c, w, h);
			if (g.back) g.back(c, w, h);
			else seam(c, w / 2, 0, w / 2, h, shade(S(o), -0.4), 0.25, 2);
			shadeFace(c, w, h, 1.2);
		});
		const side = canvasTex(128, 256, (c, w, h) => {
			base(c, w, h);
			seam(c, w / 2, 0, w / 2, h, shade(S(o), -0.4), 0.3, 2);
			shadeFace(c, w, h);
		});
		const top = canvasTex(128, 64, (c, w, h) => base(c, w, h));
		m = [mat(side, metal), mat(side, metal), mat(top, metal), mat(top, metal), mat(front, metal), mat(back, metal)];
		matCache.set(key, m);
	}
	return m;
};

/** Sleeve (upper arm box): long sleeves, short sleeves (skin below) or a cuff at the bottom. */
export const sleeveMaterials = (o: Outfit): THREE.Material[] => {
	const g = garmentOf(o);
	const short = g.sleeve === 'short';
	const key = `sleeve|${o.shirtStyle}|${o.shirt}|${o.shirt2}|${short ? o.skin : ''}`;
	let m = matCache.get(key);
	if (!m) {
		const seed = hash(key);
		const metal = g.fabric === 'metal';
		const sideTex = canvasTex(128, 160, (c, w, h) => {
			fabric(c, w, h, g.fabric === 'stripes' || g.fabric === 'plaid' ? g.fabric : g.fabric, S(o), A(o), seed);
			if (short) {
				c.fillStyle = o.skin;
				c.fillRect(0, h * 0.5, w, h * 0.5);
				c.fillStyle = shade(S(o), -0.2);
				c.fillRect(0, h * 0.46, w, 8);
			} else if (g.cuff) rib(c, 0, h - 18, w, 18, S(o));
			if (o.shirtStyle === 'sports' || o.shirtStyle === 'uniform') {
				c.fillStyle = A(o);
				c.fillRect(0, short ? h * 0.38 : h - 12, w, 8);
			}
			shadeFace(c, w, h, 0.8);
		});
		const top = canvasTex(64, 64, (c, w, h) => fabric(c, w, h, g.fabric, S(o), A(o), seed));
		const bottom = canvasTex(64, 64, (c, w, h) => {
			c.fillStyle = short ? o.skin : shade(S(o), -0.15);
			c.fillRect(0, 0, w, h);
		});
		m = [mat(sideTex, metal), mat(sideTex, metal), mat(top, metal), mat(bottom, metal), mat(sideTex, metal), mat(sideTex, metal)];
		matCache.set(key, m);
	}
	return m;
};

/** One leg: pants style with front detail, side seams/pockets, skin below for shorts / skirts. */
export const legMaterials = (o: Outfit): THREE.Material[] => {
	const style = PANTS[o.pantsStyle ?? 'slacks'] ?? PANTS.slacks;
	const key = `leg|${o.pantsStyle}|${o.pants}|${style.skinBelow ? o.skin : ''}|${o.pantsStyle === 'ripped_jeans' ? o.skin : ''}`;
	let m = matCache.get(key);
	if (!m) {
		const seed = hash(key);
		const metal = style.fabric === 'metal';
		const face = (detail?: (o: Outfit) => Draw) =>
			canvasTex(128, 256, (c, w, h) => {
				fabric(c, w, h, style.fabric, o.pants, shade(o.pants, -0.3), seed);
				detail?.(o)(c, w, h);
				if (style.skinBelow) {
					c.fillStyle = o.skin;
					c.fillRect(0, h * (1 - style.skinBelow), w, h * style.skinBelow);
					c.fillStyle = shade(o.pants, -0.25);
					c.fillRect(0, h * (1 - style.skinBelow) - 6, w, 6);
				}
				shadeFace(c, w, h, 0.9);
			});
		const front = face(style.front);
		const side = face(style.side);
		const back = face();
		const top = canvasTex(64, 64, (c, w, h) => fabric(c, w, h, style.fabric, o.pants, o.pants, seed));
		m = [mat(side, metal), mat(side, metal), mat(top, metal), mat(top, metal), mat(front, metal), mat(back, metal)];
		matCache.set(key, m);
	}
	return m;
};
