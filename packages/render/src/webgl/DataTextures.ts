/**
 * Resolves the engine's fabric description into flat arrays the GPU can read.
 * This is the only place that knows about both domains, and it only reads.
 */
import {
  type Fabric,
  type WeaveMatrix,
  type Yarn,
  ashenhurstDiameter,
  fabricRepeat,
  materialOf,
} from '@textile/engine';

export interface ThreadData {
  /** The tile that actually repeats on the cloth: lcm(weave, colour repeat). */
  repeatWidth: number;
  repeatHeight: number;
  clamped: boolean;
  warpColor: Uint8Array; // RGBA per end
  weftColor: Uint8Array; // RGBA per pick
  /** Two rows: [diameter mm, signed twist tpi, sheen, roughness] then [flatten, -, -, -]. */
  warpParam: Float32Array;
  weftParam: Float32Array;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function diameterOf(yarn: Yarn): number {
  return yarn.diameterMm ?? ashenhurstDiameter.diameterMm(yarn.count, materialOf(yarn.material));
}

const MISSING: Yarn = {
  id: '__missing',
  name: 'missing',
  color: '#ff00ff',
  count: { system: 'Ne', value: 30 },
  material: 'cotton',
  twist: { direction: 'Z', tpi: 18 },
  opacity: 1,
  sheen: 0.3,
  roughness: 0.6,
  flatten: 1.3,
};

/** The width a yarn actually presents to the face, once the weave has squashed it. */
export function widthOf(yarn: Yarn): number {
  return diameterOf(yarn) * (yarn.flatten ?? 1.3);
}

function fill(
  n: number,
  sequence: readonly string[],
  yarns: Record<string, Yarn>,
  /** assetId -> layer in the GPU texture array, or absent if not yet decoded. */
  textureLayer: Map<string, number>,
): { color: Uint8Array; param: Float32Array } {
  const color = new Uint8Array(n * 4);
  // Two texture rows of RGBA32F: four params was not enough, and a second row
  // is cheaper than a second texture and a second sampler binding.
  const param = new Float32Array(n * 4 * 2);
  const row1 = n * 4;

  for (let i = 0; i < n; i++) {
    const id = sequence.length > 0 ? sequence[i % sequence.length]! : '';
    const yarn = yarns[id] ?? MISSING;
    const [r, g, b] = hexToRgb(yarn.color);

    color[i * 4 + 0] = r;
    color[i * 4 + 1] = g;
    color[i * 4 + 2] = b;
    color[i * 4 + 3] = Math.round(clamp01(yarn.opacity) * 255);

    // The twist SIGN carries S vs Z, so the shader can lean the fibre bands the
    // right way without a second uniform.
    param[i * 4 + 0] = diameterOf(yarn);
    param[i * 4 + 1] = yarn.twist.tpi * (yarn.twist.direction === 'Z' ? 1 : -1);
    param[i * 4 + 2] = clamp01(yarn.sheen);
    param[i * 4 + 3] = clamp01(yarn.roughness);

    param[row1 + i * 4 + 0] = Math.min(Math.max(yarn.flatten ?? 1.3, 1), 3);

    // Texture layer, or -1 for none. -1 (not 0) because layer 0 is a real
    // texture, and a yarn with no texture must not silently borrow layer 0's.
    const layer = yarn.textureId !== undefined ? textureLayer.get(yarn.textureId) : undefined;
    param[row1 + i * 4 + 1] = layer ?? -1;
    param[row1 + i * 4 + 2] = yarn.textureScale ?? 1;
  }
  return { color, param };
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

export function buildThreadData(
  weave: WeaveMatrix,
  fabric: Fabric,
  textureLayer: Map<string, number> = new Map(),
): ThreadData {
  const repeat = fabricRepeat(weave, fabric);
  const warp = fill(repeat.width, fabric.warp.repeat.yarns, fabric.yarns, textureLayer);
  const weft = fill(repeat.height, fabric.weft.repeat.yarns, fabric.yarns, textureLayer);

  return {
    repeatWidth: repeat.width,
    repeatHeight: repeat.height,
    clamped: repeat.clamped,
    warpColor: warp.color,
    weftColor: weft.color,
    warpParam: warp.param,
    weftParam: weft.param,
  };
}
