/**
 * The draft: how a weave is actually set up on a loom.
 *
 *   threading   which shaft each warp end is threaded through
 *   tie-up      which shafts each treadle raises
 *   treadling   which treadle is pressed for each pick
 *
 * These three, combined, produce the interlacement matrix:
 *
 *   warpUp(end, pick) = tieUp[ treadling[pick] ][ threading[end] ]
 *
 * There is still exactly ONE source of truth -- the WeaveSpec -- but it can be
 * written either way round, and the interlacement matrix is always derived from
 * it by compile():
 *
 *   spec kind 'draft'   the user authored a loom setup; weave it to get cloth
 *   anything else       the user authored cloth; shaft-reduce it to get a setup
 *
 * A draft cannot express a jacquard (that is the whole reason jacquards exist),
 * so the matrix has to remain expressible on its own. But a weaver thinks in
 * threadings and tie-ups, so the draft has to be authorable too. Supporting both
 * as specs -- rather than storing a matrix AND a draft and syncing them -- is
 * what keeps the two from ever disagreeing.
 */
import { type WeaveMatrix, at, createMatrix, set } from './matrix.js';
import type { WeaveSpec } from './generators.js';

export interface Draft {
  shafts: number;
  treadles: number;
  /** end -> shaft */
  threading: Uint16Array;
  /** treadle * shafts + shaft -> 1 if that treadle raises that shaft */
  tieUp: Uint8Array;
  /** pick -> treadle */
  treadling: Uint16Array;
}

/**
 * A dobby loom has no tie-up: each pick simply names the set of shafts to lift.
 * pick * shafts + shaft -> 1 if raised. This is what drives the animation, and
 * what a dobby chain or a lift-plan printout contains.
 */
export type LiftPlan = Uint8Array;

/** Beyond this many shafts a loom cannot control the ends in groups: it needs
 * to control each end individually, which is what a jacquard does. */
export const MAX_PRACTICAL_SHAFTS = 32;

export function draftToMatrix(draft: Draft, width: number, height: number): WeaveMatrix {
  const m = createMatrix(width, height);
  for (let p = 0; p < height; p++) {
    const treadle = draft.treadling[p % draft.treadling.length]!;
    for (let e = 0; e < width; e++) {
      const shaft = draft.threading[e % draft.threading.length]!;
      const up = draft.tieUp[treadle * draft.shafts + shaft] ? 1 : 0;
      set(m, e, p, up as 0 | 1);
    }
  }
  return m;
}

/**
 * Shaft reduction: the inverse problem, and the single most useful algorithm in
 * the engine.
 *
 * A shaft raises every end threaded on it AT THE SAME TIME. So two ends can
 * share a shaft if and only if they lift identically on every pick -- that is,
 * if their COLUMNS in the interlacement matrix are identical. Group the
 * identical columns and you have the minimum possible number of shafts, which
 * is exactly the question a weaver asks first: "can I weave this on my loom?"
 *
 * The same argument applied to rows (now expressed over shafts rather than
 * ends) gives the treadles and the tie-up.
 */
export function matrixToDraft(m: WeaveMatrix): Draft {
  // --- shafts: group ends with identical lifting behaviour ------------------
  const threading = new Uint16Array(m.width);
  const shaftKeys: string[] = [];
  const shaftOfKey = new Map<string, number>();

  for (let e = 0; e < m.width; e++) {
    let key = '';
    for (let p = 0; p < m.height; p++) key += at(m, e, p);

    let shaft = shaftOfKey.get(key);
    if (shaft === undefined) {
      // Shafts are numbered in order of first appearance, so a plain twill
      // comes out as a straight draw (1,2,3,4...) exactly as a weaver expects.
      shaft = shaftKeys.length;
      shaftKeys.push(key);
      shaftOfKey.set(key, shaft);
    }
    threading[e] = shaft;
  }
  const shafts = shaftKeys.length;

  // --- treadles: group picks with identical shaft-lifting ------------------
  const treadling = new Uint16Array(m.height);
  const treadleLifts: string[] = [];
  const treadleOfKey = new Map<string, number>();

  for (let p = 0; p < m.height; p++) {
    // Every end on a shaft lifts together, so the shaft's state on this pick is
    // just the state of any one of its ends. shaftKeys[s][p] is exactly that.
    let key = '';
    for (let s = 0; s < shafts; s++) key += shaftKeys[s]![p]!;

    let treadle = treadleOfKey.get(key);
    if (treadle === undefined) {
      treadle = treadleLifts.length;
      treadleLifts.push(key);
      treadleOfKey.set(key, treadle);
    }
    treadling[p] = treadle;
  }
  const treadles = treadleLifts.length;

  const tieUp = new Uint8Array(treadles * shafts);
  for (let t = 0; t < treadles; t++) {
    for (let s = 0; s < shafts; s++) {
      tieUp[t * shafts + s] = treadleLifts[t]![s] === '1' ? 1 : 0;
    }
  }

  return { shafts, treadles, threading, tieUp, treadling };
}

/** The dobby view: for each pick, which shafts are raised. Drives the animation. */
export function liftPlan(m: WeaveMatrix): { shafts: number; plan: LiftPlan } {
  const draft = matrixToDraft(m);
  const plan = new Uint8Array(m.height * draft.shafts);

  for (let p = 0; p < m.height; p++) {
    const treadle = draft.treadling[p]!;
    for (let s = 0; s < draft.shafts; s++) {
      plan[p * draft.shafts + s] = draft.tieUp[treadle * draft.shafts + s]!;
    }
  }
  return { shafts: draft.shafts, plan };
}

/**
 * The draft a weave should be DISPLAYED with.
 *
 * If the user authored a loom setup, show them the setup they authored -- their
 * shaft numbering, their treadle count, even a shaft an edit has temporarily
 * left empty. Re-deriving it on every keystroke would renumber the shafts under
 * their hands the moment two of them became momentarily identical.
 *
 * Only fall back to deriving one, by shaft reduction, for a weave that was never
 * expressed as a draft in the first place.
 */
export function draftOf(spec: WeaveSpec, weave: WeaveMatrix): Draft {
  if (spec.kind !== 'draft') return matrixToDraft(weave);

  const tieUp = new Uint8Array(spec.treadles * spec.shafts);
  for (let t = 0; t < spec.treadles; t++) {
    const row = spec.tieUp[t] ?? '';
    for (let s = 0; s < spec.shafts; s++) {
      tieUp[t * spec.shafts + s] = row[s] === '1' ? 1 : 0;
    }
  }
  return {
    shafts: spec.shafts,
    treadles: spec.treadles,
    threading: Uint16Array.from(spec.threading),
    tieUp,
    treadling: Uint16Array.from(spec.treadling),
  };
}

/**
 * What kind of loom this weave demands.
 *   plain    2 shafts: a rigid-heddle or the simplest 2-shaft loom will do it.
 *   shaft    3..32 shafts: a table, treadle or dobby loom.
 *   jacquard beyond any shaft loom -- every end must be controlled individually.
 *
 * Note that a 4-shaft twill is a SHAFT loom weave, not a "plain" one: plain
 * refers to the 2-shaft case specifically, not to "simple".
 */
export type LoomClass = 'plain' | 'shaft' | 'jacquard';

export interface DraftAnalysis {
  shafts: number;
  treadles: number;
  loom: LoomClass;
  /** A straight draw threads 1,2,3...n and repeats: the simplest possible setup. */
  straightDraw: boolean;
}

export function analyseDraft(m: WeaveMatrix): DraftAnalysis {
  const draft = matrixToDraft(m);

  let straight = true;
  for (let e = 0; e < m.width; e++) {
    if (draft.threading[e] !== e % draft.shafts) {
      straight = false;
      break;
    }
  }

  const loom: LoomClass =
    draft.shafts > MAX_PRACTICAL_SHAFTS ? 'jacquard' : draft.shafts <= 2 ? 'plain' : 'shaft';

  return { shafts: draft.shafts, treadles: draft.treadles, loom, straightDraw: straight };
}
