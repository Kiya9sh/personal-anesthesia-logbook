import { expect, test } from '@playwright/test';

test('records clinical activity, views reports, and reopens offline', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();

  await page.getByRole('button', { name: 'Settings' }).first().click();
  await page.getByPlaceholder('Medical center').fill('Central Hospital');
  await page.getByRole('button', { name: 'Add medical center' }).click();
  await page.getByPlaceholder('ICU unit').fill('ICU A');
  await page.getByRole('button', { name: 'Add ICU unit' }).click();

  await page.getByRole('button', { name: 'ICU', exact: true }).first().click();
  await page.getByRole('button', { name: 'Add entry' }).click();
  await page.getByLabel('Medical center').selectOption({ label: 'Central Hospital' });
  await page.getByLabel('ICU unit').selectOption({ label: 'ICU A' });
  await page.getByRole('button', { name: 'Save record' }).click();
  await expect(page.getByText('ICU A')).toBeVisible();

  await page.getByRole('button', { name: 'Operating room', exact: true }).first().click();
  await page.getByRole('button', { name: 'Add entry' }).click();
  await page.getByLabel('Medical center').selectOption({ label: 'Central Hospital' });
  await page.getByRole('textbox', { name: 'Procedure description' }).fill('Appendectomy');
  await page.getByRole('checkbox', { name: 'Spinal' }).check();
  await expect(page.getByRole('checkbox', { name: 'Spinal' })).toBeChecked();
  await page.getByRole('button', { name: 'Save record' }).click();
  await expect(page.getByText('Appendectomy')).toBeVisible();

  await page.getByRole('button', { name: 'Non-OR', exact: true }).first().click();
  await page.getByRole('button', { name: 'Add entry' }).click();
  await page.getByLabel('Medical center').selectOption({ label: 'Central Hospital' });
  await page.getByRole('button', { name: 'Save record' }).click();
  await expect(page.getByRole('cell', { name: 'Endoscopy', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Overview', exact: true }).first().click();
  const calendarToggle = page.getByRole('group', { name: 'Calendar' });
  await calendarToggle.getByRole('button', { name: 'Gregorian' }).click();
  await expect(calendarToggle.getByRole('button', { name: 'Gregorian' })).toHaveAttribute('aria-pressed', 'true');
  await calendarToggle.getByRole('button', { name: 'Jalali' }).click();
  await expect(calendarToggle.getByRole('button', { name: 'Jalali' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Group by').selectOption('procedure');
  await expect(page.getByText('Appendectomy').first()).toBeVisible();
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) throw new Error('PWA manifest link is missing');
    const response = await fetch(link.href);
    if (!response.ok) throw new Error(`Manifest request failed: ${response.status}`);
    return response.json() as Promise<{ display: string }>;
  });
  expect(manifest.display).toBe('standalone');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; return true; });

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await expect(page.getByText('Appendectomy').first()).toBeVisible();
});
