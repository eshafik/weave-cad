import { regionHeight, regionWidth } from '@textile/engine';
import { dispatch, docStore, useDoc, useHistory } from '../store/doc.js';
import { transformWeave } from '../store/commands.js';
import { type Tool, useUI } from '../store/ui.js';
import {
  copySelection,
  cutSelection,
  duplicateSelection,
  pasteClipboard,
} from './selectionActions.js';
import { FileMenu } from '../project/FileMenu.js';
import { type MessageKey, useT } from '../i18n/index.js';

const TOOLS: { id: Tool; key: string; label: MessageKey; hint: MessageKey }[] = [
  { id: 'select', key: 'V', label: 'tool.select', hint: 'tool.selectHint' },
  { id: 'pencil', key: 'P', label: 'tool.pencil', hint: 'tool.pencilHint' },
  { id: 'eraser', key: 'E', label: 'tool.eraser', hint: 'tool.eraserHint' },
  { id: 'toggle', key: 'T', label: 'tool.toggle', hint: 'tool.toggleHint' },
  { id: 'fill', key: 'G', label: 'tool.fill', hint: 'tool.fillHint' },
];

export function Toolbar() {
  const t = useT();
  const doc = useDoc();
  const tool = useUI((s) => s.tool);
  const setTool = useUI((s) => s.setTool);
  const selection = useUI((s) => s.selection);
  const clipboard = useUI((s) => s.clipboard);
  const { canUndo, canRedo, undoLabel } = useHistory();

  const spec = doc.fabric.weave;
  const hasSel = selection !== null;

  // With a selection, a transform applies to just that rectangle; without one, to
  // the whole weave. Same button, and the label says which.
  const scope = hasSel ? ' selection' : '';
  const rotateFits =
    !hasSel || (selection && regionWidth(selection) === regionHeight(selection));

  return (
    <header className="topbar">
      <span className="brand">{t('app.name')}</span>

      <FileMenu />

      <div className="group">
        {TOOLS.map((tool_) => (
          <button
            key={tool_.id}
            className={tool === tool_.id ? 'tool active' : 'tool'}
            onClick={() => setTool(tool_.id)}
            title={`${t(tool_.hint)} (${tool_.key})`}
          >
            {t(tool_.label)}
          </button>
        ))}
      </div>

      <div className="group">
        <button
          className="tool"
          disabled={!canUndo}
          onClick={() => docStore().undo()}
          title={undoLabel ? t('edit.undoLabel', { action: undoLabel }) : t('edit.undoNothing')}
        >
          {t('edit.undo')}
        </button>
        <button className="tool" disabled={!canRedo} onClick={() => docStore().redo()}>
          {t('edit.redo')}
        </button>
      </div>

      <div className="group">
        <button className="tool" disabled={!hasSel} onClick={() => copySelection(spec)} title="⌘C">
          {t('edit.copy')}
        </button>
        <button className="tool" disabled={!hasSel} onClick={() => cutSelection(spec)} title="⌘X">
          {t('edit.cut')}
        </button>
        <button className="tool" disabled={!clipboard} onClick={pasteClipboard} title="⌘V">
          {t('edit.paste')}
        </button>
        <button
          className="tool"
          disabled={!hasSel}
          onClick={duplicateSelection}
          title={`${t('edit.duplicateHint')} (⌘D)`}
        >
          {t('edit.duplicate')}
        </button>
      </div>

      <div className="group">
        <button
          className="tool"
          onClick={() => dispatch(transformWeave({ op: 'mirrorH' }, `Mirror${scope}`, selection))}
        >
          {t('transform.mirror')}
        </button>
        <button
          className="tool"
          onClick={() => dispatch(transformWeave({ op: 'mirrorV' }, `Flip${scope}`, selection))}
        >
          {t('transform.flip')}
        </button>
        <button
          className="tool"
          disabled={!rotateFits}
          title={rotateFits ? t('transform.rotate') : t('transform.rotateBlocked')}
          onClick={() => dispatch(transformWeave({ op: 'rotate90' }, `Rotate${scope}`, selection))}
        >
          {t('transform.rotate')}
        </button>
        <button
          className="tool"
          onClick={() => dispatch(transformWeave({ op: 'invert' }, `Invert${scope}`, selection))}
          title={t('transform.invertHint')}
        >
          {t('transform.invert')}
        </button>
        <button
          className="tool"
          disabled={hasSel}
          onClick={() => dispatch(transformWeave({ op: 'pointH', drop: 1 }, 'Point draft'))}
          title={t('transform.pointHint')}
        >
          {t('transform.point')}
        </button>
      </div>

      {hasSel && selection ? (
        <span className="sel-readout">
          {t('edit.selected', {
            width: regionWidth(selection),
            height: regionHeight(selection),
          })}
        </span>
      ) : null}
    </header>
  );
}
