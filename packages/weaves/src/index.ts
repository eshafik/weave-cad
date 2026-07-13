import basic from '../packs/basic.json' with { type: 'json' };
import twills from '../packs/twills.json' with { type: 'json' };
import satins from '../packs/satins.json' with { type: 'json' };
import dobby from '../packs/dobby.json' with { type: 'json' };
import colour from '../packs/colour.json' with { type: 'json' };
import { loadPack } from './registry.js';

export * from './registry.js';

/**
 * The packs that ship with the product. They are loaded through exactly the same
 * validating path as a pack a user imports at runtime -- there is no privileged
 * back door, so a bug in the loader shows up on our own weaves first.
 */
export function loadBuiltinPacks(): void {
  for (const pack of [basic, twills, satins, dobby, colour]) {
    loadPack(pack);
  }
}
