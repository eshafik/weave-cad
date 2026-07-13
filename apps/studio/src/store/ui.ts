/**
 * UI state: what tool is active, what is selected, what is on the clipboard.
 * Ephemeral, never saved, never undoable -- which is exactly why it is kept well
 * away from the document store. Undoing an edit must not un-select your selection.
 */
import { create } from 'zustand';
import type { Region } from '@textile/engine';

export type Tool = 'select' | 'pencil' | 'eraser' | 'toggle' | 'fill';

interface UIState {
  tool: Tool;
  /** Keyboard cursor in the draft grid: the accessibility route into the canvas. */
  cursor: { end: number; pick: number };
  selection: Region | null;
  /** The clipboard holds rows, not a matrix: plain data, so it could later go to the system clipboard. */
  clipboard: string[] | null;
  /** Which library weave the document was started from; null once hand-edited. */
  pickedWeave: string;

  setTool: (tool: Tool) => void;
  setCursor: (end: number, pick: number) => void;
  setSelection: (region: Region | null) => void;
  setClipboard: (rows: string[] | null) => void;
  setPickedWeave: (id: string) => void;
}

export const useUI = create<UIState>((set) => ({
  tool: 'pencil',
  cursor: { end: 0, pick: 0 },
  selection: null,
  clipboard: null,
  pickedWeave: 'twill-2-2',

  setTool: (tool) => set({ tool }),
  setCursor: (end, pick) => set({ cursor: { end, pick } }),
  // Picking up a drawing tool drops the selection: painting inside a marquee you
  // forgot about is a classic way to lose work.
  setSelection: (selection) => set({ selection }),
  setClipboard: (clipboard) => set({ clipboard }),
  setPickedWeave: (pickedWeave) => set({ pickedWeave }),
}));
