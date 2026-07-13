import { describe, expect, it, vi } from 'vitest';
import { type Fabric, compile, defaultYarn, spacingMm } from '@textile/engine';
import {
  type Camera,
  MAX_MM_PER_PIXEL,
  MIN_MM_PER_PIXEL,
  clampZoom,
  fitTo,
  fitToRepeat,
  panBy,
  visibleRectMm,
  zoomAt,
  zoomPercent,
  zoomToThreadSize,
} from '../src/index.js';

// The camera reads devicePixelRatio; in Node there is no window.
vi.stubGlobal('window', { devicePixelRatio: 2 });

const viewport = { width: 1000, height: 800 };
const cam = (mmPerPixel = 0.02, x = 0, y = 0): Camera => ({
  originMm: { x, y },
  mmPerPixel,
  dpr: 2,
});

const fabric: Fabric = {
  weave: { kind: 'twill', up: [2], down: [2] },
  warp: { repeat: { yarns: ['a', 'b'] }, epi: 100 },
  weft: { repeat: { yarns: ['a'] }, ppi: 100 },
  yarns: { a: defaultYarn('a', '#111'), b: defaultYarn('b', '#eee') },
  ground: { color: '#fff', alpha: 0 },
};
const weave = compile(fabric.weave);

describe('zooming about a point', () => {
  it('keeps the cloth under the cursor exactly where it was', () => {
    // Zooming toward the origin instead of the cursor is the single most common
    // way to make a canvas app feel broken.
    const before = cam(0.02, 10, 20);
    const [sx, sy] = [300, 200];

    const pointBefore = {
      x: before.originMm.x + sx * before.mmPerPixel,
      y: before.originMm.y + (viewport.height - sy) * before.mmPerPixel,
    };

    const after = zoomAt(before, sx, sy, viewport, 0.5);
    const pointAfter = {
      x: after.originMm.x + sx * after.mmPerPixel,
      y: after.originMm.y + (viewport.height - sy) * after.mmPerPixel,
    };

    expect(pointAfter.x).toBeCloseTo(pointBefore.x, 9);
    expect(pointAfter.y).toBeCloseTo(pointBefore.y, 9);
  });

  it('zooming in and back out returns to where it started', () => {
    const start = cam(0.02, 5, 7);
    const there = zoomAt(start, 400, 300, viewport, 0.4);
    const back = zoomAt(there, 400, 300, viewport, 1 / 0.4);

    expect(back.mmPerPixel).toBeCloseTo(start.mmPerPixel, 9);
    expect(back.originMm.x).toBeCloseTo(start.originMm.x, 6);
    expect(back.originMm.y).toBeCloseTo(start.originMm.y, 6);
  });

  it('cannot be zoomed past its limits', () => {
    expect(clampZoom(1e-9)).toBe(MIN_MM_PER_PIXEL);
    expect(clampZoom(1e9)).toBe(MAX_MM_PER_PIXEL);
    expect(zoomAt(cam(MIN_MM_PER_PIXEL), 0, 0, viewport, 0.001).mmPerPixel).toBe(MIN_MM_PER_PIXEL);
  });
});

describe('panning', () => {
  it('moves the cloth with the pointer, and screen y is inverted', () => {
    const after = panBy(cam(0.02), 100, 50);
    expect(after.originMm.x).toBeCloseTo(-2, 9); // dragging right moves the cloth right
    expect(after.originMm.y).toBeCloseTo(1, 9); // dragging down moves the view up the cloth
  });

  it('is exactly reversible', () => {
    const start = cam(0.02, 3, 4);
    const back = panBy(panBy(start, 120, -80), -120, 80);
    expect(back.originMm.x).toBeCloseTo(start.originMm.x, 9);
    expect(back.originMm.y).toBeCloseTo(start.originMm.y, 9);
  });
});

describe('fit to screen', () => {
  it('puts the whole rectangle on screen, and centres it', () => {
    const rect = { xMm: 0, yMm: 0, widthMm: 50, heightMm: 20 };
    const fitted = fitTo(rect, viewport);
    const visible = visibleRectMm(fitted, viewport);

    // Everything inside, with air around it.
    expect(visible.xMm).toBeLessThan(rect.xMm);
    expect(visible.yMm).toBeLessThan(rect.yMm);
    expect(visible.xMm + visible.widthMm).toBeGreaterThan(rect.xMm + rect.widthMm);
    expect(visible.yMm + visible.heightMm).toBeGreaterThan(rect.yMm + rect.heightMm);

    // Centred: equal air on both sides.
    const leftAir = rect.xMm - visible.xMm;
    const rightAir = visible.xMm + visible.widthMm - (rect.xMm + rect.widthMm);
    expect(leftAir).toBeCloseTo(rightAir, 6);
  });

  it('fits the LONG axis, so nothing is cropped', () => {
    // A wide, short rectangle must be fitted by its width, not its height.
    const wide = fitTo({ xMm: 0, yMm: 0, widthMm: 200, heightMm: 5 }, viewport);
    const visible = visibleRectMm(wide, viewport);
    expect(visible.widthMm).toBeGreaterThan(200);
  });

  it('does not blow up on an empty rectangle', () => {
    expect(() => fitTo({ xMm: 0, yMm: 0, widthMm: 0, heightMm: 0 }, viewport)).not.toThrow();
  });
});

describe('zoom to the repeat', () => {
  // The FABRIC repeat, not the weave repeat. A 4-end twill with a 2-colour warp
  // repeats over 4 ends; with a 3-colour warp it repeats over 12. Framing the
  // weave repeat instead would cut a houndstooth clean in half.
  it('frames the fabric repeat, which the colour repeat can extend', () => {
    const twoColour = fitToRepeat(weave, fabric, viewport);

    const threeColour = fitToRepeat(
      weave,
      { ...fabric, warp: { repeat: { yarns: ['a', 'b', 'a'] }, epi: 100 } },
      viewport,
    );

    // lcm(4,3) = 12 ends vs 4 ends: the three-colour version must be zoomed out.
    expect(threeColour.mmPerPixel).toBeGreaterThan(twoColour.mmPerPixel);
  });

  it('shows more cloth when asked for more repeats', () => {
    const one = fitToRepeat(weave, fabric, viewport, 1);
    const four = fitToRepeat(weave, fabric, viewport, 4);
    expect(four.mmPerPixel).toBeCloseTo(one.mmPerPixel * 4, 6);
  });
});

describe('zoom presets', () => {
  it('sizes a thread to the pixels asked for', () => {
    const c = zoomToThreadSize(cam(), fabric, 10);
    // 100 EPI -> 0.254mm spacing; at 10px per thread that is 0.0254 mm/px.
    expect(c.mmPerPixel).toBeCloseTo(spacingMm(100) / 10, 9);
  });

  it('reports a percentage a human can read', () => {
    expect(zoomPercent(cam(0.0264583))).toBeCloseTo(100, 3);
    expect(zoomPercent(cam(0.0264583 / 2))).toBeCloseTo(200, 3);
  });
});
