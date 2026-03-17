import type { TimelineRef, User } from './types';

export interface NavCallbacks {
  onSelectTimeline: (id: string) => void;
  onNewTimeline: () => void;
  onCopyTimeline: (id: string) => void;
  onDeleteTimeline: (id: string) => void;
  onViewChange: (view: 'viz' | 'editor') => void;
  onLogin: () => void;
  onLogout: () => void;
}

export function renderTopbar(
  el: HTMLElement,
  view: 'viz' | 'editor',
  user: User | null,
  cb: NavCallbacks,
): void {
  el.innerHTML = '';

  const title = document.createElement('span');
  title.className = 'app-title';
  title.textContent = 'Timelane';
  el.appendChild(title);

  const toggle = document.createElement('div');
  toggle.className = 'view-toggle';

  for (const v of ['viz', 'editor'] as const) {
    const btn = document.createElement('button');
    btn.textContent = v === 'viz' ? 'Visualization' : 'Editor';
    if (v === view) btn.classList.add('active');
    btn.addEventListener('click', () => cb.onViewChange(v));
    toggle.appendChild(btn);
  }
  el.appendChild(toggle);

  if (user) {
    const name = document.createElement('span');
    name.className = 'user-name';
    name.textContent = user.name;
    el.appendChild(name);

    const logoutBtn = document.createElement('button');
    logoutBtn.className = 'auth-btn';
    logoutBtn.textContent = 'Logout';
    logoutBtn.addEventListener('click', cb.onLogout);
    el.appendChild(logoutBtn);
  } else {
    const loginBtn = document.createElement('button');
    loginBtn.className = 'auth-btn';
    loginBtn.textContent = 'Login with Google';
    loginBtn.addEventListener('click', cb.onLogin);
    el.appendChild(loginBtn);
  }
}

export function renderSidebar(
  el: HTMLElement,
  timelines: TimelineRef[],
  activeId: string | null,
  user: User | null,
  cb: NavCallbacks,
): void {
  el.innerHTML = '';

  const builtin   = timelines.filter(t => t.owner === 'builtin');
  const userOwned = timelines.filter(t => t.owner === 'user');

  const makeRow = (t: TimelineRef, canDelete: boolean) => {
    const row = document.createElement('div');
    row.className = 'sidebar-row' + (t.id === activeId ? ' active' : '');

    const nameBtn = document.createElement('button');
    nameBtn.className = 'sidebar-item';
    nameBtn.textContent = t.name;
    nameBtn.title = t.name;
    nameBtn.addEventListener('click', () => cb.onSelectTimeline(t.id));
    row.appendChild(nameBtn);

    if (user) {
      const copyBtn = document.createElement('button');
      copyBtn.className = 'sidebar-icon-btn';
      copyBtn.title = 'Copy timeline';
      copyBtn.textContent = '⎘';
      copyBtn.addEventListener('click', (e) => { e.stopPropagation(); cb.onCopyTimeline(t.id); });
      row.appendChild(copyBtn);
    }

    if (canDelete && user) {
      const delBtn = document.createElement('button');
      delBtn.className = 'sidebar-icon-btn sidebar-del-btn';
      delBtn.title = 'Delete timeline';
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', (e) => { e.stopPropagation(); cb.onDeleteTimeline(t.id); });
      row.appendChild(delBtn);
    }

    return row;
  };

  const makeSection = (title: string, items: TimelineRef[], canDelete: boolean) => {
    const section = document.createElement('div');
    section.className = 'sidebar-section';

    const heading = document.createElement('div');
    heading.className = 'sidebar-section-title';
    heading.textContent = title;
    section.appendChild(heading);

    for (const t of items) section.appendChild(makeRow(t, canDelete));
    return section;
  };

  el.appendChild(makeSection('Built-in', builtin, false));

  const mySection = document.createElement('div');
  mySection.className = 'sidebar-section';
  const myTitle = document.createElement('div');
  myTitle.className = 'sidebar-section-title';
  myTitle.textContent = 'My Timelines';
  mySection.appendChild(myTitle);

  for (const t of userOwned) mySection.appendChild(makeRow(t, true));

  if (user) {
    const newBtn = document.createElement('button');
    newBtn.className = 'sidebar-new-btn';
    newBtn.textContent = '+ New Timeline';
    newBtn.addEventListener('click', cb.onNewTimeline);
    mySection.appendChild(newBtn);
  }

  el.appendChild(mySection);
}
