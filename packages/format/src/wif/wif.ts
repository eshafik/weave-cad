/**
 * WIF — the Weaving Information File.
 *
 * The de-facto interchange format for weaving software (Fiberworks, WeavePoint,
 * pixeLoom, Weavemaker...) since 1997. Supporting it is what makes this app
 * usable by a weaver who already has twenty years of drafts on disk, rather than
 * a walled garden they have to retype their life into.
 *
 * WIF thinks in LOOM terms -- threading, tie-up, treadling -- which is exactly
 * what our `draft` weave spec is. So the mapping is nearly one-to-one, and the
 * places it is not are called out below.
 *
 * Two things bite everyone who implements this:
 *
 *   1. WIF is 1-INDEXED. Shaft 1, treadle 1, colour 1. We are 0-indexed. Every
 *      boundary in this file converts, and an off-by-one here silently produces
 *      a draft that is wrong by one shaft -- weavable, plausible, and not the
 *      cloth the author designed.
 *
 *   2. RISING vs SINKING SHED. A rising-shed loom lifts the shafts named in the
 *      tie-up; a sinking-shed loom lowers them. The SAME tie-up therefore means
 *      the INVERSE cloth on the two looms. A file that says `Rising Shed=no` must
 *      be inverted on import or the fabric comes out as its own negative.
 */
import {
  type Fabric,
  type WeaveDocument,
  type WeaveSpec,
  type Yarn,
  SCHEMA_VERSION,
  compile,
  defaultYarn,
  draftOf,
} from '@textile/engine';
import { type Ini, boolValue, intValue, listValue, parseIni, section, value, writeIni } from './ini.js';

export class InvalidWifError extends Error {}

const MAX_WIF_THREADS = 20_000;
const MAX_WIF_SHAFTS = 64;

export interface WifImport {
  document: WeaveDocument;
  /** Anything we could not represent, so the UI can be honest about it. */
  warnings: string[];
}

export function readWif(text: string): WifImport {
  const ini = parseIni(text);
  const warnings: string[] = [];

  if (!section(ini, 'WIF')) {
    throw new InvalidWifError('This is not a WIF file: it has no [WIF] section.');
  }

  const shafts = intValue(ini, 'WEAVING', 'Shafts') ?? 0;
  const treadles = intValue(ini, 'WEAVING', 'Treadles') ?? 0;
  const warpThreads = intValue(ini, 'WARP', 'Threads') ?? 0;
  const weftThreads = intValue(ini, 'WEFT', 'Threads') ?? 0;

  if (shafts < 1 || shafts > MAX_WIF_SHAFTS) {
    throw new InvalidWifError(`This WIF declares ${shafts} shafts, which is not usable.`);
  }
  if (warpThreads < 1 || weftThreads < 1) {
    throw new InvalidWifError('This WIF has no warp or no weft threads.');
  }
  if (warpThreads > MAX_WIF_THREADS || weftThreads > MAX_WIF_THREADS) {
    throw new InvalidWifError('This WIF is too large to open.');
  }

  // A rising shed lifts the tied shafts; a sinking shed lowers them. Get this
  // wrong and the cloth is inverted -- the back of the fabric, not the face.
  const risingShed = boolValue(ini, 'WEAVING', 'Rising Shed') ?? true;

  // --- threading: end -> shaft ---------------------------------------------
  const threading: number[] = new Array(warpThreads).fill(0);
  const threadingSection = section(ini, 'THREADING');
  for (let end = 1; end <= warpThreads; end++) {
    const raw = threadingSection?.get(String(end));
    if (raw === undefined) continue;
    // A thread can sit on more than one shaft in a WIF; we take the first, and
    // say so, rather than pretending we handled it.
    const shaftList = listValue(raw);
    if (shaftList.length > 1) {
      warnings.push(`End ${end} is threaded on several shafts; only the first was kept.`);
    }
    const shaft = shaftList[0];
    if (shaft !== undefined && shaft >= 1 && shaft <= shafts) {
      threading[end - 1] = shaft - 1; // WIF is 1-indexed
    }
  }

  // --- tie-up: treadle -> shafts -------------------------------------------
  const usableTreadles = Math.max(1, Math.min(treadles || shafts, MAX_WIF_SHAFTS));
  const tieUp: string[] = [];
  const tieUpSection = section(ini, 'TIEUP');

  for (let treadle = 1; treadle <= usableTreadles; treadle++) {
    const raised = new Set(listValue(tieUpSection?.get(String(treadle)) ?? ''));
    let row = '';
    for (let shaft = 1; shaft <= shafts; shaft++) {
      const isRaised = raised.has(shaft);
      // On a sinking-shed loom the tie-up names the shafts that go DOWN, so the
      // warp is up exactly where the tie-up does NOT name the shaft.
      row += (risingShed ? isRaised : !isRaised) ? '1' : '0';
    }
    tieUp.push(row);
  }
  if (!risingShed) {
    warnings.push('This file is for a sinking-shed loom; the tie-up was inverted to match.');
  }

  // --- treadling: pick -> treadle ------------------------------------------
  const treadling: number[] = new Array(weftThreads).fill(0);
  const treadlingSection = section(ini, 'TREADLING');
  for (let pick = 1; pick <= weftThreads; pick++) {
    const raw = treadlingSection?.get(String(pick));
    if (raw === undefined) continue;
    const list = listValue(raw);
    if (list.length > 1) {
      warnings.push(`Pick ${pick} presses several treadles at once; only the first was kept.`);
    }
    const treadle = list[0];
    if (treadle !== undefined && treadle >= 1 && treadle <= usableTreadles) {
      treadling[pick - 1] = treadle - 1;
    }
  }

  // --- colours --------------------------------------------------------------
  const palette = readColorTable(ini);
  const yarns: Record<string, Yarn> = {};
  const warpColors = readThreadColors(ini, 'WARP COLORS', warpThreads, 'WARP');
  const weftColors = readThreadColors(ini, 'WEFT COLORS', weftThreads, 'WEFT');

  const idFor = (index: number): string => {
    const hex = palette[index] ?? '#808080';
    const id = `wif-${index}`;
    yarns[id] ??= { ...defaultYarn(id, hex, `Colour ${index}`) };
    return id;
  };

  const warpYarnIds = warpColors.map(idFor);
  const weftYarnIds = weftColors.map(idFor);
  if (Object.keys(yarns).length === 0) {
    const fallback = defaultYarn('wif-default', '#c8c0b0', 'Yarn');
    yarns[fallback.id] = fallback;
    warpYarnIds.push(fallback.id);
    weftYarnIds.push(fallback.id);
  }

  const spec: WeaveSpec = {
    kind: 'draft',
    shafts,
    treadles: usableTreadles,
    threading,
    tieUp,
    treadling,
  };

  // Fail loudly here rather than handing the app a draft that cannot compile.
  try {
    compile(spec);
  } catch (err) {
    throw new InvalidWifError(
      `This WIF describes a draft we cannot weave: ${err instanceof Error ? err.message : err}`,
    );
  }

  const title = value(ini, 'TEXT', 'Title') ?? 'Imported from WIF';
  const author = value(ini, 'TEXT', 'Author');
  const now = new Date().toISOString();

  const fabric: Fabric = {
    weave: spec,
    warp: { repeat: { yarns: warpYarnIds }, epi: readSett(ini, 'WARP') ?? 24 },
    weft: { repeat: { yarns: weftYarnIds }, ppi: readSett(ini, 'WEFT') ?? 24 },
    yarns,
    ground: { color: '#ffffff', alpha: 0 },
  };

  const document: WeaveDocument = {
    schemaVersion: SCHEMA_VERSION,
    id: crypto.randomUUID(),
    meta: { name: title, ...(author ? { author } : {}), created: now, modified: now },
    fabric,
  };

  return { document, warnings };
}

/** WIF's [COLOR TABLE] is 1-indexed, and its range is declared, not assumed. */
function readColorTable(ini: Ini): Record<number, string> {
  const table = section(ini, 'COLOR TABLE');
  if (!table) return {};

  // Range=0,255 is usual, but 0,999 exists in the wild. Scaling by the declared
  // range rather than assuming 255 is the difference between real colours and
  // everything coming out nearly black.
  const rangeRaw = value(ini, 'COLOR PALETTE', 'Range') ?? '0,255';
  const [lo = 0, hi = 255] = listValue(rangeRaw);
  const span = hi - lo || 255;

  const colors: Record<number, string> = {};
  for (const [key, raw] of table) {
    const index = Number.parseInt(key, 10);
    if (!Number.isFinite(index)) continue;

    const [r = 0, g = 0, b = 0] = listValue(raw);
    const to255 = (n: number) => Math.max(0, Math.min(255, Math.round(((n - lo) / span) * 255)));
    colors[index] =
      '#' +
      [to255(r), to255(g), to255(b)].map((n) => n.toString(16).padStart(2, '0')).join('');
  }
  return colors;
}

function readThreadColors(
  ini: Ini,
  sectionName: string,
  threads: number,
  fallbackSection: string,
): number[] {
  const colors = section(ini, sectionName);
  // A WIF may give one colour for the whole warp instead of a per-thread list.
  const uniform = intValue(ini, fallbackSection, 'Color') ?? 1;

  const out: number[] = [];
  for (let i = 1; i <= threads; i++) {
    const raw = colors?.get(String(i));
    out.push(raw !== undefined ? (Number.parseInt(raw, 10) || uniform) : uniform);
  }
  return out;
}

/** WIF records spacing, not sett; convert if it is there. */
function readSett(ini: Ini, sectionName: string): number | undefined {
  const spacing = value(ini, sectionName, 'Spacing');
  const units = (value(ini, sectionName, 'Units') ?? 'Decipoints').toLowerCase();
  if (!spacing) return undefined;

  const n = Number.parseFloat(spacing);
  if (!Number.isFinite(n) || n <= 0) return undefined;

  // Decipoints: 1 point = 1/72 inch, so a decipoint is 1/720 inch.
  const inches = units.startsWith('deci') ? n / 720 : n / 25.4; // else millimetres
  if (inches <= 0) return undefined;
  // Round to a whole thread per inch: a sett is a count, and 149.97 is 150.
  return Math.round(1 / inches);
}

// --------------------------------------------------------------------------

export function writeWif(document: WeaveDocument): string {
  const weave = compile(document.fabric.weave);
  const draft = draftOf(document.fabric.weave, weave);
  const { fabric } = document;

  // Build the colour table from the yarns actually used, so the indices are
  // dense and 1-based, as WIF requires.
  const usedIds = [...new Set([...fabric.warp.repeat.yarns, ...fabric.weft.repeat.yarns])];
  const colorIndex = new Map(usedIds.map((id, i) => [id, i + 1]));

  const colorTable: [string, string][] = usedIds.map((id, i) => {
    const hex = fabric.yarns[id]?.color ?? '#808080';
    const [r, g, b] = hexToRgb(hex);
    return [String(i + 1), `${r},${g},${b}`];
  });

  const threading: [string, string][] = [];
  for (let end = 0; end < weave.width; end++) {
    threading.push([String(end + 1), String((draft.threading[end] ?? 0) + 1)]);
  }

  const tieUp: [string, string][] = [];
  for (let t = 0; t < draft.treadles; t++) {
    const shafts: number[] = [];
    for (let s = 0; s < draft.shafts; s++) {
      if (draft.tieUp[t * draft.shafts + s]) shafts.push(s + 1);
    }
    tieUp.push([String(t + 1), shafts.join(',')]);
  }

  const treadling: [string, string][] = [];
  for (let pick = 0; pick < weave.height; pick++) {
    treadling.push([String(pick + 1), String((draft.treadling[pick] ?? 0) + 1)]);
  }

  const warpColors: [string, string][] = [];
  for (let end = 0; end < weave.width; end++) {
    const id = fabric.warp.repeat.yarns[end % Math.max(fabric.warp.repeat.yarns.length, 1)] ?? '';
    warpColors.push([String(end + 1), String(colorIndex.get(id) ?? 1)]);
  }

  const weftColors: [string, string][] = [];
  for (let pick = 0; pick < weave.height; pick++) {
    const id = fabric.weft.repeat.yarns[pick % Math.max(fabric.weft.repeat.yarns.length, 1)] ?? '';
    weftColors.push([String(pick + 1), String(colorIndex.get(id) ?? 1)]);
  }

  return writeIni([
    [
      'WIF',
      [
        ['Version', '1.1'],
        ['Date', 'April 20, 1997'], // the spec's own date string, as tools expect
        ['Developers', 'textile-weave-cad'],
        ['Source Program', 'Technurah Weave CAD'],
      ],
    ],
    [
      'CONTENTS',
      [
        ['COLOR PALETTE', 'yes'],
        ['TEXT', 'yes'],
        ['WEAVING', 'yes'],
        ['WARP', 'yes'],
        ['WEFT', 'yes'],
        ['COLOR TABLE', 'yes'],
        ['THREADING', 'yes'],
        ['TIEUP', 'yes'],
        ['TREADLING', 'yes'],
        ['WARP COLORS', 'yes'],
        ['WEFT COLORS', 'yes'],
      ],
    ],
    [
      'COLOR PALETTE',
      [
        ['Entries', String(colorTable.length)],
        ['Form', 'RGB'],
        ['Range', '0,255'],
      ],
    ],
    [
      'TEXT',
      [
        ['Title', document.meta.name],
        ...(document.meta.author ? ([['Author', document.meta.author]] as [string, string][]) : []),
      ],
    ],
    [
      'WEAVING',
      [
        // We always write a rising shed, because that is what we model. A reader
        // that assumes sinking will invert it -- but it is declared, so it won't.
        ['Rising Shed', 'yes'],
        ['Treadles', String(draft.treadles)],
        ['Shafts', String(draft.shafts)],
      ],
    ],
    [
      'WARP',
      [
        ['Threads', String(weave.width)],
        ['Units', 'Decipoints'],
        // Written with decimals, NOT rounded to an integer. A decipoint is
        // 1/720 inch, so 150 EPI is 4.8 decipoints -- rounding that to 5 brings
        // the cloth back as 144 EPI, and the sett quietly drifts every time the
        // file is opened and saved. WIF permits a real number here.
        ['Spacing', (720 / fabric.warp.epi).toFixed(4)],
      ],
    ],
    [
      'WEFT',
      [
        ['Threads', String(weave.height)],
        ['Units', 'Decipoints'],
        ['Spacing', (720 / fabric.weft.ppi).toFixed(4)],
      ],
    ],
    ['COLOR TABLE', colorTable],
    ['THREADING', threading],
    ['TIEUP', tieUp],
    ['TREADLING', treadling],
    ['WARP COLORS', warpColors],
    ['WEFT COLORS', weftColors],
  ]);
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.replace(/(.)/g, '$1$1') : h;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
