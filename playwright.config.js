import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:48213'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.js',
  webServer: { command: 'npm run dev', env: { PORT: '48213' }, url: baseURL },
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    ...['chromium', 'firefox', 'webkit'].map(browserName => ({
      name: browserName, use: { browserName }, testMatch: '**/player.spec.js'
    })),
    ...[1280, 320].map(width => ({
      name: 'axe-' + width, use: { viewport: { width, height: 800 } },
      testMatch: '**/accessibility.spec.js'
    }))
  ]
})
