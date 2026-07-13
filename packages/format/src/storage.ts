/**
 * Local project storage: IndexedDB.
 *
 * The whole product works with no backend, so this IS the filesystem. Two
 * things follow, and both matter more than they sound:
 *
 *   - AUTOSAVE is not a nicety. There is no server copy. A crashed tab with no
 *     autosave is a student's afternoon gone.
 *   - Projects are stored as PACKED .twz BYTES, not as live objects. So the
 *     thing we restore from IndexedDB has gone through exactly the same pack /
 *     unpack / validate path as a file from disk. If that path has a bug, it
 *     shows up on every reload instead of hiding until someone shares a file.
 */
import type { WeaveDocument } from '@textile/engine';
import { type IDBPDatabase, openDB } from 'idb';
import { packTwz, unpackTwz } from './twz.js';

const DB_NAME = 'textile-weave-cad';
const DB_VERSION = 1;
const PROJECTS = 'projects';

export interface ProjectRecord {
  id: string;
  name: string;
  modified: string;
  /** The packed .twz. */
  bytes: Uint8Array;
  thumbnail?: Uint8Array;
}

export interface ProjectSummary {
  id: string;
  name: string;
  modified: string;
  thumbnail?: Uint8Array;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  dbPromise ??= openDB(DB_NAME, DB_VERSION, {
    upgrade(database) {
      const store = database.createObjectStore(PROJECTS, { keyPath: 'id' });
      store.createIndex('modified', 'modified');
    },
  });
  return dbPromise;
}

export async function saveProject(
  document: WeaveDocument,
  thumbnail?: Uint8Array,
): Promise<void> {
  const record: ProjectRecord = {
    id: document.id,
    name: document.meta.name,
    modified: document.meta.modified,
    bytes: packTwz(document, thumbnail),
    ...(thumbnail ? { thumbnail } : {}),
  };
  const database = await db();
  await database.put(PROJECTS, record);
}

export async function loadProject(id: string): Promise<WeaveDocument | null> {
  const database = await db();
  const record: ProjectRecord | undefined = await database.get(PROJECTS, id);
  if (!record) return null;

  // Through the same validating path as a file from disk. No shortcuts.
  return unpackTwz(record.bytes).document;
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const database = await db();
  const records: ProjectRecord[] = await database.getAll(PROJECTS);
  return records
    .map(({ id, name, modified, thumbnail }) => ({
      id,
      name,
      modified,
      ...(thumbnail ? { thumbnail } : {}),
    }))
    .sort((a, b) => b.modified.localeCompare(a.modified));
}

export async function deleteProject(id: string): Promise<void> {
  const database = await db();
  await database.delete(PROJECTS, id);
}

/**
 * Debounced autosave. Saving on every keystroke would thrash IndexedDB; saving
 * only on a timer loses the last few seconds. A short debounce with a hard
 * ceiling gives both: quiet while you work, never more than a couple of seconds
 * of work at risk.
 */
export class Autosave {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastSave = 0;

  constructor(
    private readonly delayMs = 800,
    private readonly maxDelayMs = 4000,
  ) {}

  schedule(document: WeaveDocument, thumbnail?: () => Uint8Array | undefined): void {
    if (this.timer) clearTimeout(this.timer);

    const overdue = Date.now() - this.lastSave > this.maxDelayMs;
    const delay = overdue ? 0 : this.delayMs;

    this.timer = setTimeout(() => {
      this.timer = null;
      this.lastSave = Date.now();
      void saveProject(document, thumbnail?.()).catch((err) => {
        // Autosave failing silently is the worst possible outcome: the user
        // believes their work is safe. Surface it.
        console.error('Autosave failed', err);
      });
    }, delay);
  }

  async flush(document: WeaveDocument): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await saveProject(document);
  }
}
