// Batch still renderer: bundles once, opens one Chrome (ANGLE) and renders many frames.
// usage: node stills.mjs <props.json> <outDir> <frame,frame,...> [scale]
import {bundle} from '@remotion/bundler';
import {openBrowser, renderStill, selectComposition} from '@remotion/renderer';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const [, , propsPath, outDir, framesCsv, scaleStr] = process.argv;
if (!propsPath || !outDir || !framesCsv) {
	console.error('usage: node stills.mjs <props.json> <outDir> <frame,frame,...> [scale]');
	process.exit(2);
}
const inputProps = JSON.parse(fs.readFileSync(propsPath, 'utf8'));
const frames = framesCsv.split(',').map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x));
const scale = Number(scaleStr ?? '0.5');
const chromiumOptions = {gl: 'angle'};
fs.mkdirSync(outDir, {recursive: true});

const serveUrl = await bundle({entryPoint: path.join(root, 'src', 'index.ts'), publicDir: path.join(root, 'public')});
const browser = await openBrowser('chrome', {chromiumOptions});
try {
	const composition = await selectComposition({serveUrl, id: 'Short', inputProps, puppeteerInstance: browser, chromiumOptions});
	for (const frame of frames) {
		const output = path.join(outDir, `f${String(frame).padStart(6, '0')}.png`);
		const t0 = Date.now();
		await renderStill({composition, serveUrl, output, frame, inputProps, scale, imageFormat: 'png', puppeteerInstance: browser, chromiumOptions});
		console.log(`still ${frame} -> ${output} (${Date.now() - t0} ms)`);
	}
} finally {
	await browser.close({silent: true});
}
