import type { YarnCount } from '../yarn/count.js';
import type { WeaveSpec } from '../weave/generators.js';

export type YarnId = string;
export type AssetId = string;

export interface Yarn {
  id: YarnId;
  name: string;
  /** sRGB hex, '#rrggbb'. */
  color: string;
  count: YarnCount;
  material: string;
  twist: { direction: 'S' | 'Z'; tpi: number };
  opacity: number; // 0..1
  sheen: number; // 0..1 -> specular strength
  roughness: number; // 0..1 -> highlight spread and fibre noise
  /**
   * Width / thickness of the yarn's cross-section.
   *
   * A yarn in cloth is not a cylinder. The tension of the weave squashes it
   * into an ellipse: it spreads sideways and flattens vertically. This is why
   * real fabric has no holes in it -- perfectly round yarns at a realistic set
   * could never touch, and the cloth would render as basketry. 1.0 is a round
   * monofilament; a spun cotton in a firm cloth is nearer 1.3.
   */
  flatten: number;
  /** Explicit override; otherwise derived from count + material. */
  diameterMm?: number;
  /**
   * An image mapped along the yarn: a slub, a melange, a printed thread. Points
   * at an entry in the document's asset table rather than holding the image, so
   * a texture shared by twenty yarns is stored once.
   */
  textureId?: AssetId;
  /** How many times the texture image repeats along one thread. */
  textureScale?: number;
  /** Every future yarn property lands here first, then gets promoted. */
  meta?: Record<string, unknown>;
}

/**
 * A stored image, as a data URI (`data:image/png;base64,...`).
 *
 * Kept in the document rather than out in the filesystem so a project is one
 * self-contained file. Images are decoded through createImageBitmap and
 * re-encoded on import, never rendered as markup -- see the format package. A
 * data URI here is DATA, and is treated as hostile until validated.
 */
export interface Asset {
  id: AssetId;
  name: string;
  dataUri: string;
}

/** The sequence of yarns repeated across the warp (or up the weft). */
export interface ColorRepeat {
  yarns: YarnId[];
}

export interface Fabric {
  weave: WeaveSpec;
  warp: { repeat: ColorRepeat; epi: number };
  weft: { repeat: ColorRepeat; ppi: number };
  yarns: Record<YarnId, Yarn>;
  /** Shows through wherever the yarns do not cover. */
  ground: { color: string; alpha: number };
  /** Yarn textures, referenced by Yarn.textureId. Absent when nothing uses one. */
  assets?: Record<AssetId, Asset>;
}

export function defaultYarn(id: YarnId, color: string, name = id): Yarn {
  return {
    id,
    name,
    color,
    count: { system: 'Ne', value: 30 },
    material: 'cotton',
    twist: { direction: 'Z', tpi: 18 },
    opacity: 1,
    sheen: 0.35,
    roughness: 0.55,
    flatten: 1.3,
  };
}
