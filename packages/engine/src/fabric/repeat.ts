/**
 * The fabric repeat is NOT the weave repeat.
 *
 * The colour sequence and the weave repeat are independent, so the unit that
 * actually repeats on the cloth is the least common multiple of the two. This
 * is why colour-and-weave effects exist: houndstooth is a plain 2/2 twill
 * (repeat 4x4) coloured 4 dark / 4 light in both directions -- and the pattern
 * you see repeats over 8x8, not 4x4. Get this wrong and houndstooth never
 * appears, which is the classic tell of a weave tool written by a programmer
 * who has not talked to a weaver.
 */
import type { WeaveMatrix } from '../weave/matrix.js';
import type { Fabric } from './fabric.js';

export const MAX_FABRIC_REPEAT = 4096;

export function gcd(a: number, b: number): number {
  return b === 0 ? Math.abs(a) : gcd(b, a % b);
}

export function lcm(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return Math.abs((a / gcd(a, b)) * b);
}

export interface FabricRepeat {
  width: number; // ends before the cloth repeats
  height: number; // picks before the cloth repeats
  /** True if the LCM blew past what we will tile on the GPU. */
  clamped: boolean;
}

export function fabricRepeat(weave: WeaveMatrix, fabric: Fabric): FabricRepeat {
  const warpColors = Math.max(1, fabric.warp.repeat.yarns.length);
  const weftColors = Math.max(1, fabric.weft.repeat.yarns.length);

  const width = lcm(weave.width, warpColors);
  const height = lcm(weave.height, weftColors);

  const clamped = width > MAX_FABRIC_REPEAT || height > MAX_FABRIC_REPEAT;
  return {
    width: Math.min(width, MAX_FABRIC_REPEAT),
    height: Math.min(height, MAX_FABRIC_REPEAT),
    clamped,
  };
}
