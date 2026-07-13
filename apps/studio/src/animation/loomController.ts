/**
 * Drives the loom simulator and fans each frame out to whoever is drawing.
 *
 * Lives outside React on purpose. At 60fps a React state update per frame would
 * re-render the whole panel tree sixty times a second to move one shuttle. So
 * the per-frame path is a plain callback into the canvases, and React is only
 * told when something DISCRETE changes -- the phase, or the pick -- which
 * happens a couple of times a second and is what the labels actually show.
 */
import { type LoomState, LoomSimulator, type Phase } from '@textile/animation';
import type { WeaveMatrix } from '@textile/engine';
import type { WeavingState } from '@textile/render';

export interface Discrete {
  playing: boolean;
  pick: number;
  phase: Phase;
  speed: number;
  loop: boolean;
  enabled: boolean;
}

const CLOTH_ENDS = 48;

class LoomController {
  private sim: LoomSimulator | null = null;
  private last: LoomState | null = null;
  private frameFns = new Set<(s: LoomState) => void>();
  private discreteFns = new Set<() => void>();

  private playing = false;
  private speed = 1;
  private loop = true;
  private enabled = false;
  private discrete: Discrete = {
    playing: false,
    pick: 0,
    phase: 'shed',
    speed: 1,
    loop: true,
    enabled: false,
  };

  setWeave(weave: WeaveMatrix): void {
    // Editing the weave mid-animation must not leave the loom running a lift
    // plan that no longer exists: rebuild, and start the cloth again.
    this.sim = new LoomSimulator(weave, { clothEnds: CLOTH_ENDS });
    this.emitFrame(this.sim.reset());
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.playing = on && this.playing;
    if (!on && this.sim) this.sim.reset();
    this.pushDiscrete();
    if (this.sim) this.emitFrame(this.sim.state());
  }

  play(): void {
    if (!this.enabled) this.enabled = true;
    this.playing = true;
    this.pushDiscrete();
  }

  pause(): void {
    this.playing = false;
    this.pushDiscrete();
  }

  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  setSpeed(speed: number): void {
    this.speed = speed;
    this.pushDiscrete();
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
    this.pushDiscrete();
  }

  stepPick(dir: 1 | -1): void {
    if (!this.sim) return;
    this.pause();
    this.enabled = true;
    this.emitFrame(this.sim.stepPick(dir));
  }

  /** One phase at a time: stop the loom with the shed open and look at it. */
  stepPhase(dir: 1 | -1): void {
    if (!this.sim) return;
    this.pause();
    this.enabled = true;
    this.emitFrame(this.sim.stepPhase(dir));
  }

  reset(): void {
    if (!this.sim) return;
    this.emitFrame(this.sim.reset());
  }

  /** Called by the canvas rAF -- the app's single ticker. */
  tick(dtMs: number): void {
    if (!this.playing || !this.sim) return;

    const state = this.sim.advance(dtMs * this.speed);

    // Looping means "keep weaving": the lift plan already repeats by itself, so
    // the loom just carries on and the cloth ACCUMULATES. Resetting to pick 0
    // would wipe the cloth every repeat, which is the opposite of what someone
    // watching cloth being made wants to see.
    //
    // With loop off, the loom stops after one full repeat -- the natural place
    // to stop and look at what you have made.
    if (!this.loop && state.pick >= this.sim.repeatPicks) {
      this.sim.seek(this.sim.repeatPicks, 'shed');
      this.pause();
      this.emitFrame(this.sim.state());
      return;
    }
    this.emitFrame(state);
  }

  /** What the fabric renderer needs: nothing about sheds, just where the cloth is. */
  weavingState(): WeavingState | null {
    if (!this.enabled || !this.sim || !this.last) return null;
    return {
      fellPick: this.last.wovenPicks,
      clothEnds: CLOTH_ENDS,
      weftEnd: this.last.weftPos * CLOTH_ENDS,
    };
  }

  get state(): LoomState | null {
    return this.last;
  }
  get clothEnds(): number {
    return CLOTH_ENDS;
  }
  get isEnabled(): boolean {
    return this.enabled;
  }

  subscribeFrame(fn: (s: LoomState) => void): () => void {
    this.frameFns.add(fn);
    if (this.last) fn(this.last);
    return () => this.frameFns.delete(fn);
  }

  subscribeDiscrete = (fn: () => void): (() => void) => {
    this.discreteFns.add(fn);
    return () => this.discreteFns.delete(fn);
  };

  getDiscrete = (): Discrete => this.discrete;

  private emitFrame(state: LoomState): void {
    const prev = this.last;
    this.last = state;
    for (const fn of this.frameFns) fn(state);

    if (!prev || prev.pick !== state.pick || prev.phase !== state.phase) {
      this.pushDiscrete();
    }
  }

  private pushDiscrete(): void {
    // A fresh object each time, because useSyncExternalStore compares by identity.
    this.discrete = {
      playing: this.playing,
      pick: this.last?.pick ?? 0,
      phase: this.last?.phase ?? 'shed',
      speed: this.speed,
      loop: this.loop,
      enabled: this.enabled,
    };
    for (const fn of this.discreteFns) fn();
  }
}

export const loom = new LoomController();
