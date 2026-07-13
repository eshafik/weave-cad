/**
 * Working out WHAT to export and at what size, before any pixels exist.
 *
 * Kept pure and canvas-free so it can be tested without a GPU -- which matters,
 * because the tiling maths below is the part that decides whether a 300 dpi A2
 * print comes out correct or comes out blank.
 */
import { type Fabric, type WeaveMatrix, fabricRepeat, spacingMm } from '@textile/engine';

export type ExportScope = 'repeat' | 'fabric' | 'viewport';
export type RasterFormat = 'png' | 'jpeg';
export type ExportFormat = RasterFormat | 'svg' | 'pdf';

/** A rectangle of cloth, in millimetres. Fabric space is always real units. */
export interface ClothRect {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface ExportRequest {
  scope: ExportScope;
  format: ExportFormat;
  /** Output resolution. 300 is print; 96 is screen. */
  dpi: number;
  /** For scope 'fabric': how much cloth to render. */
  clothSizeMm?: { width: number; height: number };
  /**
   * For scope 'repeat': how many repeats to lay out. One repeat of a fine cloth
   * is only a couple of millimetres across -- physically correct, and far too
   * small to be a useful image. Tiling a few of them keeps the export seamless
   * while giving something you can actually look at.
   */
  repeats?: { x: number; y: number };
  /** For scope 'viewport': the rectangle currently on screen. */
  viewport?: ClothRect;
  transparent?: boolean;
  /** JPEG quality, 0..1. */
  quality?: number;
}

/**
 * Most GPUs cap a texture (and so a drawing buffer) at 4096 or 8192 pixels.
 * 2048 is comfortably under every limit we care about, including the weaker
 * mobile GPUs, and the tiling means the output size is not bounded by it.
 */
export const MAX_TILE = 2048;

/** How big is one repeat of the CLOTH -- weave and colour together -- in mm? */
export function repeatRectMm(weave: WeaveMatrix, fabric: Fabric): ClothRect {
  const repeat = fabricRepeat(weave, fabric);
  return {
    xMm: 0,
    yMm: 0,
    widthMm: repeat.width * spacingMm(fabric.warp.epi),
    heightMm: repeat.height * spacingMm(fabric.weft.ppi),
  };
}

export function rectFor(
  request: ExportRequest,
  weave: WeaveMatrix,
  fabric: Fabric,
): ClothRect {
  switch (request.scope) {
    case 'repeat': {
      const one = repeatRectMm(weave, fabric);
      const n = request.repeats ?? { x: 1, y: 1 };
      return {
        ...one,
        widthMm: one.widthMm * Math.max(1, n.x),
        heightMm: one.heightMm * Math.max(1, n.y),
      };
    }
    case 'viewport':
      if (!request.viewport) throw new RangeError('viewport scope needs a viewport rectangle');
      return request.viewport;
    case 'fabric': {
      const size = request.clothSizeMm ?? { width: 200, height: 200 };
      return { xMm: 0, yMm: 0, widthMm: size.width, heightMm: size.height };
    }
  }
}

export interface Plan {
  rect: ClothRect;
  widthPx: number;
  heightPx: number;
  mmPerPixel: number;
  tiles: Tile[];
  /** Rough peak memory for the assembled image, so the UI can warn before trying. */
  megapixels: number;
}

export interface Tile {
  /** Where this tile sits in the output image, in pixels, with y DOWN (canvas order). */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Camera origin for this tile: the bottom-left corner, in mm, with y UP (GL order). */
  originMm: { x: number; y: number };
}

/**
 * Split the export into GPU-sized tiles.
 *
 * The y-flip here is the whole reason this is a separate, tested function. The
 * renderer's origin is bottom-left (GL); an image's origin is top-left. Get the
 * flip wrong and the export comes out mirrored vertically -- which looks almost
 * right, and is the kind of bug that ships.
 */
export function planExport(
  request: ExportRequest,
  weave: WeaveMatrix,
  fabric: Fabric,
): Plan {
  const rect = rectFor(request, weave, fabric);
  if (rect.widthMm <= 0 || rect.heightMm <= 0) {
    throw new RangeError('nothing to export: the region has no area');
  }

  const mmPerPixel = 25.4 / request.dpi;
  const widthPx = Math.max(1, Math.round(rect.widthMm / mmPerPixel));
  const heightPx = Math.max(1, Math.round(rect.heightMm / mmPerPixel));

  // The PIXEL GRID is authoritative, not the requested millimetres. Rounding to
  // a whole number of pixels means the image covers a hair less cloth than was
  // asked for; anchoring the tiles to the requested height instead would leave
  // the bottom row of tiles a fraction of a millimetre off the cloth's edge, and
  // that error would show up as a seam.
  const coveredHeightMm = heightPx * mmPerPixel;

  const tiles: Tile[] = [];
  for (let y = 0; y < heightPx; y += MAX_TILE) {
    for (let x = 0; x < widthPx; x += MAX_TILE) {
      const width = Math.min(MAX_TILE, widthPx - x);
      const height = Math.min(MAX_TILE, heightPx - y);

      // This tile's TOP edge is `y` pixels down from the image's top. In cloth
      // space (y up) that is the image's top minus y, and the camera wants the
      // BOTTOM-left corner, so subtract this tile's height as well.
      const topMm = rect.yMm + coveredHeightMm - y * mmPerPixel;
      tiles.push({
        x,
        y,
        width,
        height,
        originMm: {
          x: rect.xMm + x * mmPerPixel,
          y: topMm - height * mmPerPixel,
        },
      });
    }
  }

  return {
    rect,
    widthPx,
    heightPx,
    mmPerPixel,
    tiles,
    megapixels: (widthPx * heightPx) / 1e6,
  };
}

/** Standard paper sizes, in mm, for the print dialog. */
export const PAPER = {
  A4: { width: 210, height: 297 },
  A3: { width: 297, height: 420 },
  A2: { width: 420, height: 594 },
  Letter: { width: 215.9, height: 279.4 },
} as const;
