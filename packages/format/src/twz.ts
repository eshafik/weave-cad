/**
 * The .twz project file: a zip holding
 *
 *   document.json    the canonical WeaveDocument
 *   thumbnail.png    a preview, so the project browser need not render every file
 *   assets/*         yarn textures, later
 *
 * A zip rather than bare JSON because assets are coming, and retrofitting a
 * container onto a shipped format is far more painful than starting with one.
 */
import type { WeaveDocument } from '@textile/engine';
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { InvalidDocumentError, LIMITS, validateDocument } from './schema.js';
import { migrate } from './migrations.js';

export const TWZ_EXTENSION = '.twz';
const DOCUMENT_ENTRY = 'document.json';
const THUMBNAIL_ENTRY = 'thumbnail.png';

export interface TwzContents {
  document: WeaveDocument;
  thumbnail?: Uint8Array;
}

export function packTwz(document: WeaveDocument, thumbnail?: Uint8Array): Uint8Array {
  const files: Record<string, Uint8Array> = {
    [DOCUMENT_ENTRY]: strToU8(JSON.stringify(document, null, 2)),
  };
  if (thumbnail) files[THUMBNAIL_ENTRY] = thumbnail;

  return zipSync(files, { level: 6 });
}

export function unpackTwz(bytes: Uint8Array): TwzContents {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new InvalidDocumentError('This file is not a readable project (the archive is corrupt).');
  }

  const raw = files[DOCUMENT_ENTRY];
  if (!raw) {
    throw new InvalidDocumentError('This archive contains no project document.');
  }

  // Zip-bomb guard. fflate has already decompressed by this point, but the cap
  // still stops us handing a 500 MB string to JSON.parse and freezing the tab.
  if (raw.length > LIMITS.maxJsonBytes) {
    throw new InvalidDocumentError(
      `This project is ${(raw.length / 1e6).toFixed(0)} MB, which is too large to open safely.`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(raw));
  } catch {
    throw new InvalidDocumentError('The project document inside this file is not valid JSON.');
  }

  // Migrate FIRST, then validate: an old file is valid for its own version, and
  // validating it against today's schema before upgrading it would reject files
  // we are perfectly able to read.
  const upgraded = migrate(parsed);
  const document = validateDocument(upgraded) as unknown as WeaveDocument;

  const thumbnail = files[THUMBNAIL_ENTRY];
  return thumbnail ? { document, thumbnail } : { document };
}

export function twzBlob(document: WeaveDocument, thumbnail?: Uint8Array): Blob {
  const bytes = packTwz(document, thumbnail);
  return new Blob([bytes as BlobPart], { type: 'application/zip' });
}
