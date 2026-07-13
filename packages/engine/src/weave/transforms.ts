/**
 * Matrix transforms. These are simultaneously (a) the custom-editor toolbar and
 * (b) the derivation ops that turn a twill into a herringbone, so they live in
 * the engine rather than the UI.
 */
import { type WeaveMatrix, at, createMatrix, set } from './matrix.js';

export type TransformOp =
  | { op: 'mirrorH' } // reflect across the vertical axis (end order reversed)
  | { op: 'mirrorV' } // reflect across the horizontal axis (pick order reversed)
  | { op: 'rotate90' }
  | { op: 'rotate180' }
  | { op: 'rotate270' }
  | { op: 'transpose' } // swap warp and weft roles
  | { op: 'invert' } // warp-face <-> weft-face
  | { op: 'shift'; dx: number; dy: number }
  | { op: 'tile'; nx: number; ny: number }
  /** Reflect and append: the operation that makes a herringbone from a twill. */
  | { op: 'pointH'; drop?: number }
  | { op: 'pointV'; drop?: number }
  /**
   * Offset and append: what makes a BROKEN twill.
   *
   * A herringbone reverses the twill line (mirror). A broken twill does not --
   * the line keeps running the same way, but jumps at the break. Confusing the
   * two is a classic mistake, and they look quite different in cloth.
   */
  | { op: 'breakH'; shift?: number };

export function mirrorH(m: WeaveMatrix): WeaveMatrix {
  const out = createMatrix(m.width, m.height);
  for (let p = 0; p < m.height; p++)
    for (let e = 0; e < m.width; e++) set(out, e, p, at(m, m.width - 1 - e, p));
  return out;
}

export function mirrorV(m: WeaveMatrix): WeaveMatrix {
  const out = createMatrix(m.width, m.height);
  for (let p = 0; p < m.height; p++)
    for (let e = 0; e < m.width; e++) set(out, e, p, at(m, e, m.height - 1 - p));
  return out;
}

export function transpose(m: WeaveMatrix): WeaveMatrix {
  const out = createMatrix(m.height, m.width);
  for (let p = 0; p < m.height; p++)
    for (let e = 0; e < m.width; e++) set(out, p, e, at(m, e, p));
  return out;
}

/** Counter-clockwise. */
export function rotate90(m: WeaveMatrix): WeaveMatrix {
  const out = createMatrix(m.height, m.width);
  for (let p = 0; p < m.height; p++)
    for (let e = 0; e < m.width; e++) set(out, p, m.width - 1 - e, at(m, e, p));
  return out;
}

export function rotate180(m: WeaveMatrix): WeaveMatrix {
  return mirrorH(mirrorV(m));
}

export function rotate270(m: WeaveMatrix): WeaveMatrix {
  return rotate90(rotate180(m));
}

/** Swaps warp-up and weft-up: turns a 3/1 twill into a 1/3. */
export function invert(m: WeaveMatrix): WeaveMatrix {
  const out = createMatrix(m.width, m.height);
  for (let i = 0; i < m.bits.length; i++) out.bits[i] = m.bits[i] ? 0 : 1;
  return out;
}

export function shift(m: WeaveMatrix, dx: number, dy: number): WeaveMatrix {
  const out = createMatrix(m.width, m.height);
  for (let p = 0; p < m.height; p++)
    for (let e = 0; e < m.width; e++) set(out, e, p, at(m, e - dx, p - dy));
  return out;
}

export function tile(m: WeaveMatrix, nx: number, ny: number): WeaveMatrix {
  const out = createMatrix(m.width * nx, m.height * ny);
  for (let p = 0; p < out.height; p++)
    for (let e = 0; e < out.width; e++) set(out, e, p, at(m, e, p));
  return out;
}

/**
 * Point draft across the warp: the weave, then its mirror appended.
 * `drop` removes the duplicated turning ends, which is what stops a herringbone
 * showing a doubled thread at the reversal -- a real weaver notices immediately.
 */
export function pointH(m: WeaveMatrix, drop = 1): WeaveMatrix {
  const mirrored = mirrorH(m);
  const w = m.width + m.width - drop;
  const out = createMatrix(w, m.height);
  for (let p = 0; p < m.height; p++) {
    for (let e = 0; e < m.width; e++) set(out, e, p, at(m, e, p));
    for (let e = drop; e < m.width; e++) set(out, m.width + e - drop, p, at(mirrored, e, p));
  }
  return out;
}

export function pointV(m: WeaveMatrix, drop = 1): WeaveMatrix {
  return transpose(pointH(transpose(m), drop));
}

/**
 * The weave, then a vertically offset copy of it. The twill line keeps its
 * direction but steps at the join -- a broken twill, not a herringbone.
 */
export function breakH(m: WeaveMatrix, shiftBy = Math.floor(m.height / 2)): WeaveMatrix {
  const offset = shift(m, 0, shiftBy);
  const out = createMatrix(m.width * 2, m.height);
  for (let p = 0; p < m.height; p++) {
    for (let e = 0; e < m.width; e++) {
      set(out, e, p, at(m, e, p));
      set(out, m.width + e, p, at(offset, e, p));
    }
  }
  return out;
}

export function applyOp(m: WeaveMatrix, op: TransformOp): WeaveMatrix {
  switch (op.op) {
    case 'mirrorH':
      return mirrorH(m);
    case 'mirrorV':
      return mirrorV(m);
    case 'rotate90':
      return rotate90(m);
    case 'rotate180':
      return rotate180(m);
    case 'rotate270':
      return rotate270(m);
    case 'transpose':
      return transpose(m);
    case 'invert':
      return invert(m);
    case 'shift':
      return shift(m, op.dx, op.dy);
    case 'tile':
      return tile(m, op.nx, op.ny);
    case 'pointH':
      return pointH(m, op.drop ?? 1);
    case 'pointV':
      return pointV(m, op.drop ?? 1);
    case 'breakH':
      return breakH(m, op.shift ?? Math.floor(m.height / 2));
  }
}

export function applyOps(m: WeaveMatrix, ops: readonly TransformOp[]): WeaveMatrix {
  return ops.reduce(applyOp, m);
}
