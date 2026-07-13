import { spacingMm } from '@textile/engine';
import type {
  Camera,
  FabricScene,
  IFabricRenderer,
  OverlayState,
  RendererOptions,
  WeavingState,
} from '../IFabricRenderer.js';
import { FABRIC_FRAG, FABRIC_VERT } from './shaders/fabric.frag.js';
import { buildThreadData } from './DataTextures.js';
import { YarnTextures } from './YarnTextures.js';

const UNIFORMS = [
  'uResolution',
  'uOriginMm',
  'uMmPerPixel',
  'uWeaveSize',
  'uFabricRepeat',
  'uWarpSpacing',
  'uWeftSpacing',
  'uGround',
  'uLightDir',
  'uFellPick',
  'uClothEnds',
  'uWeftEnd',
  'uShowGrid',
  'uShowRepeat',
  'uWeave',
  'uWarpColor',
  'uWeftColor',
  'uWarpParam',
  'uWeftParam',
  'uYarnTex',
  'uHasYarnTex',
] as const;
type UniformName = (typeof UNIFORMS)[number];

export class WebGLUnavailableError extends Error {}

export class WebGLFabricRenderer implements IFabricRenderer {
  private gl!: WebGL2RenderingContext;
  private program!: WebGLProgram;
  private vao!: WebGLVertexArrayObject;
  private loc = new Map<UniformName, WebGLUniformLocation | null>();

  private texWeave: WebGLTexture | null = null;
  private texWarpColor: WebGLTexture | null = null;
  private texWeftColor: WebGLTexture | null = null;
  private texWarpParam: WebGLTexture | null = null;
  private texWeftParam: WebGLTexture | null = null;

  private scene: FabricScene | null = null;
  private weaving: WeavingState | null = null;
  private yarnTex: YarnTextures | null = null;
  private texGeneration = -1;
  private overlay: OverlayState = { grid: false, repeatBounds: false };
  private camera: Camera = { originMm: { x: 0, y: 0 }, mmPerPixel: 0.02, dpr: 1 };
  private repeat = { width: 1, height: 1 };
  private canvas!: HTMLCanvasElement;

  init(canvas: HTMLCanvasElement, options?: RendererOptions): void {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false, // edges are anti-aliased analytically in the shader
      premultipliedAlpha: false,
      // Export must read the pixels back AFTER the draw call returns, so the
      // buffer has to survive the frame. Interactive rendering does not, and
      // keeping it costs bandwidth, so it is off by default.
      preserveDrawingBuffer: options?.preserveDrawingBuffer ?? false,
    });
    if (!gl) throw new WebGLUnavailableError('WebGL2 is not available');
    this.gl = gl;

    // RGBA32F yarn parameters need this; without it we would have to pack
    // floats into bytes, losing the precision that diameters depend on.
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('OES_texture_float_linear')) {
      // Sampling (not rendering to) float textures is core in WebGL2, so this
      // is only a warning -- but log it, because a device without it is a
      // device we want to hear about.
      console.warn('float texture extensions missing; yarn params may quantise');
    }

    this.program = link(gl, FABRIC_VERT, FABRIC_FRAG);
    for (const name of UNIFORMS) this.loc.set(name, gl.getUniformLocation(this.program, name));

    const vao = gl.createVertexArray();
    if (!vao) throw new WebGLUnavailableError('could not create VAO');
    this.vao = vao;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    this.yarnTex = new YarnTextures(gl);
  }

  setScene(scene: FabricScene): void {
    this.scene = scene;
    const gl = this.gl;
    const { weave, fabric } = scene;

    // Decode any yarn textures. This is async, so the first build uses whatever
    // is already decoded (nothing, on a fresh scene); the render loop notices the
    // textures arrive via the generation counter and rebuilds the layer indices.
    void this.yarnTex?.load(fabric.assets);

    const data = buildThreadData(weave, fabric, this.yarnTex?.layers);
    this.repeat = { width: data.repeatWidth, height: data.repeatHeight };

    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    this.texWeave = upload(gl, this.texWeave, {
      width: weave.width,
      height: weave.height,
      internalFormat: gl.R8,
      format: gl.RED,
      type: gl.UNSIGNED_BYTE,
      // 0/1 -> 0/255, so the shader's `> 0.5` test is unambiguous.
      data: weave.bits.map((b) => (b ? 255 : 0)),
    });

    this.texWarpColor = upload(gl, this.texWarpColor, {
      width: data.repeatWidth,
      height: 1,
      internalFormat: gl.RGBA8,
      format: gl.RGBA,
      type: gl.UNSIGNED_BYTE,
      data: data.warpColor,
    });
    this.texWeftColor = upload(gl, this.texWeftColor, {
      width: data.repeatHeight,
      height: 1,
      internalFormat: gl.RGBA8,
      format: gl.RGBA,
      type: gl.UNSIGNED_BYTE,
      data: data.weftColor,
    });
    this.uploadParams(data.repeatWidth, data.repeatHeight, data.warpParam, data.weftParam);
    this.texGeneration = this.yarnTex?.generation ?? 0;
  }

  /**
   * The per-thread parameter textures. Two rows: row 0 is diameter/twist/sheen/
   * roughness, row 1 is flatten/textureLayer/textureScale. Rebuilt on its own
   * when yarn textures finish decoding, because the layer indices only become
   * known then.
   */
  private uploadParams(
    width: number,
    height: number,
    warpParam: Float32Array,
    weftParam: Float32Array,
  ): void {
    const gl = this.gl;
    this.texWarpParam = upload(gl, this.texWarpParam, {
      width,
      height: 2,
      internalFormat: gl.RGBA32F,
      format: gl.RGBA,
      type: gl.FLOAT,
      data: warpParam,
    });
    this.texWeftParam = upload(gl, this.texWeftParam, {
      width: height,
      height: 2,
      internalFormat: gl.RGBA32F,
      format: gl.RGBA,
      type: gl.FLOAT,
      data: weftParam,
    });
  }

  setCamera(camera: Camera): void {
    this.camera = camera;
  }

  /**
   * Pass null for a finished, infinite cloth (the design view). Pass a state to
   * render cloth part-way through being woven: bounded by its selvedges, and
   * ending at the fell, with the current pick only as far across as the shuttle.
   */
  setWeaving(weaving: WeavingState | null): void {
    this.weaving = weaving;
  }

  /** Grid and repeat guides. Drawn in the shader: it already knows where they go. */
  setOverlay(overlay: OverlayState): void {
    this.overlay = overlay;
  }

  /**
   * True when yarn textures have finished decoding since the last render. They
   * arrive asynchronously, on a frame nothing else asked for, so the ticker has
   * to poll this or the textures never appear on screen.
   */
  needsRedraw(): boolean {
    return this.yarnTex !== null && this.yarnTex.generation !== this.texGeneration;
  }

  resize(cssWidth: number, cssHeight: number): void {
    // Cap DPR: on a 3x phone a full-res buffer triples the fill cost for a
    // difference nobody can see on a 6-inch screen.
    const dpr = Math.min(this.camera.dpr, 2);
    const w = Math.max(1, Math.round(cssWidth * dpr));
    const h = Math.max(1, Math.round(cssHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  /**
   * Set the drawing buffer to an EXACT pixel size, bypassing the DPR maths.
   * Export knows precisely how many pixels it wants; it must not be second-guessed.
   */
  resizeExact(widthPx: number, heightPx: number): void {
    this.canvas.width = widthPx;
    this.canvas.height = heightPx;
  }

  render(): void {
    const gl = this.gl;
    const scene = this.scene;
    if (!scene) return;

    // Yarn textures decode asynchronously. When a new batch has landed, the layer
    // indices in the param texture are stale, so rebuild it -- once, not every
    // frame -- so the textures actually attach to the right threads.
    if (this.yarnTex && this.yarnTex.generation !== this.texGeneration) {
      const data = buildThreadData(scene.weave, scene.fabric, this.yarnTex.layers);
      this.uploadParams(data.repeatWidth, data.repeatHeight, data.warpParam, data.weftParam);
      this.texGeneration = this.yarnTex.generation;
    }

    const dpr = Math.min(this.camera.dpr, 2);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    const u = (n: UniformName) => this.loc.get(n) ?? null;
    const { fabric, weave } = scene;

    gl.uniform2f(u('uResolution'), this.canvas.width, this.canvas.height);
    gl.uniform2f(u('uOriginMm'), this.camera.originMm.x, this.camera.originMm.y);
    // mmPerPixel is in CSS pixels; the drawing buffer is dpr times denser.
    gl.uniform1f(u('uMmPerPixel'), this.camera.mmPerPixel / dpr);
    gl.uniform2i(u('uWeaveSize'), weave.width, weave.height);
    gl.uniform2i(u('uFabricRepeat'), this.repeat.width, this.repeat.height);
    gl.uniform1f(u('uWarpSpacing'), spacingMm(fabric.warp.epi));
    gl.uniform1f(u('uWeftSpacing'), spacingMm(fabric.weft.ppi));

    const g = hexToUnit(fabric.ground.color);
    gl.uniform4f(u('uGround'), g[0], g[1], g[2], fabric.ground.alpha);
    // Light from the upper left, slightly toward the viewer: the convention in
    // every drawing program, and the one that makes twill lines read correctly.
    gl.uniform3f(u('uLightDir'), -0.45, 0.55, 0.7);

    const w = this.weaving;
    gl.uniform1i(u('uFellPick'), w ? w.fellPick : -1);
    gl.uniform1i(u('uClothEnds'), w ? w.clothEnds : -1);
    gl.uniform1f(u('uWeftEnd'), w ? w.weftEnd : 0);

    gl.uniform1i(u('uShowGrid'), this.overlay.grid ? 1 : 0);
    gl.uniform1i(u('uShowRepeat'), this.overlay.repeatBounds ? 1 : 0);

    bind(gl, 0, this.texWeave, u('uWeave'));
    bind(gl, 1, this.texWarpColor, u('uWarpColor'));
    bind(gl, 2, this.texWeftColor, u('uWeftColor'));
    bind(gl, 3, this.texWarpParam, u('uWarpParam'));
    bind(gl, 4, this.texWeftParam, u('uWeftParam'));

    // Unit 5 is bound EVERY frame -- to the 1x1 placeholder when no real texture
    // has loaded -- so the sampler2DArray is always complete and the draw is
    // always valid. uHasYarnTex tells the shader whether to actually read it.
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.yarnTex?.texture ?? null);
    gl.uniform1i(u('uYarnTex'), 5);
    gl.uniform1i(u('uHasYarnTex'), this.yarnTex?.isReady ? 1 : 0);

    gl.drawArrays(gl.TRIANGLES, 0, 3); // one triangle. that is the whole fabric.
    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    if (!gl) return;
    for (const t of [
      this.texWeave,
      this.texWarpColor,
      this.texWeftColor,
      this.texWarpParam,
      this.texWeftParam,
    ]) {
      if (t) gl.deleteTexture(t);
    }
    this.yarnTex?.dispose();
    gl.deleteProgram(this.program);
    gl.deleteVertexArray(this.vao);
  }
}

function bind(
  gl: WebGL2RenderingContext,
  unit: number,
  tex: WebGLTexture | null,
  loc: WebGLUniformLocation | null,
): void {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.uniform1i(loc, unit);
}

interface TexSpec {
  width: number;
  height: number;
  internalFormat: number;
  format: number;
  type: number;
  data: ArrayBufferView;
}

function upload(
  gl: WebGL2RenderingContext,
  existing: WebGLTexture | null,
  spec: TexSpec,
): WebGLTexture {
  const tex = existing ?? gl.createTexture();
  if (!tex) throw new WebGLUnavailableError('could not create texture');
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    spec.internalFormat,
    spec.width,
    spec.height,
    0,
    spec.format,
    spec.type,
    spec.data,
  );
  // NEAREST everywhere: these are lookup tables, not images. Interpolating
  // between two yarns' colours or diameters would be meaningless.
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function hexToUnit(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = Number.parseInt(h.length === 3 ? h.replace(/(.)/g, '$1$1') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function link(gl: WebGL2RenderingContext, vertSrc: string, fragSrc: string): WebGLProgram {
  const vert = compile(gl, gl.VERTEX_SHADER, vertSrc);
  const frag = compile(gl, gl.FRAGMENT_SHADER, fragSrc);
  const program = gl.createProgram();
  if (!program) throw new WebGLUnavailableError('could not create program');

  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    throw new WebGLUnavailableError(`shader link failed: ${log}`);
  }
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  return program;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new WebGLUnavailableError('could not create shader');
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    throw new WebGLUnavailableError(`shader compile failed: ${log}`);
  }
  return shader;
}
