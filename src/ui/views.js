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

// Connections against the straight plan line. Positions are percentages, so the chart fills
// whatever room its card has and the text keeps its size.
function chart(app) {
  const g = app.state.goal;
  const st = app.state;
  const c = chartSeries(g, st.counts, st.history, [...st.postDays, ...st.posts.filter((p) => p.status === 'posted' && p.postedOn).map((p) => p.postedOn)]);
  if (!c) return html`<p class="muted small">${t('chart.empty')}</p>`;
  // About four gridlines, on round numbers, whatever the size of the count.
  const rough = Math.max(1, (c.top - c.bottom) / 4), mag = 10 ** Math.floor(Math.log10(rough));
  const step = Math.ceil([1, 2, 2.5, 5, 10].map((k) => k * mag).find((n) => n >= rough));
  const lo = Math.floor(c.bottom / step) * step, hi = Math.max(lo + step, Math.ceil(c.top / step) * step);
  const fx = (v) => Math.min(1, v) * 100, fy = (v) => (1 - (v - lo) / (hi - lo)) * 100;
  const X = (v) => fx(v).toFixed(2) + '%', Y = (v) => fy(v).toFixed(2) + '%';
  const ticks = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);
  const span = Math.max(1, daysBetween(g.startDate, g.date));
  let months = [];
  let [yr, mo] = g.startDate.split('-').map(Number);
  for (let i = 0; i < 60; i++) {
    mo += 1; if (mo > 12) { mo = 1; yr += 1; }
    const d = `${yr}-${String(mo).padStart(2, '0')}-01`;
    if (d >= g.date) break;
    const f = daysBetween(g.startDate, d) / span;
    if (f > 0.1 && f < 0.9) months.push([f, d]);
  }
  if (months.length > 5) months = months.filter((_, i) => i % Math.ceil(months.length / 5) === 0);
  const a = c.actual, last = a[a.length - 1], lang = getLang();
  return html`<div class="chart" role="img" aria-label="${t('chart.aria')}">
    <div class="ch-y">${ticks.map((v) => html`<span style="bottom:${(100 - fy(v)).toFixed(2)}%">${v}</span>`)}</div>
    <div class="ch-plot"><svg aria-hidden="true">
      ${ticks.map((v) => html`<line class="gl" x1="0" x2="100%" y1="${Y(v)}" y2="${Y(v)}"/>`)}
      <line class="pl" x1="0" y1="${Y(g.start)}" x2="100%" y2="${Y(g.target)}"/>
      <circle class="goal-dot" cx="100%" cy="${Y(g.target)}" r="4"/><text class="goal" x="100%" y="${Y(g.target)}" dx="-12" dy="-8" text-anchor="end">${t('dash.goal', { n: g.target })}</text>
      ${c.posts.map((x) => html`<line class="pm" x1="${X(x)}" x2="${X(x)}" y1="0" y2="100%"/><text class="pmt" x="${X(x)}" y="0" dx="6" dy="12">${t('chart.post')}</text>`)}
      ${a.slice(1).map((p, i) => html`<line class="al" x1="${X(a[i].x)}" y1="${Y(a[i].y)}" x2="${X(p.x)}" y2="${Y(p.y)}"/>`)}
      ${a.slice(0, -1).map((p) => html`<circle class="pt" cx="${X(p.x)}" cy="${Y(p.y)}" r="${a.length > 12 ? 2.5 : 3}"/>`)}
      <circle class="halo" cx="${X(last.x)}" cy="${Y(last.y)}" r="12"/><circle class="last" cx="${X(last.x)}" cy="${Y(last.y)}" r="6"/><text class="val" x="${X(last.x)}" y="${Y(last.y)}" dy="-20" text-anchor="${fx(last.x) < 4 ? 'start' : fx(last.x) > 92 ? 'end' : 'middle'}">${last.y}</text>
    </svg></div>
    <div class="ch-x"><span style="left:0">${pretty(g.startDate, lang)}</span>${months.map(([f, d]) => html`<span style="left:${(f * 100).toFixed(2)}%">${pretty(d, lang)}</span>`)}<span style="left:100%">${pretty(g.date, lang)}</span></div>
  </div>`;
}

// The profile score as one thick ring with the number inside.
function ring(total, size) {
  const r = (size - 10) / 2, len = 2 * Math.PI * r;
  return html`<div class="ring" style="width:${size}px;height:${size}px" role="img" aria-label="${t('score.aria', { n: total })}"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle class="rt" cx="${size / 2}" cy="${size / 2}" r="${r}"/><circle class="rv" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-dasharray="${(len * Math.min(100, total) / 100).toFixed(1)} ${len.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg><div class="n"><b>${total}</b><span>${t('score.of100')}</span></div></div>`;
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
  const pr = progress(s.goal, s.counts, app.date, s.history);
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

const brand = () => raw('<div class="brand">LockedIn</div>');

// A screen: a large title, then content that fills the window. The window itself never scrolls.
// near: the tools sit right beside the title instead of in the far corner.
function screen(title, sub, tools, body, cls = '', near = false) {
  return html`<section class="screen"><header class="toolbar"><div class="titles"><div class="title-row"><h1>${title}</h1>${near ? tools || '' : ''}</div>${sub ? html`<span class="sub">${sub}</span>` : ''}</div><div class="tools">${near ? '' : tools || ''}</div></header><div class="content ${cls}">${body}</div></section>`;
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
    <div class="pane list-pane"><div class="score-head">${ring(res.total, 96)}
      <p class="muted">${s.baseline && s.baseline.score !== res.total ? t('score.since', { a: s.baseline.score, b: res.total }) : t('score.how')}</p></div>
      <h4 class="list-title">${limit ? t('score.setupTop') : t('score.all')}</h4>
      <div class="rows">${list.map((part) => html`<button type="button" class="rowbtn ${selected?.id === part.id ? 'on' : ''}" data-act="fix" data-arg="${part.id}">
        <span class="dot ${part.points === part.max ? 'full' : part.points ? 'half' : 'none'}"></span><span class="grow">${t('part.' + part.id)}</span>${s.toPaste[TEXT_PARTS[part.id]] ? html`<span class="badge warn">${t('paste.badge')}</span>` : ''}<span class="pts">${part.points}/${part.max}</span></button>`)}</div>
      ${limit && !res.fixes.length ? html`<p class="ok">${t('score.nothing')}</p>` : ''}</div>
    <div class="pane detail">${selected ? fixPanel(app, selected) : html`<p class="muted">${t('fix.pick')}</p>`}</div>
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
  const pr = progress(s.goal, s.counts, app.date, s.history);
  return html`<div class="grid3 wide tops">
    <div class="stack"><h3>${t('goal.title')}</h3><p class="muted small">${t('goal.intro')}</p>
      ${field(t('goal.now'), 'goal.start', s.goal.start, { kind: 'num', ph: t('goal.now.ph') })}${field(t('goal.target'), 'goal.target', s.goal.target, { kind: 'num' })}${field(t('goal.date'), 'goal.date', s.goal.date, { type: 'date' })}
      <p class="small" data-live="pace">${pr.pace ? html`<span class="ok">${t('goal.pace', { n: pr.pace })}</span>` : html`<span class="muted">${t('goal.hint')}</span>`}</p>
      <details class="fold" data-fold="pastOpen" ${app.ui.pastOpen ? raw('open') : ''}><summary>${t('past.title')}</summary><div class="stack">
        <p class="muted small">${t('past.intro')}</p>
        <label class="field"><span class="label">${t('past.label')}</span><textarea data-bind="ui.pastText" rows="5" placeholder="${t('past.ph')}">${app.ui.pastText}</textarea></label>
        <div class="row"><button type="button" class="btn" data-act="addHistory">${t('past.add')}</button>
          ${app.ui.pastResult?.error ? html`<span class="warn small">${t('past.none')}</span>` : app.ui.pastResult ? html`<span class="ok small">${t('past.added', { n: app.ui.pastResult.counts, p: app.ui.pastResult.posts })}</span>` : ''}</div>
        ${s.history.length ? html`<p class="muted small">${t('past.have', { n: s.history.length, d: pretty(s.history[0].date, getLang()) })} <button type="button" class="link quiet" data-act="clearHistory">${t('past.clear')}</button></p>` : ''}</div></details></div>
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
  const has = !!c.draft.trim();
  return html`<div class="split">
    <div class="stack"><h4>${t('comment.step1')}</h4>${field(t('comment.post'), 'ui.comment.post', c.post, { area: 8, ph: t('comment.post.ph') })}
      <div class="field"><span class="label">${t('comment.who')}</span>${seg('ui.comment.relation', c.relation, ['colleague', 'classmate', 'known', 'stranger'].map((k) => [k, t('comment.' + k)]))}</div>
      ${field(t('comment.note'), 'ui.comment.note', c.note, { ph: t('comment.note.ph') })}
      <div class="row" data-live="comment:copy">${copyBtn('comment', t('comment.copy'), has ? 'btn' : 'btn primary')}${tip('comments')}</div>
      <p class="hint">${t('comment.copy.hint')}</p></div>
    <div class="stack"><h4>${t('comment.step2')}</h4>${field(t('comment.draft'), 'ui.comment.draft', c.draft, { area: 4, count: 150, ph: t('comment.draft.ph') })}
      ${checks(c.draft, 'comment', 'ui.comment.draft')}
      <div class="row end" data-live="comment:end">${c.post || c.draft ? html`<button type="button" class="link quiet" data-act="clearComment">${t('comment.clear')}</button>` : ''}
        <button type="button" class="btn ${has && !doneBtn ? 'primary' : ''}" data-act="copyDraft" data-arg="comment" ${has ? '' : raw('disabled')}>${t('comment.copyOut')}</button>${doneBtn || ''}</div></div>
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
    ${ideasLink(slot)}${end}</div>`;
  if (task === 'comment') return commentTool(app, doneBtn);
  if (task === 'post' && slot) return html`<div class="stack reading"><div class="row"><span class="grow"><strong>${slot.idea || slot.topic || t('post.untitled')}</strong><span class="muted"> · ${t('type.' + slot.type)}</span></span>
    <button type="button" class="btn" data-act="openPost" data-arg="${slot.id}">${t('task.post.open')}</button></div>
    ${field(t('post.notes'), `posts.${i}.notes`, slot.notes, { area: 3, ph: t('post.notes.ph') })}
    ${promptRow(slot)}
    ${field(t('post.draft'), `posts.${i}.draft`, slot.draft, { area: 8, ph: t('post.draft.ph') })}
    ${checks(slot.draft, 'post', `posts.${i}.draft`)}
    ${postRow(slot, doneBtn)}</div>`;
  if (task === 'invite') {
    const links = searchLinks(s.reach);
    return html`<div class="stack">${links.length ? html`<div class="links">${links.map((l) => html`<a href="${l.url}" target="_blank" rel="noopener noreferrer">${l.label} ↗</a>`)}</div>` : html`<p class="muted">${t('task.invite.noReach')}</p>`}
      ${tip('who-to-invite')}<h4>${t('task.invite.note')}</h4>${builder(app, 'invite-note', ...BUILDERS['invite-note'], end)}</div>`;
  }
  return '';
}

function todayView(app) {
  const s = app.state, lang = getLang();
  const task = taskFor(app.date);
  const done = !!s.log[app.date];
  const back = html`<button type="button" class="btn" data-act="set" data-path="ui.todayView" data-val="dash">${t('dash.back')}</button>`;
  if (app.ui.todayView === 'numbers') return screen(t('num.update'), t('num.where'), back, html`<div class="stack narrow">${numbers(app)}</div>`, 'pad');
  if (app.ui.todayView === 'task' && task !== 'rest' && !done) {
    const doneBtn = html`<button type="button" class="btn primary" data-act="done" data-arg="${task}">${t('today.markDone')}</button>`;
    const sub = t(task === 'post' && slotFor(s.posts, app.date)?.status === 'posted' ? 'task.post.posted' : 'task.' + task + '.body');
    return screen(t('task.' + task + '.title'), sub, back, html`<div class="work-grid ${task === 'invite' ? '' : 'one'}"><div class="pane work">${taskBody(app, task, doneBtn)}</div>
      ${task === 'invite' ? html`<div class="pane stack"><h4>${t('num.update')}</h4>${numbers(app)}</div>` : ''}</div>`, 'flush');
  }
  const pr = progress(s.goal, s.counts, app.date, s.history);
  const n = streak(s.log, app.date);
  const res = scoreProfile(s.profile, activeLastWeek(s.log, app.date));
  const mon = monday(app.date);
  const days = [0, 1, 2, 3, 4].map((i) => addDays(mon, i));
  const doneCount = days.filter((d) => s.log[d]).length;
  let nextDay = addDays(app.date, 1);
  while (taskFor(nextDay) === 'rest') nextDay = addDays(nextDay, 1);
  const next = html`<p class="lbl">${t('today.nextUp', { day: pretty(nextDay, lang, { weekday: 'long' }) })} ${t('task.' + taskFor(nextDay) + '.title')}</p>`;
  const weekday = pretty(app.date, lang, { weekday: 'long' });
  const arrow = raw('<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg>');
  const todayCard = task === 'rest'
    ? html`<section class="cell c-today"><p class="lbl">${weekday}</p><div class="task"><h2>${t('task.rest.title')}</h2><div class="go">${next}</div></div></section>`
    : done
      ? html`<section class="cell c-today"><p class="lbl">${weekday}</p><div class="task"><h2>${t('today.doneTitle')}</h2><div class="go">${next}</div></div></section>`
      : html`<section class="cell c-today"><p class="lbl">${weekday}, ${t('today.minutes')}</p><div class="task"><h2>${t('task.' + task + '.title')}</h2>
          <div class="go"><button type="button" class="btn primary big" data-act="set" data-path="ui.todayView" data-val="task">${t('dash.start')}${arrow}</button><span class="lbl">${t('dash.dayOf', { n: days.indexOf(app.date) + 1 })}</span></div></div></section>`;
  // A week in, and every week after: the only copy of this data is this browser.
  const since = (d) => (d ? daysBetween(d, app.date) : Infinity);
  const backupDue = since(s.baseline?.date) >= 5 && since(s.lastExport) >= 7 && since(s.baseline?.date) !== Infinity;
  const slot = slotFor(s.posts, app.date);
  const st = slot ? postStatus(slot) : '';
  const latest = (k) => s.counts.filter((c) => c[k] !== null).sort((a, b) => a.week.localeCompare(b.week)).pop()?.[k];
  const stat = (label, value) => html`<button type="button" class="cell c-num c-stat" data-act="set" data-path="ui.todayView" data-val="numbers"><span class="lbl">${label}</span><span class="fig">${value ?? '–'}</span></button>`;
  const waiting = Object.values(s.toPaste).filter(Boolean).length;
  const gainMax = Math.max(1, ...res.fixes.map((p) => p.max - p.points));
  const ci = s.counts.findIndex((c) => c.week === mon);
  return screen(pretty(app.date, lang, { weekday: 'long', day: 'numeric', month: 'long' }), '', html`<div class="streak"><span class="fig">${n}</span><span class="muted">${t(n === 1 ? 'dash.streak1' : 'dash.streakN')}</span></div>`, html`<div class="dash ${backupDue ? 'has-banner' : ''}">
    ${backupDue ? html`<section class="cell banner"><span>${t(s.lastExport ? 'backup.old' : 'backup.none')}</span><button type="button" class="btn" data-act="export">${t('data.export')}</button></section>` : ''}
    ${todayCard}
    <section class="cell c-week"><div class="head"><h3 class="lbl">${t('rail.week')}</h3><span class="lbl">${t('dash.doneOf', { n: doneCount })}</span></div>
      <ol class="days">${days.map((d, i) => html`<li class="${s.log[d] ? 'done' : ''} ${d === app.date ? 'now' : ''}"><span class="d">${pretty(d, lang, { weekday: 'short' })}</span><span class="w">${t('task.' + WEEK[i + 1] + '.short')}</span><span class="state">${s.log[d] ? icon('check') : d === app.date ? t('tab.today') : ''}</span></li>`)}</ol></section>
    <section class="cell c-chart"><div class="ch-head"><div><p class="lbl">${t('stat.connections')}</p><div class="ch-fig"><span class="big">${pr.latest ?? '–'}</span><span class="${pr.delta > 0 ? 'delta' : 'muted'}">${pr.delta ? t('stat.delta', { n: (pr.delta > 0 ? '+' : '') + pr.delta }) : t('stat.noCount')}</span></div>
      ${app.ui.countEdit && ci !== -1
        ? html`<div class="quick"><input type="text" inputmode="numeric" data-bind="counts.${ci}.connections" data-kind="num" data-focus value="${s.counts[ci].connections ?? ''}" placeholder="${pr.latest ?? ''}" aria-label="${t('dash.countLabel')}"><button type="button" class="btn primary" data-act="set" data-path="ui.countEdit" data-val="">${t('dash.save')}</button></div>`
        : html`<button type="button" class="link quiet update" data-act="set" data-path="ui.countEdit" data-val="1">${t('dash.update')}</button>`}</div>
      <div class="ch-meta"><div class="key"><span><i class="p"></i>${t('chart.plan')}</span><span><i></i>${t('dash.actual')}</span></div>
        <span class="${pr.overdue ? 'warn' : ''}">${pr.reached ? t('chart.reached') : pr.overdue ? t('chart.overdue') : pr.pace ? t('dash.pace', { n: pr.pace }) : ''}</span></div></div>
      ${chart(app)}</section>
    <section class="cell c-score"><button type="button" class="score-top" data-act="tab" data-arg="profile">${ring(res.total, 120)}<div><p class="t">${t('stat.score')}</p>
      ${s.baseline && s.baseline.score !== res.total ? html`<p>${t('dash.was', { n: s.baseline.score })}</p>` : ''}<p>${res.fixes.length ? t('stat.fixes', { n: res.fixes.length }) : t('stat.noFixes')}</p></div></button>
      ${res.fixes.length ? html`<div class="fixes"><h3 class="lbl">${t('dash.fixes')}</h3><div class="fixlist">${res.fixes.slice(0, 5).map((part) => html`<button type="button" class="fixrow" data-act="openFix" data-arg="${part.id}"><span class="name">${t('part.' + part.id)}</span><span class="fbar"><i style="width:${Math.round(((part.max - part.points) / gainMax) * 100)}%"></i></span><span class="gain">+${part.max - part.points}</span></button>`)}</div></div>` : ''}</section>
    ${slot ? html`<button type="button" class="cell c-num c-post" data-act="openPost" data-arg="${slot.id}"><span class="lbl">${t('dash.post')}</span><span class="post-title">${slot.idea || slot.topic || t('post.untitled')}</span><span class="dotline ${st}"><i></i>${t('status.' + st)}</span></button>` : html`<div class="cell c-num c-post"><span class="lbl">${t('dash.post')}</span><span class="muted">${t('post.untitled')}</span></div>`}
    ${stat(t('num.views'), latest('views'))}${stat(t('num.impressions'), latest('impressions'))}
    ${waiting ? html`<button type="button" class="cell c-num c-stat" data-act="tab" data-arg="profile"><span class="lbl">${t('paste.title')}</span><span class="fig">${waiting}<span class="unit">${t(waiting === 1 ? 'dash.texts1' : 'dash.textsN')}</span></span></button>`
      : html`<div class="cell c-num c-stat"><span class="lbl">${t('dash.published')}</span><span class="fig">${s.posts.filter((p) => p.status === 'posted').length}</span></div>`}
  </div>`, 'flush');
}

// ---------- plan ----------

// The next thing to do for a post, shown in the week list.
const postStep = (p) => (p.status === 'posted' ? 'posted' : p.draft.trim() ? (check(p.draft, 'post').some((f) => f.level === 'fix') ? 'fix' : 'ready') : p.notes.trim() ? 'paste' : p.idea.trim() ? 'notes' : 'pick');

// One teal button at a time: the prompt until there is a draft, then the post itself.
function promptRow(post) {
  const lead = !post.draft.trim() && post.status !== 'posted';
  return html`<div class="row" data-live="post:prompt:${post.id}">${copyBtn('post:' + post.id, t('post.copy'), lead ? 'btn primary' : 'btn')}${tip('hook')}</div><p class="hint">${t('post.copy.hint')}</p>`;
}
function postRow(post, doneBtn) {
  const has = !!post.draft.trim();
  const posted = post.status === 'posted';
  return html`<div class="row end" data-live="post:end:${post.id}">
    <button type="button" class="btn ${has && !posted ? 'primary' : ''}" data-act="copyDraft" data-arg="${post.id}" ${has ? '' : raw('disabled')}>${t('post.copyOut')}</button>
    ${posted && doneBtn ? doneBtn : html`<button type="button" class="btn" data-act="posted" data-arg="${post.id}" ${has || posted ? '' : raw('disabled')}>${t(posted ? 'post.unmark' : 'post.mark')}</button>`}</div>`;
}
const ideasLink = (post) => html`<span data-live="post:ideas:${post.id}">${post.idea.trim() ? '' : html`<button type="button" class="link quiet" data-act="copy" data-arg="ideas:${post.id}">${t('post.ideas')}</button>`}</span>`;

const postStatus = (p) => (p.status === 'posted' ? 'posted' : p.draft.trim() ? (check(p.draft, 'post').some((f) => f.level === 'fix') ? 'draft' : 'checked') : 'idea');

function planView(app) {
  const s = app.state;
  const first = monday(app.date);
  const slots = s.posts.filter((p) => p.week >= first).slice(0, 4);
  const earlier = s.posts.filter((p) => p.week < first && (p.draft.trim() || p.status === 'posted')).reverse();
  const post = s.posts.find((p) => p.id === app.ui.postId) || slots[0];
  const tools = seg('ui.planView', app.ui.planView, [['posts', t('plan.posts')], ['comment', t('plan.comment')]]);
  if (app.ui.planView === 'comment' || !post) return screen(t('plan.title'), t('plan.commentLead'), tools, html`<div class="work">${commentTool(app)}</div>`, 'single', true);
  const i = s.posts.indexOf(post);
  const row = (p) => { const st = postStep(p); return html`<button type="button" class="rowbtn tall ${p.id === post.id ? 'on' : ''}" data-act="openPost" data-arg="${p.id}">
    <span class="grow"><span class="small block meta"><span class="muted">${p.week === first ? t('plan.thisWeek') : t('plan.weekOf', { d: pretty(p.week, getLang()) })}</span><span class="status ${st}">${t('step.' + st)}</span></span>
      <span class="block title ${p.idea.trim() ? '' : 'muted'}">${p.idea.trim() || t('post.untitled')}</span>${p.topic ? html`<span class="small block muted">${p.topic}</span>` : ''}</span></button>`; };
  return screen(t('plan.title'), t('plan.lead'), tools, html`<div class="plan">
    <div class="pane list-pane"><h4>${t('plan.pickPane')}</h4><div data-live="postlist"><div class="rows">${slots.map(row)}</div>${earlier.length ? html`<h4 class="list-title">${t('plan.earlier')}</h4><div class="rows">${earlier.map(row)}</div>` : ''}</div></div>
    <div class="pane stack"><h4>${t('plan.factsPane')}</h4>
      ${field(t('post.topic'), `posts.${i}.topic`, post.topic)}
      <div class="field"><span class="label">${t('post.type')}</span>${seg(`posts.${i}.type`, post.type, ['story', 'explainer', 'showcase'].map((k) => [k, t('type.' + k)]))}<span class="hint">${t('type.' + post.type + '.hint')}</span></div>
      ${field(t('post.idea'), `posts.${i}.idea`, post.idea, { area: 2, ph: t('post.idea.ph') })}${ideasLink(post)}
      <label class="field fill"><span class="label">${t('post.notes')}</span><textarea data-bind="posts.${i}.notes" placeholder="${t('post.notes.ph')}">${post.notes}</textarea><span class="hint">${t('post.notes.hint')}</span></label>
      ${promptRow(post)}</div>
    <div class="pane stack"><h4>${t('plan.draftPane')}</h4><label class="field fill"><span class="label">${t('post.draft')}</span><textarea data-bind="posts.${i}.draft" placeholder="${t('post.draft.ph')}">${post.draft}</textarea></label>
      ${checks(post.draft, 'post', `posts.${i}.draft`)}
      ${postRow(post)}</div>
  </div>`, 'flush', true);
}

// ---------- profile ----------

function profileView(app) {
  const v = app.ui.profileView;
  // Goal gets its own pill in front: it is the one people come back to most.
  const tabs = (keys) => seg('ui.profileView', v, keys.map((k) => [k, t('ptab.' + k)]));
  const tools = html`${tabs(['goal'])}${tabs(['score', 'profile', 'voice', 'data'])}`;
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
    <div class="pane detail"><article class="lesson">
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

// The parts of the open tab, listed under it in the sidebar. Today has no parts.
function subnav(app, tab) {
  const item = (on, label, attrs) => html`<button type="button" class="${on ? 'on' : ''}" aria-current="${on ? 'page' : 'false'}" ${raw(attrs)}>${label}</button>`;
  const set = (path, val) => `data-act="set" data-path="${path}" data-val="${val}"`;
  let items = [];
  if (tab === 'plan') items = [['posts', 'plan.posts'], ['comment', 'plan.comment']].map(([val, key]) => item(app.ui.planView === val, t(key), set('ui.planView', val)));
  if (tab === 'profile') items = ['goal', 'score', 'profile', 'voice', 'data'].map((val) => item(app.ui.profileView === val, t('ptab.' + val), set('ui.profileView', val)));
  if (tab === 'learn') {
    const now = (lessons.find((x) => x.id === app.ui.learn) || lessons[0]).group;
    items = ['start', 'profile', 'content', 'network'].filter((g) => lessons.some((x) => x.group === g))
      .map((g) => item(now === g, t('learn.group.' + g), `data-act="learn" data-arg="${lessons.find((x) => x.group === g).id}"`));
  }
  return items.length ? html`<div class="subnav">${items}</div>` : '';
}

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
    <nav>${TABS.map((k) => html`<button type="button" class="nav ${app.ui.tab === k ? 'on' : ''}" data-act="tab" data-arg="${k}" aria-current="${app.ui.tab === k ? 'page' : 'false'}">${icon(k)}<span>${t('tab.' + k)}</span></button>${app.ui.tab === k ? subnav(app, k) : ''}`)}</nav>
    <div class="side-foot"><p class="muted small">${t('side.private')}</p>${langSwitch(app)}</div></aside>${view_(app)}</div>${toast(app)}`;
}
