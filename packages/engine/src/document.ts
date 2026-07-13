/**
 * The document is the file. Everything a project contains lives here.
 *
 * Hard constraints, all load-bearing:
 *   - plain JSON: no classes, no Date, no Map, no cycles, no typed arrays.
 *   - every mutation goes through a command (see the studio's doc store), so
 *     undo/redo and, later, collaboration and version history come for free.
 *
 * The weave is stored as a WeaveSpec, not a matrix. A twill stays a twill --
 * parametric and re-editable -- until the user hand-edits a single intersection,
 * at which point it BAKES to an explicit matrix. That transition is one-way and
 * the UI has to be honest about it.
 */
import type { WeaveSpec } from './weave/generators.js';
import type { Fabric } from './fabric/fabric.js';

export const SCHEMA_VERSION = 1;

export interface WeaveDocument {
  schemaVersion: number;
  id: string;
  meta: {
    name: string;
    author?: string;
    created: string; // ISO 8601
    modified: string;
  };
  fabric: Fabric;
}

/** True once the weave has been hand-edited and is no longer parametric. */
export function isBaked(spec: WeaveSpec): boolean {
  return spec.kind === 'matrix';
}
