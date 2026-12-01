import {z} from 'zod';

/** Strict contract between scripts/03_plan_storyboard.py and the Remotion app. */

export const vec3 = z.tuple([z.number(), z.number(), z.number()]);

export const ENVIRONMENTS = [
	'town_square',
	'suburban_street',
	'water_tower',
	'school_hallway',
	'park_tree',
	'storm_sky',
	'bedroom',
	'classroom',
	'beach',
	'underwater',
	'forest',
	'cliff',
	'museum',
	'frozen_lake',
	'rooftop',
	'stage',
] as const;
export const LIGHTINGS = ['day', 'golden', 'night', 'storm'] as const;
export const CAMERA_PRESETS = [
	'wide_establishing',
	'low_angle_hero',
	'over_the_shoulder',
	'tight_face',
	'vertigo_top_down',
	'side_tracking',
	'medium_two',
	// scale shots: a worm's-eye view up at something huge, a bird's-eye view down on a whole place
	'worms_eye',
	'birds_eye',
] as const;
export const EXPRESSIONS = [
	'happy',
	'excited',
	'neutral',
	'sad',
	'shocked',
	'crying',
	'angry',
	'worried',
	'determined',
	'scared',
	'smug',
	'laughing',
	'love',
	'confused',
	'sleepy',
	'embarrassed',
	'furious',
	'surprised',
] as const;
export const SKY_EMOTIONS = ['smiling', 'worried', 'frowning', 'crying'] as const;
export const ANIMS = [
	'idle',
	'carry',
	'shovel',
	'trudge',
	'walk',
	'run',
	'float',
	'wave',
	'cheer',
	'sit',
	'talk',
	'sad',
	'reach',
	'hold_hands',
	'climb',
	'fall',
	'phone',
	'lie',
	'point',
	'laugh',
	// one-shot / action anims (timed from actor.animStart)
	'sneeze',
	'fly',
	'lift',
	'punch',
	'kick',
	'dodge',
	'roll',
	'trip',
	'grab',
	'throw',
	'cast',
	'land',
	'hit',
	'pushup',
	'block',
	'stance',
	'strike',
	'duck',
	'lunge',
	// interactions + acting
	'hug',
	'give',
	'receive',
	'high_five',
	'push',
	'whisper',
	'comfort',
	'nod',
	'listen',
	// pets (three/Pet.tsx): dog / cat / parrot body language
	'wag',
	'bark',
	'cower',
	'scratch',
	'guard',
	'sleep',
	'jump',
	// riding a bike (held prop 'bike')
	'ride',
	// sliding down a slope (a giant's arm, a slide, a roof) seated, leaning back, arms up; moves along its path
	'slide',
] as const;
export const FX_TYPES = [
	'orbs',
	'rain',
	'lightning',
	'sparkles',
	'confetti',
	'hearts',
	'shockwave',
	'burst',
	'smoke',
	'aura',
	'shake',
	'fire',
	'fireball',
	'ice',
	'zap',
	'beam',
	'portal',
	'explosion',
	'water_orb',
	'water_stream',
	'tsunami',
	'bubbles',
	'splash',
	'debris',
	'rays',
] as const;
export const HAND_FX = ['fire', 'ice', 'zap', 'glow'] as const;
export const PROP_TYPES = ['car', 'crib', 'curtains', 'jar', 'backpack', 'table', 'cake', 'boulder', 'stairs', 'door', 'bus', 'bike', 'ball',
	'books', 'dog', 'cat', 'pumpkin', 'gift', 'trophy', 'boat', 'tree', 'bench', 'sign'] as const;

export const characterSchema = z.object({
	id: z.string(),
	name: z.string(),
	skin: z.string().default('#F2D3B1'),
	shirt: z.string().default('#3E7CB1'),
	pants: z.string().default('#2E3440'),
	hair: z.string().default('#2B1B12'),
	hairStyle: z.enum(['short', 'long', 'spiky', 'bun', 'cap', 'hood', 'bald', 'ponytail', 'curly', 'mohawk']).default('short'),
	/** a pet instead of a person (three/Pet.tsx, src/assets/pets.json): species + breed preset + overrides */
	species: z.enum(['dog', 'cat', 'parrot']).optional(),
	/** a monster body instead of an R6 person (three/Nightmare.tsx): tall thin black humanoid, glowing eyes, wide grin */
	monster: z.enum(['nightmare']).optional(),
	breed: z.string().optional(),
	fur: z.string().optional(),
	fur2: z.string().optional(),
	fur3: z.string().optional(),
	eyes: z.string().optional(),
	ears: z.enum(['floppy', 'pointed']).optional(),
	pattern: z.string().optional(),
	size: z.number().optional(),
	tail: z.string().optional(),
	collar: z.string().optional(),
	accessory: z.string().optional(),
	scale: z.number().default(1),
	/** clothing assets (src/assets/wardrobe.json): textured garment styles + accent colour + chest print */
	shirt2: z.string().optional(),
	shirtStyle: z.string().default('tee'),
	shirtLogo: z.string().optional(),
	pantsStyle: z.string().default('slacks'),
	/** face drawing style (src/assets/faces.json styles) */
	face: z.string().default('classic'),
	accessories: z.array(z.string()).default([]),
	/** blink: blink-rate multiplier; idle: 'calm' | 'nervous' | 'lively' */
	personality: z.object({blink: z.number().optional(), idle: z.string().optional()}).partial().optional(),
});

export const tagSchema = z.object({
	text: z.string().optional(),
	from: z.number().optional(),
	to: z.number().optional(),
	color: z.string().default('#7CF9FF'),
	size: z.number().default(1),
});

export const actorSchema = z.object({
	id: z.string(),
	pos: vec3,
	to: vec3.optional(),
	rotY: z.number().default(0),
	anim: z.enum(ANIMS).default('idle'),
	/** a built-in expression (src/assets/faces.json) or one defined in storyboard.expressions */
	expression: z.string().default('neutral'),
	tag: tagSchema.optional(),
	prop: z.enum(['phone', 'treat', 'car', 'jar', 'backpack', 'cup', 'umbrella', 'pan', 'sword', 'spear', 'hammer', 'bow', 'shield', 'lantern', 'ball', 'bike', 'bell', 'piano', 'sleigh', 'present', 'letter', 'shovel', 'sack', 'none']).default('none'),
	/** the prop is only held between these absolute times (hand-offs between characters) */
	propFrom: z.number().optional(),
	propUntil: z.number().optional(),
	/** id of the character (or 'camera') this actor turns its head toward */
	lookAt: z.string().optional(),
	/** hand contact with another character: the arm(s) aim at a contact point on the partner and stop at its surface */
	/** hands on a partner (`to` + `point`) or on a fixed floor-relative world point (`at`: a giant's arm resting on the grass) */
	/** a statue / mannequin: completely frozen (no breathing, blinking, idle sway or anim cycle) */
	still: z.boolean().optional(),
	reach: z.object({to: z.string().optional(), at: vec3.optional(), point: z.enum(['mid', 'mid_high', 'give', 'shoulder', 'chest', 'back', 'arm']).default('arm'), hand: z.enum(['L', 'R', 'both']).default('both')}).optional(),
	/** expression changes at exact word times */
	exprTimeline: z.array(z.object({t: z.number(), e: z.string()})).optional(),
	/** the character is speaking (mouth animates) between these absolute times */
	talk: z.array(z.tuple([z.number(), z.number()])).optional(),
	/** a sequence of actions inside one shot: each entry switches the anim (and restarts its clock) at t */
	animTimeline: z.array(z.object({t: z.number(), anim: z.enum(ANIMS)})).optional(),
	/** absolute hit times (from "beatSfx"): a punch lands exactly on each one, alternating fists */
	beats: z.array(z.number()).optional(),
	/** extra accessories worn in this shot only (e.g. 'teeth' = shiny new dentures) */
	wear: z.array(z.string()).optional(),
	/** absolute time the current (one-shot) anim started; poses are timed from it */
	animStart: z.number().optional(),
	/** absolute-time motion (supersedes pos/to interpolation): ease 'inout' | 'in' (gravity) | 'out' | 'linear' */
	path: z.object({from: vec3, to: vec3, start: z.number(), end: z.number(), ease: z.string().default('inout')}).optional(),
	/** entrance: the actor appears at `appearAt` via a portal / poof (scales in) */
	appear: z.enum(['portal', 'poof', 'stretch', 'none']).default('none'),
	appearAt: z.number().optional(),
	/** the actor is gone from this time on (the other half of a transformation) */
	vanishAt: z.number().optional(),
	/** turns to stone from this time: a grey crust climbs from the feet to the head (2.4 s), then the pose locks */
	stoneAt: z.number().optional(),
	/** effect held in both hands (fire fists, ice hands, sparks) */
	handFx: z.enum(['fire', 'ice', 'zap', 'glow', 'none']).default('none'),
	frozen: z.boolean().default(false),
	scale: z.number().optional(),
	flip: z.boolean().default(false),
	/** background crowd member: its tag only shows in wide / top-down shots */
	extra: z.boolean().default(false),
});

export const cameraSchema = z.object({
	preset: z.enum(CAMERA_PRESETS),
	focus: vec3,
	target: vec3.optional(),
	yaw: z.number().default(0),
	zoom: z.number().default(1),
	seed: z.number().default(0),
	/** actor id the camera follows while it moves (focus tracks its interpolated position) */
	track: z.string().optional(),
	/** size of the framed subject (giants > 1): the camera backs off AND rises with it */
	size: z.number().default(1),
	/** over-the-shoulder: size of the character looked at (look up at a giant's face) */
	lookScale: z.number().optional(),
	/** a moving take: 'orbit' sweeps around the subject, 'push' dollies in through the shot */
	move: z.enum(['orbit', 'push', 'none']).optional(),
	/** an authored camera: exact position (`at`), look point (`aim`) and field of view; it creeps 12% toward the aim */
	at: vec3.optional(),
	aim: vec3.optional(),
	fov: z.number().optional(),
});

export const propSchema = z.object({
	type: z.enum(PROP_TYPES),
	pos: vec3,
	rotY: z.number().default(0),
	scale: z.number().default(1),
	/** fire on this prop from this absolute time */
	burnAt: z.number().optional(),
	/** cosy heat: a fire-glow, a flickering flame tail and rising steam (a Fire Town dog) */
	warm: z.boolean().optional(),
});

export const fxSchema = z.object({
	type: z.enum(FX_TYPES),
	from: vec3.optional(),
	to: vec3.optional(),
	start: z.number().optional(),
	end: z.number().optional(),
	color: z.string().optional(),
	/** debris: 'stone' (irregular grey chunks + grey dust: walls, dams, rock) or 'wood' (planks) */
	material: z.enum(['stone', 'wood']).optional(),
	/** splash: also float broken planks (a bridge falling into water); off by default */
	planks: z.boolean().optional(),
});

export const uiSchema = z.discriminatedUnion('type', [
	z.object({
		type: z.literal('badge'),
		text: z.string(),
		start: z.number(),
		end: z.number(),
		color: z.string().default('#FFD23F'),
	}),
	z.object({
		type: z.literal('bubble'),
		text: z.string(),
		actor: z.string(),
		start: z.number(),
		end: z.number(),
	}),
	z.object({
		type: z.literal('phone'),
		mode: z.enum(['incoming', 'ignored', 'sms']),
		name: z.string(),
		text: z.string().default(''),
		start: z.number(),
		end: z.number(),
	}),
]);

export const shotSchema = z.object({
	id: z.string(),
	start: z.number(),
	end: z.number(),
	act: z.number().int().min(1).max(5),
	/** a built-in set (ENVIRONMENTS) or the name of a story-defined set in storyboard.sets */
	env: z.string(),
	/** walkable floor height + interior flag (resolved by the planner for custom sets) */
	floor: z.number().optional(),
	interior: z.boolean().optional(),
	lighting: z.enum(LIGHTINGS),
	sky: z.object({
		body: z.enum(['sun', 'moon', 'none']),
		emotion: z.enum(SKY_EMOTIONS),
	}),
	camera: cameraSchema,
	actors: z.array(actorSchema),
	fx: z.array(fxSchema).default([]),
	props: z.array(propSchema).default([]),
	ui: z.array(uiSchema).default([]),
	text: z.string().default(''),
	/** how this shot begins (see three/transitions.ts) */
	transition: z.enum(['cut', 'pan', 'whip', 'zoom', 'dip_black', 'dip_white', 'sky', 'floor', 'pass']).default('cut'),
	/** themed set dressing layered on any set */
	decor: z.enum(['none', 'halloween', 'winter', 'party', 'spooky']).default('none'),
	/** background-life density 0..1 (0 for lonely / intimate moments) */
	life: z.number().default(1),
	/** a dramatic moment (three/drama.ts): kind + the absolute time of the dramatic beat */
	drama: z.object({kind: z.enum(['impact', 'shock', 'reveal', 'loss', 'chase']), at: z.number(), level: z.number().default(1), flashColor: z.string().optional(),
		/** world speed through the hit (0.35 = slow motion); camera, sound and captions keep real time */
		slowmo: z.number().optional()}).optional(),
});

export const wordSchema = z.object({
	text: z.string(),
	start: z.number(),
	end: z.number(),
	emph: z.boolean().default(false),
});

export const captionSchema = z.object({
	start: z.number(),
	end: z.number(),
	words: z.array(wordSchema),
});

export const storyboardSchema = z.object({
	meta: z.object({
		title: z.string(),
		fps: z.number(),
		width: z.number(),
		height: z.number(),
		durationSec: z.number(),
		durationInFrames: z.number().int(),
	}),
	audio: z.object({
		dir: z.string(),
		voice: z.string(),
		voiceVolume: z.number().default(1),
		bgm: z.array(
			z.object({
				file: z.string(),
				start: z.number(),
				end: z.number(),
				volume: z.number(),
			}),
		),
		/** full-length pre-mixed music bed (built by scripts/04_prepare_assets.py from `bgm` sections) */
		bed: z.object({file: z.string(), volume: z.number().default(1)}).optional(),
		duckedVolume: z.number(),
		openVolume: z.number(),
		speech: z.array(z.tuple([z.number(), z.number()])),
		sfx: z.array(z.object({file: z.string(), t: z.number(), volume: z.number()})),
	}),
	captionStyle: z.object({
		topPct: z.number(),
		fontSize: z.number(),
		maxWidthPct: z.number(),
	}),
	characters: z.array(characterSchema),
	captions: z.array(captionSchema),
	shots: z.array(shotSchema).min(1),
	/** story-defined sets built with the scene kit (three/CustomSet.tsx) */
	sets: z.record(z.string(), z.any()).default({}),
	/** story-defined reusable expressions (face-rig parameters, optional "base" expression) */
	expressions: z.record(z.string(), z.any()).default({}),
	/** thumbnail mode (scripts/07_thumbnail.py): no captions / UI, camera punch-in, punchier grade */
	thumbnail: z.object({punch: z.number().default(1.12), grade: z.number().default(1), aim: z.string().optional(), dist: z.number().default(7.2)}).optional(),
});

export type Vec3 = z.infer<typeof vec3>;
export type Character = z.infer<typeof characterSchema>;
export type Actor = z.infer<typeof actorSchema>;
export type CameraSpec = z.infer<typeof cameraSchema>;
export type Fx = z.infer<typeof fxSchema>;
export type SceneProp = z.infer<typeof propSchema>;
export type UiCue = z.infer<typeof uiSchema>;
export type Shot = z.infer<typeof shotSchema>;
export type Word = z.infer<typeof wordSchema>;
export type Caption = z.infer<typeof captionSchema>;
export type Storyboard = z.infer<typeof storyboardSchema>;
export type Expression = (typeof EXPRESSIONS)[number];
export type SkyEmotion = (typeof SKY_EMOTIONS)[number];
export type Lighting = (typeof LIGHTINGS)[number];
export type EnvName = (typeof ENVIRONMENTS)[number];
export type Anim = (typeof ANIMS)[number];

/** Deterministic seeded PRNG (mulberry32). Never use Math.random(). */
export const seeded = (seed: number) => {
	let a = (seed * 2654435761) >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
};
