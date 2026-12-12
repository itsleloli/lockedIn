// Reads the block a chatbot gives back for the profile import. Chatbots wrap JSON in code
// fences, add a sentence before it, or use curly quotes; all of that is tolerated.

const LEFTOVERS = /\s*(…\s*see more|\.\.\.\s*see more|…\s*meer weergeven|show all( \d+)?( \w+)?$|alles weergeven$|\+\d+ (skills?|vaardigheid|vaardigheden))\s*/gim;
const clean = (v) => (typeof v === 'string' ? v.replace(LEFTOVERS, ' ').replace(/[ \t]{2,}/g, ' ').trim() : '');
const arr = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? v.split(/[,\n]/) : []);

export function extractJson(text) {
  const t = String(text || '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  const body = t.slice(start, end + 1);
  for (const candidate of [body, body.replace(/,\s*([}\]])/g, '$1')]) {
    try {
      const data = JSON.parse(candidate);
      if (data && typeof data === 'object' && !Array.isArray(data)) return data;
    } catch { /* try the next candidate */ }
  }
  return null;
}

// Returns { profile, found } or { error: 'link' | 'empty' | 'unreadable' }.
export function parseProfileBlock(text) {
  const t = String(text || '').trim();
  if (!t) return { error: 'empty' };
  if (/^https?:\/\/\S+$/i.test(t)) return { error: 'link' };
  const data = extractJson(t);
  if (!data) return { error: 'unreadable' };
  const src = data.profile && typeof data.profile === 'object' ? data.profile : data;
  const profile = {
    name: clean(src.name),
    headline: clean(src.headline),
    about: clean(src.about ?? src.summary),
    roles: arr(src.roles ?? src.experience).filter((r) => r && typeof r === 'object').map((r) => ({
      title: clean(r.title ?? r.role), company: clean(r.company ?? r.organisation ?? r.organization),
      period: clean(r.period ?? r.dates), text: clean(r.text ?? r.description),
    })).filter((r) => r.title || r.company),
    education: arr(src.education).filter((e) => e && typeof e === 'object').map((e) => ({
      school: clean(e.school), degree: clean(e.degree ?? e.field), period: clean(e.period ?? e.dates),
    })).filter((e) => e.school),
    skills: arr(src.skills).map((x) => clean(typeof x === 'string' ? x : x?.name)).filter(Boolean),
  };
  const found = [];
  if (profile.name) found.push('name');
  if (profile.headline) found.push('headline');
  if (profile.about) found.push('about');
  if (profile.roles.length) found.push(['roles', profile.roles.length]);
  if (profile.education.length) found.push(['education', profile.education.length]);
  if (profile.skills.length) found.push(['skills', profile.skills.length]);
  const extras = readExtras(data);
  found.push(...extras.found);
  if (!found.length) return { error: 'unreadable' };
  return { profile, found, extras: extras.values };
}

const bool = (v) => v === true || /^(true|yes|ja)$/i.test(String(v));
const one = (v, allowed) => (allowed.includes(String(v).toLowerCase()) ? String(v).toLowerCase() : null);
const count = (v) => {
  // "722 connections" and "1.204" are read; a negative or a word is not a count.
  const m = /^\s*(\d[\d.,\s]*)/.exec(String(v ?? ''));
  const n = m ? Number(m[1].replace(/\D/g, '')) : NaN;
  return Number.isFinite(n) && n > 0 && n < 1000000 ? n : null;
};

// The rest of the setup, when a browser assistant filled in the long form of the block.
// Everything is optional and anything that is not understood is skipped.
function readExtras(data) {
  const values = {};
  const found = [];
  const ticks = data.checks ?? data.ticks;
  if (ticks && typeof ticks === 'object') {
    values.ticks = {};
    for (const k of ['photo', 'banner', 'featured', 'contact', 'recommendation']) if (k in ticks) values.ticks[k] = bool(ticks[k]);
    if (Object.keys(values.ticks).length) found.push('checks'); else delete values.ticks;
  }
  const v = data.voice;
  if (v && typeof v === 'object') {
    const samples = arrOfText(v.samples).slice(0, 3);
    const voice = { tone: one(v.tone, ['casual', 'neutral', 'formal']), emoji: one(v.emoji, ['none', 'some']), postLang: one(v.postLang ?? v.language, ['en', 'nl', 'both']), never: clean(v.never) };
    if (samples.length) voice.samples = samples;
    for (const k of Object.keys(voice)) if (!voice[k]) delete voice[k];
    if (Object.keys(voice).length) { values.voice = voice; found.push(samples.length ? ['samples', samples.length] : 'voice'); }
  }
  const connections = count(data.connections);
  if (connections) { values.connections = connections; found.push(['connections', connections]); }
  const g = data.goal;
  if (g && typeof g === 'object') {
    const goal = {};
    if (count(g.target)) goal.target = count(g.target);
    if (/^\d{4}-\d{2}-\d{2}$/.test(g.date)) goal.date = g.date;
    if (Object.keys(goal).length) { values.goal = goal; found.push('goal'); }
  }
  const r = data.reach;
  if (r && typeof r === 'object') {
    const reach = {};
    for (const k of ['roles', 'field', 'school', 'place']) { const x = clean(Array.isArray(r[k]) ? r[k].join(', ') : r[k]); if (x) reach[k] = x; }
    if (Object.keys(reach).length) { values.reach = reach; found.push('reach'); }
  }
  const topics = arrOfText(data.topics).slice(0, 3);
  if (topics.length) { values.topics = topics; found.push(['topics', topics.length]); }
  return { values, found };
}

// Line breaks inside a sample are kept: they are part of how someone writes.
const arrOfText = (v) => (Array.isArray(v) ? v : []).map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean);
