import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreProfile } from '../src/lib/score.js';
import { check, tidy, stats } from '../src/lib/check.js';
import { parseProfileBlock, extractJson } from '../src/lib/importer.js';
import { taskFor, streak, ensureSlots, progress, chartSeries, searchLinks, parseCounts, countSeries } from '../src/lib/plan.js';
import { normalise, blank, exportFile, importFile } from '../src/lib/store.js';
import { monday, weekday, addDays, daysBetween } from '../src/lib/dates.js';
import * as prompts from '../src/lib/prompts.js';

test('dates: Monday, weekday and day maths', () => {
  assert.equal(monday('2026-12-12'), '2026-12-07'); // a Saturday
  assert.equal(weekday('2026-12-12'), 6);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(daysBetween('2026-12-07', '2026-12-14'), 7);
});

test('score: an empty profile scores 0 and never throws on odd input', () => {
  assert.equal(scoreProfile(blank().profile).total, 0);
  assert.equal(scoreProfile(undefined).total, 0);
  assert.equal(scoreProfile({ roles: [{}], skills: [], education: [{}] }).total, 0);
});

test('score: a complete profile reaches 100', () => {
  const p = {
    name: 'Sam Example',
    headline: 'Software development student building booking tools | Laravel and Shopify | open to a 2027 internship',
    about: 'I build small tools that take boring work off people\'s hands. Right now that is a booking app for a sports club with 240 members.\n\n' + 'x'.repeat(300) + '\n\nSend me a message if you want to talk about it.',
    roles: [
      { title: 'Junior developer', company: 'Acme', text: 'Built the order sync between the web shop and the ERP.\nCut manual order entry from 40 to 5 a week.\nWrote the first tests for the import, which now run on every deploy of the project.' },
      { title: 'Shop assistant', company: 'Corner', text: 'Ran the Saturday shift.' },
    ],
    education: [{ school: 'Example University', degree: 'BSc Business IT' }],
    skills: ['PHP', 'Laravel', 'Git', 'SQL', 'Shopify'],
    ticks: { photo: true, banner: true, featured: true, contact: true, recommendation: true },
  };
  const r = scoreProfile(p, true);
  assert.equal(r.total, 100, JSON.stringify(r.fixes));
  assert.equal(r.parts.reduce((n, x) => n + x.max, 0), 100);
});

test('score: a default headline and a buzzword opening lose points and say why', () => {
  const r = scoreProfile({ name: 'Sam', headline: 'Student at Example University', about: 'Sam is a passionate student.', roles: [], education: [], skills: [], ticks: {} });
  const head = r.parts.find((x) => x.id === 'headline');
  assert.ok(head.misses.includes('headline.default'));
  assert.ok(head.misses.includes('headline.short'));
  const open = r.parts.find((x) => x.id === 'aboutOpen');
  assert.deepEqual(open.misses.sort(), ['about.buzz', 'about.name']);
  assert.equal(r.fixes[0].max - r.fixes[0].points >= r.fixes[1].max - r.fixes[1].points, true);
});

test('check: tidy removes invisible characters and smart punctuation', () => {
  assert.equal(tidy('Hello​ world — it’s “fine”…'), 'Hello world, it\'s "fine"...');
});

test('check: a post is flagged for hook, hashtags, links and stock words', () => {
  const long = 'A'.repeat(210) + '\n\nWe leverage a robust tool. #a #b #c https://example.com';
  const ids = check(long, 'post').map((f) => f.id);
  for (const id of ['hookLong', 'hashtags', 'link', 'stock', 'postShort']) assert.ok(ids.includes(id), id);
  assert.deepEqual(check('', 'post'), []);
});

test('check: a clean short post only gets the length note', () => {
  const ids = check('I broke the build on my second day.\n\nNobody was angry. Someone showed me the log.', 'post').map((f) => f.id);
  assert.deepEqual(ids, ['postShort']);
});

test('check: comment, note and message rules', () => {
  assert.ok(check('Great post, thanks for sharing!', 'comment').some((f) => f.id === 'commentOpener'));
  assert.ok(check('x'.repeat(151), 'comment').some((f) => f.id === 'commentLong'));
  assert.ok(check('y'.repeat(201), 'note').some((f) => f.id === 'noteLong'));
  assert.ok(check("Hi, I'd love to connect and pick your brain.", 'message').some((f) => f.id === 'messageGeneric'));
  assert.equal(stats('One. Two? Three!').sentences, 3);
});

test('importer: reads JSON inside a code block with text around it and curly quotes', () => {
  const text = 'Here you go:\n```json\n{ “name”: "Sam", "headline": "Student …see more", "skills": "PHP, Git", "roles": [{"title":"Intern","company":"Acme","description":"Did things"},], }\n```\nHope that helps';
  const r = parseProfileBlock(text);
  assert.equal(r.profile.name, 'Sam');
  assert.equal(r.profile.headline, 'Student');
  assert.deepEqual(r.profile.skills, ['PHP', 'Git']);
  assert.equal(r.profile.roles[0].text, 'Did things');
});

test('importer: says what went wrong', () => {
  assert.equal(parseProfileBlock('https://www.linkedin.com/in/someone').error, 'link');
  assert.equal(parseProfileBlock('   ').error, 'empty');
  assert.equal(parseProfileBlock('just some words').error, 'unreadable');
  assert.equal(parseProfileBlock('{"foo": 1}').error, 'unreadable');
  assert.equal(extractJson('[1,2]'), null);
});

test('plan: the week, the streak and the slots', () => {
  assert.equal(taskFor('2026-12-07'), 'plan');
  assert.equal(taskFor('2026-12-11'), 'invite');
  assert.equal(taskFor('2026-12-12'), 'rest');
  const log = { '2026-12-10': 'comment', '2026-12-11': 'invite', '2026-12-14': 'plan' };
  assert.equal(streak(log, '2026-12-14'), 3); // the weekend does not break it
  assert.equal(streak(log, '2026-12-15'), 3); // today not done yet
  assert.equal(streak(log, '2026-12-16'), 0); // Tuesday was missed
  const slots = ensureSlots([], ['A', 'B', ''], '2026-12-12');
  assert.equal(slots.length, 4);
  assert.deepEqual(slots.map((s) => s.week), ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
  assert.deepEqual(slots.map((s) => s.topic), ['A', 'B', 'A', 'B']);
  assert.equal(ensureSlots(slots, ['A'], '2026-12-12').length, 4);
});

test('plan: progress, chart and search links', () => {
  const goal = { target: 500, date: '2027-03-01', start: 200, startDate: '2026-12-07' };
  const pr = progress(goal, [{ week: '2026-12-07', connections: 230 }], '2026-12-14');
  assert.equal(pr.latest, 230);
  assert.equal(pr.delta, 30);
  assert.equal(pr.left, 270);
  assert.equal(pr.pace, 25);
  assert.equal(progress({ target: 500, date: '', start: null }, [], '2026-12-14').latest, null);
  assert.equal(chartSeries({ start: null }, []), null);
  assert.equal(chartSeries(goal, [{ week: '2026-12-07', connections: 230 }]).actual.length, 2);
  const links = searchLinks({ roles: 'data analyst, product owner', field: 'e-commerce', school: 'Example University', place: '' });
  assert.equal(links.length, 3);
  assert.ok(links[0].url.startsWith('https://www.linkedin.com/search/results/people/?keywords=data%20analyst'));
  assert.deepEqual(searchLinks({ roles: '', field: '', school: '', place: '' }), []);
});

test('store: broken data still loads and an export round-trips', () => {
  for (const junk of [null, 42, 'x', [], { profile: 'no', posts: [{}, null, { week: 'bad' }], counts: 'x', log: [], topics: {}, voice: { samples: 'x' } }]) {
    const s = normalise(junk);
    assert.equal(s.v, 1);
    assert.equal(s.topics.length, 3);
    assert.equal(s.posts.length, 0);
  }
  const s = blank();
  s.profile.headline = '<img src=x onerror=alert(1)>';
  assert.equal(importFile(exportFile(s)).profile.headline, s.profile.headline);
  assert.equal(importFile('{"state":{}}'), null);
  assert.equal(importFile('nope'), null);
});

test('prompts: every builder returns text and carries the voice and the facts', () => {
  const s = blank();
  s.profile.name = 'Sam Example';
  s.voice.samples[0] = 'ok so I finally fixed it';
  const post = { topic: 'T', type: 'story', idea: 'I', notes: 'N' };
  const all = [
    prompts.importProfilePrompt(), prompts.rewritePrompt(s, 'headline', 'Student', ['too short']), prompts.rewritePrompt(s, 'about', ''),
    prompts.rewritePrompt(s, 'role', 'x'), prompts.ideasPrompt(s, 'T'), prompts.postPrompt(s, post), prompts.commentPrompt(s, 'post', 'stranger', ''),
    prompts.inviteNotePrompt(s, '', ''), prompts.coldMessagePrompt(s, '', '', ''), prompts.coffeeChatPrompt(s, '', ''), prompts.pitchPrompt(s, ''), prompts.followUpPrompt(s, '', '', ''),
  ];
  for (const p of all) assert.ok(typeof p === 'string' && p.length > 200 && !p.includes('undefined'));
  assert.ok(all[5].includes('ok so I finally fixed it') && all[5].includes('Sam Example'));
});

test('import: the long block from a browser assistant fills the rest of the setup', async () => {
  const { parseProfileBlock } = await import('../src/lib/importer.js');
  const res = parseProfileBlock('Here you go:\n```json\n' + JSON.stringify({
    name: 'Sam Example', headline: 'Student',
    checks: { photo: true, banner: 'yes', featured: false, nonsense: true },
    connections: '722 connections',
    voice: { samples: ['line one\nline two', '', 'third'], tone: 'Casual', emoji: 'lots', postLang: 'nl' },
    goal: { target: 1000, date: '2027-12-31' },
    reach: { roles: ['data analyst', 'product owner'], field: 'e-commerce' },
    topics: ['a', 'b', 'c', 'd'],
  }) + '\n```');
  assert.equal(res.error, undefined);
  assert.deepEqual(res.extras.ticks, { photo: true, banner: true, featured: false });
  assert.equal(res.extras.connections, 722);
  assert.deepEqual(res.extras.voice, { tone: 'casual', postLang: 'nl', samples: ['line one\nline two', 'third'] });
  assert.deepEqual(res.extras.goal, { target: 1000, date: '2027-12-31' });
  assert.equal(res.extras.reach.roles, 'data analyst, product owner');
  assert.equal(res.extras.topics.length, 3);
});

test('import: a profile-only block has no extras and junk extras are skipped', async () => {
  const { parseProfileBlock } = await import('../src/lib/importer.js');
  const res = parseProfileBlock(JSON.stringify({ headline: 'x', voice: 'loud', goal: { date: 'soon' }, connections: -4, topics: 'none' }));
  assert.deepEqual(res.extras, {});
});

test('store: old data gets the new fields, and a finished setup counts as welcomed', async () => {
  const { normalise } = await import('../src/lib/store.js');
  const s = normalise({ setup: { done: true, step: 4 }, toPaste: { about: 1, junk: true }, lastExport: 'yesterday' });
  assert.equal(s.setup.seen, true);
  assert.deepEqual(s.toPaste, { headline: false, about: true, role: false });
  assert.equal(s.lastExport, '');
  assert.equal(normalise({}).setup.seen, false);
});

test('earlier counts: pasted lines are read, dated counts win over the weekly one, post days are marked', () => {
  const rows = parseCounts('2026-11-15 206\n17-11-2026: 255 post\nno date 300\n2026-11-20 post\n2026-13-40 5\n1 Dec 2026 1.204');
  assert.deepEqual(rows, [{ date: '2026-11-15', n: 206, post: false }, { date: '2026-11-17', n: 255, post: true }, { date: '2026-11-20', n: null, post: true }]);
  const history = [{ date: '2026-11-15', n: 206 }, { date: '2026-11-17', n: 255 }];
  const counts = [{ week: '2026-11-16', connections: 999 }, { week: '2026-11-23', connections: 402 }];
  assert.deepEqual(countSeries(counts, history).map((p) => p.n), [206, 255, 402]);
  const goal = { start: 206, startDate: '2026-11-15', target: 750, date: '2026-12-31' };
  const c = chartSeries(goal, counts, history, ['2026-11-17', '2026-11-17', '2025-01-01']);
  assert.equal(c.actual.length, 3);
  assert.equal(c.posts.length, 1);
  assert.equal(progress(goal, counts, '2026-11-28', history).latest, 402);
  const s = normalise({ history: [{ date: '2026-11-15', n: '206' }, { date: 'x', n: 1 }], postDays: ['2026-11-17', 5] });
  assert.equal(s.history.length, 1);
  assert.deepEqual(s.postDays, ['2026-11-17']);
});
