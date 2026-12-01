import * as THREE from 'three';
import {shade} from './clothing';

/**
 * Tileable environment surface textures (Canvas2D, deterministic, cached): the Roblox-style material
 * look of grass, brick, planks, shingles, cobble… tinted by the element colour. Used by Box
 * (`texture`), Ground, houses, buildings and the scene kit (CustomSet `texture` / ground types).
 * The list is mirrored in src/assets/wardrobe.json -> surfaces.list.
 */

type Ctx = CanvasRenderingContext2D;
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
const rgba = (c: string, a: number) => {
	const col = new THREE.Color(c);
	return `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},${a})`;
};
const speckle = (ctx: Ctx, S: number, c: string, n: number, a: number, size: number, seed: number) => {
	const r = rng(seed);
	for (let i = 0; i < n; i++) {
		ctx.fillStyle = rgba(r() < 0.5 ? shade(c, -0.3) : shade(c, 0.25), a * (0.4 + r() * 0.6));
		const s = size * (0.5 + r());
		ctx.fillRect(r() * S, r() * S, s, s);
	}
};
const blocks = (ctx: Ctx, S: number, c: string, rows: number, cols: number, mortar: string, seed: number, offset = 0.5, gap = 3, vary = 0.12) => {
	const r = rng(seed);
	ctx.fillStyle = mortar;
	ctx.fillRect(0, 0, S, S);
	const bh = S / rows;
	const bw = S / cols;
	for (let j = 0; j < rows; j++) {
		const off = (j % 2) * offset * bw;
		for (let i = -1; i <= cols; i++) {
			const x = i * bw + off;
			ctx.fillStyle = shade(c, (r() - 0.5) * 2 * vary);
			ctx.fillRect(x + gap / 2, j * bh + gap / 2, bw - gap, bh - gap);
			ctx.fillStyle = 'rgba(255,255,255,0.08)';
			ctx.fillRect(x + gap / 2, j * bh + gap / 2, bw - gap, 3);
			ctx.fillStyle = 'rgba(0,0,0,0.12)';
			ctx.fillRect(x + gap / 2, j * bh + bh - gap / 2 - 3, bw - gap, 3);
		}
	}
};

const DRAW: Record<string, (ctx: Ctx, S: number, c: string, seed: number) => void> = {
	lava: (ctx, S, c, seed) => {
		// molten lava: white-hot / orange glow underneath, dark cooling crust plates (jittered cells, wrapped so
		// the tile repeats seamlessly) with glowing cracks between them
		const g = ctx.createLinearGradient(0, 0, S, S);
		g.addColorStop(0, '#FFD25A');
		g.addColorStop(0.5, c);
		g.addColorStop(1, '#FF9A2E');
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, S, S);
		const r = rng(seed);
		for (let i = 0; i < 18; i++) {
			const x = r() * S;
			const y = r() * S;
			const rad = 10 + r() * 26;
			const hg = ctx.createRadialGradient(x, y, 0, x, y, rad);
			hg.addColorStop(0, 'rgba(255,240,170,0.85)');
			hg.addColorStop(1, 'rgba(255,200,80,0)');
			ctx.fillStyle = hg;
			ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
		}
		const N = 5;
		const cell = S / N;
		for (let gy = 0; gy < N; gy++)
			for (let gx = 0; gx < N; gx++) {
				const cx = (gx + 0.5 + (r() - 0.5) * 0.4) * cell;
				const cy = (gy + 0.5 + (r() - 0.5) * 0.4) * cell;
				const pts: [number, number][] = [];
				const m = 7;
				const rot = r() * 6.28;
				for (let k = 0; k < m; k++) {
					const a = rot + (k / m) * Math.PI * 2;
					const rr = cell * (0.26 + r() * 0.12); // smaller plates: more glowing cracks
					pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
				}
				const tone = r();
				for (const ox of [-S, 0, S])
					for (const oy of [-S, 0, S]) {
						ctx.beginPath();
						pts.forEach(([px, py], k) => (k ? ctx.lineTo(cx + ox + px, cy + oy + py) : ctx.moveTo(cx + ox + px, cy + oy + py)));
						ctx.closePath();
						ctx.fillStyle = tone < 0.5 ? '#2B1510' : tone < 0.85 ? '#3D1E14' : '#5A2A16';
						ctx.fill();
						ctx.strokeStyle = 'rgba(255,110,30,0.55)'; // the hot edge of each plate
						ctx.lineWidth = 2;
						ctx.stroke();
					}
			}
		speckle(ctx, S, '#3A1A12', 500, 0.3, 1.6, seed + 3);
	},
	basalt: (ctx, S, c, seed) => {
		// volcanic rock: dark rough stone, ash streaks, glowing orange lava veins
		ctx.fillStyle = c;
		ctx.fillRect(0, 0, S, S);
		const r = rng(seed);
		for (let i = 0; i < 40; i++) {
			ctx.fillStyle = rgba(r() < 0.5 ? shade(c, -0.18) : shade(c, 0.12), 0.4);
			ctx.beginPath();
			ctx.ellipse(r() * S, r() * S, 10 + r() * 26, 6 + r() * 14, r() * 3, 0, Math.PI * 2);
			ctx.fill();
		}
		speckle(ctx, S, c, 1400, 0.35, 2, seed + 1);
		for (let v = 0; v < 5; v++) {
			let x = r() * S;
			let y = r() * S * 0.3;
			ctx.lineCap = 'round';
			for (let k = 0; k < 9; k++) {
				const nx = x + (r() - 0.5) * 40;
				const ny = y + 14 + r() * 22;
				ctx.strokeStyle = 'rgba(255,120,30,0.85)';
				ctx.lineWidth = 2.2;
				ctx.beginPath();
				ctx.moveTo(x, y);
				ctx.lineTo(nx, ny);
				ctx.stroke();
				ctx.strokeStyle = 'rgba(255,200,80,0.5)';
				ctx.lineWidth = 0.8;
				ctx.stroke();
				x = nx;
				y = ny;
			}
		}
	},
	ground: (ctx, S, c, seed) => {
		ctx.fillStyle = c;
		ctx.fillRect(0, 0, S, S);
		const r = rng(seed);
		for (let i = 0; i < 26; i++) {
			ctx.fillStyle = rgba(r() < 0.5 ? shade(c, -0.12) : shade(c, 0.1), 0.35);
			ctx.beginPath();
			ctx.ellipse(r() * S, r() * S, 12 + r() * 30, 8 + r() * 20, r() * 3, 0, Math.PI * 2);
			ctx.fill();
		}
		speckle(ctx, S, c, 900, 0.25, 2, seed + 1);
	},
	grass: (ctx, S, c, seed) => {
		DRAW.ground(ctx, S, c, seed);
		const r = rng(seed + 3);
		ctx.lineWidth = 2;
		for (let i = 0; i < 700; i++) {
			const x = r() * S;
			const y = r() * S;
			ctx.strokeStyle = rgba(r() < 0.5 ? shade(c, 0.22) : shade(c, -0.25), 0.55);
			ctx.beginPath();
			ctx.moveTo(x, y);
			ctx.lineTo(x + (r() - 0.5) * 4, y - 4 - r() * 6);
			ctx.stroke();
		}
	},
	dirt: (ctx, S, c, seed) => {
		DRAW.ground(ctx, S, c, seed);
		const r = rng(seed + 5);
		for (let i = 0; i < 60; i++) {
			ctx.fillStyle = rgba(shade(c, r() < 0.5 ? -0.3 : 0.25), 0.7);
			ctx.beginPath();
			ctx.ellipse(r() * S, r() * S, 2 + r() * 4, 2 + r() * 3, 0, 0, Math.PI * 2);
			ctx.fill();
		}
	},
	sand: (ctx, S, c, seed) => {
		ctx.fillStyle = c;
		ctx.fillRect(0, 0, S, S);
		ctx.strokeStyle = rgba(shade(c, -0.12), 0.35);
		ctx.lineWidth = 2;
		for (let y = 10; y < S; y += 22) {
			ctx.beginPath();
			for (let x = 0; x <= S; x += 8) ctx.lineTo(x, y + Math.sin((x / S) * Math.PI * 4 + y) * 4);
			ctx.stroke();
		}
		speckle(ctx, S, c, 1600, 0.3, 1.5, seed);
	},
	snow: (ctx, S, c, seed) => {
		ctx.fillStyle = c;
		ctx.fillRect(0, 0, S, S);
		speckle(ctx, S, '#BFD8F0', 500, 0.25, 2, seed);
		const r = rng(seed + 2);
		for (let i = 0; i < 12; i++) {
			ctx.fillStyle = 'rgba(160,190,230,0.15)';
			ctx.beginPath();
			ctx.ellipse(r() * S, r() * S, 20 + r() * 30, 8 + r() * 10, 0, 0, Math.PI * 2);
			ctx.fill();
		}
	},
	asphalt: (ctx, S, c, seed) => {
		ctx.fillStyle = c;
		ctx.fillRect(0, 0, S, S);
		speckle(ctx, S, c, 3000, 0.45, 1.6, seed);
		const r = rng(seed + 9);
		ctx.strokeStyle = rgba(shade(c, -0.4), 0.5);
		ctx.lineWidth = 1.5;
		for (let i = 0; i < 3; i++) {
			ctx.beginPath();
			let x = r() * S;
			let y = r() * S;
			ctx.moveTo(x, y);
			for (let k = 0; k < 6; k++) ctx.lineTo((x += (r() - 0.5) * 30), (y += (r() - 0.5) * 30));
			ctx.stroke();
		}
	},
	concrete: (ctx, S, c, seed) => {
		ctx.fillStyle = c;
		ctx.fillRect(0, 0, S, S);
		speckle(ctx, S, c, 1400, 0.25, 1.5, seed);
		ctx.fillStyle = rgba(shade(c, -0.35), 0.6);
		ctx.fillRect(0, 0, S, 3);
		ctx.fillRect(0, 0, 3, S);
	},
	cobble: (ctx, S, c, seed) => {
		ctx.fillStyle = shade(c, -0.4);
		ctx.fillRect(0, 0, S, S);
		const r = rng(seed);
		const n = 8;
		for (let j = 0; j < n; j++)
			for (let i = 0; i < n; i++) {
				const x = (i + 0.5 + (j % 2) * 0.5) * (S / n);
				const y = (j + 0.5) * (S / n);
				ctx.fillStyle = shade(c, (r() - 0.5) * 0.3);
				ctx.beginPath();
				ctx.ellipse(x % S, y, S / n / 2 - 2 - r() * 2, S / n / 2 - 3 - r() * 2, r(), 0, Math.PI * 2);
				ctx.fill();
				ctx.fillStyle = 'rgba(255,255,255,0.1)';
				ctx.beginPath();
				ctx.ellipse((x % S) - 3, y - 4, S / n / 4, S / n / 6, 0, 0, Math.PI * 2);
				ctx.fill();
			}
	},
	brick: (ctx, S, c, seed) => blocks(ctx, S, c, 8, 4, shade(c, 0.45), seed, 0.5, 4, 0.14),
	stone: (ctx, S, c, seed) => {
		blocks(ctx, S, c, 4, 3, shade(c, -0.35), seed, 0.35, 5, 0.12);
		speckle(ctx, S, c, 700, 0.25, 2, seed + 1);
	},
	tiles: (ctx, S, c, seed) => {
		blocks(ctx, S, c, 4, 4, shade(c, -0.18), seed, 0, 4, 0.05);
	},
	planks: (ctx, S, c, seed) => {
		const r = rng(seed);
		const n = 6;
		for (let j = 0; j < n; j++) {
			const y = (j * S) / n;
			const col = shade(c, (r() - 0.5) * 0.18);
			ctx.fillStyle = col;
			ctx.fillRect(0, y, S, S / n);
			ctx.strokeStyle = rgba(shade(col, -0.25), 0.5);
			ctx.lineWidth = 1;
			for (let k = 0; k < 5; k++) {
				ctx.beginPath();
				const yy = y + 4 + r() * (S / n - 8);
				for (let x = 0; x <= S; x += 16) ctx.lineTo(x, yy + Math.sin(x / 30 + k) * 2);
				ctx.stroke();
			}
			ctx.fillStyle = rgba(shade(c, -0.5), 0.8);
			ctx.fillRect(0, y, S, 3);
			const cut = r() * S;
			ctx.fillRect(cut, y, 3, S / n);
			ctx.fillStyle = 'rgba(40,30,20,0.6)';
			ctx.fillRect(cut + 8, y + 8, 3, 3);
			ctx.fillRect(cut - 11, y + S / n - 11, 3, 3);
		}
	},
	wood: (ctx, S, c, seed) => {
		ctx.fillStyle = c;
		ctx.fillRect(0, 0, S, S);
		const r = rng(seed);
		ctx.strokeStyle = rgba(shade(c, -0.3), 0.45);
		ctx.lineWidth = 1.5;
		for (let k = 0; k < 26; k++) {
			ctx.beginPath();
			const y0 = r() * S;
			for (let x = 0; x <= S; x += 10) ctx.lineTo(x, y0 + Math.sin(x / 40 + k) * 5);
			ctx.stroke();
		}
	},
	shingles: (ctx, S, c, seed) => {
		const r = rng(seed);
		const rows = 8;
		const cols = 6;
		const bh = S / rows;
		const bw = S / cols;
		ctx.fillStyle = shade(c, -0.35);
		ctx.fillRect(0, 0, S, S);
		for (let j = 0; j < rows; j++)
			for (let i = -1; i <= cols; i++) {
				const x = i * bw + (j % 2) * bw * 0.5;
				ctx.fillStyle = shade(c, (r() - 0.5) * 0.2);
				ctx.beginPath();
				ctx.roundRect(x + 1, j * bh + 1, bw - 2, bh - 1, [0, 0, 6, 6]);
				ctx.fill();
				ctx.fillStyle = 'rgba(0,0,0,0.18)';
				ctx.fillRect(x + 1, j * bh + bh - 4, bw - 2, 3);
			}
	},
	siding: (ctx, S, c, seed) => {
		const n = 10;
		for (let j = 0; j < n; j++) {
			const y = (j * S) / n;
			const g = ctx.createLinearGradient(0, y, 0, y + S / n);
			g.addColorStop(0, shade(c, 0.08));
			g.addColorStop(1, shade(c, -0.12));
			ctx.fillStyle = g;
			ctx.fillRect(0, y, S, S / n);
			ctx.fillStyle = rgba(shade(c, -0.45), 0.6);
			ctx.fillRect(0, y + S / n - 2, S, 2);
		}
		speckle(ctx, S, c, 400, 0.12, 1.5, seed);
	},
	plaster: (ctx, S, c, seed) => {
		ctx.fillStyle = c;
		ctx.fillRect(0, 0, S, S);
		const r = rng(seed);
		for (let i = 0; i < 40; i++) {
			ctx.fillStyle = rgba(r() < 0.5 ? shade(c, -0.05) : shade(c, 0.05), 0.22);
			ctx.beginPath();
			ctx.ellipse(r() * S, r() * S, 10 + r() * 30, 10 + r() * 30, 0, 0, Math.PI * 2);
			ctx.fill();
		}
		speckle(ctx, S, c, 600, 0.12, 1.5, seed + 1);
	},
	metal: (ctx, S, c, seed) => {
		ctx.fillStyle = c;
		ctx.fillRect(0, 0, S, S);
		ctx.strokeStyle = 'rgba(255,255,255,0.07)';
		for (let y = 0; y < S; y += 2) {
			ctx.beginPath();
			ctx.moveTo(0, y);
			ctx.lineTo(S, y);
			ctx.stroke();
		}
		ctx.fillStyle = rgba(shade(c, -0.45), 0.7);
		ctx.fillRect(0, 0, S, 3);
		ctx.fillRect(0, 0, 3, S);
		ctx.fillStyle = rgba(shade(c, 0.4), 0.9);
		for (const [x, y] of [[12, 12], [S - 12, 12], [12, S - 12], [S - 12, S - 12]]) {
			ctx.beginPath();
			ctx.arc(x, y, 4, 0, Math.PI * 2);
			ctx.fill();
		}
		speckle(ctx, S, c, 200, 0.1, 2, seed);
	},
	carpet: (ctx, S, c, seed) => {
		ctx.fillStyle = c;
		ctx.fillRect(0, 0, S, S);
		speckle(ctx, S, c, 5000, 0.25, 1.2, seed);
	},
	water: (ctx, S, c, seed) => {
		ctx.fillStyle = c;
		ctx.fillRect(0, 0, S, S);
		const r = rng(seed);
		ctx.strokeStyle = 'rgba(255,255,255,0.25)';
		ctx.lineWidth = 2;
		for (let i = 0; i < 30; i++) {
			const x = r() * S;
			const y = r() * S;
			ctx.beginPath();
			ctx.arc(x, y, 6 + r() * 10, Math.PI * 1.1, Math.PI * 1.9);
			ctx.stroke();
		}
	},
};
export const SURFACES = Object.keys(DRAW).filter((k) => k !== 'ground');

const base = new Map<string, HTMLCanvasElement>();
const texCache = new Map<string, THREE.CanvasTexture>();

/** A tiling surface texture; `rx`/`ry` = how many tiles across the face (rounded for caching). */
export const surfaceTexture = (kind: string, color: string, rx = 1, ry = 1): THREE.CanvasTexture | null => {
	const draw = DRAW[kind];
	if (!draw) return null;
	const qx = Math.max(1, Math.round(rx * 2) / 2);
	const qy = Math.max(1, Math.round(ry * 2) / 2);
	const key = `${kind}|${color}|${qx}|${qy}`;
	let t = texCache.get(key);
	if (!t) {
		const bk = `${kind}|${color}`;
		let c = base.get(bk);
		if (!c) {
			c = document.createElement('canvas');
			c.width = 256;
			c.height = 256;
			let h = 0;
			for (const ch of bk) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
			draw(c.getContext('2d')!, 256, color, h);
			base.set(bk, c);
		}
		t = new THREE.CanvasTexture(c);
		t.colorSpace = THREE.SRGBColorSpace;
		t.wrapS = t.wrapT = THREE.RepeatWrapping;
		t.repeat.set(qx, qy);
		t.anisotropy = 8;
		texCache.set(key, t);
	}
	return t;
};

/** Default world size of one tile per surface (metres-ish). */
export const TILE: Record<string, number> = {
	lava: 5, basalt: 4, brick: 2.2, stone: 3, tiles: 2, planks: 2.4, wood: 3, shingles: 2.2, siding: 2.4, cobble: 2.4, concrete: 3,
	plaster: 4, metal: 2, grass: 5, dirt: 5, sand: 5, snow: 6, asphalt: 5, carpet: 3, water: 6, ground: 6,
};
