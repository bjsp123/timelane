import { listTimelines, loadTimeline, saveTimeline, createTimeline, deleteTimeline, getMe } from './api';
import { renderTopbar, renderSidebar } from './nav';
import { renderEditor } from './editor';
import { renderViz } from './viz';
import type { TimelineFile, TimelineRef, User } from './types';

// ---------------------------------------------------------------------------
// App state
// ---------------------------------------------------------------------------
interface AppState {
  user: User | null;
  timelines: TimelineRef[];
  activeId: string | null;
  activeData: TimelineFile | null;
  view: 'viz' | 'editor';
}

const state: AppState = {
  user: null,
  timelines: [],
  activeId: null,
  activeData: null,
  view: 'viz',
};

const topbarEl  = document.getElementById('topbar')!;
const sidebarEl = document.getElementById('sidebar')!;
const mainEl    = document.getElementById('main')!;

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------
function makeNavCb() {
  return {
    onSelectTimeline: selectTimeline,
    onNewTimeline: newTimeline,
    onCopyTimeline: copyTimeline,
    onDeleteTimeline: doDeleteTimeline,
    onViewChange: (v: 'viz' | 'editor') => { state.view = v; render(); },
    onLogin:  () => { window.location.href = '/auth/login';  },
    onLogout: () => { window.location.href = '/auth/logout'; },
  };
}

function refreshNav() {
  const cb = makeNavCb();
  renderTopbar(topbarEl, state.view, state.user, cb);
  renderSidebar(sidebarEl, state.timelines, state.activeId, state.user, cb);
}

function render() {
  refreshNav();
  renderMain();
}

function renderMain() {
  mainEl.innerHTML = '';

  if (!state.activeData) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Select a timeline from the sidebar';
    mainEl.appendChild(empty);
    return;
  }

  if (state.view === 'editor') {
    const canSave = state.user !== null;
    renderEditor(mainEl, state.activeData, canSave, doSave);
  } else {
    renderViz(mainEl, state.activeData);
  }
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------
async function selectTimeline(id: string) {
  try {
    const data = await loadTimeline(id);
    state.activeId = id;
    state.activeData = data;
    render();
    window.location.hash = encodeURIComponent(id);
  } catch (e) {
    alert(`Failed to load timeline: ${e}`);
  }
}

async function copyTimeline(id: string) {
  try {
    const data = await loadTimeline(id);
    data.timeline = { ...data.timeline, name: data.timeline.name + ' (copy)' };
    const res = await createTimeline(data);
    state.timelines = await listTimelines();
    await selectTimeline(res.id);
    state.view = 'editor';
    render();
  } catch (e) {
    alert(`Copy failed: ${e}`);
  }
}

async function doDeleteTimeline(id: string) {
  const name = state.timelines.find(t => t.id === id)?.name ?? id;
  if (!confirm(`Delete "${name}"?`)) return;
  try {
    await deleteTimeline(id);
    state.timelines = await listTimelines();
    if (state.activeId === id) { state.activeId = null; state.activeData = null; }
    render();
  } catch (e) {
    alert(`Delete failed: ${e}`);
  }
}

function newTimeline() {
  const name = prompt('Timeline name:');
  if (!name) return;
  state.activeId = null;
  state.activeData = {
    timeline: { name },
    characters: [],
    locations: [],
    chapters: [],
    issues: [],
    nodes: [],
    notes: [],
  };
  state.view = 'editor';
  render();
}

async function doSave(data: TimelineFile): Promise<void> {
  if (state.activeId && state.activeId.startsWith('user:')) {
    await saveTimeline(state.activeId, data);
    state.activeData = data;
    // Refresh nav in case timeline name changed, but don't re-render the editor
    state.timelines = await listTimelines();
    refreshNav();
  } else {
    const res = await createTimeline(data);
    state.activeId = res.id;
    state.activeData = data;
    state.timelines = await listTimelines();
    window.location.hash = encodeURIComponent(res.id);
    refreshNav();
  }
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
async function init() {
  try {
    [state.user, state.timelines] = await Promise.all([getMe(), listTimelines()]);
  } catch {
    state.timelines = [];
  }

  const hash = window.location.hash.slice(1);
  if (hash) {
    const id = decodeURIComponent(hash);
    if (state.timelines.some(t => t.id === id)) {
      await selectTimeline(id);
      return;
    }
  }

  const first = state.timelines.find(t => t.owner === 'builtin');
  if (first) { await selectTimeline(first.id); return; }

  render();
}

init().catch(console.error);
