/**
 * Weaves are DATA, not code: a WeaveSpec is a small JSON object that compiles to
 * an interlacement matrix. The library ships as JSON packs, so adding a weave
 * never means adding a generator -- that is the whole extensibility bet.
 */
import { type WeaveMatrix, createMatrix, fromRows, set } from './matrix.js';
import { type TransformOp, applyOps } from './transforms.js';

export type TwillDirection = 'S' | 'Z';

export type WeaveSpec =
  /** An explicit matrix. What a hand-edited weave bakes down to. */
  | { kind: 'matrix'; rows: string[] }
  /**
   * A weave authored as a LOOM SETUP rather than as cloth: thread these ends on
   * these shafts, tie the treadles up like this, treadle in this order.
   *
   * The interlacement is still derived (compile() weaves it), so there is still
   * exactly one source of truth -- it is just expressed the way a weaver thinks.
   * Storing the draft rather than re-deriving it each edit is what keeps the
   * shafts from renumbering under the user's hands: shaft 3 stays shaft 3 even
   * if an edit temporarily makes it redundant.
   */
  | {
      kind: 'draft';
      shafts: number;
      treadles: number;
      threading: number[]; // end -> shaft
      tieUp: string[]; // one row per treadle, one char per shaft
      treadling: number[]; // pick -> treadle
    }
  | { kind: 'plain' }
  /**
   * `up`/`down` interleave into the classical notation: 2/2 is up[2] down[2];
   * 2/1/1/2 is up[2,1] down[1,2]. `step` is the shift per pick (usually 1).
   */
  | { kind: 'twill'; up: number[]; down: number[]; step?: number; dir?: TwillDirection }
  /**
   * `harness` is the repeat size, `move` the counter (satin move number).
   * `face: 'warp'` is satin (warp floats); `'weft'` is sateen.
   */
  /**
   * A REGULAR satin steps its binding point by a constant `move` each pick.
   * An IRREGULAR satin names the binding end for each pick outright -- which is
   * the only way to build the 4-end and 6-end satins, where no constant move is
   * coprime with the harness and a regular satin is therefore impossible.
   */
  | {
      kind: 'satin';
      harness: number;
      move?: number;
      points?: number[];
      face?: 'warp' | 'weft';
    }
  /** Plain weave with grouped threads. Matt/Panama are square baskets. */
  | { kind: 'basket'; warpGroup: number; weftGroup: number }
  /** Plain weave grouped in one direction only, giving a corded surface. */
  | { kind: 'rib'; axis: 'warp' | 'weft'; group: number }
  /**
   * Waffle (honeycomb-family): a point draft in BOTH directions, with the floats
   * lengthening toward the centre of the cell. The long floats are what let the
   * cloth pull up into ridges and hollows -- a waffle is supposed to be loose.
   * `harness` is the number of shafts; the repeat is 2*harness-2 square.
   */
  | { kind: 'waffle'; harness: number }
  /** Herringbone, chevron, diamond, broken twill: a base weave plus ops. */
  | { kind: 'derived'; base: WeaveSpec; ops: TransformOp[] }
  /**
   * A weave shown at a different repeat size, tiled or cropped to fit.
   *
   * This is a WRAPPER, not a bake, and that matters. If resizing baked the result
   * to a matrix, then growing a 4x4 twill to 8x8 one click at a time would tile
   * 4->5, then tile THAT to 6, and so on -- each step wrapping the previous one's
   * damage, so you would end up with mush instead of a twill. Keeping the base
   * intact means the size is just a number you can turn up and down freely.
   */
  | { kind: 'resize'; base: WeaveSpec; width: number; height: number };

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export function plain(): WeaveMatrix {
  return fromRows(['10', '01']);
}

export function twill(
  up: readonly number[],
  down: readonly number[],
  step = 1,
  dir: TwillDirection = 'Z',
): WeaveMatrix {
  if (up.length === 0 || down.length === 0) throw new RangeError('twill needs an up and a down');
  if (up.length !== down.length) throw new RangeError('twill up/down runs must pair up');
  if ([...up, ...down].some((n) => !Number.isInteger(n) || n < 1)) {
    throw new RangeError('twill runs must be positive integers');
  }

  // Build one repeat of the base row by interleaving the up and down runs.
  const base: (0 | 1)[] = [];
  for (let i = 0; i < up.length; i++) {
    for (let k = 0; k < up[i]!; k++) base.push(1);
    for (let k = 0; k < down[i]!; k++) base.push(0);
  }
  const n = base.length;

  // A Z twill (right-hand) shifts the row one step to the right each pick, so
  // the twill line climbs to the right. S is its mirror.
  const sign = dir === 'Z' ? 1 : -1;
  const m = createMatrix(n, n);
  for (let p = 0; p < n; p++) {
    for (let e = 0; e < n; e++) {
      const i = (((e - sign * step * p) % n) + n) % n;
      set(m, e, p, base[i]!);
    }
  }
  return m;
}

export function satin(harness: number, move: number, face: 'warp' | 'weft' = 'warp'): WeaveMatrix {
  if (harness < 4) throw new RangeError('a satin needs at least 4 ends');
  if (gcd(move, harness) !== 1) {
    throw new RangeError(
      `satin move ${move} shares a factor with harness ${harness}: the binding points ` +
        `would fall on a subset of the ends, leaving some ends unwoven`,
    );
  }

  const m = createMatrix(harness, harness);
  const ground: 0 | 1 = face === 'warp' ? 1 : 0;
  const bind: 0 | 1 = face === 'warp' ? 0 : 1;
  m.bits.fill(ground);
  for (let p = 0; p < harness; p++) set(m, (p * move) % harness, p, bind);
  return m;
}

/**
 * An irregular satin, given its binding point for each pick outright.
 *
 * This is not a curiosity: for a 4-end or 6-end satin there IS no valid regular
 * move (every candidate shares a factor with the harness), so the only way to
 * build one is to name the points. The classic 4-end irregular satin binds on
 * ends 1, 3, 2, 4 -- which no constant step can produce.
 */
export function satinIrregular(
  harness: number,
  points: readonly number[],
  face: 'warp' | 'weft' = 'warp',
): WeaveMatrix {
  if (points.length !== harness) {
    throw new RangeError(`an irregular satin needs one binding point per pick (${harness})`);
  }
  // Every end must bind exactly once, or some end is never woven in.
  const seen = new Set(points.map((p) => ((p % harness) + harness) % harness));
  if (seen.size !== harness) {
    throw new RangeError('an irregular satin must bind each end exactly once');
  }

  const m = createMatrix(harness, harness);
  const ground: 0 | 1 = face === 'warp' ? 1 : 0;
  const bind: 0 | 1 = face === 'warp' ? 0 : 1;
  m.bits.fill(ground);
  for (let p = 0; p < harness; p++) set(m, points[p]!, p, bind);
  return m;
}

/** A regular satin also avoids moves of 1 and harness-1, which merely give a twill. */
export function isRegularSatin(harness: number, move: number): boolean {
  return gcd(move, harness) === 1 && move !== 1 && move !== harness - 1;
}

export function basket(warpGroup: number, weftGroup: number): WeaveMatrix {
  if (warpGroup < 1 || weftGroup < 1) throw new RangeError('basket groups must be >= 1');
  const m = createMatrix(warpGroup * 2, weftGroup * 2);
  for (let p = 0; p < m.height; p++) {
    for (let e = 0; e < m.width; e++) {
      const cell = Math.floor(e / warpGroup) + Math.floor(p / weftGroup);
      set(m, e, p, cell % 2 === 0 ? 1 : 0);
    }
  }
  return m;
}

export function rib(axis: 'warp' | 'weft', group: number): WeaveMatrix {
  if (group < 1) throw new RangeError('rib group must be >= 1');
  // A warp rib groups the ends, giving a cord that runs across the fabric.
  return axis === 'warp' ? basket(group, 1) : basket(1, group);
}

/**
 * Waffle weave.
 *
 * Threaded and treadled on a point draft (1,2,3,4,5,4,3,2 for 5 shafts), so both
 * ends and picks have a "distance from the point" -- call it pt. An intersection
 * is warp-up when those two distances together reach the centre of the cell:
 *
 *   warpUp  <=>  pt(end) + pt(pick) >= harness-1
 *
 * ...with the single deepest intersection excluded, which is the binding point
 * that stops the longest float running right round the repeat and leaving an end
 * unwoven. That exclusion is not cosmetic: without it the centre pick floats over
 * every end and the cloth falls apart.
 *
 * The result is concentric diamonds of lengthening floats -- the cell walls and
 * hollow that give waffle its texture.
 */
export function waffle(harness: number): WeaveMatrix {
  if (harness < 3) throw new RangeError('a waffle needs at least 3 shafts');
  const n = 2 * harness - 2; // the point draft repeat

  // Distance from the point: 0,1,2,...,harness-1,...,2,1
  const pt = (i: number): number => {
    const k = ((i % n) + n) % n;
    return k < harness ? k : n - k;
  };

  const m = createMatrix(n, n);
  const deepest = 2 * (harness - 1);
  for (let p = 0; p < n; p++) {
    for (let e = 0; e < n; e++) {
      const sum = pt(e) + pt(p);
      set(m, e, p, sum >= harness - 1 && sum < deepest ? 1 : 0);
    }
  }
  return m;
}

const cache = new Map<string, WeaveMatrix>();

export function compile(spec: WeaveSpec): WeaveMatrix {
  const key = JSON.stringify(spec);
  const hit = cache.get(key);
  if (hit) return hit;

  const m = compileUncached(spec);
  cache.set(key, m);
  return m;
}

/**
 * Weave the cloth that a loom set up this way would produce:
 *
 *   warpUp(end, pick) = tieUp[ treadling[pick] ][ threading[end] ]
 *
 * An end raised on this pick means the warp passes over the weft. That single
 * line is the whole of how a shaft loom works.
 */
export function weaveDraft(spec: Extract<WeaveSpec, { kind: 'draft' }>): WeaveMatrix {
  const width = spec.threading.length;
  const height = spec.treadling.length;
  if (width < 1 || height < 1) throw new RangeError('a draft needs ends and picks');

  const m = createMatrix(width, height);
  for (let p = 0; p < height; p++) {
    const treadle = spec.treadling[p] ?? 0;
    const row = spec.tieUp[treadle] ?? '';
    for (let e = 0; e < width; e++) {
      const shaft = spec.threading[e] ?? 0;
      set(m, e, p, row[shaft] === '1' ? 1 : 0);
    }
  }
  return m;
}

function compileUncached(spec: WeaveSpec): WeaveMatrix {
  switch (spec.kind) {
    case 'matrix':
      return fromRows(spec.rows);
    case 'draft':
      return weaveDraft(spec);
    case 'plain':
      return plain();
    case 'twill':
      return twill(spec.up, spec.down, spec.step ?? 1, spec.dir ?? 'Z');
    case 'satin':
      return spec.points
        ? satinIrregular(spec.harness, spec.points, spec.face ?? 'warp')
        : satin(spec.harness, spec.move ?? 2, spec.face ?? 'warp');
    case 'basket':
      return basket(spec.warpGroup, spec.weftGroup);
    case 'rib':
      return rib(spec.axis, spec.group);
    case 'waffle':
      return waffle(spec.harness);
    case 'derived':
      return applyOps(compile(spec.base), spec.ops);
    case 'resize':
      return resizeTo(compile(spec.base), spec.width, spec.height);
  }
}

/** Tile (or crop) a weave to a new repeat size. Growing a twill gives more twill. */
export function resizeTo(m: WeaveMatrix, width: number, height: number): WeaveMatrix {
  const out = createMatrix(width, height);
  for (let p = 0; p < height; p++) {
    for (let e = 0; e < width; e++) {
      set(out, e, p, m.bits[(p % m.height) * m.width + (e % m.width)] ? 1 : 0);
    }
  }
  return out;
}
