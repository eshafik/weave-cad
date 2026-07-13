import { expect, test } from '@playwright/test';
import { ready } from './helpers.js';

test.beforeEach(async ({ page }) => {
  await ready(page);
});

test('the About dialog shows the developer and working contact links', async ({ page }) => {
  await page.getByRole('button', { name: 'About', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: /About Technurah/ });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Shafik');

  // The contact links are the whole point: if a href breaks, nobody can reach
  // the developer, and the page silently fails at its one job.
  await expect(page.locator('a.about-link.linkedin')).toHaveAttribute(
    'href',
    'https://www.linkedin.com/in/shafikte/',
  );
  await expect(page.locator('a.about-link.whatsapp')).toHaveAttribute(
    'href',
    'https://wa.me/8801740999768',
  );
  // Contact links must open in a new tab, so a click never loses the design.
  await expect(page.locator('a.about-link.linkedin')).toHaveAttribute('target', '_blank');

  await page.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
});

test('the Guide button opens the manual in a new tab', async ({ page, context }) => {
  const [guide] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button', { name: 'Guide', exact: true }).click(),
  ]);
  await guide.waitForLoadState('domcontentloaded');
  expect(guide.url()).toContain('/guide.html');
  await expect(guide).toHaveTitle(/Technurah Weave CAD/);
});

test('the app is branded Technurah', async ({ page }) => {
  await expect(page).toHaveTitle('Technurah Weave CAD');
  await expect(page.locator('.brand')).toHaveText('Technurah Weave CAD');
});
