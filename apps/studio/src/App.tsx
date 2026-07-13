import { useEffect, useState, useSyncExternalStore } from 'react';
import { type WeaveDocument, compile } from '@textile/engine';
import { type WeaveEntry, weaveById } from '@textile/weaves';
import { FabricCanvas } from './FabricCanvas.js';
import { DraftEditor } from './editor/DraftEditor.js';
import { Toolbar } from './editor/Toolbar.js';
import { ViewBar } from './editor/ViewBar.js';
import {
  copySelection,
  cutSelection,
  deleteSelection,
  duplicateSelection,
  pasteClipboard,
  selectAll,
} from './editor/selectionActions.js';
import { LoomView } from './animation/LoomView.js';
import { Transport } from './animation/Transport.js';
import { loom } from './animation/loomController.js';
import { ExportDialog } from './export/ExportDialog.js';
import { LibraryPanel, PropertiesPanel } from './panels/Panels.js';
import { MobileShell } from './layout/MobileShell.js';
import { useLayout } from './layout/useLayout.js';
import { useFabric } from './state/useFabric.js';
import { fabricFrom } from './library.js';
import { docStore, initDocStore } from './store/doc.js';
import { useUI } from './store/ui.js';
import { useView } from './store/view.js';
import { useT } from './i18n/index.js';

const START = weaveById('twill-2-2')!;

function initialDoc(entry: WeaveEntry): WeaveDocument {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    meta: { name: entry.name, created: now, modified: now },
    fabric: fabricFrom(entry),
  };
}

initDocStore(initialDoc(START));

export function App() {
  const layout = useLayout();

  // Shortcuts belong to the whole app, not to one shell: a Bluetooth keyboard on
  // an iPad should still undo.
  useShortcuts();

  return layout === 'mobile' ? <MobileShell /> : <DesktopShell compact={layout === 'tablet'} />;
}

function DesktopShell({ compact }: { compact: boolean }) {
  const t = useT();
  const { doc, weave, fabric, shownDraft, analysis, warpYarn, weftYarn, repeat, draft, kind } =
    useFabric();
  const weaving = useSyncExternalStore(loom.subscribeDiscrete, loom.getDiscrete);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // On a tablet there is not room for both docked panels beside the canvas, so
  // they become drawers. The canvas is what people came for; it keeps the space.
  const [drawer, setDrawer] = useState<'library' | 'properties' | null>(null);

  return (
    <div className="app">
      <Toolbar />

      <div className="body">
        {compact ? null : (
          <aside className="panel left">
            <LibraryPanel />
          </aside>
        )}

        <main className="stage">
          <section className="draft-pane">
            <header>
              <h3>{t('draft.title')}</h3>
              {kind === 'matrix' ? (
                <span className="badge baked" title={t('draft.customHint')}>
                  {t('draft.custom')}
                </span>
              ) : kind === 'draft' ? (
                <span className="badge baked" title={t('draft.loomSetupHint')}>
                  {t('draft.loomSetup')}
                </span>
              ) : (
                <span className="badge">{t('draft.parametric')}</span>
              )}
            </header>
            <div className="draft-scroll">
              <DraftEditor weave={weave} draft={shownDraft} />
            </div>
          </section>

          <section className="fabric-pane">
            {error ? (
              <div className="error">
                <strong>WebGL2 unavailable</strong>
                <p>{error}</p>
              </div>
            ) : (
              <FabricCanvas weave={weave} fabric={fabric} onError={setError} />
            )}
            {weaving.enabled ? (
              <div className="loom-strip">
                <LoomView fabric={fabric} ends={loom.clothEnds} />
              </div>
            ) : null}
          </section>
        </main>

        {compact ? null : (
          <aside className="panel right">
            <PropertiesPanel />
          </aside>
        )}
      </div>

      {compact ? (
        <>
          <div className="tablet-tabs">
            <button
              className={drawer === 'library' ? 'tool active' : 'tool'}
              onClick={() => setDrawer(drawer === 'library' ? null : 'library')}
            >
              {t('mobile.weaves')}
            </button>
            <button
              className={drawer === 'properties' ? 'tool active' : 'tool'}
              onClick={() => setDrawer(drawer === 'properties' ? null : 'properties')}
            >
              {t('mobile.cloth')}
            </button>
          </div>
          {drawer ? (
            <aside className="drawer">
              <button className="drawer-close" aria-label={t('common.close')} onClick={() => setDrawer(null)}>
                ×
              </button>
              {drawer === 'library' ? <LibraryPanel /> : <PropertiesPanel />}
            </aside>
          ) : null}
        </>
      ) : null}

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

      <Transport />

      <footer className="statusbar">
        <span>
          {t('status.weaveRepeat')}{' '}
          <b>
            {weave.width}×{weave.height}
          </b>
        </span>
        <span>
          {t('status.fabricRepeat')}{' '}
          <b>
            {repeat.width}×{repeat.height}
          </b>
          {repeat.width !== weave.width || repeat.height !== weave.height ? (
            <em> {t('status.colourExtends')}</em>
          ) : null}
        </span>
        <span>
          <b>{draft.shafts}</b> {t('status.shafts')}
        </span>
        <span>
          {t('status.maxFloat')} <b>{t('status.warp')} {analysis.floats.warp}</b> /{' '}
          <b>{t('status.weft')} {analysis.floats.weft}</b>
        </span>
        <span>
          <b>{analysis.weight.gsm.toFixed(0)}</b> {t('cloth.gsm')}
        </span>
        <span className="spacer" />
        <ViewBar />
        <button className="export-btn" onClick={() => setExporting(true)}>
          {t('status.export')}
        </button>
      </footer>
    </div>
  );
}

function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Never steal a keystroke from a text field.
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) {
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      const spec = docStore().getDoc().fabric.weave;

      if (mod) {
        switch (e.key.toLowerCase()) {
          case 'z':
            e.preventDefault();
            if (e.shiftKey) docStore().redo();
            else docStore().undo();
            return;
          case 'c':
            e.preventDefault();
            copySelection(spec);
            return;
          case 'x':
            e.preventDefault();
            cutSelection(spec);
            return;
          case 'v':
            e.preventDefault();
            pasteClipboard();
            return;
          case 'd':
            e.preventDefault();
            duplicateSelection();
            return;
          case 'a': {
            e.preventDefault();
            const m = compile(spec);
            selectAll(m.width, m.height);
            return;
          }
          // The zoom shortcuts every design tool has. Without these, "infinite
          // canvas" means "lost in an infinite canvas".
          case '0':
            e.preventDefault();
            useView.getState().request({ kind: 'fit-repeat', repeats: 1 });
            return;
          case '=':
          case '+':
            e.preventDefault();
            useView.getState().request({ kind: 'zoom-by', factor: 1 / 1.4 });
            return;
          case '-':
            e.preventDefault();
            useView.getState().request({ kind: 'zoom-by', factor: 1.4 });
            return;
        }
        return;
      }

      switch (e.key) {
        case 'Escape':
          useUI.getState().setSelection(null);
          return;
        case 'Backspace':
        case 'Delete':
          e.preventDefault();
          deleteSelection();
          return;
        // Single-key tool switches, as in every pixel editor.
        case 'v':
          return useUI.getState().setTool('select');
        case 'p':
          return useUI.getState().setTool('pencil');
        case 'e':
          return useUI.getState().setTool('eraser');
        case 't':
          return useUI.getState().setTool('toggle');
        case 'g':
          return useUI.getState().setTool('fill');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
