/**
 * Opening and saving projects.
 *
 * Every path in here -- a .twz from disk, a WIF from another program, a project
 * restored from IndexedDB -- ends in the same place: a validated document handed
 * to docStore().replace(). There is no route into the app that skips validation.
 */
import type { WeaveDocument } from '@textile/engine';
import { TWZ_EXTENSION, readWif, twzBlob, unpackTwz, writeWif } from '@textile/format';
import { download } from '@textile/export';
import { docStore } from '../store/doc.js';

export interface OpenResult {
  document: WeaveDocument;
  warnings: string[];
}

function stem(name: string): string {
  return name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'fabric';
}

export function saveTwz(document: WeaveDocument): void {
  download(twzBlob(document), `${stem(document.meta.name)}${TWZ_EXTENSION}`);
}

export function saveWif(document: WeaveDocument): void {
  const blob = new Blob([writeWif(document)], { type: 'text/plain' });
  download(blob, `${stem(document.meta.name)}.wif`);
}

/** Read whatever the user picked, working out what it is from the bytes. */
export async function openFile(file: File): Promise<OpenResult> {
  const buffer = new Uint8Array(await file.arrayBuffer());

  // A .twz is a zip: it starts with "PK". A WIF is text. Sniff the bytes rather
  // than trusting the extension -- people rename files.
  const isZip = buffer[0] === 0x50 && buffer[1] === 0x4b;

  if (isZip) {
    return { document: unpackTwz(buffer).document, warnings: [] };
  }

  const text = new TextDecoder().decode(buffer);
  const imported = readWif(text);
  return { document: imported.document, warnings: imported.warnings };
}

export function loadDocument(document: WeaveDocument): void {
  docStore().replace(document);
}
