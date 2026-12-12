// Every screen. Views are pure: state in, markup out. Actions live in main.js.
import { html, raw } from './dom.js';
import { t, pick, getLang } from './i18n.js';
import { scoreProfile, TEXT_PARTS } from '../lib/score.js';
import { check, stats } from '../lib/check.js';
import * as P from '../lib/prompts.js';
import { taskFor, streak, activeLastWeek, slotFor, progress, chartSeries, searchLinks, WEEK } from '../lib/plan.js';
import { monday, addDays, pretty } from '../lib/dates.js';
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
  return html`<details class="tip"><summary>${t('tip.how')}: ${pick(l.title)}</summary>
    <ul>${pick(l.points).map((p) => html`<li>${p}</li>`)}</ul>
    <p class="example"><span class="tag">${t('learn.example')}</span> ${pick(l.example)}</p></details>`;
}

// The checks on a pasted draft. bind is where the text lives, so "Clean up" can change it.
function checks(text, kind, bind) {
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

function ring(score, size = 132) {
  const r = 54, c = 2 * Math.PI * r;
  return html`<svg class="ring" width="${size}" height="${size}" viewBox="0 0 132 132" role="img" aria-label="${t('score.aria', { n: score })}">
    <circle cx="66" cy="66" r="${r}" class="ring-track"/><circle cx="66" cy="66" r="${r}" class="ring-fill" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - score / 100)}" transform="rotate(-90 66 66)"/>
    <text x="66" y="64" text-anchor="middle" class="ring-num">${score}</text><text x="66" y="84" text-anchor="middle" class="ring-sub">${t('score.of100')}</text></svg>`;
}

function chart(app) {
  const c = chartSeries(app.state.goal, app.state.counts);
  if (!c) return html`<p class="muted">${t('chart.empty')}</p>`;
  const W = 640, H = 170, pad = 14, span = Math.max(1, c.top - c.bottom);
  const x = (v) => pad + Math.min(1, v) * (W - pad * 2);
  const y = (v) => H - pad - ((v - c.bottom) / span) * (H - pad * 2);
  const line = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`).join(' ');
  return html`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('chart.aria')}">
    <path d="${line(c.plan)}" class="chart-plan"/><path d="${line(c.actual)}" class="chart-actual"/>
    ${c.actual.map((p) => html`<circle cx="${x(p.x).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="4" class="chart-dot"/>`)}
  </svg><div class="chart-legend"><span><i class="key actual"></i>${t('chart.you')}</span><span><i class="key plan"></i>${t('chart.plan')}</span><span class="muted">${app.state.goal.start} → ${app.state.goal.target}</span></div>`;
}

// ---------- prompts and messages (used by the copy buttons) ----------

export function promptFor(app, arg) {
  const s = app.state;
  const [kind, id] = arg.split(':');
  const tool = app.ui.tool;
  const v = (k) => tool[k] || '';
  if (kind === 'import') return P.importProfilePrompt();
  if (kind === 'rewrite') {
    const current = id === 'role' ? s.profile.roles[0]?.text || '' : s.profile[id] || '';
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
    `Started: ${s.baseline?.date ?? '?'}`,
    '',
    app.ui.feedback.trim() || '(no comment written)',
  ].join('\n');
}

// ---------- profile form and score ----------

function importBox(app) {
  const r = app.ui.importResult;
  const found = r?.found?.map((f) => (Array.isArray(f) ? t('import.n.' + f[0], { n: f[1] }) : t('import.' + f))).join(', ');
  return html`<div class="card">
    <h3>${t('import.title')}</h3>
    <ol class="steps">
      <li><strong>${t('import.s1')}</strong><span>${t('import.s1b')}</span></li>
      <li><strong>${t('import.s2')}</strong><span>${t('import.s2b')}</span><div>${copyBtn('import', t('import.copy'), 'btn')}</div></li>
      <li><strong>${t('import.s3')}</strong>
        <textarea data-bind="ui.importText" rows="4" placeholder="${t('import.ph')}">${app.ui.importText}</textarea>
        <div class="row"><button type="button" class="btn primary" data-act="readImport">${t('import.read')}</button>
        ${r?.error ? html`<span class="warn">${t('import.err.' + r.error)}</span>` : ''}${found ? html`<span class="ok">${t('import.found')} ${found}. ${t('import.review')}</span>` : ''}</div></li>
    </ol>
    <p class="muted small">${t('import.byhand')}</p>
  </div>`;
}

function profileForm(app) {
  const p = app.state.profile;
  return html`<div class="card form">
    <div class="grid2">${field(t('f.name'), 'profile.name', p.name, { max: 200 })}<span></span></div>
    ${field(t('f.headline'), 'profile.headline', p.headline, { area: 2, count: 220, ph: t('f.headline.ph') })}
    ${field(t('f.about'), 'profile.about', p.about, { area: 8, count: true, hint: t('f.about.hint') })}
    <h4>${t('f.experience')}</h4><p class="muted small">${t('f.experience.hint')}</p>
    ${p.roles.map((r, i) => html`<div class="sub">
      <div class="grid3">${field(t('f.role.title'), `profile.roles.${i}.title`, r.title)}${field(t('f.role.company'), `profile.roles.${i}.company`, r.company)}${field(t('f.role.period'), `profile.roles.${i}.period`, r.period, { ph: t('f.period.ph') })}</div>
      ${field(t('f.role.text'), `profile.roles.${i}.text`, r.text, { area: 4 })}
      <button type="button" class="link quiet" data-act="removeRow" data-arg="roles" data-i="${i}">${t('f.remove')}</button></div>`)}
    <button type="button" class="btn small" data-act="addRow" data-arg="roles">${t('f.role.add')}</button>
    <h4>${t('f.education')}</h4>
    ${p.education.map((e, i) => html`<div class="sub">
      <div class="grid3">${field(t('f.edu.school'), `profile.education.${i}.school`, e.school)}${field(t('f.edu.degree'), `profile.education.${i}.degree`, e.degree)}${field(t('f.role.period'), `profile.education.${i}.period`, e.period, { ph: t('f.period.ph') })}</div>
      <button type="button" class="link quiet" data-act="removeRow" data-arg="education" data-i="${i}">${t('f.remove')}</button></div>`)}
    <button type="button" class="btn small" data-act="addRow" data-arg="education">${t('f.edu.add')}</button>
    ${field(t('f.skills'), 'profile.skills', p.skills.join(', '), { kind: 'list', hint: t('f.skills.hint') })}
    <h4>${t('f.ticks')}</h4><p class="muted small">${t('f.ticks.hint')}</p>
    <div class="ticks">${Object.keys(p.ticks).map((k) => html`<label class="tick"><input type="checkbox" data-bind="profile.ticks.${k}" ${p.ticks[k] ? raw('checked') : ''}><span>${t('tick.' + k)}</span></label>`)}</div>
  </div>`;
}

const PART_LESSON = { headline: 'headline', aboutOpen: 'about', aboutBody: 'about', role: 'experience', experience: 'experience', featured: 'featured' };

function fixPanel(app, part) {
  const s = app.state;
  const section = TEXT_PARTS[part.id];
  const intro = html`<ul class="misses">${part.misses.map((m) => html`<li>${t('miss.' + m)}</li>`)}</ul>`;
  if (!section) {
    const isTick = part.id in s.profile.ticks;
    return html`<div class="fix">${intro}<p>${t('how.' + part.id)}</p>${PART_LESSON[part.id] ? tip(PART_LESSON[part.id]) : ''}
      ${isTick ? html`<button type="button" class="btn" data-act="tick" data-arg="${part.id}">${t('fix.tick')}</button>` : part.id === 'activity' ? '' : html`<button type="button" class="btn" data-act="editProfile">${t('fix.openForm')}</button>`}</div>`;
  }
  const current = section === 'role' ? s.profile.roles[0]?.text || '' : s.profile[section];
  const suggestion = app.ui.suggestion[section] || '';
  let compare = '';
  if (suggestion.trim()) {
    const trial = JSON.parse(JSON.stringify(s.profile));
    if (section === 'role') { if (!trial.roles.length) trial.roles.push({ title: '', company: '', period: '', text: '' }); trial.roles[0].text = suggestion.trim(); } else trial[section] = suggestion.trim();
    const active = activeLastWeek(s.log, app.date);
    const before = scoreProfile(s.profile, active).total, after = scoreProfile(trial, active).total;
    compare = html`<div class="compare"><div><span class="tag">${t('fix.now')}</span><p>${current || t('fix.emptyNow')}</p></div><div><span class="tag accent">${t('fix.new')}</span><p>${suggestion.trim()}</p></div></div>
      ${checks(suggestion, 'profile', `ui.suggestion.${section}`)}
      <div class="row"><button type="button" class="btn primary" data-act="useSuggestion" data-arg="${section}">${t('fix.use')}</button>
      <span class="${after > before ? 'ok' : 'muted'}">${t('fix.delta', { a: before, b: after })}</span>
      <button type="button" class="link quiet push" data-act="discardSuggestion" data-arg="${section}">${t('fix.discard')}</button></div>`;
  }
  return html`<div class="fix">${intro}${tip(PART_LESSON[part.id])}
    <ol class="steps"><li><strong>${t('fix.s1')}</strong><div>${copyBtn('rewrite:' + section, t('fix.copy'), 'btn')}</div></li>
    <li><strong>${t('fix.s2')}</strong><textarea data-bind="ui.suggestion.${section}" rows="${section === 'headline' ? 2 : 6}" placeholder="${t('fix.ph')}">${suggestion}</textarea></li></ol>
    ${compare}</div>`;
}

function scoreCard(app, limit) {
  const s = app.state;
  const res = scoreProfile(s.profile, activeLastWeek(s.log, app.date));
  const list = limit ? res.fixes.slice(0, limit) : res.parts;
  return html`<div class="card score">
    <div class="score-head">${ring(res.total)}<div><h3>${t(res.total >= 80 ? 'score.high' : res.total >= 50 ? 'score.mid' : 'score.low')}</h3>
      <p class="muted">${t('score.how')}</p>${s.baseline && s.baseline.score !== res.total ? html`<p class="ok">${t('score.since', { a: s.baseline.score, b: res.total })}</p>` : ''}</div></div>
    <h4>${limit ? t('score.top', { n: list.length }) : t('score.all')}</h4>
    <div class="list">${list.map((part) => html`<div class="item ${app.ui.fix === part.id ? 'open' : ''}">
      <button type="button" class="item-head" data-act="fix" data-arg="${part.id}" aria-expanded="${app.ui.fix === part.id}">
        <span class="dot ${part.points === part.max ? 'full' : part.points ? 'half' : 'none'}"></span><span class="grow">${t('part.' + part.id)}</span>
        <span class="pts">${part.points} / ${part.max}</span><span class="chev" aria-hidden="true">›</span></button>
      ${app.ui.fix === part.id ? (part.points === part.max ? html`<div class="fix"><p class="ok">${t('fix.full')}</p></div>` : fixPanel(app, part)) : ''}</div>`)}</div>
    ${limit && !res.fixes.length ? html`<p class="ok">${t('score.nothing')}</p>` : ''}
  </div>`;
}

function voiceForm(app) {
  const v = app.state.voice;
  return html`<div class="card form">
    <p class="muted">${t('voice.intro')}</p>
    ${[0, 1, 2].map((i) => field(t('voice.sample', { n: i + 1 }), `voice.samples.${i}`, v.samples[i], { area: 4, ph: t('voice.ph.' + i) }))}
    <div class="grid3"><div class="field"><span class="label">${t('voice.tone')}</span>${seg('voice.tone', v.tone, [['casual', t('voice.casual')], ['neutral', t('voice.neutral')], ['formal', t('voice.formal')]])}</div>
    <div class="field"><span class="label">${t('voice.emoji')}</span>${seg('voice.emoji', v.emoji, [['none', t('voice.emoji.none')], ['some', t('voice.emoji.some')]])}</div>
    <div class="field"><span class="label">${t('voice.lang')}</span>${seg('voice.postLang', v.postLang, [['en', 'English'], ['nl', 'Nederlands'], ['both', t('voice.both')]])}</div></div>
    ${field(t('voice.never'), 'voice.never', v.never, { ph: t('voice.never.ph') })}
  </div>`;
}

function goalForm(app) {
  const s = app.state;
  const pr = progress(s.goal, s.counts, app.date);
  return html`<div class="card form">
    <h3>${t('goal.title')}</h3>
    <div class="grid3">${field(t('goal.now'), 'goal.start', s.goal.start, { kind: 'num', ph: t('goal.now.ph') })}${field(t('goal.target'), 'goal.target', s.goal.target, { kind: 'num' })}${field(t('goal.date'), 'goal.date', s.goal.date, { type: 'date' })}</div>
    ${pr.pace ? html`<p class="ok">${t('goal.pace', { n: pr.pace })}</p>` : html`<p class="muted small">${t('goal.hint')}</p>`}
    <h3>${t('reach.title')}</h3><p class="muted">${t('reach.intro')}</p>
    <div class="grid2">${field(t('reach.roles'), 'reach.roles', s.reach.roles, { ph: t('reach.roles.ph') })}${field(t('reach.field'), 'reach.field', s.reach.field, { ph: t('reach.field.ph') })}
    ${field(t('reach.school'), 'reach.school', s.reach.school)}${field(t('reach.place'), 'reach.place', s.reach.place)}</div>
    <h3>${t('topics.title')}</h3><p class="muted">${t('topics.intro')}</p>
    <div class="grid3">${[0, 1, 2].map((i) => field(t('topics.n', { n: i + 1 }), `topics.${i}`, s.topics[i], { ph: t('topics.ph.' + i), max: 120 }))}</div>
  </div>`;
}

function weekStrip(app) {
  const mon = monday(app.date);
  return html`<div class="week">${[0, 1, 2, 3, 4].map((i) => {
    const d = addDays(mon, i);
    return html`<div class="day ${d === app.date ? 'now' : ''} ${app.state.log[d] ? 'done' : ''}"><span class="dname">${pretty(d, getLang(), { weekday: 'short' })}</span><span class="dtask">${t('task.' + WEEK[i + 1] + '.short')}</span></div>`;
  })}</div>`;
}

// ---------- setup ----------

function setup(app) {
  const s = app.state;
  const step = s.setup.step;
  const body = [
    () => html`${importBox(app)}${profileForm(app)}`,
    () => voiceForm(app),
    () => html`${scoreCard(app, 3)}${app.ui.editProfile ? profileForm(app) : ''}`,
    () => goalForm(app),
    () => html`<div class="card"><h3>${t('setup.week')}</h3>${weekStrip(app)}<p class="muted">${t('setup.weekNote')}</p></div>
      <div class="card"><h3>${t('setup.rules')}</h3><ul class="plain"><li>${t('setup.rule1')}</li><li>${t('setup.rule2')}</li><li>${t('setup.rule3')}</li></ul></div>`,
  ][step]();
  return html`<div class="page narrow">
    <header class="setup-head"><div class="brand">LockedIn</div>${langSwitch(app)}</header>
    <div class="stepper">${[0, 1, 2, 3, 4].map((i) => html`<span class="${i === step ? 'on' : i < step ? 'past' : ''}"></span>`)}</div>
    <p class="eyebrow">${t('setup.step', { n: step + 1 })}</p>
    <h1>${t(`setup.${step}.title`)}</h1><p class="lead">${t(`setup.${step}.lead`)}</p>
    ${body}
    <div class="row end">${step > 0 ? html`<button type="button" class="btn" data-act="step" data-arg="-1">${t('setup.back')}</button>` : ''}
      ${step < 4 ? html`<button type="button" class="btn primary" data-act="step" data-arg="1">${t('setup.next')}</button>` : html`<button type="button" class="btn primary" data-act="finishSetup">${t('setup.start')}</button>`}</div>
    <p class="muted small center">${t('setup.private')}</p>
  </div>`;
}

// ---------- today ----------

function commentTool(app) {
  const c = app.ui.comment;
  return html`<div class="tool">
    ${field(t('comment.post'), 'ui.comment.post', c.post, { area: 5, ph: t('comment.post.ph') })}
    <div class="field"><span class="label">${t('comment.who')}</span>${seg('ui.comment.relation', c.relation, ['colleague', 'classmate', 'known', 'stranger'].map((k) => [k, t('comment.' + k)]))}</div>
    ${field(t('comment.note'), 'ui.comment.note', c.note, { ph: t('comment.note.ph') })}
    <div class="row">${copyBtn('comment', t('comment.copy'), c.post.trim() ? 'btn primary' : 'btn')}${tip('comments')}</div>
    ${field(t('comment.draft'), 'ui.comment.draft', c.draft, { area: 2, count: 150, ph: t('comment.draft.ph') })}
    ${checks(c.draft, 'comment', 'ui.comment.draft')}
    ${c.post || c.draft ? html`<button type="button" class="link quiet" data-act="clearComment">${t('comment.clear')}</button>` : ''}
  </div>`;
}

function numbers(app) {
  const i = app.state.counts.findIndex((c) => c.week === monday(app.date));
  if (i === -1) return '';
  const c = app.state.counts[i];
  return html`<div class="grid3">${field(t('num.connections'), `counts.${i}.connections`, c.connections, { kind: 'num' })}${field(t('num.views'), `counts.${i}.views`, c.views, { kind: 'num' })}${field(t('num.impressions'), `counts.${i}.impressions`, c.impressions, { kind: 'num' })}</div>
    <p class="muted small">${t('num.where')}</p>`;
}

function builder(app, id, fields, kind) {
  const tool = app.ui.tool;
  return html`<div class="tool">${fields.map(([k, area]) => field(t('tool.' + k), `ui.tool.${k}`, tool[k] || '', { area, ph: t('tool.' + k + '.ph') }))}
    <div class="row">${copyBtn('tool:' + id, t('tool.copy'), 'btn primary')}</div>
    ${field(t('tool.draft'), `ui.tool.draft_${id}`, tool['draft_' + id] || '', { area: 3, count: kind === 'note' ? 200 : true, ph: t('tool.draft.ph') })}
    ${checks(tool['draft_' + id], kind, `ui.tool.draft_${id}`)}</div>`;
}

const BUILDERS = {
  'invite-note': [[['who'], ['reason', 2]], 'note'],
  'cold-message': [[['who'], ['reason', 2], ['ask', 2]], 'message'],
  'coffee-chat': [[['who'], ['topic', 2]], 'message'],
  pitch: [[['setting']], 'profile'],
  'follow-up': [[['who'], ['where'], ['talked', 2]], 'message'],
};

function taskBody(app, task) {
  const s = app.state;
  const slot = slotFor(s.posts, app.date);
  const i = slot ? s.posts.indexOf(slot) : -1;
  if (task === 'plan' && slot) return html`<p>${t('task.plan.body')}</p>
    <div class="grid2">${field(t('post.topic'), `posts.${i}.topic`, slot.topic)}<div class="field"><span class="label">${t('post.type')}</span>${seg(`posts.${i}.type`, slot.type, ['story', 'explainer', 'showcase'].map((k) => [k, t('type.' + k)]))}</div></div>
    ${field(t('post.idea'), `posts.${i}.idea`, slot.idea, { area: 2, ph: t('post.idea.ph') })}
    <div class="row">${copyBtn('ideas:' + slot.id, t('post.ideas'), 'btn')}<span class="muted small">${t('post.ideas.hint')}</span></div>`;
  if (task === 'comment') return html`<p>${t('task.comment.body')}</p>${commentTool(app)}`;
  if (task === 'post' && slot) return html`<p>${t(slot.status === 'posted' ? 'task.post.posted' : 'task.post.body')}</p>
    <div class="slot-line"><span class="grow"><strong>${slot.idea || slot.topic || t('post.untitled')}</strong><span class="muted"> · ${t('type.' + slot.type)}</span></span>
    <button type="button" class="btn primary" data-act="openPost" data-arg="${slot.id}">${t('task.post.open')}</button></div>`;
  if (task === 'invite') {
    const links = searchLinks(s.reach);
    return html`<p>${t('task.invite.body')}</p>
      ${links.length ? html`<div class="links">${links.map((l) => html`<a class="chip" href="${l.url}" target="_blank" rel="noopener noreferrer">${l.label} ↗</a>`)}</div>` : html`<p class="muted">${t('task.invite.noReach')}</p>`}
      ${tip('who-to-invite')}
      <details class="fold"><summary>${t('task.invite.note')}</summary>${builder(app, 'invite-note', ...BUILDERS['invite-note'])}</details>
      <h4>${t('task.invite.numbers')}</h4>${numbers(app)}`;
  }
  return html`<p>${t('task.rest.body')}</p>`;
}

function todayView(app) {
  const s = app.state;
  const task = taskFor(app.date);
  const done = !!s.log[app.date];
  const pr = progress(s.goal, s.counts, app.date);
  const n = streak(s.log, app.date);
  const res = scoreProfile(s.profile, activeLastWeek(s.log, app.date));
  return html`<div class="page">
    <p class="eyebrow">${pretty(app.date, getLang(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
    <h1>${t('today.title')}</h1>
    <div class="card hero ${done ? 'is-done' : ''}">
      <div class="hero-head"><span class="tag accent">${t(task === 'rest' ? 'today.rest' : done ? 'today.done' : 'today.next')}</span>${task !== 'rest' ? html`<span class="muted">${t('today.minutes')}</span>` : ''}</div>
      <h2>${t('task.' + task + '.title')}</h2>
      ${done ? html`<p class="muted">${t('today.doneBody')}</p>` : taskBody(app, task)}
      ${task !== 'rest' && !done && task !== 'post' ? html`<div class="row end"><button type="button" class="btn primary" data-act="done" data-arg="${task}">${t('today.markDone')}</button></div>` : ''}
    </div>
    ${weekStrip(app)}
    <div class="stats">
      <div class="card stat"><span class="label">${t('stat.streak')}</span><strong>${n}</strong><span class="muted">${t(n === 1 ? 'stat.day' : 'stat.days')}</span></div>
      <div class="card stat"><span class="label">${t('stat.connections')}</span><strong>${pr.latest ?? '–'}</strong><span class="${pr.delta > 0 ? 'ok' : 'muted'}">${pr.delta === null ? t('stat.noCount') : t('stat.delta', { n: (pr.delta >= 0 ? '+' : '') + pr.delta })}</span></div>
      <div class="card stat"><span class="label">${t('stat.score')}</span><strong>${res.total}</strong><button type="button" class="link" data-act="tab" data-arg="profile">${res.fixes.length ? t('stat.fixes', { n: res.fixes.length }) : t('stat.noFixes')}</button></div>
    </div>
    <div class="card"><div class="card-head"><h3>${t('chart.title', { n: s.goal.target })}</h3>${pr.reached ? html`<span class="ok">${t('chart.reached')}</span>` : pr.pace ? html`<span class="muted">${t('chart.pace', { n: pr.pace })}</span>` : ''}</div>
      ${pr.overdue ? html`<p class="warn">${t('chart.overdue')}</p>` : ''}${chart(app)}
      ${task !== 'invite' || done ? html`<details class="fold"><summary>${t('num.update')}</summary>${numbers(app)}</details>` : ''}</div>
  </div>`;
}

// ---------- plan ----------

const postStatus = (p) => (p.status === 'posted' ? 'posted' : p.draft.trim() ? (check(p.draft, 'post').some((f) => f.level === 'fix') ? 'draft' : 'checked') : 'idea');

function postEditor(app, post) {
  const i = app.state.posts.indexOf(post);
  return html`<div class="page">
    <button type="button" class="link back" data-act="closePost">‹ ${t('plan.title')}</button>
    <p class="eyebrow">${t('plan.weekOf', { d: pretty(post.week, getLang()) })}</p><h1>${post.idea || post.topic || t('post.untitled')}</h1>
    <div class="card form">
      <div class="grid2">${field(t('post.topic'), `posts.${i}.topic`, post.topic)}<div class="field"><span class="label">${t('post.type')}</span>${seg(`posts.${i}.type`, post.type, ['story', 'explainer', 'showcase'].map((k) => [k, t('type.' + k)]))}</div></div>
      <p class="muted small">${t('type.' + post.type + '.hint')}</p>
      ${field(t('post.idea'), `posts.${i}.idea`, post.idea, { area: 2, ph: t('post.idea.ph') })}
      <div class="row">${copyBtn('ideas:' + post.id, t('post.ideas'), 'btn small')}<span class="muted small">${t('post.ideas.hint')}</span></div>
      ${field(t('post.notes'), `posts.${i}.notes`, post.notes, { area: 6, ph: t('post.notes.ph'), hint: t('post.notes.hint') })}
      <div class="row">${copyBtn('post:' + post.id, t('post.copy'), post.notes.trim() ? 'btn primary' : 'btn')}${tip('hook')}</div>
    </div>
    <div class="card form">
      ${field(t('post.draft'), `posts.${i}.draft`, post.draft, { area: 12, ph: t('post.draft.ph') })}
      ${checks(post.draft, 'post', `posts.${i}.draft`)}
      <div class="row end"><button type="button" class="btn ${post.status === 'posted' ? '' : 'primary'}" data-act="posted" data-arg="${post.id}">${t(post.status === 'posted' ? 'post.unmark' : 'post.mark')}</button></div>
    </div></div>`;
}

function planView(app) {
  const s = app.state;
  const open = s.posts.find((p) => p.id === app.ui.postId);
  if (open) return postEditor(app, open);
  const first = monday(app.date);
  const slots = s.posts.filter((p) => p.week >= first).slice(0, 4);
  const earlier = s.posts.filter((p) => p.week < first && (p.draft.trim() || p.status === 'posted')).reverse();
  const card = (p) => { const st = postStatus(p); return html`<button type="button" class="card slot" data-act="openPost" data-arg="${p.id}">
    <span class="eyebrow">${p.week === first ? t('plan.thisWeek') : t('plan.weekOf', { d: pretty(p.week, getLang()) })}</span>
    <strong>${p.idea || p.topic || t('post.untitled')}</strong><span class="muted">${[p.idea ? p.topic : '', t('type.' + p.type)].filter(Boolean).join(' · ')}</span>
    <span class="status ${st}">${t('status.' + st)}</span></button>`; };
  return html`<div class="page">
    <h1>${t('plan.title')}</h1>
    ${seg('ui.planView', app.ui.planView, [['posts', t('plan.posts')], ['comment', t('plan.comment')]])}
    ${app.ui.planView === 'comment' ? html`<div class="card"><h3>${t('task.comment.title')}</h3>${commentTool(app)}</div>` : html`
      <p class="lead">${t('plan.lead')}</p><div class="slots">${slots.map(card)}</div>
      ${earlier.length ? html`<h3>${t('plan.earlier')}</h3><div class="slots">${earlier.map(card)}</div>` : ''}`}
  </div>`;
}

// ---------- profile ----------

function profileView(app) {
  return html`<div class="page">
    <h1>${t('profile.title')}</h1>
    ${scoreCard(app, 0)}
    <details class="fold card" ${app.ui.editProfile ? raw('open') : ''}><summary>${t('profile.edit')}</summary>${importBox(app)}${profileForm(app)}</details>
    <details class="fold card"><summary>${t('profile.voice')}</summary>${voiceForm(app)}</details>
    <details class="fold card"><summary>${t('profile.plan')}</summary>${goalForm(app)}</details>
    <div class="card"><h3>${t('feedback.title')}</h3><p class="muted">${t('feedback.intro')}</p>
      ${field(t('feedback.label'), 'ui.feedback', app.ui.feedback, { area: 3, ph: t('feedback.ph') })}
      <div class="row">${copyBtn('feedback', t('feedback.copy'), 'btn')}</div></div>
    <div class="card"><h3>${t('data.title')}</h3><p class="muted">${t('data.intro')}</p>
      <div class="row"><button type="button" class="btn" data-act="export">${t('data.export')}</button>
      <label class="btn">${t('data.import')}<input type="file" accept="application/json,.json" data-act="importFile" hidden></label>
      <button type="button" class="link quiet push" data-act="askReset">${t('data.reset')}</button></div>
      ${app.ui.confirmReset ? html`<div class="confirm"><p>${t('data.resetSure')}</p><div class="row"><button type="button" class="btn danger" data-act="reset">${t('data.resetYes')}</button><button type="button" class="btn" data-act="askReset">${t('data.resetNo')}</button></div></div>` : ''}</div>
    <p class="muted small center">${t('credits')}</p>
  </div>`;
}

// ---------- learn ----------

function learnView(app) {
  const groups = ['profile', 'content', 'network'];
  return html`<div class="page">
    <h1>${t('learn.title')}</h1><p class="lead">${t('learn.lead')}</p>
    ${groups.map((g) => html`<h3>${t('learn.group.' + g)}</h3><div class="list card">${lessons.filter((l) => l.group === g).map((l) => {
      const open = app.ui.learn === l.id;
      return html`<div class="item ${open ? 'open' : ''}"><button type="button" class="item-head" data-act="learn" data-arg="${l.id}" aria-expanded="${open}">
        <span class="grow"><strong>${pick(l.title)}</strong><span class="muted block">${pick(l.summary)}</span></span><span class="chev" aria-hidden="true">›</span></button>
        ${open ? html`<div class="lesson"><ul>${pick(l.points).map((p) => html`<li>${p}</li>`)}</ul>
          <p class="example"><span class="tag">${t('learn.example')}</span> ${pick(l.example)}</p>
          <p class="mistake"><span class="tag warn-tag">${t('learn.mistake')}</span> ${pick(l.mistake)}</p>
          ${BUILDERS[l.id] ? html`<h4>${t('learn.write')}</h4>${builder(app, l.id, ...BUILDERS[l.id])}` : ''}</div>` : ''}</div>`;
    })}</div>`)}
  </div>`;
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
  const screen = { today: todayView, plan: planView, profile: profileView, learn: learnView }[app.ui.tab] || todayView;
  return html`<header class="bar"><div class="bar-in"><div class="brand">LockedIn</div>
    <nav class="seg tabs">${TABS.map((k) => html`<button type="button" class="${app.ui.tab === k ? 'on' : ''}" data-act="tab" data-arg="${k}" aria-current="${app.ui.tab === k ? 'page' : 'false'}">${t('tab.' + k)}</button>`)}</nav>
    ${langSwitch(app)}</div></header>${screen(app)}${toast(app)}`;
}


