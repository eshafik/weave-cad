# Contributing to Technurah Weave CAD

Thank you for helping — a fix, a weave, a translation, or a whole feature are all welcome.
This is the short version; the [README](README.md#contributing) has the full picture,
including a list of **contribution scopes** if you're looking for something to work on.

## Setup

```bash
pnpm install     # requires Node 20+ and pnpm 9+
pnpm dev         # http://localhost:5173
```

## Before you open a pull request

Run all four checks — CI runs them too, and all must pass:

```bash
pnpm lint        # includes the architecture boundary rules
pnpm typecheck
pnpm test        # unit + property tests
pnpm e2e         # end-to-end + accessibility
```

## The five things reviewers look for

1. **Tests ship with the change.** A fix has a test that fails without it; a feature has
   tests for its behaviour.
2. **The layering holds.** `packages/engine` stays pure — no DOM, no React, no rendering.
   If lint blocks an import, that is the design (see `docs/ARCHITECTURE.md` §1), not a bug.
3. **Domain claims are honest.** This is a teaching tool. Don't guess a weave or a formula
   and present it as fact — cite a source, or flag it `verified: false`. A plausibly-wrong
   weave is worse than a missing one.
4. **Comments explain *why*, not *what*.** Match the tone of the code around you.
5. **PRs are small and focused.** Describe what changed and why; add a screenshot for
   anything visual.

## Reporting issues

Open a GitHub issue. For bugs, include the weave and settings, what you expected, and what
happened (a screenshot of the fabric or draft view is ideal). For ideas, describe the
weaving use-case.

## Domain help especially wanted

If you are a weaver rather than a programmer, you can still help enormously: verifying the
generated weaves, supplying correct matrices for the dobby structures we won't guess at
(honeycomb, huckaback, Bedford cord, piqué), or sanity-checking the fabric maths. Open an
issue — no code required.

## Code of conduct

Be kind and constructive. Assume good faith. We're all here to make a better tool for
weavers and learners.
