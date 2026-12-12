// State, rendering and every action a button can trigger.
import { load, save, blank, normalise, exportFile, importFile } from '../lib/store.js';
import { today, monday } from '../lib/dates.js';
import { ensureSlots, taskFor, parseCounts } from '../lib/plan.js';
import { scoreProfile } from '../lib/score.js';
import { parseProfileBlock } from '../lib/importer.js';
import { tidy } from '../lib/check.js';
import { get, put, copyText, download } from './dom.js';
import { setLang, t as tr } from './i18n.js';

// Toasts keep the text key, so a toast on screen follows a language switch.
const t = (key) => key;
import { view, promptFor, feedbackText } from './views.js';

const root = document.getElementById('app');
export const app = {
  state: load(),
  ui: {
    tab: 'today', planView: 'posts', profileView: 'score', postId: null, fix: null, learn: null, editProfile: false,
    importText: '', importResult: null, suggestion: {}, comment: { post: '', relation: 'stranger', note: '', draft: '' },
    todayView: 'dash', countEdit: '', pastText: '', pastResult: null, tool: {}, feedback: '', confirmReset: false, toast: null,
  },
  date: today(),
};

let toastTimer;
function toast(msg, undo) {
  clearTimeout(toastTimer);
  app.ui.toast = { msg, undo };
  toastTimer = setTimeout(() => { app.ui.toast = null; render(); }, undo ? 6000 : 3000);
}

// Keeps the weekly bookkeeping in place: four post slots and a row for this week's numbers.
function housekeeping() {
  const s = app.state;
  s.posts = ensureSlots(s.posts, s.topics, app.date);
  const week = monday(app.date);
  if (!s.counts.some((c) => c.week === week)) s.counts.push({ week, connections: null, views: null, impressions: null });
}

function commit() {
  if (!save(app.state)) toast(t('error.save'));
}

// Re-renders and puts the cursor and the scroll position of every pane back where they were.
export function render() {
  setLang(app.state.lang);
  document.documentElement.lang = app.state.lang;
  const active = document.activeElement;
  const key = active?.dataset?.bind;
  const pos = key && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
  const scrolls = [...root.querySelectorAll('.content, .pane')].map((el) => el.scrollTop);
  const where = `${app.state.setup.done}|${app.state.setup.step}|${app.ui.tab}|${app.ui.todayView}|${app.ui.profileView}|${app.ui.planView}|${app.ui.learn}|${app.ui.fix}`;
  try {
    root.innerHTML = view(app).toString();
  } catch (err) {
    // One broken screen must not take the data with it.
    console.error(err);
    root.innerHTML = `<div class="shell"><section class="screen"><div class="content pad"><h2>${tr('error.screen')}</h2><p class="muted">${tr('error.screenHelp')}</p><div><button class="btn" data-act="tab" data-arg="today">${tr('error.back')}</button></div></div></section></div>`;
  }
  if (where === render.where) root.querySelectorAll('.content, .pane').forEach((el, i) => { el.scrollTop = scrolls[i] || 0; });
  render.where = where;
  if (key) {
    const el = root.querySelector(`[data-bind="${CSS.escape(key)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (pos) { try { el.setSelectionRange(pos[0], pos[1]); } catch { /* not a text field */ } }
    }
  } else {
    // A quick field opens ready to be typed over.
    const quick = root.querySelector('[data-focus]');
    if (quick) { quick.focus({ preventScroll: true }); quick.select(); }
  }
}

// While someone types, only the parts that are computed from the text (checks, score change,
// list titles, the rail) are refreshed. Fields and buttons stay in place, so a click or a Tab
// right after typing always lands.
function refreshLive() {
  let fresh;
  try {
    fresh = document.createElement('div');
    fresh.innerHTML = view(app).toString();
  } catch { return; }
  root.querySelectorAll('[data-live]').forEach((el) => {
    const next = fresh.querySelector(`[data-live="${CSS.escape(el.dataset.live)}"]`);
    if (next && next.innerHTML !== el.innerHTML && !el.contains(document.activeElement)) el.innerHTML = next.innerHTML;
  });
}
let liveTimer;
const queueLive = () => { clearTimeout(liveTimer); liveTimer = setTimeout(refreshLive, 180); };

const scope = (path) => (path.startsWith('ui.') ? [app, path] : [app.state, path]);

function readField(el) {
  if (el.type === 'checkbox') return el.checked;
  if (el.dataset.kind === 'num') return el.value.trim() === '' || !Number.isFinite(Number(el.value)) ? null : Math.max(0, Math.round(Number(el.value)));
  if (el.dataset.kind === 'list') return el.value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  return el.value;
}

// Writes a field into the state. Runs on every keystroke and again when the field is left,
// because pasting, autofill and browser assistants do not always send both events.
function bindField(el) {
  if (!el.dataset?.bind || el.type === 'file') return false;
  const [obj, path] = scope(el.dataset.bind);
  if (get(obj, path) === readField(el)) return true;
  put(obj, path, readField(el));
  // A connection count typed for this week is also kept as today's count, so the chart gets a point per day.
  const week = path.match(/^counts\.(\d+)\.connections$/);
  if (week && app.state.counts[week[1]]?.week === monday(app.date)) {
    const n = app.state.counts[week[1]].connections;
    app.state.history = app.state.history.filter((h) => h.date !== app.date);
    if (n !== null) app.state.history.push({ date: app.date, n });
  }
  if (!path.startsWith('ui.')) commit();
  const counter = root.querySelector(`[data-count="${CSS.escape(el.dataset.bind)}"]`);
  if (counter) counter.textContent = String(el.value.length);
  return true;
}

root.addEventListener('input', (e) => { if (bindField(e.target)) queueLive(); });

root.addEventListener('change', (e) => {
  // A tick box changes the score at once; text fields are handled while typing.
  if (e.target.type === 'checkbox' && e.target.dataset?.bind) { bindField(e.target); render(); }
  else if (bindField(e.target)) queueLive();
  if (e.target.dataset?.act === 'importFile') actions.importFile(e.target);
});

// A fold the user opened stays open across re-renders.
root.addEventListener('toggle', (e) => { if (e.target.dataset?.fold) app.ui[e.target.dataset.fold] = e.target.open; }, true);

// A pending refresh must not move things between pressing and releasing the mouse,
// so it waits for the release instead of being dropped.
// Enter in a quick field presses the button next to it.
root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('.quick input')) { bindField(e.target); e.target.closest('.quick').querySelector('button').click(); } });
root.addEventListener('pointerdown', () => clearTimeout(liveTimer));
window.addEventListener('pointerup', queueLive);

root.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'INPUT') return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  await fn(el, el.dataset.arg);
  render();
});

function snapshot() {
  const before = JSON.stringify(app.state);
  return () => { app.state = normalise(JSON.parse(before)); housekeeping(); commit(); };
}

const actions = {
  tab(_, arg) { app.ui.tab = arg; app.ui.todayView = 'dash'; app.ui.countEdit = ''; },
  set(el) {
    const [obj, path] = scope(el.dataset.path);
    put(obj, path, el.dataset.val);
    if (!path.startsWith('ui.')) commit();
  },
  lang(_, arg) { app.state.lang = arg; commit(); },
  begin() { app.state.setup.seen = true; commit(); },
  step(_, arg) {
    const s = app.state;
    // The "before" score is the profile as it came in, before the first fix in step 3.
    if (s.setup.step === 0 && Number(arg) > 0 && !s.baseline) s.baseline = { date: app.date, score: scoreProfile(s.profile, false).total, connections: null };
    if (!s.reach.school && s.profile.education[0]?.school) s.reach.school = s.profile.education[0].school;
    s.setup.step = Math.max(0, Math.min(4, s.setup.step + Number(arg)));
    commit();
  },
  finishSetup() {
    const s = app.state;
    s.setup.done = true;
    if (!s.goal.startDate) s.goal.startDate = app.date;
    housekeeping();
    if (!s.baseline) s.baseline = { date: app.date, score: scoreProfile(s.profile, false).total, connections: null };
    if (s.baseline.connections === null) s.baseline.connections = s.goal.start;
    commit();
    app.ui.tab = 'today';
    app.ui.fix = null;
  },
  async copy(el, arg) {
    const text = arg === 'feedback' ? feedbackText(app) : promptFor(app, arg);
    const ok = await copyText(text);
    toast(ok ? t(arg === 'feedback' ? 'toast.copiedMessage' : 'toast.copied') : t('error.copy'));
  },
  readImport() {
    const res = parseProfileBlock(app.ui.importText);
    if (res.error) { app.ui.importResult = { error: res.error }; return; }
    const undo = snapshot();
    const p = app.state.profile;
    // Only fields the chatbot found are replaced; ticks and anything it left empty stay.
    for (const k of ['name', 'headline', 'about']) if (res.profile[k]) p[k] = res.profile[k];
    for (const k of ['roles', 'education', 'skills']) if (res.profile[k].length) p[k] = res.profile[k];
    const x = res.extras || {};
    const s = app.state;
    if (x.ticks) Object.assign(p.ticks, x.ticks);
    if (x.voice) {
      const { samples, ...rest } = x.voice;
      Object.assign(s.voice, rest);
      if (samples) s.voice.samples = [0, 1, 2].map((i) => samples[i] || '');
    }
    if (x.connections) s.goal.start = x.connections;
    if (x.goal) Object.assign(s.goal, x.goal);
    if (x.reach) Object.assign(s.reach, x.reach);
    if (x.topics) s.topics = [0, 1, 2].map((i) => x.topics[i] || '');
    app.state = normalise(app.state);
    commit();
    app.ui.importResult = { found: res.found, full: Object.keys(x).length > 0 };
    app.ui.importText = '';
    toast(t('toast.imported'), undo);
  },
  addRow(_, arg) {
    const p = app.state.profile;
    if (arg === 'roles') p.roles.push({ title: '', company: '', period: '', text: '' });
    else p.education.push({ school: '', degree: '', period: '' });
    commit();
  },
  removeRow(el, arg) {
    const undo = snapshot();
    app.state.profile[arg].splice(Number(el.dataset.i), 1);
    commit();
    toast(t('toast.removed'), undo);
  },
  tick(el, arg) {
    app.state.profile.ticks[arg] = !app.state.profile.ticks[arg];
    commit();
  },
  fix(_, arg) { app.ui.fix = arg; },
  needRole() {
    const s = app.state;
    if (!s.profile.roles.length) s.profile.roles.push({ title: '', company: '', period: '', text: '' });
    app.ui.editProfile = true;
    if (s.setup.done) { app.ui.tab = 'profile'; app.ui.profileView = 'profile'; } else s.setup.step = 0;
    commit();
  },
  openFix(_, arg) { app.ui.tab = 'profile'; app.ui.profileView = 'score'; app.ui.fix = arg; },
  useSuggestion(_, arg) {
    const text = (app.ui.suggestion[arg] || '').trim();
    if (!text) return;
    const undo = snapshot();
    const p = app.state.profile;
    if (arg === 'role') {
      const role = p.roles.find((r) => r.title.trim());
      if (!role) return;
      role.text = text;
    } else p[arg] = text;
    app.ui.suggestion[arg] = '';
    app.state.toPaste[arg] = true;
    commit();
    toast(t('toast.used'), () => { undo(); app.ui.suggestion[arg] = text; });
  },
  // The finished post or comment, ready to paste on LinkedIn.
  async copyDraft(_, arg) {
    const text = arg === 'comment' ? app.ui.comment.draft : app.state.posts.find((x) => x.id === arg)?.draft || '';
    const ok = text.trim() && await copyText(text.trim());
    toast(ok ? t('toast.copiedText') : t('error.copy'));
  },
  async copyOwn(_, arg) {
    const p = app.state.profile;
    const ok = await copyText(arg === 'role' ? p.roles.find((r) => r.title.trim())?.text || '' : p[arg] || '');
    toast(ok ? t('toast.copiedText') : t('error.copy'));
  },
  pasted(_, arg) { app.state.toPaste[arg] = false; commit(); },
  discardSuggestion(_, arg) { app.ui.suggestion[arg] = ''; },
  done(_, arg) {
    const undo = snapshot();
    app.state.log[app.date] = arg || taskFor(app.date);
    app.ui.todayView = 'dash';
    app.ui.comment = { post: '', relation: 'stranger', note: '', draft: '' };
    commit();
    toast(t('toast.done'), undo);
  },
  openPost(_, arg) { app.ui.tab = 'plan'; app.ui.planView = 'posts'; app.ui.postId = arg; },
  posted(_, arg) {
    const post = app.state.posts.find((p) => p.id === arg);
    if (!post) return;
    const undo = snapshot();
    post.status = post.status === 'posted' ? 'draft' : 'posted';
    post.postedOn = post.status === 'posted' ? app.date : '';
    if (post.status === 'posted' && taskFor(app.date) === 'post') { app.state.log[app.date] = 'post'; app.ui.todayView = 'dash'; }
    commit();
    toast(t(post.status === 'posted' ? 'toast.posted' : 'toast.unposted'), undo);
  },
  // Earlier counts pasted as lines: merged by day, and the chart starts at the oldest one.
  addHistory() {
    const rows = parseCounts(app.ui.pastText);
    if (!rows.length) { app.ui.pastResult = { error: true }; return; }
    const undo = snapshot();
    const st = app.state;
    const byDay = new Map(st.history.map((h) => [h.date, h.n]));
    for (const r of rows) if (r.n !== null) byDay.set(r.date, r.n);
    st.history = [...byDay].map(([date, n]) => ({ date, n })).sort((a, b) => a.date.localeCompare(b.date));
    st.postDays = [...new Set([...st.postDays, ...rows.filter((r) => r.post).map((r) => r.date)])].sort();
    const first = st.history[0];
    if (first && (!st.goal.startDate || st.goal.start === null || first.date < st.goal.startDate)) { st.goal.startDate = first.date; st.goal.start = first.n; }
    app.ui.pastResult = { counts: rows.filter((r) => r.n !== null).length, posts: rows.filter((r) => r.post).length };
    app.ui.pastText = '';
    commit();
    toast(t('toast.history'), undo);
  },
  clearHistory() { const undo = snapshot(); app.state.history = []; app.state.postDays = []; app.ui.pastResult = null; commit(); toast(t('toast.removed'), undo); },
  tidy(el, arg) {
    const [obj, path] = scope(arg);
    const before = get(obj, path) || '';
    put(obj, path, tidy(before));
    if (!path.startsWith('ui.')) commit();
    toast(t('toast.tidied'), () => { put(obj, path, before); if (!path.startsWith('ui.')) commit(); });
  },
  clearComment() { app.ui.comment = { post: '', relation: app.ui.comment.relation, note: '', draft: '' }; },
  learn(_, arg) { app.ui.learn = arg; },
  undo() {
    const u = app.ui.toast?.undo;
    app.ui.toast = null;
    if (u) u();
  },
  export() {
    app.state.lastExport = app.date;
    commit();
    download(`lockedin-${app.date}.json`, exportFile(app.state));
  },
  importFile(input) {
    const file = input.files?.[0];
    if (!file) return;
    file.text().then((text) => {
      const next = importFile(text);
      if (!next) { toast(t('error.import')); render(); return; }
      const undo = snapshot();
      app.state = next;
      housekeeping();
      commit();
      toast(t('toast.restored'), undo);
      render();
    });
  },
  askReset() { app.ui.confirmReset = !app.ui.confirmReset; },
  reset() {
    app.state = blank();
    app.ui.confirmReset = false;
    app.ui.tab = 'today';
    commit();
  },
};

if (app.state.setup.done) housekeeping();
// The streak and "today" should follow the calendar when the tab stays open overnight.
setInterval(() => {
  if (today() === app.date) return;
  app.date = today();
  app.ui.toast = null;
  app.ui.comment = { post: '', relation: 'stranger', note: '', draft: '' };
  housekeeping();
  render();
}, 60000);
render();

