import { expect } from '@playwright/test';

export const KEY = 'lockedin.v1';

// A fixed "now", so a test can be a Monday, a Saturday or two weeks later.
export async function openOn(page, date, state) {
  await page.clock.setFixedTime(new Date(`${date}T10:00:00`));
  if (state) await page.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [KEY, JSON.stringify(state)]);
  await page.goto('./');
}

// Someone who finished setup on Monday 7 December 2026 with 120 connections.
export function finished(extra = {}) {
  return {
    v: 1, lang: 'en',
    setup: { done: true, step: 4, seen: true },
    profile: { name: 'Sam Example', headline: 'Student at Example University', about: '', roles: [], education: [], skills: [], ticks: {} },
    goal: { target: 500, date: '2027-06-30', start: 120, startDate: '2026-12-07' },
    baseline: { date: '2026-12-07', score: 10, connections: 120 },
    topics: ['Internships', '', ''],
    ...extra,
  };
}

export const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);

// Collects script errors and failed requests; call the returned function at the end of a test.
export function watch(page) {
  const problems = [];
  page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
  return () => expect(problems).toEqual([]);
}

// The layout promises that the window itself never scrolls, and no text key is shown raw.
export async function screenIsSound(page) {
  const overflow = await page.evaluate(() => ({
    y: document.documentElement.scrollHeight - window.innerHeight,
    x: document.documentElement.scrollWidth - window.innerWidth,
  }));
  expect(overflow.y, 'page scrolls down').toBeLessThanOrEqual(0);
  expect(overflow.x, 'page scrolls sideways').toBeLessThanOrEqual(0);
  const text = await page.locator('#app').innerText();
  const rawKeys = text.split(/\s+/).filter((w) => /^[a-z]+(\.[A-Za-z0-9-]+)+$/.test(w) && !/\.(com|nl|json)$/.test(w));
  expect(rawKeys, 'text keys shown instead of text').toEqual([]);
  await expect(page.locator('#app')).not.toContainText('undefined');
}
