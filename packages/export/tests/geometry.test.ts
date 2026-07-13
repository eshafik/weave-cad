import { describe, expect, it } from 'vitest';
import { type Fabric, compile, defaultYarn, spacingMm } from '@textile/engine';
import { MAX_TILE, PAPER, exportSvg, planExport, repeatRectMm } from '../src/index.js';

const weave = compile({ kind: 'twill', up: [2], down: [2] });

const fabric: Fabric = {
  weave: { kind: 'twill', up: [2], down: [2] },
  warp: { repeat: { yarns: ['a', 'b'] }, epi: 100 },
  weft: { repeat: { yarns: ['a'] }, ppi: 100 },
  yarns: { a: defaultYarn('a', '#112233'), b: defaultYarn('b', '#ffffff') },
  ground: { color: '#ffffff', alpha: 0 },
};

describe('what to export', () => {
  it('the repeat scope is the FABRIC repeat, not the weave repeat', () => {
    // 4-end twill with a 2-colour warp -> the cloth repeats over 4 ends, but a
    // 3-colour warp would make it 12. Exporting the weave repeat would clip the
    // pattern in half.
    const r = repeatRectMm(weave, fabric);
    expect(r.widthMm).toBeCloseTo(4 * spacingMm(100), 6);

    const threeColour: Fabric = {
      ...fabric,
      warp: { repeat: { yarns: ['a', 'b', 'a'] }, epi: 100 },
    };
    // lcm(4, 3) = 12
    expect(repeatRectMm(weave, threeColour).widthMm).toBeCloseTo(12 * spacingMm(100), 6);
  });
});

describe('sizing', () => {
  it('300 dpi means 300 pixels per inch, exactly', () => {
    const plan = planExport(
      { scope: 'fabric', format: 'png', dpi: 300, clothSizeMm: { width: 25.4, height: 25.4 } },
      weave,
      fabric,
    );
    expect(plan.widthPx).toBe(300);
    expect(plan.heightPx).toBe(300);
  });

  it('an A2 sheet at 300 dpi is the size it should be', () => {
    const plan = planExport(
      { scope: 'fabric', format: 'png', dpi: 300, clothSizeMm: PAPER.A2 },
      weave,
      fabric,
    );
    expect(plan.widthPx).toBe(Math.round((420 / 25.4) * 300)); // 4961
    expect(plan.heightPx).toBe(Math.round((594 / 25.4) * 300)); // 7016
  });
});

describe('tiling', () => {
  // The reason tiling exists at all: most GPUs will not hand you a 4961x7016
  // drawing buffer. They do not throw -- they give you a blank one.
  it('splits an oversized export into GPU-sized tiles', () => {
    const plan = planExport(
      { scope: 'fabric', format: 'png', dpi: 300, clothSizeMm: PAPER.A2 },
      weave,
      fabric,
    );
    expect(plan.tiles.length).toBeGreaterThan(1);
    for (const tile of plan.tiles) {
      expect(tile.width).toBeLessThanOrEqual(MAX_TILE);
      expect(tile.height).toBeLessThanOrEqual(MAX_TILE);
    }
  });

  it('the tiles cover the whole image exactly, with no gaps and no overlap', () => {
    const plan = planExport(
      { scope: 'fabric', format: 'png', dpi: 300, clothSizeMm: { width: 300, height: 200 } },
      weave,
      fabric,
    );
    const covered = plan.tiles.reduce((sum, t) => sum + t.width * t.height, 0);
    expect(covered).toBe(plan.widthPx * plan.heightPx);
  });

  it('a small export is a single tile', () => {
    const plan = planExport(
      { scope: 'fabric', format: 'png', dpi: 96, clothSizeMm: { width: 50, height: 50 } },
      weave,
      fabric,
    );
    expect(plan.tiles).toHaveLength(1);
    expect(plan.tiles[0]!.x).toBe(0);
    expect(plan.tiles[0]!.y).toBe(0);
  });

  // THE bug this file exists to prevent. The renderer's origin is bottom-left
  // (GL); an image's is top-left. Get the flip wrong and the export comes out
  // vertically mirrored -- which looks almost right, and ships.
  it('flips y correctly: the TOP tile of the image shows the TOP of the cloth', () => {
    const plan = planExport(
      { scope: 'fabric', format: 'png', dpi: 300, clothSizeMm: { width: 100, height: 400 } },
      weave,
      fabric,
    );

    const top = plan.tiles.find((t) => t.y === 0)!;
    const bottom = plan.tiles.reduce((a, b) => (b.y > a.y ? b : a));
    expect(top).toBeDefined();
    expect(bottom.y).toBeGreaterThan(top.y);

    // The tile drawn at the top of the image must be the one HIGHEST up the cloth.
    expect(top.originMm.y).toBeGreaterThan(bottom.originMm.y);

    // And the very bottom tile must sit on the bottom edge of the region.
    expect(bottom.originMm.y).toBeCloseTo(0, 3);

    // The top tile's upper edge must be the top of the region.
    const topEdge = top.originMm.y + top.height * plan.mmPerPixel;
    expect(topEdge).toBeCloseTo(400, 1);
  });

  it('refuses a region with no area', () => {
    expect(() =>
      planExport(
        { scope: 'fabric', format: 'png', dpi: 300, clothSizeMm: { width: 0, height: 10 } },
        weave,
        fabric,
      ),
    ).toThrow(/no area/);
  });
});

describe('svg', () => {
  it('emits one shape per intersection and a real physical size', () => {
    const svg = exportSvg(weave, fabric);
    expect(svg).toContain('<svg');
    expect(svg).toContain('mm"');
    // 4x4 fabric repeat -> 16 intersections, plus the ground rect.
    expect(svg.match(/<rect/g)).toHaveLength(17);
  });

  it('refuses to emit a file nobody can open', () => {
    expect(() => exportSvg(weave, fabric, { repeatsX: 200, repeatsY: 200 })).toThrow(/limited to/);
  });

  it('escapes colours, because a project file is untrusted input', () => {
    const nasty: Fabric = {
      ...fabric,
      yarns: {
        a: { ...defaultYarn('a', '"><script>alert(1)</script>') },
        b: defaultYarn('b', '#ffffff'),
      },
    };
    const svg = exportSvg(weave, nasty);
    expect(svg).not.toContain('<script>');
  });

  it('omits the ground when transparency is asked for', () => {
    expect(exportSvg(weave, fabric, { transparent: true })).not.toContain('width="100%"');
  });
});
