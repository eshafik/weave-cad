import { useMemo, useState } from 'react';
import type { Fabric, WeaveMatrix, Yarn } from '@textile/engine';
import {
  type ExportFormat,
  type ExportScope,
  PAPER,
  download,
  exportPdf,
  exportRaster,
  exportSvg,
  planExport,
  svgBlob,
} from '@textile/export';
import { type MessageKey, useT } from '../i18n/index.js';
import { useView } from '../store/view.js';

interface Props {
  weave: WeaveMatrix;
  fabric: Fabric;
  warpYarn: Yarn;
  weftYarn: Yarn;
  name: string;
  onClose: () => void;
}

// File-format names are not translated: PNG is PNG in every language.
const FORMATS: { id: ExportFormat; label: string; note: MessageKey }[] = [
  { id: 'png', label: 'PNG', note: 'export.pngHint' },
  { id: 'jpeg', label: 'JPEG', note: 'export.jpegHint' },
  { id: 'svg', label: 'SVG', note: 'export.svgHint' },
  { id: 'pdf', label: 'PDF', note: 'export.pdfHint' },
];

const SCOPES: { id: ExportScope; label: MessageKey; note: MessageKey }[] = [
  { id: 'repeat', label: 'export.oneRepeat', note: 'export.oneRepeatHint' },
  { id: 'fabric', label: 'export.pieceOfCloth', note: 'export.pieceOfClothHint' },
  { id: 'viewport', label: 'export.viewport', note: 'export.viewportHint' },
];

export function ExportDialog({ weave, fabric, warpYarn, weftYarn, name, onClose }: Props) {
  const t = useT();
  const [scope, setScope] = useState<ExportScope>('repeat');
  const [format, setFormat] = useState<ExportFormat>('png');
  const [dpi, setDpi] = useState(300);
  const [size, setSize] = useState<{ width: number; height: number }>(PAPER.A4);
  const [transparent, setTransparent] = useState(false);
  const [repeats, setRepeats] = useState(6);
  const visible = useView((s) => s.visible);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = useMemo(
    () => ({
      scope,
      format,
      dpi,
      clothSizeMm: size,
      transparent,
      repeats: { x: repeats, y: repeats },
      ...(visible ? { viewport: visible } : {}),
    }),
    [scope, format, dpi, size, transparent, repeats, visible],
  );

  // Show the true output size before the user commits. A 300 dpi A2 is 35
  // megapixels, and they deserve to know that before they wait for it.
  const plan = useMemo(() => {
    try {
      return planExport(request, weave, fabric);
    } catch {
      return null;
    }
  }, [request, weave, fabric]);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const stem = name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'fabric';

      if (format === 'svg') {
        const svg = exportSvg(weave, fabric, {
          transparent,
          rounded: true,
          repeatsX: repeats,
          repeatsY: repeats,
        });
        download(svgBlob(svg), `${stem}.svg`);
      } else if (format === 'pdf') {
        // The PDF embeds a PNG, so the raster path runs first -- one renderer,
        // one code path, no chance of the picture and the spec sheet disagreeing.
        const raster = await exportRaster(weave, fabric, { ...request, format: 'png' });
        const bytes = new Uint8Array(await raster.blob.arrayBuffer());
        const blob = await exportPdf(weave, fabric, warpYarn, weftYarn, {
          title: name,
          imagePng: bytes,
          imageMm: { width: raster.plan.rect.widthMm, height: raster.plan.rect.heightMm },
          includeSpecSheet: true,
        });
        download(blob, `${stem}.pdf`);
      } else {
        const raster = await exportRaster(weave, fabric, request);
        download(raster.blob, `${stem}.${format}`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-label={t('export.title')}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>{t('export.title')}</h2>

        <h3>{t('export.what')}</h3>
        <div className="choices">
          {SCOPES.map((s) => (
            <button
              key={s.id}
              className={scope === s.id ? 'choice active' : 'choice'}
              onClick={() => setScope(s.id)}
            >
              <b>{t(s.label)}</b>
              <span>{t(s.note)}</span>
            </button>
          ))}
        </div>

        {scope === 'repeat' ? (
          <div className="field-row">
            <label>
              {t('export.repeatsEachWay')}
              <input
                type="number"
                min={1}
                max={40}
                value={repeats}
                onChange={(e) => setRepeats(Math.max(1, Number(e.target.value)))}
              />
            </label>
            <p className="hint-inline">{t('export.repeatsNote')}</p>
          </div>
        ) : null}

        {scope === 'fabric' ? (
          <div className="field-row">
            <label>
              {t('export.width')}
              <input
                type="number"
                value={size.width}
                min={10}
                max={2000}
                onChange={(e) => setSize({ ...size, width: Number(e.target.value) })}
              />
            </label>
            <label>
              {t('export.height')}
              <input
                type="number"
                value={size.height}
                min={10}
                max={2000}
                onChange={(e) => setSize({ ...size, height: Number(e.target.value) })}
              />
            </label>
            <div className="papers">
              {Object.entries(PAPER).map(([label, p]) => (
                <button key={label} className="tool" onClick={() => setSize(p)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <h3>{t('export.format')}</h3>
        <div className="choices">
          {FORMATS.map((f) => (
            <button
              key={f.id}
              className={format === f.id ? 'choice active' : 'choice'}
              onClick={() => setFormat(f.id)}
            >
              <b>{f.label}</b>
              <span>{t(f.note)}</span>
            </button>
          ))}
        </div>

        {format !== 'svg' ? (
          <div className="field-row">
            <label>
              {t('export.resolution')}
              <select value={dpi} onChange={(e) => setDpi(Number(e.target.value))}>
                <option value={96}>{t('export.dpiScreen')}</option>
                <option value={150}>{t('export.dpiDraft')}</option>
                <option value={300}>{t('export.dpiPrint')}</option>
                <option value={600}>{t('export.dpiFine')}</option>
              </select>
            </label>
            {format === 'png' ? (
              <label className="check">
                <input
                  type="checkbox"
                  checked={transparent}
                  onChange={(e) => setTransparent(e.target.checked)}
                />
                {t('export.transparent')}
              </label>
            ) : null}
          </div>
        ) : null}

        {plan && format !== 'svg' ? (
          <p className="plan">
            <b>
              {plan.widthPx.toLocaleString()} × {plan.heightPx.toLocaleString()} px
            </b>{' '}
            ({plan.megapixels.toFixed(1)} MP
            {plan.tiles.length > 1 ? t('export.tiles', { count: plan.tiles.length }) : ''})
          </p>
        ) : null}

        {error ? <p className="modal-error">{error}</p> : null}

        <div className="modal-actions">
          <button className="tool" onClick={onClose} disabled={busy}>
            {t('export.cancel')}
          </button>
          <button className="tool primary" onClick={run} disabled={busy}>
            {busy ? t('export.running') : t('export.run')}
          </button>
        </div>
      </div>
    </div>
  );
}
