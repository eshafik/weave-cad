# Technurah Weave CAD

**Design, visualise, animate and export woven fabric — entirely in the browser.**

Technurah Weave CAD is a professional-grade textile weaving CAD application. Draw an
interlacement, or start from a built-in weave, and see a realistic render of the resulting
cloth update in real time. It tells you how the fabric would be woven (shafts, tie-up,
lift plan), estimates its real-world properties (weight, cover, crimp), animates it being
woven pick by pick, and exports print-ready images, vector art, PDF spec sheets, and
industry-standard WIF files.

No backend. No sign-up. Your designs never leave your machine unless you export them.

> Built by a software engineer who trained first as a textile engineer — which is why the
> weaving is treated as seriously as the code.

---

## Highlights

- **Realistic fabric rendering** — a custom WebGL2 fragment shader renders cloth as a
  *periodic analytic function*, not a scene graph. A 2000×2000 jacquard repeat renders as
  fast as a plain weave; zoom and pan are free.
- **The classical four-pane draft**, all live-linked and **editable from any pane** —
  edit the cloth and the loom setup follows; edit the tie-up and the cloth follows.
- **Watch it woven** — a loom simulator animates shed → weft insertion → beat-up → shed
  close, driven by the weave's *real* lift plan, so what you see is what a loom would do.
- **A weave library as data** — weaves are JSON (`packages/weaves`), so a new weave, or a
  whole third-party pack, loads at runtime with no code change.
- **Real textile maths** — count↔diameter (validated against Peirce's rule), cover factor,
  GSM, crimp, yarn consumption and cost, shaft reduction, colour-and-weave repeats.
- **Export** — PNG/JPEG (tiled for print resolution), SVG, PDF with an engineering spec
  sheet, and **WIF** read/write for Fiberworks, WeavePoint, etc.
- **Responsive** — a genuine phone shell (not a shrunk desktop), a tablet shell, and the
  full desktop CAD experience.
- **Accessible** — the weave is editable by keyboard alone, with a screen-reader live
  region; WCAG AA contrast; an axe scan in CI.

A full architecture write-up, including the reasoning behind every major decision, is in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Tech stack

| Layer | Choice |
|---|---|
| Language | TypeScript (strict) |
| UI | React 19 |
| Build | Vite 6, pnpm workspaces |
| Fabric rendering | Custom WebGL2 (no graphics framework) |
| UI state | Zustand |
| Document / undo | Command pattern over immer patches |
| Storage | IndexedDB (`idb`), `.twz` = zip (`fflate`) |
| Export | Canvas/WebGL raster, SVG, `pdf-lib` |
| Tests | Vitest, fast-check (property tests), Playwright + axe (E2E + a11y) |

There is deliberately **no 3D engine** and **no heavyweight component kit** — see the
architecture doc for why.

---

## Repository layout

A pnpm monorepo with a **strictly enforced one-way dependency graph** (ESLint fails the
build if it is violated):

```
packages/
  engine/      Pure TS. The product's brain: weave math, drafts, yarn, metrics.
               No DOM, no canvas, no React. Runs in Node, a Worker, or a test.
  weaves/      The weave library — JSON packs + a validating registry.
  animation/   The loom simulator. Emits loom state; draws nothing.
  render/      WebGL2 fabric renderer + camera. Reads the engine; never writes it.
  format/      Project files (.twz), schema validation, migrations, WIF, storage.
  export/      Raster / SVG / PDF export. Reads the engine, drives the renderer.
apps/
  studio/      The React application. The only package that knows React exists.
docs/
  ARCHITECTURE.md   The full design & decision log.
e2e/           Playwright end-to-end and accessibility tests.
```

The rule in one sentence: **the engine must never depend on rendering.** It is enforced
mechanically, not by discipline — try to make `engine` import `render` and `pnpm lint`
fails.

---

## Getting started

### Prerequisites

- **Node.js 20+** (LTS)
- **pnpm 9+** — this is a pnpm workspace; the `workspace:*` dependencies do not resolve
  under plain npm. Install with `npm i -g pnpm` if you don't have it.

### Install & run

```bash
git clone <your-fork-url> technurah-weave-cad
cd technurah-weave-cad
pnpm install
pnpm dev            # http://localhost:5173
```

### Build for production

```bash
pnpm build          # builds every package, then the app
```

The output is a fully static site in `apps/studio/dist/`. Serve it with any static host —
there is no server component. Quick local preview:

```bash
pnpm --filter @textile/studio preview
```

### Quality checks

```bash
pnpm typecheck      # tsc across all packages
pnpm test           # unit + property tests (Vitest)
pnpm lint           # ESLint, including the architecture boundary rules
pnpm e2e            # Playwright end-to-end + accessibility (starts the dev server)
```

All four must pass; CI runs every one on each pull request.

---

## How this project is tested

Testing is not an afterthought here — it is how the domain stays correct.

- **The engine is pure**, so ~80% of the product's logic is tested with zero mocking, in
  milliseconds.
- **Property tests** (fast-check) assert the laws that unit tests miss — e.g. reducing any
  weave to a loom draft and weaving it back is the identity, for hundreds of random weaves.
- **Textbook fixtures** pin the domain: a 5-end satin, a 2/2 twill, and the count→diameter
  conversion are all checked against published references.
- **E2E tests run on a real WebGL2 context** (SwiftShader, headless) so the fabric shader
  is genuinely exercised. Every E2E test pins a bug that actually happened.
- **Accessibility** is tested two ways: an axe scan for the chrome, and explicit tests that
  the weave can be edited with the keyboard alone.

Current baseline: **166 unit tests + 42 end-to-end tests**, lint and typecheck clean.

---

## Contributing

Contributions are very welcome — from fixing a typo to implementing a whole weave family.

### Workflow

1. **Fork** the repo and create a branch: `git checkout -b my-change`.
2. Make your change. Add or update tests for it.
3. Run the full check suite locally:
   ```bash
   pnpm lint && pnpm typecheck && pnpm test && pnpm e2e
   ```
4. Open a pull request describing **what** changed and **why**. Screenshots or a short clip
   help enormously for anything visual.

### What a good contribution looks like

- **Tests come with the change.** A bug fix includes a test that fails without it; a
  feature includes tests for its behaviour. Look at the existing tests for the tone — they
  explain the *why*, not just the *what*.
- **Respect the layering.** The engine stays pure (no DOM, no React, no rendering). If
  `pnpm lint` complains about a restricted import, that is the architecture talking, not a
  nuisance — see `docs/ARCHITECTURE.md` §1.
- **Keep domain claims honest.** This is a teaching tool. A weave, a formula, or a metric
  that is *plausibly* wrong is worse than one that is missing, because a learner cannot tell.
  If you add a weave or a calculation, cite a source or get it checked (see below).
- **Match the surrounding style.** Comments explain reasoning and constraints, not what the
  next line does. Prettier + ESLint are the formatters of record.
- **Small, focused PRs** are reviewed faster than large ones.

### Reporting bugs & ideas

Open an issue. For a bug, include the weave/settings, what you expected, and what happened
(a screenshot of the fabric view or the draft is ideal). For a feature, describe the
weaving use-case it serves.

---

## Contribution scopes

Plenty is open. Grouped by the skills they lean on — pick what fits you.

### 🧵 Textile domain (a weaver's eye is worth more than code here)

- **Verify or add dobby weaves.** Honeycomb, huckaback, Bedford cord, cellular, and piqué
  are *deliberately not shipped* because we will not guess a textbook interlacement and
  present it as fact. Supply a correct matrix (or a reference) and it becomes a few lines of
  JSON in `packages/weaves/packs/`.
- **Review the generated weaves.** Anything flagged `verified: false` (e.g. waffle) needs a
  weaver to confirm it.
- **Sanity-check the maths.** Crimp, cover factor, and GSM are pedigreed approximations —
  corrections with a citation are very welcome.

### 🎨 Rendering & graphics

- **Composite structures** — double cloth and pile, as a layer stack compiled to one
  interlacement (the design is sketched in `docs/ARCHITECTURE.md` §6).
- **Shader realism** — better crimp/undulation, anisotropic sheen, fibre hairiness.
- **A WebGPU backend** behind the existing `IFabricRenderer` interface.
- **3D drape** as a separate `render-3d` package (a v3 idea).

### ⚙️ Engine & features

- **Surface the cost & consumption calculators** — the maths exists and is tested; it needs
  a panel and a page on the PDF spec sheet.
- **Jacquard card / dobby chain export** formats.
- **A plugin registry** so third parties can ship weave packs and tools.

### 🌍 Product & UX

- **Translations.** The i18n runtime is built and every string is extracted
  (`apps/studio/src/i18n`). Adding a language is one file — but please only submit a
  language you can check; a wrong word for "warp" or "shed" misleads a learner.
- **An onboarding tour** for first-time users.
- **Performance** — the tile cache and LOD pyramid from `docs/ARCHITECTURE.md` §7.3 are
  designed but not built (they are not needed yet; measure first — `packages/engine/tests/perf.test.ts`).

### 🧪 Good first issues

- Add a weave you know is correct to a JSON pack.
- Improve a plain-language weave explanation in the packs.
- Add a golden-image render test for a weave.
- Tighten a piece of copy in the in-app guide (`apps/studio/public/guide.html`).

If you are unsure where to start, open an issue and ask — pointing you at the right file is
easy.

---

## License

Released under the **MIT License** — see [`LICENSE`](LICENSE). You may use, modify, and
distribute this freely, including commercially, with attribution.

---

## Author

**Shafik** — Lead Software Engineer at [Mevrik](https://www.mevrik.com), with a BSc in
Textile Engineering (DUET) and an MSc in Computer Science (Jahangirnagar University).

- LinkedIn: [in/shafikte](https://www.linkedin.com/in/shafikte/)
- WhatsApp: [+880 1740 999768](https://wa.me/8801740999768)

The same details are in the app under **About**.

---

## Acknowledgements

Built on the shoulders of the weaving-software community — the WIF interchange format in
particular makes it possible for this tool to speak to Fiberworks, WeavePoint, pixeLoom and
the drafts weavers already own.
