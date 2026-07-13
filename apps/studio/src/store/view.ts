/**
 * View state: zoom, guides, and the requests the canvas must act on.
 *
 * The camera itself lives in a ref inside the canvas, NOT here -- panning at
 * 60fps must not re-render React. What lives here is only what the chrome needs
 * to display (the zoom percentage) and the commands the chrome issues (fit to
 * screen, toggle the grid), which the canvas picks up on its next frame.
 */
import { create } from 'zustand';

export type ViewCommand =
  | { kind: 'fit-repeat'; repeats: number }
  | { kind: 'fit-selection' }
  | { kind: 'zoom-to'; pixelsPerThread: number }
  | { kind: 'zoom-by'; factor: number };

/** The cloth currently on screen, in millimetres. Published by the canvas. */
export interface VisibleRect {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

interface ViewState {
  zoomPercent: number;
  /** What the camera can see. The export dialog needs it; nothing else may write it. */
  visible: VisibleRect | null;
  grid: boolean;
  repeatBounds: boolean;
  /** Set by the chrome, consumed and cleared by the canvas. */
  pending: ViewCommand | null;

  setZoomPercent: (percent: number) => void;
  setVisible: (rect: VisibleRect) => void;
  toggleGrid: () => void;
  toggleRepeatBounds: () => void;
  request: (command: ViewCommand) => void;
  consume: () => ViewCommand | null;
}

export const useView = create<ViewState>((set, get) => ({
  zoomPercent: 220,
  visible: null,
  grid: false,
  repeatBounds: false,
  pending: null,

  setZoomPercent: (zoomPercent) => set({ zoomPercent }),
  setVisible: (visible) => set({ visible }),
  toggleGrid: () => set((s) => ({ grid: !s.grid })),
  toggleRepeatBounds: () => set((s) => ({ repeatBounds: !s.repeatBounds })),
  request: (pending) => set({ pending }),
  consume: () => {
    const { pending } = get();
    if (pending) set({ pending: null });
    return pending;
  },
}));
