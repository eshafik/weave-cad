import { describe, expect, it } from 'vitest';
import { liftPlan, plain, twill } from '@textile/engine';
import { LoomSimulator, PHASES, type Phase } from '../src/index.js';

const opts = { clothEnds: 48 };

describe('the loom cycle', () => {
  it('walks shed -> insert -> beat -> close, in that order', () => {
    const sim = new LoomSimulator(plain(), opts);
    const seen: Phase[] = [];
    let last: Phase | null = null;

    // One full pick, sampled finely.
    for (let t = 0; t < 2150; t += 25) {
      const s = sim.advance(25);
      if (s.pick > 0) break;
      if (s.phase !== last) {
        seen.push(s.phase);
        last = s.phase;
      }
    }
    expect(seen).toEqual(PHASES);
  });

  it('is deterministic: the same time gives the same state, however you get there', () => {
    const a = new LoomSimulator(twill([2], [2]), opts);
    const b = new LoomSimulator(twill([2], [2]), opts);

    for (let i = 0; i < 40; i++) a.advance(37); // many small steps
    b.advance(37 * 40); // one big one

    expect(a.state().pick).toBe(b.state().pick);
    expect(a.state().phase).toBe(b.state().phase);
    expect(a.state().phaseT).toBeCloseTo(b.state().phaseT, 6);
  });

  it('stepping forward and back returns exactly where it started', () => {
    const sim = new LoomSimulator(twill([2], [2]), opts);
    sim.seek(3, 'beat');
    const before = sim.state();

    sim.stepPhase(1);
    sim.stepPhase(1);
    sim.stepPhase(-1);
    sim.stepPhase(-1);
    const after = sim.state();

    expect(after.pick).toBe(before.pick);
    expect(after.phase).toBe(before.phase);
  });

  it('cannot be stepped back past the first pick', () => {
    const sim = new LoomSimulator(plain(), opts);
    sim.stepPick(-1);
    sim.stepPick(-1);
    expect(sim.state().pick).toBe(0);
  });
});

describe('the shafts follow the lift plan, not a guess', () => {
  // The whole educational claim rests on this: what a student watches must be
  // what the loom would actually do.
  it('raises exactly the shafts the lift plan names, on every pick', () => {
    const weave = twill([2], [2]);
    const { shafts, plan } = liftPlan(weave);
    const sim = new LoomSimulator(weave, opts);

    for (let pick = 0; pick < 8; pick++) {
      // Mid-insertion: the shed is fully open, so lifts are at their extremes.
      const s = sim.seek(pick, 'insert');
      const row = pick % weave.height;

      for (let shaft = 0; shaft < shafts; shaft++) {
        const shouldBeUp = plan[row * shafts + shaft] === 1;
        expect(s.shaftLift[shaft], `pick ${pick}, shaft ${shaft}`).toBe(shouldBeUp ? 1 : 0);
      }
    }
  });

  it('a plain weave alternates its two shafts every pick', () => {
    const sim = new LoomSimulator(plain(), opts);
    expect([...sim.seek(0, 'insert').shaftLift]).toEqual([1, 0]);
    expect([...sim.seek(1, 'insert').shaftLift]).toEqual([0, 1]);
    expect([...sim.seek(2, 'insert').shaftLift]).toEqual([1, 0]);
  });

  it('the shed is shut while the shafts are still rising', () => {
    const sim = new LoomSimulator(plain(), opts);
    expect(sim.seek(0, 'shed').shaftLift[0]).toBe(0); // start of the lift
    expect(sim.seek(0, 'insert').shaftLift[0]).toBe(1); // fully open by insertion
  });
});

describe('the cloth', () => {
  it('does not exist until the pick has been beaten up', () => {
    const sim = new LoomSimulator(plain(), opts);
    expect(sim.seek(0, 'shed').wovenPicks).toBe(0);
    expect(sim.seek(0, 'insert').wovenPicks).toBe(0); // laid in, but not yet cloth
    expect(sim.seek(0, 'close').wovenPicks).toBe(1); // beaten up: now it is cloth
  });

  it('grows by exactly one pick per cycle', () => {
    const sim = new LoomSimulator(twill([2], [2]), opts);
    for (let pick = 0; pick < 6; pick++) {
      expect(sim.seek(pick, 'close').wovenPicks).toBe(pick + 1);
    }
  });
});
