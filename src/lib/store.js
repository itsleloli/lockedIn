// One state object, kept in localStorage. Nothing leaves the browser.
import { today } from './dates.js';

export const KEY = 'lockedin.v1';

export function blank() {
  return {
    v: 1,
    lang: 'en',
    setup: { done: false, step: 0, seen: false },
    profile: {
      name: '', headline: '', about: '',
      roles: [],      // { title, company, period, text }
      education: [],  // { school, degree, period }
      skills: [],
      ticks: { photo: false, banner: false, featured: false, contact: false, recommendation: false },
    },
    voice: { samples: ['', '', ''], tone: 'casual', emoji: 'none', postLang: 'en', never: '' },
    reach: { roles: '', field: '', school: '', place: '' },
    topics: ['', '', ''],
    goal: { target: 500, date: '', start: null, startDate: '' },
    counts: [],       // { week: 'YYYY-MM-DD' (Monday), connections, views, impressions }
    history: [],      // { date, n }: connection counts on a given day, also from before LockedIn
    postDays: [],     // dates a post went out before it was tracked here
    posts: [],        // { id, week, topic, type, idea, notes, draft, status, postedOn }
    log: {},          // 'YYYY-MM-DD' -> task id done that day
    baseline: null,   // { date, score, connections }: the profile as it was before any fix
    toPaste: { headline: false, about: false, role: false }, // text changed here, not on LinkedIn yet
    lastExport: '',   // date of the last backup file
  };
}

const str = (v, max = 20000) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.max(0, Math.round(Number(v))) : null);
const list = (v) => (Array.isArray(v) ? v : []);
const pick = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);

// Turns anything (old data, a hand-edited export, garbage) into a valid state.
// A broken entry is dropped; the rest still loads.
export function normalise(raw) {
  const b = blank();
  if (!raw || typeof raw !== 'object') return b;
  const p = raw.profile || {};
  const s = {
    v: 1,
    lang: pick(raw.lang, ['en', 'nl'], 'en'),
    setup: { done: !!raw.setup?.done, step: Math.min(4, num(raw.setup?.step) ?? 0), seen: !!raw.setup?.seen || !!raw.setup?.done || (num(raw.setup?.step) ?? 0) > 0 },
    profile: {
      name: str(p.name, 200), headline: str(p.headline, 400), about: str(p.about, 5000),
      roles: list(p.roles).filter((r) => r && typeof r === 'object').slice(0, 20).map((r) => ({
        title: str(r.title, 200), company: str(r.company, 200), period: str(r.period, 100), text: str(r.text, 4000),
      })),
      education: list(p.education).filter((e) => e && typeof e === 'object').slice(0, 10).map((e) => ({
        school: str(e.school, 200), degree: str(e.degree, 200), period: str(e.period, 100),
      })),
      skills: list(p.skills).map((x) => str(x, 80).trim()).filter(Boolean).slice(0, 60),
      ticks: Object.fromEntries(Object.keys(b.profile.ticks).map((k) => [k, !!p.ticks?.[k]])),
    },
    voice: {
      samples: [0, 1, 2].map((i) => str(list(raw.voice?.samples)[i], 3000)),
      tone: pick(raw.voice?.tone, ['casual', 'neutral', 'formal'], 'casual'),
      emoji: pick(raw.voice?.emoji, ['none', 'some'], 'none'),
      postLang: pick(raw.voice?.postLang, ['en', 'nl', 'both'], 'en'),
      never: str(raw.voice?.never, 500),
    },
    reach: Object.fromEntries(Object.keys(b.reach).map((k) => [k, str(raw.reach?.[k], 300)])),
    topics: [0, 1, 2].map((i) => str(list(raw.topics)[i], 120)),
    goal: {
      target: num(raw.goal?.target) || 500,
      date: /^\d{4}-\d{2}-\d{2}$/.test(raw.goal?.date) ? raw.goal.date : '',
      start: num(raw.goal?.start),
      startDate: /^\d{4}-\d{2}-\d{2}$/.test(raw.goal?.startDate) ? raw.goal.startDate : '',
    },
    counts: list(raw.counts).filter((c) => c && /^\d{4}-\d{2}-\d{2}$/.test(c.week)).slice(-260).map((c) => ({
      week: c.week, connections: num(c.connections), views: num(c.views), impressions: num(c.impressions),
    })),
    posts: list(raw.posts).filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(x.week)).slice(-200).map((x) => ({
      id: str(x.id, 40) || Math.random().toString(36).slice(2),
      week: x.week, topic: str(x.topic, 120),
      type: pick(x.type, ['story', 'explainer', 'showcase'], 'story'),
      idea: str(x.idea, 600), notes: str(x.notes, 4000), draft: str(x.draft, 6000),
      status: pick(x.status, ['idea', 'draft', 'checked', 'posted'], 'idea'),
      postedOn: /^\d{4}-\d{2}-\d{2}$/.test(x.postedOn) ? x.postedOn : '',
    })),
    history: list(raw.history).filter((h) => h && /^\d{4}-\d{2}-\d{2}$/.test(h.date) && num(h.n) !== null).slice(-2000).map((h) => ({ date: h.date, n: num(h.n) })),
    postDays: list(raw.postDays).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(-500),
    log: {},
    baseline: raw.baseline && typeof raw.baseline === 'object'
      ? { date: str(raw.baseline.date, 10), score: num(raw.baseline.score) ?? 0, connections: num(raw.baseline.connections) }
      : null,
    toPaste: Object.fromEntries(['headline', 'about', 'role'].map((k) => [k, !!raw.toPaste?.[k]])),
    lastExport: /^\d{4}-\d{2}-\d{2}$/.test(raw.lastExport) ? raw.lastExport : '',
  };
  for (const [k, v] of Object.entries(raw.log && typeof raw.log === 'object' ? raw.log : {})) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'string') s.log[k] = v.slice(0, 20);
  }
  return s;
}

export function load(storage = globalThis.localStorage) {
  try {
    return normalise(JSON.parse(storage.getItem(KEY)));
  } catch {
    return blank();
  }
}

export function save(state, storage = globalThis.localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function exportFile(state) {
  return JSON.stringify({ app: 'lockedin', exported: today(), state }, null, 2);
}

// Returns a state, or null when the text is not a LockedIn export.
export function importFile(text) {
  try {
    const data = JSON.parse(text);
    if (data?.app !== 'lockedin' || !data.state) return null;
    return normalise(data.state);
  } catch {
    return null;
  }
}
