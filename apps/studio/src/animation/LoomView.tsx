import { useEffect, useRef } from 'react';
import type { LoomState } from '@textile/animation';
import type { Fabric } from '@textile/engine';
import { loom } from './loomController.js';

/**
 * The loom in cross-section, seen from the side -- the diagram in every weaving
 * textbook, made to move.
 *
 *   back beam ----\\\\\ heddles on shafts \\\\\---- reed ---- fell ---- cloth
 *
 * Warp runs left to right. Each end passes through a heddle on its shaft, so
 * when a shaft rises it carries its ends with it and the warp splits: the SHED.
 * The shuttle flies through that gap (here, a dot crossing the screen -- it is
 * really travelling into the page, across the cloth's width).
 *
 * Canvas2D: a few dozen lines. WebGL here would be absurd.
 */

interface Props {
  fabric: Fabric;
  ends: number;
}

export function LoomView({ fabric, ends }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const fabricRef = useRef(fabric);
  fabricRef.current = fabric;

  // Subscribe to the loom's frames and draw imperatively. Re-rendering this
  // component sixty times a second to move a shuttle would be absurd.
  useEffect(() => {
    return loom.subscribeFrame((state) => draw(ref.current, state, fabricRef.current, ends));
  }, [ends]);

  return <canvas ref={ref} className="loom-view" />;
}

function draw(
  canvas: HTMLCanvasElement | null,
  state: LoomState,
  fabric: Fabric,
  ends: number,
): void {
  {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio, 2);
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const W = rect.width;
    const H = rect.height;
    ctx.clearRect(0, 0, W, H);

    const midY = H * 0.55;
    const shedOpen = H * 0.17; // how far a raised end lifts, in px

    // Landmarks along the warp's path, left (back of loom) to right (cloth).
    const backBeam = W * 0.06;
    const shaftX0 = W * 0.26;
    const shaftGap = Math.min(26, (W * 0.3) / Math.max(state.shafts, 1));
    const reedRest = W * 0.66;
    const fellX = W * 0.8;
    const clothEnd = W * 0.96;

    // --- warp ends ---------------------------------------------------------
    // Draw a sample of the ends, not all of them: at 100 EPI the diagram would
    // be a solid block. The sample keeps the threading pattern legible.
    const sample = Math.min(ends, 16);
    const warpColors = fabric.warp.repeat.yarns;

    for (let i = 0; i < sample; i++) {
      const end = Math.floor((i * ends) / sample);
      const shaft = state.threading[end % state.threading.length] ?? 0;
      const lift = state.shaftLift[shaft] ?? 0;

      // Ends on a raised shaft go up; the rest stay down. That gap is the shed,
      // and its size is exactly what the lift plan dictates.
      const y = midY - lift * shedOpen + (lift > 0 ? 0 : shedOpen * 0.35);
      const heddleX = shaftX0 + shaft * shaftGap;

      const yarnId = warpColors[end % Math.max(warpColors.length, 1)] ?? '';
      ctx.strokeStyle = fabric.yarns[yarnId]?.color ?? '#999';
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.5;

      ctx.beginPath();
      ctx.moveTo(backBeam, midY + (i - sample / 2) * 0.6); // fanning off the beam
      ctx.lineTo(heddleX, y);
      ctx.lineTo(reedRest, y); // through the reed, still open
      ctx.lineTo(fellX, midY); // converging at the fell: the cloth closes the shed
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // --- shafts ------------------------------------------------------------
    for (let s = 0; s < state.shafts; s++) {
      const x = shaftX0 + s * shaftGap;
      const lift = state.shaftLift[s] ?? 0;
      const top = midY - lift * shedOpen - 26;

      ctx.strokeStyle = lift > 0.5 ? '#c9a227' : '#5a5a66';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, top - 30);
      ctx.lineTo(x, top);
      ctx.stroke();

      // The heddle eye: the hole the end actually passes through.
      ctx.fillStyle = lift > 0.5 ? '#c9a227' : '#44444e';
      ctx.fillRect(x - 5, top, 10, 22);

      ctx.fillStyle = lift > 0.5 ? '#17171a' : '#9a9aa4';
      ctx.font = '9px ui-sans-serif, system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(String(s + 1), x, top + 15);
    }

    // --- reed --------------------------------------------------------------
    // Rests back, then drives forward on the beat, packing the pick into the fell.
    const reedX = reedRest + (fellX - reedRest) * state.reedPos;
    ctx.strokeStyle = '#7a8fb8';
    ctx.lineWidth = 1;
    for (let i = -6; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(reedX + i * 3, midY - 40);
      ctx.lineTo(reedX + i * 3, midY + 40);
      ctx.stroke();
    }
    ctx.strokeStyle = '#9ab0dd';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(reedX - 20, midY - 42);
    ctx.lineTo(reedX + 20, midY - 42);
    ctx.stroke();

    // --- the shuttle, inside the shed -------------------------------------
    if (state.phase === 'insert') {
      // It is really crossing the cloth's width (into the page); here it reads
      // as travelling along the open shed, which is what the student needs to see.
      const sx = shaftX0 + (reedRest - shaftX0) * state.weftPos;
      const weftId = fabric.weft.repeat.yarns[state.pick % Math.max(fabric.weft.repeat.yarns.length, 1)] ?? '';
      const col = fabric.yarns[weftId]?.color ?? '#e8dcc3';

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(sx, midY - shedOpen * 0.35, 13, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // The weft it has laid down so far.
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(shaftX0, midY - shedOpen * 0.35);
      ctx.lineTo(sx, midY - shedOpen * 0.35);
      ctx.stroke();
    }

    // --- cloth -------------------------------------------------------------
    ctx.fillStyle = '#3a3a44';
    ctx.fillRect(fellX, midY - 5, clothEnd - fellX, 10);

    ctx.strokeStyle = '#ff8c42';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(fellX, midY - 18);
    ctx.lineTo(fellX, midY + 18);
    ctx.stroke();

    ctx.fillStyle = '#ff8c42';
    ctx.font = '10px ui-sans-serif, system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('fell', fellX, midY + 32);

    ctx.fillStyle = '#85858f';
    ctx.textAlign = 'left';
    ctx.fillText('warp beam', backBeam - 4, midY + 60);
    ctx.fillText('shafts', shaftX0 - 6, H - 8);
    ctx.fillText('reed', reedRest - 10, H - 8);
    ctx.textAlign = 'right';
    ctx.fillText('cloth', clothEnd, midY + 32);
  }
}
