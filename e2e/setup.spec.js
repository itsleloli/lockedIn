import { test, expect } from '@playwright/test';
import { openOn, stored, watch, screenIsSound } from './helpers.js';

for (const lang of ['en', 'nl']) {
  test(`a new visitor gets from the welcome screen to the first task (${lang})`, async ({ page }) => {
    const clean = watch(page);
    await openOn(page, '2026-12-14'); // a Monday

    await expect(page.locator('[data-act="begin"]')).toBeVisible();
    if (lang === 'nl') await page.locator('[data-act="lang"][data-arg="nl"]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await screenIsSound(page);
    await page.locator('[data-act="begin"]').click();

    // Step 1: the profile, typed by hand.
    await page.locator('summary').last().click();
    await page.locator('[data-bind="profile.name"]').fill('Sam Example');
    await page.locator('[data-bind="profile.headline"]').fill('Student at Example University');
    await screenIsSound(page);

    const next = page.locator('[data-act="step"][data-arg="1"]');
    for (let step = 1; step <= 4; step++) {
      await next.click();
      await expect(page.locator('.steplist li.on .num')).toHaveText(String(step + 1));
      if (step === 3) {
        await page.locator('[data-bind="goal.start"]').fill('120');
        await page.locator('[data-bind="goal.date"]').fill('2027-06-30');
      }
      await screenIsSound(page);
    }
    await page.locator('[data-act="finishSetup"]').click();

    // The dashboard, with Monday's task ready to start.
    await expect(page.locator('.c-today [data-val="task"]')).toBeVisible();
    await screenIsSound(page);

    const s = await stored(page);
    expect(s.setup.done).toBe(true);
    expect(s.lang).toBe(lang);
    // The "before" numbers are the result of the whole test with friends.
    expect(s.baseline).toMatchObject({ date: '2026-12-14', connections: 120 });
    expect(s.baseline.score).toBeGreaterThan(0);
    expect(s.goal.startDate).toBe('2026-12-14');
    clean();
  });
}

test('the favicon and every asset load under the sub-path', async ({ page, request }) => {
  await openOn(page, '2026-12-14');
  const href = await page.locator('link[rel="icon"]').getAttribute('href');
  expect(href).toMatch(/^\/lockedIn\/favicon\.svg$/);
  expect((await request.get(href)).status()).toBe(200);
});

test('setup survives a reload halfway', async ({ page }) => {
  await openOn(page, '2026-12-14');
  await page.locator('[data-act="begin"]').click();
  await page.locator('summary').last().click();
  await page.locator('[data-bind="profile.headline"]').fill('Student at Example University');
  await page.locator('[data-act="step"][data-arg="1"]').click();
  await page.reload();
  await expect(page.locator('.steplist li.on .num')).toHaveText('2');
  expect((await stored(page)).profile.headline).toBe('Student at Example University');
});

test('pasting nonsense or a link as a profile gives a message, not a broken screen', async ({ page }) => {
  const clean = watch(page);
  await openOn(page, '2026-12-14');
  await page.locator('[data-act="begin"]').click();
  for (const text of ['https://www.linkedin.com/in/sam', 'Sure! Here is your profile: {"name": ', '```json\n[1,2,3]\n```']) {
    await page.locator('[data-bind="ui.importText"]').fill(text);
    await page.locator('[data-act="readImport"]').click();
    await expect(page.locator('.import .warn')).toBeVisible();
  }
  clean();
});
