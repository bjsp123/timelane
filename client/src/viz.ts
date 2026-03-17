import * as d3 from 'd3';
import type { TimelineFile, StoryNode, Character } from './types';

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
interface VizSettings {
  timeAxis: 'issue' | 'realDate' | 'storyDate';
  pxPerUnit: number;
  laneHeight: number;
  trailWidth: number;
  fitWindow: boolean;
  collapsedGroups: Set<string>;
  hiddenChars: Set<string>;
}

const DEFAULT: VizSettings = {
  timeAxis: 'issue',
  pxPerUnit: 10,
  laneHeight: 80,
  trailWidth: 6,
  fitWindow: false,
  collapsedGroups: new Set(),
  hiddenChars: new Set(),
};

const FADE_LEN    = 40;
const CURVE_PX    = 28;  // half-width of lane-change bezier
const AXIS_HEIGHT = 30;
const GROUP_COL   = 56;  // left column: group labels
const LOC_COL     = 104; // right column: location names
const LABEL_WIDTH = GROUP_COL + LOC_COL; // 160

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------
export function renderViz(container: HTMLElement, data: TimelineFile): void {
  container.innerHTML = '';
  const settings: VizSettings = { ...DEFAULT, hiddenChars: new Set(), collapsedGroups: new Set() };

  const wrap = document.createElement('div');
  wrap.className = 'viz-wrap';
  container.appendChild(wrap);

  wrap.appendChild(buildToolbar(settings, () => redraw()));

  const content = document.createElement('div');
  content.className = 'viz-content';
  wrap.appendChild(content);

  // Left dock (character selector)
  const dock = document.createElement('div');
  dock.className = 'viz-char-dock';
  content.appendChild(dock);

  // Main area: axis row on top, body (labels + svg) below
  const main = document.createElement('div');
  main.className = 'viz-main';
  content.appendChild(main);

  // Axis row (fixed height, horizontally synced to svgArea scroll)
  const axisRow = document.createElement('div');
  axisRow.className = 'viz-axis-row';
  main.appendChild(axisRow);

  const axisCorner = document.createElement('div');
  axisCorner.className = 'viz-axis-corner';
  axisRow.appendChild(axisCorner);

  const axisScroll = document.createElement('div');
  axisScroll.className = 'viz-axis-scroll';
  axisRow.appendChild(axisScroll);

  // Body row
  const body = document.createElement('div');
  body.className = 'viz-body';
  main.appendChild(body);

  // Label column (width fixed, vertically synced to svgArea scroll)
  const labelCol = document.createElement('div');
  labelCol.className = 'viz-label-col';
  body.appendChild(labelCol);

  // SVG content area: the one true scroll container
  const svgArea = document.createElement('div');
  svgArea.className = 'viz-svg-area';
  body.appendChild(svgArea);

  // Tooltip
  let tooltip = document.getElementById('tooltip');
  if (!tooltip) {
    tooltip = document.createElement('div');
    tooltip.id = 'tooltip';
    document.body.appendChild(tooltip);
  }

  // Sync label column vertical scroll and axis horizontal scroll to svgArea
  svgArea.addEventListener('scroll', () => {
    labelCol.scrollTop    = svgArea.scrollTop;
    axisScroll.scrollLeft = svgArea.scrollLeft;
  });

  function redraw() {
    svgArea.innerHTML  = '';
    labelCol.innerHTML = '';
    axisScroll.innerHTML = '';
    dock.innerHTML = '';
    drawCharDock(dock, data, settings, () => redraw());
    drawViz(svgArea, labelCol, axisScroll, data, settings, tooltip!, () => redraw());
  }

  redraw();
}

// ---------------------------------------------------------------------------
// Toolbar
// ---------------------------------------------------------------------------
function buildToolbar(s: VizSettings, onChange: () => void): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'viz-toolbar';

  const addSelect = (label: string, opts: { value: string; label: string }[], get: () => string, set: (v: string) => void) => {
    const lbl = document.createElement('label');
    lbl.textContent = label + ' ';
    const sel = document.createElement('select');
    for (const o of opts) {
      const opt = document.createElement('option');
      opt.value = o.value; opt.textContent = o.label;
      if (o.value === get()) opt.selected = true;
      sel.appendChild(opt);
    }
    sel.addEventListener('change', () => { set(sel.value); onChange(); });
    lbl.appendChild(sel); bar.appendChild(lbl);
  };

  const addNumber = (label: string, get: () => number, set: (v: number) => void, min = 2) => {
    const lbl = document.createElement('label');
    lbl.textContent = label + ' ';
    const inp = document.createElement('input');
    inp.type = 'number'; inp.min = String(min); inp.value = String(get());
    inp.addEventListener('change', () => { set(Number(inp.value)); onChange(); });
    lbl.appendChild(inp); bar.appendChild(lbl);
  };

  addSelect('Time axis', [
    { value: 'issue',     label: 'Issue #'    },
    { value: 'realDate',  label: 'Real date'  },
    { value: 'storyDate', label: 'Story date' },
  ], () => s.timeAxis, v => { s.timeAxis = v as VizSettings['timeAxis']; });

  addNumber('Time scale',     () => s.pxPerUnit,  v => { s.pxPerUnit  = v; }, 4);
  addNumber('Location scale', () => s.laneHeight, v => { s.laneHeight = v; }, 20);
  addNumber('Trail width',    () => s.trailWidth, v => { s.trailWidth = v; }, 2);

  const fitLbl = document.createElement('label');
  const fitCb  = document.createElement('input');
  fitCb.type = 'checkbox'; fitCb.checked = s.fitWindow;
  fitCb.addEventListener('change', () => { s.fitWindow = fitCb.checked; onChange(); });
  fitLbl.appendChild(fitCb); fitLbl.append(' Fit window');
  bar.appendChild(fitLbl);

  return bar;
}

// ---------------------------------------------------------------------------
// Character dock
// ---------------------------------------------------------------------------
function drawCharDock(el: HTMLElement, data: TimelineFile, s: VizSettings, onChange: () => void): void {
  const collapsed = el.classList.contains('collapsed');

  const header = document.createElement('div');
  header.className = 'viz-dock-header';

  const toggleBtn = document.createElement('button');
  toggleBtn.className = 'viz-dock-toggle';
  toggleBtn.title = collapsed ? 'Expand characters' : 'Collapse characters';
  toggleBtn.textContent = collapsed ? '›' : '‹';
  toggleBtn.addEventListener('click', () => {
    el.classList.toggle('collapsed');
    el.innerHTML = '';
    drawCharDock(el, data, s, onChange);
  });
  header.appendChild(toggleBtn);

  if (!collapsed) {
    const title = document.createElement('span');
    title.className = 'viz-dock-title';
    title.textContent = 'Characters';
    header.appendChild(title);
  }
  el.appendChild(header);
  if (collapsed) return;

  const groups = new Map<string, Character[]>();
  for (const c of data.characters) {
    const g = c.group || '';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(c);
  }

  for (const [groupName, chars] of groups) {
    if (groupName) {
      const visCount = chars.filter(c => !s.hiddenChars.has(c.id)).length;
      const allVis   = visCount === chars.length;
      const someVis  = visCount > 0 && visCount < chars.length;

      const groupRow = document.createElement('label');
      groupRow.className = 'viz-char-group-title';
      const groupCb = document.createElement('input');
      groupCb.type = 'checkbox';
      groupCb.checked = allVis;
      groupCb.indeterminate = someVis;
      groupCb.addEventListener('change', () => {
        for (const c of chars) {
          if (groupCb.checked) s.hiddenChars.delete(c.id);
          else s.hiddenChars.add(c.id);
        }
        onChange();
      });
      groupRow.appendChild(groupCb);
      groupRow.append(' ' + groupName);
      el.appendChild(groupRow);
    }
    for (const c of chars) {
      const item = document.createElement('label');
      item.className = 'viz-char-item';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !s.hiddenChars.has(c.id);
      cb.addEventListener('change', () => {
        if (cb.checked) s.hiddenChars.delete(c.id);
        else s.hiddenChars.add(c.id);
        onChange();
      });
      const swatch = document.createElement('span');
      swatch.className = 'viz-char-swatch';
      swatch.style.background = c.color || '#aaa';
      item.appendChild(cb);
      item.appendChild(swatch);
      item.append(c.name);
      el.appendChild(item);
    }
  }
}

// ---------------------------------------------------------------------------
// Path builder
// ---------------------------------------------------------------------------
interface TrailPoint { x: number; y: number; fade?: boolean; }

function buildPath(points: TrailPoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], c = points[i];
    if (Math.abs(c.y - p.y) < 0.5) {
      d += ` H ${c.x}`;
    } else {
      const span = c.x - p.x;
      const half = Math.max(4, Math.min(CURVE_PX, span * 0.4));
      const mid  = (p.x + c.x) / 2;
      d += ` H ${mid - half} C ${mid} ${p.y} ${mid} ${c.y} ${mid + half} ${c.y} H ${c.x}`;
    }
  }
  return d;
}

// ---------------------------------------------------------------------------
// Core draw
// ---------------------------------------------------------------------------
function nodeTimeValue(node: StoryNode, data: TimelineFile, mode: VizSettings['timeAxis']): number | Date | null {
  if (mode === 'issue') return node.issue;
  if (mode === 'storyDate' && node.storyDate) return new Date(node.storyDate);
  const issue = data.issues.find(i => i.number === node.issue);
  if (issue) return new Date(issue.realDate);
  return null;
}

function drawViz(
  svgArea:   HTMLElement,
  labelCol:  HTMLElement,
  axisEl:    HTMLElement,
  data:      TimelineFile,
  s:         VizSettings,
  tooltip:   HTMLElement,
  onChange:  () => void,
): void {
  const visibleChars   = data.characters.filter(c => !s.hiddenChars.has(c.id));
  const visibleCharIds = new Set(visibleChars.map(c => c.id));

  const locGroupMap = new Map<string, string>(
    data.locations.filter(l => l.group).map(l => [l.id, l.group!])
  );
  const effectiveLoc = (locId: string) => {
    const gid = locGroupMap.get(locId);
    return (gid && s.collapsedGroups.has(gid)) ? gid : locId;
  };

  // Swimlanes visited by at least one visible character
  const visitedEffective = new Set<string>();
  for (const node of data.nodes) {
    const chars = node.characters || [];
    if (chars.length === 0 || chars.some(ca => visibleCharIds.has(ca.id)))
      visitedEffective.add(effectiveLoc(node.location));
  }

  interface Swimlane {
    id: string; label: string; color?: string;
    groupId?: string; isGroup: boolean;
  }

  // Build group order map: groupId → order value (missing/undefined → Infinity)
  const groupOrder = new Map<string, number>(
    (data.location_groups || []).map(g => [g.id, g.order ?? Infinity])
  );
  const sorted = [...data.locations].sort((a, b) => {
    const oa = a.group ? (groupOrder.get(a.group) ?? Infinity) : Infinity;
    const ob = b.group ? (groupOrder.get(b.group) ?? Infinity) : Infinity;
    return oa !== ob ? oa - ob : 0;
  });
  const seenGroupRows = new Set<string>();
  const swimlanes: Swimlane[] = [];

  for (const loc of sorted) {
    const gid = loc.group;
    if (gid && s.collapsedGroups.has(gid)) {
      if (!seenGroupRows.has(gid) && visitedEffective.has(gid)) {
        seenGroupRows.add(gid);
        const lg = (data.location_groups || []).find(g => g.id === gid);
        swimlanes.push({ id: gid, label: lg?.name ?? gid, color: loc.color, groupId: gid, isGroup: true });
      }
    } else if (visitedEffective.has(loc.id)) {
      swimlanes.push({ id: loc.id, label: loc.name, color: loc.color, groupId: gid, isGroup: false });
    }
  }

  interface GroupSpan { id: string; name: string; firstIdx: number; count: number; }
  const groupSpanMap = new Map<string, GroupSpan>();
  swimlanes.forEach((sw, i) => {
    if (sw.groupId && !sw.isGroup) {
      if (!groupSpanMap.has(sw.groupId)) {
        const lg = (data.location_groups || []).find(g => g.id === sw.groupId);
        groupSpanMap.set(sw.groupId, { id: sw.groupId, name: lg?.name ?? sw.groupId, firstIdx: i, count: 1 });
      } else {
        groupSpanMap.get(sw.groupId)!.count++;
      }
    }
  });
  const groupSpans = [...groupSpanMap.values()];

  const hasNotes = (data.notes || []).length > 0;

  const nodesWithTime = data.nodes
    .map(n => ({ node: n, t: nodeTimeValue(n, data, s.timeAxis) }))
    .filter(x => x.t !== null) as { node: StoryNode; t: number | Date }[];

  if (nodesWithTime.length === 0) {
    svgArea.innerHTML = '<div class="empty-state">No data to display</div>';
    return;
  }

  const sortedNodes = [...nodesWithTime].sort((a, b) =>
    a.t instanceof Date ? +a.t - +b.t : (a.t as number) - (b.t as number));

  const tMin = d3.min(sortedNodes, x => x.t)!;
  const tMax = d3.max(sortedNodes, x => x.t)!;

  let timeScale: d3.ScaleLinear<number, number> | d3.ScaleTime<number, number>;
  let contentWidth: number;

  if (s.timeAxis === 'issue') {
    contentWidth = s.fitWindow
      ? Math.max(svgArea.clientWidth - 20, 100)
      : ((tMax as number) - (tMin as number) + 2) * s.pxPerUnit;
    timeScale = d3.scaleLinear().domain([tMin as number, tMax as number]).range([0, contentWidth]);
  } else {
    contentWidth = s.fitWindow
      ? Math.max(svgArea.clientWidth - 20, 100)
      : Math.ceil((+tMax - +tMin) / 86400000 + 2) * s.pxPerUnit;
    timeScale = d3.scaleTime().domain([tMin as Date, tMax as Date]).range([0, contentWidth]);
  }

  const totalLanes = swimlanes.length + (hasNotes ? 1 : 0);
  const svgH = totalLanes * s.laneHeight;
  const svgW = contentWidth + 40;

  // ── Axis SVG (goes in axisEl, scrolled horizontally in sync) ──────────────
  const axisSvg = d3.create('svg').attr('width', svgW).attr('height', AXIS_HEIGHT);
  const axisG = axisSvg.append('g').attr('transform', `translate(0, ${AXIS_HEIGHT - 4})`);
  const axis = s.timeAxis === 'issue'
    ? d3.axisTop(timeScale as d3.ScaleLinear<number, number>).ticks(10).tickFormat(d3.format('d'))
    : d3.axisTop(timeScale as d3.ScaleTime<number, number>).ticks(8);
  axisG.call(axis as d3.Axis<d3.NumberValue>);
  axisG.selectAll('text').attr('font-size', 11);
  axisEl.appendChild(axisSvg.node()!);

  // ── Label column HTML (goes in labelCol, scrolled vertically in sync) ──────
  drawLabels(labelCol, swimlanes, groupSpans, s, onChange);

  // ── Content SVG ────────────────────────────────────────────────────────────
  const svg  = d3.create('svg').attr('width', svgW).attr('height', svgH);
  const defs = svg.append('defs');
  const g    = svg.append('g');

  const laneY = new Map<string, number>();
  swimlanes.forEach((sw, i) => laneY.set(sw.id, i * s.laneHeight));
  const notesY = swimlanes.length * s.laneHeight;

  // Swimlane backgrounds
  swimlanes.forEach((sw, i) => {
    const baseColor = sw.color || (i % 2 === 0 ? '#f8f8f8' : '#f0f0f0');
    const opacity   = sw.color ? 0.18 : 1;
    g.append('rect')
      .attr('x', 0).attr('y', i * s.laneHeight)
      .attr('width', svgW).attr('height', s.laneHeight)
      .attr('fill', baseColor).attr('fill-opacity', opacity);
  });
  if (hasNotes) {
    g.append('rect')
      .attr('x', 0).attr('y', notesY)
      .attr('width', svgW).attr('height', s.laneHeight)
      .attr('fill', '#fffde7');
  }

  // ── Stable per-(character, lane) slot indices ──────────────────────────────
  const charMap = new Map<string, Character>(data.characters.map(c => [c.id, c]));

  const charLaneSlot  = new Map<string, number>();
  const laneSlotCount = new Map<string, number>();
  const laneMaxConc   = new Map<string, number>();
  {
    const locState = new Map<string, string | null>();
    const laneOcc  = new Map<string, Set<string>>();
    for (const { node } of sortedNodes) {
      const eff = effectiveLoc(node.location);
      for (const ca of (node.characters || [])) {
        if (!visibleCharIds.has(ca.id)) continue;
        if ((ca.action === 'enter' || ca.action === 'stay') && locState.get(ca.id) !== eff) {
          locState.set(ca.id, eff);
          if (!laneOcc.has(eff)) laneOcc.set(eff, new Set());
          laneOcc.get(eff)!.add(ca.id);
          const key = `${ca.id}|${eff}`;
          if (!charLaneSlot.has(key)) {
            const slot = laneSlotCount.get(eff) ?? 0;
            charLaneSlot.set(key, slot);
            laneSlotCount.set(eff, slot + 1);
          }
          laneMaxConc.set(eff, Math.max(laneMaxConc.get(eff) ?? 0, laneOcc.get(eff)!.size));
        }
        if (ca.action === 'exit') {
          const cur = locState.get(ca.id);
          if (cur) laneOcc.get(cur)?.delete(ca.id);
          locState.set(ca.id, null);
        }
      }
    }
  }

  // ── Per-node Y maps ────────────────────────────────────────────────────────
  const charLocation = new Map<string, string | null>();
  const nodeCharY: Map<string, number>[] = [];

  for (const { node } of sortedNodes) {
    const eff  = effectiveLoc(node.location);
    const locY = laneY.get(eff);
    for (const ca of (node.characters || [])) {
      if (ca.action === 'enter' || ca.action === 'stay') charLocation.set(ca.id, eff);
    }
    const yMap = new Map<string, number>();
    if (locY !== undefined) {
      const maxConc = laneMaxConc.get(eff) ?? 1;
      for (const id of visibleCharIds) {
        if (charLocation.get(id) !== eff) continue;
        const slot = charLaneSlot.get(`${id}|${eff}`) ?? 0;
        yMap.set(id, locY + s.laneHeight / 2 + (slot - (maxConc - 1) / 2) * s.trailWidth);
      }
    }
    nodeCharY.push(yMap);
    for (const ca of (node.characters || [])) {
      if (ca.action === 'exit') charLocation.set(ca.id, null);
    }
  }

  // ── Character waypoints ────────────────────────────────────────────────────
  interface Waypoint { x: number; y: number; action: 'enter' | 'stay' | 'exit'; }
  const charWaypoints = new Map<string, Waypoint[]>();
  for (let ni = 0; ni < sortedNodes.length; ni++) {
    const { node, t } = sortedNodes[ni];
    const x = timeScale(t as d3.NumberValue);
    const yMap = nodeCharY[ni];
    const nodeActions = new Map<string, 'enter' | 'stay' | 'exit'>(
      (node.characters || []).map(ca => [ca.id, ca.action])
    );
    for (const [charId, y] of yMap) {
      if (!charWaypoints.has(charId)) charWaypoints.set(charId, []);
      charWaypoints.get(charId)!.push({ x, y, action: nodeActions.get(charId) ?? 'stay' });
    }
  }

  // ── Trails ─────────────────────────────────────────────────────────────────
  let gradIdx = 0;
  for (const [charId, wps] of charWaypoints) {
    const char  = charMap.get(charId);
    if (!char) continue;
    const color = char.color || '#888';

    const segments: Waypoint[][] = [];
    let current: Waypoint[] = [];
    for (const wp of wps) {
      if (wp.action === 'enter') {
        if (current.length > 0) segments.push(current);
        current = [wp];
      } else if (wp.action === 'exit') {
        current.push(wp); segments.push(current); current = [];
      } else {
        current.push(wp);
      }
    }
    if (current.length > 0) segments.push(current);

    for (const seg of segments) {
      if (seg.length === 0) continue;
      const points: TrailPoint[] = [];
      const hasEnterFade = seg[0].action === 'enter';
      const hasExitFade  = seg[seg.length - 1].action === 'exit';
      if (hasEnterFade) points.push({ x: seg[0].x - FADE_LEN, y: seg[0].y, fade: true });
      for (const wp of seg) points.push({ x: wp.x, y: wp.y });
      if (hasExitFade)  points.push({ x: seg[seg.length - 1].x + FADE_LEN, y: seg[seg.length - 1].y, fade: true });

      const gid   = `g${gradIdx++}`;
      const x1    = points[0].x;
      const x2    = points[points.length - 1].x;
      const span  = x2 - x1 || 1;
      const fadeRatio = Math.min(0.3, FADE_LEN / span);

      const grad = defs.append('linearGradient')
        .attr('id', gid).attr('gradientUnits', 'userSpaceOnUse')
        .attr('x1', x1).attr('y1', 0).attr('x2', x2).attr('y2', 0);
      grad.append('stop').attr('offset', '0%')
        .attr('stop-color', color).attr('stop-opacity', hasEnterFade ? 0 : 1);
      if (hasEnterFade)
        grad.append('stop').attr('offset', `${fadeRatio * 100}%`)
          .attr('stop-color', color).attr('stop-opacity', 1);
      if (hasExitFade)
        grad.append('stop').attr('offset', `${(1 - fadeRatio) * 100}%`)
          .attr('stop-color', color).attr('stop-opacity', 1);
      grad.append('stop').attr('offset', '100%')
        .attr('stop-color', color).attr('stop-opacity', hasExitFade ? 0 : 1);

      const path = g.append('path')
        .attr('d', buildPath(points)).attr('fill', 'none')
        .attr('stroke', `url(#${gid})`).attr('stroke-width', s.trailWidth)
        .attr('stroke-linecap', 'round').attr('opacity', 0.85)
        .style('cursor', 'pointer');
      path.on('mouseover', (event: MouseEvent) => {
        tooltip.style.display = 'block';
        tooltip.innerHTML = `<div class="tt-title">${escHtml(char.name)}</div>`;
        positionTooltip(event, tooltip);
      });
      path.on('mousemove', (event: MouseEvent) => positionTooltip(event, tooltip));
      path.on('mouseout', () => { tooltip.style.display = 'none'; });
    }
  }

  // ── Story nodes ────────────────────────────────────────────────────────────
  const NODE_W = 10;
  for (let ni = 0; ni < sortedNodes.length; ni++) {
    const { node, t } = sortedNodes[ni];
    const x    = timeScale(t as d3.NumberValue);
    const locY = laneY.get(effectiveLoc(node.location));
    if (locY === undefined) continue;

    const chars = (node.characters || []).filter(ca => visibleCharIds.has(ca.id));
    if ((node.characters || []).length > 0 && chars.length === 0) continue;

    const firstColor = chars.length > 0 ? (charMap.get(chars[0].id)?.color || '#888') : '#888';
    const nodeG = g.append('g').attr('transform', `translate(${x}, ${locY})`).style('cursor', 'pointer');

    const nodeH = Math.round(s.laneHeight * 0.55);
    const nodeY = Math.round((s.laneHeight - nodeH) / 2);
    nodeG.append('rect')
      .attr('x', -NODE_W).attr('y', nodeY).attr('width', NODE_W * 2).attr('height', nodeH)
      .attr('rx', 3).attr('fill', '#fff').attr('stroke', firstColor).attr('stroke-width', 3);
    nodeG.append('text')
      .attr('x', 0).attr('y', s.laneHeight / 2 + 3)
      .attr('text-anchor', 'middle').attr('font-size', 9).attr('fill', '#333')
      .attr('pointer-events', 'none').text(node.issue.toString());

    const issue     = data.issues.find(i => i.number === node.issue);
    const charNames = chars.map(ca => {
      const c = charMap.get(ca.id);
      return `${c?.name || ca.id} (${ca.action})`;
    });
    nodeG.on('mouseover', (event: MouseEvent) => {
      tooltip.style.display = 'block';
      tooltip.innerHTML = `
        <div class="tt-title">${escHtml(node.text)}</div>
        <div class="tt-meta">Issue ${node.issue}${issue ? ` · ${issue.realDate}` : ''}${node.url ? ' · click to open' : ''}</div>
        <div class="tt-chars">${charNames.map(escHtml).join('<br>')}</div>
      `;
      positionTooltip(event, tooltip);
    });
    nodeG.on('mousemove', (event: MouseEvent) => positionTooltip(event, tooltip));
    nodeG.on('mouseout', () => { tooltip.style.display = 'none'; });
    if (node.url) {
      nodeG.style('cursor', 'pointer');
      nodeG.on('click', () => { window.open(node.url, '_blank', 'noopener'); });
    }
  }

  // ── Notes ──────────────────────────────────────────────────────────────────
  if (hasNotes) {
    for (const note of (data.notes || [])) {
      if (!note.issue) continue;
      const t = s.timeAxis === 'issue'
        ? note.issue
        : (() => { const iss = data.issues.find(i => i.number === note.issue); return iss ? new Date(iss.realDate) : null; })();
      if (t === null) continue;
      const x = timeScale(t as d3.NumberValue);
      g.append('text')
        .attr('x', x).attr('y', notesY + s.laneHeight / 2 + 4)
        .attr('text-anchor', 'middle').attr('font-size', 11).attr('fill', '#b08800')
        .text(note.text.length > 20 ? note.text.slice(0, 18) + '…' : note.text);
    }
  }

  svgArea.appendChild(svg.node()!);
}

// ---------------------------------------------------------------------------
// Label column (HTML)
// ---------------------------------------------------------------------------
interface Swimlane { id: string; label: string; color?: string; groupId?: string; isGroup: boolean; }
interface GroupSpan { id: string; name: string; firstIdx: number; count: number; }

function drawLabels(
  labelCol:   HTMLElement,
  swimlanes:  Swimlane[],
  groupSpans: GroupSpan[],
  s:          VizSettings,
  onChange:   () => void,
): void {
  // Outer wrapper sets the total scrollable height
  const wrap = document.createElement('div');
  wrap.style.cssText = `position: relative; width: ${LABEL_WIDTH}px; height: ${swimlanes.length * s.laneHeight}px;`;

  // Location name cells (right column, LOC_COL wide)
  swimlanes.forEach((sw, i) => {
    const y = i * s.laneHeight;

    if (sw.isGroup) {
      // Collapsed group: full-width clickable row
      const row = document.createElement('div');
      row.style.cssText = `
        position: absolute; left: 0; right: 0; top: ${y}px; height: ${s.laneHeight}px;
        background: #dde4f0; cursor: pointer;
        display: flex; align-items: center; justify-content: flex-end;
        padding-right: 8px; font-size: 12px; font-weight: 600; color: #336;
        box-sizing: border-box; overflow: hidden;
      `;
      row.textContent = '▶ ' + sw.label;
      row.addEventListener('click', () => { s.collapsedGroups.delete(sw.id); onChange(); });
      wrap.appendChild(row);
    } else {
      // Expanded location: right portion only
      const baseColor = sw.color
        ? hexWithOpacity(sw.color, 0.18)
        : (i % 2 === 0 ? '#f8f8f8' : '#f0f0f0');
      const row = document.createElement('div');
      row.style.cssText = `
        position: absolute; left: ${GROUP_COL}px; right: 0; top: ${y}px; height: ${s.laneHeight}px;
        background: ${baseColor};
        display: flex; align-items: center; justify-content: flex-end;
        padding-right: 8px; font-size: 12px; color: #444;
        box-sizing: border-box; overflow: hidden;
      `;
      row.textContent = sw.label;
      wrap.appendChild(row);
    }
  });

  // Group span cells (left GROUP_COL column, absolutely positioned, can span rows)
  for (const gs of groupSpans) {
    const y = gs.firstIdx * s.laneHeight;
    const h = gs.count  * s.laneHeight;

    const cell = document.createElement('div');
    cell.style.cssText = `
      position: absolute; left: 0; top: ${y}px; width: ${GROUP_COL - 2}px; height: ${h}px;
      background: #dde4f0; cursor: pointer;
      display: flex; align-items: center; justify-content: center; overflow: hidden;
      border-right: 1px solid #bcc8de;
    `;
    cell.addEventListener('click', () => { s.collapsedGroups.add(gs.id); onChange(); });

    const text = document.createElement('span');
    text.style.cssText = `
      transform: rotate(-90deg);
      font-size: 11px; font-weight: 600; color: #336;
      white-space: nowrap; pointer-events: none;
      max-width: ${h - 10}px; overflow: hidden; text-overflow: ellipsis;
    `;
    text.textContent = '▼ ' + gs.name;
    cell.appendChild(text);
    wrap.appendChild(cell);
  }

  labelCol.appendChild(wrap);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function hexWithOpacity(hex: string, opacity: number): string {
  // Convert e.g. "#4caf50" at 0.18 opacity on white background
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const rr = Math.round(r * opacity + 255 * (1 - opacity));
  const gg = Math.round(g * opacity + 255 * (1 - opacity));
  const bb = Math.round(b * opacity + 255 * (1 - opacity));
  return `rgb(${rr},${gg},${bb})`;
}

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function positionTooltip(event: MouseEvent, tooltip: HTMLElement): void {
  const x = event.clientX + 16;
  const y = event.clientY + 8;
  const w = tooltip.offsetWidth;
  tooltip.style.left = (x + w > window.innerWidth ? window.innerWidth - w - 8 : x) + 'px';
  tooltip.style.top  = y + 'px';
}
