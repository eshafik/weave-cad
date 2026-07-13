import { useSyncExternalStore } from 'react';
import { PHASES, PHASE_DESCRIPTION, PHASE_LABEL } from '@textile/animation';
import { loom } from './loomController.js';
import { useT } from '../i18n/index.js';

/**
 * Play, pause, and -- the one a class actually uses -- step one PHASE at a time,
 * with the phase named and explained on screen. Speed goes down to a quarter,
 * because the point is to watch, not to get through it.
 */
export function Transport() {
  const t = useT();
  const d = useSyncExternalStore(loom.subscribeDiscrete, loom.getDiscrete);

  return (
    <div className="transport">
      <button
        className={d.enabled ? 'tool active' : 'tool'}
        onClick={() => loom.setEnabled(!d.enabled)}
        title={t('weaving.modeHint')}
      >
        {t('weaving.mode')}
      </button>

      <div className="group">
        <button className="tool" onClick={() => loom.stepPhase(-1)} title={t('weaving.previousPhase')}>
          ⏮
        </button>
        <button className="tool" onClick={() => loom.stepPick(-1)} title={t('weaving.previousPick')}>
          ◀◀
        </button>
        <button className="tool play" onClick={() => loom.toggle()}>
          {d.playing ? `❚❚ ${t('weaving.pause')}` : `▶ ${t('weaving.play')}`}
        </button>
        <button className="tool" onClick={() => loom.stepPick(1)} title={t('weaving.nextPick')}>
          ▶▶
        </button>
        <button className="tool" onClick={() => loom.stepPhase(1)} title={t('weaving.nextPhase')}>
          ⏭
        </button>
        <button className="tool" onClick={() => loom.reset()} title={t('weaving.restart')}>
          ↺
        </button>
      </div>

      <label className="speed">
        <span>{t('weaving.speed')}</span>
        <input
          type="range"
          min={0.25}
          max={3}
          step={0.25}
          value={d.speed}
          onChange={(e) => loom.setSpeed(Number(e.target.value))}
        />
        <b>{d.speed.toFixed(2)}×</b>
      </label>

      <label className="loop-toggle">
        <input type="checkbox" checked={d.loop} onChange={(e) => loom.setLoop(e.target.checked)} />
        {t('weaving.loop')}
      </label>

      <div className="phase-readout">
        <div className="phase-steps">
          {PHASES.map((p) => (
            <span key={p} className={p === d.phase && d.enabled ? 'step on' : 'step'}>
              {PHASE_LABEL[p]}
            </span>
          ))}
        </div>
        <p className="phase-desc">
          {d.enabled ? (
            <>
              <b>{t('weaving.pick', { number: d.pick + 1 })}</b> — {PHASE_DESCRIPTION[d.phase]}
            </>
          ) : (
            t('weaving.off')
          )}
        </p>
      </div>
    </div>
  );
}
