/**
 * Count -> diameter. This is what makes EPI/PPI/count actually change the
 * picture instead of being decorative numbers.
 *
 * Derivation (all units SI-ish):
 *   Tex is grams per 1000 m. Volume of 1000 m = Tex / rho_yarn  [cm^3]
 *   Cross-section area A = volume / length = (Tex / rho) / 1e5   [cm^2]
 *   d = sqrt(4A / pi) = 0.03568 * sqrt(Tex / rho_yarn)           [mm]
 * where rho_yarn = packing_factor * rho_fibre, because a spun yarn is fibres
 * plus air, not a solid rod.
 *
 * Check against Peirce's classical cotton rule d(inch) = 1 / (28 * sqrt(Ne)):
 *   Ne 30 -> Tex 19.68 -> ours 0.166 mm; Peirce 0.166 mm. Agrees.
 */
import { type YarnCount, toTex } from './count.js';

export interface Material {
  id: string;
  name: string;
  /** Fibre density, g/cm^3. */
  density: number;
  /** Fraction of the yarn's volume that is actually fibre. */
  packingFactor: number;
}

export const MATERIALS: Record<string, Material> = {
  cotton: { id: 'cotton', name: 'Cotton', density: 1.52, packingFactor: 0.6 },
  wool: { id: 'wool', name: 'Wool', density: 1.31, packingFactor: 0.55 },
  silk: { id: 'silk', name: 'Silk', density: 1.34, packingFactor: 0.65 },
  linen: { id: 'linen', name: 'Linen', density: 1.5, packingFactor: 0.62 },
  polyester: { id: 'polyester', name: 'Polyester', density: 1.38, packingFactor: 0.65 },
  nylon: { id: 'nylon', name: 'Nylon', density: 1.14, packingFactor: 0.65 },
  viscose: { id: 'viscose', name: 'Viscose', density: 1.52, packingFactor: 0.6 },
};

export interface DiameterModel {
  id: string;
  diameterMm(count: YarnCount, material: Material): number;
}

export const ashenhurstDiameter: DiameterModel = {
  id: 'ashenhurst',
  diameterMm(count, material) {
    const tex = toTex(count);
    const rhoYarn = material.density * material.packingFactor;
    return 0.03568 * Math.sqrt(tex / rhoYarn);
  },
};

export function materialOf(id: string): Material {
  return MATERIALS[id] ?? MATERIALS['cotton']!;
}

/** Thread spacing from set. 25.4 mm to the inch. */
export function spacingMm(threadsPerInch: number): number {
  if (threadsPerInch <= 0) throw new RangeError('EPI/PPI must be positive');
  return 25.4 / threadsPerInch;
}

/**
 * How much of the available space the yarn actually fills.
 *   < 1  gaps: an open weave, ground shows through
 *   ~ 1  balanced
 *   > 1  the yarns cannot physically fit side by side; they jam and flatten
 */
export function packing(diameterMm: number, spacingMm: number): number {
  return diameterMm / spacingMm;
}
