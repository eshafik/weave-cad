/**
 * Raster export: PNG and JPEG, at any resolution the user asks for.
 *
 * The hard part is not encoding, it is SIZE. An A2 sheet at 300 dpi is about
 * 4960 x 7016 pixels, and most GPUs will not give you a drawing buffer that big
 * -- many cap at 4096, and a mid-range phone caps lower. Asking for it does not
 * throw: it silently hands back a blank canvas, and you ship a broken export.
 *
 * So the image is rendered in tiles of at most 2048 pixels and stitched together
 * on a 2D canvas. The renderer is re-aimed at each tile by moving the camera --
 * which is free, because the fabric shader is analytic and has no geometry to
 * rebuild.
 */
import type { Fabric, WeaveMatrix } from '@textile/engine';
import { WebGLFabricRenderer } from '@textile/render';
import { type ExportRequest, type Plan, planExport } from './geometry.js';

export interface RasterResult {
  blob: Blob;
  widthPx: number;
  heightPx: number;
  plan: Plan;
}

/** Above this the browser will likely fail to allocate the canvas; warn first. */
export const MEGAPIXEL_WARNING = 120;

export class ExportTooLargeError extends Error {}

export async function exportRaster(
  weave: WeaveMatrix,
  fabric: Fabric,
  request: ExportRequest,
): Promise<RasterResult> {
  const plan = planExport(request, weave, fabric);

  if (plan.megapixels > MEGAPIXEL_WARNING) {
    throw new ExportTooLargeError(
      `That export is ${plan.megapixels.toFixed(0)} megapixels (${plan.widthPx}x${plan.heightPx}), ` +
        `which the browser is unlikely to be able to allocate. Reduce the size or the dpi.`,
    );
  }

  // The canvas the tiles are stitched onto. 2D, not WebGL: it never needs to be
  // bigger than memory allows, and it is what we encode from.
  const out = document.createElement('canvas');
  out.width = plan.widthPx;
  out.height = plan.heightPx;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('could not get a 2D context to assemble the export');

  // JPEG has no alpha channel at all. If we leave the canvas transparent the
  // encoder composites onto BLACK, which looks like a bug rather than a choice --
  // so paint white ourselves whenever the output cannot carry transparency.
  const canBeTransparent = request.format === 'png' && request.transparent === true;
  if (!canBeTransparent) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
  }

  const tileCanvas = document.createElement('canvas');
  const renderer = new WebGLFabricRenderer();
  // Without this the buffer may be cleared before we can copy it out.
  renderer.init(tileCanvas, { preserveDrawingBuffer: true });

  try {
    renderer.setScene({ weave, fabric });
    renderer.setWeaving(null); // an export is finished cloth, never mid-weave

    for (const tile of plan.tiles) {
      renderer.resizeExact(tile.width, tile.height);
      renderer.setCamera({
        originMm: tile.originMm,
        mmPerPixel: plan.mmPerPixel,
        dpr: 1, // the tile is already in output pixels; do not scale it again
      });
      renderer.render();
      ctx.drawImage(tileCanvas, tile.x, tile.y);
    }
  } finally {
    renderer.dispose();
  }

  const blob = await toBlob(out, request);
  return { blob, widthPx: plan.widthPx, heightPx: plan.heightPx, plan };
}

function toBlob(canvas: HTMLCanvasElement, request: ExportRequest): Promise<Blob> {
  const type = request.format === 'jpeg' ? 'image/jpeg' : 'image/png';
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('the browser could not encode the image'))),
      type,
      request.format === 'jpeg' ? (request.quality ?? 0.92) : undefined,
    );
  });
}
