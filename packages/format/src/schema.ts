/**
 * Validation for project files.
 *
 * A .twz is UNTRUSTED INPUT. With no backend, it is essentially the whole attack
 * surface: someone can hand a student a project file, and the app will open it.
 * The threats are not exotic --
 *
 *   - a weave declared 2^31 wide, so we try to allocate 2 GB and die
 *   - a colour repeat of ten million entries
 *   - a "colour" that is actually SVG markup (see the SVG export escaping)
 *   - deeply nested JSON that stalls the parser
 *
 * -- and every one of them is stopped by refusing to construct anything from the
 * file until its numbers are inside bounds we chose. Nothing here trusts a field.
 */
import { MAX_REPEAT } from '@textile/engine';
import { z } from 'zod';

/** Generous for real work, far below anything that could exhaust memory. */
export const LIMITS = {
  maxRepeat: MAX_REPEAT, // 4096
  maxColorRepeat: 4096,
  maxYarns: 512,
  maxNameLength: 200,
  maxShafts: 64,
  /** Refuse a document.json bigger than this once decompressed: a zip bomb guard. */
  maxJsonBytes: 32 * 1024 * 1024,
  maxAssets: 64,
  /** A single texture, base64-encoded. 4 MB of base64 is ~3 MB of image: plenty. */
  maxAssetChars: 4 * 1024 * 1024,
} as const;

/**
 * A stored image, and the most dangerous field in the whole file.
 *
 * ONLY raster data URIs, and ONLY png/jpeg/webp. Not SVG -- an SVG data URI can
 * carry script and external references, and this string is handed to the browser
 * to decode. Not http(s) -- a project must not be able to make the app fetch
 * from an arbitrary URL when someone opens it. The renderer re-decodes through
 * createImageBitmap regardless, but the format is the first gate.
 */
const dataUri = z
  .string()
  .max(LIMITS.maxAssetChars)
  .regex(
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/,
    'a texture must be a base64 PNG, JPEG or WebP data URI',
  );

const asset = z.object({
  id: z.string().min(1).max(64),
  name: z.string().max(LIMITS.maxNameLength),
  dataUri,
});

const hexColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'a colour must be a hex value like #a1b2c3');

const yarnCount = z.object({
  system: z.enum(['Ne', 'Tex', 'Denier', 'Nm']),
  value: z.number().positive().finite().max(10_000),
  ply: z.number().int().positive().max(64).optional(),
});

const yarn = z.object({
  id: z.string().min(1).max(64),
  name: z.string().max(LIMITS.maxNameLength),
  color: hexColor,
  count: yarnCount,
  material: z.string().max(64),
  twist: z.object({
    direction: z.enum(['S', 'Z']),
    tpi: z.number().min(0).max(200),
  }),
  opacity: z.number().min(0).max(1),
  sheen: z.number().min(0).max(1),
  roughness: z.number().min(0).max(1),
  flatten: z.number().min(1).max(4),
  diameterMm: z.number().positive().max(50).optional(),
  textureId: z.string().max(64).optional(),
  textureScale: z.number().positive().max(1000).optional(),
  // Unknown yarn properties are PRESERVED, not stripped: a file written by a
  // newer version must survive a round-trip through an older one.
  meta: z.record(z.unknown()).optional(),
});

const transformOp: z.ZodType<unknown> = z.object({ op: z.string().max(32) }).passthrough();

/**
 * The weave spec is recursive (derived/resize wrap a base), so it needs a lazy
 * schema -- and a DEPTH LIMIT, because a file could otherwise nest a thousand
 * `derived` wrappers and blow the stack on compile.
 */
const MAX_SPEC_DEPTH = 16;

const weaveSpec: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.object({
      kind: z.literal('matrix'),
      rows: z
        .array(z.string().regex(/^[01]+$/).max(LIMITS.maxRepeat))
        .min(1)
        .max(LIMITS.maxRepeat),
    }),
    z.object({
      kind: z.literal('draft'),
      shafts: z.number().int().min(2).max(LIMITS.maxShafts),
      treadles: z.number().int().min(1).max(LIMITS.maxShafts),
      threading: z.array(z.number().int().min(0).max(LIMITS.maxShafts)).max(LIMITS.maxRepeat),
      tieUp: z.array(z.string().regex(/^[01]*$/).max(LIMITS.maxShafts)).max(LIMITS.maxShafts),
      treadling: z.array(z.number().int().min(0).max(LIMITS.maxShafts)).max(LIMITS.maxRepeat),
    }),
    z.object({ kind: z.literal('plain') }),
    z.object({
      kind: z.literal('twill'),
      up: z.array(z.number().int().min(1).max(64)).min(1).max(32),
      down: z.array(z.number().int().min(1).max(64)).min(1).max(32),
      step: z.number().int().min(-64).max(64).optional(),
      dir: z.enum(['S', 'Z']).optional(),
    }),
    z.object({
      kind: z.literal('satin'),
      harness: z.number().int().min(4).max(64),
      move: z.number().int().min(1).max(64).optional(),
      points: z.array(z.number().int().min(0).max(64)).max(64).optional(),
      face: z.enum(['warp', 'weft']).optional(),
    }),
    z.object({
      kind: z.literal('basket'),
      warpGroup: z.number().int().min(1).max(64),
      weftGroup: z.number().int().min(1).max(64),
    }),
    z.object({
      kind: z.literal('rib'),
      axis: z.enum(['warp', 'weft']),
      group: z.number().int().min(1).max(64),
    }),
    z.object({ kind: z.literal('waffle'), harness: z.number().int().min(3).max(32) }),
    z.object({
      kind: z.literal('derived'),
      base: weaveSpec,
      ops: z.array(transformOp).max(32),
    }),
    z.object({
      kind: z.literal('resize'),
      base: weaveSpec,
      width: z.number().int().min(1).max(LIMITS.maxRepeat),
      height: z.number().int().min(1).max(LIMITS.maxRepeat),
    }),
  ]),
);

const colorRepeat = z.object({
  yarns: z.array(z.string().max(64)).max(LIMITS.maxColorRepeat),
});

const fabric = z.object({
  weave: weaveSpec,
  warp: z.object({
    repeat: colorRepeat,
    epi: z.number().positive().max(2000),
  }),
  weft: z.object({
    repeat: colorRepeat,
    ppi: z.number().positive().max(2000),
  }),
  yarns: z.record(yarn),
  ground: z.object({ color: hexColor, alpha: z.number().min(0).max(1) }),
  assets: z.record(asset).refine((a) => Object.keys(a).length <= LIMITS.maxAssets, {
    message: `a project may hold at most ${LIMITS.maxAssets} textures`,
  }).optional(),
});

export const documentSchema = z.object({
  schemaVersion: z.number().int().min(1).max(1000),
  id: z.string().max(128),
  meta: z.object({
    name: z.string().max(LIMITS.maxNameLength),
    author: z.string().max(LIMITS.maxNameLength).optional(),
    created: z.string().max(64),
    modified: z.string().max(64),
  }),
  fabric,
});

export class InvalidDocumentError extends Error {
  constructor(
    message: string,
    readonly issues?: string[],
  ) {
    super(message);
  }
}

/** Depth of nested derived/resize wrappers. Guards against a stack-blowing file. */
function specDepth(spec: unknown, depth = 0): number {
  if (depth > MAX_SPEC_DEPTH) return depth;
  if (typeof spec !== 'object' || spec === null) return depth;
  const base = (spec as { base?: unknown }).base;
  return base ? specDepth(base, depth + 1) : depth;
}

export function validateDocument(input: unknown): z.infer<typeof documentSchema> {
  const parsed = documentSchema.safeParse(input);
  if (!parsed.success) {
    throw new InvalidDocumentError(
      'This file is not a valid project.',
      parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    );
  }

  if (specDepth(parsed.data.fabric.weave) > MAX_SPEC_DEPTH) {
    throw new InvalidDocumentError('This file nests weaves too deeply to open safely.');
  }

  // A matrix must be rectangular. zod can check each row's shape but not that
  // they agree with each other.
  const weave = parsed.data.fabric.weave as { kind: string; rows?: string[] };
  if (weave.kind === 'matrix' && weave.rows) {
    const width = weave.rows[0]?.length ?? 0;
    if (weave.rows.some((r) => r.length !== width)) {
      throw new InvalidDocumentError('The weave in this file has rows of different lengths.');
    }
  }

  return parsed.data;
}
