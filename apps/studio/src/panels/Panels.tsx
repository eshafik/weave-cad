/**
 * The two property panels, as components rather than as chunks of App.
 *
 * The desktop shell docks them either side of the canvas; the mobile shell puts
 * them behind tabs. Same components, same behaviour, no second implementation to
 * drift out of sync.
 */
import { spacingMm } from '@textile/engine';
import { type WeaveEntry, weaveById } from '@textile/weaves';
import { dispatch, docStore } from '../store/doc.js';
import {
  resizeRepeat,
  setColorRepeat,
  setDensity,
  setShaftCount,
  setTreadleCount,
  setTwist,
  setWeaveSpec,
  setYarnCount,
  setYarnField,
  setYarnTexture,
  setYarnTextureScale,
} from '../store/commands.js';
import { importTexture } from '../yarn/importTexture.js';
import { useUI } from '../store/ui.js';
import { useFabric } from '../state/useFabric.js';
import { YARNS, fabricFrom } from '../library.js';
import { useRef, useState } from 'react';
import { WeaveLibrary } from '../editor/WeaveLibrary.js';
import { useT } from '../i18n/index.js';

export function loadWeave(entry: WeaveEntry): void {
  useUI.getState().setPickedWeave(entry.id);
  const f = fabricFrom(entry);
  dispatch(setWeaveSpec(entry.spec, `Load ${entry.name}`, entry.name));
  dispatch(setDensity(f.warp.epi, f.weft.ppi));
  dispatch(setColorRepeat('warp', f.warp.repeat.yarns));
  dispatch(setColorRepeat('weft', f.weft.repeat.yarns));
  docStore().breakCoalescing();
}

export function LibraryPanel() {
  const t = useT();
  const { fabric, kind } = useFabric();
  const pickedId = useUI((s) => s.pickedWeave);
  const picked = weaveById(pickedId);
  const custom = kind === 'matrix' || kind === 'draft';

  return (
    <>
      <h2>{t('library.title')}</h2>
      <WeaveLibrary selectedId={custom ? null : pickedId} onPick={loadWeave} />
      {picked ? <p className="note">{picked.note}</p> : null}

      <h2>{t('yarn.colourRepeat')}</h2>
      <ColorRepeatRow axis="warp" ids={fabric.warp.repeat.yarns} />
      <ColorRepeatRow axis="weft" ids={fabric.weft.repeat.yarns} />
    </>
  );
}

export function PropertiesPanel() {
  const t = useT();
  const { fabric, weave, draft, shownDraft, warpYarn, analysis, packing } = useFabric();

  const resize = (dw: number, dh: number) => {
    dispatch(
      resizeRepeat(
        Math.max(2, Math.min(64, weave.width + dw)),
        Math.max(2, Math.min(64, weave.height + dh)),
      ),
    );
    docStore().breakCoalescing();
  };

  return (
    <>
      {/* The repeat size is a property of the structure, not a tool. It used to
          live in the toolbar, where it helped push the drawing tools off the
          edge of the screen. */}
      <h2>{t('structure.title')}</h2>
      <Stepper
        label={t('structure.repeatWidth')}
        value={weave.width}
        min={2}
        max={64}
        onChange={(v) => resize(v - weave.width, 0)}
      />
      <Stepper
        label={t('structure.repeatHeight')}
        value={weave.height}
        min={2}
        max={64}
        onChange={(v) => resize(0, v - weave.height)}
      />

      <h2>{t('density.title')}</h2>
      <Slider
        label={t('density.epi')}
        value={fabric.warp.epi}
        min={12}
        max={220}
        onChange={(v) => dispatch(setDensity(v, fabric.weft.ppi))}
      />
      <Slider
        label={t('density.ppi')}
        value={fabric.weft.ppi}
        min={12}
        max={220}
        onChange={(v) => dispatch(setDensity(fabric.warp.epi, v))}
      />

      <h2>{t('yarn.title')}</h2>
      <Slider
        label={t('yarn.count')}
        value={warpYarn.count.value}
        min={4}
        max={80}
        onChange={(v) => dispatch(setYarnCount(v))}
      />
      <Slider
        label={t('yarn.twist')}
        value={warpYarn.twist.tpi}
        min={0}
        max={40}
        onChange={(v) => dispatch(setTwist(v))}
      />
      <Slider
        label={t('yarn.flatten')}
        value={warpYarn.flatten}
        min={1}
        max={2}
        step={0.01}
        onChange={(v) => dispatch(setYarnField('flatten', v))}
      />
      <Slider
        label={t('yarn.sheen')}
        value={warpYarn.sheen}
        min={0}
        max={1}
        step={0.01}
        onChange={(v) => dispatch(setYarnField('sheen', v))}
      />
      <Slider
        label={t('yarn.roughness')}
        value={warpYarn.roughness}
        min={0}
        max={1}
        step={0.01}
        onChange={(v) => dispatch(setYarnField('roughness', v))}
      />
      <TextureControl hasTexture={warpYarn.textureId !== undefined} scale={warpYarn.textureScale ?? 1} />

      <h2>{t('loom.title')}</h2>
      <Stepper
        label={t('loom.shafts')}
        value={shownDraft.shafts}
        min={2}
        max={32}
        onChange={(v) => dispatch(setShaftCount(v))}
      />
      <Stepper
        label={t('loom.treadles')}
        value={shownDraft.treadles}
        min={2}
        max={32}
        onChange={(v) => dispatch(setTreadleCount(v))}
      />
      <dl className="metrics">
        <dt>{t('loom.shaftsNeeded')}</dt>
        <dd className={draft.shafts < shownDraft.shafts ? 'dim' : ''}>
          {draft.shafts < shownDraft.shafts
            ? t('loom.someUnused', { count: draft.shafts })
            : draft.shafts}
        </dd>
        <dt>{t('loom.threading')}</dt>
        <dd>{draft.straightDraw ? t('loom.straightDraw') : t('loom.pointedCustom')}</dd>
        <dt>{t('loom.type')}</dt>
        <dd className={draft.loom === 'jacquard' ? 'warn' : ''}>{draft.loom}</dd>
      </dl>

      <h2>{t('cloth.title')}</h2>
      <dl className="metrics">
        <dt>{t('cloth.weight')}</dt>
        <dd>
          <b>{analysis.weight.gsm.toFixed(0)}</b> {t('cloth.gsm')}
        </dd>
        <dt></dt>
        <dd className="dim">{analysis.weight.ozPerSqYd.toFixed(1)} oz/yd²</dd>
        <dt>{t('cloth.coverFactor')}</dt>
        <dd className={analysis.cover.jammed ? 'warn' : ''}>
          {analysis.cover.cloth.toFixed(1)} / 28
        </dd>
        <dt>{t('cloth.crimp')}</dt>
        <dd>{(analysis.crimp.warp * 100).toFixed(1)}%</dd>
        <dt>{t('cloth.diameter')}</dt>
        <dd>{analysis.warpDiameterMm.toFixed(3)} mm</dd>
        <dt>{t('cloth.spacing')}</dt>
        <dd>{spacingMm(fabric.warp.epi).toFixed(3)} mm</dd>
        <dt>{t('cloth.packing')}</dt>
        <dd className={packing > 1 ? 'warn' : ''}>{(packing * 100).toFixed(0)}%</dd>
      </dl>

      {analysis.warnings.length > 0 ? (
        <ul className="warnings">
          {analysis.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function TextureControl({ hasTexture, scale }: { hasTexture: boolean; scale: number }) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File) => {
    setError(null);
    try {
      const tex = await importTexture(file);
      dispatch(setYarnTexture(tex.id, tex));
      docStore().breakCoalescing();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="texture-control">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void pick(file);
          e.target.value = '';
        }}
      />
      <div className="texture-buttons">
        <button className="tool" onClick={() => inputRef.current?.click()}>
          {hasTexture ? t('yarn.textureChange') : t('yarn.textureAdd')}
        </button>
        {hasTexture ? (
          <button
            className="tool"
            onClick={() => {
              dispatch(setYarnTexture(undefined));
              docStore().breakCoalescing();
            }}
          >
            {t('common.delete')}
          </button>
        ) : null}
      </div>
      {hasTexture ? (
        <Slider
          label={t('yarn.textureScale')}
          value={scale}
          min={0.25}
          max={8}
          step={0.25}
          onChange={(v) => dispatch(setYarnTextureScale(v))}
        />
      ) : null}
      {error ? <p className="modal-error">{error}</p> : null}
    </div>
  );
}

function ColorRepeatRow({ axis, ids }: { axis: 'warp' | 'weft'; ids: string[] }) {
  const t = useT();
  const { fabric } = useFabric();
  const palette = Object.keys(YARNS);

  const cycle = (i: number) => {
    const cur = palette.indexOf(ids[i] ?? '');
    const next = palette[(cur + 1) % palette.length]!;
    const updated = [...ids];
    updated[i] = next;
    dispatch(setColorRepeat(axis, updated));
  };

  return (
    <div className="repeat-row">
      <span className="repeat-label">{t(axis === 'warp' ? 'yarn.warp' : 'yarn.weft')}</span>
      <div className="swatches">
        {ids.map((id, i) => (
          <button
            key={`${id}-${i}`}
            className="swatch"
            style={{ background: fabric.yarns[id]?.color ?? '#f0f' }}
            title={`${id} — tap to change`}
            aria-label={`${axis} thread ${i + 1}: ${id}`}
            onClick={() => cycle(i)}
          />
        ))}
      </div>
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="slider">
      <span>
        {label} <b>{step < 1 ? value.toFixed(2) : value}</b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="stepper">
      <span>{label}</span>
      <button className="tool" aria-label={`fewer ${label}`} onClick={() => onChange(Math.max(min, value - 1))}>
        −
      </button>
      <b>{value}</b>
      <button className="tool" aria-label={`more ${label}`} onClick={() => onChange(Math.min(max, value + 1))}>
        +
      </button>
    </div>
  );
}
