import { test, expect } from '@playwright/test';

const API_URL = process.env.E2E_API_URL ?? 'http://127.0.0.1:3000';

test.describe('todo happy path', () => {
  // Idempotency guard: `--repeat-each=N` reuses the same API + DB across
  // iterations. Wipe before each test so the empty-state assertion at step 1
  // holds on the second iteration onwards.
  test.beforeEach(async ({ request }) => {
    const res = await request.get(`${API_URL}/api/todos`);
    if (!res.ok()) {
      throw new Error(
        `[e2e beforeEach] GET ${API_URL}/api/todos failed: ${res.status()} ${res.statusText()}`,
      );
    }
    const body: unknown = await res.json();
    if (!Array.isArray(body)) {
      throw new Error(
        `[e2e beforeEach] GET ${API_URL}/api/todos returned non-array body: ${JSON.stringify(body).slice(0, 200)}`,
      );
    }
    const todos = body as Array<{ id: string }>;
    for (const t of todos) {
      let lastStatus = 0;
      let lastStatusText = '';
      let success = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        const del = await request.delete(`${API_URL}/api/todos/${t.id}`);
        // 404 is acceptable (concurrent delete or already gone).
        if (del.ok() || del.status() === 404) {
          success = true;
          break;
        }
        lastStatus = del.status();
        lastStatusText = del.statusText();
        // Only retry transient 5xx (e.g. SQLite lock during DB warmup);
        // bail immediately on 4xx.
        if (lastStatus < 500) break;
        await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
      }
      if (!success) {
        throw new Error(
          `[e2e beforeEach] DELETE ${API_URL}/api/todos/${t.id} failed after retries: ${lastStatus} ${lastStatusText}`,
        );
      }
    }
  });

  test('create → toggle → edit → filter → clear', async ({ page }) => {
    // 1. Load empty state
    await page.goto('/');
    await expect(
      page.getByText('No todos yet — add your first one.'),
    ).toBeVisible();

    // 2. Create "first todo"
    const newTodoInput = page.getByRole('textbox', { name: 'Add a todo' });
    await newTodoInput.fill('first todo');
    await newTodoInput.press('Enter');
    await expect(
      page.getByRole('button', { name: 'first todo', exact: true }),
    ).toBeVisible();
    await expect(newTodoInput).toHaveValue('');

    // 3. Create "second todo"
    await newTodoInput.fill('second todo');
    await newTodoInput.press('Enter');
    await expect(
      page.getByRole('button', { name: 'second todo', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('listitem')).toHaveCount(2);

    // 4. Toggle "first todo" complete
    const firstCheckbox = page.getByRole('checkbox', {
      name: /^Mark first todo as /,
    });
    await firstCheckbox.click();
    await expect(firstCheckbox).toBeChecked();
    await expect(
      page.getByRole('button', { name: 'first todo', exact: true }),
    ).toHaveClass(/line-through/);

    // 5. Edit "second todo" → "second todo edited"
    await page
      .getByRole('button', { name: 'second todo', exact: true })
      .click();
    // Edit input mounts inside the <li>; new-todo input lives in a <form>
    // outside the <ul>, so this selector is unambiguous.
    const editInput = page.locator('li input[type="text"]');
    await expect(editInput).toBeFocused();
    await expect(editInput).toHaveValue('second todo');
    await editInput.fill('second todo edited');
    await editInput.press('Enter');
    await expect(
      page.getByRole('button', { name: 'second todo edited', exact: true }),
    ).toBeVisible();

    // 6. Filter to Active
    await page.getByRole('button', { name: 'Active', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Active', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page.getByRole('button', { name: 'second todo edited', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'first todo', exact: true }),
    ).toHaveCount(0);

    // 7. Filter to Completed
    await page.getByRole('button', { name: 'Completed', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Completed', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page.getByRole('button', { name: 'first todo', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'second todo edited', exact: true }),
    ).toHaveCount(0);

    // 8. Filter to All
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'All', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('listitem')).toHaveCount(2);

    // 9. Clear completed
    const clearButton = page.getByRole('button', {
      name: 'Clear completed todos',
    });
    await clearButton.click();
    await expect(
      page.getByRole('button', { name: 'second todo edited', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'first todo', exact: true }),
    ).toHaveCount(0);
    await expect(clearButton).toBeDisabled();
  });
});
