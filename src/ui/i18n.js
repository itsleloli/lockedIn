import en from '../data/en.js';
import nl from '../data/nl.js';

const DICT = { en, nl };
let lang = 'en';

export const setLang = (l) => { lang = DICT[l] ? l : 'en'; };
export const getLang = () => lang;

// t('key', { n: 3 }) fills {n}. A key missing in Dutch falls back to English.
export function t(key, vars) {
  let s = DICT[lang][key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

// Picks the right language from a { en, nl } pair (used by the lesson cards).
export const pick = (pair) => (pair ? pair[lang] ?? pair.en : '');
