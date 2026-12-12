// Checks a pasted draft against the writing rules. Nothing is scored 0–100 and nothing is
// rewritten behind the user's back: the app flags, the user decides.
import { slop } from '../data/slop.js';

const INVISIBLE = new RegExp('[' + slop.invisible.map((cp) => cp.split('-').map((x) => `\\u{${x.slice(2)}}`).join('-')).join('') + ']', 'gu');
const STRUCTURES = slop.structures.map((s) => ({ ...s, rx: new RegExp(s.re, [...new Set((s.flags + 'mu').split(''))].join('')) }));
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const STOCK = [...slop.phrases, ...slop.words].map(([find, replace]) => ({ find, replace, rx: new RegExp(`(?<![\\w-])${escape(find)}(?![\\w-])`, 'gi') }));
// Dutch stock phrases the English lexicon misses.
const STOCK_NL = ['in de wereld van vandaag', 'in het huidige landschap', 'naadloos', 'cruciaal', 'baanbrekend', 'ik ben verheugd', 'trots om te delen', 'duik in', 'laten we eerlijk zijn', 'gamechanger', 'next level', 'naar een hoger niveau']
  .map((find) => ({ find, replace: '', rx: new RegExp(`(?<![\\w-])${escape(find)}(?![\\w-])`, 'gi') }));
const EMOJI = /\p{Extended_Pictographic}/gu;
const BAD_COMMENT_OPENERS = /^\s*(great post|love this|so true|couldn'?t agree more|this resonates|thanks for sharing|mooie post|goed stuk|helemaal mee eens|bedankt voor het delen|top post)/i;

// Removes what a keyboard does not type: invisible characters and "smart" punctuation.
export function tidy(text) {
  let out = String(text || '').replace(INVISIBLE, '');
  for (const t of slop.typographic) {
    if (t.from === '—') out = out.replace(/\s*—\s*/g, ', ');
    else out = out.split(t.from).join(t.to);
  }
  return out.replace(/,\s*,/g, ',').replace(/ ,/g, ',').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function stats(text) {
  const t = String(text || '').trim();
  return {
    chars: t.length,
    words: t ? t.split(/\s+/).length : 0,
    sentences: t ? (t.match(/[^.!?\n]+[.!?]+|[^.!?\n]+$/gm) || []).length : 0,
    hashtags: (t.match(/(^|\s)#[\p{L}\d_]+/gu) || []).length,
    emoji: (t.match(EMOJI) || []).length,
    firstLine: (t.split('\n').find((l) => l.trim()) || '').trim(),
  };
}

// Returns a list of { id, level: 'fix' | 'look', detail } for a draft.
// kind: 'post' | 'comment' | 'note' (invite note) | 'message' | 'profile'
export function check(text, kind = 'post') {
  const raw = String(text || '');
  const flags = [];
  const add = (id, level, detail = '') => flags.push({ id, level, detail });
  if (!raw.trim()) return flags;
  const s = stats(raw);

  if (INVISIBLE.test(raw)) add('invisible', 'fix');
  INVISIBLE.lastIndex = 0;
  const typo = slop.typographic.filter((t) => raw.includes(t.from) && ['—', '–', '…', '→'].includes(t.from));
  if (typo.length) add('typography', 'fix', typo.map((t) => t.name.toLowerCase()).join(', '));

  const found = [];
  for (const w of [...STOCK, ...STOCK_NL]) {
    w.rx.lastIndex = 0;
    if (w.rx.test(raw) && !found.some((f) => f.includes(w.find))) found.push(w.find);
  }
  if (found.length) add('stock', 'look', found.slice(0, 8).join(', '));

  for (const st of STRUCTURES) {
    st.rx.lastIndex = 0;
    if (st.id === 'hashtag-wall' || st.id === 'rocket') continue; // covered by the counts below
    const m = st.rx.exec(raw);
    if (m) add('structure', 'look', m[0].trim().slice(0, 80));
  }

  if (/\b(thrilled|excited|delighted|proud) to (announce|share)\b|\bik ben (blij|trots) (om|te)\b/i.test(raw)) add('announce', 'look');
  if (s.emoji > 1) add('emoji', 'fix', String(s.emoji));

  if (kind === 'post') {
    if (s.firstLine.length > 200) add('hookLong', 'fix', String(s.firstLine.length));
    if (s.words < 100) add('postShort', 'look', String(s.words));
    if (s.words > 200) add('postLong', 'look', String(s.words));
    if (s.hashtags > 2) add('hashtags', 'fix', String(s.hashtags));
    if (/https?:\/\/|www\./i.test(raw)) add('link', 'fix');
    if (/\[@|\{\{/.test(raw)) add('placeholder', 'fix');
  }
  if (kind === 'comment') {
    if (s.chars > 150) add('commentLong', 'fix', String(s.chars));
    if (s.sentences > 2) add('commentSentences', 'look', String(s.sentences));
    if (BAD_COMMENT_OPENERS.test(raw)) add('commentOpener', 'fix');
    if (s.hashtags > 0 || /https?:\/\//i.test(raw)) add('commentExtras', 'fix');
    if ((raw.match(/!/g) || []).length > 1) add('exclaim', 'look');
  }
  if (kind === 'note') {
    if (s.chars > 200) add('noteLong', 'fix', String(s.chars));
    if (/\?/.test(raw)) add('noteAsk', 'look');
  }
  if (kind === 'message') {
    if (s.sentences > 5) add('messageLong', 'fix', String(s.sentences));
    if (/\b(job|vacancy|vacature|hire me|baan|stageplek)\b/i.test(raw)) add('messageJob', 'look');
    if (/pick your brain|i'?d love to connect|hope this (message )?finds you well/i.test(raw)) add('messageGeneric', 'fix');
  }
  return flags;
}
