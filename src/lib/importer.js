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
  if (!found.length) return { error: 'unreadable' };
  return { profile, found };
}
