/**
 * Camera maths for the infinite canvas.
 *
 * Pure functions over a Camera, kept out of the React component so they can be
 * tested: "fit to screen" that is off by a margin is the sort of thing that
 * looks fine in a screenshot and annoys someone every single day.
 *
 * Fabric space is millimetres, y-up. Screen space is CSS pixels, y-down.
 */
import { type Fabric, type WeaveMatrix, fabricRepeat, spacingMm } from '@textile/engine';
import type { Camera } from '../IFabricRenderer.js';

export interface Viewport {
  width: number;
  height: number;
}

/** How much of the cloth is on screen, in millimetres. */
export function visibleRectMm(camera: Camera, viewport: Viewport) {
  return {
    xMm: camera.originMm.x,
    yMm: camera.originMm.y,
    widthMm: viewport.width * camera.mmPerPixel,
    heightMm: viewport.height * camera.mmPerPixel,
  };
}

export const MIN_MM_PER_PIXEL = 0.0008; // ~30x magnification: individual fibres
export const MAX_MM_PER_PIXEL = 0.6; // a metre of cloth across a laptop screen

export function clampZoom(mmPerPixel: number): number {
  return Math.min(MAX_MM_PER_PIXEL, Math.max(MIN_MM_PER_PIXEL, mmPerPixel));
}

/**
 * Zoom about a point on screen, keeping the cloth under that point still.
 *
 * Zooming toward the origin instead of toward the cursor is the single most
 * common way to make a canvas app feel broken.
 */
export function zoomAt(
  camera: Camera,
  screenX: number,
  screenY: number,
  viewport: Viewport,
  factor: number,
): Camera {
  // Screen y is down; fabric y is up.
  const px = screenX;
  const py = viewport.height - screenY;

  const before = {
    x: camera.originMm.x + px * camera.mmPerPixel,
    y: camera.originMm.y + py * camera.mmPerPixel,
  };
  const mmPerPixel = clampZoom(camera.mmPerPixel * factor);

  return {
    ...camera,
    mmPerPixel,
    originMm: {
      x: before.x - px * mmPerPixel,
      y: before.y - py * mmPerPixel,
    },
  };
}

export function panBy(camera: Camera, dxPx: number, dyPx: number): Camera {
  return {
    ...camera,
    originMm: {
      x: camera.originMm.x - dxPx * camera.mmPerPixel,
      y: camera.originMm.y + dyPx * camera.mmPerPixel, // screen y is inverted
    },
  };
}

/** Frame a rectangle of cloth, with a little air around it. */
export function fitTo(
  rect: { xMm: number; yMm: number; widthMm: number; heightMm: number },
  viewport: Viewport,
  margin = 0.08,
): Camera {
  if (rect.widthMm <= 0 || rect.heightMm <= 0 || viewport.width <= 0 || viewport.height <= 0) {
    return { originMm: { x: 0, y: 0 }, mmPerPixel: 0.02, dpr: window.devicePixelRatio };
  }

  // Fit the LARGER of the two ratios, so the whole rectangle is inside the view
  // rather than cropped on its long axis.
  const mmPerPixel = clampZoom(
    Math.max(rect.widthMm / viewport.width, rect.heightMm / viewport.height) * (1 + margin * 2),
  );

  // Centre it.
  const visibleW = viewport.width * mmPerPixel;
  const visibleH = viewport.height * mmPerPixel;

  return {
    originMm: {
      x: rect.xMm + rect.widthMm / 2 - visibleW / 2,
      y: rect.yMm + rect.heightMm / 2 - visibleH / 2,
    },
    mmPerPixel,
    dpr: window.devicePixelRatio,
  };
}

/**
 * Frame exactly ONE fabric repeat -- weave and colour together, which is the tile
 * that actually repeats on the cloth and the thing a designer wants to inspect.
 * Framing the weave repeat instead would cut a houndstooth in half.
 */
export function fitToRepeat(
  weave: WeaveMatrix,
  fabric: Fabric,
  viewport: Viewport,
  repeats = 1,
): Camera {
  const r = fabricRepeat(weave, fabric);
  return fitTo(
    {
      xMm: 0,
      yMm: 0,
      widthMm: r.width * spacingMm(fabric.warp.epi) * repeats,
      heightMm: r.height * spacingMm(fabric.weft.ppi) * repeats,
    },
    viewport,
  );
}

/** Zoom so a thread is roughly this many pixels across: the "actual size" preset. */
export function zoomToThreadSize(camera: Camera, fabric: Fabric, pixelsPerThread: number): Camera {
  const mmPerPixel = clampZoom(spacingMm(fabric.warp.epi) / pixelsPerThread);
  return { ...camera, mmPerPixel };
}

/** A percentage a human can read, where 100% means one screen pixel per 0.0265 mm (96 dpi). */
export function zoomPercent(camera: Camera): number {
  return (0.0264583 / camera.mmPerPixel) * 100;
}
