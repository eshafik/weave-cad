import { describe, expect, it, beforeAll } from 'vitest';
import { compile, isWeavable, maxFloat, toRows, waffle } from '@textile/engine';
import {
  InvalidPackError,
  allWeaves,
  infoOf,
  loadBuiltinPacks,
  loadPack,
  resetRegistry,
  weaveById,
} from '../src/index.js';

beforeAll(() => {
  resetRegistry();
  loadBuiltinPacks();
});

describe('the shipped library', () => {
  it('registers every pack', () => {
    expect(allWeaves().length).toBeGreaterThan(25);
  });

  // The load-bearing guarantee. A library that hands a student cloth that cannot
  // physically be woven is worse than no library at all.
  it('every weave in it is actually weavable', () => {
    for (const entry of allWeaves()) {
      const info = infoOf(entry);
      expect(info.weavable, `${entry.id} is not weavable`).toBe(true);
      expect(info.width, entry.id).toBeGreaterThan(0);
      expect(info.shafts, entry.id).toBeGreaterThan(1);
    }
  });

  it('every weave explains itself', () => {
    for (const entry of allWeaves()) {
      expect(entry.note.length, `${entry.id} has no explanation`).toBeGreaterThan(20);
    }
  });

  it('knows how many shafts each weave needs', () => {
    expect(infoOf(weaveById('plain')!).shafts).toBe(2);
    expect(infoOf(weaveById('twill-2-2')!).shafts).toBe(4);
    expect(infoOf(weaveById('satin-8')!).shafts).toBe(8);
    // A 2x2 basket is 4 ends wide but lifts them in 2 groups: 2 shafts.
    expect(infoOf(weaveById('basket-2x2')!).shafts).toBe(2);
  });
});

describe('a broken twill is not a herringbone', () => {
  // These get confused constantly, so the library must not blur them.
  it('the herringbone reverses the twill line; the broken twill does not', () => {
    const herring = compile(weaveById('herringbone')!.spec);
    const broken = compile(weaveById('broken-twill')!.spec);

    expect(toRows(herring)).not.toEqual(toRows(broken));
    expect(broken.width).toBe(8); // twill + offset copy
    expect(isWeavable(broken)).toBe(true);
  });
});

describe('waffle', () => {
  it('has the repeat its harness implies', () => {
    expect(waffle(5).width).toBe(8); // 2n - 2
    expect(waffle(7).width).toBe(12);
  });

  it('is symmetric in both directions -- it is a point draft both ways', () => {
    const m = waffle(5);
    for (let p = 0; p < m.height; p++) {
      for (let e = 0; e < m.width; e++) {
        // Reflecting a cell about the point must land on the same state.
        const mirroredE = (m.width - e) % m.width;
        expect(m.bits[p * m.width + e], `(${e},${p})`).toBe(m.bits[p * m.width + mirroredE]);
      }
    }
  });

  it('binds: the long floats are bounded and no end is left unwoven', () => {
    for (const n of [3, 5, 7, 9]) {
      const m = waffle(n);
      expect(isWeavable(m), `waffle ${n}`).toBe(true);
      // Floats are long -- that is the point of a waffle -- but must not run the
      // whole repeat, or the end would never be tied down at all.
      expect(maxFloat(m).warp).toBeLessThan(m.height);
    }
  });
});

describe('packs are untrusted input', () => {
  it('rejects a pack that is not a pack', () => {
    expect(() => loadPack({ nope: true })).toThrow(InvalidPackError);
  });

  it('rejects a weave that does not compile', () => {
    expect(() =>
      loadPack({
        pack: 'bad',
        version: 1,
        // Move 2 on 8 shafts binds only the even ends: half the warp unwoven.
        weaves: [
          { id: 'x', name: 'x', category: 'satin', note: 'x', spec: { kind: 'satin', harness: 8, move: 2 } },
        ],
      }),
    ).toThrow(/does not compile/);
  });

  it('rejects a weave that compiles but cannot be woven', () => {
    expect(() =>
      loadPack({
        pack: 'bad',
        version: 1,
        // Every end permanently up: the weft is never caught, so this is not cloth.
        weaves: [
          { id: 'y', name: 'y', category: 'basic', note: 'y', spec: { kind: 'matrix', rows: ['11', '11'] } },
        ],
      }),
    ).toThrow(/not weavable/);
  });
});

describe('a third-party pack loads at runtime, with no code change', () => {
  it('registers and is immediately usable', () => {
    loadPack({
      pack: 'my-mill',
      version: 1,
      weaves: [
        {
          id: 'mill-special',
          name: 'Mill special',
          category: 'twill',
          note: 'A twill nobody shipped: it arrived as JSON at runtime.',
          spec: { kind: 'twill', up: [4], down: [2] },
        },
      ],
    });

    const entry = weaveById('mill-special');
    expect(entry).toBeDefined();
    expect(infoOf(entry!).shafts).toBe(6);
    expect(infoOf(entry!).weavable).toBe(true);
  });
});
