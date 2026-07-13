import { describe, expect, it } from 'vitest';
import {
  type Fabric,
  type WeaveMatrix,
  analyseFabric,
  compile,
  createMatrix,
  defaultYarn,
  fabricRepeat,
  liftPlan,
  matrixToDraft,
  maxFloat,
} from '../src/index.js';

/**
 * Performance budgets.
 *
 * These exist to stop me claiming "nothing hurts yet" without evidence. The
 * architecture's whole bet is that the renderer is O(pixels) and the engine is
 * O(repeat), so a jacquard-scale weave should be *displayable* for free and only
 * the ENGINE work should scale with the repeat.
 *
 * SKIPPED IN CI, ON PURPOSE. These assert wall-clock milliseconds, and a shared
 * CI runner is slow and wildly variable -- the same compile that takes ~150ms on
 * a laptop took 586ms on GitHub Actions, tripping a 400ms budget. An absolute
 * time assertion on borrowed hardware is a known anti-pattern: it flakes, and a
 * test that fails one run in twenty is worse than no test, because it teaches
 * people to ignore red. So they run locally (via `pnpm test`), where the numbers
 * are trustworthy, and are skipped when CI=1. A proper answer -- a dedicated
 * benchmark job that tracks trend rather than a hard threshold -- is future work.
 *
 * NOTE what is NOT measured here at all: GPU frame time. Headless CI renders
 * through SwiftShader (software), where frame times say nothing about a real GPU.
 */
const inCI = !!process.env['CI'];

/** A real jacquard repeat. Damask and upholstery designs are routinely this big. */
const JACQUARD = { width: 1200, height: 1600 };

function jacquardMatrix(): WeaveMatrix {
  const m = createMatrix(JACQUARD.width, JACQUARD.height);
  // A satin ground with a big figure in it: representative, and it defeats any
  // accidental "all the columns are identical" shortcut in shaft reduction.
  for (let p = 0; p < m.height; p++) {
    for (let e = 0; e < m.width; e++) {
      const figure = Math.hypot(e - 600, p - 800) < 400;
      const satin = (e + 5 * p) % 8 < (figure ? 6 : 2);
      m.bits[p * m.width + e] = satin ? 1 : 0;
    }
  }
  return m;
}

function fabricFor(): Fabric {
  return {
    weave: { kind: 'matrix', rows: [] }, // not used by the functions under test
    warp: { repeat: { yarns: ['a'] }, epi: 120 },
    weft: { repeat: { yarns: ['b'] }, ppi: 100 },
    yarns: { a: defaultYarn('a', '#223'), b: defaultYarn('b', '#eed') },
    ground: { color: '#fff', alpha: 0 },
  };
}

function ms(fn: () => unknown): number {
  const t0 = performance.now();
  fn();
  return performance.now() - t0;
}

describe.skipIf(inCI)('engine performance at jacquard scale', () => {
  const weave = jacquardMatrix();
  const fabric = fabricFor();

  it(`compiles a ${JACQUARD.width}×${JACQUARD.height} weave quickly`, () => {
    const t = ms(() => compile({ kind: 'matrix', rows: rowsOf(weave) }));
    expect(t, `compile took ${t.toFixed(0)}ms`).toBeLessThan(800);
  });

  it('shaft-reduces a jacquard without falling over', () => {
    // 1200 ends, most of them distinct: this is the worst case for the reduction,
    // and it is exactly the case that tells the user "this needs a jacquard loom".
    const t = ms(() => {
      const draft = matrixToDraft(weave);
      expect(draft.shafts).toBeGreaterThan(32); // it IS a jacquard
    });
    expect(t, `shaft reduction took ${t.toFixed(0)}ms`).toBeLessThan(500);
  });

  it('computes the lift plan', () => {
    const t = ms(() => liftPlan(weave));
    expect(t, `lift plan took ${t.toFixed(0)}ms`).toBeLessThan(800);
  });

  // The analysis runs on EVERY document change, so its budget is not "fast
  // enough eventually" -- it is "fast enough that typing does not stutter". It
  // was 311ms before the modulos came out of the inner loops, which is 300ms of
  // jank on every keystroke, on exactly the documents that matter most.
  it('analyses the cloth fast enough to run on every edit', () => {
    const yarn = defaultYarn('a', '#223');
    const t = median(3, () => analyseFabric(fabric, weave, yarn, yarn));
    // Observed ~25ms on a laptop. Budget is 150ms: loose enough to survive a
    // loaded CI runner without flaking, tight enough to catch the 311ms
    // regression this test was written for (a >2x margin below it).
    expect(t, `analysis took ${t.toFixed(0)}ms`).toBeLessThan(150);
  });

  it('finds the fabric repeat instantly, however big the weave', () => {
    // This one must be O(1)-ish: it is an LCM, not a scan.
    const t = ms(() => fabricRepeat(weave, fabric));
    expect(t, `fabric repeat took ${t.toFixed(2)}ms`).toBeLessThan(5);
  });
});

describe.skipIf(inCI)('the engine scales linearly, not quadratically', () => {
  // The bug this catches: an accidental O(n²) that is invisible on a 4×4 twill
  // and fatal on a jacquard.
  it('doubling the repeat roughly doubles the work, not quadruples it', () => {
    const small = noisy(300, 300);
    const big = noisy(600, 600); // 4x the cells

    const tSmall = median(5, () => maxFloat(small));
    const tBig = median(5, () => maxFloat(big));

    // 4x the cells should cost roughly 4x. Allow 8x for noise; anything near 16x
    // means the complexity is wrong.
    expect(tBig / Math.max(tSmall, 0.01), `${tSmall.toFixed(1)}ms → ${tBig.toFixed(1)}ms`).toBeLessThan(8);
  });
});

function noisy(width: number, height: number): WeaveMatrix {
  const m = createMatrix(width, height);
  let seed = 1;
  for (let i = 0; i < m.bits.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    m.bits[i] = (seed >> 16) & 1;
  }
  return m;
}

function median(runs: number, fn: () => unknown): number {
  const times = Array.from({ length: runs }, () => ms(fn)).sort((a, b) => a - b);
  return times[Math.floor(runs / 2)]!;
}

function rowsOf(m: WeaveMatrix): string[] {
  const rows: string[] = [];
  for (let p = 0; p < m.height; p++) {
    let row = '';
    for (let e = 0; e < m.width; e++) row += m.bits[p * m.width + e] ? '1' : '0';
    rows.push(row);
  }
  return rows;
}
