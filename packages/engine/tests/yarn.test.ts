import { describe, expect, it } from 'vitest';
import {
  ashenhurstDiameter,
  convert,
  fabricRepeat,
  lcm,
  materialOf,
  spacingMm,
  toTex,
  twill,
  type Fabric,
} from '../src/index.js';

describe('count conversions', () => {
  it('Ne 30 is 19.68 tex', () => {
    expect(toTex({ system: 'Ne', value: 30 })).toBeCloseTo(19.68, 2);
  });

  it('denier is nine times tex', () => {
    expect(toTex({ system: 'Denier', value: 90 })).toBeCloseTo(10, 6);
    expect(convert({ system: 'Tex', value: 10 }, 'Denier')).toBeCloseTo(90, 6);
  });

  it('Nm 50 is 20 tex', () => {
    expect(toTex({ system: 'Nm', value: 50 })).toBeCloseTo(20, 6);
  });

  it('a 2-fold yarn is twice the mass per length of its single', () => {
    expect(toTex({ system: 'Ne', value: 30, ply: 2 })).toBeCloseTo(39.37, 2);
  });

  it('round-trips through every system', () => {
    for (const system of ['Ne', 'Tex', 'Denier', 'Nm'] as const) {
      const v = convert({ system: 'Tex', value: 25 }, system);
      expect(toTex({ system, value: v })).toBeCloseTo(25, 6);
    }
  });
});

describe('diameter', () => {
  // The load-bearing check: our derivation must agree with Peirce's classical
  // cotton rule d(inch) = 1 / (28 * sqrt(Ne)).
  it('agrees with Peirce for cotton', () => {
    for (const ne of [10, 20, 30, 40, 60]) {
      const ours = ashenhurstDiameter.diameterMm({ system: 'Ne', value: ne }, materialOf('cotton'));
      const peirceMm = (1 / (28 * Math.sqrt(ne))) * 25.4;
      expect(ours).toBeCloseTo(peirceMm, 2);
    }
  });

  it('a coarser yarn is thicker', () => {
    const fine = ashenhurstDiameter.diameterMm({ system: 'Ne', value: 60 }, materialOf('cotton'));
    const coarse = ashenhurstDiameter.diameterMm({ system: 'Ne', value: 10 }, materialOf('cotton'));
    expect(coarse).toBeGreaterThan(fine);
  });

  it('spacing follows from set', () => {
    expect(spacingMm(64)).toBeCloseTo(0.397, 3);
  });
});

describe('fabric repeat', () => {
  it('lcm', () => {
    expect(lcm(4, 8)).toBe(8);
    expect(lcm(4, 6)).toBe(12);
    expect(lcm(5, 7)).toBe(35);
  });

  // The houndstooth check. 2/2 twill (4x4) coloured 4 dark / 4 light both ways
  // must produce an 8x8 *fabric* repeat, not 4x4. If this is wrong,
  // houndstooth never appears on screen.
  it('houndstooth: a 4x4 twill with a 4+4 colour repeat gives an 8x8 fabric repeat', () => {
    const fabric = {
      weave: { kind: 'twill', up: [2], down: [2] },
      warp: { repeat: { yarns: ['d', 'd', 'd', 'd', 'l', 'l', 'l', 'l'] }, epi: 64 },
      weft: { repeat: { yarns: ['d', 'd', 'd', 'd', 'l', 'l', 'l', 'l'] }, ppi: 64 },
      yarns: {},
      ground: { color: '#ffffff', alpha: 1 },
    } as unknown as Fabric;

    const r = fabricRepeat(twill([2], [2]), fabric);
    expect(r).toEqual({ width: 8, height: 8, clamped: false });
  });

  it('coprime colour and weave repeats multiply out', () => {
    const fabric = {
      warp: { repeat: { yarns: Array(5).fill('a') }, epi: 60 },
      weft: { repeat: { yarns: Array(7).fill('b') }, ppi: 60 },
    } as unknown as Fabric;

    // 4-end twill x 5 warp colours = 20 ends; 4 picks x 7 weft colours = 28.
    const r = fabricRepeat(twill([2], [2]), fabric);
    expect(r.width).toBe(20);
    expect(r.height).toBe(28);
  });
});
