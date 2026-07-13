import { expect, test } from '@playwright/test';
import { ready } from './helpers.js';

test.beforeEach(async ({ page }) => {
  await ready(page);
});

test('the loom walks shed → insert → beat → close, and names each phase', async ({ page }) => {
  await page.getByRole('button', { name: 'Weaving mode' }).click();

  const phases = ['Weft insertion', 'Beat-up', 'Shed closing', 'Shed forming'];
  for (const phase of phases) {
    await page.getByTitle('Next phase').click();
    await page.waitForTimeout(200);
    await expect(page.locator('.step.on')).toHaveText(phase);
  }

  // The explanation is the whole educational payload; it must be on screen.
  await expect(page.locator('.phase-desc')).toContainText('lift plan');
});

test('stepping back is frame-exact', async ({ page }) => {
  await page.getByRole('button', { name: 'Weaving mode' }).click();
  await page.getByTitle('Next pick').click();
  await page.getByTitle('Next pick').click();
  await page.waitForTimeout(200);

  const before = await page.locator('.phase-desc').innerText();
  await page.getByTitle('Next pick').click();
  await page.getByTitle('Previous pick').click();
  await page.waitForTimeout(300);

  expect(await page.locator('.phase-desc').innerText()).toBe(before);
});

test('playing advances the cloth pick by pick', async ({ page }) => {
  await page.getByRole('button', { name: 'Weaving mode' }).click();
  await page.getByRole('button', { name: /Play/ }).click();
  await page.waitForTimeout(3000);

  // Picks are 1-indexed in the readout; after ~3 seconds we are past the first.
  await expect(page.locator('.phase-desc')).toContainText(/Pick [2-9]/);
});

test('the loom cannot be stepped back before the first pick', async ({ page }) => {
  await page.getByRole('button', { name: 'Weaving mode' }).click();
  for (let i = 0; i < 3; i++) await page.getByTitle('Previous pick').click();
  await page.waitForTimeout(200);

  await expect(page.locator('.phase-desc')).toContainText('Pick 1');
});
