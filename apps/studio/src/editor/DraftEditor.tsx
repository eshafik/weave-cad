import { useCallback, useEffect, useRef, useState } from 'react';
import { type Draft, type WeaveMatrix, at, normalise } from '@textile/engine';
import { dispatch, docStore } from '../store/doc.js';
import {
  fillRegion,
  setCell,
  setThreading,
  setTreadling,
  toggleCell,
  toggleTieUp,
} from '../store/commands.js';
import { useUI } from '../store/ui.js';
import { useTouch } from '../layout/useLayout.js';
import { useT } from '../i18n/index.js';

/**
 * The classical weaving draft, all four panes, ALL FOUR EDITABLE:
 *
 *     threading      tie-up        <- which shaft each end is on / what each
 *     -----------------------         treadle lifts
 *     interlacement  treadling     <- the cloth / which treadle per pick
 *
 * Edit the cloth and the loom setup it would require follows. Edit the loom
 * setup and the cloth it would produce follows. Neither is more "real" than the
 * other -- they are the same fact written two ways, and seeing them move
 * together is what makes the relationship click.
 *
 * Canvas2D, not WebGL. A few thousand cells redraw in under a millisecond, and
 * WebGL here would be complexity bought for nothing.
 */

/**
 * A 14px cell is comfortable with a mouse and impossible with a fingertip. On
 * touch the grid goes to 24px -- close to the 44px target guidance once you
 * account for how precisely people actually aim at a grid they can see.
 */
const CELL_MOUSE = 14;
const CELL_TOUCH = 24;
const GAP = 8; // gutter between panes

interface Props {
  weave: WeaveMatrix;
  /** The loom setup to show: the one the user authored, or one derived for them. */
  draft: Draft;
}

/** Which pane a pointer landed in, and where. All four panes are editable. */
type Hit =
  | { pane: 'interlacement'; end: number; pick: number }
  | { pane: 'threading'; end: number; shaft: number }
  | { pane: 'tieup'; treadle: number; shaft: number }
  | { pane: 'treadling'; pick: number; treadle: number };

export function DraftEditor({ weave, draft }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const t = useT();
  const touch = useTouch();
  const CELL = touch ? CELL_TOUCH : CELL_MOUSE;
  const tool = useUI((s) => s.tool);
  const cursor = useUI((s) => s.cursor);
  const setCursor = useUI((s) => s.setCursor);
  const selection = useUI((s) => s.selection);
  const setSelection = useUI((s) => s.setSelection);
  const strokeRef = useRef(0);
  const paintingRef = useRef<0 | 1 | null>(null);
  const dragPaneRef = useRef<Hit['pane'] | null>(null);
  const anchorRef = useRef<{ end: number; pick: number } | null>(null);
  const [announce, setAnnounce] = useState('');

  // Pane origins, in cells. The interlacement sits bottom-left; threading above
  // it; treadling to its right; tie-up in the corner where they meet.
  const gridW = weave.width;
  const gridH = weave.height;
  const shafts = draft.shafts;
  const treadles = draft.treadles;

  const totalCols = gridW + treadles;
  const totalRows = gridH + shafts;
  const pxW = totalCols * CELL + GAP;
  const pxH = totalRows * CELL + GAP;

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio, 2);
    canvas.width = pxW * dpr;
    canvas.height = pxH * dpr;
    canvas.style.width = `${pxW}px`;
    canvas.style.height = `${pxH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, pxW, pxH);

    const ON = '#e8e8ee';
    const OFF = '#17171a';
    const LINE = '#3a3a42';

    // Pick 0 is drawn at the BOTTOM: cloth grows upward off the loom, and a
    // weaver reading a draft expects the first pick at the fell.
    const interX = 0;
    const interY = shafts * CELL + GAP;
    const threadX = 0;
    const threadY = 0;
    const tieX = gridW * CELL + GAP;
    const tieY = 0;
    const treadX = gridW * CELL + GAP;
    const treadY = shafts * CELL + GAP;

    const cell = (x: number, y: number, on: boolean, accent?: string) => {
      ctx.fillStyle = accent ?? (on ? ON : OFF);
      ctx.fillRect(x, y, CELL, CELL);
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);
    };

    // --- interlacement (editable) -------------------------------------------
    for (let p = 0; p < gridH; p++) {
      for (let e = 0; e < gridW; e++) {
        const y = interY + (gridH - 1 - p) * CELL;
        cell(interX + e * CELL, y, at(weave, e, p) === 1);
      }
    }

    // --- threading: which shaft each end is on ------------------------------
    for (let e = 0; e < gridW; e++) {
      const s = draft.threading[e]!;
      for (let row = 0; row < shafts; row++) {
        const y = threadY + (shafts - 1 - row) * CELL;
        cell(threadX + e * CELL, y, row === s, row === s ? '#c9a227' : undefined);
      }
    }

    // --- tie-up: which shafts each treadle raises ---------------------------
    for (let t = 0; t < treadles; t++) {
      for (let s = 0; s < shafts; s++) {
        const y = tieY + (shafts - 1 - s) * CELL;
        const on = draft.tieUp[t * shafts + s] === 1;
        cell(tieX + t * CELL, y, on, on ? '#7a8fb8' : undefined);
      }
    }

    // --- treadling: which treadle for each pick -----------------------------
    for (let p = 0; p < gridH; p++) {
      const t = draft.treadling[p]!;
      for (let col = 0; col < treadles; col++) {
        const y = treadY + (gridH - 1 - p) * CELL;
        cell(treadX + col * CELL, y, col === t, col === t ? '#c9a227' : undefined);
      }
    }

    // --- selection marquee --------------------------------------------------
    if (selection) {
      const r = normalise(selection);
      const x = interX + r.end0 * CELL;
      // pick0 is the BOTTOM of the selection, so the box starts at pick1's row.
      const y = interY + (gridH - 1 - r.pick1) * CELL;
      const w = (r.end1 - r.end0 + 1) * CELL;
      const h = (r.pick1 - r.pick0 + 1) * CELL;

      ctx.fillStyle = 'rgba(201, 162, 39, 0.18)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#c9a227';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      ctx.setLineDash([]);
    }

    // --- keyboard cursor ----------------------------------------------------
    if (cursor.end < gridW && cursor.pick < gridH) {
      ctx.strokeStyle = '#ff8c42';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        interX + cursor.end * CELL + 1,
        interY + (gridH - 1 - cursor.pick) * CELL + 1,
        CELL - 2,
        CELL - 2,
      );
    }
  }, [weave, draft, gridW, gridH, shafts, treadles, pxW, pxH, cursor, selection, CELL]);

  useEffect(() => {
    draw();
  }, [draw]);

  /**
   * All four panes are editable: a student can work from the cloth inwards or
   * from the loom outwards, and watch the other three follow.
   */
  const hit = (clientX: number, clientY: number): Hit | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const r = canvas.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;

    const interTop = shafts * CELL + GAP;
    const rightLeft = gridW * CELL + GAP;

    const col = Math.floor(x / CELL);
    const rowFromTop = Math.floor(y / CELL);

    if (y < shafts * CELL) {
      // Top band: threading on the left, tie-up on the right.
      const shaft = shafts - 1 - rowFromTop;
      if (x < gridW * CELL) {
        if (col < 0 || col >= gridW) return null;
        return { pane: 'threading', end: col, shaft };
      }
      const treadle = Math.floor((x - rightLeft) / CELL);
      if (treadle < 0 || treadle >= treadles) return null;
      return { pane: 'tieup', treadle, shaft };
    }

    const pick = gridH - 1 - Math.floor((y - interTop) / CELL);
    if (pick < 0 || pick >= gridH) return null;

    if (x < gridW * CELL) {
      if (col < 0 || col >= gridW) return null;
      return { pane: 'interlacement', end: col, pick };
    }
    const treadle = Math.floor((x - rightLeft) / CELL);
    if (treadle < 0 || treadle >= treadles) return null;
    return { pane: 'treadling', pick, treadle };
  };

  const applyTool = (end: number, pick: number, isDown: boolean) => {
    const current = at(weave, end, pick);
    switch (tool) {
      case 'select':
        // Drag out a marquee. The anchor is where the pointer went down; the
        // far corner follows it, so dragging in any direction works.
        if (isDown) anchorRef.current = { end, pick };
        if (anchorRef.current) {
          const a = anchorRef.current;
          setSelection({ end0: a.end, pick0: a.pick, end1: end, pick1: pick });
        }
        break;
      case 'toggle':
        if (isDown) dispatch(toggleCell(end, pick));
        break;
      case 'pencil':
      case 'eraser': {
        const bit: 0 | 1 = tool === 'pencil' ? 1 : 0;
        // Latch the value on pointer-down so dragging paints one value instead
        // of flickering each cell it crosses.
        if (isDown) paintingRef.current = bit;
        if (current !== bit) dispatch(setCell(end, pick, bit, strokeRef.current));
        break;
      }
      case 'fill':
        if (isDown) dispatch(fillRegion(end, pick, current ? 0 : 1));
        break;
    }
  };

  const applyHit = (h: Hit, isDown: boolean) => {
    switch (h.pane) {
      case 'interlacement':
        setCursor(h.end, h.pick);
        applyTool(h.end, h.pick, isDown);
        return;
      case 'threading':
        // Dragging across the threading pane rethreads a run of ends at once,
        // which is how anyone actually enters a threading.
        dispatch(setThreading(h.end, h.shaft));
        return;
      case 'tieup':
        if (isDown) dispatch(toggleTieUp(h.treadle, h.shaft));
        return;
      case 'treadling':
        dispatch(setTreadling(h.pick, h.treadle));
        return;
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const h = hit(e.clientX, e.clientY);
    if (!h) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    strokeRef.current++;
    dragPaneRef.current = h.pane;
    applyHit(h, true);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const pane = dragPaneRef.current;
    if (!pane) return;
    const h = hit(e.clientX, e.clientY);
    // A drag stays in the pane it started in: sliding off the threading into the
    // interlacement must not start painting cloth.
    if (!h || h.pane !== pane) return;
    applyHit(h, false);
  };

  const onPointerUp = () => {
    paintingRef.current = null;
    dragPaneRef.current = null;
    anchorRef.current = null;
    docStore().breakCoalescing();
  };

  // Keyboard access. A canvas is opaque to a screen reader, so the grid gets a
  // real cursor, real key bindings, and a live region that says what changed.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const { end, pick } = cursor;
    const move = (de: number, dp: number) => {
      e.preventDefault();
      const ne = Math.min(gridW - 1, Math.max(0, end + de));
      const np = Math.min(gridH - 1, Math.max(0, pick + dp));
      setCursor(ne, np);
      setAnnounce(
        t('draft.announce', {
          end: ne + 1,
          pick: np + 1,
          state: t(at(weave, ne, np) ? 'draft.stateWarpUp' : 'draft.stateWeftUp'),
        }),
      );
    };

    switch (e.key) {
      case 'ArrowLeft':
        return move(-1, 0);
      case 'ArrowRight':
        return move(1, 0);
      case 'ArrowUp':
        return move(0, 1);
      case 'ArrowDown':
        return move(0, -1);
      case ' ':
      case 'Enter': {
        e.preventDefault();
        dispatch(toggleCell(end, pick));
        setAnnounce(
          t('draft.announce', {
            end: end + 1,
            pick: pick + 1,
            // The toggle has already been dispatched, so report the NEW state.
            state: t(at(weave, end, pick) ? 'draft.stateWeftUp' : 'draft.stateWarpUp'),
          }),
        );
        return;
      }
    }
  };

  return (
    <div className="draft-editor">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="grid"
        aria-label={t('draft.gridLabel', { ends: gridW, picks: gridH })}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      />
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      <div className="draft-legend">
        <span>
          <i className="sw thread" /> {t('draft.threading')}
        </span>
        <span>
          <i className="sw tie" /> {t('draft.tieUp')}
        </span>
        <span>
          <i className="sw inter" /> {t('draft.warpUp')}
        </span>
      </div>
    </div>
  );
}
