import type { TimelineFile, Note, Timeline } from './types';

// ---------------------------------------------------------------------------
// Tab + group definitions
// ---------------------------------------------------------------------------
type TabKey = 'characters' | 'character_groups' | 'locations' | 'location_groups'
            | 'timeline_info' | 'chapters' | 'issues' | 'notes' | 'nodes';

interface ColDef {
  key: string;
  label: string;
  wide?: boolean;
  type?: 'text' | 'color' | 'number' | 'select';
  options?: (data: TimelineFile) => { value: string; label: string }[];
}

interface TabDef { key: TabKey; label: string; }

interface GroupDef { key: string; label: string; color: string; tabs: TabDef[]; }

const GROUPS: GroupDef[] = [
  {
    key: 'reference', label: 'Reference', color: '#1565c0',
    tabs: [
      { key: 'characters',       label: 'Characters'    },
      { key: 'character_groups', label: 'Char Groups'   },
      { key: 'locations',        label: 'Locations'     },
      { key: 'location_groups',  label: 'Loc Groups'    },
    ],
  },
  {
    key: 'structure', label: 'Structure', color: '#6a1b9a',
    tabs: [
      { key: 'timeline_info', label: 'Timeline' },
      { key: 'chapters',      label: 'Chapters' },
      { key: 'issues',        label: 'Issues'   },
      { key: 'notes',         label: 'Notes'    },
    ],
  },
  {
    key: 'story', label: 'Story', color: '#b71c1c',
    tabs: [
      { key: 'nodes', label: 'Story Nodes' },
    ],
  },
];

const COLUMNS: Partial<Record<TabKey, ColDef[]>> = {
  characters: [
    { key: 'id',          label: 'ID'          },
    { key: 'name',        label: 'Name'        },
    { key: 'color',       label: 'Color',       type: 'color' },
    { key: 'group',       label: 'Group',       type: 'select',
      options: d => [{ value: '', label: '—' }, ...(d.character_groups || []).map(g => ({ value: g.id, label: g.name }))] },
    { key: 'description', label: 'Description', wide: true },
    { key: 'imageUrl',    label: 'Image URL',   wide: true },
  ],
  character_groups: [
    { key: 'id',          label: 'ID'          },
    { key: 'name',        label: 'Name'        },
    { key: 'description', label: 'Description', wide: true },
  ],
  locations: [
    { key: 'id',          label: 'ID'          },
    { key: 'name',        label: 'Name'        },
    { key: 'group',       label: 'Group',       type: 'select',
      options: d => [{ value: '', label: '—' }, ...(d.location_groups || []).map(g => ({ value: g.id, label: g.name }))] },
    { key: 'size',        label: 'Size',        type: 'number' },
    { key: 'color',       label: 'Color',       type: 'color'  },
    { key: 'description', label: 'Description', wide: true },
  ],
  location_groups: [
    { key: 'id',          label: 'ID'          },
    { key: 'name',        label: 'Name'        },
    { key: 'description', label: 'Description', wide: true },
  ],
  chapters: [
    { key: 'number',   label: 'Number', type: 'number' },
    { key: 'name',     label: 'Name'   },
    { key: 'realDate', label: 'Real Date' },
  ],
  issues: [
    { key: 'number',   label: 'Number', type: 'number' },
    { key: 'chapter',  label: 'Chapter', type: 'select',
      options: d => d.chapters.map(c => ({ value: String(c.number), label: `${c.number}${c.name ? ' – ' + c.name : ''}` })) },
    { key: 'realDate', label: 'Real Date' },
    { key: 'name',     label: 'Name' },
  ],
  nodes: [
    { key: 'issue',      label: 'Issue', type: 'select',
      options: d => d.issues.map(i => ({ value: String(i.number), label: `#${i.number}${i.name ? ' ' + i.name : ''}` })) },
    { key: 'location',   label: 'Location', type: 'select',
      options: d => d.locations.map(l => ({ value: l.id, label: l.name })) },
    { key: 'text',       label: 'Text',       wide: true },
    { key: 'characters', label: 'Characters (id:action,…)', wide: true },
    { key: 'storyDate',  label: 'Story Date' },
  ],
  notes: [
    { key: 'issue',       label: 'Issue', type: 'select',
      options: d => [{ value: '', label: '—' }, ...d.issues.map(i => ({ value: String(i.number), label: `#${i.number}` }))] },
    { key: 'realDate',    label: 'Real Date'    },
    { key: 'storyDate',   label: 'Story Date'   },
    { key: 'text',        label: 'Text',        wide: true },
    { key: 'endIssue',    label: 'End Issue',   type: 'number' },
    { key: 'endRealDate', label: 'End Real Date' },
  ],
};

// ---------------------------------------------------------------------------
// Serialize / deserialize
// ---------------------------------------------------------------------------
function cellToString(row: Record<string, unknown>, key: string): string {
  const v = row[key];
  if (v === undefined || v === null) return '';
  if (key === 'characters' && Array.isArray(v)) {
    return (v as { id: string; action: string }[]).map(c => `${c.id}:${c.action}`).join(', ');
  }
  return String(v);
}

function stringToCell(val: string, key: string): unknown {
  const s = val.trim();
  if (!s) return undefined;
  if (['number', 'issue', 'chapter', 'offset', 'size', 'endIssue'].includes(key)) {
    const n = Number(s); return isNaN(n) ? undefined : n;
  }
  if (key === 'characters') {
    return s.split(',').map(part => {
      const [id, action] = part.trim().split(':');
      return { id: (id || '').trim(), action: ((action || 'stay').trim()) };
    });
  }
  return s;
}

function rowsFromData(data: TimelineFile, tab: TabKey): Record<string, unknown>[] {
  if (tab === 'notes')            return (data.notes            || []) as Record<string, unknown>[];
  if (tab === 'location_groups')  return (data.location_groups  || []) as Record<string, unknown>[];
  if (tab === 'character_groups') return (data.character_groups || []) as Record<string, unknown>[];
  if (tab === 'timeline_info')    return [];   // handled separately
  return (data[tab as 'characters' | 'locations' | 'chapters' | 'issues' | 'nodes'] as Record<string, unknown>[]) || [];
}

function dataFromRows(data: TimelineFile, tab: TabKey, rows: Record<string, unknown>[]): TimelineFile {
  const clone = { ...data };
  if (tab === 'notes')                   clone.notes            = rows as Note[];
  else if (tab === 'location_groups')    clone.location_groups  = rows as TimelineFile['location_groups'];
  else if (tab === 'character_groups')   clone.character_groups = rows as TimelineFile['character_groups'];
  else if (tab !== 'timeline_info')      (clone as Record<string, unknown>)[tab] = rows;
  return clone;
}

// ---------------------------------------------------------------------------
// Cell rendering
// ---------------------------------------------------------------------------
function makeCell(col: ColDef, row: Record<string, unknown>, data: TimelineFile, onChange: () => void): HTMLElement {
  const td = document.createElement('td');
  const val = cellToString(row, col.key);

  if (col.type === 'color') {
    const wrap = document.createElement('div');
    wrap.className = 'color-cell';
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.value = /^#[0-9a-fA-F]{6}$/.test(val) ? val : '#888888';
    const text = document.createElement('input');
    text.type = 'text'; text.value = val; text.placeholder = '#rrggbb';
    picker.addEventListener('input', () => { text.value = picker.value; row[col.key] = picker.value; onChange(); });
    text.addEventListener('change', () => {
      row[col.key] = stringToCell(text.value, col.key);
      if (/^#[0-9a-fA-F]{6}$/.test(text.value)) picker.value = text.value;
      onChange();
    });
    wrap.appendChild(picker); wrap.appendChild(text); td.appendChild(wrap);

  } else if (col.type === 'select' && col.options) {
    const sel = document.createElement('select');
    const opts = col.options(data);
    for (const o of opts) {
      const opt = document.createElement('option');
      opt.value = o.value; opt.textContent = o.label;
      if (o.value === val) opt.selected = true;
      sel.appendChild(opt);
    }
    if (val && !opts.some(o => o.value === val)) {
      const opt = document.createElement('option');
      opt.value = val; opt.textContent = val; opt.selected = true;
      sel.insertBefore(opt, sel.firstChild);
    }
    sel.addEventListener('change', () => { row[col.key] = stringToCell(sel.value, col.key); onChange(); });
    td.appendChild(sel);

  } else {
    const input = document.createElement('input');
    input.type = 'text'; input.value = val;
    if (col.wide) input.style.minWidth = '180px';
    input.addEventListener('change', () => { row[col.key] = stringToCell(input.value, col.key); onChange(); });
    td.appendChild(input);
  }
  return td;
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------
export function renderEditor(
  el: HTMLElement,
  data: TimelineFile,
  canSave: boolean,
  onSave: (data: TimelineFile) => Promise<void>,
): void {
  let currentGroup = GROUPS[0].key;
  let currentTab: TabKey = GROUPS[0].tabs[0].key;
  let currentData: TimelineFile = JSON.parse(JSON.stringify(data));
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let statusEl: HTMLElement | null = null;

  function scheduleAutoSave() {
    if (!canSave) return;
    if (saveTimer) clearTimeout(saveTimer);
    setStatus('unsaved');
    saveTimer = setTimeout(async () => {
      setStatus('saving');
      try {
        await onSave(currentData);
        setStatus('saved');
      } catch {
        setStatus('error');
      }
    }, 1500);
  }

  function setStatus(s: 'unsaved' | 'saving' | 'saved' | 'error') {
    if (!statusEl) return;
    const labels: Record<string, string> = {
      unsaved: '● Unsaved', saving: '⟳ Saving…', saved: '✓ Saved', error: '✗ Error saving',
    };
    const colors: Record<string, string> = {
      unsaved: '#e65100', saving: '#888', saved: '#2e7d32', error: '#b71c1c',
    };
    statusEl.textContent = labels[s];
    statusEl.style.color = colors[s];
  }

  function render() {
    el.innerHTML = '';
    const group = GROUPS.find(g => g.key === currentGroup)!;
    const accent = group.color;

    const wrap = document.createElement('div');
    wrap.className = 'editor-wrap';

    // ── Group selector ──
    const groupBar = document.createElement('div');
    groupBar.className = 'editor-groups';
    for (const g of GROUPS) {
      const btn = document.createElement('button');
      btn.className = 'editor-group-btn' + (g.key === currentGroup ? ' active' : '');
      btn.textContent = g.label;
      if (g.key === currentGroup) btn.style.borderBottomColor = g.color;
      btn.addEventListener('click', () => {
        currentGroup = g.key;
        currentTab = g.tabs[0].key;
        render();
      });
      groupBar.appendChild(btn);
    }
    wrap.appendChild(groupBar);

    // ── Tab bar ──
    const tabBar = document.createElement('div');
    tabBar.className = 'editor-tabs';
    for (const t of group.tabs) {
      const btn = document.createElement('button');
      btn.className = 'editor-tab' + (t.key === currentTab ? ' active' : '');
      btn.textContent = t.label;
      if (t.key === currentTab) { btn.style.borderBottomColor = accent; btn.style.color = accent; }
      btn.addEventListener('click', () => { currentTab = t.key; render(); });
      tabBar.appendChild(btn);
    }
    wrap.appendChild(tabBar);

    // ── Status bar ──
    const statusBar = document.createElement('div');
    statusBar.className = 'editor-status-bar';
    statusEl = document.createElement('span');
    statusEl.className = 'editor-status';
    statusBar.appendChild(statusEl);
    wrap.appendChild(statusBar);

    // ── Content ──
    if (currentTab === 'timeline_info') {
      renderTimelineForm(wrap, accent);
    } else {
      renderTable(wrap, accent);
    }

    el.appendChild(wrap);
  }

  function renderTimelineForm(wrap: HTMLElement, accent: string) {
    const form = document.createElement('div');
    form.className = 'tl-form';

    const fields: { key: keyof Timeline; label: string }[] = [
      { key: 'name',        label: 'Name'        },
      { key: 'description', label: 'Description' },
      { key: 'url',         label: 'URL'         },
    ];

    for (const f of fields) {
      const row = document.createElement('div');
      row.className = 'tl-form-row';

      const label = document.createElement('label');
      label.textContent = f.label;
      label.style.color = accent;

      const input = document.createElement('input');
      input.type = 'text';
      input.value = (currentData.timeline[f.key] as string) || '';
      input.addEventListener('change', () => {
        currentData.timeline = { ...currentData.timeline, [f.key]: input.value || undefined };
        scheduleAutoSave();
      });

      row.appendChild(label);
      row.appendChild(input);
      form.appendChild(row);
    }
    wrap.appendChild(form);
  }

  function renderTable(wrap: HTMLElement, accent: string) {
    const tableWrap = document.createElement('div');
    tableWrap.className = 'editor-table-wrap';

    const table = document.createElement('table');
    table.className = 'editor-table';

    const cols = COLUMNS[currentTab]!;

    // Header
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    for (const col of cols) {
      const th = document.createElement('th');
      th.textContent = col.label;
      th.style.color = '#fff';
      th.style.background = accent;
      if (col.wide) th.style.minWidth = '180px';
      headRow.appendChild(th);
    }
    const thDel = document.createElement('th');
    thDel.style.width = '30px'; thDel.style.background = accent;
    headRow.appendChild(thDel);
    thead.appendChild(headRow);
    table.appendChild(thead);

    // Body
    const tbody = document.createElement('tbody');
    const rows = rowsFromData(currentData, currentTab);

    rows.forEach((row, idx) => {
      const tr = document.createElement('tr');
      tr.className = idx % 2 === 0 ? 'row-even' : 'row-odd';
      for (const col of cols) {
        tr.appendChild(makeCell(col, row, currentData, () => {
          currentData = dataFromRows(currentData, currentTab, rows);
          scheduleAutoSave();
        }));
      }
      const tdDel = document.createElement('td');
      const delBtn = document.createElement('button');
      delBtn.className = 'del-btn'; delBtn.textContent = '✕'; delBtn.title = 'Delete row';
      delBtn.addEventListener('click', () => {
        rows.splice(idx, 1);
        currentData = dataFromRows(currentData, currentTab, rows);
        scheduleAutoSave();
        render();
      });
      tdDel.appendChild(delBtn);
      tr.appendChild(tdDel);
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    tableWrap.appendChild(table);
    wrap.appendChild(tableWrap);

    // Add row button
    const actions = document.createElement('div');
    actions.className = 'editor-actions';
    const addBtn = document.createElement('button');
    addBtn.className = 'btn-add'; addBtn.textContent = '+ Add Row';
    addBtn.addEventListener('click', () => {
      rows.push({});
      currentData = dataFromRows(currentData, currentTab, rows);
      scheduleAutoSave();
      render();
    });
    actions.appendChild(addBtn);
    wrap.appendChild(actions);
  }

  render();
}
