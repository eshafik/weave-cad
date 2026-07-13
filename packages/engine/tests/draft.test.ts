import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type WeaveMatrix,
  type WeaveSpec,
  analyseDraft,
  basket,
  compile,
  createMatrix,
  draftToMatrix,
  equals,
  liftPlan,
  matrixToDraft,
  plain,
  satin,
  twill,
} from '../src/index.js';

describe('shaft reduction', () => {
  // The textbook answers. A weaver knows these by heart, so if we get one wrong
  // the whole loom view is worthless.
  it.each([
    ['plain weave', plain(), 2, 2],
    ['2/2 twill', twill([2], [2]), 4, 4],
    ['3/1 twill', twill([3], [1]), 4, 4],
    ['5-end satin', satin(5, 2), 5, 5],
    ['8-end satin', satin(8, 3), 8, 8],
    ['2x2 basket', basket(2, 2), 2, 2],
  ])('%s needs %i shafts', (_name, m, shafts, treadles) => {
    const d = matrixToDraft(m);
    expect(d.shafts).toBe(shafts);
    expect(d.treadles).toBe(treadles);
  });

  // A 2x2 basket is 4 ends wide but only ever lifts them in two groups, so it
  // weaves on TWO shafts, not four. Anything that just counts ends gets this
  // wrong -- it is the cheapest test that proves we are really reducing.
  it('a 2x2 basket reduces 4 ends onto 2 shafts', () => {
    const d = matrixToDraft(basket(2, 2));
    expect(d.shafts).toBe(2);
    expect([...d.threading]).toEqual([0, 0, 1, 1]);
  });

  it('a twill comes out as a straight draw, as a weaver would expect', () => {
    const a = analyseDraft(twill([2], [2]));
    expect(a.straightDraw).toBe(true);
    expect(a.shafts).toBe(4);
  });

  it('classifies looms by how many shafts the weave needs', () => {
    // Plain weave is the 2-shaft case specifically. A 2/2 twill needs 4 shafts,
    // so it is a shaft-loom weave -- calling it "plain" would be a domain error.
    expect(analyseDraft(plain()).loom).toBe('plain');
    expect(analyseDraft(twill([2], [2])).loom).toBe('shaft');
    expect(analyseDraft(satin(8, 3)).loom).toBe('shaft');

    // 64 distinct columns -> beyond any shaft loom -> must be a jacquard.
    const big = createMatrix(64, 64);
    for (let p = 0; p < 64; p++) for (let e = 0; e < 64; e++) big.bits[p * 64 + e] = e === p ? 1 : 0;
    expect(analyseDraft(big).loom).toBe('jacquard');
    expect(analyseDraft(big).shafts).toBe(64);
  });
});

describe('lift plan', () => {
  it('a plain weave alternates the two shafts', () => {
    const { shafts, plan } = liftPlan(plain());
    expect(shafts).toBe(2);
    expect([...plan]).toEqual([1, 0, 0, 1]); // pick 0 lifts shaft 1; pick 1 lifts shaft 2
  });

  it('a 2/2 twill lifts two adjacent shafts, walking one shaft per pick', () => {
    const { shafts, plan } = liftPlan(twill([2], [2]));
    expect(shafts).toBe(4);
    const rows = [];
    for (let p = 0; p < 4; p++) rows.push([...plan.slice(p * 4, p * 4 + 4)].join(''));
    expect(rows).toEqual(['1100', '0110', '0011', '1001']);
  });
});

describe('the draft round-trips', () => {
  // THE property. Reducing a weave to a loom setup and then weaving that setup
  // back out must return the weave you started with -- for EVERY weave, not
  // just the ones we thought to write a fixture for.
  it('matrix -> draft -> matrix is the identity, for any weave', () => {
    fc.assert(
      fc.property(arbMatrix(), (m) => {
        const draft = matrixToDraft(m);
        const back = draftToMatrix(draft, m.width, m.height);
        expect(equals(back, m)).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  it('the reduction is minimal: no two shafts lift identically', () => {
    fc.assert(
      fc.property(arbMatrix(), (m) => {
        const d = matrixToDraft(m);
        const seen = new Set<string>();
        for (let s = 0; s < d.shafts; s++) {
          // Reconstruct this shaft's lift pattern across all picks.
          let key = '';
          for (let p = 0; p < m.height; p++) {
            key += d.tieUp[d.treadling[p]! * d.shafts + s];
          }
          // Two shafts lifting identically on every pick could have been one
          // shaft, so the reduction would not have been minimal.
          expect(seen.has(key)).toBe(false);
          seen.add(key);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('never needs more shafts than there are ends', () => {
    fc.assert(
      fc.property(arbMatrix(), (m) => {
        expect(matrixToDraft(m).shafts).toBeLessThanOrEqual(m.width);
      }),
      { numRuns: 200 },
    );
  });

  it('round-trips the library weaves too', () => {
    const specs: WeaveSpec[] = [
      { kind: 'plain' },
      { kind: 'twill', up: [2], down: [2] },
      { kind: 'twill', up: [2, 1], down: [1, 2] },
      { kind: 'satin', harness: 8, move: 3 },
      { kind: 'basket', warpGroup: 3, weftGroup: 2 },
      {
        kind: 'derived',
        base: { kind: 'twill', up: [2], down: [2] },
        ops: [{ op: 'pointH', drop: 1 }],
      },
    ];
    for (const spec of specs) {
      const m = compile(spec);
      const back = draftToMatrix(matrixToDraft(m), m.width, m.height);
      expect(equals(back, m), JSON.stringify(spec)).toBe(true);
    }
  });
});

/** Random weaves, including degenerate ones. The engine must not care. */
function arbMatrix(): fc.Arbitrary<WeaveMatrix> {
  return fc
    .tuple(fc.integer({ min: 1, max: 16 }), fc.integer({ min: 1, max: 16 }))
    .chain(([w, h]) =>
      fc.array(fc.integer({ min: 0, max: 1 }), { minLength: w * h, maxLength: w * h }).map(
        (bits): WeaveMatrix => ({
          width: w,
          height: h,
          bits: Uint8Array.from(bits),
        }),
      ),
    );
}
