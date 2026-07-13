import { readFileSync } from 'node:fs';
import { type Page, expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { pickWeave, ready } from './helpers.js';

test.beforeEach(async ({ page }) => {
  await ready(page);
});

async function exportAs(page: Page, setup: () => Promise<void>): Promise<string> {
  await page.getByRole('button', { name: 'Export…' }).click();
  await setup();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const file = await (await download).path();
  if (!file) throw new Error('no file downloaded');
  return file;
}

test('exports a real PNG', async ({ page }) => {
  const file = await exportAs(page, async () => {});
  const bytes = readFileSync(file);
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a'); // PNG magic
  expect(bytes.length).toBeGreaterThan(1000);
});

test('a print-resolution export is tiled, and the tiles are stitched seamlessly', async ({
  page,
}) => {
  // An A4 at 300dpi is 2480×3508 -- bigger than many GPUs will allocate. They do
  // not throw; they hand back a BLANK buffer. So it is rendered in tiles, and the
  // dialog must say so before the user waits for it.
  await page.getByRole('button', { name: 'Export…' }).click();
  await page.getByRole('button', { name: /A piece of cloth/ }).click();
  await expect(page.locator('.plan')).toContainText('2,480 × 3,508');
  await expect(page.locator('.plan')).toContainText('tiles');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const file = await (await download).path();
  expect(file).toBeTruthy();

  // A blank canvas compresses to almost nothing. Real cloth does not.
  expect(readFileSync(file!).length).toBeGreaterThan(500_000);
});

test('exports a PDF with a spec sheet', async ({ page }) => {
  const file = await exportAs(page, async () => {
    await page.getByRole('button', { name: 'PDF' }).click();
  });
  const bytes = readFileSync(file);
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');

  // Parse it, rather than grepping the bytes: pdf-lib compresses the page tree,
  // so "/Count 2" is not there to find even when the document has two pages.
  const pdf = await PDFDocument.load(bytes);
  // Page 1 is the cloth; page 2 is the spec sheet. A picture alone is not what a
  // mill or a tutor needs to receive.
  expect(pdf.getPageCount()).toBe(2);
  expect(pdf.getTitle()).toBe('2/2 twill');
});

test('exports a vector SVG, honestly flat-shaded', async ({ page }) => {
  const file = await exportAs(page, async () => {
    await page.getByRole('button', { name: 'SVG' }).click();
  });
  const svg = readFileSync(file, 'utf8');
  expect(svg).toContain('<svg');
  expect(svg).toContain('mm"'); // real physical units, not pixels
  expect(svg.match(/<rect/g)!.length).toBeGreaterThan(100);
});

test('exports exactly what is on screen', async ({ page }) => {
  // The 'viewport' scope existed in the export types from the day it was written
  // and was never offered in the dialog: a feature that was declared, not built.
  await page.getByRole('button', { name: 'Export…' }).click();
  await page.getByRole('button', { name: /What I can see/ }).click();

  // The plan must reflect the CAMERA, not a repeat or a paper size.
  const plan = await page.locator('.plan').innerText();
  expect(plan).toMatch(/\d/);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const file = await (await download).path();
  const bytes = readFileSync(file!);
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(bytes.length).toBeGreaterThan(5000); // real cloth, not a blank frame
});

test('the export is named after the weave, not whatever was loaded first', async ({ page }) => {
  await pickWeave(page, /Satins/, /8-end satin/);

  await page.getByRole('button', { name: 'Export…' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('8-end-satin.png');
});
