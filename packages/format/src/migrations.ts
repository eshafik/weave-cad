/**
 * Schema migrations.
 *
 * The promise here is simple and absolute: a file saved by any version of this
 * app opens in every later version. Nobody's work becomes unreadable because we
 * changed our minds about a field name.
 *
 * Each migration takes the document one version forward. They run in sequence,
 * so a v1 file opening in a v5 app runs four small, individually-tested steps
 * rather than one giant "handle everything" branch.
 */
import { SCHEMA_VERSION } from '@textile/engine';

type AnyDoc = Record<string, unknown>;

export interface Migration {
  from: number;
  to: number;
  describe: string;
  migrate(doc: AnyDoc): AnyDoc;
}

/**
 * When you add a migration, add a FIXTURE FILE for the old version too. A
 * migration nobody has run against a real old file is a guess.
 */
export const MIGRATIONS: Migration[] = [
  // Example of the shape this takes. Nothing to migrate yet -- v1 is current.
  //
  // {
  //   from: 1,
  //   to: 2,
  //   describe: 'yarns gained a `flatten` ratio; default it for old files',
  //   migrate(doc) {
  //     for (const yarn of Object.values(doc.fabric.yarns)) yarn.flatten ??= 1.3;
  //     return doc;
  //   },
  // },
];

export class UnsupportedVersionError extends Error {}

export function migrate(input: unknown): AnyDoc {
  if (typeof input !== 'object' || input === null) {
    throw new UnsupportedVersionError('This file is not a project.');
  }
  let doc = input as AnyDoc;
  let version = typeof doc['schemaVersion'] === 'number' ? (doc['schemaVersion'] as number) : 0;

  if (version < 1) {
    throw new UnsupportedVersionError('This file has no schema version and cannot be read.');
  }
  if (version > SCHEMA_VERSION) {
    // Forward compatibility is not something we can fake. Say so plainly rather
    // than opening it and silently mangling fields we do not understand.
    throw new UnsupportedVersionError(
      `This project was saved by a newer version of the app (format ${version}, ` +
        `this version reads ${SCHEMA_VERSION}). Update to open it.`,
    );
  }

  while (version < SCHEMA_VERSION) {
    const step = MIGRATIONS.find((m) => m.from === version);
    if (!step) {
      throw new UnsupportedVersionError(
        `No way to upgrade this project from format ${version} to ${SCHEMA_VERSION}.`,
      );
    }
    doc = step.migrate(doc);
    doc['schemaVersion'] = step.to;
    version = step.to;
  }

  return doc;
}
