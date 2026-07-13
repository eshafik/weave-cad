import type { Page } from '@playwright/test';

/** The status bar is the app's own summary of the cloth: a good thing to assert on. */
export async function status(page: Page): Promise<string> {
  return (await page.locator('.statusbar, .mobile-status').first().innerText()).replace(/\s+/g, ' ');
}

/**
 * Open a library category and pick a weave.
 *
 * Clicking an already-open category COLLAPSES it, which cost me a broken test run
 * once. Only open it if it is not already open.
 */
export async function pickWeave(page: Page, category: RegExp, weave: RegExp): Promise<void> {
  const entry = page.getByRole('button', { name: weave });
  if (!(await entry.isVisible().catch(() => false))) {
    await page.getByRole('button', { name: category }).click();
  }
  await entry.click();
  await page.waitForTimeout(300);
}

/** The draft grid's cell size differs on touch; both shells report it the same way. */
export async function draftCell(
  page: Page,
  end: number,
  pick: number,
  opts: { cell: number; shafts: number; picks: number },
): Promise<{ x: number; y: number }> {
  const box = await page.locator('.draft-editor canvas').boundingBox();
  if (!box) throw new Error('no draft canvas');

  const GAP = 8;
  const top = opts.shafts * opts.cell + GAP;
  return {
    x: box.x + end * opts.cell + opts.cell / 2,
    y: box.y + top + (opts.picks - 1 - pick) * opts.cell + opts.cell / 2,
  };
}

export async function ready(page: Page): Promise<void> {
  await page.goto('/');
  // The WebGL canvas needs a frame or two before it has drawn anything.
  await page.locator('.fabric-canvas, .draft-editor canvas').first().waitFor();
  await page.waitForTimeout(600);
}
