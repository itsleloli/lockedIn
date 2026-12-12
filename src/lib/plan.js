// The week, the streak, the four-week post plan and the line to the goal.
import { addDays, monday, weekday, daysBetween, isDate } from './dates.js';

// One task per weekday. Weekends are off.
export const WEEK = { 1: 'plan', 2: 'comment', 3: 'post', 4: 'comment', 5: 'invite' };
export const POST_TYPES = ['story', 'explainer', 'showcase'];

export function taskFor(date) {
  return WEEK[weekday(date)] || 'rest';
}

// Consecutive weekdays with a finished task, counting back from today.
// Today not done yet does not break the streak; a missed weekday does.
export function streak(log, date) {
  let n = 0;
  let d = date;
  if (!log[d] && weekday(d) <= 5) d = addDays(d, -1);
  for (let i = 0; i < 400; i++) {
    if (weekday(d) > 5) { d = addDays(d, -1); continue; }
    if (!log[d]) break;
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function activeLastWeek(log, date) {
  for (let i = 0; i < 7; i++) {
    const task = log[addDays(date, -i)];
    if (task === 'comment' || task === 'post') return true;
  }
  return false;
}

// Makes sure the current week and the next three each have one post slot.
// Topics and types rotate so no two weeks in a row are the same.
export function ensureSlots(posts, topics, date) {
  const out = [...posts];
  const filled = topics.map((x) => x.trim()).filter(Boolean);
  const first = monday(date);
  for (let i = 0; i < 4; i++) {
    const week = addDays(first, i * 7);
    if (out.some((p) => p.week === week)) continue;
    const n = out.length;
    out.push({
      id: `${week}-${Math.random().toString(36).slice(2, 7)}`,
      week,
      topic: filled.length ? filled[n % filled.length] : '',
      type: POST_TYPES[n % POST_TYPES.length],
      idea: '', notes: '', draft: '', status: 'idea',
    });
  }
  return out.sort((a, b) => a.week.localeCompare(b.week));
}

export function slotFor(posts, date) {
  return posts.find((p) => p.week === monday(date)) || null;
}

// Where the goal stands: latest count, what is left, and the pace needed per week.
export function progress(goal, counts, date) {
  const known = counts.filter((c) => c.connections !== null).sort((a, b) => a.week.localeCompare(b.week));
  const latest = known.length ? known[known.length - 1].connections : goal.start;
  const prev = known.length > 1 ? known[known.length - 2].connections : goal.start;
  const left = latest === null || latest === undefined ? null : Math.max(0, goal.target - latest);
  const weeksLeft = isDate(goal.date) ? Math.max(0, daysBetween(date, goal.date) / 7) : null;
  const pace = left !== null && weeksLeft ? Math.ceil(left / Math.max(1, weeksLeft)) : null;
  return {
    latest: latest ?? null,
    delta: latest !== null && prev !== null && latest !== undefined && prev !== undefined ? latest - prev : null,
    left, weeksLeft, pace,
    reached: left === 0,
    overdue: isDate(goal.date) && daysBetween(date, goal.date) < 0 && left > 0,
  };
}

// Points for the chart: the straight plan line and the counts actually typed in.
export function chartSeries(goal, counts) {
  if (goal.start === null || !isDate(goal.startDate) || !isDate(goal.date)) return null;
  const span = Math.max(1, daysBetween(goal.startDate, goal.date));
  const actual = [{ x: 0, y: goal.start }];
  for (const c of counts.filter((k) => k.connections !== null).sort((a, b) => a.week.localeCompare(b.week))) {
    const x = daysBetween(goal.startDate, addDays(c.week, 4)) / span; // counts are typed in on Friday
    if (x > 0 && x <= 1.2) actual.push({ x, y: c.connections });
  }
  const top = Math.max(goal.target, ...actual.map((p) => p.y));
  const bottom = Math.min(goal.start, ...actual.map((p) => p.y));
  return { plan: [{ x: 0, y: goal.start }, { x: 1, y: goal.target }], actual, top, bottom };
}

// LinkedIn people-search links built from who the user wants to reach. The user opens them
// and decides who to invite; the app never touches LinkedIn itself.
export function searchLinks(reach) {
  const base = 'https://www.linkedin.com/search/results/people/?keywords=';
  const roles = reach.roles.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 3);
  const links = [];
  for (const role of roles) {
    const extra = [reach.field, reach.place].map((x) => x.trim()).filter(Boolean)[0] || '';
    links.push({ label: [role, extra].filter(Boolean).join(' · '), url: base + encodeURIComponent([role, extra].filter(Boolean).join(' ')) });
  }
  if (reach.school.trim()) {
    const parts = [reach.school.trim(), reach.field.trim()].filter(Boolean);
    links.push({ label: parts.join(' · '), url: base + encodeURIComponent(parts.join(' ')) });
  }
  if (!links.length && reach.field.trim()) links.push({ label: reach.field.trim(), url: base + encodeURIComponent(reach.field.trim()) });
  return links;
}
