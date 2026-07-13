# Technurah Weave CAD — Architecture & Implementation Plan

Status: **approved and in build.** M0–M12 complete; yarn texture and view refinements added (see §19). **166 unit tests + 42 end-to-end tests**, lint and typecheck clean, CI green. Sections marked ✅ are built; ⚠️ are partial with the gap stated; the rest are still design.

---

**v1 audience: education** — textile students and teachers. This makes the weaving animation and the classical four-pane draft core features rather than late ones (§19.1), and reorders the roadmap accordingly.

## 0. TL;DR — the load-bearing decisions

| # | Decision | Why |
|---|---|---|
| 1 | **Fabric renderer = custom WebGL2 fragment shader, not PixiJS sprites** | Fabric is a *periodic analytic function*, not a scene graph. Shader cost is O(pixels), not O(yarns). Infinite repeat size and infinite zoom become free. |
| 2 | **Render one fabric-repeat tile to an FBO, then GPU-tile it** | Fabric is periodic. One tile render + `GL_REPEAT` blit = whole infinite canvas. Caching, batching, LOD all collapse into this one idea. |
| 3 | **Document does NOT live in Zustand** | CAD needs command-pattern undo/redo, patch streams, and later CRDT collab. Zustand keeps UI/tool/viewport state only. |
| 4 | **pnpm workspace with real package boundaries** | Your rule "Fabric Engine must never depend on rendering" gets enforced by the build, not by discipline. |
| 5 | **Weave library is declarative data, not code** | Weaves are JSON (explicit matrix *or* generator spec). New weaves ship without a deploy. Satisfies "future additions without code changes". |
| 6 | **WIF (Weaving Information File) import/export in v1** | The actual interchange standard for weaving software. Cheap to add, immediately makes the app credible to real weavers. |

---

## 1. Product architecture

Strict one-way dependency graph. Arrow = "may import".

```
                      ┌──────────────────────────┐
                      │      apps/studio (React) │   UI, panels, tools, routing
                      └────────────┬─────────────┘
                                   │
        ┌──────────────────────────┼──────────────────────────┐
        ▼                          ▼                          ▼
┌───────────────┐        ┌──────────────────┐        ┌────────────────┐
│  ui-state     │        │  doc-store       │        │  render        │
│  (Zustand)    │        │  (cmd + patches) │        │  (WebGL2/2D/SVG)│
└───────────────┘        └────────┬─────────┘        └───────┬────────┘
                                  │                          │
                                  ▼                          │
                         ┌──────────────────┐                │
                         │   animation      │────────────────┤
                         └────────┬─────────┘                │
                                  ▼                          ▼
                         ┌────────────────────────────────────────┐
                         │              engine (pure TS)          │
                         │  weave math · drafts · yarn · density  │
                         │  NO DOM · NO canvas · NO React         │
                         └────────────────────┬───────────────────┘
                                              ▼
                                   ┌────────────────────┐
                                   │  format · weaves   │  (pure data + codecs)
                                   └────────────────────┘
```

Rules, mechanically enforced (`eslint-plugin-boundaries` + workspace deps):

- `engine` imports nothing but `format`/`weaves`. Zero browser globals. Runs in Node, in a Worker, in a test.
- `render` imports `engine` (reads) but **never** writes to it.
- `animation` imports `engine`, emits a `LoomState`; it does not draw.
- Only `apps/studio` knows React exists.

---

## 2. Technology evaluation

### Keep

| Tech | Verdict | Note |
|---|---|---|
| **React 19** | Keep | Panels/dialogs/inspectors are a solved React problem. Canvas is *outside* React's render loop entirely. |
| **TypeScript (strict)** | Keep | Non-negotiable for a domain model this size. `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`. |
| **Vite 6 + pnpm workspaces** | Keep, upgrade to workspace | Fast HMR; workspaces enforce the layering. |
| **Zustand** | Keep — **but scoped down** | UI/tool/viewport/panel state only. See §9. |
| **requestAnimationFrame** | Keep | Single global rAF ticker driving renderer + animation. Never one rAF per component. |
| **HTML5 Canvas** | Keep | Canvas2D is the *draft/grid editor* renderer and the deterministic export fallback. |

### Reject / replace

**PixiJS — do not use for the fabric renderer.**

Pixi is a batched sprite/scene-graph engine. Modelling fabric as a scene graph means one object (or quad) per yarn crossing. A 64×64 repeat tiled over a 4K viewport at moderate zoom is easily 10⁵–10⁶ quads, each needing per-pixel cylindrical shading anyway — so you end up writing a custom Pixi filter/shader and paying the scene-graph tax for nothing. And it hard-caps repeat size: your "Jacquard" tier (a 1200×1600 repeat is normal) dies instantly.

The fabric is a **periodic analytic function of position**. Given a pixel's fabric-space coordinate, everything is computable in closed form: which end, which pick, who's on top, cylinder normal, shadow, twist. That is a fragment shader with three small data textures. Cost = pixels on screen. A 4000×4000 Jacquard repeat renders exactly as fast as plain weave.

So: **a thin custom WebGL2 renderer** (~600 lines of plumbing; no framework). Pixi may *optionally* return later for the animation loom-diagram scene if that grows complex — it will not.

**Immer patches instead of raw Zustand `set`** for the document. Free inverse patches → free undo/redo → a patch stream that maps mechanically onto Yjs when collab lands.

### Add

| Tech | Role |
|---|---|
| **`fflate`** | zip container for `.twz` project files |
| **`idb` (IndexedDB)** | local project storage, autosave, crash recovery |
| **`immer`** (with `enablePatches`) | doc mutations → patch + inverse-patch pairs |
| **`comlink`** | ergonomic Worker RPC (engine + export workers) |
| **Radix UI primitives + Tailwind (or vanilla-extract)** | accessible menus/dialogs/sliders. Do **not** use a heavyweight component kit (MUI/Chakra) — CAD chrome is bespoke and you will fight the theme. |
| **`pdf-lib`** | PDF export (embeds our own raster/vector output; no DOM dependency, works in a Worker) |
| **`vitest` + `fast-check` + `Playwright`** | unit / property / golden-image + E2E |
| **`zod`** | project-file validation on load (untrusted input — see §16) |

Deliberately **not** adding: a 3D engine (three.js). The fabric look is achieved with 2.5D shading; real cloth drape is a v3 conversation and would be a separate `render-3d` package behind the same interface.

---

## 3. Recommended stack (final)

```
React 19 · TypeScript 5.7 (strict) · Vite 6 · pnpm workspaces
Zustand (UI state) · immer patches + command stack (document state)
Custom WebGL2 renderer (primary) · Canvas2D renderer (fallback + drafts + export) · SVG serializer (vector export)
Web Workers (engine compute, export rasterization) · OffscreenCanvas where supported
Radix UI + Tailwind · IndexedDB (idb) · fflate · pdf-lib · zod
Vitest · fast-check · Playwright (E2E + golden images)
```

---

## 4. Folder structure

```
textile-cad/
├─ pnpm-workspace.yaml
├─ packages/
│  ├─ engine/                    # PURE. no DOM. the product's brain.
│  │  ├─ src/
│  │  │  ├─ weave/
│  │  │  │  ├─ matrix.ts             # WeaveMatrix, bit ops, transforms
│  │  │  │  ├─ generators.ts         # twill/satin/basket/… from params
│  │  │  │  ├─ transforms.ts         # mirror, flip, rotate, invert, tile
│  │  │  │  ├─ draft.ts              # threading ⊗ tie-up ⊗ treadling → matrix
│  │  │  │  ├─ shaft-reduction.ts    # matrix → minimal threading/tie-up/lift plan
│  │  │  │  └─ analysis.ts           # floats, firmness, weave class detection
│  │  │  ├─ yarn/
│  │  │  │  ├─ count.ts              # Ne/Tex/Denier/Nm conversions
│  │  │  │  ├─ diameter.ts           # pluggable DiameterModel
│  │  │  │  └─ yarn.ts
│  │  │  ├─ fabric/
│  │  │  │  ├─ fabric.ts             # Fabric = weave + yarns + colors + density
│  │  │  │  ├─ repeat.ts             # LCM fabric-repeat solver (color × weave)
│  │  │  │  ├─ geometry.ts           # spacing, crimp, undulation heights
│  │  │  │  └─ metrics.ts            # cover factor, GSM, consumption, cost
│  │  │  ├─ document.ts              # WeaveDocument (the file model)
│  │  │  └─ commands/                # every doc mutation, undoable
│  │  └─ tests/
│  ├─ weaves/                    # the library — DATA, not code
│  │  ├─ packs/basic.json  twills.json  satins.json  dobby.json  jacquard.json
│  │  └─ src/registry.ts
│  ├─ render/
│  │  ├─ src/
│  │  │  ├─ IFabricRenderer.ts        # the contract all backends satisfy
│  │  │  ├─ webgl/
│  │  │  │  ├─ WebGLFabricRenderer.ts
│  │  │  │  ├─ shaders/fabric.frag    # ← the heart of the visual product
│  │  │  │  ├─ shaders/fabric.vert
│  │  │  │  ├─ DataTextures.ts        # weave/colors/yarn params → GPU
│  │  │  │  └─ TileCache.ts           # repeat-tile FBO cache + LOD pyramid
│  │  │  ├─ canvas2d/Canvas2DFabricRenderer.ts
│  │  │  ├─ svg/SvgFabricSerializer.ts
│  │  │  ├─ draft/DraftGridRenderer.ts  # the pixel-editor grid (Canvas2D)
│  │  │  └─ camera/Camera.ts            # infinite canvas, zoom, pan, fit
│  ├─ animation/
│  │  └─ src/{LoomSimulator.ts, timeline.ts, LoomState.ts}
│  ├─ format/
│  │  └─ src/{schema.ts, migrations/, twz.ts, wif/{read,write}.ts}
│  └─ export/
│     └─ src/{raster.ts, tiledRaster.ts, pdf.ts, svg.ts, worker.ts}
├─ apps/studio/
│  ├─ src/
│  │  ├─ state/          # Zustand: ui, tools, viewport, selection
│  │  ├─ store/          # doc store: command stack, patches, autosave
│  │  ├─ canvas/         # React↔renderer bridge (one <canvas>, zero React re-renders)
│  │  ├─ features/       # weave-editor, yarn-panel, color-repeat, animation, export…
│  │  ├─ components/     # design-system primitives
│  │  ├─ layout/         # responsive shells: desktop / tablet / mobile
│  │  └─ i18n/
│  └─ e2e/
└─ docs/
```

---

## 5. Core data models

### 5.1 Weave matrix

The single source of truth. `1` = **warp up** (warp crosses over weft) at that intersection.

```ts
/** Row-major, indexed [pick][end]. bits.length === width * height. */
export interface WeaveMatrix {
  readonly width: number;    // ends in one weave repeat
  readonly height: number;   // picks in one weave repeat
  readonly bits: Uint8Array; // 0 | 1
}
// at(m, end, pick) => m.bits[(pick % m.height) * m.width + (end % m.width)]
```

`Uint8Array` (not `boolean[]`, not a bitset): direct upload to a GL `R8` texture with zero conversion, and structurally cloneable to a Worker for free. A 1600×1200 Jacquard repeat = 1.9 MB. Fine.

### 5.2 Draft (loom view) — bidirectional

Classical weaving draft, kept *derived* rather than primary, so the pixel editor and the loom view can never disagree:

```ts
export interface Draft {
  shafts: number;
  treadles: number;
  threading: Uint16Array;   // end   → shaft
  tieUp: Uint8Array;        // treadle × shaft
  treadling: Uint16Array;   // pick  → treadle
}
draftToMatrix(draft): WeaveMatrix           // forward
matrixToDraft(m): Draft                     // inverse: shaft reduction
liftPlan(m): Uint8Array                     // pick × shaft — dobby / direct-tie
```

**Shaft reduction** = group identical *columns* of the matrix; each distinct column is one shaft. That single algorithm gives you, for free: "how many harnesses does this need", the dobby lift plan, the jacquard-vs-dobby classification, and a real loom view. It is the feature that separates this from a pattern doodler.

### 5.2b Authoring a weave as a loom setup (learned in M6)

Making the draft panes editable raised a real design question: if the matrix is the source of truth and the draft is derived, what happens when the user edits the *draft*?

The naive answer — recompute the matrix, then re-derive the draft from it — is **wrong in practice**. Shaft reduction numbers shafts by first appearance, so the moment an edit makes two shafts momentarily identical, the reduction renumbers everything and the panes reshuffle under the user's hands. A weaver would rightly call that broken.

So `WeaveSpec` gains a `draft` kind: the loom setup itself (`shafts`, `treadles`, `threading`, `tieUp`, `treadling`), which `compile()` weaves into a matrix. There is still exactly **one** source of truth — the spec — but it can now be written either way round:

- spec kind `draft` → the user authored a loom setup; weave it to get cloth.
- anything else → the user authored cloth; shaft-reduce it to get a setup.

This is not a second source of truth (storing a matrix *and* a draft and syncing them would be), and it keeps the ceiling off: a draft cannot express a jacquard, so the matrix must remain expressible on its own.

The payoff for the education audience: the user's authored shaft count is preserved and displayed — including shafts an edit has temporarily left empty — while the analysis panel independently reports how many shafts are *actually needed*. "You've set up 6 shafts; this weave only needs 4" is exactly the feedback a student wants.

### 5.2c Resize is a wrapper, not a bake (learned in M7)

Growing the repeat used to compile the tiled result straight to a matrix. That meant clicking "+" four times to take a 4×4 twill to 8×8 tiled 4→5, then wrapped *that* to 6, and so on — each step compounding the previous one's wrap damage, until a clean twill turned to mush (max float 2 → 6). Stepping did not equal jumping, which is indefensible for a size control.

So `WeaveSpec` gains a `resize` kind wrapping a base spec. Re-resizing rewrites the numbers and never touches the base, so the size is a dial you can turn freely in both directions. Pinned by a test asserting that stepping 4→5→6→7→8 gives exactly the same cloth as jumping straight to 8.

### 5.3 Yarn

```ts
export type CountSystem = 'Ne' | 'Tex' | 'Denier' | 'Nm';
export interface YarnCount { system: CountSystem; value: number; ply?: number }

export interface Yarn {
  id: YarnId;
  name: string;
  color: string;               // sRGB hex; per-yarn, independent of color repeat
  count: YarnCount;
  diameterMm?: number;         // explicit override; else derived from count
  material: MaterialId;        // 'cotton' | 'wool' | 'silk' | 'polyester' | custom
  twist: { direction: 'S' | 'Z'; tpi: number };
  opacity: number;             // 0..1
  sheen: number;               // 0..1  → specular intensity
  roughness: number;           // 0..1  → highlight spread / fibrillar noise
  textureId?: AssetId;         // optional image mapped along the yarn axis
  meta?: Record<string, unknown>;   // ← forward-compat escape hatch
}
```

Every future property (hairiness, slub, melange, elasticity, lot number, supplier SKU) lands as an optional field + a schema migration. Nothing in the renderer or engine breaks when a field is absent — every consumer reads through a resolver with defaults.

### 5.4 Fabric & document

```ts
export interface ColorRepeat { yarns: YarnId[] }   // e.g. [red, blue, blue, white]

export interface Fabric {
  weave: WeaveRef;                                 // library id + params, or inline matrix
  warp: { repeat: ColorRepeat; epi: number };
  weft: { repeat: ColorRepeat; ppi: number };
  yarns: Record<YarnId, Yarn>;
  ground: { color: string; alpha: number };        // shows through open weaves
}

export interface WeaveDocument {
  schemaVersion: number;
  id: string;
  meta: { name: string; author?: string; created: string; modified: string };
  fabric: Fabric;
  view: { zoom: number; pan: Vec2; grid: GridSettings };  // hint only, not truth
  assets: Record<AssetId, AssetRef>;
}
```

Plain JSON-serializable tree. No classes, no `Date`, no cycles. That is what makes `.twz`, Worker transfer, structural diffing, and a future Yjs migration all trivial.

### 5.5 Fabric repeat — the thing most tools get wrong

Warp color repeat length and weave repeat width are **independent**. The visually repeating unit is:

```
fabricRepeatWidth  = lcm(weave.width,  warpColorRepeat.length)
fabricRepeatHeight = lcm(weave.height, weftColorRepeat.length)
```

This is *why* colour-and-weave effects exist (houndstooth = 2/2 twill + 4-dark/4-light in both directions; the visual repeat is 8×8, not 4×4). The renderer tiles the **fabric** repeat, never the weave repeat. We surface the computed fabric repeat in the UI — designers need it, and it's the LCM that can explode (weave 5 × colour 7 × ... ), so we clamp and warn.

### 5.6 Count → diameter → visual thickness (verified)

```
Tex = 590.5 / Ne      Denier = 9 × Tex      Nm = 1000 / Tex

d_mm = 0.03568 × √( Tex / (φ · ρ_fibre) )        φ = packing factor ≈ 0.6
     ⇒ cotton (ρ=1.52):  d_mm ≈ 0.0374 × √Tex
```

Sanity check against Peirce's classical cotton rule `d(in) = 1/(28√Ne)`: Ne 30 → Tex 19.7 → ours 0.166 mm, Peirce 0.166 mm. ✅

Spacing: `warpSpacing_mm = 25.4 / EPI`, `weftSpacing_mm = 25.4 / PPI`.
Ratio `d/spacing` drives everything visually: `<1` → gaps (open weave, ground shows); `≈1` → balanced; `>1` → jamming/crowding (yarns flatten and shoulder each other — the shader clamps and the UI warns).

Cover factor (English): `K = EPI/√Ne`; cloth cover `Kc = K₁ + K₂ − K₁K₂/28`. Drives the "this fabric is not weavable" warning.

GSM: `GSM = (ends/cm · Tex_warp · (1+crimp_w) + picks/cm · Tex_weft · (1+crimp_f)) / 10`.

`DiameterModel` is an interface with the above as the default impl — swappable per material, and later per-user calibration.

---

### 5.4b Fabric calculations

All in `engine/fabric/metrics.ts`, each stated with its formula so a textile person can check it — the only way a number like this earns trust.

- **Crimp** — estimated from interlacement density (how often each yarn system reverses over/under), calibrated so a plain weave lands near 7% and a satin near 2%. Not a mechanical model, and does not pretend to be one.
- **Cover factor** — Peirce: `K = threads-per-inch / √Ne`, cloth cover `K₁ + K₂ − K₁K₂/28`. Drives the "these yarns cannot physically fit" warning.
- **GSM** — `(ends/cm · Tex_warp · (1+crimp) + picks/cm · Tex_weft · (1+crimp)) / 10`, plus oz/yd² for the apparel trade.
- **Yarn consumption and cost** — includes crimp, because yarn ordered 7% short is a stopped loom.

The strongest check in the suite: **consumption and GSM are computed by completely different routes and must agree.** The weight of yarn consumed has to equal the weight of cloth produced, and a test asserts it.

Pinned against real constructions — a heavy 3/1 denim (7s/9s at 68×46) must land at 320–420 gsm, a cotton poplin at 95–145. Writing those tests caught my own error: I first asserted 12s/16s at 68×46 was 12 oz denim. It isn't — that's a ~200 gsm chambray. The count matters more than the sett, and the test now says so.

## 6. Fabric Engine design

Pure, synchronous, deterministic, framework-free. Every function is `(input) → output`. No hidden state, no events, no `this`-heavy classes.

```ts
// weave generation — declarative, so the library is data
type WeaveSpec =
  | { kind: 'matrix'; width: number; height: number; bits: string }   // base64
  | { kind: 'twill';  up: number[]; down: number[]; step: number; dir: 'S'|'Z' }
  | { kind: 'satin';  harness: number; move: number; irregular?: number[] }
  | { kind: 'basket'; warpGroup: number; weftGroup: number }
  | { kind: 'rib';    axis: 'warp'|'weft'; group: number }
  | { kind: 'honeycomb' | 'huckaback' | 'waffle' | 'birdseye' | 'bedford' | 'pique'; size: number }
  | { kind: 'derived'; base: WeaveSpec; ops: TransformOp[] };   // herringbone = twill + mirror

compile(spec: WeaveSpec): WeaveMatrix        // memoized, pure
```

`herringbone`, `chevron`, `diamond`, `point twill`, `broken twill` are all `{kind:'derived'}` over a base twill with mirror/rotate/offset ops — no bespoke code per weave. **Adding a weave = adding a JSON object.** A user-authored pack is the same JSON, imported at runtime and merged into the registry. That's your "no code changes" requirement and your plugin seam, one mechanism.

Transform ops (also exactly the custom-editor toolbar): `mirrorH, mirrorV, rotate90/180/270, transpose, invert, shift(dx,dy), tile(nx,ny), crop, resize, fillRect, floodFill`.

Composite structures (double cloth, pile, backed cloth) are a **layer stack**: N weave layers + a stitching rule, compiled down to a single interlacement matrix. Same renderer, no special case — the extensibility payoff.

Everything above is O(W×H) over `Uint8Array`s, memoized by content hash. A 1600×1200 Jacquard compile is ~2 ms. Engine runs in a Worker so even pathological repeats never block input; results are transferred, not copied.

---

## 7. Rendering Engine design

### 7.1 Contract

```ts
export interface IFabricRenderer {
  init(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<void>;
  setDocument(doc: WeaveDocument): void;      // → invalidates tile cache
  setCamera(cam: Camera): void;
  setOverlay(o: OverlayState): void;          // grid, guides, selection, animation mask
  render(): void;                             // called by the global rAF ticker
  readPixels(rect: Rect, scale: number): Promise<ImageBitmap>;   // export path
  dispose(): void;
}
```

Three implementations: `WebGLFabricRenderer` (primary), `Canvas2DFabricRenderer` (fallback + guaranteed-deterministic export), `SvgFabricSerializer` (vector export; flat/block shading only — no gradients-per-yarn, that would be a 50 MB file).

### 7.2 The WebGL approach — procedural, not geometric

Draw **one quad**. Everything else is a fragment shader. Data lives in three small textures:

| Texture | Format | Contents |
|---|---|---|
| `uWeave` | `R8UI`, W×H | the interlacement matrix |
| `uWarpColors` / `uWeftColors` | `RGBA8`, 1×N | resolved colour repeat (one texel per thread in the *fabric* repeat) |
| `uYarnParams` | `RGBA32F`, 2×N | diameter, twist tpi/dir, sheen, roughness, opacity per thread |

Per fragment, in fabric space (mm):

```glsl
// 1. which thread am I on?
float ei = x / warpSpacing;   int end  = int(floor(ei));  float u = fract(ei)*2.0 - 1.0;
float pj = y / weftSpacing;   int pick = int(floor(pj));  float v = fract(pj)*2.0 - 1.0;

// 2. who is on top?
bool warpUp = texelFetch(uWeave, ivec2(end % W, pick % H), 0).r > 0u;

// 3. cylinder cross-section: is this pixel inside the yarn body?
//    r = diameter/spacing; |u| > r ⇒ gap ⇒ show the other yarn or the ground
float hw = rWarp;                       // half-width in normalized cell units
float cw = 1.0 - clamp(abs(u)/hw, 0.0, 1.0);
float zWarp = hw * sqrt(max(cw*(2.0-cw), 0.0));      // implicit-cylinder height

// 4. undulation (crimp): the yarn dips where it passes under
zWarp += undulation(end, pick) ;        // sampled from neighbour interlacements

// 5. depth test in the shader — no z-buffer needed
bool warpVisible = warpUp ? true : (zWarp > zWeft + kSquash);

// 6. shade the winner as a lit cylinder
vec3 n = normalize(vec3(u/hw, twistPerturb(v, tpi, dir), zWarp));
vec3 c = albedo * lambert(n,L) + sheen * blinnPhong(n,L,V, 1.0/roughness);

// 7. crossing shadow: the covering yarn darkens the yarn beneath, near its silhouette
c *= 1.0 - shadowStrength * occlusion(distanceToCoveringSilhouette);

// 8. anti-alias every edge analytically with fwidth() — free, exact, resolution-independent
```

This yields, directly from the requirement list: rounded yarns ✅, cylindrical shading ✅, highlights ✅, shadows ✅, crossing shadows ✅, depth illusion ✅, yarn overlap ✅ (step 5), texture ✅ (sample `uTexture` along the yarn axis), anti-aliasing ✅ (step 8), high-DPI ✅ (`devicePixelRatio` on the drawing buffer), smooth zoom ✅ (analytic — zoom is a uniform, there is nothing to re-tessellate).

Twist direction and TPI are visible: `twistPerturb` rotates the normal by a periodic function of `(v·tpi ± u)`, sign chosen by S vs Z. Real, cheap, and the kind of detail a textile person checks first.

### 7.2b Yarns are ellipses, not cylinders (learned in the M1 spike)

The first working build rendered as **basketry**: correct interlacement, correct shading, and full of black holes. The cause was modelling yarn as a perfect circular cylinder. At any realistic sett a round yarn cannot touch its neighbour — cover tops out around 40% — so the cloth can never close.

Real yarn is squashed by the tension of the weave into an ellipse: it spreads sideways and flattens vertically. So the yarn model carries a `flatten` ratio (width ÷ thickness, ~1.3 for spun cotton in a firm cloth), and the shader separates the two:

- **width** (= diameter × flatten) governs coverage — whether the yarns touch and the cloth closes.
- **thickness** (= diameter) governs the cylinder height, the shading, and the shadow it throws.

Conflating them is what makes rendered cloth look like a mesh. With flatten in place and realistic setts (Ne 30 at ~100–120 EPI, cover 85–102%), plain/twill/satin/denim/houndstooth all read as cloth.

### 7.3 Tile cache — the performance keystone

The fabric is periodic. So:

1. Render **one fabric repeat** into an FBO texture at a resolution matched to current zoom.
2. Blit that texture across the viewport with `GL_REPEAT`.
3. Re-render the tile only when the document changes, or when zoom crosses an LOD tier.

Consequence: viewport rendering, batch rendering, object caching, dirty-rect, and LOD from your requirements list all reduce to *one* mechanism. Panning is a uniform update — zero re-render. Zooming within a tier is a uniform update — zero re-render. Steady-state cost is a single textured quad.

**LOD tiers**, selected by pixels-per-thread:
- `> 6 px` → full shading
- `2–6 px` → flat blocks + edge AA (shading is invisible at this size anyway)
- `< 2 px` → sample the tile's mip pyramid → correct average colour, no aliasing/moiré. Moiré at low zoom is the #1 visual bug in weave software; mipmapping the periodic tile kills it.

Escape hatch: if the fabric repeat's LCM explodes (large weave × coprime colour repeats), the tile exceeds `MAX_TEXTURE_SIZE`. Then we fall back to direct per-fragment evaluation (still O(pixels), just no tile reuse) and warn.

### 7.4 Draft grid renderer (the pixel editor)

Separate, Canvas2D, dirty-rect. At most a few thousand visible cells; a full redraw is <2 ms. WebGL here would be complexity for zero gain. Shares `Camera` with the fabric view so the two panes stay locked.

---

### 7b. What the weave library deliberately does NOT contain

The brief asks for honeycomb, huckaback, Bedford cord, cellular and piqué. **These are not shipped**, and that is a decision rather than an oversight.

Each of these is a specific textbook interlacement, not something derivable from a rule I can verify. I could produce a matrix that *looks* plausible for each, and it would very likely be subtly wrong — a binding point in the wrong place, a float one thread too long. §18 names silent domain incorrectness as the highest-severity risk in this project, and a library that hands a student a "huckaback" that isn't one is precisely that risk realised. A wrong weave in a teaching tool is worse than a missing one, because the student has no way to know.

What ships instead:

- Everything constructible from a rule I can verify and test: plain, basket/matt/panama/hopsack, ribs, the full twill family (including fancy, S/Z, broken vs herringbone, diamond, bird's eye), satins and sateens (including **irregular** satins, which are the only way to build a 4-end satin — no constant move is coprime with 4).
- **Waffle**, generated parametrically and property-tested (correct repeat, four-fold symmetry, bounded floats, weavable at every harness) — but flagged `verified: false` in the pack and shown with a **?** badge in the UI, because no weaver has checked it.
- Colour-and-weave: houndstooth, gingham, log cabin, pin stripe — where the *structure* is trivial and the pattern comes from the colour repeat.

The remaining dobby structures need one of: a weaver to supply/verify the matrices, or a licensed reference. Until then the honest move is the `verified` flag, which the library already carries and the loader already surfaces.

Also enforced: `loadPack()` rejects any weave that does not compile **or** that compiles to cloth `isWeavable()` says cannot be woven (an end or pick that never interlaces). Our own built-in packs load through the exact same validating path — there is no privileged back door, so a loader bug shows up on our weaves first.

## 8. Animation Engine design

Pure state machine. Time in, `LoomState` out. It draws nothing and owns no timer.

```ts
type Phase = 'shed-open' | 'weft-insert' | 'beat-up' | 'shed-close' | 'take-up';

interface LoomState {
  pick: number;            // current pick index (absolute)
  phase: Phase;
  phaseT: number;          // 0..1 within phase
  shaftLift: Float32Array; // per shaft: 0 = down, 1 = fully raised (eased)
  weftX: number;           // shuttle position, 0..1 across the width
  reedX: number;           // reed position, 0..1 (beat-up)
  wovenPicks: number;      // how much cloth exists → renderer masks above this
}

class LoomSimulator {
  advance(dtMs: number): LoomState;   // deterministic
  seek(pick: number, phase?: Phase): void;
  step(+1 | -1): void;                // frame-exact forward/back
}
```

- `advance(dt)` is called by the one global rAF ticker; speed is a multiplier on `dt`. Play/pause/loop/step/scrub are all trivial on a deterministic `seek`.
- `shaftLift` comes from `liftPlan(matrix)` — the animation is driven by the *engine's* lift plan, so what you watch is exactly what the loom would do. Educational value comes from this coupling, not from a canned cartoon.
- Two synchronized views: **loom cross-section** (side view: warp lines splitting into the shed, shuttle, reed — Canvas2D/SVG, cheap) and **fabric build-up** (the real WebGL fabric, masked to `wovenPicks`, with the in-flight pick rendered partially inserted). Both read the same `LoomState`.
- `prefers-reduced-motion` → animation defaults to paused, step-only.

---

## 9. State management strategy

Three stores, three lifetimes. Conflating them is the classic CAD mistake.

**A. Document store** — the file. Command pattern over immer patches.

```ts
interface Command { name: string; apply(draft: WeaveDocument): void; coalesceKey?: string }

// dispatch(cmd) → produce(doc, cmd.apply) with patches
//   → { doc', patches, inversePatches }
//   → undoStack.push({ patches, inversePatches, label })
```
- Undo/redo = apply inverse patches. Memory-cheap (patches, not snapshots) — critical when a document is a 2 MB matrix.
- `coalesceKey` merges a pencil drag into one undo entry.
- The patch stream is the **collab seam**: swapping the store for a Yjs doc later is a mechanical change to one file, because the document is already a plain JSON tree of maps/arrays. No refactor.
- Autosave: debounce patches → IndexedDB. Crash recovery for free.

**B. UI store (Zustand)** — active tool, panel layout, selection, viewport/camera, theme, modals. Ephemeral, not in the file, not undoable.

**C. Derived cache** — memoized engine outputs keyed by content hash: compiled matrix, draft/shaft reduction, fabric repeat, GSM/cover metrics. Computed in the Worker, never in a React render.

**React never re-renders during canvas interaction.** Pan/zoom/draw write to the camera/tool store and notify the renderer directly via subscription. React subscribes only to the slices it displays (`useSyncExternalStore` with selectors). At 60 fps of pointer input, the React commit count is zero.

---

## 10. UI/UX architecture

Layout: **fixed chrome, infinite canvas** — the Figma pattern, because it is right.

```
┌─ menu bar ───────────────────────────────────────────────────────┐
├─ toolbar (tools · zoom · view mode) ─────────────────────────────┤
│ ┌──────────┬──────────────────────────────┬───────────────────┐  │
│ │  LEFT    │        CANVAS (∞)            │      RIGHT        │  │
│ │  weave   │  ┌────────┬───────────────┐  │  properties:      │  │
│ │  library │  │ draft  │               │  │  · weave          │  │
│ │  layers  │  │ grid   │   fabric      │  │  · yarns          │  │
│ │  drafts  │  │ (edit) │   simulation  │  │  · colour repeat  │  │
│ │          │  └────────┴───────────────┘  │  · density/EPI/PPI│  │
│ │          │        ↕ locked cameras      │  · metrics (GSM…) │  │
│ └──────────┴──────────────────────────────┴───────────────────┘  │
├─ animation transport (play/step/speed/scrub) ────────────────────┤
└─ status bar: repeat 8×8 · fabric repeat 8×8 · 4 shafts · 168 GSM ┘
```

Principles:
- **Split view, locked cameras.** The draft grid (what you edit) and the fabric simulation (what you get) side by side, updating live. This is the product's core loop; make it instant.
- **The status bar is the expert-credibility surface.** Shafts required, fabric repeat, cover factor, GSM, float warnings — always visible, always live.
- Tool model like a pixel editor: `V` select · `P` pencil · `E` eraser · `G` fill · `M` marquee · `space` pan · `⌘Z/⇧⌘Z` undo/redo. Modifier-drag = constrain. All shortcuts remappable and listed in a command palette (`⌘K`).
- Non-destructive: the weave is a `WeaveSpec` (parametric) until the user edits a cell, at which point it "bakes" to `{kind:'matrix'}` — with an explicit, visible transition. Parametric twill sliders stay live until you hand-edit.
- Dark theme first (CAD convention, and the fabric renders truer against neutral grey), light theme supported.

---

## 11. Mobile-first responsiveness strategy

Not a shrunk desktop. Three **layout shells** consuming the same stores and the same renderer — the canvas and engine code is identical across all three; only the chrome differs.

| | Desktop (≥1024) | Tablet (600–1023) | Mobile (<600) |
|---|---|---|---|
| Chrome | dual side panels, split view | one collapsible drawer, tabbed view | bottom sheet + tab bar |
| Editing | full | full, touch-tuned (44 px targets, larger cells) | cell toggling, colour repeat, yarn colours, density; complex transforms behind a menu |
| Canvas | split draft/fabric | toggle draft ⇄ fabric | toggle, single pane, full-bleed |
| Animation | full transport | full transport | play/pause/scrub |

Touch model (the part that usually goes wrong):
- **1 finger = draw** (the tool). **2 fingers = pan + pinch-zoom.** Never overload one finger for both — that's the mistake that makes mobile drawing apps unusable.
- Long-press = context menu / colour picker. Double-tap = zoom to fit / zoom to repeat.
- Pointer Events throughout (one code path for mouse/pen/touch). `touch-action: none` on the canvas, gestures owned by us. Apple Pencil pressure ignored (binary bits — nothing to modulate), palm rejection via `pointerType`.
- Mobile perf: cap DPR at 2, drop the LOD threshold one tier, prefer the tile cache aggressively. Guard: some mobile GPUs report `mediump` only — the shader declares `highp` and we validate at init, falling back to Canvas2D if precision or `MAX_TEXTURE_SIZE` is inadequate.

---

## 12. Performance strategy

| Requirement | How it's met |
|---|---|
| Viewport rendering | Shader is O(pixels on screen). Off-screen fabric costs literally nothing. |
| GPU acceleration | Entire fabric shading path is a fragment shader. |
| Batch rendering | One draw call for the fabric (one quad). Overlays: one more. |
| Object caching | Fabric-repeat tile FBO + LOD mip pyramid; invalidated by document content hash. |
| Dirty rectangles | Draft grid (Canvas2D) redraws only changed cells; fabric view doesn't need it (nothing to dirty — no retained geometry). |
| OffscreenCanvas | Renderer runs in a Worker where supported (Chrome/Edge/FF/Safari 16.4+); main-thread fallback behind the same `IFabricRenderer`. |
| Web Workers | Engine compute (compile, shaft reduction, metrics), export rasterization, file zip/unzip. |
| LOD | Three tiers by pixels-per-thread (§7.3). |
| Memory | `Uint8Array` matrices; patch-based undo (not snapshots); texture pool; explicit `dispose()`; assets as `ImageBitmap`, closed on eviction. |
| 60 fps | Single global rAF ticker; zero React renders during interaction; steady-state = 1 textured quad. |

Perf budget, enforced in CI (Playwright + trace): pan/zoom frame ≤ 8 ms at 4K; cell toggle → fabric updated ≤ 16 ms; 1600×1200 Jacquard load ≤ 500 ms; idle CPU ≈ 0 (no rAF when nothing moves — the ticker *stops*).

---

### 11b. Yarn textures, and a bug that would have shipped

Yarn textures (a slub, a melange, a printed thread) are a v1 requirement I had skipped. Now built end to end: an image is imported (decoded via createImageBitmap, capped, re-encoded to strip any payload), stored in the document as a data URI, carried through `.twz`, decoded onto a GPU 2D-array texture, and sampled along the yarn axis in the shader. The schema refuses SVG and http(s) URIs outright — an image field handed to the browser to decode is the most dangerous thing in the file.

Adding the `sampler2DArray` uniform introduced a bug that passed every test I had and would have shipped to real hardware: **on a strict driver (SwiftShader, some mobile GPUs) a declared sampler with no complete texture bound makes the entire draw an invalid operation, silently dropped.** So on any frame with no yarn texture applied — nearly all of them — the cloth vanished. It only looked fine in dev because I happened to test with a texture applied. The fix is a 1×1 placeholder array texture kept bound whenever no real one is, so the sampler is always complete. The lesson: a new sampler needs a no-texture test, and the export E2E (which runs on SwiftShader) is what caught it.

### 12b. What the perf budgets actually found

I had been asserting "the renderer is O(pixels), so nothing hurts yet" without measuring it. When I finally did, the claim was **half wrong**.

The renderer was fine. The **engine** was not: `analyseFabric` took **311 ms** on a 1200×1600 jacquard — and it runs on every document change, so that is 300 ms of jank on every keystroke, on exactly the documents where it matters most. The cause was `at()`, which wraps its indices with two modulos per call; the inner loops were doing ~15 million modulo operations per analysis.

Taking the modulos out of the hot loops (the wrap is per-row, not per-cell) brought it to **25 ms** — 12× faster — and the budget is now 60 ms rather than 400.

Two conclusions worth keeping:

- **The tile cache and LOD pyramid from §7.3 are still not needed**, and now that is evidence rather than faith. A jacquard renders exactly as fast as plain weave; the bottleneck was never the GPU.
- **Frame time is deliberately not budgeted in CI.** Headless CI renders through SwiftShader, where frame times say nothing about a real GPU. Pretending a software rasteriser speaks for a phone would be worse than not measuring at all — so the GPU budget is checked on real hardware, and the CI budgets cover only what CI can honestly measure.

## 13. File / project format

**`.twz`** — a zip (fflate):

```
document.json      canonical WeaveDocument, schemaVersion
thumbnail.png      256×256, for the project browser
assets/*.png       yarn textures
```

- Versioned + **migration chain** (`migrate(doc, from→to)`), tested against a corpus of fixture files. Never break an old file.
- Validated with `zod` on load: unknown fields preserved (forward-compat), out-of-range dimensions clamped, hostile values rejected (§16).
- Local storage: IndexedDB project browser + autosave/crash recovery. No backend needed for full function.
- **Interchange: WIF** (Weaving Information File) read + write — the de facto standard (Fiberworks, WeavePoint, pixeLoom). Maps cleanly onto our `draft` weave spec. Three traps, each with a test:
  - **WIF is 1-indexed.** An off-by-one produces a draft that is wrong by one shaft — weavable, plausible, and not the cloth the author designed.
  - **Rising vs sinking shed.** A sinking-shed loom *lowers* the shafts named in the tie-up, so the same tie-up means the *inverse* cloth. Ignore the flag and you import the back of the fabric.
  - **Sett drift.** A decipoint is 1/720 inch, so 150 EPI is 4.8 decipoints. Writing that as a rounded integer brings the cloth back at 144 EPI — and the sett walks a little further every open/save. Caught by round-tripping in the browser, not by the unit tests; now pinned by both.
- Future industrial (behind the same codec interface): dobby chain formats, Jacquard cards (EAT/JC5, Bonas, Stäubli), TIFF-based jacquard bitmaps.

---

## 14. Export architecture

Renderer-agnostic; all in a Worker; nothing touches the DOM.

```ts
interface ExportRequest {
  scope: 'fabric' | 'viewport' | 'repeat' | 'draft';
  format: 'png' | 'jpeg' | 'svg' | 'pdf' | 'wif';
  size: { widthPx: number; dpi: number } | { widthMm: number; dpi: number };
  transparent?: boolean;      // PNG/SVG/PDF only
  includeDraft?: boolean;     // print the draft alongside the fabric
}
```

- **Raster**: re-render at target scale into an offscreen GL context. Print-res (A2 @ 300 dpi ≈ 4961×7016) exceeds `MAX_TEXTURE_SIZE` on many GPUs, and asking for it does **not throw** — the GPU silently hands back a blank buffer, and you ship a broken export. So the image renders in ≤2048² tiles, stitched onto a 2D canvas. Re-aiming the renderer per tile is free, because the fabric shader is analytic and has no geometry to rebuild.
  - The **y-flip** is the trap: GL's origin is bottom-left, an image's is top-left. Get it wrong and the export is vertically mirrored — which looks *almost* right, and ships. It has its own test.
  - The **pixel grid is authoritative**, not the requested millimetres: rounding to whole pixels means the image covers a hair less cloth than asked for, and anchoring tiles to the requested height instead leaves the bottom row a fraction of a millimetre out — which shows up as a seam.
- **SVG**: real vector, but flat/block shading only — one `<rect>` per intersection. The UI says so plainly: "Vector and editable — but FLAT-shaded, not photoreal." Gradient-per-yarn SVG is a trap; file sizes explode and no printer thanks you. Capped at 40,000 intersections, above which it refuses rather than emitting a file nobody can open. Colour strings are escaped — a project file is untrusted input, and SVG is markup.
- **PDF**: `pdf-lib`; embeds either the tiled raster (photoreal) or the SVG-equivalent vector path (technical), user's choice; includes a spec sheet page (weave, yarns, EPI/PPI, GSM, cover, shafts) — that's what manufacturers actually want to receive.
- **Transparent background**: ground alpha = 0; open weaves show through correctly (the shader already composites against ground).

---

## 15. Testing strategy

| Layer | Tool | What |
|---|---|---|
| Engine | Vitest | Weave generators against textbook matrices (plain, 2/2 twill, 5-end satin — hand-checked fixtures). Count conversions vs published tables. |
| Engine | **fast-check** (property tests) | `matrixToDraft(m) → draftToMatrix → m` is identity ∀ m. Transform algebra: `mirrorH∘mirrorH = id`, `rotate90⁴ = id`. Shaft reduction is *minimal*. These properties catch the bugs unit tests miss. |
| Format | Vitest | Round-trip `.twz` and WIF; every migration against fixture corpus of old files. |
| Renderer | Playwright golden images | Reference PNGs per weave × yarn config, compared with a pixel-tolerance (GPUs differ). Canvas2D and WebGL renderers must agree within tolerance — that's a strong cross-check on both. |
| Perf | Playwright + traces | The budgets in §12, failing the build on regression. |
| UI | Vitest + Testing Library | Stores, commands, undo/redo sequences. |
| E2E | Playwright (desktop + emulated iPhone) | **30 tests, in the repo, in CI.** Every one pins a bug that unit tests could not see and that I actually hit: cloth hidden behind an overlay, an export mirrored by a y-flip, a sett drifting on every save, a tap that silently did nothing, a resize that corrupted a clean twill. SwiftShader gives a real WebGL2 context headlessly, so the fabric shader is genuinely exercised rather than mocked. |
| A11y | `@axe-core/playwright` + explicit tests | The axe scan covers the chrome. But a canvas is an accessibility black hole, and axe cannot see the thing that actually matters — so there are explicit tests that the weave is **editable with the keyboard alone**, and that the grid announces "End 4, pick 3: warp up" through a live region. |

Engine purity is what makes this cheap: 80% of the product's logic is testable with zero mocking, in milliseconds.

---

## 16. Security considerations

No backend in v1, so the attack surface is **untrusted input** and **supply chain**.

- **Malicious project files** are the real threat: a `.twz` with `width: 2^31` (OOM), a zip bomb, a 4 GB decompressed `document.json`, deeply nested JSON (parser DoS). Mitigations: zod schema with hard bounds on every numeric field; decompressed-size cap enforced *during* streaming inflate; matrix dimension cap (e.g. 4096×4096, configurable) checked before allocation; all parsing in a Worker so a hang can't lock the UI and can be terminated.
- **Imported textures**: decode via `createImageBitmap` (no DOM), cap dimensions, re-encode on save (strips EXIF, strips any polyglot payload).
- **SVG**: import disallowed in v1 (SVG is an XSS vector — scripts, external entities). Export only.
- **XSS**: project names/notes rendered as text only. Zero `dangerouslySetInnerHTML`. Strict CSP: `default-src 'self'; script-src 'self'; object-src 'none'`.
- **Supply chain**: lockfile + `pnpm audit` in CI; minimal dependency set (this plan has ~8 runtime deps deliberately); no runtime CDN fetches.
- **Future backend**: authn/z at the API boundary, per-tenant isolation on project IDs, signed short-lived URLs for asset storage, server-side re-validation of any uploaded document (never trust the client's zod pass), rate limits on export/AI endpoints.

---

## 17. Accessibility considerations

Canvas is an accessibility black hole by default. Explicit remedies:

- **Keyboard-navigable grid.** The weave editor gets a keyboard cursor (arrows move, space/enter toggles, shift+arrows extend selection) with an `aria-live="polite"` region announcing "End 4, Pick 3 — warp up". A hidden semantic `role="grid"` proxy for the *visible* cells (windowed, not 2M nodes) gives real screen-reader access to the structure.
- **Never colour alone.** Warp-up/weft-up shown by fill *and* an optional glyph (■ / □) in draft view — this also serves colour-blind users and matches the textbook notation, so it's a feature, not a compromise.
- **`prefers-reduced-motion`** → animations paused by default, step-only; no auto-playing shed motion.
- Full keyboard operability of every tool; visible focus rings; command palette (`⌘K`) as a keyboard route to every action.
- WCAG 2.2 AA on all chrome: 4.5:1 text contrast, 44×44 touch targets, 200% zoom without loss of function.
- Textual description of the fabric ("2/2 twill, 4 shafts, 8×8 fabric repeat, warp: red/blue/blue/white") as an accessible summary of the canvas.
- Colour-blind simulation view (deuter/prot/trit) as a designer *feature* — one shader uniform, high value.

---

## 18. Risks & technical challenges

| Risk | Severity | Mitigation |
|---|---|---|
| **Shader realism is the whole product** — if the fabric looks flat, nothing else matters | **High** | Spike it in week 1, before anything else. Build the shader against reference photographs of real plain/twill/satin swatches. Iterate with a real weaver. This is the single highest-risk item and it must be de-risked first, not last. |
| Mobile GPU precision / `MAX_TEXTURE_SIZE` limits | Medium | Capability probe at init; Canvas2D fallback behind the same interface; tiled rendering for exports. |
| Safari WebGL2/OffscreenCanvas quirks | Medium | Feature-detect, main-thread fallback. Test matrix includes real iOS Safari, not just emulation. |
| Fabric-repeat LCM explosion (coprime colour × weave repeats) | Medium | Detect, clamp, warn; fall back from tile cache to direct evaluation (still fast, just no reuse). |
| Touch drawing vs pan gesture conflict | Medium | 1-finger draw / 2-finger navigate, decided up front, tested on device. |
| Undo memory on huge matrices | Low | Patch-based, not snapshot-based. |
| Domain correctness (satin move numbers, shaft reduction, crimp) getting subtly wrong | **High** | Property tests + textbook fixture corpus + expert review. A weave CAD that produces an unweavable satin is worthless, and only a domain expert will catch it. |
| Scope creep (Jacquard, 3D drape, AI) crowding out the core loop | High | The core loop — *edit weave → see realistic fabric* — must be excellent before anything else ships. Everything in §22 is post-v1. |

---

## 19. Development milestones

> **Audience decision (locked): education — textile students and teachers.**
> The animation engine and loom view are therefore *core*, not a late feature; they move ahead of library breadth, export, and persistence. See §19.1 for what this changes.

| M | Deliverable | Exit criterion |
|---|---|---|
| **M0** | Workspace, boundaries, CI, lint/test/typecheck, empty shell | `pnpm build` green; `render` importing `engine` is *enforced*; the reverse fails the build |
| **M0** ✅ | Workspace, enforced boundaries, CI | done |
| **M1** ✅ | **Renderer spike** — WebGL fabric shader | **GO.** Houndstooth emerges from 2/2 twill + 4/4 colouring at both thread scale and viewing distance; no moiré; denim/satin/gauze all read as cloth. Key learning in §7.2b. |
| **M2** ✅ | Engine core: matrix, generators, transforms, draft ⇄ shaft reduction, **lift plan**, metrics + tests | Done. Property tests green over 300 random weaves: draft round-trip is the identity, reduction is minimal. 2×2 basket correctly reduces 4 ends onto 2 shafts. |
| **M3** ✅ | Weave editor: grid canvas, pencil/eraser/fill/**select/copy/cut/paste/duplicate**/mirror/flip/rotate/point, undo/redo | Done. Patch-based undo; parametric weaves bake to a matrix on hand-edit; keyboard cursor + live region for a11y. Transforms apply to the selection when there is one. Resize is a non-destructive wrapper spec — see §5.2c. |
| **M4** ✅ | Yarns, colour repeats, EPI/PPI, count→diameter, fabric-repeat LCM | Done in the M1 spike. Houndstooth emerges from 2/2 twill + 4/4 colouring over an 8×8 fabric repeat. |
| **M5** ✅ | **Animation & loom view** — loom simulator, transport, dual synchronized view, phase-step mode | Done. Shafts driven by the engine's real lift plan (pinned by test); step-back frame-exact; camera tracks the fell like a real loom; cloth accumulates pick by pick. |
| **M6** ✅ | **Teaching views** — the four-pane classical draft, all live-linked and editable from any pane | Done. Editing the tie-up changes the cloth and the animation instantly. A weave can now be authored as cloth OR as a loom setup (`WeaveSpec` kind `draft`); the matrix is always derived, so the two can never disagree. Authored shaft numbering is preserved — see §5.2b. |
| **M7** ⚠️ | Weave library (declarative JSON packs) + browser UI, each with a written explanation | **Mostly done.** 31 weaves across 5 packs; a third-party pack loads at runtime with no code change (tested). Every weave is validated as *weavable* on load. **Gap:** honeycomb, huckaback, Bedford cord and piqué are NOT shipped — see §7b. |
| **M8** ⚠️ | Camera: infinite canvas, zoom/pan/fit, grid/guides, LOD + tile cache | **Navigation done** — fit-to-repeat, zoom presets, ⌘0/⌘±, grid and fabric-repeat guides (drawn in the shader, which already knows where every thread is). Camera maths is pure and tested. **Tile cache and LOD pyramid still deferred** — nothing has hurt yet. |
| **M9** ✅ | Responsive: tablet + mobile shells, touch gestures | Done. Phone gets a task-focused tab-bar shell; tablet gets the desktop with the panels as drawers. Verified on an emulated iPhone 13: draw by touch, animate, export, no horizontal overflow, every target ≥ 44px. |
| **M10** ✅ | Export: PNG/JPEG (tiled, high-DPI), SVG, PDF **spec sheet**, transparent bg | Done. A4 @ 300 dpi renders in 4 tiles and stitches seamlessly (verified on houndstooth, where a flip or seam would be unmissable). PDF prints the cloth at true scale with an engine-generated spec sheet. |
| **M11** ✅ | Persistence: `.twz`, IndexedDB projects, autosave, migrations, WIF import/export | Done. `.twz` round-trips exactly; WIF preserves cloth, loom setup, colours and sett with no drift over repeated open/save. Hostile project files are rejected (§16). |
| **M12** ✅ | Polish: a11y pass, i18n, perf budgets, error boundaries | Done. E2E (35 tests) + axe scan in CI; keyboard-only weave editing verified; contrast raised to WCAG AA; error boundary that offers to download the document after a crash; **i18n runtime with every chrome string extracted**; perf budgets that caught a real 311ms stall (§12b). **Not done:** onboarding tour. |
| **M13** ⚠️ | Extensibility: plugin registry, **calculators (GSM/cover/crimp/consumption/cost)**, double cloth/pile | Calculators done (§5.4b) and pinned against real constructions. Third-party weave packs already load at runtime. Double cloth/pile still outstanding. |

### 19.1 What "education-first" changes

- **Animation moves from M9 → M5**, ahead of library breadth, export, and persistence. It is now a first-class engine, and it is driven by the engine's real lift plan — a student watching the shed open sees exactly what the loom would do, which is the entire pedagogical value.
- **New M6: the four-pane classical draft.** Threading, tie-up, treadling, and interlacement, live-linked and editable from any pane. This is *the* thing textile students are taught and examined on, and seeing all four update together is what makes the relationship click. It was implicit in the engine design (§5.2, both directions already exist) — education makes it a headline feature rather than a loom-view detail.
- **Slow-step / phase-by-phase mode** in the transport: not just a speed slider, but "advance one phase" (shed → insert → beat → take-up), with the current phase named on screen.
- **Plain-language explainers** attached to every library weave ("2/2 twill: each weft passes over 2 and under 2 warps, shifting one end each pick — this diagonal is called the *twill line*"). Ships as part of the weave JSON, so it's translatable and extendable without code.
- **i18n promoted** from a nice-to-have to M12 proper — textile education is global and heavily non-anglophone (South Asia, Turkey, China, Latin America). All domain strings live in the weave packs and locale files from day one, so this stays cheap.
- **Printable worksheets** become a real export scope: blank graph paper at the chosen repeat, draft-only sheets, answer keys. Teachers will use this more than PNG export.
- **Reduced-motion and accessibility matter more, not less** — classroom deployments and institutional buyers have hard accessibility requirements.

---

## 20. Recommended implementation order

**M1 before M2.** Deliberately inverted from the obvious order.

The engine is well-understood, low-risk work that will certainly succeed. The renderer is the risk and the *entire* value proposition — a weave CAD that doesn't produce convincing fabric is a spreadsheet. So the first thing built is the fragment shader against hardcoded matrices. If it can't be made to look like cloth, we learn that in week one, when changing course is cheap, instead of after the engine, the editor, and the UI are all sunk.

After M1's go/no-go: engine → editor → yarn/colour → **animation → teaching views** → library → camera → responsive → export → persistence → polish → plugins.

The first genuinely demoable product — the thing to put in front of a teacher — is **M6**: edit a weave, watch it get woven, see all four draft panes move together. Everything after that is breadth.

---

## 21. Scalability strategy

- **Data**: content-hash-keyed memoization; `Uint8Array`; workers; the O(pixels) renderer means the largest Jacquard repeat costs the same to *display* as plain weave.
- **Code**: workspace packages with enforced boundaries; the `IFabricRenderer` interface means a future WebGPU or 3D-drape backend is an addition, not a rewrite; the `WeaveSpec` union means new structures are data.
- **Team**: pure engine (testable, ownable independently) / renderer (graphics specialist) / studio (UI) split cleanly along the package lines.
- **Product**: the document is a plain JSON tree and mutations are already a patch stream → collab (Yjs), version history (patch log), and server-side rendering (the engine runs in Node today, unchanged) all become additions rather than refactors. That's the whole point of the layering.

---

## 22. Future commercial expansion

- **Now, free**: full local CAD, export, library.
- **Pro** (subscription): cloud projects + version history, high-res/industrial export (Jacquard cards, dobby chains), fabric costing & yarn-consumption reports, colourway management, team libraries.
- **Enterprise**: SSO, private weave/yarn libraries, ERP/PLM hooks, on-prem, mill-specific export formats.
- **Marketplace**: weave packs, yarn catalogues (a yarn spinner paying to have their real product catalogue — with true counts and colours — inside the tool is a strong, non-obvious revenue line).
- **AI** (only once the core is excellent): weave generation from a reference photo (image → interlacement is a genuinely tractable inverse problem), colourway recommendation, structure search ("find me a weave with this hand and this float length").
- **Education**: the animation engine is a product on its own for textile schools; a curriculum/classroom tier is a fast, low-competition market.

---

## Open questions for you

1. **Primary audience** for v1 — designers (looks matter most), students (animation/education matter most), or mill/manufacturer (metrics, export formats, dobby/jacquard matter most)? This changes what ships first after M4.
2. **Handloom/dobby vs industrial Jacquard** as the v1 centre of gravity? Affects whether shaft reduction & WIF, or large-repeat Jacquard bitmaps, get priority.
3. Do you have (or can we get) **a weaver to review** the domain output? The highest-severity risk in §18 is silent domain incorrectness, and it is the one thing I cannot test my way out of alone.
