/**
 * Every document mutation, as a named, undoable command.
 *
 * Nothing else in the app is allowed to touch the document: if it is not a
 * command here, it cannot be edited, which means it cannot escape undo.
 */
import {
  type Region,
  type TransformOp,
  type WeaveDocument,
  type WeaveSpec,
  applyOp,
  blit,
  compile,
  extract,
  fillRegionWith,
  fromRows,
  matrixToDraft,
  normalise,
  toRows,
  transformRegion,
} from '@textile/engine';
import type { Command } from './doc.js';

/**
 * Hand-editing a parametric weave bakes it to an explicit matrix: a twill with
 * one intersection changed is no longer a twill, and pretending otherwise would
 * silently discard the edit the moment a twill parameter changed.
 */
function bakedRows(spec: WeaveSpec): string[] {
  return toRows(compile(spec));
}

function ensureBaked(doc: WeaveDocument): string[] {
  if (doc.fabric.weave.kind !== 'matrix') {
    doc.fabric.weave = { kind: 'matrix', rows: bakedRows(doc.fabric.weave) };
  }
  return (doc.fabric.weave as { kind: 'matrix'; rows: string[] }).rows;
}

function setBit(rows: string[], end: number, pick: number, bit: 0 | 1): void {
  const row = rows[pick];
  if (row === undefined || end < 0 || end >= row.length) return;
  rows[pick] = row.slice(0, end) + (bit ? '1' : '0') + row.slice(end + 1);
}

export function setCell(end: number, pick: number, bit: 0 | 1, strokeId: number): Command {
  return {
    label: 'Draw',
    coalesceKey: `stroke:${strokeId}`,
    apply(doc) {
      setBit(ensureBaked(doc), end, pick, bit);
    },
  };
}

export function toggleCell(end: number, pick: number): Command {
  return {
    label: 'Toggle intersection',
    apply(doc) {
      const rows = ensureBaked(doc);
      const cur = rows[pick]?.[end] === '1' ? 1 : 0;
      setBit(rows, end, pick, cur ? 0 : 1);
    },
  };
}

export function fillRegion(end: number, pick: number, bit: 0 | 1): Command {
  return {
    label: 'Fill',
    apply(doc) {
      const rows = ensureBaked(doc);
      const h = rows.length;
      const w = rows[0]?.length ?? 0;
      const target = rows[pick]?.[end] === '1' ? 1 : 0;
      if (target === bit) return;

      // Flood fill, 4-connected, within the repeat. It does NOT wrap: the
      // weaver is editing one repeat, and a fill that leaked across the seam
      // and back would be impossible to reason about.
      const stack: [number, number][] = [[end, pick]];
      while (stack.length > 0) {
        const [e, p] = stack.pop()!;
        if (e < 0 || p < 0 || e >= w || p >= h) continue;
        if ((rows[p]?.[e] === '1' ? 1 : 0) !== target) continue;
        setBit(rows, e, p, bit);
        stack.push([e + 1, p], [e - 1, p], [e, p + 1], [e, p - 1]);
      }
    },
  };
}

/**
 * Apply a transform to the weave -- or, if there is a selection, to just that
 * rectangle. Transforms that would resize a selection (rotate90 on a non-square
 * one) are refused by the engine rather than silently reshaping the weave.
 */
export function transformWeave(op: TransformOp, label: string, region?: Region | null): Command {
  return {
    label,
    apply(doc) {
      const m = compile(doc.fabric.weave);
      const out = region
        ? transformRegion(m, region, (sub) => applyOp(sub, op))
        : applyOp(m, op);
      doc.fabric.weave = { kind: 'matrix', rows: toRows(out) };
    },
  };
}

export function pasteAt(rows: string[], end: number, pick: number): Command {
  return {
    label: 'Paste',
    apply(doc) {
      const m = compile(doc.fabric.weave);
      const clip = fromRows(rows);
      doc.fabric.weave = { kind: 'matrix', rows: toRows(blit(m, clip, end, pick)) };
    },
  };
}

export function clearRegion(region: Region, bit: 0 | 1 = 0): Command {
  return {
    label: bit ? 'Fill selection' : 'Clear selection',
    apply(doc) {
      const m = compile(doc.fabric.weave);
      doc.fabric.weave = { kind: 'matrix', rows: toRows(fillRegionWith(m, region, bit)) };
    },
  };
}

/** Copy the selection and stamp it down again, one selection-width to the right. */
export function duplicateRegion(region: Region): Command {
  return {
    label: 'Duplicate',
    apply(doc) {
      const m = compile(doc.fabric.weave);
      const sub = extract(m, region);
      const r = normalise(region);
      doc.fabric.weave = {
        kind: 'matrix',
        rows: toRows(blit(m, sub, r.end0 + sub.width, r.pick0)),
      };
    },
  };
}

/**
 * Change the repeat size.
 *
 * Wraps the weave in a `resize` spec rather than baking the tiled result, so that
 * clicking "+" four times to go from 4x4 to 8x8 gives the SAME cloth as jumping
 * straight there. Baking each step would tile 4->5, then wrap that to 6, and so
 * on, compounding the damage until a clean twill turned to mush.
 *
 * Re-wrapping an existing resize just updates its numbers -- the base is never
 * touched, so the size is a dial you can turn both ways.
 */
export function resizeRepeat(width: number, height: number): Command {
  return {
    label: 'Resize repeat',
    coalesceKey: 'resize',
    apply(doc) {
      const spec = doc.fabric.weave;
      const base = spec.kind === 'resize' ? spec.base : spec;
      doc.fabric.weave = { kind: 'resize', base, width, height };
    },
  };
}

export function setWeaveSpec(spec: WeaveSpec, label: string, name?: string): Command {
  return {
    label,
    apply(doc) {
      doc.fabric.weave = spec;
      // The document takes its name from the weave it was started from, so an
      // export is not silently filed under whatever was loaded first.
      if (name) doc.meta.name = name;
    },
  };
}

export function setDensity(epi: number, ppi: number): Command {
  return {
    label: 'Change density',
    coalesceKey: 'density',
    apply(doc) {
      doc.fabric.warp.epi = epi;
      doc.fabric.weft.ppi = ppi;
    },
  };
}

export function setYarnField<K extends 'sheen' | 'roughness' | 'flatten' | 'opacity'>(
  field: K,
  value: number,
): Command {
  return {
    label: `Change ${field}`,
    coalesceKey: `yarn:${field}`,
    apply(doc) {
      for (const yarn of Object.values(doc.fabric.yarns)) yarn[field] = value;
    },
  };
}

export function setYarnTexture(assetId: string | undefined, asset?: { id: string; name: string; dataUri: string }): Command {
  return {
    label: assetId ? 'Add yarn texture' : 'Remove yarn texture',
    apply(doc) {
      if (asset) {
        doc.fabric.assets = { ...(doc.fabric.assets ?? {}), [asset.id]: asset };
      }
      for (const yarn of Object.values(doc.fabric.yarns)) {
        if (assetId) yarn.textureId = assetId;
        else delete yarn.textureId;
      }
      // A texture nobody references is dead weight in the file; drop it.
      if (!assetId && doc.fabric.assets) {
        const used = new Set(Object.values(doc.fabric.yarns).map((y) => y.textureId));
        for (const id of Object.keys(doc.fabric.assets)) {
          if (!used.has(id)) delete doc.fabric.assets[id];
        }
      }
    },
  };
}

export function setYarnTextureScale(scale: number): Command {
  return {
    label: 'Change texture scale',
    coalesceKey: 'yarn:textureScale',
    apply(doc) {
      for (const yarn of Object.values(doc.fabric.yarns)) yarn.textureScale = scale;
    },
  };
}

export function setYarnCount(ne: number): Command {
  return {
    label: 'Change yarn count',
    coalesceKey: 'yarn:count',
    apply(doc) {
      for (const yarn of Object.values(doc.fabric.yarns)) {
        yarn.count = { system: 'Ne', value: ne };
      }
    },
  };
}

export function setTwist(tpi: number): Command {
  return {
    label: 'Change twist',
    coalesceKey: 'yarn:twist',
    apply(doc) {
      for (const yarn of Object.values(doc.fabric.yarns)) yarn.twist.tpi = tpi;
    },
  };
}

export function setYarnColor(id: string, color: string): Command {
  return {
    label: 'Change yarn colour',
    coalesceKey: `color:${id}`,
    apply(doc) {
      const yarn = doc.fabric.yarns[id];
      if (yarn) yarn.color = color;
    },
  };
}

// --- the loom setup: threading, tie-up, treadling --------------------------

type DraftSpec = Extract<WeaveSpec, { kind: 'draft' }>;

/**
 * Turn whatever the weave currently is into an editable loom setup.
 *
 * Any weave can be expressed as a draft (that is what shaft reduction is for),
 * so this always succeeds -- but once it is a draft we STORE it, rather than
 * re-deriving it after every edit. Re-deriving would renumber the shafts under
 * the user's hands the moment an edit made two of them momentarily identical,
 * and the panes would jump. A weaver would rightly call that broken.
 */
function ensureDraft(doc: WeaveDocument): DraftSpec {
  if (doc.fabric.weave.kind === 'draft') return doc.fabric.weave;

  const d = matrixToDraft(compile(doc.fabric.weave));
  const tieUp: string[] = [];
  for (let t = 0; t < d.treadles; t++) {
    let row = '';
    for (let s = 0; s < d.shafts; s++) row += d.tieUp[t * d.shafts + s] ? '1' : '0';
    tieUp.push(row);
  }

  const spec: DraftSpec = {
    kind: 'draft',
    shafts: d.shafts,
    treadles: d.treadles,
    threading: [...d.threading],
    tieUp,
    treadling: [...d.treadling],
  };
  doc.fabric.weave = spec;
  return spec;
}

/** Thread one end onto a different shaft. */
export function setThreading(end: number, shaft: number): Command {
  return {
    label: 'Rethread an end',
    coalesceKey: 'threading',
    apply(doc) {
      const spec = ensureDraft(doc);
      if (end < 0 || end >= spec.threading.length) return;
      if (shaft < 0 || shaft >= spec.shafts) return;
      spec.threading[end] = shaft;
    },
  };
}

/** Tie a treadle to a shaft, or untie it. */
export function toggleTieUp(treadle: number, shaft: number): Command {
  return {
    label: 'Change the tie-up',
    apply(doc) {
      const spec = ensureDraft(doc);
      const row = spec.tieUp[treadle];
      if (row === undefined || shaft < 0 || shaft >= spec.shafts) return;
      const bit = row[shaft] === '1' ? '0' : '1';
      spec.tieUp[treadle] = row.slice(0, shaft) + bit + row.slice(shaft + 1);
    },
  };
}

/** Press a different treadle on this pick. */
export function setTreadling(pick: number, treadle: number): Command {
  return {
    label: 'Change the treadling',
    coalesceKey: 'treadling',
    apply(doc) {
      const spec = ensureDraft(doc);
      if (pick < 0 || pick >= spec.treadling.length) return;
      if (treadle < 0 || treadle >= spec.treadles) return;
      spec.treadling[pick] = treadle;
    },
  };
}

/** Add or remove a shaft. Ends on a removed shaft fall back to the last one. */
export function setShaftCount(shafts: number): Command {
  return {
    label: 'Change shaft count',
    apply(doc) {
      const spec = ensureDraft(doc);
      const n = Math.max(2, Math.min(32, shafts));
      if (n === spec.shafts) return;

      spec.tieUp = spec.tieUp.map((row) =>
        n > spec.shafts ? row.padEnd(n, '0') : row.slice(0, n),
      );
      spec.threading = spec.threading.map((s) => Math.min(s, n - 1));
      spec.shafts = n;
    },
  };
}

export function setTreadleCount(treadles: number): Command {
  return {
    label: 'Change treadle count',
    apply(doc) {
      const spec = ensureDraft(doc);
      const n = Math.max(2, Math.min(32, treadles));
      if (n === spec.treadles) return;

      if (n > spec.treadles) {
        while (spec.tieUp.length < n) spec.tieUp.push('0'.repeat(spec.shafts));
      } else {
        spec.tieUp = spec.tieUp.slice(0, n);
        spec.treadling = spec.treadling.map((t) => Math.min(t, n - 1));
      }
      spec.treadles = n;
    },
  };
}

export function setColorRepeat(axis: 'warp' | 'weft', yarns: string[]): Command {
  return {
    label: `Change ${axis} colour repeat`,
    apply(doc) {
      doc.fabric[axis].repeat.yarns = yarns;
    },
  };
}
