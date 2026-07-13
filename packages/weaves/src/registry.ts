/**
 * The weave library.
 *
 * Weaves are DATA. A pack is a JSON file of WeaveSpecs, and the registry will
 * take one at runtime, so adding a weave -- or a whole third-party pack -- never
 * means touching code or shipping a build. That was the extensibility bet made
 * in the architecture, and this is where it gets paid.
 *
 * Packs are untrusted input (a user can import one), so loadPack VALIDATES.
 */
import { type WeaveSpec, compile, isWeavable, maxFloat, matrixToDraft } from '@textile/engine';

export type Category = 'basic' | 'twill' | 'satin' | 'dobby' | 'colour';

export interface WeaveEntry {
  id: string;
  name: string;
  category: Category;
  spec: WeaveSpec;
  /** Plain-language explanation. Lives in the pack, so it is translatable. */
  note: string;
  /** Setts and colours that show this weave off. A weave alone is not a fabric. */
  suggest?: {
    epi?: number;
    ppi?: number;
    warp?: string[];
    weft?: string[];
  };
  /**
   * False for structures we generated but no weaver has checked. Better to say
   * so than to quietly present a guess as a textbook fact.
   */
  verified?: boolean;
}

export interface WeavePack {
  pack: string;
  version: number;
  weaves: WeaveEntry[];
}

/** Everything a weave's structure implies, computed rather than asserted. */
export interface WeaveInfo {
  width: number;
  height: number;
  shafts: number;
  treadles: number;
  maxWarpFloat: number;
  maxWeftFloat: number;
  weavable: boolean;
}

const entries = new Map<string, WeaveEntry>();

export class InvalidPackError extends Error {}

/**
 * Register a pack. Any weave that does not compile, or that compiles to cloth
 * that cannot physically be woven, is REJECTED -- a library that will hand a
 * student an unweavable "weave" is worse than no library.
 */
export function loadPack(pack: unknown): WeaveEntry[] {
  if (!isPack(pack)) throw new InvalidPackError('not a weave pack');

  const accepted: WeaveEntry[] = [];
  for (const entry of pack.weaves) {
    if (!entry?.id || !entry.name || !entry.spec) {
      throw new InvalidPackError(`malformed entry in pack "${pack.pack}"`);
    }

    let m;
    try {
      m = compile(entry.spec);
    } catch (err) {
      throw new InvalidPackError(
        `weave "${entry.id}" does not compile: ${err instanceof Error ? err.message : err}`,
      );
    }
    if (!isWeavable(m)) {
      throw new InvalidPackError(
        `weave "${entry.id}" is not weavable: some end or pick never interlaces`,
      );
    }

    entries.set(entry.id, entry);
    accepted.push(entry);
  }
  return accepted;
}

function isPack(x: unknown): x is WeavePack {
  if (typeof x !== 'object' || x === null) return false;
  const p = x as Record<string, unknown>;
  return typeof p['pack'] === 'string' && Array.isArray(p['weaves']);
}

export function allWeaves(): WeaveEntry[] {
  return [...entries.values()];
}

export function weavesIn(category: Category): WeaveEntry[] {
  return allWeaves().filter((e) => e.category === category);
}

export function weaveById(id: string): WeaveEntry | undefined {
  return entries.get(id);
}

export function categories(): Category[] {
  const seen = new Set(allWeaves().map((e) => e.category));
  return (['basic', 'twill', 'satin', 'dobby', 'colour'] as Category[]).filter((c) => seen.has(c));
}

/** Structure facts, derived from the weave itself rather than trusted from JSON. */
export function infoOf(entry: WeaveEntry): WeaveInfo {
  const m = compile(entry.spec);
  const draft = matrixToDraft(m);
  const floats = maxFloat(m);
  return {
    width: m.width,
    height: m.height,
    shafts: draft.shafts,
    treadles: draft.treadles,
    maxWarpFloat: floats.warp,
    maxWeftFloat: floats.weft,
    weavable: isWeavable(m),
  };
}

/** Only for tests: forget every registered pack. */
export function resetRegistry(): void {
  entries.clear();
}
