import { expect, test } from '@playwright/test';
import { ready, status } from './helpers.js';

const CELL = 24; // touch-sized grid

test.beforeEach(async ({ page }) => {
  await ready(page);
});

test('the phone gets its own shell, not a squeezed desktop', async ({ page }) => {
  await expect(page.locator('.tabbar')).toBeVisible();
  await expect(page.locator('.panel.left')).toHaveCount(0);

  const tabs = await page.locator('.tab').allInnerTexts();
  expect(tabs.join(' ')).toContain('Fabric');
  expect(tabs.join(' ')).toContain('Weave it');
});

test('the page never scrolls sideways', async ({ page }) => {
  // The one bug a phone user notices immediately and cannot work around.
  for (const tab of ['Draft', 'Weaves', 'Cloth', 'Weave it']) {
    await page.getByRole('button', { name: new RegExp(tab) }).click();
    await page.waitForTimeout(400);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${tab} overflows sideways`).toBeLessThanOrEqual(0);
  }
});

test('tapping a cell edits the weave', async ({ page }) => {
  await page.getByRole('button', { name: /Draft/ }).click();
  await page.waitForTimeout(400);

  // Toggle is the default tool on touch, precisely so that a TAP does something.
  // With the pencil, tapping an already-raised cell does nothing at all, which
  // just reads as the app being broken.
  await expect(page.getByRole('button', { name: 'Toggle' })).toHaveClass(/active/);

  const box = await page.locator('.draft-editor canvas').boundingBox();
  await page.touchscreen.tap(box!.x + CELL * 1.5, box!.y + box!.height - CELL * 1.5);
  await page.waitForTimeout(400);

  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
});

test('every touch target is big enough to hit', async ({ page }) => {
  const tooSmall = await page.evaluate(() => {
    const bad: string[] = [];
    for (const el of document.querySelectorAll('button')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.height < 40) {
        bad.push(`${el.className || el.tagName}: ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
    }
    return bad;
  });
  expect(tooSmall, 'touch targets under 40px tall').toEqual([]);
});

test('the loom animates on a phone, with the phase explained', async ({ page }) => {
  await page.getByRole('button', { name: /Weave it/ }).click();
  await page.waitForTimeout(500);

  await page.getByRole('button', { name: /Play/ }).click();
  await page.waitForTimeout(2500);

  // The explanation must not be the thing that gets clipped off a small screen:
  // it is the whole point of the view.
  await expect(page.locator('.phase-desc')).toBeVisible();
  await expect(page.locator('.phase-desc')).toContainText(/Pick \d/);
});

test('the numbers stay visible whatever tab you are on', async ({ page }) => {
  await page.getByRole('button', { name: /Weaves/ }).click();
  await page.waitForTimeout(300);
  expect(await status(page)).toContain('gsm');
});
