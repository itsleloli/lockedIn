import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import en from '../src/data/en.js';
import nl from '../src/data/nl.js';
import { lessons } from '../src/data/lessons.js';

test('text: Dutch and English have the same keys, and none is empty', () => {
  assert.deepEqual(Object.keys(nl).filter((k) => !(k in en)), [], 'only in nl.js');
  assert.deepEqual(Object.keys(en).filter((k) => !(k in nl)), [], 'only in en.js');
  for (const [name, dict] of [['en', en], ['nl', nl]]) {
    assert.deepEqual(Object.keys(dict).filter((k) => !String(dict[k]).trim()), [], `empty in ${name}.js`);
  }
});

test('text: a sentence fills the same {placeholders} in both languages', () => {
  const holes = (s) => [...String(s).matchAll(/(?<!\{)\{(\w+)\}(?!\})/g)].map((m) => m[1]).sort().join(',');
  assert.deepEqual(Object.keys(en).filter((k) => holes(en[k]) !== holes(nl[k])), []);
});

test('text: every key the screens ask for by name exists', () => {
  const missing = [];
  for (const file of ['src/ui/views.js', 'src/ui/main.js']) {
    const code = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    for (const m of code.matchAll(/\bt\('([A-Za-z0-9.-]+)'[,)]/g)) if (!(m[1] in en)) missing.push(`${file}: ${m[1]}`);
  }
  assert.deepEqual(missing, []);
});

test('text: every lesson card is complete in both languages', () => {
  for (const l of lessons) {
    for (const part of ['title', 'summary', 'example', 'mistake']) {
      for (const lang of ['en', 'nl']) assert.ok(String(l[part]?.[lang] || '').trim(), `${l.id}.${part}.${lang}`);
    }
    assert.equal(l.points.en.length, l.points.nl.length, `${l.id}.points`);
  }
});
