// Every screen. Views are pure: state in, markup out. Actions live in main.js.
import { html, raw } from './dom.js';
import { t, pick, getLang } from './i18n.js';
import { scoreProfile, TEXT_PARTS } from '../lib/score.js';
import { check, stats } from '../lib/check.js';
import * as P from '../lib/prompts.js';
import { taskFor, streak, activeLastWeek, slotFor, progress, chartSeries, searchLinks, WEEK } from '../lib/plan.js';
import { monday, addDays, pretty, daysBetween } from '../lib/dates.js';
import { lessons } from '../data/lessons.js';

const TABS = ['today', 'plan', 'profile', 'learn'];
const lesson = (id) => lessons.find((l) => l.id === id);

// ---------- small parts ----------

function field(label, bind, value, o = {}) {
  const attrs = raw(`data-bind="${bind}"${o.kind ? ` data-kind="${o.kind}"` : ''}${o.max ? ` maxlength="${o.max}"` : ''}`);
  const count = o.count ? html`<span class="count"><span data-count="${bind}">${String(value ?? '').length}</span>${o.count === true ? '' : ` / ${o.count}`}</span>` : '';
  const control = o.area
    ? html`<textarea ${attrs} rows="${o.area}" placeholder="${o.ph || ''}">${value ?? ''}</textarea>`
    : html`<input ${attrs} type="${o.type || 'text'}" inputmode="${o.kind === 'num' ? 'numeric' : 'text'}" value="${value ?? ''}" placeholder="${o.ph || ''}">`;
  return html`<label class="field"><span class="label">${label}${count}</span>${control}${o.hint ? html`<span class="hint">${o.hint}</span>` : ''}</label>`;
}

function seg(path, value, options) {
  return html`<div class="seg" role="group">${options.map(([val, label]) =>
    html`<button type="button" class="${val === value ? 'on' : ''}" aria-pressed="${val === value}" data-act="set" data-path="${path}" data-val="${val}">${label}</button>`)}</div>`;
}

const copyBtn = (arg, label, cls = 'btn primary') => html`<button type="button" class="${cls}" data-act="copy" data-arg="${arg}">${label}</button>`;

function tip(id) {
  const l = lesson(id);
  if (!l) return '';
  return html`<details class="tip"><summary>${t('tip.how')}</summary>
    ${points(l)}</details>`;
}

// A lesson's points: the rule in a few words, then why.
function points(l) {
  return html`<ol class="points">${pick(l.points).map(([lead, rest]) => html`<li><strong>${lead}</strong><span>${rest}</span></li>`)}</ol>`;
}

// The checks on a pasted draft. bind is where the text lives, so "Clean up" can change it.
function checks(text, kind, bind) {
  return html`<div data-live="checks:${bind}">${checksBody(text, kind, bind)}</div>`;
}

function checksBody(text, kind, bind) {
  if (!String(text || '').trim()) return '';
  const flags = check(text, kind);
  const s = stats(text);
  const size = kind === 'post' ? t('check.words', { n: s.words }) : t('check.chars', { n: s.chars });
  const canTidy = flags.some((f) => f.id === 'invisible' || f.id === 'typography');
  return html`<div class="checks">
    <div class="checks-head"><strong>${flags.length ? t('check.found', { n: flags.length }) : t('check.clean')}</strong><span class="muted">${size}</span></div>
    ${flags.length ? html`<ul>${flags.map((f) => html`<li class="${f.level}"><span>${t('flag.' + f.id, { n: f.detail })}</span>${f.detail && ['stock', 'structure', 'typography'].includes(f.id) ? html`<em>${f.detail}</em>` : ''}</li>`)}</ul>` : ''}
    ${canTidy ? html`<button type="button" class="btn small" data-act="tidy" data-arg="${bind}">${t('check.tidy')}</button>` : ''}
  </div>`;
}

const ICON = {
  today: '<path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"/><circle cx="8" cy="8" r="2.8"/>',
  plan: '<rect x="2" y="3" width="12" height="11" rx="2"/><path d="M2 6.5h12M5.2 1.6v2.6M10.8 1.6v2.6"/>',
  profile: '<circle cx="8" cy="5.6" r="2.7"/><path d="M2.6 14c.5-2.7 2.7-4.2 5.4-4.2s4.9 1.5 5.4 4.2"/>',
  learn: '<path d="M8 4.2C6.5 3 4.5 2.600 2 2.800v9.700c2.5-.2 4.5.2 6 1.4 1.5-1.2 3.5-1.600 6-1.4V2.800c-2.5-.2-4.5.2-6 1.4zM8 4.2v9.700"/>',
  check: '<path d="M3.2 8.4l3.100 3.100 6.5-7"/>',
  chev: '<path d="M6 3.5L10.5 8 6 12.5"/>',
  lock: '<rect x="3" y="7" width="10" height="7" rx="2"/><path d="M5.2 7V5a2.800 2.800 0 0 1 5.600 0v2"/>',
};
const icon = (name, cls = '') => raw(`<svg class="ic ${cls}" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`);

function chart(app) {
  const c = chartSeries(app.state.goal, app.state.counts);
  if (!c) return html`<p class="muted small">${t('chart.empty')}</p>`;
  const W = 320, H = 150, L = 34, R = 10, T = 12, B = 22, span = Math.max(1, c.top - c.bottom);
  const x = (v) => L + Math.min(1, v) * (W - L - R);
  const y = (v) => H - B - ((v - c.bottom) / span) * (H - T - B);
  const line = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`).join(' ');
  const last = c.actual[c.actual.length - 1];
  const g = app.state.goal;
  return html`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('chart.aria')}">
    ${[c.bottom, (c.bottom + c.top) / 2, c.top].map((v) => html`<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="chart-grid"/><text x="${L - 6}" y="${y(v) + 3.5}" text-anchor="end" class="chart-label">${Math.round(v)}</text>`)}
    <text x="${L}" y="${H - 5}" class="chart-label">${pretty(g.startDate, getLang())}</text><text x="${W - R}" y="${H - 5}" text-anchor="end" class="chart-label">${pretty(g.date, getLang())}</text>
    <path d="${line(c.plan)}" class="chart-plan"/><path d="${line(c.actual)}" class="chart-actual"/>
    ${c.actual.length > 1 ? html`<circle cx="${x(last.x).toFixed(1)}" cy="${y(last.y).toFixed(1)}" r="3" class="chart-dot"/><text x="${(x(last.x) + 7).toFixed(1)}" y="${(y(last.y) + 4).toFixed(1)}" class="chart-value">${last.y}</text>` : ''}
  </svg>`;
}

// ---------- prompts and messages (used by the copy buttons) ----------

export function promptFor(app, arg) {
  const s = app.state;
  const [kind, id] = arg.split(':');
  const tool = app.ui.tool;
  const v = (k) => tool[k] || '';
  if (kind === 'import') return P.importProfilePrompt();
  if (kind === 'setup') return P.setupPrompt(app.date);
  if (kind === 'rewrite') {
    const current = id === 'role' ? s.profile.roles.find((r) => r.title.trim())?.text || '' : s.profile[id] || '';
    const res = scoreProfile(s.profile, false);
    const misses = res.parts.filter((p) => TEXT_PARTS[p.id] === id).flatMap((p) => p.misses).map((m) => P_MISS(m));
    return P.rewritePrompt(s, id, current, misses);
  }
  const post = s.posts.find((p) => p.id === id);
  if (kind === 'ideas') return P.ideasPrompt(s, post?.topic || '');
  if (kind === 'post' && post) return P.postPrompt(s, post);
  if (kind === 'comment') return P.commentPrompt(s, app.ui.comment.post, app.ui.comment.relation, app.ui.comment.note);
  if (kind === 'tool') {
    if (id === 'invite-note') return P.inviteNotePrompt(s, v('who'), v('reason'));
    if (id === 'cold-message') return P.coldMessagePrompt(s, v('who'), v('reason'), v('ask'));
    if (id === 'coffee-chat') return P.coffeeChatPrompt(s, v('who'), v('topic'));
    if (id === 'pitch') return P.pitchPrompt(s, v('setting'));
    if (id === 'follow-up') return P.followUpPrompt(s, v('who'), v('where'), v('talked'));
  }
  return '';
}
// The check results go into the prompt in English, whatever the screen language is.
import en from '../data/en.js';
const P_MISS = (id) => en['miss.' + id] || id;

export function feedbackText(app) {
  const s = app.state;
  const now = scoreProfile(s.profile, activeLastWeek(s.log, app.date)).total;
  const pr = progress(s.goal, s.counts, app.date);
  const days = Object.keys(s.log).length;
  return [
    'LockedIn feedback',
    `Score: ${s.baseline?.score ?? '?'} → ${now}`,
    `Connections: ${s.baseline?.connections ?? '?'} → ${pr.latest ?? '?'}`,
    `Days done: ${days} · streak: ${streak(s.log, app.date)} · posts published: ${s.posts.filter((p) => p.status === 'posted').length}`,
    `Started: ${s.baseline?.date ?? '?'} · today: ${app.date}`,
    `Changed in LockedIn but not on LinkedIn yet: ${Object.values(s.toPaste).filter(Boolean).length}`,
    '',
    app.ui.feedback.trim() || '(no comment written)',
  ].join('\n');
}

// ---------- shared building blocks ----------

// A screen: a toolbar with the title, then content that fills the window. The window itself never scrolls.
// Five bars for the five weekdays; the last one is the accent.
const brand = () => raw('<div class="brand"><svg viewBox="0 0 23 12" width="23" height="12" aria-hidden="true"><rect x="0" y="0" width="3" height="12" rx="1.5"/><rect x="5" y="0" width="3" height="12" rx="1.5"/><rect x="10" y="0" width="3" height="12" rx="1.5"/><rect x="15" y="0" width="3" height="12" rx="1.5"/><rect class="last" x="20" y="0" width="3" height="12" rx="1.5"/></svg><span>LockedIn</span></div>');

function screen(title, sub, tools, body, cls = '') {
  return html`<section class="screen"><header class="toolbar"><div class="titles"><h1>${title}</h1>${sub ? html`<span class="sub">${sub}</span>` : ''}</div><div class="tools">${tools || ''}</div></header><div class="content ${cls}">${body}</div></section>`;
}

function importBox(app) {
  const r = app.ui.importResult;
  const found = r?.found?.map((f) => (Array.isArray(f) ? t('import.n.' + f[0], { n: f[1] }) : t('import.' + f))).join(', ');
  return html`<div class="split import">
    <div class="routes">
      <div class="route"><h3>${t('import.a.title')}</h3><p class="muted">${t('import.a.body')}</p><div>${copyBtn('setup', t('import.a.copy'), 'btn')}</div></div>
      <div class="route"><h3>${t('import.title')}</h3><p class="muted">${t('import.s1')}</p><div>${copyBtn('import', t('import.copy'), 'btn')}</div></div>
    </div>
    <div class="stack"><label class="field"><span class="label">${t('import.s3')}</span><textarea data-bind="ui.importText" rows="7" placeholder="${t('import.ph')}">${app.ui.importText}</textarea></label>
      <div class="row"><button type="button" class="btn primary" data-act="readImport">${t('import.read')}</button>
      ${r?.error ? html`<span class="warn">${t('import.err.' + r.error)}</span>` : ''}</div>
      ${found ? html`<p class="ok">${t('import.found')} ${found}. ${t(r.full ? 'import.reviewAll' : 'import.review')}</p>` : ''}</div>
  </div>`;
}

function profileForm(app) {
  const p = app.state.profile;
  return html`<div class="split form">
    <div class="stack">
      ${field(t('f.name'), 'profile.name', p.name, { max: 200 })}
      ${field(t('f.headline'), 'profile.headline', p.headline, { area: 2, count: 220, ph: t('f.headline.ph') })}
      ${field(t('f.about'), 'profile.about', p.about, { area: 9, count: true })}
      ${field(t('f.skills'), 'profile.skills', p.skills.join(', '), { kind: 'list', hint: t('f.skills.hint') })}
      <h3>${t('f.ticks')}</h3>
      <div class="ticks">${Object.keys(p.ticks).map((k) => html`<label class="tick"><input type="checkbox" data-bind="profile.ticks.${k}" ${p.ticks[k] ? raw('checked') : ''}><span>${t('tick.' + k)}</span></label>`)}</div>
    </div>
    <div class="stack">
      <h3>${t('f.experience')}</h3><p class="muted small">${t('f.experience.hint')}</p>
      ${p.roles.map((r, i) => html`<div class="entry">
        <div class="grid3">${field(t('f.role.title'), `profile.roles.${i}.title`, r.title)}${field(t('f.role.company'), `profile.roles.${i}.company`, r.company)}${field(t('f.role.period'), `profile.roles.${i}.period`, r.period, { ph: t('f.period.ph') })}</div>
        ${field(t('f.role.text'), `profile.roles.${i}.text`, r.text, { area: 3 })}
        <button type="button" class="link quiet" data-act="removeRow" data-arg="roles" data-i="${i}">${t('f.remove')}</button></div>`)}
      <div><button type="button" class="btn" data-act="addRow" data-arg="roles">${t('f.role.add')}</button></div>
      <h3>${t('f.education')}</h3>
      ${p.education.map((e, i) => html`<div class="entry">
        <div class="grid3">${field(t('f.edu.school'), `profile.education.${i}.school`, e.school)}${field(t('f.edu.degree'), `profile.education.${i}.degree`, e.degree)}${field(t('f.role.period'), `profile.education.${i}.period`, e.period, { ph: t('f.period.ph') })}</div>
        <button type="button" class="link quiet" data-act="removeRow" data-arg="education" data-i="${i}">${t('f.remove')}</button></div>`)}
      <div><button type="button" class="btn" data-act="addRow" data-arg="education">${t('f.edu.add')}</button></div>
    </div>
  </div>`;
}

const PART_LESSON = { headline: 'headline', aboutOpen: 'about', aboutBody: 'about', role: 'experience', experience: 'experience', featured: 'featured' };

function fixPanel(app, part) {
  const s = app.state;
  const section = TEXT_PARTS[part.id];
  const head = html`<div class="detail-head"><h2>${t('part.' + part.id)}</h2><span class="pts">${part.points} / ${part.max}</span></div>`;
  // Text accepted here still has to be pasted on LinkedIn by hand; this stays until the user says it is there.
  const toPaste = section && s.toPaste[section] ? html`<div class="notice"><strong>${t('paste.title')}</strong><p>${t('where.' + section)}</p>
    <div class="row"><button type="button" class="btn" data-act="copyOwn" data-arg="${section}">${t('paste.copy')}</button><button type="button" class="btn primary" data-act="pasted" data-arg="${section}">${t('paste.done')}</button></div></div>` : '';
  if (part.points === part.max) return html`${head}${toPaste}<p class="ok">${t('fix.full')}</p>`;
  const misses = html`<ul class="misses">${part.misses.map((m) => html`<li>${t('miss.' + m)}</li>`)}</ul>`;
  if (!section) {
    const isTick = part.id in s.profile.ticks;
    return html`${head}${misses}<p class="prose">${t('how.' + part.id)}</p>${isTick ? html`<p class="prose where"><span class="label">${t('where.label')}</span>${t('where.' + part.id)}</p>` : ''}${PART_LESSON[part.id] ? tip(PART_LESSON[part.id]) : ''}
      <div>${isTick ? html`<button type="button" class="btn primary" data-act="tick" data-arg="${part.id}">${t('fix.tick')}</button>` : part.id === 'activity' ? '' : html`<button type="button" class="btn" data-act="set" data-path="ui.profileView" data-val="profile">${t('fix.openForm')}</button>`}</div>`;
  }
  // The score reads the first role that has a title; a description cannot be fixed before that role exists.
  const roleAt = s.profile.roles.findIndex((r) => r.title.trim());
  if (section === 'role' && roleAt === -1) return html`${head}${misses}<p class="prose">${t('fix.needRole')}</p>
    <div><button type="button" class="btn primary" data-act="needRole">${t('fix.addRole')}</button></div>`;
  const current = section === 'role' ? s.profile.roles[roleAt].text : s.profile[section];
  const suggestion = app.ui.suggestion[section] || '';
  const trial = JSON.parse(JSON.stringify(s.profile));
  if (section === 'role') trial.roles[roleAt].text = suggestion.trim(); else trial[section] = suggestion.trim();
  const active = activeLastWeek(s.log, app.date);
  const before = scoreProfile(s.profile, active).total, trialScore = scoreProfile(trial, active), after = trialScore.total;
  // What the pasted version still misses, so "nothing flagged" never hides an open check.
  const still = trialScore.parts.filter((p) => TEXT_PARTS[p.id] === section).flatMap((p) => p.misses);
  return html`${head}${toPaste}${misses}
    <div class="row">${copyBtn('rewrite:' + section, t('fix.copy'), 'btn')}${tip(PART_LESSON[part.id])}</div>
    <div class="compare"><div class="stack"><span class="label">${t('fix.now')}</span><p class="quote">${current || t('fix.emptyNow')}</p></div>
      <div class="stack"><label class="field"><span class="label">${t('fix.s2')}</span><textarea data-bind="ui.suggestion.${section}" rows="${section === 'headline' ? 3 : 8}" placeholder="${t('fix.ph')}">${suggestion}</textarea></label>
      ${checks(suggestion, 'profile', `ui.suggestion.${section}`)}</div></div>
    <div class="row" data-live="delta:${section}">${suggestion.trim() ? html`${still.length ? html`<div class="still"><span class="label">${t('fix.still')}</span><ul class="misses">${still.map((m) => html`<li>${t('miss.' + m)}</li>`)}</ul></div>` : ''}<button type="button" class="link quiet" data-act="discardSuggestion" data-arg="${section}">${t('fix.discard')}</button>
      <span class="push ${after > before ? 'ok' : 'muted'}">${t('fix.delta', { a: before, b: after })}</span>
      <button type="button" class="btn primary" data-act="useSuggestion" data-arg="${section}">${t('fix.use')}</button>` : ''}</div>`;
}

// The score as a list on the left and the selected check on the right.
function scoreSplit(app, limit) {
  const s = app.state;
  const res = scoreProfile(s.profile, activeLastWeek(s.log, app.date));
  const list = limit ? res.fixes.slice(0, limit) : res.parts;
  const selected = list.find((p) => p.id === app.ui.fix) || list.find((p) => p.points < p.max) || list[0];
  return html`<div class="master">
    <div class="pane list-pane"><div class="score-head"><div class="score-num"><strong>${res.total}</strong><span>${t('score.of100')}</span></div>
      <div class="bar-track" role="img" aria-label="${t('score.aria', { n: res.total })}"><i style="width:${res.total}%"></i></div>
      <p class="muted small">${s.baseline && s.baseline.score !== res.total ? t('score.since', { a: s.baseline.score, b: res.total }) : t('score.how')}</p></div>
      <h4 class="list-title">${limit ? t('score.setupTop') : t('score.all')}</h4>
      <div class="rows">${list.map((part) => html`<button type="button" class="rowbtn ${selected?.id === part.id ? 'on' : ''}" data-act="fix" data-arg="${part.id}">
        <span class="dot ${part.points === part.max ? 'full' : part.points ? 'half' : 'none'}"></span><span class="grow">${t('part.' + part.id)}</span>${s.toPaste[TEXT_PARTS[part.id]] ? html`<span class="badge warn">${t('paste.badge')}</span>` : ''}<span class="pts">${part.points}/${part.max}</span></button>`)}</div>
      ${limit && !res.fixes.length ? html`<p class="ok">${t('score.nothing')}</p>` : ''}</div>
    <div class="pane detail paper">${selected ? fixPanel(app, selected) : html`<p class="muted">${t('fix.pick')}</p>`}</div>
  </div>`;
}

function voiceForm(app) {
  const v = app.state.voice;
  return html`<div class="stack wide"><p class="muted prose">${t('voice.intro')}</p>
    <div class="grid3">${[0, 1, 2].map((i) => field(t('voice.sample', { n: i + 1 }), `voice.samples.${i}`, v.samples[i], { area: 9, ph: t('voice.ph.' + i) }))}</div>
    <div class="grid3"><div class="field"><span class="label">${t('voice.tone')}</span>${seg('voice.tone', v.tone, [['casual', t('voice.casual')], ['neutral', t('voice.neutral')], ['formal', t('voice.formal')]])}</div>
    <div class="field"><span class="label">${t('voice.emoji')}</span>${seg('voice.emoji', v.emoji, [['none', t('voice.emoji.none')], ['some', t('voice.emoji.some')]])}</div>
    <div class="field"><span class="label">${t('voice.lang')}</span>${seg('voice.postLang', v.postLang, [['en', 'English'], ['nl', 'Nederlands'], ['both', t('voice.both')]])}</div></div>
    <div class="half">${field(t('voice.never'), 'voice.never', v.never, { ph: t('voice.never.ph') })}</div></div>`;
}

function goalForm(app) {
  const s = app.state;
  const pr = progress(s.goal, s.counts, app.date);
  return html`<div class="grid3 wide tops">
    <div class="stack"><h3>${t('goal.title')}</h3><p class="muted small">${t('goal.intro')}</p>
      ${field(t('goal.now'), 'goal.start', s.goal.start, { kind: 'num', ph: t('goal.now.ph') })}${field(t('goal.target'), 'goal.target', s.goal.target, { kind: 'num' })}${field(t('goal.date'), 'goal.date', s.goal.date, { type: 'date' })}
      <p class="small" data-live="pace">${pr.pace ? html`<span class="ok">${t('goal.pace', { n: pr.pace })}</span>` : html`<span class="muted">${t('goal.hint')}</span>`}</p></div>
    <div class="stack"><h3>${t('reach.title')}</h3><p class="muted small">${t('reach.intro')}</p>
      ${field(t('reach.roles'), 'reach.roles', s.reach.roles, { ph: t('reach.roles.ph') })}${field(t('reach.field'), 'reach.field', s.reach.field, { ph: t('reach.field.ph') })}
      ${field(t('reach.school'), 'reach.school', s.reach.school)}${field(t('reach.place'), 'reach.place', s.reach.place)}</div>
    <div class="stack"><h3>${t('topics.title')}</h3><p class="muted small">${t('topics.intro')}</p>
      ${[0, 1, 2].map((i) => field(t('topics.n', { n: i + 1 }), `topics.${i}`, s.topics[i], { ph: t('topics.ph.' + i), max: 120 }))}</div>
  </div>`;
}

function weekList(app) {
  const mon = monday(app.date);
  return html`<div class="rows week">${[0, 1, 2, 3, 4].map((i) => {
    const d = addDays(mon, i);
    return html`<div class="rowline ${d === app.date ? 'now' : ''}"><span class="dname">${pretty(d, getLang(), { weekday: 'short' })}</span><span class="grow">${t('task.' + WEEK[i + 1] + '.short')}</span>${app.state.log[d] ? icon('check', 'ok') : ''}</div>`;
  })}</div>`;
}

// ---------- setup ----------

function setup(app) {
  const s = app.state;
  const step = s.setup.step;
  const hasProfile = !!(s.profile.headline || s.profile.about || s.profile.roles.length);
  const body = [
    () => html`${importBox(app)}<details class="fold" data-fold="editProfile" ${hasProfile || app.ui.editProfile ? raw('open') : ''}><summary>${t('import.byhand')}</summary>${profileForm(app)}</details>`,
    () => voiceForm(app),
    () => scoreSplit(app, 3),
    () => goalForm(app),
    () => html`<div class="split"><div class="stack"><h3>${t('setup.week')}</h3>${weekList(app)}<p class="muted small">${t('setup.weekNote')}</p></div>
      <div class="stack"><h3>${t('setup.rules')}</h3><ul class="plain"><li>${t('setup.rule1')}</li><li>${t('setup.rule2')}</li><li>${t('setup.rule3')}</li></ul></div></div>`,
  ][step]();
  if (!s.setup.seen) return html`<div class="shell setup">
    <aside class="side">${brand()}<div class="side-foot"><p class="muted small">${t('side.private')}</p>${langSwitch(app)}</div></aside>
    <section class="screen"><div class="content pad welcome"><article class="lesson">
      <header><h2>${t('welcome.title')}</h2><p class="lead">${t('welcome.lead')}</p></header>
      <section><h4>${t('welcome.how')}</h4><ol class="points">${[1, 2, 3].map((i) => html`<li><strong>${t(`welcome.${i}.lead`)}</strong><span>${t(`welcome.${i}.rest`)}</span></li>`)}</ol></section>
      <section><h4>${t('welcome.need')}</h4><p>${t('welcome.needBody')}</p><p class="muted">${t('setup.private')} ${t('welcome.backup')}</p></section>
      <div><button type="button" class="btn primary big" data-act="begin">${t('welcome.start')}</button></div></article></div></section></div>`;
  return html`<div class="shell setup">
    <aside class="side">${brand()}
      <ol class="steplist">${[0, 1, 2, 3, 4].map((i) => html`<li class="${i === step ? 'on' : i < step ? 'past' : ''}"><span class="num">${i < step ? icon('check') : i + 1}</span>${t(`setup.${i}.title`)}</li>`)}</ol>
      <div class="side-foot"><p class="muted small">${t('side.private')}</p>${langSwitch(app)}</div></aside>
    <section class="screen"><header class="toolbar"><div class="titles"><h1>${t(`setup.${step}.title`)}</h1><span class="sub">${t(`setup.${step}.lead`)}</span></div></header>
      <div class="content ${step === 2 ? 'flush' : 'pad'}">${body}</div>
      <footer class="actionbar">${step > 0 ? html`<button type="button" class="btn" data-act="step" data-arg="-1">${t('setup.back')}</button>` : ''}
        ${step < 4 ? html`<button type="button" class="btn primary" data-act="step" data-arg="1">${t('setup.next')}</button>` : html`<button type="button" class="btn primary" data-act="finishSetup">${t('setup.start')}</button>`}</footer>
    </section></div>`;
}

// ---------- today ----------

function commentTool(app, doneBtn) {
  const c = app.ui.comment;
  return html`<div class="split">
    <div class="stack">${field(t('comment.post'), 'ui.comment.post', c.post, { area: 8, ph: t('comment.post.ph') })}
      <div class="field"><span class="label">${t('comment.who')}</span>${seg('ui.comment.relation', c.relation, ['colleague', 'classmate', 'known', 'stranger'].map((k) => [k, t('comment.' + k)]))}</div>
      ${field(t('comment.note'), 'ui.comment.note', c.note, { ph: t('comment.note.ph') })}
      <div class="row">${copyBtn('comment', t('comment.copy'), 'btn')}${tip('comments')}</div></div>
    <div class="stack">${field(t('comment.draft'), 'ui.comment.draft', c.draft, { area: 4, count: 150, ph: t('comment.draft.ph') })}
      ${checks(c.draft, 'comment', 'ui.comment.draft')}
      <div class="row end">${c.post || c.draft ? html`<button type="button" class="link quiet" data-act="clearComment">${t('comment.clear')}</button>` : ''}${doneBtn || ''}</div></div>
  </div>`;
}

function numbers(app) {
  const i = app.state.counts.findIndex((c) => c.week === monday(app.date));
  if (i === -1) return '';
  const c = app.state.counts[i];
  return html`<div class="stack" title="${t('num.where')}">${field(t('num.connections'), `counts.${i}.connections`, c.connections, { kind: 'num' })}${field(t('num.views'), `counts.${i}.views`, c.views, { kind: 'num' })}${field(t('num.impressions'), `counts.${i}.impressions`, c.impressions, { kind: 'num' })}</div>`;
}

function builder(app, id, fields, kind, extra) {
  const tool = app.ui.tool;
  return html`<div class="split"><div class="stack">${fields.map(([k, area]) => field(t('tool.' + k), `ui.tool.${k}`, tool[k] || '', { area, ph: t('tool.' + k + '.ph') }))}
    <div class="row">${copyBtn('tool:' + id, t('tool.copy'), 'btn')}</div></div>
    <div class="stack">${field(t('tool.draft'), `ui.tool.draft_${id}`, tool['draft_' + id] || '', { area: 5, count: kind === 'note' ? 200 : true, ph: t('tool.draft.ph') })}
    ${checks(tool['draft_' + id], kind, `ui.tool.draft_${id}`)}${extra || ''}</div></div>`;
}

const BUILDERS = {
  'invite-note': [[['who'], ['reason', 2]], 'note'],
  'cold-message': [[['who'], ['reason', 2], ['ask', 2]], 'message'],
  'coffee-chat': [[['who'], ['topic', 2]], 'message'],
  pitch: [[['setting']], 'profile'],
  'follow-up': [[['who'], ['where'], ['talked', 2]], 'message'],
};

function taskBody(app, task, doneBtn) {
  const s = app.state;
  const slot = slotFor(s.posts, app.date);
  const i = slot ? s.posts.indexOf(slot) : -1;
  const end = html`<div class="row end">${doneBtn}</div>`;
  if (task === 'plan' && slot) return html`<div class="stack narrow">
    ${field(t('post.topic'), `posts.${i}.topic`, slot.topic)}
    <div class="field"><span class="label">${t('post.type')}</span>${seg(`posts.${i}.type`, slot.type, ['story', 'explainer', 'showcase'].map((k) => [k, t('type.' + k)]))}<span class="hint">${t('type.' + slot.type + '.hint')}</span></div>
    ${field(t('post.idea'), `posts.${i}.idea`, slot.idea, { area: 2, ph: t('post.idea.ph') })}
    <div class="row">${copyBtn('ideas:' + slot.id, t('post.ideas'), 'btn')}</div>${end}</div>`;
  if (task === 'comment') return commentTool(app, doneBtn);
  if (task === 'post' && slot) return html`<div class="stack reading"><div class="slot-line"><span class="grow"><strong>${slot.idea || slot.topic || t('post.untitled')}</strong><span class="muted"> · ${t('type.' + slot.type)}</span></span>
    <button type="button" class="btn" data-act="openPost" data-arg="${slot.id}">${t('task.post.open')}</button></div>
    ${field(t('post.draft'), `posts.${i}.draft`, slot.draft, { area: 11, ph: t('post.draft.ph') })}
    ${checks(slot.draft, 'post', `posts.${i}.draft`)}
    <div class="row end">${copyBtn('post:' + slot.id, t('post.copy'), 'btn')}${slot.status === 'posted' ? doneBtn : html`<button type="button" class="btn primary" data-act="posted" data-arg="${slot.id}">${t('post.mark')}</button>`}</div></div>`;
  if (task === 'invite') {
    const links = searchLinks(s.reach);
    return html`<div class="stack">${links.length ? html`<div class="links">${links.map((l) => html`<a href="${l.url}" target="_blank" rel="noopener noreferrer">${l.label} ↗</a>`)}</div>` : html`<p class="muted">${t('task.invite.noReach')}</p>`}
      ${tip('who-to-invite')}<h4>${t('task.invite.note')}</h4>${builder(app, 'invite-note', ...BUILDERS['invite-note'], end)}</div>`;
  }
  return '';
}

function todayView(app) {
  const s = app.state;
  const task = taskFor(app.date);
  const done = !!s.log[app.date];
  const pr = progress(s.goal, s.counts, app.date);
  const n = streak(s.log, app.date);
  const res = scoreProfile(s.profile, activeLastWeek(s.log, app.date));
  const doneBtn = html`<button type="button" class="btn primary" data-act="done" data-arg="${task}">${t('today.markDone')}</button>`;
  // A week in, and every week after: the only copy of this data is this browser.
  const since = (d) => (d ? daysBetween(d, app.date) : Infinity);
  const backupDue = since(s.baseline?.date) >= 5 && since(s.lastExport) >= 7 && since(s.baseline?.date) !== Infinity;
  let nextDay = addDays(app.date, 1);
  while (taskFor(nextDay) === 'rest') nextDay = addDays(nextDay, 1);
  const waiting = Object.values(s.toPaste).filter(Boolean).length;
  const notice = waiting ? html`<button type="button" class="notice as-row" data-act="tab" data-arg="profile"><strong>${t(waiting === 1 ? 'paste.wait1' : 'paste.waitN', { n: waiting })}</strong><span class="link">${t('paste.open')}</span></button>` : '';
  const rest = html`<div class="work paper">${notice}<div class="work-head"><h2>${t('task.rest.title')}</h2></div><p class="muted prose">${t('task.rest.body')}</p>
    <p class="next"><span class="muted">${t('today.nextUp', { day: pretty(nextDay, getLang(), { weekday: 'long' }) })}</span> ${t('task.' + taskFor(nextDay) + '.title')}</p>
    ${res.fixes.length ? html`<div class="stack reading rest-fixes"><h4>${t('rest.fixes')}</h4><div class="rows">${res.fixes.slice(0, 3).map((part) => html`<button type="button" class="rowline as-btn" data-act="openFix" data-arg="${part.id}"><span class="grow">${t('part.' + part.id)}</span><span class="muted small">${t('rest.points', { n: part.max - part.points })}</span></button>`)}</div></div>` : ''}</div>`;
  const work = task === 'rest' ? rest : done
    ? html`<div class="work paper done"><h2>${icon('check', 'ok')} ${t('today.doneTitle')}</h2><p class="muted">${t('today.doneBody')}</p><p class="next"><span class="muted">${t('today.nextUp', { day: pretty(nextDay, getLang(), { weekday: 'long' }) })}</span> ${t('task.' + taskFor(nextDay) + '.title')}</p></div>`
    : html`<div class="work paper">${notice}<div class="work-head"><h2>${t('task.' + task + '.title')}</h2>${task !== 'rest' ? html`<span class="muted small">${t('today.minutes')}</span>` : ''}</div>
        <p class="muted prose">${t(task === 'post' && slotFor(s.posts, app.date)?.status === 'posted' ? 'task.post.posted' : 'task.' + task + '.body')}</p>${taskBody(app, task, doneBtn)}</div>`;
  const rail = html`<aside class="rail" data-live="rail">
    <section><h4>${t('rail.week')}</h4>${weekList(app)}</section>
    <section><div class="rows">
      <div class="rowline"><span class="grow">${t('stat.streak')}</span><strong>${n === 1 ? t('stat.streak1') : t('stat.streakN', { n })}</strong></div>
      <div class="rowline"><span class="grow">${t('stat.connections')}</span>${pr.delta ? html`<span class="${pr.delta > 0 ? 'ok' : 'muted'} small">${pr.delta > 0 ? '+' : ''}${pr.delta}</span>` : ''}<strong>${pr.latest ?? '–'}</strong></div>
      <button type="button" class="rowline as-btn" data-act="tab" data-arg="profile"><span class="grow">${t('stat.score')}</span><span class="muted small">${res.fixes.length ? t('stat.fixes', { n: res.fixes.length }) : t('stat.noFixes')}</span><strong>${res.total}</strong></button></div></section>
    <section><div class="card-head"><h4>${t('chart.title', { n: s.goal.target })}</h4>${pr.reached ? html`<span class="ok small">${t('chart.reached')}</span>` : pr.pace ? html`<span class="muted small">${t('chart.pace', { n: pr.pace })}</span>` : ''}</div>
      ${pr.overdue ? html`<p class="warn small">${t('chart.overdue')}</p>` : ''}${chart(app)}</section>
    ${backupDue ? html`<section><p class="small">${t(s.lastExport ? 'backup.old' : 'backup.none')}</p><div><button type="button" class="btn" data-act="export">${t('data.export')}</button></div></section>` : ''}
  </aside>`;
  const numbersPane = html`<aside class="rail"><section><h4>${t('num.update')}</h4>${numbers(app)}</section></aside>`;
  return screen(pretty(app.date, getLang(), { weekday: 'long', day: 'numeric', month: 'long' }), '', '', html`${work}${task === 'invite' && !done ? html`<div class="rails">${numbersPane}${rail}</div>` : html`<div class="rails">${rail}<details class="fold rail-fold"><summary>${t('num.update')}</summary>${numbers(app)}</details></div>`}`, 'today');
}

// ---------- plan ----------

const postStatus = (p) => (p.status === 'posted' ? 'posted' : p.draft.trim() ? (check(p.draft, 'post').some((f) => f.level === 'fix') ? 'draft' : 'checked') : 'idea');

function planView(app) {
  const s = app.state;
  const first = monday(app.date);
  const slots = s.posts.filter((p) => p.week >= first).slice(0, 4);
  const earlier = s.posts.filter((p) => p.week < first && (p.draft.trim() || p.status === 'posted')).reverse();
  const post = s.posts.find((p) => p.id === app.ui.postId) || slots[0];
  const tools = seg('ui.planView', app.ui.planView, [['posts', t('plan.posts')], ['comment', t('plan.comment')]]);
  if (app.ui.planView === 'comment' || !post) return screen(t('plan.title'), t('task.comment.title'), tools, html`<div class="work">${commentTool(app)}</div>`, 'single');
  const i = s.posts.indexOf(post);
  const row = (p) => { const st = postStatus(p); return html`<button type="button" class="rowbtn tall ${p.id === post.id ? 'on' : ''}" data-act="openPost" data-arg="${p.id}">
    <span class="grow"><span class="small block meta"><span class="muted">${p.week === first ? t('plan.thisWeek') : t('plan.weekOf', { d: pretty(p.week, getLang()) })}</span><span class="status ${st}">${t('status.' + st)}</span></span><span class="block title">${p.idea || p.topic || t('post.untitled')}</span></span></button>`; };
  return screen(t('plan.title'), t('plan.lead'), tools, html`<div class="plan">
    <div class="pane list-pane" data-live="postlist"><div class="rows">${slots.map(row)}</div>${earlier.length ? html`<h4 class="list-title">${t('plan.earlier')}</h4><div class="rows">${earlier.map(row)}</div>` : ''}</div>
    <div class="pane stack"><h4>${t('plan.factsPane')}</h4>
      ${field(t('post.topic'), `posts.${i}.topic`, post.topic)}
      <div class="field"><span class="label">${t('post.type')}</span>${seg(`posts.${i}.type`, post.type, ['story', 'explainer', 'showcase'].map((k) => [k, t('type.' + k)]))}<span class="hint">${t('type.' + post.type + '.hint')}</span></div>
      ${field(t('post.idea'), `posts.${i}.idea`, post.idea, { area: 2, ph: t('post.idea.ph') })}
      <label class="field fill"><span class="label">${t('post.notes')}</span><textarea data-bind="posts.${i}.notes" placeholder="${t('post.notes.ph')}">${post.notes}</textarea><span class="hint">${t('post.notes.hint')}</span></label>
      <div class="row">${copyBtn('post:' + post.id, t('post.copy'), 'btn')}${copyBtn('ideas:' + post.id, t('post.ideas'), 'btn')}${tip('hook')}</div></div>
    <div class="pane stack"><label class="field fill"><span class="label">${t('post.draft')}</span><textarea data-bind="posts.${i}.draft" placeholder="${t('post.draft.ph')}">${post.draft}</textarea></label>
      ${checks(post.draft, 'post', `posts.${i}.draft`)}
      <div class="row end"><button type="button" class="btn ${post.status === 'posted' ? '' : 'primary'}" data-act="posted" data-arg="${post.id}">${t(post.status === 'posted' ? 'post.unmark' : 'post.mark')}</button></div></div>
  </div>`, 'flush');
}

// ---------- profile ----------

function profileView(app) {
  const v = app.ui.profileView;
  const tools = seg('ui.profileView', v, ['score', 'profile', 'voice', 'goal', 'data'].map((k) => [k, t('ptab.' + k)]));
  if (v === 'profile') return screen(t('profile.title'), '', tools, html`${importBox(app)}<div class="rule">${profileForm(app)}</div>`, 'pad');
  if (v === 'voice') return screen(t('profile.title'), '', tools, voiceForm(app), 'pad');
  if (v === 'goal') return screen(t('profile.title'), '', tools, goalForm(app), 'pad');
  if (v === 'data') return screen(t('profile.title'), '', tools, html`<div class="split">
    <div class="stack"><h3>${t('feedback.title')}</h3><p class="muted">${t('feedback.intro')}</p>
      ${field(t('feedback.label'), 'ui.feedback', app.ui.feedback, { area: 5, ph: t('feedback.ph') })}<div>${copyBtn('feedback', t('feedback.copy'), 'btn')}</div></div>
    <div class="stack"><h3>${t('data.title')}</h3><p class="muted">${t('data.intro')}</p>
      <div class="row"><button type="button" class="btn" data-act="export">${t('data.export')}</button>
      <label class="btn">${t('data.import')}<input type="file" accept="application/json,.json" data-act="importFile" hidden></label>
      <button type="button" class="link quiet push" data-act="askReset">${t('data.reset')}</button></div>
      ${app.ui.confirmReset ? html`<div class="confirm"><p>${t('data.resetSure')}</p><div class="row"><button type="button" class="btn" data-act="askReset">${t('data.resetNo')}</button><button type="button" class="btn danger" data-act="reset">${t('data.resetYes')}</button></div></div>` : ''}
      <p class="muted small">${t('credits')}</p></div></div>`, 'pad');
  return screen(t('profile.title'), '', tools, scoreSplit(app, 0), 'flush');
}

// ---------- learn ----------

function learnView(app) {
  const l = lessons.find((x) => x.id === app.ui.learn) || lessons[0];
  const links = l.links || [];
  return screen(t('learn.title'), t('learn.lead'), '', html`<div class="master">
    <div class="pane list-pane">${['start', 'profile', 'content', 'network'].map((g) => html`<h4 class="list-title">${t('learn.group.' + g)}</h4><div class="rows">${lessons.filter((x) => x.group === g).map((x) =>
      html`<button type="button" class="rowbtn ${x.id === l.id ? 'on' : ''}" data-act="learn" data-arg="${x.id}"><span class="grow">${pick(x.title)}</span>${BUILDERS[x.id] ? html`<span class="badge">${t('learn.hasTool')}</span>` : ''}</button>`)}</div>`)}</div>
    <div class="pane detail paper"><article class="lesson">
      <header><h2>${pick(l.title)}</h2><p class="lead">${pick(l.summary)}</p></header>
      <section><h4>${t('learn.do')}</h4>${points(l)}</section>
      <section class="pair"><div><h4>${t('learn.example')}</h4><p class="sample">${pick(l.example)}</p></div>
        <div><h4 class="warn-title">${t('learn.mistake')}</h4><p>${pick(l.mistake)}</p></div></section>
      ${BUILDERS[l.id] ? html`<section><h4>${t('learn.write')}</h4>${builder(app, l.id, ...BUILDERS[l.id])}</section>` : ''}
      ${links.length ? html`<section><h4>${t('learn.watch')}</h4><div class="videos">${links.map((x) => html`<a href="${x.url}" target="_blank" rel="noopener noreferrer"><span>${x.label}</span><small>youtube.com ↗</small></a>`)}</div></section>` : ''}
      <p class="muted small source">${t('learn.source')}</p></article></div>
  </div>`, 'flush');
}

// ---------- shell ----------

function langSwitch(app) {
  return html`<div class="seg mini" role="group" aria-label="Language">${['en', 'nl'].map((l) => html`<button type="button" class="${app.state.lang === l ? 'on' : ''}" data-act="lang" data-arg="${l}">${l.toUpperCase()}</button>`)}</div>`;
}

function toast(app) {
  const x = app.ui.toast;
  if (!x) return '';
  return html`<div class="toast" role="status"><span>${t(x.msg)}</span>${x.undo ? html`<button type="button" class="link" data-act="undo">${t('toast.undo')}</button>` : ''}</div>`;
}

export function view(app) {
  if (!app.state.setup.done) return html`${setup(app)}${toast(app)}`;
  const view_ = { today: todayView, plan: planView, profile: profileView, learn: learnView }[app.ui.tab] || todayView;
  return html`<div class="shell"><aside class="side">${brand()}
    <nav>${TABS.map((k) => html`<button type="button" class="nav ${app.ui.tab === k ? 'on' : ''}" data-act="tab" data-arg="${k}" aria-current="${app.ui.tab === k ? 'page' : 'false'}">${icon(k)}<span>${t('tab.' + k)}</span></button>`)}</nav>
    <div class="side-foot"><p class="muted small">${t('side.private')}</p>${langSwitch(app)}</div></aside>${view_(app)}</div>${toast(app)}`;
}
