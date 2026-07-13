import { expect, test } from '@playwright/test';
import { ready } from './helpers.js';

test.beforeEach(async ({ page }) => {
  await ready(page);
});

test('a yarn texture is decoded, sanitised, and rendered on the cloth', async ({ page }) => {
  const before = await page.locator('.fabric-canvas').screenshot();

  // A user picks a high-contrast striped image. Built in the page and handed to
  // the real file input, so the whole import path runs -- decode, re-encode,
  // store, upload, sample.
  await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const x = c.getContext('2d')!;
    for (let i = 0; i < 64; i++) {
      x.fillStyle = Math.floor(i / 4) % 2 ? '#fff' : '#000';
      x.fillRect(0, i, 64, 1);
    }
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
    const file = new File([blob!], 'stripes.png', { type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const input = document.querySelector<HTMLInputElement>('input[type=file][accept*="image/png"]')!;
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });

  // The scale control only appears once a texture is applied.
  await expect(page.getByText('Texture scale')).toBeVisible();

  // The whole point: the cloth actually looks different.
  await expect
    .poll(async () => Buffer.compare(before, await page.locator('.fabric-canvas').screenshot()) !== 0, {
      timeout: 4000,
    })
    .toBe(true);
});

test('a texture survives a save-and-reopen', async ({ page }) => {
  await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const x = c.getContext('2d')!;
    x.fillStyle = '#c0ffee';
    x.fillRect(0, 0, 32, 32);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer();
    dt.items.add(new File([blob!], 'tex.png', { type: 'image/png' }));
    const input = document.querySelector<HTMLInputElement>('input[type=file][accept*="image/png"]')!;
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByText('Texture scale')).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const file = await (await download).path();

  // Delete the texture, so a no-op reopen cannot pass. (Switching weaves would
  // NOT clear it -- the yarn setup rightly persists across structure changes --
  // so removing it is the honest reset.)
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.waitForTimeout(200);
  await expect(page.getByText('Texture scale')).toHaveCount(0);

  await page.setInputFiles('input[type=file][accept*=".twz"]', file!);
  await page.waitForTimeout(700);
  await expect(page.getByText('Texture scale')).toBeVisible();
});
