/**
 * The loom simulator.
 *
 * Weaving one pick is a fixed cycle of four motions, and every loom ever built
 * -- handloom, dobby, air-jet -- performs them in this order:
 *
 *   1. SHED      the shafts named by the lift plan rise, splitting the warp
 *                into an upper and lower layer. The gap is the shed.
 *   2. INSERT    the weft is carried through that gap, from one selvedge to
 *                the other.
 *   3. BEAT      the reed pushes the new pick up against the fell of the cloth
 *                -- the boundary between woven cloth and bare warp.
 *   4. CLOSE     the shafts return, trapping the pick. The cloth advances.
 *
 * This class is a PURE STATE MACHINE. It owns no timer, holds no canvas and
 * draws nothing: you hand it elapsed milliseconds and it hands you back what
 * the loom looks like. That is what makes stepping backwards frame-exact and
 * scrubbing trivial -- both are just a different time value.
 *
 * Crucially the shafts are driven by the engine's real lift plan, so what a
 * student watches is what the loom would actually do. An animation that merely
 * looked plausible would teach the wrong thing.
 */
import { type WeaveMatrix, liftPlan, matrixToDraft } from '@textile/engine';

export type Phase = 'shed' | 'insert' | 'beat' | 'close';

export const PHASES: Phase[] = ['shed', 'insert', 'beat', 'close'];

export const PHASE_LABEL: Record<Phase, string> = {
  shed: 'Shed forming',
  insert: 'Weft insertion',
  beat: 'Beat-up',
  close: 'Shed closing',
};

export const PHASE_DESCRIPTION: Record<Phase, string> = {
  shed: 'The shafts named by this pick’s lift plan rise, splitting the warp in two.',
  insert: 'The shuttle carries the weft through the gap, from selvedge to selvedge.',
  beat: 'The reed drives the new pick up against the fell of the cloth.',
  close: 'The shafts return, trapping the pick. The cloth advances by one pick.',
};

/** Milliseconds per phase at speed 1. Insertion is the long one, as on a loom. */
const PHASE_MS: Record<Phase, number> = {
  shed: 500,
  insert: 900,
  beat: 350,
  close: 400,
};

const CYCLE_MS = PHASES.reduce((sum, p) => sum + PHASE_MS[p], 0);

export interface LoomState {
  /** The pick currently being woven (0-based, absolute). */
  pick: number;
  phase: Phase;
  /** Progress within the current phase, 0..1. */
  phaseT: number;
  /** Per shaft: 0 = down, 1 = fully raised. Eased, so the motion is not linear. */
  shaftLift: Float32Array;
  /** Which shaft each end is threaded on -- the side view needs it to draw the warp. */
  threading: Uint16Array;
  /** Shuttle position across the cloth, 0..1. Only meaningful during 'insert'. */
  weftPos: number;
  /** Reed position: 0 = back, 1 = hard against the fell. */
  reedPos: number;
  /**
   * How many picks of cloth exist. The renderer masks the fabric above this:
   * cloth below the fell, bare warp above it.
   */
  wovenPicks: number;
  shafts: number;
}

export interface LoomOptions {
  /** Ends across the cloth being woven. Gives the animation two selvedges. */
  clothEnds: number;
}

/** Ease in and out: a loom's shafts accelerate and decelerate, they do not snap. */
function ease(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

export class LoomSimulator {
  private plan: Uint8Array;
  readonly shafts: number;
  private threading: Uint16Array;
  private picks: number;
  private timeMs = 0;

  constructor(
    weave: WeaveMatrix,
    private readonly options: LoomOptions,
  ) {
    const lp = liftPlan(weave);
    this.plan = lp.plan;
    this.shafts = lp.shafts;
    this.picks = weave.height;
    // Same reduction that produced the lift plan, so the shafts the animation
    // raises and the ends it raises them by can never disagree with the draft.
    this.threading = matrixToDraft(weave).threading;
  }

  get clothEnds(): number {
    return this.options.clothEnds;
  }

  /** Total picks in one weave repeat: the loop point. */
  get repeatPicks(): number {
    return this.picks;
  }

  get elapsedMs(): number {
    return this.timeMs;
  }

  advance(dtMs: number): LoomState {
    this.timeMs = Math.max(0, this.timeMs + dtMs);
    return this.state();
  }

  /** Jump to the start of a pick, or to a specific phase within it. */
  seek(pick: number, phase: Phase = 'shed'): LoomState {
    let offset = 0;
    for (const p of PHASES) {
      if (p === phase) break;
      offset += PHASE_MS[p];
    }
    this.timeMs = Math.max(0, pick) * CYCLE_MS + offset;
    return this.state();
  }

  /** Step one whole pick. Lands exactly on a phase boundary, so it is reversible. */
  stepPick(dir: 1 | -1): LoomState {
    const { pick } = this.decode(this.timeMs);
    return this.seek(Math.max(0, pick + dir), 'shed');
  }

  /**
   * Step one PHASE. This is the mode a class actually learns from: stop the loom
   * with the shed open and look at it.
   */
  stepPhase(dir: 1 | -1): LoomState {
    const { pick, phase } = this.decode(this.timeMs);
    let index = PHASES.indexOf(phase) + dir;
    let nextPick = pick;

    if (index < 0) {
      index = PHASES.length - 1;
      nextPick = Math.max(0, pick - 1);
    } else if (index >= PHASES.length) {
      index = 0;
      nextPick = pick + 1;
    }
    return this.seek(nextPick, PHASES[index]!);
  }

  reset(): LoomState {
    this.timeMs = 0;
    return this.state();
  }

  private decode(timeMs: number): { pick: number; phase: Phase; phaseT: number } {
    const pick = Math.floor(timeMs / CYCLE_MS);
    let within = timeMs - pick * CYCLE_MS;

    for (const phase of PHASES) {
      if (within < PHASE_MS[phase]) {
        return { pick, phase, phaseT: within / PHASE_MS[phase] };
      }
      within -= PHASE_MS[phase];
    }
    return { pick, phase: 'close', phaseT: 1 };
  }

  state(): LoomState {
    const { pick, phase, phaseT } = this.decode(this.timeMs);
    const row = pick % this.picks;

    const shaftLift = new Float32Array(this.shafts);
    for (let s = 0; s < this.shafts; s++) {
      const raised = this.plan[row * this.shafts + s] === 1;
      if (!raised) continue;

      // The shed opens during 'shed', stays open while the weft crosses and the
      // reed beats, and closes during 'close'. A shaft that is not lifted on
      // this pick never leaves the floor.
      shaftLift[s] =
        phase === 'shed' ? ease(phaseT) : phase === 'close' ? 1 - ease(phaseT) : 1;
    }

    // The shuttle only travels during insertion. Before it, it waits at the
    // selvedge; after, it has arrived at the far one.
    const weftPos =
      phase === 'shed' ? 0 : phase === 'insert' ? ease(phaseT) : 1;

    // The reed sits back out of the way, then drives forward on the beat.
    const reedPos = phase === 'beat' ? ease(phaseT) : phase === 'close' ? 1 - phaseT : 0;

    // The pick only becomes cloth once it has been beaten up against the fell.
    const wovenPicks = phase === 'close' || (phase === 'beat' && phaseT > 0.9) ? pick + 1 : pick;

    return {
      pick,
      phase,
      phaseT,
      shaftLift,
      threading: this.threading,
      weftPos,
      reedPos,
      wovenPicks,
      shafts: this.shafts,
    };
  }
}
