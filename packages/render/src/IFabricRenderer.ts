import type { Fabric, WeaveMatrix } from '@textile/engine';

/**
 * The camera defines fabric space, which is measured in REAL MILLIMETRES.
 * Working in physical units (not pixels, not cells) is what lets EPI, PPI and
 * yarn count actually govern the picture: a 30s cotton yarn is 0.166 mm across
 * whatever the zoom, and at 64 EPI it has 0.397 mm to sit in.
 */
export interface Camera {
  /** Fabric-space position (mm) at the bottom-left of the viewport. */
  originMm: { x: number; y: number };
  /** Zoom. Smaller = more magnified. */
  mmPerPixel: number;
  /** devicePixelRatio, capped by the renderer. */
  dpr: number;
}

/** Everything the renderer needs. Note it can only READ the engine's output. */
export interface FabricScene {
  weave: WeaveMatrix;
  fabric: Fabric;
}

/**
 * Cloth caught part-way through being woven. The renderer needs only these
 * three numbers -- it knows nothing about sheds, shuttles or reeds, and the
 * animation engine knows nothing about pixels.
 */
export interface WeavingState {
  /** Picks below this are cloth; at and above it is bare warp. */
  fellPick: number;
  /** Ends across the cloth: its two selvedges. */
  clothEnds: number;
  /** How far the shuttle has carried the current pick, in ends. */
  weftEnd: number;
}

/** Guides drawn over the cloth. */
export interface OverlayState {
  /** A line between every thread. Fades out when threads get too small for it. */
  grid: boolean;
  /** Outline the FABRIC repeat -- the tile that actually repeats, colour included. */
  repeatBounds: boolean;
}

export interface RendererOptions {
  /** Keep the drawing buffer after the frame, so pixels can be read back. Export needs this. */
  preserveDrawingBuffer?: boolean;
}

export interface IFabricRenderer {
  init(canvas: HTMLCanvasElement, options?: RendererOptions): void;
  setScene(scene: FabricScene): void;
  setWeaving(weaving: WeavingState | null): void;
  setOverlay(overlay: OverlayState): void;
  /** True when an async change (decoded yarn textures) means the frame is stale. */
  needsRedraw(): boolean;
  setCamera(camera: Camera): void;
  resize(cssWidth: number, cssHeight: number): void;
  render(): void;
  dispose(): void;
}
