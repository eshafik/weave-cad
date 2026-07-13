import { expect, test } from '@playwright/test';
import { pickWeave, ready, status } from './helpers.js';

test.beforeEach(async ({ page }) => {
  await ready(page);
});

test('a project saves and reopens exactly', async ({ page }) => {
  await pickWeave(page, /Satins/, /8-end satin/);
  const original = await status(page);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const file = await (await download).path();
  expect(file).toBeTruthy();

  // Change to something completely different, so a no-op reload cannot pass.
  await pickWeave(page, /Basic weaves/, /Plain weave/);
  expect(await status(page)).not.toBe(original);

  await page.setInputFiles('input[type=file]', file!);
  await page.waitForTimeout(700);
  expect(await status(page)).toBe(original);
});

test('a WIF round-trips without changing the cloth, the loom, or the sett', async ({ page }) => {
  await pickWeave(page, /Satins/, /8-end satin/);
  const original = await status(page);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'WIF', exact: true }).click();
  const file = await (await download).path();

  await pickWeave(page, /Basic weaves/, /Plain weave/);
  await page.setInputFiles('input[type=file]', file!);
  await page.waitForTimeout(700);

  // Shafts, floats AND gsm. The gsm is the one that matters: it depends on the
  // sett, and writing the WIF spacing as a rounded integer used to bring 150 EPI
  // back as 144 -- drifting a little further on every open and save.
  const back = await status(page);
  expect(back).toContain('8 shafts');
  expect(back).toContain('max float warp 7 / weft 1');
  expect(gsm(back)).toBe(gsm(original));
});

test('a corrupt file is refused with a readable message, not a blank screen', async ({ page }) => {
  await page.setInputFiles('input[type=file]', {
    name: 'broken.twz',
    mimeType: 'application/zip',
    buffer: Buffer.from('this is not a zip'),
  });
  await page.waitForTimeout(500);

  await expect(page.locator('.toast')).toBeVisible();
  await expect(page.locator('.toast')).toContainText(/not a readable project|not a WIF/i);
});

test('work autosaves to the browser', async ({ page }) => {
  await pickWeave(page, /Twills/, /Herringbone/);
  await expect(page.locator('.autosave')).toHaveText('saved', { timeout: 5000 });

  await page.getByRole('button', { name: 'Projects' }).click();
  await expect(page.locator('.project b').first()).toContainText('Herringbone');
});

function gsm(s: string): string {
  return s.match(/(\d+) gsm/)?.[1] ?? '';
}
