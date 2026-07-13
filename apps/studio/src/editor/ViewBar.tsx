import { useView } from '../store/view.js';
import { useUI } from '../store/ui.js';
import { useT } from '../i18n/index.js';

/**
 * Navigation and guides.
 *
 * "Fit" frames one FABRIC repeat -- the tile that actually repeats on the cloth,
 * colour included. Framing the weave repeat instead would cut a houndstooth in
 * half, which is exactly the sort of thing that makes a designer distrust a tool.
 */
export function ViewBar() {
  const t = useT();
  const zoom = useView((s) => s.zoomPercent);
  const grid = useView((s) => s.grid);
  const bounds = useView((s) => s.repeatBounds);
  const request = useView((s) => s.request);
  const hasSelection = useUI((s) => s.selection !== null);

  return (
    <div className="group view-bar">
      <button
        className="tool"
        onClick={() => request({ kind: 'fit-repeat', repeats: 1 })}
        title={`${t('view.fitRepeatHint')} (⌘0)`}
      >
        {t('view.fitRepeat')}
      </button>
      <button
        className="tool"
        onClick={() => request({ kind: 'fit-repeat', repeats: 8 })}
        title={t('view.fitClothHint')}
      >
        {t('view.fitCloth')}
      </button>
      <button
        className="tool"
        disabled={!hasSelection}
        onClick={() => request({ kind: 'fit-selection' })}
        title={t('view.fitSelectionHint')}
      >
        {t('view.fitSelection')}
      </button>

      <button
        className="tool"
        aria-label={t('view.zoomOut')}
        onClick={() => request({ kind: 'zoom-by', factor: 1.4 })}
      >
        −
      </button>
      <button
        className="tool zoom-readout"
        onClick={() => request({ kind: 'zoom-to', pixelsPerThread: 8 })}
        title={`${t('view.actualSize')} (8 px)`}
      >
        {zoom.toFixed(0)}%
      </button>
      <button
        className="tool"
        aria-label={t('view.zoomIn')}
        onClick={() => request({ kind: 'zoom-by', factor: 1 / 1.4 })}
      >
        +
      </button>

      <button
        className={grid ? 'tool active' : 'tool'}
        aria-pressed={grid}
        onClick={() => useView.getState().toggleGrid()}
        title={t('view.gridHint')}
      >
        {t('view.grid')}
      </button>
      <button
        className={bounds ? 'tool active' : 'tool'}
        aria-pressed={bounds}
        onClick={() => useView.getState().toggleRepeatBounds()}
        title={t('view.guidesHint')}
      >
        {t('view.guides')}
      </button>
    </div>
  );
}
