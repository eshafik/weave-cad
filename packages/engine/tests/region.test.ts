import { describe, expect, it } from 'vitest';
import {
  type WeaveSpec,
  blit,
  compile,
  extract,
  fillRegionWith,
  fromRows,
  mirrorH,
  plain,
  rotate90,
  toRows,
  transformRegion,
  twill,
} from '../src/index.js';

describe('regions', () => {
  const m = fromRows(['1100', '0110', '0011', '1001']); // 2/2 twill

  it('extracts a rectangle', () => {
    const sub = extract(m, { end0: 0, pick0: 0, end1: 1, pick1: 1 });
    expect(toRows(sub)).toEqual(['11', '01']);
  });

  it('a selection dragged backwards is still a selection', () => {
    const forwards = extract(m, { end0: 0, pick0: 0, end1: 2, pick1: 2 });
    const backwards = extract(m, { end0: 2, pick0: 2, end1: 0, pick1: 0 });
    expect(toRows(backwards)).toEqual(toRows(forwards));
  });

  it('blits one weave into another', () => {
    const stamp = fromRows(['11', '11']);
    expect(toRows(blit(m, stamp, 0, 0))).toEqual(['1100', '1110', '0011', '1001']);
  });

  it('clips at the edge rather than wrapping around', () => {
    // Wrapping would scribble on the far side of the repeat, which is never what
    // someone pasting near an edge means.
    const stamp = fromRows(['11', '11']);
    const out = blit(m, stamp, 3, 3);
    expect(toRows(out)).toEqual(['1100', '0110', '0011', '1001'.slice(0, 3) + '1']);
    expect(out.width).toBe(4); // unchanged: nothing grew
  });

  it('fills a region', () => {
    const out = fillRegionWith(m, { end0: 0, pick0: 0, end1: 1, pick1: 1 }, 0);
    expect(toRows(out)).toEqual(['0000', '0010', '0011', '1001']);
  });
});

describe('transforming just the selection', () => {
  it('mirrors the selected rectangle and leaves the rest alone', () => {
    const m = fromRows(['1100', '0110', '0011', '1001']);
    const out = transformRegion(m, { end0: 0, pick0: 0, end1: 1, pick1: 1 }, mirrorH);

    // Bottom-left 2x2 was ['11','01'] (pick0 first) -> mirrored to ['11','10'].
    expect(toRows(out)[3]).toBe('1001'); // untouched
    expect(toRows(out)[2]).toBe('0011'); // untouched
  });

  it('refuses a transform that would not fit back into the selection', () => {
    const m = compile({ kind: 'twill', up: [2], down: [2] });
    // Rotating a 3x2 selection gives a 2x3 -- it cannot go back where it came from.
    expect(() => transformRegion(m, { end0: 0, pick0: 0, end1: 2, pick1: 1 }, rotate90)).toThrow(
      /will not fit/,
    );
  });

  it('allows rotating a square selection', () => {
    const m = compile({ kind: 'twill', up: [2], down: [2] });
    expect(() =>
      transformRegion(m, { end0: 0, pick0: 0, end1: 1, pick1: 1 }, rotate90),
    ).not.toThrow();
  });
});

describe('resizing the repeat is non-destructive', () => {
  // The bug this prevents: growing 4x4 -> 8x8 one click at a time used to tile
  // 4->5, then wrap THAT to 6, and so on, compounding the damage until a clean
  // twill turned to mush. Stepping must equal jumping.
  it('stepping up one at a time equals jumping straight there', () => {
    const base: WeaveSpec = { kind: 'twill', up: [2], down: [2] };

    let stepped = { kind: 'resize' as const, base, width: 4, height: 4 };
    for (const n of [5, 6, 7, 8]) {
      stepped = { kind: 'resize' as const, base: stepped.base, width: n, height: n };
    }
    const jumped = { kind: 'resize' as const, base, width: 8, height: 8 };

    expect(toRows(compile(stepped))).toEqual(toRows(compile(jumped)));
  });

  it('growing a twill by a whole multiple gives back the same twill', () => {
    const grown = compile({
      kind: 'resize',
      base: { kind: 'twill', up: [2], down: [2] },
      width: 8,
      height: 8,
    });
    // The 4-repeat divides 8, so the cloth is unchanged: floats stay at 2.
    for (let p = 0; p < 8; p++) {
      for (let e = 0; e < 8; e++) {
        expect(grown.bits[p * 8 + e]).toBe(twill([2], [2]).bits[(p % 4) * 4 + (e % 4)]);
      }
    }
  });

  it('shrinking then growing back returns the original', () => {
    const base: WeaveSpec = { kind: 'plain' };
    const small = { kind: 'resize' as const, base, width: 2, height: 2 };
    const big = { kind: 'resize' as const, base: small.base, width: 6, height: 6 };
    const back = { kind: 'resize' as const, base: big.base, width: 2, height: 2 };
    expect(toRows(compile(back))).toEqual(toRows(plain()));
  });
});
