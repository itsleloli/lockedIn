import { test, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import en from '../src/data/en.js';
import { openOn, finished, stored, watch } from './helpers.js';

const openData = async (page) => {
  await page.locator('.nav[data-arg="profile"]').click();
  await page.locator('.subnav [data-val="data"]').click();
};

test('save a file, start over, load the file: everything is back', async ({ page }, info) => {
  const clean = watch(page);
  await openOn(page, '2026-12-16', finished({ log: { '2026-12-14': 'plan', '2026-12-15': 'comment' } }));
  await openData(page);

  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-act="export"]').click()]);
  expect(download.suggestedFilename()).toBe('lockedin-2026-12-16.json');
  const file = info.outputPath('backup.json');
  await download.saveAs(file);
  const before = await stored(page);
  expect(JSON.parse(await readFile(file, 'utf8')).app).toBe('lockedin');

  await page.locator('[data-act="askReset"]').click();
  await page.locator('[data-act="reset"]').click();
  await expect(page.locator('[data-act="begin"]')).toBeVisible();
  expect((await stored(page)).setup.done).toBe(false);

  // Back in through a state that can reach the data screen.
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), ['lockedin.v1', JSON.stringify(finished())]);
  await page.reload();
  await openData(page);
  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(page.locator('.toast')).toContainText(en['toast.restored']);

  const after = await stored(page);
  expect(after).toEqual(before);
  clean();
});

test('a file that is not a LockedIn file is refused and the data stays', async ({ page }, info) => {
  await openOn(page, '2026-12-16', finished());
  await openData(page);
  const before = await stored(page);
  for (const [name, text] of [['empty.json', ''], ['other.json', '{"app":"something else"}'], ['broken.json', '{"app":"lockedin","state":']]) {
    const file = info.outputPath(name);
    await writeFile(file, text);
    await page.locator('input[type="file"]').setInputFiles(file);
    await expect(page.locator('.toast')).toContainText(en['error.import']);
  }
  expect(await stored(page)).toEqual(before);
});

test('damaged data in the browser does not break the start', async ({ page }) => {
  const clean = watch(page);
  await page.addInitScript(() => localStorage.setItem('lockedin.v1', '{"setup":{"done":true},"posts":"x","counts":[null,{"week":"nope"}],"log":7'));
  await page.goto('./');
  await expect(page.locator('[data-act="begin"]')).toBeVisible();
  clean();
});

test('storage switched off: the app still opens and says it cannot save', async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
  await page.goto('./');
  await page.locator('[data-act="begin"]').click();
  await expect(page.locator('.toast')).toContainText(en['error.save']);
});
