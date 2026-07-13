import { useEffect, useRef } from 'react';
import type { Fabric, WeaveMatrix } from '@textile/engine';
import { normalise, spacingMm } from '@textile/engine';
import {
  type Camera,
  type WeavingState,
  WebGLFabricRenderer,
  fitTo,
  fitToRepeat,
  panBy,
  zoomAt,
  zoomPercent,
  visibleRectMm,
  zoomToThreadSize,
} from '@textile/render';
import { useUI } from './store/ui.js';
import { loom } from './animation/loomController.js';
import { useView } from './store/view.js';

interface Props {
  weave: WeaveMatrix;
  fabric: Fabric;
  onCameraChange?: (mmPerPixel: number) => void;
  onError?: (message: string) => void;
}

/**
 * The React <-> renderer bridge.
 *
 * The camera lives in a ref, never in React state: panning and zooming must not
 * re-render a single component. React owns the panels; the GPU owns the cloth.
 */
export function FabricCanvas({ weave, fabric, onCameraChange, onError }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<WebGLFabricRenderer | null>(null);
  const cameraRef = useRef<Camera>({
    originMm: { x: 0, y: 0 },
    mmPerPixel: 0.012, // ~1.2 hundredths of a mm per pixel: a few px per thread
    dpr: window.devicePixelRatio,
  });
  const dirtyRef = useRef(true);
  const lastWeavingRef = useRef<WeavingState | null>(null);
  const fabricRef = useRef(fabric);
  fabricRef.current = fabric;
  const weaveRef = useRef(weave);
  weaveRef.current = weave;

  // --- renderer lifetime ---------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new WebGLFabricRenderer();
    try {
      renderer.init(canvas);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
      return;
    }
    rendererRef.current = renderer;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      cameraRef.current.dpr = window.devicePixelRatio;
      renderer.resize(rect.width, rect.height);
      dirtyRef.current = true;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // The app's single ticker. It drives the loom simulator and redraws the
    // fabric -- but only when something actually moved, so an idle editor does
    // no work at all.
    let raf = 0;
    let lastT = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(now - lastT, 100); // a backgrounded tab must not fast-forward the loom
      lastT = now;

      // View commands issued by the chrome (fit to screen, zoom presets). Handled
      // here rather than in React so they share the camera the pointer uses.
      const command = useView.getState().consume();
      if (command) {
        const rect = canvas.getBoundingClientRect();
        const vp = { width: rect.width, height: rect.height };
        const cam = cameraRef.current;

        switch (command.kind) {
          case 'fit-repeat':
            cameraRef.current = fitToRepeat(weaveRef.current, fabricRef.current, vp, command.repeats);
            break;
          case 'zoom-to':
            cameraRef.current = zoomToThreadSize(cam, fabricRef.current, command.pixelsPerThread);
            break;
          case 'zoom-by':
            cameraRef.current = zoomAt(cam, rect.width / 2, rect.height / 2, vp, command.factor);
            break;
          case 'fit-selection': {
            // The actual selected rectangle of the weave, converted from ends and
            // picks into millimetres of cloth. This used to quietly call
            // fitToRepeat instead -- a stub that looked like a feature.
            const selection = useUI.getState().selection;
            if (!selection) break;

            const r = normalise(selection);
            const f = fabricRef.current;
            const warpSpacing = spacingMm(f.warp.epi);
            const weftSpacing = spacingMm(f.weft.ppi);

            cameraRef.current = fitTo(
              {
                xMm: r.end0 * warpSpacing,
                yMm: r.pick0 * weftSpacing,
                widthMm: (r.end1 - r.end0 + 1) * warpSpacing,
                heightMm: (r.pick1 - r.pick0 + 1) * weftSpacing,
              },
              vp,
            );
            break;
          }
        }
        dirtyRef.current = true;
        useView.getState().setZoomPercent(zoomPercent(cameraRef.current));
        onCameraChange?.(cameraRef.current.mmPerPixel);
      }

      loom.tick(dt);
      const weaving = loom.weavingState();

      // When weaving mode STARTS, frame the cloth: fit its full width, selvedge
      // to selvedge. Staying at the design zoom would leave the loom's edges off
      // screen, and the point of the weaving view is to watch a whole piece of
      // cloth being made, not a detail of one.
      if (weaving && !lastWeavingRef.current) {
        const f = fabricRef.current;
        const cam = cameraRef.current;
        const rect = canvas.getBoundingClientRect();
        const clothMm = weaving.clothEnds * (25.4 / f.warp.epi);
        if (rect.width > 0) cam.mmPerPixel = (clothMm * 1.12) / rect.width;
      }

      if (weaving !== lastWeavingRef.current) {
        renderer.setWeaving(weaving);
        lastWeavingRef.current = weaving;
        dirtyRef.current = true;

        // Follow the fell. On a loom the fell does not move -- the beat-up line
        // stays put and the finished cloth is rolled away beneath it. So the
        // camera tracks the fell rather than sitting still and letting the
        // cloth crawl off the top of the screen.
        if (weaving) {
          const f = fabricRef.current;
          const cam = cameraRef.current;
          const rect = canvas.getBoundingClientRect();
          const weftSpacing = 25.4 / f.weft.ppi;
          const warpSpacing = 25.4 / f.warp.epi;

          const fellMm = weaving.fellPick * weftSpacing;
          cam.originMm.y = fellMm - rect.height * cam.mmPerPixel * 0.78;
          // Centre the cloth's two selvedges in the viewport.
          const clothMm = weaving.clothEnds * warpSpacing;
          cam.originMm.x = clothMm / 2 - (rect.width * cam.mmPerPixel) / 2;
        }
      }

      // Yarn textures decode on their own schedule; poll for it, or they land on
      // no frame at all.
      if (renderer.needsRedraw()) dirtyRef.current = true;

      if (dirtyRef.current) {
        renderer.setCamera(cameraRef.current);
        renderer.render();
        dirtyRef.current = false;

        // Publish what the camera can see, so "export what I can see" exports
        // exactly that. Done here, on the frame that actually drew, rather than
        // from React -- which would be a frame behind.
        const rect = canvas.getBoundingClientRect();
        useView.getState().setVisible(
          visibleRectMm(cameraRef.current, { width: rect.width, height: rect.height }),
        );
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [onError]);

  // --- scene updates -------------------------------------------------------
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    renderer.setScene({ weave, fabric });
    dirtyRef.current = true;
  }, [weave, fabric]);

  const grid = useView((s) => s.grid);
  const repeatBounds = useView((s) => s.repeatBounds);
  useEffect(() => {
    rendererRef.current?.setOverlay({ grid, repeatBounds });
    dirtyRef.current = true;
  }, [grid, repeatBounds]);

  // The loom weaves whatever the weave currently is. Editing an intersection
  // rebuilds the lift plan, so the animation can never drift out of step with
  // the draft.
  useEffect(() => {
    loom.setWeave(weave);
  }, [weave]);

  // --- navigation ----------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const pointers = new Map<number, { x: number; y: number }>();
    let pinchDist = 0;

    const zoomAtPointer = (clientX: number, clientY: number, factor: number) => {
      const rect = canvas.getBoundingClientRect();
      cameraRef.current = zoomAt(
        cameraRef.current,
        clientX - rect.left,
        clientY - rect.top,
        { width: rect.width, height: rect.height },
        factor,
      );
      dirtyRef.current = true;
      onCameraChange?.(cameraRef.current.mmPerPixel);
      useView.getState().setZoomPercent(zoomPercent(cameraRef.current));
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAtPointer(e.clientX, e.clientY, Math.exp(e.deltaY * 0.0015));
    };

    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };

    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const cam = cameraRef.current;

      if (pointers.size === 1) {
        // The fabric view is a VIEWER, not an editor -- there is nothing here to
        // draw on -- so one finger pans it, which is what everyone expects of a
        // map or a photo. (The draft grid, where there IS something to draw on,
        // takes one finger for drawing instead.)
        cameraRef.current = panBy(cam, e.clientX - prev.x, e.clientY - prev.y);
        dirtyRef.current = true;
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        if (a && b) {
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (pinchDist > 0 && d > 0) {
            zoomAtPointer((a.x + b.x) / 2, (a.y + b.y) / 2, pinchDist / d);
          }
          pinchDist = d;
        }
      }
    };

    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist = 0;
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);

    return () => {
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
    };
  }, [onCameraChange]);

  return <canvas ref={canvasRef} className="fabric-canvas" />;
}
