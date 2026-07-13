/**
 * Yarn count systems. Tex is our canonical unit: it is direct (bigger number =
 * thicker yarn) and linear, so every other system converts through it.
 */
export type CountSystem = 'Ne' | 'Tex' | 'Denier' | 'Nm';

export interface YarnCount {
  system: CountSystem;
  value: number;
  /** Plies, e.g. 2 for a 2-fold yarn. Resultant count is coarser by this factor. */
  ply?: number;
}

/** Cotton count Ne: hanks of 840 yd per lb. The 590.5 falls out of that. */
const NE_TEX = 590.5;

export function toTex(count: YarnCount): number {
  const { system, value } = count;
  if (value <= 0) throw new RangeError('yarn count must be positive');

  const single = (() => {
    switch (system) {
      case 'Tex':
        return value;
      case 'Ne':
        return NE_TEX / value; // indirect: bigger Ne = finer yarn
      case 'Nm':
        return 1000 / value; // indirect
      case 'Denier':
        return value / 9; // direct
    }
  })();

  // A 2-fold yarn of 30 Ne singles is twice the mass per length of one single.
  return single * (count.ply ?? 1);
}

export function fromTex(tex: number, system: CountSystem): number {
  if (tex <= 0) throw new RangeError('tex must be positive');
  switch (system) {
    case 'Tex':
      return tex;
    case 'Ne':
      return NE_TEX / tex;
    case 'Nm':
      return 1000 / tex;
    case 'Denier':
      return tex * 9;
  }
}

export function convert(count: YarnCount, to: CountSystem): number {
  return fromTex(toTex(count), to);
}
