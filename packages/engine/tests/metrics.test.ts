import { describe, expect, it } from 'vitest';
import {
  type Fabric,
  analyseFabric,
  coverFactor,
  defaultYarn,
  estimateCrimp,
  fabricCost,
  fabricWeight,
  plain,
  satin,
  twill,
  yarnConsumption,
} from '../src/index.js';

const yarn = (ne: number) => ({ ...defaultYarn('y', '#fff'), count: { system: 'Ne' as const, value: ne } });

function cloth(epi: number, ppi: number): Fabric {
  return {
    weave: { kind: 'plain' },
    warp: { repeat: { yarns: ['y'] }, epi },
    weft: { repeat: { yarns: ['y'] }, ppi },
    yarns: {},
    ground: { color: '#fff', alpha: 0 },
  };
}

describe('crimp', () => {
  // Crimp comes from bending. A plain weave bends at every crossing; a satin
  // floats over four and barely bends at all.
  it('a plain weave crimps hardest, a satin least', () => {
    const p = estimateCrimp(plain());
    const t = estimateCrimp(twill([2], [2]));
    const s = estimateCrimp(satin(8, 3));

    expect(p.warp).toBeGreaterThan(t.warp);
    expect(t.warp).toBeGreaterThan(s.warp);
  });

  it('a plain cotton lands in the real-world range (roughly 5-10%)', () => {
    const c = estimateCrimp(plain());
    expect(c.warp).toBeGreaterThan(0.05);
    expect(c.warp).toBeLessThan(0.1);
  });

  it('a satin barely crimps', () => {
    expect(estimateCrimp(satin(8, 3)).warp).toBeLessThan(0.03);
  });
});

describe('cover factor', () => {
  it('follows the Peirce formula K = threads-per-inch / sqrt(Ne)', () => {
    // 64 EPI in 30s cotton: K = 64 / sqrt(30) = 11.7
    const c = coverFactor(cloth(64, 64), yarn(30), yarn(30));
    expect(c.warp).toBeCloseTo(11.68, 1);
    expect(c.weft).toBeCloseTo(11.68, 1);
    // Kcloth = K1 + K2 - K1*K2/28
    expect(c.cloth).toBeCloseTo(11.68 + 11.68 - (11.68 * 11.68) / 28, 1);
  });

  it('flags a sett where the yarns cannot physically fit', () => {
    // 200 EPI in 10s cotton: K = 200/3.16 = 63, far past the 28 limit.
    expect(coverFactor(cloth(200, 60), yarn(10), yarn(30)).jammed).toBe(true);
    expect(coverFactor(cloth(64, 64), yarn(30), yarn(30)).jammed).toBe(false);
  });
});

describe('GSM', () => {
  // A real heavy 3/1 denim is woven from COARSE yarn: about 7s warp and 9s weft
  // at 68 x 46. That is sold as roughly a 10-11 oz cloth, i.e. 340-380 gsm.
  // (12s/16s at the same sett is not heavy denim at all -- it is a ~200 gsm
  // chambray, which is a good reminder that the count matters more than the sett.)
  it('a heavy denim construction lands in the right ballpark', () => {
    const denim: Fabric = {
      ...cloth(68, 46),
      weave: { kind: 'twill', up: [3], down: [1] },
    };
    const w = fabricWeight(denim, twill([3], [1]), yarn(7), yarn(9));

    expect(w.gsm).toBeGreaterThan(320);
    expect(w.gsm).toBeLessThan(420);
    // The trade quotes denim in ounces per square yard.
    expect(w.ozPerSqYd).toBeGreaterThan(9);
    expect(w.ozPerSqYd).toBeLessThan(13);
  });

  it('the same sett in a fine yarn is a light shirting, not a denim', () => {
    const light = fabricWeight(cloth(68, 46), twill([3], [1]), yarn(12), yarn(16));
    expect(light.gsm).toBeGreaterThan(170);
    expect(light.gsm).toBeLessThan(240);
  });

  // A cotton poplin shirting: 40s x 40s, 110 x 70 -> around 110-130 gsm.
  it('a shirting construction lands in the right ballpark', () => {
    const w = fabricWeight(cloth(110, 70), plain(), yarn(40), yarn(40));
    expect(w.gsm).toBeGreaterThan(95);
    expect(w.gsm).toBeLessThan(145);
  });

  it('the warp and weft contributions add up to the total', () => {
    const w = fabricWeight(cloth(100, 90), plain(), yarn(30), yarn(30));
    expect(w.warpGsm + w.weftGsm).toBeCloseTo(w.gsm, 6);
  });

  it('a coarser yarn makes a heavier cloth', () => {
    const fine = fabricWeight(cloth(100, 90), plain(), yarn(60), yarn(60)).gsm;
    const coarse = fabricWeight(cloth(100, 90), plain(), yarn(10), yarn(10)).gsm;
    expect(coarse).toBeGreaterThan(fine * 3);
  });
});

describe('yarn consumption', () => {
  it('includes the crimp -- yarn ordered short by 7% is a stopped loom', () => {
    const c = yarnConsumption(cloth(100, 90), plain(), yarn(30), yarn(30), 100, 1.5);
    const noCrimp = 100 * 39.3701 * 1.5 * 100; // ends x length, no crimp

    expect(c.warpMetres).toBeGreaterThan(noCrimp);
    expect(c.warpMetres / noCrimp).toBeCloseTo(1 + estimateCrimp(plain()).warp, 3);
  });

  it('the weight of the yarn consumed matches the weight of the cloth produced', () => {
    // The strongest check available: consumption and GSM are computed by
    // different routes, and they MUST agree. 100 m x 1.5 m = 150 m^2 of cloth.
    const fabric = cloth(100, 90);
    const c = yarnConsumption(fabric, plain(), yarn(30), yarn(30), 100, 1.5);
    const w = fabricWeight(fabric, plain(), yarn(30), yarn(30));

    const clothKg = (w.gsm * 150) / 1000;
    expect(c.totalKg).toBeCloseTo(clothKg, 0);
  });

  it('scales linearly with the cloth ordered', () => {
    const a = yarnConsumption(cloth(100, 90), plain(), yarn(30), yarn(30), 50, 1.5);
    const b = yarnConsumption(cloth(100, 90), plain(), yarn(30), yarn(30), 100, 1.5);
    expect(b.totalKg).toBeCloseTo(a.totalKg * 2, 6);
  });
});

describe('cost', () => {
  it('adds yarn and conversion, and reports a per-metre price', () => {
    const c = yarnConsumption(cloth(100, 90), plain(), yarn(30), yarn(30), 100, 1.5);
    const cost = fabricCost(c, 100, {
      warpPricePerKg: 4,
      weftPricePerKg: 3,
      conversionCostPerMetre: 1.2,
    });

    expect(cost.warpCost).toBeCloseTo(c.warpKg * 4, 6);
    expect(cost.conversion).toBeCloseTo(120, 6);
    expect(cost.total).toBeCloseTo(cost.warpCost + cost.weftCost + 120, 6);
    expect(cost.perMetre).toBeCloseTo(cost.total / 100, 6);
  });
});

describe('the analysis speaks plainly', () => {
  it('warns when the yarns would jam', () => {
    const a = analyseFabric(cloth(200, 60), plain(), yarn(10), yarn(30));
    expect(a.warnings.join(' ')).toMatch(/jam/i);
  });

  it('warns when the cloth is too open to hold together', () => {
    const a = analyseFabric(cloth(20, 20), plain(), yarn(60), yarn(60));
    expect(a.warnings.join(' ')).toMatch(/open/i);
  });

  it('warns about long floats', () => {
    const a = analyseFabric(cloth(120, 80), twill([16], [1]), yarn(30), yarn(30));
    expect(a.warnings.join(' ')).toMatch(/float/i);
  });

  it('says nothing when the cloth is sound', () => {
    const a = analyseFabric(cloth(100, 90), twill([2], [2]), yarn(30), yarn(30));
    expect(a.warnings).toEqual([]);
  });
});
