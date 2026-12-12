// State, rendering and every action a button can trigger.
import { load, save, blank, normalise, exportFile, importFile } from '../lib/store.js';
import { today, monday } from '../lib/dates.js';
import { ensureSlots, taskFor } from '../lib/plan.js';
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
    tab: 'today', planView: 'posts', postId: null, fix: null, learn: null, editProfile: false,
    importText: '', importResult: null, suggestion: {}, comment: { post: '', relation: 'stranger', note: '', draft: '' },
    tool: {}, feedback: '', confirmReset: false, toast: null,
  },
  date: today(),
};

let toastTimer;
function toast(msg, undo) {
  clearTimeout(toastTimer);
  app.ui.toast = { msg, undo };
  toastTimer = setTimeout(() => { app.ui.toast = null; render(); }, undo ? 9000 : 3500);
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

// Re-renders and puts the cursor back where it was.
export function render() {
  setLang(app.state.lang);
  document.documentElement.lang = app.state.lang;
  const active = document.activeElement;
  const key = active?.dataset?.bind;
  const pos = key && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
  const scroll = window.scrollY;
  try {
    root.innerHTML = view(app).toString();
  } catch (err) {
    // One broken screen must not take the data with it.
    console.error(err);
    root.innerHTML = `<div class="page"><div class="card"><h2>${tr('error.screen')}</h2><p class="muted">${tr('error.screenHelp')}</p><button class="btn" data-act="tab" data-arg="today">${tr('error.back')}</button></div></div>`;
  }
  if (key) {
    const el = root.querySelector(`[data-bind="${CSS.escape(key)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (pos) { try { el.setSelectionRange(pos[0], pos[1]); } catch { /* not a text field */ } }
    }
  }
  window.scrollTo(0, scroll);
}

const scope = (path) => (path.startsWith('ui.') ? [app, path] : [app.state, path]);

function readField(el) {
  if (el.type === 'checkbox') return el.checked;
  if (el.dataset.kind === 'num') return el.value.trim() === '' || !Number.isFinite(Number(el.value)) ? null : Math.max(0, Math.round(Number(el.value)));
  if (el.dataset.kind === 'list') return el.value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  return el.value;
}

root.addEventListener('input', (e) => {
  const el = e.target;
  if (!el.dataset?.bind) return;
  const [obj, path] = scope(el.dataset.bind);
  put(obj, path, readField(el));
  if (!path.startsWith('ui.')) commit();
  const counter = root.querySelector(`[data-count="${CSS.escape(el.dataset.bind)}"]`);
  if (counter) counter.textContent = String(el.value.length);
});

// Derived parts of the page (score, checks, prompts) refresh when a field is left.
root.addEventListener('change', (e) => {
  if (e.target.dataset?.bind) render();
  if (e.target.dataset?.act === 'importFile') actions.importFile(e.target);
});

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
  tab(_, arg) { app.ui.tab = arg; app.ui.postId = null; app.ui.fix = null; window.scrollTo(0, 0); },
  set(el) {
    const [obj, path] = scope(el.dataset.path);
    put(obj, path, el.dataset.val);
    if (!path.startsWith('ui.')) commit();
  },
  lang(_, arg) { app.state.lang = arg; commit(); },
  step(_, arg) {
    app.state.setup.step = Math.max(0, Math.min(4, app.state.setup.step + Number(arg)));
    commit();
    window.scrollTo(0, 0);
  },
  finishSetup() {
    const s = app.state;
    s.setup.done = true;
    if (!s.goal.startDate) s.goal.startDate = app.date;
    housekeeping();
    if (!s.baseline) s.baseline = { date: app.date, score: scoreProfile(s.profile, false).total, connections: s.goal.start };
    commit();
    app.ui.tab = 'today';
    window.scrollTo(0, 0);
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
    app.state = normalise(app.state);
    commit();
    app.ui.importResult = { found: res.found };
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
  fix(_, arg) { app.ui.fix = app.ui.fix === arg ? null : arg; },
  useSuggestion(_, arg) {
    const text = (app.ui.suggestion[arg] || '').trim();
    if (!text) return;
    const undo = snapshot();
    const p = app.state.profile;
    if (arg === 'role') {
      if (!p.roles.length) p.roles.push({ title: '', company: '', period: '', text: '' });
      p.roles[0].text = text;
    } else p[arg] = text;
    app.ui.suggestion[arg] = '';
    commit();
    toast(t('toast.used'), undo);
  },
  discardSuggestion(_, arg) { app.ui.suggestion[arg] = ''; },
  done(_, arg) {
    const undo = snapshot();
    app.state.log[app.date] = arg || taskFor(app.date);
    commit();
    toast(t('toast.done'), undo);
  },
  openPost(_, arg) { app.ui.tab = 'plan'; app.ui.planView = 'posts'; app.ui.postId = arg; window.scrollTo(0, 0); },
  closePost() { app.ui.postId = null; },
  posted(_, arg) {
    const post = app.state.posts.find((p) => p.id === arg);
    if (!post) return;
    const undo = snapshot();
    post.status = post.status === 'posted' ? 'draft' : 'posted';
    if (post.status === 'posted' && taskFor(app.date) === 'post') app.state.log[app.date] = 'post';
    commit();
    toast(t(post.status === 'posted' ? 'toast.posted' : 'toast.unposted'), undo);
  },
  tidy(el, arg) {
    const [obj, path] = scope(arg);
    const before = get(obj, path) || '';
    put(obj, path, tidy(before));
    if (!path.startsWith('ui.')) commit();
    toast(t('toast.tidied'), () => { put(obj, path, before); if (!path.startsWith('ui.')) commit(); });
  },
  clearComment() { app.ui.comment = { post: '', relation: app.ui.comment.relation, note: '', draft: '' }; },
  learn(_, arg) { app.ui.learn = app.ui.learn === arg ? null : arg; },
  goLesson(_, arg) { app.ui.tab = 'learn'; app.ui.learn = arg; window.scrollTo(0, 0); },
  editProfile() { app.ui.editProfile = !app.ui.editProfile; },
  undo() {
    const u = app.ui.toast?.undo;
    app.ui.toast = null;
    if (u) u();
  },
  export() { download(`lockedin-${app.date}.json`, exportFile(app.state)); },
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
    window.scrollTo(0, 0);
  },
};

if (app.state.setup.done) housekeeping();
// The streak and "today" should follow the calendar when the tab stays open overnight.
setInterval(() => { if (today() !== app.date) { app.date = today(); housekeeping(); render(); } }, 60000);
render();

