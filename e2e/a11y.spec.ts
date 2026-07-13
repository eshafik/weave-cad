import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { ready } from './helpers.js';

/**
 * Accessibility.
 *
 * A canvas is an accessibility black hole by default: a screen reader sees one
 * empty box where the entire product is. So the checks here are of two kinds --
 * an automated axe scan for the ordinary chrome, and explicit tests for the
 * things axe CANNOT see, which are the ones that actually matter here: can you
 * edit a weave without a mouse, and does anything tell you what you just did.
 */

test.beforeEach(async ({ page }) => {
  await ready(page);
});

test('no automatically-detectable accessibility violations', async ({ page }) => {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  // Print them properly: "expected 0 to be 3" tells a future reader nothing.
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.length} node(s)\n    ${v.nodes[0]?.html}`,
  );
  expect(summary, summary.join('\n')).toEqual([]);
});

test('the weave can be edited with the keyboard alone', async ({ page }) => {
  // This is the one that matters. Without it, the whole product is unusable to
  // anyone who cannot use a pointer -- and no automated scan would ever say so.
  const canvas = page.locator('.draft-editor canvas');
  await canvas.focus();

  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);

  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await expect(page.locator('.badge')).toHaveText('custom');
});

test('the grid announces what the cursor is on', async ({ page }) => {
  const canvas = page.locator('.draft-editor canvas');
  await canvas.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);

  // A screen reader user needs to know what is under the cursor before deciding
  // whether to toggle it.
  const live = page.locator('[aria-live="polite"]');
  await expect(live).toContainText(/End \d+, pick \d+: (warp|weft) up/);
});

test('the draft grid tells assistive tech what it is', async ({ page }) => {
  const canvas = page.locator('.draft-editor canvas');
  await expect(canvas).toHaveAttribute('role', 'grid');
  await expect(canvas).toHaveAttribute('aria-label', /ends by .* picks/);
});

test('the canvas is reachable by keyboard', async ({ page }) => {
  await expect(page.locator('.draft-editor canvas')).toHaveAttribute('tabindex', '0');
});
