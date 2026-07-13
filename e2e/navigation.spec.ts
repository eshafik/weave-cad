import { type Page, expect, test } from '@playwright/test';
import { pickWeave, ready } from './helpers.js';

test.beforeEach(async ({ page }) => {
  await ready(page);
});

const zoom = (page: Page) =>
  page.locator('.zoom-readout').innerText().then((t) => Number.parseFloat(t));

test('fit frames one fabric repeat, not one weave repeat', async ({ page }) => {
  // Houndstooth: a 4×4 weave whose FABRIC repeat is 8×8. Fitting the weave repeat
  // would frame half a tooth, which is exactly the sort of thing that makes a
  // designer stop trusting the tool.
  await pickWeave(page, /Colour & weave/, /Houndstooth/);

  await page.getByRole('button', { name: 'Fit repeat' }).click();
  await page.waitForTimeout(300);
  const fitted = await zoom(page);

  // Now compare against a weave with the same 4×4 structure but no colour repeat:
  // its fabric repeat is only 4×4, so fitting it must zoom in FURTHER.
  await pickWeave(page, /Twills/, /2\/2 twill/);
  await page.getByRole('button', { name: 'Fit repeat' }).click();
  await page.waitForTimeout(300);

  expect(await zoom(page)).toBeGreaterThan(fitted);
});

test('zoom in and out, and the readout follows', async ({ page }) => {
  const start = await zoom(page);

  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(200);
  expect(await zoom(page)).toBeGreaterThan(start);

  await page.getByRole('button', { name: 'Zoom out' }).click();
  await page.waitForTimeout(200);
  expect(await zoom(page)).toBeCloseTo(start, 0);
});

test('⌘0 fits, as it does in every design tool', async ({ page }) => {
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(200);
  const zoomed = await zoom(page);

  await page.keyboard.press('ControlOrMeta+0');
  await page.waitForTimeout(300);
  expect(await zoom(page)).not.toBeCloseTo(zoomed, 0);
});

test('the grid and the repeat guides can be turned on', async ({ page }) => {
  const grid = page.getByRole('button', { name: 'Grid' });
  const guides = page.getByRole('button', { name: 'Guides' });

  await expect(grid).toHaveAttribute('aria-pressed', 'false');
  await grid.click();
  await expect(grid).toHaveAttribute('aria-pressed', 'true');

  await guides.click();
  await expect(guides).toHaveAttribute('aria-pressed', 'true');

  // They are drawn in the shader, so the only proof they did anything is that the
  // canvas still renders and nothing threw.
  await expect(page.locator('.fabric-canvas')).toBeVisible();
});

test('zoom to selection frames the SELECTION, not the repeat', async ({ page }) => {
  // This one was a stub: the command existed and quietly called fitToRepeat, so it
  // looked like a working feature and was not one.
  // With nothing selected there is nothing to frame, so the button is off.
  await expect(page.getByRole('button', { name: 'Fit selection' })).toBeDisabled();

  // Select a 2x2 corner of the 4x4 twill.
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  const box = (await page.locator('.draft-editor canvas').boundingBox())!;
  const cell = (e: number, p: number) => ({
    x: box.x + e * 14 + 7,
    y: box.y + 4 * 14 + 8 + (3 - p) * 14 + 7,
  });
  const a = cell(0, 0);
  const b = cell(1, 1);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();

  await page.getByRole('button', { name: 'Fit repeat' }).click();
  await page.waitForTimeout(300);
  const wholeRepeat = await zoom(page);

  await page.getByRole('button', { name: 'Fit selection' }).click();
  await page.waitForTimeout(300);
  const justSelection = await zoom(page);

  // A 2x2 selection is a quarter of a 4x4 repeat, so framing it must zoom IN --
  // roughly double. If this equals the repeat zoom, the stub is back.
  expect(justSelection).toBeGreaterThan(wholeRepeat * 1.5);
});

test('the toolbar does not overflow: every tool stays reachable', async ({ page }) => {
  // Adding the view controls to the toolbar once pushed Eraser off the edge, so
  // the tools were only reachable by scrolling a bar nobody would think to scroll.
  const overflow = await page.locator('.topbar').evaluate(
    (el) => el.scrollWidth - el.clientWidth,
  );
  expect(overflow, 'the toolbar is scrolling horizontally').toBeLessThanOrEqual(0);

  for (const tool of ['Select', 'Pencil', 'Eraser', 'Toggle', 'Fill']) {
    await expect(page.getByRole('button', { name: tool, exact: true })).toBeInViewport();
  }
});
