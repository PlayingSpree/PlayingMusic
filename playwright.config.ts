// The smoke tests (DESIGN.md §6): one run per screen against the production
// build, so they see what Pages serves, service worker included. `npm run e2e`
// builds first; CI has already built and runs `playwright test` directly.

import { defineConfig, devices } from '@playwright/test'

const PORT = 4173

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: 'retain-on-failure',
  },
  projects: [
    // The piano side and the shared screens, on a desktop with a keyboard
    // plugged in (e2e/fakeMidi.ts).
    {
      name: 'desktop',
      testMatch: 'desktop/**/*.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
    // An iPhone: Safari's engine at phone size, with no Web MIDI.
    {
      name: 'iphone',
      testMatch: 'iphone/**/*.spec.ts',
      use: { ...devices['iPhone 15'] },
    },
  ],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
  },
})
