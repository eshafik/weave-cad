/**
 * The interlacement matrix is the single source of truth for a weave.
 *
 * A bit of 1 means WARP UP at that intersection: the warp end crosses over the
 * weft pick. 0 means the weft is on top. Everything else in the product --
 * the draft, the lift plan, the fabric render, the animation -- is derived
 * from this.
 *
 * Storage is row-major, indexed [pick][end], in a Uint8Array so it uploads to
 * a GL R8 texture with no conversion and transfers to a Worker for free.
 */
export interface WeaveMatrix {
  readonly width: number; // ends in one weave repeat
  readonly height: number; // picks in one weave repeat
  readonly bits: Uint8Array; // length === width * height
}

export const MAX_REPEAT = 4096;

export function createMatrix(width: number, height: number): WeaveMatrix {
  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    throw new RangeError('weave repeat must be integral');
  }
  if (width < 1 || height < 1 || width > MAX_REPEAT || height > MAX_REPEAT) {
    throw new RangeError(`weave repeat out of range: ${width}x${height}`);
  }
  return { width, height, bits: new Uint8Array(width * height) };
}

/** Wraps out-of-range indices, so callers can sample an infinite fabric. */
export function at(m: WeaveMatrix, end: number, pick: number): 0 | 1 {
  const e = ((end % m.width) + m.width) % m.width;
  const p = ((pick % m.height) + m.height) % m.height;
  return m.bits[p * m.width + e] ? 1 : 0;
}

export function set(m: WeaveMatrix, end: number, pick: number, bit: 0 | 1): void {
  const e = ((end % m.width) + m.width) % m.width;
  const p = ((pick % m.height) + m.height) % m.height;
  m.bits[p * m.width + e] = bit;
}

export function toggle(m: WeaveMatrix, end: number, pick: number): void {
  set(m, end, pick, at(m, end, pick) ? 0 : 1);
}

export function cloneMatrix(m: WeaveMatrix): WeaveMatrix {
  return { width: m.width, height: m.height, bits: new Uint8Array(m.bits) };
}

export function equals(a: WeaveMatrix, b: WeaveMatrix): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  for (let i = 0; i < a.bits.length; i++) if (a.bits[i] !== b.bits[i]) return false;
  return true;
}

/**
 * Fixture/debug helper. Rows are picks, top row is pick 0.
 * '1'/'x'/'X'/'#' = warp up, anything else = weft up.
 *
 *   fromRows(['1100', '0110', '0011', '1001'])  // 2/2 twill
 */
export function fromRows(rows: readonly string[]): WeaveMatrix {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  if (height === 0 || width === 0) throw new RangeError('empty weave');
  if (rows.some((r) => r.length !== width)) throw new RangeError('ragged weave rows');

  const m = createMatrix(width, height);
  for (let p = 0; p < height; p++) {
    const row = rows[p]!;
    for (let e = 0; e < width; e++) {
      const c = row[e]!;
      m.bits[p * width + e] = c === '1' || c === 'x' || c === 'X' || c === '#' ? 1 : 0;
    }
  }
  return m;
}

export function toRows(m: WeaveMatrix): string[] {
  const rows: string[] = [];
  for (let p = 0; p < m.height; p++) {
    let row = '';
    for (let e = 0; e < m.width; e++) row += m.bits[p * m.width + e] ? '1' : '0';
    rows.push(row);
  }
  return rows;
}

/**
 * Longest run of consecutive same-state intersections along each direction.
 * Long floats mean a slack, snag-prone fabric -- the UI warns on these, and
 * satins live or die by them.
 */
export function maxFloat(m: WeaveMatrix): { warp: number; weft: number } {
  const { width, height, bits } = m;
  let warp = 0;
  let weft = 0;

  // Indexed directly, not through at(): that wraps with two modulos per call, and
  // on a jacquard-sized repeat the modulos cost more than the work.
  //
  // Runs are measured over TWO laps, because a float can straddle the seam of the
  // repeat -- a warp float that ends at the last pick and continues at the first
  // is one float, not two. The result is capped at the repeat length, since a run
  // longer than the repeat is a thread that never binds at all.

  // Warp floats run down a column: one end, across the picks. A run here cannot
  // exceed the repeat HEIGHT.
  for (let e = 0; e < width; e++) {
    let upRun = 0;
    let downRun = 0;
    for (let i = 0; i < height * 2; i++) {
      const p = i < height ? i : i - height;
      if (bits[p * width + e]) {
        upRun++;
        downRun = 0;
        if (upRun > warp) warp = Math.min(upRun, height);
      } else {
        downRun++;
        upRun = 0;
        if (downRun > weft) weft = Math.min(downRun, height);
      }
    }
  }

  // Weft floats run across a row: one pick, across the ends. A run here cannot
  // exceed the repeat WIDTH -- capping both by the height, as I first wrote it,
  // silently shortens every float on a wide, shallow weave.
  for (let p = 0; p < height; p++) {
    const row = p * width;
    let upRun = 0;
    let downRun = 0;
    for (let i = 0; i < width * 2; i++) {
      const e = i < width ? i : i - width;
      if (bits[row + e]) {
        upRun++;
        downRun = 0;
        if (upRun > warp) warp = Math.min(upRun, width);
      } else {
        downRun++;
        upRun = 0;
        if (downRun > weft) weft = Math.min(downRun, width);
      }
    }
  }

  return { warp, weft };
}

/** Every end must interlace at least once, or it is not woven in at all. */
export function isWeavable(m: WeaveMatrix): boolean {
  for (let e = 0; e < m.width; e++) {
    let up = 0;
    for (let p = 0; p < m.height; p++) up += at(m, e, p);
    if (up === 0 || up === m.height) return false;
  }
  for (let p = 0; p < m.height; p++) {
    let up = 0;
    for (let e = 0; e < m.width; e++) up += at(m, e, p);
    if (up === 0 || up === m.width) return false;
  }
  return true;
}
