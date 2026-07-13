/**
 * Rectangular regions of a weave: what a selection marquee operates on.
 *
 * All pure, all returning new matrices. The editor's copy/cut/paste/duplicate
 * and its "mirror just this bit" are all this file plus a rectangle.
 */
import { type WeaveMatrix, at, cloneMatrix, createMatrix, set } from './matrix.js';

/** Half-open in neither direction: both corners are INSIDE the selection. */
export interface Region {
  end0: number;
  pick0: number;
  end1: number;
  pick1: number;
}

/** A selection dragged right-to-left or top-to-bottom is still a selection. */
export function normalise(r: Region): Region {
  return {
    end0: Math.min(r.end0, r.end1),
    pick0: Math.min(r.pick0, r.pick1),
    end1: Math.max(r.end0, r.end1),
    pick1: Math.max(r.pick0, r.pick1),
  };
}

export function regionWidth(r: Region): number {
  const n = normalise(r);
  return n.end1 - n.end0 + 1;
}

export function regionHeight(r: Region): number {
  const n = normalise(r);
  return n.pick1 - n.pick0 + 1;
}

export function contains(r: Region, end: number, pick: number): boolean {
  const n = normalise(r);
  return end >= n.end0 && end <= n.end1 && pick >= n.pick0 && pick <= n.pick1;
}

/** Lift a rectangle out as a weave in its own right. This is Copy. */
export function extract(m: WeaveMatrix, region: Region): WeaveMatrix {
  const r = normalise(region);
  const out = createMatrix(regionWidth(r), regionHeight(r));
  for (let p = 0; p < out.height; p++) {
    for (let e = 0; e < out.width; e++) {
      set(out, e, p, at(m, r.end0 + e, r.pick0 + p));
    }
  }
  return out;
}

/**
 * Stamp one weave into another at a point. This is Paste.
 *
 * Anything falling outside the target is CLIPPED, not wrapped. Wrapping would
 * quietly scribble on the far side of the repeat, which is never what someone
 * pasting near an edge means.
 */
export function blit(
  target: WeaveMatrix,
  source: WeaveMatrix,
  end: number,
  pick: number,
): WeaveMatrix {
  const out = cloneMatrix(target);
  for (let p = 0; p < source.height; p++) {
    for (let e = 0; e < source.width; e++) {
      const te = end + e;
      const tp = pick + p;
      if (te < 0 || te >= out.width || tp < 0 || tp >= out.height) continue;
      set(out, te, tp, at(source, e, p));
    }
  }
  return out;
}

/** Set every intersection in the region. This is Delete (bit 0) or Fill (bit 1). */
export function fillRegionWith(m: WeaveMatrix, region: Region, bit: 0 | 1): WeaveMatrix {
  const r = normalise(region);
  const out = cloneMatrix(m);
  for (let p = r.pick0; p <= r.pick1; p++) {
    for (let e = r.end0; e <= r.end1; e++) {
      if (e < 0 || e >= out.width || p < 0 || p >= out.height) continue;
      set(out, e, p, bit);
    }
  }
  return out;
}

/**
 * Apply a transform to just the selected rectangle, leaving the rest alone.
 *
 * The transform must not change the rectangle's SHAPE, or it could not be put
 * back where it came from -- so a rotate90 of a non-square selection is refused
 * rather than silently resized. (Rotating the whole weave is a different
 * operation and is allowed to change its dimensions.)
 */
export function transformRegion(
  m: WeaveMatrix,
  region: Region,
  transform: (sub: WeaveMatrix) => WeaveMatrix,
): WeaveMatrix {
  const r = normalise(region);
  const sub = extract(m, r);
  const done = transform(sub);

  if (done.width !== sub.width || done.height !== sub.height) {
    throw new RangeError(
      `that transform changes a ${sub.width}x${sub.height} selection to ` +
        `${done.width}x${done.height}, so it will not fit back into the selection`,
    );
  }
  return blit(m, done, r.end0, r.pick0);
}
