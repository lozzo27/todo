import { test } from '@playwright/test';
import { playAudit } from 'playwright-lighthouse';
import { clearTodos, seedTodos } from './a11y-helpers';

const API_URL = process.env.E2E_API_URL ?? 'http://127.0.0.1:3000';
const CDP_PORT = 9222;

const baseLighthouseOpts = {
  port: CDP_PORT,
  thresholds: { accessibility: 100 },
  opts: {
    onlyCategories: ['accessibility'],
    formFactor: 'desktop' as const,
    screenEmulation: { disabled: true },
  },
  disableLogs: true,
};

test.describe('a11y audits (Lighthouse, WCAG AA)', () => {
  test.beforeEach(async ({ request }) => {
    await clearTodos(request, API_URL);
  });

  test('empty home — no todos', async ({ page }) => {
    await page.goto('/');
    await playAudit({ ...baseLighthouseOpts, page });
  });

  test('mixed list — 1 active + 1 completed', async ({ page, request }) => {
    await seedTodos(request, API_URL, [
      { text: 'active task' },
      { text: 'completed task', completed: true },
    ]);
    await page.goto('/');
    await playAudit({ ...baseLighthouseOpts, page });
  });

  // /api/todos blocked at the network layer. React Query retries 3x with
  // backoff; during the lighthouse audit window the UI is in LoadingState
  // (and may transition to ErrorState). Both states must hold WCAG AA.
  test('list-load blocked — loading + failure UI under network failure', async ({
    page,
  }) => {
    await page.goto('/');
    await playAudit({
      ...baseLighthouseOpts,
      page,
      opts: {
        ...baseLighthouseOpts.opts,
        blockedUrlPatterns: ['*/api/todos*'],
      },
    });
  });
});
