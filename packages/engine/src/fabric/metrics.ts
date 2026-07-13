/**
 * Fabric calculations: what the cloth would actually weigh, how tightly it is
 * covered, how much yarn it would eat, and what that costs.
 *
 * These are approximations with a long industrial pedigree, not simulations.
 * Every one of them is stated with its formula so a textile person can check it
 * -- which is the only way a number like this earns any trust.
 */
import { type WeaveMatrix, maxFloat } from '../weave/matrix.js';
import { toTex } from '../yarn/count.js';
import { ashenhurstDiameter, materialOf, spacingMm } from '../yarn/diameter.js';
import type { Fabric, Yarn } from './fabric.js';

/**
 * Crimp: a yarn does not lie straight in cloth. It waves over and under the
 * threads crossing it, so a metre of cloth eats MORE than a metre of yarn.
 *
 *   crimp % = (yarn length - cloth length) / cloth length
 *
 * Crimp rises with the number of interlacements: a plain weave, which bends at
 * every single crossing, crimps hard; a long satin float lies almost straight.
 * So we estimate it from the interlacement DENSITY -- the fraction of crossings
 * where the yarn changes from over to under -- rather than pretending to a
 * mechanical model we have not earned.
 *
 * Calibrated so a plain cotton shirting lands near 7% and a satin near 2%,
 * which is the right ballpark for real cloth.
 */
export function estimateCrimp(weave: WeaveMatrix): { warp: number; weft: number } {
  let warpChanges = 0;
  let weftChanges = 0;

  const { width, height, bits } = weave;

  // Indexed directly rather than through at(), which wraps with two modulos per
  // call. On a 1200x1600 jacquard that was ~15 million modulo operations per
  // analysis -- 300ms of jank on every keystroke, which is the sort of thing that
  // makes a tool feel broken on exactly the documents that matter most.
  //
  // The wrap is still correct: the neighbour of the last row is the first row,
  // because a weave repeat is cyclic. It is just computed once per row, not once
  // per cell.
  for (let p = 0; p < height; p++) {
    const row = p * width;
    const rowBelow = ((p + 1) % height) * width;

    for (let e = 0; e < width; e++) {
      const here = bits[row + e];
      const nextPick = bits[rowBelow + e];
      const nextEnd = bits[row + ((e + 1) % width)];

      if (here !== nextPick) warpChanges++;
      if (here !== nextEnd) weftChanges++;
    }
  }
  const cells = width * height;

  // A plain weave changes at every crossing: density 1. A 5-end satin: 0.4.
  const warpDensity = warpChanges / cells;
  const weftDensity = weftChanges / cells;

  const K = 0.075; // plain weave -> ~7.5% crimp
  return { warp: warpDensity * K, weft: weftDensity * K };
}

/**
 * Cover factor (English/Peirce system): how much of the cloth's area the yarn
 * actually covers in each direction.
 *
 *   K = threads-per-inch / sqrt(Ne)
 *
 * A single direction maxes out near 28, at which point the yarns are touching.
 * Cloth cover combines the two, subtracting the overlap so it is not counted
 * twice:
 *
 *   Kcloth = K1 + K2 - (K1 * K2) / 28
 */
export interface CoverFactor {
  warp: number;
  weft: number;
  cloth: number;
  /** 0..1, where 1 means the cloth is fully covered. */
  fraction: number;
  /** True when the yarns cannot physically fit: the cloth is unweavable as specified. */
  jammed: boolean;
}

const MAX_COVER = 28;

export function coverFactor(fabric: Fabric, warpYarn: Yarn, weftYarn: Yarn): CoverFactor {
  const neWarp = 590.5 / toTex(warpYarn.count);
  const neWeft = 590.5 / toTex(weftYarn.count);

  const warp = fabric.warp.epi / Math.sqrt(neWarp);
  const weft = fabric.weft.ppi / Math.sqrt(neWeft);
  const cloth = warp + weft - (warp * weft) / MAX_COVER;

  return {
    warp,
    weft,
    cloth,
    fraction: Math.min(cloth / MAX_COVER, 1),
    // Either direction alone exceeding the maximum means the threads overlap.
    jammed: warp > MAX_COVER || weft > MAX_COVER,
  };
}

/**
 * GSM -- grams per square metre, the number every fabric is sold by.
 *
 *   GSM = (ends/cm x Tex_warp x (1 + crimp_warp) + picks/cm x Tex_weft x (1 + crimp_weft)) / 10
 *
 * Tex is grams per 1000 m, so ends/cm x 100 gives the metres of warp in a square
 * metre; the crimp term is what makes this honest, because the yarn in a metre
 * of cloth is longer than a metre.
 */
export interface FabricWeight {
  gsm: number;
  warpGsm: number;
  weftGsm: number;
  ozPerSqYd: number;
}

export function fabricWeight(
  fabric: Fabric,
  weave: WeaveMatrix,
  warpYarn: Yarn,
  weftYarn: Yarn,
): FabricWeight {
  const crimp = estimateCrimp(weave);

  const endsPerCm = fabric.warp.epi / 2.54;
  const picksPerCm = fabric.weft.ppi / 2.54;

  const warpGsm = (endsPerCm * toTex(warpYarn.count) * (1 + crimp.warp)) / 10;
  const weftGsm = (picksPerCm * toTex(weftYarn.count) * (1 + crimp.weft)) / 10;
  const gsm = warpGsm + weftGsm;

  return {
    gsm,
    warpGsm,
    weftGsm,
    // The imperial unit the apparel trade still quotes denim in.
    ozPerSqYd: gsm * 0.0295,
  };
}

/**
 * Yarn consumption for a given piece of cloth, in kilograms, split by system.
 * This is the number a mill uses to buy yarn, so it must include the crimp: yarn
 * ordered short by 7% is a stopped loom.
 */
export interface Consumption {
  warpKg: number;
  weftKg: number;
  totalKg: number;
  /** Metres of yarn, useful for a handweaver buying by the skein. */
  warpMetres: number;
  weftMetres: number;
}

export function yarnConsumption(
  fabric: Fabric,
  weave: WeaveMatrix,
  warpYarn: Yarn,
  weftYarn: Yarn,
  clothMetres: number,
  clothWidthMetres: number,
): Consumption {
  const crimp = estimateCrimp(weave);

  const ends = fabric.warp.epi * (clothWidthMetres * 39.3701);
  const picks = fabric.weft.ppi * (clothMetres * 39.3701);

  // Each end runs the length of the cloth (plus its crimp); each pick runs its
  // width (plus its crimp).
  const warpMetres = ends * clothMetres * (1 + crimp.warp);
  const weftMetres = picks * clothWidthMetres * (1 + crimp.weft);

  // Tex is g/1000m, so metres * Tex / 1e6 = kg.
  const warpKg = (warpMetres * toTex(warpYarn.count)) / 1e6;
  const weftKg = (weftMetres * toTex(weftYarn.count)) / 1e6;

  return { warpKg, weftKg, totalKg: warpKg + weftKg, warpMetres, weftMetres };
}

export interface CostInput {
  /** Price per kg of each yarn, in whatever currency the caller is using. */
  warpPricePerKg: number;
  weftPricePerKg: number;
  /** Weaving, finishing, overheads -- per metre of cloth. */
  conversionCostPerMetre?: number;
}

export function fabricCost(consumption: Consumption, clothMetres: number, price: CostInput) {
  const warpCost = consumption.warpKg * price.warpPricePerKg;
  const weftCost = consumption.weftKg * price.weftPricePerKg;
  const conversion = (price.conversionCostPerMetre ?? 0) * clothMetres;
  const total = warpCost + weftCost + conversion;

  return {
    warpCost,
    weftCost,
    conversion,
    total,
    perMetre: clothMetres > 0 ? total / clothMetres : 0,
  };
}

/** Everything the status bar and the spec sheet need, in one call. */
export interface FabricAnalysis {
  weight: FabricWeight;
  cover: CoverFactor;
  crimp: { warp: number; weft: number };
  floats: { warp: number; weft: number };
  warpDiameterMm: number;
  weftDiameterMm: number;
  warpSpacingMm: number;
  weftSpacingMm: number;
  warnings: string[];
}

export function analyseFabric(
  fabric: Fabric,
  weave: WeaveMatrix,
  warpYarn: Yarn,
  weftYarn: Yarn,
): FabricAnalysis {
  const cover = coverFactor(fabric, warpYarn, weftYarn);
  const weight = fabricWeight(fabric, weave, warpYarn, weftYarn);
  const crimp = estimateCrimp(weave);
  const floats = maxFloat(weave);

  const warpDiameterMm =
    warpYarn.diameterMm ??
    ashenhurstDiameter.diameterMm(warpYarn.count, materialOf(warpYarn.material));
  const weftDiameterMm =
    weftYarn.diameterMm ??
    ashenhurstDiameter.diameterMm(weftYarn.count, materialOf(weftYarn.material));

  // Say what is wrong with the cloth, in the words a weaver would use.
  const warnings: string[] = [];
  if (cover.jammed) {
    warnings.push(
      'The yarns cannot physically fit at this sett: they would jam. Reduce the set or use a finer yarn.',
    );
  }
  if (cover.fraction < 0.35) {
    warnings.push('Very open cloth: the ground will show through and the fabric may be unstable.');
  }
  if (floats.warp > 12 || floats.weft > 12) {
    warnings.push(
      `Long floats (${Math.max(floats.warp, floats.weft)} threads): the cloth will snag and the floats may slip.`,
    );
  }

  return {
    weight,
    cover,
    crimp,
    floats,
    warpDiameterMm,
    weftDiameterMm,
    warpSpacingMm: spacingMm(fabric.warp.epi),
    weftSpacingMm: spacingMm(fabric.weft.ppi),
    warnings,
  };
}
