// The profile score: 100 points over 13 checks, computed from what the user pasted and ticked.
// The same input always gives the same score, and every missed point names what to do.
// Weights follow the 12-part rubric of linkedin-agent-skill (li-profile, MIT), reshaped for
// students and starters: education counts, old roles and endorsements do not.

const BUZZ = /\b(passionate|passionated|results?[- ]driven|motivated|enthusiastic|hard[- ]?working|team ?player|gepassioneerd|gedreven|enthousiast|gemotiveerd|resultaatgericht|teamplayer)\b/i;
const CONTACT = /\b(message|dm|reach out|get in touch|email|e-mail|mail|contact|connect|bericht|stuur|neem contact|bereik|linkje|koffie|coffee)\b|@[\w-]+\.\w+/i;
const DEFAULT_HEADLINE = /^\s*(student|stagiair|intern|trainee|werkzoekend|looking for|op zoek)\b[^|,•·]*$/i;

const hasNumber = (t) => /\d/.test(t);
const lines = (t) => t.split(/\n+/).map((x) => x.trim()).filter(Boolean);

function part(id, checks) {
  const max = checks.reduce((n, c) => n + c[1], 0);
  const points = checks.reduce((n, c) => n + (c[2] ? c[1] : 0), 0);
  return { id, max, points, misses: checks.filter((c) => !c[2]).map((c) => c[0]) };
}

export function scoreProfile(profile, activeLastWeek = false) {
  const p = profile || {};
  const head = (p.headline || '').trim();
  const about = (p.about || '').trim();
  const opening = about.slice(0, 220);
  const roles = (p.roles || []).filter((r) => (r.title || '').trim());
  const role = roles[0] || { title: '', company: '', text: '' };
  const roleText = (role.text || '').trim();
  const firstName = (p.name || '').trim().split(/\s+/)[0] || '';
  const t = p.ticks || {};

  const parts = [
    part('headline', [
      ['headline.empty', 2, head.length > 0],
      ['headline.short', 3, head.length >= 60],
      ['headline.default', 4, head.length > 0 && !DEFAULT_HEADLINE.test(head) && head.toLowerCase() !== (role.title || '').trim().toLowerCase()],
      ['headline.buzz', 3, head.length > 0 && !BUZZ.test(head)],
    ]),
    part('aboutOpen', [
      ['about.empty', 3, about.length > 0],
      ['about.name', 3, about.length > 0 && !(firstName && opening.toLowerCase().startsWith(firstName.toLowerCase())) && !/^(my name is|mijn naam is|ik ben [A-Z])/i.test(opening)],
      ['about.buzz', 4, about.length > 0 && !BUZZ.test(opening)],
    ]),
    part('aboutBody', [
      ['about.length', 4, about.length >= 400 && about.length <= 1400],
      ['about.number', 3, hasNumber(about)],
      ['about.cta', 3, CONTACT.test(about.slice(-300))],
    ]),
    part('role', [
      ['role.empty', 3, roleText.length > 0],
      ['role.lines', 3, lines(roleText).length >= 2],
      ['role.number', 4, hasNumber(roleText)],
      ['role.short', 2, roleText.length >= 150],
    ]),
    part('experience', [
      ['experience.one', 3, roles.filter((r) => (r.text || '').trim()).length >= 1],
      ['experience.two', 3, roles.filter((r) => (r.text || '').trim()).length >= 2],
    ]),
    part('education', [
      ['education.empty', 6, (p.education || []).some((e) => (e.school || '').trim() && (e.degree || '').trim())],
    ]),
    part('skills', [
      ['skills.empty', 3, (p.skills || []).length >= 1],
      ['skills.few', 5, (p.skills || []).length >= 5],
    ]),
    part('photo', [['photo', 6, !!t.photo]]),
    part('banner', [['banner', 6, !!t.banner]]),
    part('featured', [['featured', 8, !!t.featured]]),
    part('contact', [['contact', 4, !!t.contact]]),
    part('recommendation', [['recommendation', 4, !!t.recommendation]]),
    part('activity', [['activity', 8, !!activeLastWeek]]),
  ];

  const total = parts.reduce((n, x) => n + x.points, 0);
  // What to fix first: the parts that lose the most points.
  const fixes = parts.filter((x) => x.points < x.max).sort((a, b) => (b.max - b.points) - (a.max - a.points));
  return { total, parts, fixes };
}

// Parts whose fix is a rewrite of text (the others are a tick or an entry to add).
export const TEXT_PARTS = { headline: 'headline', aboutOpen: 'about', aboutBody: 'about', role: 'role' };
