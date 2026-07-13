import type { Asset } from '@textile/engine';

/**
 * Yarn texture images, decoded onto the GPU.
 *
 * All layers of a WebGL2 array texture must be the same size, so every image is
 * drawn onto a fixed SIZE×SIZE canvas as it decodes. That is not just a GL
 * constraint -- decoding through createImageBitmap and re-drawing to a canvas is
 * also what makes the image SAFE: whatever polyglot or oversized payload a
 * hostile data URI carried, what reaches the GPU is a plain SIZE×SIZE bitmap of
 * pixels and nothing else.
 *
 * Loading is asynchronous (decode is async), so this exposes a version counter;
 * the renderer re-uploads its per-thread layer indices and redraws when it ticks.
 */
const SIZE = 128;
const MAX_LAYERS = 32;

export class YarnTextures {
  private tex: WebGLTexture | null = null;
  private readonly layerOf = new Map<string, number>();
  private token = 0;
  private ready = false;
  private version = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    // A 1x1x1 placeholder, bound whenever no real textures are loaded.
    //
    // This is not optional tidiness: a strict driver (SwiftShader, and some
    // mobile GPUs) validates EVERY declared sampler at draw time. A
    // sampler2DArray with nothing complete bound to it makes the whole draw an
    // invalid operation, silently dropped -- so the cloth vanishes on any frame
    // that has no yarn texture, which is nearly all of them. Keeping this bound
    // means the sampler is always complete; the shader's uHasYarnTex flag decides
    // whether it is actually read.
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.texImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      gl.RGBA8,
      1,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([255, 255, 255, 255]),
    );
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }

  /** assetId -> array layer. Empty until the images have decoded. */
  get layers(): Map<string, number> {
    return this.layerOf;
  }

  /** Always a complete texture -- a 1x1 placeholder until real ones decode. */
  get texture(): WebGLTexture | null {
    return this.tex;
  }

  get isReady(): boolean {
    return this.ready;
  }

  /** Bumps whenever the decoded set changes, so the renderer knows to redraw. */
  get generation(): number {
    return this.version;
  }

  /**
   * Decode a set of assets. Async; the textures appear on a later frame. Calling
   * again supersedes any in-flight load (the token guards against a slow decode
   * from an old document landing after a new one).
   */
  async load(assets: Record<string, Asset> | undefined): Promise<void> {
    const entries = Object.values(assets ?? {}).slice(0, MAX_LAYERS);
    const mine = ++this.token;

    this.layerOf.clear();
    this.ready = false;

    if (entries.length === 0) {
      this.version++;
      return;
    }

    // A scratch canvas resizes every image to the array's fixed layer size.
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const layers: Uint8Array[] = [];
    for (const asset of entries) {
      try {
        const bitmap = await decode(asset.dataUri);
        if (mine !== this.token) return; // a newer load started; abandon this one
        ctx.clearRect(0, 0, SIZE, SIZE);
        ctx.drawImage(bitmap, 0, 0, SIZE, SIZE);
        bitmap.close();
        layers.push(new Uint8Array(ctx.getImageData(0, 0, SIZE, SIZE).data.buffer.slice(0)));
        this.layerOf.set(asset.id, layers.length - 1);
      } catch {
        // A texture that will not decode is dropped, not fatal: the yarn falls
        // back to its flat colour, which is a reasonable thing to see.
      }
    }
    if (mine !== this.token || layers.length === 0) return;

    this.upload(layers);
    this.ready = true;
    this.version++;
  }

  private upload(layers: Uint8Array[]): void {
    const gl = this.gl;
    if (!this.tex) this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);

    gl.texImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      gl.RGBA8,
      SIZE,
      SIZE,
      layers.length,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    for (let i = 0; i < layers.length; i++) {
      gl.texSubImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        0,
        0,
        i,
        SIZE,
        SIZE,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        layers[i]!,
      );
    }
    // The texture repeats ALONG the yarn, so it must wrap.
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  dispose(): void {
    if (this.tex) this.gl.deleteTexture(this.tex);
    this.tex = null;
  }
}

/**
 * Decode a data URI to a bitmap, WITHOUT touching the DOM's HTML parser.
 * createImageBitmap runs the browser's image decoders directly, so an SVG or a
 * polyglot cannot execute -- and the schema has already refused SVG anyway. This
 * is the second gate, in case a bad URI reaches the renderer another way.
 */
async function decode(dataUri: string): Promise<ImageBitmap> {
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(dataUri)) {
    throw new Error('unsupported texture format');
  }
  const res = await fetch(dataUri);
  const blob = await res.blob();
  return createImageBitmap(blob);
}
