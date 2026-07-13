import { describe, expect, it } from 'vitest';
import {
  type WeaveSpec,
  compile,
  draftOf,
  equals,
  matrixToDraft,
  toRows,
  twill,
  weaveDraft,
} from '../src/index.js';

/** The loom setup for a 2/2 twill, written the way a weaver would write it. */
const TWILL_DRAFT: WeaveSpec = {
  kind: 'draft',
  shafts: 4,
  treadles: 4,
  threading: [0, 1, 2, 3], // straight draw
  tieUp: ['1100', '0110', '0011', '1001'],
  treadling: [0, 1, 2, 3],
};

describe('a weave authored as a loom setup', () => {
  it('weaves the cloth that setup would produce', () => {
    expect(toRows(compile(TWILL_DRAFT))).toEqual(toRows(twill([2], [2])));
  });

  it('round-trips: reduce a weave to a setup, weave the setup, get the weave back', () => {
    const original = twill([3], [1]);
    const d = matrixToDraft(original);

    const tieUp: string[] = [];
    for (let t = 0; t < d.treadles; t++) {
      let row = '';
      for (let s = 0; s < d.shafts; s++) row += d.tieUp[t * d.shafts + s] ? '1' : '0';
      tieUp.push(row);
    }

    const spec: WeaveSpec = {
      kind: 'draft',
      shafts: d.shafts,
      treadles: d.treadles,
      threading: [...d.threading],
      tieUp,
      treadling: [...d.treadling],
    };
    expect(equals(weaveDraft(spec as Extract<WeaveSpec, { kind: 'draft' }>), original)).toBe(true);
  });

  it('changing the tie-up changes the cloth', () => {
    const before = compile(TWILL_DRAFT);
    // Untie treadle 1 from shaft 1: that pick now lifts only shaft 2.
    const edited: WeaveSpec = { ...TWILL_DRAFT, tieUp: ['0100', '0110', '0011', '1001'] };
    const after = compile(edited);

    expect(equals(after, before)).toBe(false);
    expect(toRows(after)[0]).toBe('0100'); // pick 0 now raises only end 1
  });

  it('rethreading an end changes which shaft lifts it', () => {
    // Thread every end on shaft 0: they now all lift together, so the cloth has
    // no interlacement across the warp at all -- solid bands, not cloth.
    const edited: WeaveSpec = { ...TWILL_DRAFT, threading: [0, 0, 0, 0] };
    expect(toRows(compile(edited))).toEqual(['1111', '0000', '0000', '1111']);
  });

  it('keeps the shafts the user authored, even ones an edit left empty', () => {
    // A 6-shaft setup that only actually uses 4: shaft reduction would say "4
    // shafts", but the user asked for 6 and their panes must not renumber.
    const spec: WeaveSpec = {
      kind: 'draft',
      shafts: 6,
      treadles: 4,
      threading: [0, 1, 2, 3],
      tieUp: ['110000', '011000', '001100', '100100'],
      treadling: [0, 1, 2, 3],
    };
    const shown = draftOf(spec, compile(spec));
    expect(shown.shafts).toBe(6); // as authored

    // ...while the analysis still tells the truth about what is really needed.
    expect(matrixToDraft(compile(spec)).shafts).toBe(4);
  });

  it('a weave never authored as a draft still gets one, by reduction', () => {
    const spec: WeaveSpec = { kind: 'twill', up: [2], down: [2] };
    const shown = draftOf(spec, compile(spec));
    expect(shown.shafts).toBe(4);
    expect([...shown.threading]).toEqual([0, 1, 2, 3]);
  });
});
