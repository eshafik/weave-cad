/**
 * Vector export.
 *
 * Honest limitation, stated up front and in the UI: SVG output is FLAT-SHADED.
 * The realistic look comes from per-pixel cylindrical shading, and reproducing
 * that in SVG would need a gradient mesh per thread segment -- tens of thousands
 * of them, giving a file no printer will thank you for and no editor will open.
 *
 * So the vector export gives what vector is actually good for: crisp, infinitely
 * scalable, editable blocks of colour. It is the right output for a technical
 * drawing, a worksheet, or a screen-print separation. For a photoreal image, use
 * the raster export -- which is why both exist.
 */
import {
  type Fabric,
  type WeaveMatrix,
  type Yarn,
  at,
  fabricRepeat,
  spacingMm,
} from '@textile/engine';

/** Beyond this the SVG becomes a liability rather than an asset. */
export const MAX_SVG_CELLS = 40_000;

export class SvgTooLargeError extends Error {}

export interface SvgOptions {
  /** How many repeats to tile across and up. */
  repeatsX?: number;
  repeatsY?: number;
  transparent?: boolean;
  /** Draw the yarns as rounded bars rather than plain rectangles. */
  rounded?: boolean;
}

export function exportSvg(weave: WeaveMatrix, fabric: Fabric, options: SvgOptions = {}): string {
  const repeat = fabricRepeat(weave, fabric);
  const nx = options.repeatsX ?? 1;
  const ny = options.repeatsY ?? 1;

  const ends = repeat.width * nx;
  const picks = repeat.height * ny;
  const cells = ends * picks;

  if (cells > MAX_SVG_CELLS) {
    throw new SvgTooLargeError(
      `That is ${cells.toLocaleString()} intersections, each of which becomes a shape. ` +
        `Vector export is limited to ${MAX_SVG_CELLS.toLocaleString()}; use PNG for anything larger.`,
    );
  }

  const warpSpacing = spacingMm(fabric.warp.epi);
  const weftSpacing = spacingMm(fabric.weft.ppi);
  const widthMm = ends * warpSpacing;
  const heightMm = picks * weftSpacing;

  const yarnAt = (ids: string[], i: number): Yarn | undefined =>
    fabric.yarns[ids[i % Math.max(ids.length, 1)] ?? ''];

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${mm(widthMm)}mm" height="${mm(heightMm)}mm" ` +
      `viewBox="0 0 ${mm(widthMm)} ${mm(heightMm)}">`,
  );
  parts.push(`<title>Woven fabric — ${ends} ends × ${picks} picks</title>`);

  if (!options.transparent) {
    parts.push(
      `<rect width="100%" height="100%" fill="${esc(fabric.ground.color)}"/>`,
    );
  }

  // One shape per intersection: whichever yarn is on top there. Drawing the full
  // threads and layering them would need one clip path per crossing, which is
  // slower and no more correct.
  for (let p = 0; p < picks; p++) {
    for (let e = 0; e < ends; e++) {
      const warpUp = at(weave, e, p) === 1;
      const yarn = warpUp
        ? yarnAt(fabric.warp.repeat.yarns, e)
        : yarnAt(fabric.weft.repeat.yarns, p);
      if (!yarn) continue;

      const x = e * warpSpacing;
      // SVG's y axis points DOWN; pick 0 is at the bottom of the cloth.
      const y = (picks - 1 - p) * weftSpacing;

      const r = options.rounded ? Math.min(warpSpacing, weftSpacing) * 0.35 : 0;
      parts.push(
        `<rect x="${mm(x)}" y="${mm(y)}" width="${mm(warpSpacing)}" height="${mm(weftSpacing)}"` +
          (r ? ` rx="${mm(r)}"` : '') +
          ` fill="${esc(yarn.color)}"` +
          (yarn.opacity < 1 ? ` fill-opacity="${yarn.opacity.toFixed(2)}"` : '') +
          `/>`,
      );
    }
  }

  parts.push('</svg>');
  return parts.join('\n');
}

function mm(n: number): string {
  return n.toFixed(3).replace(/\.?0+$/, '');
}

/** SVG is markup: a colour string from a project file must never become markup. */
function esc(s: string): string {
  return s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
