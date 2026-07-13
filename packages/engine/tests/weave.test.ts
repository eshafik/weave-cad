import { describe, expect, it } from 'vitest';
import {
  at,
  basket,
  compile,
  equals,
  fromRows,
  invert,
  isRegularSatin,
  isWeavable,
  maxFloat,
  mirrorH,
  plain,
  rotate90,
  satin,
  shift,
  toRows,
  twill,
  type WeaveMatrix,
} from '../src/index.js';

/**
 * Two weaves are the same cloth if one is a translation of the other -- where
 * the repeat happens to start is an arbitrary choice of origin, not a property
 * of the fabric.
 */
function equalUpToShift(a: WeaveMatrix, b: WeaveMatrix): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  for (let dy = 0; dy < a.height; dy++)
    for (let dx = 0; dx < a.width; dx++) if (equals(a, shift(b, dx, dy))) return true;
  return false;
}

describe('plain weave', () => {
  it('is the 2x2 alternation', () => {
    expect(toRows(plain())).toEqual(['10', '01']);
  });

  it('floats are 1 in both directions -- nothing floats in a plain weave', () => {
    expect(maxFloat(plain())).toEqual({ warp: 1, weft: 1 });
  });
});

describe('twill', () => {
  // Textbook 2/2 Z twill: the twill line climbs to the right, one end per pick.
  it('2/2 Z matches the textbook matrix', () => {
    expect(toRows(twill([2], [2]))).toEqual(['1100', '0110', '0011', '1001']);
  });

  it('3/1 Z is warp-faced: three warp up, one down', () => {
    expect(toRows(twill([3], [1]))).toEqual(['1110', '0111', '1011', '1101']);
  });

  it('1/3 is the reverse side of 3/1 -- but only up to a phase shift', () => {
    // Turning the cloth over swaps warp-up for weft-up, which is invert(). The
    // resulting matrix is a 1/3 twill, but it does not start on the same end:
    // the twill line is in a different phase. Asserting exact equality here is
    // the easy mistake, and it is wrong.
    expect(equalUpToShift(invert(twill([3], [1])), twill([1], [3]))).toBe(true);
  });

  it('S twill is the mirror of Z twill, up to a phase shift', () => {
    expect(equalUpToShift(twill([2], [2], 1, 'S'), mirrorH(twill([2], [2], 1, 'Z')))).toBe(true);
  });

  // The property that actually matters: which way the twill line leans.
  it('a Z twill line climbs to the right, an S twill to the left', () => {
    const z = twill([2], [2], 1, 'Z');
    for (let p = 0; p < z.height; p++)
      for (let e = 0; e < z.width; e++) expect(at(z, e + 1, p + 1)).toBe(at(z, e, p));

    const s = twill([2], [2], 1, 'S');
    for (let p = 0; p < s.height; p++)
      for (let e = 0; e < s.width; e++) expect(at(s, e - 1, p + 1)).toBe(at(s, e, p));
  });

  it('a fancy twill takes multiple runs: 2/1/1/2', () => {
    const m = twill([2, 1], [1, 2]);
    expect(m.width).toBe(6); // 2+1+1+2
    expect(toRows(m)[0]).toBe('110100');
  });

  it('max warp float of a 3/1 twill is 3', () => {
    expect(maxFloat(twill([3], [1])).warp).toBe(3);
  });
});

/** The one end per pick where a warp-faced satin ties down. */
function bindingEnd(m: WeaveMatrix, pick: number): number {
  for (let e = 0; e < m.width; e++) if (at(m, e, pick) === 0) return e;
  throw new Error(`pick ${pick} never binds`);
}

describe('satin', () => {
  // 5-end satin, move 2: binding points step 2 ends per pick -> 0, 2, 4, 1, 3.
  it('5-harness satin with move 2 matches the textbook', () => {
    expect(toRows(satin(5, 2))).toEqual(['01111', '11011', '11110', '10111', '11101']);
  });

  // The point of a satin is a smooth face: no binding point may touch another,
  // or the yarn ties down twice in a row and you get a twill line instead.
  it('no two binding points are adjacent', () => {
    const m = satin(5, 2);
    for (let p = 0; p < 5; p++) {
      const here = bindingEnd(m, p);
      const next = bindingEnd(m, (p + 1) % 5);
      const gap = Math.abs(here - next);
      expect(Math.min(gap, 5 - gap)).toBeGreaterThan(1);
    }
  });

  it('sateen is the weft-faced inverse', () => {
    const s = satin(5, 2, 'warp');
    const t = satin(5, 2, 'weft');
    for (let i = 0; i < s.bits.length; i++) expect(s.bits[i]).toBe(t.bits[i] ? 0 : 1);
  });

  it('every end binds exactly once per repeat', () => {
    for (const [h, move] of [
      [5, 2],
      [5, 3],
      [8, 3],
      [8, 5],
    ] as const) {
      const m = satin(h, move);
      for (let e = 0; e < h; e++) {
        let down = 0;
        for (let p = 0; p < h; p++) if (m.bits[p * h + e] === 0) down++;
        expect(down, `end ${e} of ${h}-end satin move ${move}`).toBe(1);
      }
      expect(isWeavable(m)).toBe(true);
    }
  });

  it('rejects a move that shares a factor with the harness', () => {
    // move 2 on 8 ends would bind only the even ends: half the warp never woven.
    expect(() => satin(8, 2)).toThrow(/shares a factor/);
  });

  it('knows a move of 1 gives a twill, not a regular satin', () => {
    expect(isRegularSatin(5, 1)).toBe(false);
    expect(isRegularSatin(5, 4)).toBe(false);
    expect(isRegularSatin(5, 2)).toBe(true);
    expect(isRegularSatin(8, 3)).toBe(true);
  });
});

describe('basket', () => {
  it('2x2 basket doubles the plain weave', () => {
    expect(toRows(basket(2, 2))).toEqual(['1100', '1100', '0011', '0011']);
  });
});

describe('floats', () => {
  // A weft float runs ACROSS the ends, so it is bounded by the repeat's WIDTH,
  // not its height. Capping both by the height (which I briefly did while
  // optimising) silently shortens every float on a wide, shallow weave -- and
  // float length is what tells a weaver whether the cloth will snag.
  it('a float is bounded by the axis it runs along, not the other one', () => {
    // 6 ends x 2 picks. The first pick is warp-up all the way across: a 6-thread
    // warp float, longer than the repeat is tall.
    const wide = fromRows(['111111', '010101']);
    expect(maxFloat(wide).warp).toBe(6);
  });

  it('a float that straddles the seam of the repeat is one float, not two', () => {
    // Warp up at the last pick and again at the first: those are contiguous,
    // because the repeat is cyclic.
    const m = fromRows(['1000', '0000', '0000', '1000']);
    expect(maxFloat(m).warp).toBe(2);
  });
});

describe('transforms', () => {
  const m = twill([2], [2]);

  it('mirrorH is an involution', () => {
    expect(toRows(mirrorH(mirrorH(m)))).toEqual(toRows(m));
  });

  it('rotate90 four times is the identity', () => {
    expect(toRows(rotate90(rotate90(rotate90(rotate90(m)))))).toEqual(toRows(m));
  });
});

describe('derived weaves compile from data alone', () => {
  it('herringbone is a twill plus a point reversal -- no bespoke generator', () => {
    const herringbone = compile({
      kind: 'derived',
      base: { kind: 'twill', up: [2], down: [2] },
      ops: [{ op: 'pointH', drop: 1 }],
    });
    // 4 ends, mirrored, one turning end dropped -> 7 ends wide.
    expect(herringbone.width).toBe(7);
    expect(herringbone.height).toBe(4);
    expect(isWeavable(herringbone)).toBe(true);
  });
});

describe('matrix fixtures', () => {
  it('round-trips rows', () => {
    const rows = ['1100', '0110', '0011', '1001'];
    expect(toRows(fromRows(rows))).toEqual(rows);
  });
});
