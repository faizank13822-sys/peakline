import { defineConfig } from '@playwright/test';

// Software rendering keeps these tests honest on machines without a graphics card. It says nothing about frame rate.
export default defineConfig({
  testDir: 'e2e', timeout: 240000, expect: { timeout: 60000 }, workers: 1, retries: 0,
  use: {
    baseURL: 'http://localhost:4178', viewport: { width: 640, height: 360 },
    launchOptions: { executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: { command: 'npm run build:test && npx vite preview --outDir dist-test --port 4178 --strictPort', url: 'http://localhost:4178', timeout: 120000, reuseExistingServer: false },
});
