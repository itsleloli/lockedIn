// Dates are handled as local 'YYYY-MM-DD' strings so they survive JSON and time zones.

export function iso(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function parse(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function today() {
  return iso(new Date());
}

export function addDays(s, n) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}

// Monday of the week the date falls in.
export function monday(s) {
  const d = parse(s);
  return addDays(s, -((d.getDay() + 6) % 7));
}

// 1 = Monday … 7 = Sunday
export function weekday(s) {
  return ((parse(s).getDay() + 6) % 7) + 1;
}

export function daysBetween(a, b) {
  return Math.round((parse(b) - parse(a)) / 86400000);
}

export function isDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(parse(s).getTime());
}

export function pretty(s, lang = 'en', opts = { day: 'numeric', month: 'short' }) {
  return parse(s).toLocaleDateString(lang === 'nl' ? 'nl-NL' : 'en-GB', opts);
}
