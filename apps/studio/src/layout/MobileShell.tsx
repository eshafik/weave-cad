import { useEffect, useState } from 'react';
import { FabricCanvas } from '../FabricCanvas.js';
import { DraftEditor } from '../editor/DraftEditor.js';
import { LoomView } from '../animation/LoomView.js';
import { loom } from '../animation/loomController.js';
import { Transport } from '../animation/Transport.js';
import { LibraryPanel, PropertiesPanel } from '../panels/Panels.js';
import { useFabric } from '../state/useFabric.js';
import { type Tool, useUI } from '../store/ui.js';
import { dispatch, docStore, useHistory } from '../store/doc.js';
import { transformWeave } from '../store/commands.js';
import { ExportDialog } from '../export/ExportDialog.js';
import { FileMenu } from '../project/FileMenu.js';
import { type MessageKey, useT } from '../i18n/index.js';

/**
 * The phone app.
 *
 * One pane at a time, chosen from a bottom tab bar -- because on a 390px screen
 * a split view shows you two things badly instead of one thing well. The tabs
 * follow the task, not the desktop's panel layout:
 *
 *   Fabric   the cloth, full bleed. What you came to see.
 *   Draft    the editable interlacement, with fat touch targets.
 *   Weave    the library and the colour repeat.
 *   Cloth    the numbers.
 *   Weave it the loom, animating.
 *
 * The engine, the renderer and every command are the SAME as on the desktop.
 * Only the chrome differs -- which is the whole reason the packages are split
 * the way they are.
 */

type Tab = 'fabric' | 'draft' | 'weave' | 'cloth' | 'loom';

const TABS: { id: Tab; label: MessageKey; icon: string }[] = [
  { id: 'fabric', label: 'mobile.fabric', icon: '▦' },
  { id: 'draft', label: 'mobile.draft', icon: '⊞' },
  { id: 'weave', label: 'mobile.weaves', icon: '☰' },
  { id: 'cloth', label: 'mobile.cloth', icon: 'ℹ' },
  { id: 'loom', label: 'mobile.weaveIt', icon: '⚙' },
];

const DRAW_TOOLS: { id: Tool; label: MessageKey }[] = [
  { id: 'toggle', label: 'tool.toggle' },
  { id: 'pencil', label: 'tool.warpUp' },
  { id: 'eraser', label: 'tool.weftUp' },
  { id: 'fill', label: 'tool.fill' },
];

export function MobileShell() {
  const t = useT();
  const [tab, setTab] = useState<Tab>('fabric');
  const [exporting, setExporting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const { doc, weave, fabric, shownDraft, analysis, warpYarn, weftYarn, repeat, draft } =
    useFabric();
  const tool = useUI((s) => s.tool);
  const setTool = useUI((s) => s.setTool);
  const { canUndo, canRedo } = useHistory();

  // On a phone, TAPPING a cell should flip it. The pencil is the right default
  // with a mouse -- you drag it to paint a run -- but a finger tapping an
  // already-raised cell with the pencil does nothing at all, which just reads as
  // the app being broken.
  useEffect(() => {
    useUI.getState().setTool('toggle');
  }, []);

  // Switching to the loom tab turns weaving mode on: that IS the tab's purpose,
  // and making someone find a separate toggle first is a pointless extra tap.
  const go = (next: Tab) => {
    setTab(next);
    loom.setEnabled(next === 'loom');
  };

  return (
    <div className="app mobile">
      <header className="mobile-bar">
        <button
          className="tool"
          aria-label={t('mobile.menu')}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          ☰
        </button>
        <span className="mobile-title">{doc.meta.name}</span>
        <button className="export-btn" onClick={() => setExporting(true)}>
          {t('status.export')}
        </button>
      </header>

      {menuOpen ? (
        <div className="mobile-menu">
          <FileMenu />
        </div>
      ) : null}

      <main className="mobile-stage">
        {tab === 'fabric' ? (
          <FabricCanvas weave={weave} fabric={fabric} />
        ) : null}

        {tab === 'draft' ? (
          <div className="mobile-draft">
            <div className="mobile-tools" role="toolbar" aria-label={t('common.drawingTools')}>
              {DRAW_TOOLS.map((item) => (
                <button
                  key={item.id}
                  className={tool === item.id ? 'touch-tool active' : 'touch-tool'}
                  onClick={() => setTool(item.id)}
                >
                  {t(item.label)}
                </button>
              ))}
              <button className="touch-tool" disabled={!canUndo} onClick={() => docStore().undo()}>
                {t('edit.undo')}
              </button>
              <button className="touch-tool" disabled={!canRedo} onClick={() => docStore().redo()}>
                {t('edit.redo')}
              </button>
              <button
                className="touch-tool"
                onClick={() => dispatch(transformWeave({ op: 'mirrorH' }, 'Mirror'))}
              >
                {t('transform.mirror')}
              </button>
              <button
                className="touch-tool"
                onClick={() => dispatch(transformWeave({ op: 'invert' }, 'Invert'))}
              >
                {t('transform.invert')}
              </button>
            </div>
            <div className="mobile-draft-scroll">
              <DraftEditor weave={weave} draft={shownDraft} />
            </div>
          </div>
        ) : null}

        {tab === 'weave' ? (
          <div className="mobile-panel">
            <LibraryPanel />
          </div>
        ) : null}

        {tab === 'cloth' ? (
          <div className="mobile-panel">
            <PropertiesPanel />
          </div>
        ) : null}

        {tab === 'loom' ? (
          <div className="mobile-loom">
            <div className="mobile-loom-fabric">
              <FabricCanvas weave={weave} fabric={fabric} />
            </div>
            <div className="mobile-loom-view">
              <LoomView fabric={fabric} ends={loom.clothEnds} />
            </div>
            <Transport />
          </div>
        ) : null}
      </main>

      {/* The numbers that matter, always visible, whatever tab you are on. */}
      <div className="mobile-status">
        <span>
          <b>
            {weave.width}×{weave.height}
          </b>{' '}
          {t('mobile.repeat')}
        </span>
        {repeat.width !== weave.width || repeat.height !== weave.height ? (
          <span className="accent">
            <b>
              {repeat.width}×{repeat.height}
            </b>{' '}
            {t('mobile.fabricShort')}
          </span>
        ) : null}
        <span>
          <b>{draft.shafts}</b> {t('status.shafts')}
        </span>
        <span>
          <b>{analysis.weight.gsm.toFixed(0)}</b> {t('cloth.gsm')}
        </span>
      </div>

      <nav className="tabbar" aria-label={t('common.views')}>
        {TABS.map((item) => (
          <button
            key={item.id}
            className={tab === item.id ? 'tab active' : 'tab'}
            aria-current={tab === item.id}
            onClick={() => go(item.id)}
          >
            <span className="tab-icon" aria-hidden="true">
              {item.icon}
            </span>
            {t(item.label)}
          </button>
        ))}
      </nav>

      {exporting ? (
        <ExportDialog
          weave={weave}
          fabric={fabric}
          warpYarn={warpYarn}
          weftYarn={weftYarn}
          name={doc.meta.name}
          onClose={() => setExporting(false)}
        />
      ) : null}
    </div>
  );
}
