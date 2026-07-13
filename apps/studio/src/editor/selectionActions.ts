/**
 * Copy / cut / paste / duplicate / delete for the weave selection.
 *
 * Shared by the toolbar buttons and the keyboard shortcuts, so the two can never
 * drift apart -- a menu item that does something subtly different from its own
 * shortcut is a classic CAD annoyance.
 */
import { type WeaveSpec, compile, extract, normalise, toRows } from '@textile/engine';
import { clearRegion, duplicateRegion, pasteAt } from '../store/commands.js';
import { dispatch, docStore } from '../store/doc.js';
import { useUI } from '../store/ui.js';

export function copySelection(spec: WeaveSpec): void {
  const { selection, setClipboard } = useUI.getState();
  if (!selection) return;
  setClipboard(toRows(extract(compile(spec), selection)));
}

export function cutSelection(spec: WeaveSpec): void {
  const { selection } = useUI.getState();
  if (!selection) return;
  copySelection(spec);
  dispatch(clearRegion(selection, 0));
  docStore().breakCoalescing();
}

/**
 * Paste at the selection's corner if there is one, otherwise at the keyboard
 * cursor. Pasting "wherever the mouse last was" is unpredictable; pasting where
 * the user is looking is not.
 */
export function pasteClipboard(): void {
  const { clipboard, selection, cursor } = useUI.getState();
  if (!clipboard) return;

  const target = selection ? normalise(selection) : null;
  const end = target ? target.end0 : cursor.end;
  const pick = target ? target.pick0 : cursor.pick;

  dispatch(pasteAt(clipboard, end, pick));
  docStore().breakCoalescing();
}

export function duplicateSelection(): void {
  const { selection } = useUI.getState();
  if (!selection) return;
  dispatch(duplicateRegion(selection));
  docStore().breakCoalescing();
}

export function deleteSelection(): void {
  const { selection } = useUI.getState();
  if (!selection) return;
  dispatch(clearRegion(selection, 0));
  docStore().breakCoalescing();
}

export function selectAll(width: number, height: number): void {
  useUI.getState().setSelection({ end0: 0, pick0: 0, end1: width - 1, pick1: height - 1 });
}
