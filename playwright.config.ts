import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests.
 *
 * These exist because the unit tests cannot see the things that actually broke
 * during development: a fabric hidden behind an overlay, an export mirrored by a
 * y-flip, a sett that drifts a little every time a file is saved, a tap that
 * silently does nothing. Every one of those was found by driving a real browser,
 * and every one of them is pinned here so it stays found.
 *
 * SwiftShader gives a real WebGL2 context in headless CI, so the fabric shader
 * is genuinely exercised rather than mocked.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  reporter: process.env['CI'] ? 'github' : 'list',
  timeout: 60_000,

  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'desktop',
      testIgnore: /mobile\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1500, height: 940 },
        launchOptions: {
          args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
        },
      },
    },
    {
      name: 'phone',
      testMatch: /mobile\.spec\.ts/,
      use: {
        ...devices['iPhone 13'],
        // The iPhone descriptor defaults to WebKit, whose headless WebGL is not
        // dependable. What these tests exercise is the SHELL -- the tab bar, the
        // touch targets, the gestures -- so run it on Chromium with the phone's
        // viewport, touch and pixel ratio, which is what actually matters here.
        browserName: 'chromium',
        launchOptions: {
          args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
        },
      },
    },
  ],

  webServer: {
    command: 'pnpm --filter @textile/studio dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
});
