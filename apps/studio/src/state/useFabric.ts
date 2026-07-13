/**
 * Everything the UI derives from the document, in one place.
 *
 * Both shells -- desktop and mobile -- call this. If each computed its own
 * metrics they would drift, and a student would see one GSM on their phone and
 * another on the classroom projector.
 */
import { useMemo } from 'react';
import {
  type Yarn,
  analyseDraft,
  analyseFabric,
  compile,
  draftOf,
  fabricRepeat,
  spacingMm,
} from '@textile/engine';
import { widthOf } from '@textile/render';
import { useDoc } from '../store/doc.js';

export function useFabric() {
  const doc = useDoc();
  const fabric = doc.fabric;

  const weave = useMemo(() => compile(fabric.weave), [fabric.weave]);
  const repeat = useMemo(() => fabricRepeat(weave, fabric), [weave, fabric]);
  const draft = useMemo(() => analyseDraft(weave), [weave]);
  // What the panes SHOW: the loom setup the user authored, if they authored one.
  const shownDraft = useMemo(() => draftOf(fabric.weave, weave), [fabric.weave, weave]);

  const yarns = Object.values(fabric.yarns);
  const warpYarn: Yarn =
    fabric.yarns[fabric.warp.repeat.yarns[0] ?? ''] ?? yarns[0] ?? fallbackYarn();
  const weftYarn: Yarn =
    fabric.yarns[fabric.weft.repeat.yarns[0] ?? ''] ?? warpYarn;

  const analysis = useMemo(
    () => analyseFabric(fabric, weave, warpYarn, weftYarn),
    [fabric, weave, warpYarn, weftYarn],
  );

  const packing = widthOf(warpYarn) / spacingMm(fabric.warp.epi);

  return {
    doc,
    fabric,
    weave,
    repeat,
    draft,
    shownDraft,
    warpYarn,
    weftYarn,
    analysis,
    packing,
    kind: fabric.weave.kind,
  };
}

function fallbackYarn(): Yarn {
  return {
    id: 'fallback',
    name: 'Yarn',
    color: '#c8c0b0',
    count: { system: 'Ne', value: 30 },
    material: 'cotton',
    twist: { direction: 'Z', tpi: 18 },
    opacity: 1,
    sheen: 0.35,
    roughness: 0.55,
    flatten: 1.3,
  };
}
