import { type Fabric, defaultYarn } from '@textile/engine';
import { type WeaveEntry, loadBuiltinPacks } from '@textile/weaves';

/**
 * The yarn palette. Yarns are not weaves: a weave says how the threads cross,
 * a yarn says what the threads are. Keeping them separate is what makes the
 * colour-and-weave effects (houndstooth, log cabin) fall out on their own.
 */
export const YARNS = {
  ecru: defaultYarn('ecru', '#e8dcc3', 'Ecru'),
  indigo: defaultYarn('indigo', '#2b3f6b', 'Indigo'),
  crimson: defaultYarn('crimson', '#8e2436', 'Crimson'),
  charcoal: defaultYarn('charcoal', '#2a2a2e', 'Charcoal'),
  ivory: defaultYarn('ivory', '#f2ece0', 'Ivory'),
  olive: defaultYarn('olive', '#5c6b3c', 'Olive'),
  gold: defaultYarn('gold', '#c9a227', 'Gold'),
};

loadBuiltinPacks();

/**
 * A library entry is a weave plus a SUGGESTED cloth to show it in. The suggestion
 * is not part of the weave -- a 3/1 twill is a 3/1 twill whatever yarn you set it
 * with -- but showing a satin at 40 EPI in string would teach the wrong lesson.
 */
export function fabricFrom(entry: WeaveEntry): Fabric {
  const s = entry.suggest ?? {};
  return {
    weave: entry.spec,
    warp: { repeat: { yarns: s.warp ?? ['ecru'] }, epi: s.epi ?? 100 },
    weft: { repeat: { yarns: s.weft ?? ['indigo'] }, ppi: s.ppi ?? 96 },
    yarns: { ...YARNS },
    ground: { color: '#1a1a1d', alpha: 0 },
  };
}
