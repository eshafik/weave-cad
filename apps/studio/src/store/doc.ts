/**
 * The document store.
 *
 * Not Zustand. A CAD document needs undo/redo over structures that can reach
 * megabytes, and snapshotting the whole document on every pencil stroke would
 * eat memory alive. So every mutation runs through immer, which hands back the
 * PATCHES and the INVERSE PATCHES describing exactly what changed. Undo is then
 * "apply the inverse patches", which costs bytes rather than megabytes.
 *
 * The same patch stream is the seam for collaboration and version history: the
 * document is already a plain JSON tree, so swapping this store for a Yjs doc
 * later is a change to this one file.
 */
import { type Patch, applyPatches, enablePatches, produceWithPatches } from 'immer';
import { useSyncExternalStore } from 'react';
import type { WeaveDocument } from '@textile/engine';

enablePatches();

export interface Command {
  /** Shown in the undo menu: "Undo pencil". */
  label: string;
  apply(draft: WeaveDocument): void;
  /**
   * Consecutive commands with the same key merge into one undo entry, so a
   * pencil DRAG is one undo, not four hundred.
   */
  coalesceKey?: string;
}

interface HistoryEntry {
  label: string;
  coalesceKey: string | undefined;
  patches: Patch[];
  inverse: Patch[];
}

const MAX_HISTORY = 500;

class DocStore {
  private doc: WeaveDocument;
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private listeners = new Set<() => void>();

  constructor(initial: WeaveDocument) {
    this.doc = initial;
  }

  getDoc = (): WeaveDocument => this.doc;
  canUndo = (): boolean => this.undoStack.length > 0;
  canRedo = (): boolean => this.redoStack.length > 0;
  undoLabel = (): string | null => this.undoStack.at(-1)?.label ?? null;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  dispatch(cmd: Command): void {
    const [next, patches, inverse] = produceWithPatches(this.doc, (draft) => {
      cmd.apply(draft);
      draft.meta.modified = new Date().toISOString();
    });
    if (patches.length === 0) return; // a no-op must not pollute the history

    this.doc = next;
    this.redoStack = []; // a new edit forks the timeline

    const prev = this.undoStack.at(-1);
    if (cmd.coalesceKey && prev && prev.coalesceKey === cmd.coalesceKey) {
      // Merge into the previous entry. The inverse patches must go on the FRONT:
      // undoing a merged run has to unwind it in reverse order.
      prev.patches.push(...patches);
      prev.inverse.unshift(...inverse);
    } else {
      this.undoStack.push({
        label: cmd.label,
        coalesceKey: cmd.coalesceKey,
        patches: [...patches],
        inverse: [...inverse],
      });
      if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    }
    this.emit();
  }

  /**
   * Load a different document: opening a file, or a project from storage.
   *
   * The history is DISCARDED, not merged. Undoing across an "open" back into the
   * previous project would be incoherent -- the user would watch their new file
   * turn into their old one, one patch at a time.
   */
  replace(doc: WeaveDocument): void {
    this.doc = doc;
    this.undoStack = [];
    this.redoStack = [];
    this.emit();
  }

  /**
   * Ends a coalescing run. Call on pointer-up, so the next stroke starts a new
   * undo entry rather than merging into the last one.
   */
  breakCoalescing(): void {
    const prev = this.undoStack.at(-1);
    if (prev) prev.coalesceKey = undefined;
  }

  undo(): void {
    const entry = this.undoStack.pop();
    if (!entry) return;
    this.doc = applyPatches(this.doc, entry.inverse);
    this.redoStack.push(entry);
    this.emit();
  }

  redo(): void {
    const entry = this.redoStack.pop();
    if (!entry) return;
    this.doc = applyPatches(this.doc, entry.patches);
    this.undoStack.push(entry);
    this.emit();
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }
}

let store: DocStore;

export function initDocStore(initial: WeaveDocument): void {
  store = new DocStore(initial);
}

export function dispatch(cmd: Command): void {
  store.dispatch(cmd);
}

export function docStore(): DocStore {
  return store;
}

export function useDoc(): WeaveDocument {
  return useSyncExternalStore(store.subscribe, store.getDoc);
}

/** Re-renders only when undo/redo availability actually flips. */
export function useHistory(): { canUndo: boolean; canRedo: boolean; undoLabel: string | null } {
  const canUndo = useSyncExternalStore(store.subscribe, store.canUndo);
  const canRedo = useSyncExternalStore(store.subscribe, store.canRedo);
  const undoLabel = useSyncExternalStore(store.subscribe, store.undoLabel);
  return { canUndo, canRedo, undoLabel };
}
