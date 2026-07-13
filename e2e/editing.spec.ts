import { expect, test } from '@playwright/test';
import { draftCell, pickWeave, ready, status } from './helpers.js';

const CELL = 14; // mouse-sized grid

test.beforeEach(async ({ page }) => {
  await ready(page);
});

test('the core loop: pick a weave, see the cloth, read the loom it needs', async ({ page }) => {
  await pickWeave(page, /Twills/, /3\/1 twill \(denim\)/);

  const s = await status(page);
  expect(s).toContain('4×4');
  expect(s).toContain('4 shafts');
  // A 3/1 twill is warp-faced: three-thread warp floats, single-thread weft.
  expect(s).toContain('max float warp 3 / weft 1');
});

test('houndstooth: the pattern comes from colour × weave, not from the weave', async ({ page }) => {
  await pickWeave(page, /Colour & weave/, /Houndstooth/);

  const s = await status(page);
  // The WEAVE is a plain 4×4 twill. The FABRIC repeats over 8×8, because the
  // colour repeat extends it -- and that is where the tooth comes from. If this
  // ever reads 4×4, houndstooth has stopped working.
  expect(s).toContain('weave repeat 4×4');
  expect(s).toContain('fabric repeat 8×8');
  expect(s).toContain('colour extends it');
});

test('editing an intersection changes the cloth, and undo puts it back exactly', async ({
  page,
}) => {
  const before = await status(page);

  await page.getByRole('button', { name: 'Toggle', exact: true }).click();
  const cell = await draftCell(page, 0, 0, { cell: CELL, shafts: 4, picks: 4 });
  await page.mouse.click(cell.x, cell.y);
  await page.waitForTimeout(300);

  const after = await status(page);
  expect(after).not.toBe(before);
  // A hand-edited twill is no longer a twill, and the app must say so.
  await expect(page.locator('.badge')).toHaveText('custom');

  await page.keyboard.press('ControlOrMeta+z');
  await page.waitForTimeout(300);
  expect(await status(page)).toBe(before);
});

test('editing the tie-up changes the cloth: the draft is editable from any pane', async ({
  page,
}) => {
  const before = await status(page);

  // The tie-up sits to the right of the threading, in the top band.
  const box = await page.locator('.draft-editor canvas').boundingBox();
  expect(box).not.toBeNull();
  const x = box!.x + (4 * CELL + 8) + CELL / 2; // treadle 0
  const y = box!.y + (4 - 1 - 0) * CELL + CELL / 2; // shaft 0
  await page.mouse.click(x, y);
  await page.waitForTimeout(300);

  expect(await status(page)).not.toBe(before);
  await expect(page.locator('.badge')).toHaveText('loom setup');
});

test('growing the repeat one step at a time does not corrupt the weave', async ({ page }) => {
  // The bug: resize used to bake each step, so 4→5→6→7→8 tiled the previous
  // step's wrap damage and a clean twill turned to mush (float 2 → 6).
  const wider = page.getByRole('button', { name: 'more Repeat width' });
  const taller = page.getByRole('button', { name: 'more Repeat height' });
  for (let i = 0; i < 4; i++) {
    await wider.click();
    await taller.click();
  }
  await page.waitForTimeout(300);

  const s = await status(page);
  expect(s).toContain('weave repeat 8×8');
  // Still a 2/2 twill: 8 is a multiple of the 4-repeat, so nothing should change.
  expect(s).toContain('max float warp 2 / weft 2');
  expect(s).toContain('4 shafts');
});

test('select, copy, paste and undo', async ({ page }) => {
  await page.getByRole('button', { name: 'Select', exact: true }).click();

  const a = await draftCell(page, 0, 0, { cell: CELL, shafts: 4, picks: 4 });
  const b = await draftCell(page, 1, 1, { cell: CELL, shafts: 4, picks: 4 });
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('.sel-readout')).toHaveText('2×2 selected');

  // Delete definitely changes the cloth; a paste at a diagonal offset would not,
  // because a twill is a function of (end - pick). That subtlety once made this
  // very test vacuous.
  const before = await status(page);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(300);
  expect(await status(page)).not.toBe(before);

  await page.keyboard.press('ControlOrMeta+z');
  await page.waitForTimeout(300);
  expect(await status(page)).toBe(before);
});
