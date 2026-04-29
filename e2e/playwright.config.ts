import { defineConfig, devices } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

export const TEMP_DB_PATH = path.join(
  os.tmpdir(),
  `todo-e2e-${process.pid}-${Date.now()}-${randomUUID()}.db`,
);

type Mode = 'dev' | 'prod';
const E2E_MODE: Mode = process.env.E2E_MODE === 'prod' ? 'prod' : 'dev';
const E2E_API_URL = process.env.E2E_API_URL;

type WebServerConfig = NonNullable<
  Parameters<typeof defineConfig>[0]['webServer']
>;

const gracefulShutdown = { signal: 'SIGTERM' as const, timeout: 10_000 };

const devWebServers: WebServerConfig = [
  {
    command: 'npm -w apps/api run start',
    cwd: '..',
    env: {
      PORT: '3000',
      HOST: '127.0.0.1',
      DB_PATH: TEMP_DB_PATH,
    },
    url: 'http://127.0.0.1:3000/api/health',
    timeout: 30_000,
    reuseExistingServer: false,
    stdout: 'pipe',
    stderr: 'pipe',
    gracefulShutdown,
  },
  {
    command:
      'npm -w apps/web run dev -- --host 127.0.0.1 --port 5173 --strictPort',
    cwd: '..',
    url: 'http://127.0.0.1:5173',
    timeout: 30_000,
    reuseExistingServer: false,
    stdout: 'pipe',
    stderr: 'pipe',
    gracefulShutdown,
  },
];

// Single-port production-style: `npm start` builds web → boots API serving
// /api/* + the static SPA on a single port (3000). Exercises the same code
// path a peer cloning the repo and running `npm start` would hit.
const prodWebServers: WebServerConfig = [
  {
    command: 'npm start',
    cwd: '..',
    env: {
      PORT: '3000',
      HOST: '127.0.0.1',
      DB_PATH: TEMP_DB_PATH,
    },
    url: 'http://127.0.0.1:3000/api/health',
    // Cold builds (vite + tsc) can take ~30-60 s on warm cache, longer on cold.
    timeout: 180_000,
    reuseExistingServer: false,
    stdout: 'pipe',
    stderr: 'pipe',
    gracefulShutdown,
  },
];

const baseURL =
  E2E_API_URL ??
  (E2E_MODE === 'prod' ? 'http://127.0.0.1:3000' : 'http://127.0.0.1:5173');

// When E2E_API_URL is set, the suite targets a remote/already-running API and
// must NOT spin up a local server (avoids split-brain: cleanup against
// staging while UI drives a local instance).
const webServer = E2E_API_URL
  ? undefined
  : E2E_MODE === 'prod'
    ? prodWebServers
    : devWebServers;

export default defineConfig({
  testDir: './tests',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: '**/a11y.spec.ts',
    },
    // a11y project only registered in prod mode: Lighthouse audits the prod
    // bundle, not Vite's dev server (HMR overlay skews scores). Running
    // `playwright test --project=a11y` without E2E_MODE=prod fails fast with
    // an unknown-project error instead of silently auditing the wrong target.
    ...(E2E_MODE === 'prod'
      ? [
          {
            name: 'a11y',
            testMatch: '**/a11y.spec.ts',
            use: {
              ...devices['Desktop Chrome'],
              launchOptions: { args: ['--remote-debugging-port=9222'] },
            },
          },
        ]
      : []),
  ],
  webServer,
  globalTeardown: './global-teardown.ts',
});
