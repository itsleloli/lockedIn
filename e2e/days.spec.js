import { test, expect } from '@playwright/test';
import en from '../src/data/en.js';
import { addDays } from '../src/lib/dates.js';
import { openOn, finished, stored, watch, screenIsSound } from './helpers.js';

const title = (task) => en[`task.${task}.title`];
const week = { '2026-12-14': 'plan', '2026-12-15': 'comment', '2026-12-16': 'post', '2026-12-17': 'comment', '2026-12-18': 'invite' };

// The post day is finished by publishing: a draft goes in, then "I posted it" closes the day.
async function finish(page, task) {
  if (task !== 'post') return page.locator('[data-act="done"]').click();
  await expect(page.locator('[data-act="posted"]')).toBeDisabled();
  await page.locator('[data-bind$=".draft"]').fill('Last week I rebuilt the booking form for my sports club.\n\nIt took three evenings and one thing surprised me.');
  await page.locator('[data-act="posted"]').click();
}

for (const [date, task] of Object.entries(week)) {
  test(`${date} offers the ${task} task and it can be marked done`, async ({ page }) => {
    const clean = watch(page);
    await openOn(page, date, finished());
    await expect(page.locator('.c-today h2')).toHaveText(title(task));
    await screenIsSound(page);

    await page.locator('.c-today [data-val="task"]').click();
    await expect(page.locator('h1')).toHaveText(title(task));
    await screenIsSound(page);

    await finish(page, task);
    await expect(page.locator('.c-today h2')).toHaveText(en['today.doneTitle']);
    await expect(page.locator('.streak .fig')).toHaveText('1');
    expect((await stored(page)).log[date]).toBe(task);
    clean();
  });
}

for (const date of ['2026-12-19', '2026-12-20']) {
  test(`${date} is a rest day with no task to start`, async ({ page }) => {
    await openOn(page, date, finished());
    await expect(page.locator('.c-today h2')).toHaveText(title('rest'));
    await expect(page.locator('.c-today [data-val="task"]')).toHaveCount(0);
    await screenIsSound(page);
  });
}

test('someone who sets up on a Friday starts with the Friday task', async ({ page }) => {
  await openOn(page, '2026-12-18', finished({ goal: { target: 500, date: '2027-06-30', start: 120, startDate: '2026-12-18' }, baseline: { date: '2026-12-18', score: 10, connections: 120 } }));
  await expect(page.locator('.c-today h2')).toHaveText(title('invite'));
  await screenIsSound(page);
});

test('the streak runs over a weekend and stops at a missed weekday', async ({ page }) => {
  const full = { '2026-12-14': 'plan', '2026-12-15': 'comment', '2026-12-16': 'post', '2026-12-17': 'comment', '2026-12-18': 'invite' };
  await openOn(page, '2026-12-21', finished({ log: full }));
  await expect(page.locator('.streak .fig')).toHaveText('5');

  const gap = { ...full };
  delete gap['2026-12-17'];
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), ['lockedin.v1', JSON.stringify(finished({ log: gap }))]);
  await page.reload();
  await expect(page.locator('.streak .fig')).toHaveText('1');
});

test('two weeks of tasks: ten done, numbers typed on Fridays, feedback shows before and after', async ({ page }) => {
  const clean = watch(page);
  const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
  await openOn(page, days[0], finished());
  let connections = 120;
  for (const day of days) {
    await page.clock.setFixedTime(new Date(`${day}T10:00:00`));
    await page.reload();
    await page.locator('.c-today [data-val="task"]').click();
    if (await page.locator('[data-bind$=".connections"]').count()) {
      connections += 15;
      await page.locator('[data-bind$=".connections"]').fill(String(connections));
    }
    await finish(page, week[day] || week[addDays(day, 7)]);
    await expect(page.locator('.c-today h2')).toHaveText(en['today.doneTitle']);
  }
  await expect(page.locator('.streak .fig')).toHaveText('10');
  await expect(page.locator('.ch-fig .big')).toHaveText('150');
  await screenIsSound(page);

  // The message a friend sends back.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('.nav[data-arg="profile"]').click();
  await page.locator('.subnav [data-val="data"]').click();
  await page.locator('[data-act="copy"][data-arg="feedback"]').click();
  const message = await page.evaluate(() => navigator.clipboard.readText());
  expect(message).toContain('Connections: 120 → 150');
  expect(message).toContain('Days done: 10 · streak: 10');
  clean();
});

test('every tab and every part of it fits the window, in both languages', async ({ page }) => {
  const clean = watch(page);
  await openOn(page, '2026-12-16', finished());
  for (const lang of ['en', 'nl']) {
    await page.locator(`[data-act="lang"][data-arg="${lang}"]`).click();
    for (const tab of ['today', 'plan', 'profile', 'learn']) {
      await page.locator(`.nav[data-arg="${tab}"]`).click();
      await screenIsSound(page);
      const parts = await page.locator('.subnav button').count();
      for (let i = 0; i < parts; i++) {
        await page.locator('.subnav button').nth(i).click();
        await screenIsSound(page);
      }
    }
    // Every lesson card.
    const cards = await page.locator('.list-pane .rowbtn').count();
    for (let i = 0; i < cards; i++) {
      await page.locator('.list-pane .rowbtn').nth(i).click();
      await screenIsSound(page);
    }
  }
  clean();
});
