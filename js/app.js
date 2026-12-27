// Main controller: loads the JSON and connects the UI to the algorithms.
import { toKm, buildBarriers } from './graph.js';
import { evaluate, trip } from './metrics.js';
import { inside } from './graph.js';
import { draw, fit, control, LINE_COLORS } from './map.js';
import * as cloud from './cloud.js';

const $ = id => document.getElementById(id);
const store = {
  get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
};
const app = { mode: 'move', kind: 'hand', layouts: [] };
const point = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const valid = l => l && typeof l.name === 'string' && Number.isFinite(l.budget) && Array.isArray(l.pos) && l.pos.length === 24 && l.pos.every(point)
  && Array.isArray(l.lines) && l.lines.length === 3 && l.lines.every(x => Array.isArray(x) && x.every(s => Number.isInteger(s) && s >= 0 && s < 24))
  && Array.isArray(l.rivers) && l.rivers.every(r => Array.isArray(r) && r.every(point));
const saved = store.get('mw-layouts');
app.layouts = Array.isArray(saved) ? saved.filter(valid) : [];
app.layouts.forEach(l => l.id ||= crypto.randomUUID());
let owner = store.get('mw-owner'); // identifies this device, so it can delete its own layouts
if (typeof owner !== 'string') store.set('mw-owner', owner = crypto.randomUUID());
document.body.classList.toggle('dark', !!store.get('mw-dark'));

const note = text => { $('sync').textContent = text; };
// Upload anything not yet online, then show the shared list from the server.
async function sync() {
  if (!cloud.enabled) return note('Online saving is not set up: layouts stay on this device.');
  try {
    for (const l of app.layouts.filter(x => !x.synced)) { await cloud.save(owner, l); l.synced = true; }
    const online = (await cloud.load()).filter(valid);
    app.layouts = [...online, ...app.layouts.filter(x => !x.synced)];
    store.set('mw-layouts', app.layouts);
    $('left').replaceChildren(); $('right').replaceChildren(); listLayouts();
    note('Saved layouts are online.');
  } catch { note('Could not reach online storage. Layouts are kept on this device and will upload later.'); }
}

const city = await fetch('data/city-data.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => {
  if (!d?.locations?.length || !d.locations.every(l => l.name && Number.isFinite(l.position?.latitude) && Number.isFinite(l.position?.longitude) && l.population?.value > 0 && Array.isArray(l.barriers))) throw new Error('Invalid data');
  return d;
}).catch(e => { $('status').textContent = 'Could not load data/city-data.json. Run through a local server or GitHub Pages.'; throw e; });
const home = city.locations.map(l => toKm(l.position.latitude, l.position.longitude));
const state = app.state = {
  names: city.locations.map(l => l.name), pop: city.locations.map(l => l.population.value),
  popNote: city.locations.map(l => `${l.population.is_estimate ? 'est.' : 'census'} ${l.population.year}`), home, pos: home.slice(), barriers: buildBarriers(city), rivers: [], budget: 80, lines: [[], [], []]
};

app.redraw = () => draw($('map'), state, app.view, { route: app.tab === 'route' ? app.route : null });
app.snapshot = () => { app.before = app.m; };
let queued = 0;
app.changed = () => { queued ||= requestAnimationFrame(update); }; // at most once per frame
app.blocked = p => state.barriers.some(b => b.type === 'protected_area' && inside(p, b.points));
function update() {
  queued = 0;
  const t0 = performance.now();
  const m = evaluate(state);
  const r = trip(state, +$('from').value, +$('to').value);
  app.route = { from: +$('from').value, to: +$('to').value, path: r.path };
  app.m = m;
  const d = (now, old, unit) => `${now - old >= 0 ? '+' : ''}${(now - old).toFixed(1)} ${unit}`;
  $('delta').textContent = app.before ? `Last change: time ${d(m.time, app.before.time, 'min')}, track ${d(m.used, app.before.used, 'km')}` : '';
  app.redraw();
  const ms = performance.now() - t0;
  $('time').textContent = m.time.toFixed(1) + ' min';
  $('changes').textContent = m.changes.toFixed(2);
  $('used').textContent = `${m.used.toFixed(1)} / ${state.budget} km`;
  $('lineKm').textContent = m.lineKm.map((k, i) => `Line ${i + 1}: ${k.toFixed(1)} km`).join(' · ');
  $('used').classList.toggle('bad', m.used > state.budget);
  $('share').textContent = Math.round(m.share * 100) + '%';
  $('unserved').textContent = m.unserved.length;
  $('unservedNames').textContent = (m.unserved.map(i => state.names[i]).join(', ') || 'None') + ` (about ${Math.round(m.unservedPop / 1000)}k of ${Math.round(m.total / 1000)}k people)`;
  $('score').textContent = m.score.toFixed(1);
  $('status').textContent = (m.used > state.budget ? 'Over budget. ' : '') + `Recalculated and redrawn in ${ms.toFixed(1)} ms`;
  const steps = r.path.filter((n, i) => i && n.l !== r.path[i - 1].l).map(n => `change to Line ${n.l + 1} at ${state.names[n.s]}`);
  $('route').textContent = r.path.length
    ? `${r.time.toFixed(0)} min, ${r.changes} change(s). Board Line ${r.path[0].l + 1} at ${state.names[r.path[0].s]}; ${steps.concat('leave at ' + state.names[r.path.at(-1).s]).join('; ')}. By road: ${r.road.toFixed(0)} min.`
    : `${r.time.toFixed(0)} min by road, 0 changes. The metro is not faster for this trip.`;
};
app.toggle = s => {
  const line = state.lines[+$('line').value], i = line.indexOf(s);
  i < 0 ? line.push(s) : line.splice(i, 1);
  if (app.kind === 'auto') app.kind = 'auto, edited';
  app.changed();
};

for (const id of ['from', 'to']) {
  state.names.forEach((n, i) => $(id).add(new Option(n, i)));
  $(id).onchange = app.changed;
}
$('from').value = state.names.indexOf('Arnala');
$('to').value = state.names.indexOf('Mira Road E');

const HELP = { move: 'Drag a station dot. The lines, routes and numbers follow it.', draw: 'Tap stations in order. Tap a station again to remove it.', river: 'Drag across the map. Tracks go round the river or need a bridge.' };
function setMode(mode) {
  app.mode = mode; $('modeHelp').textContent = HELP[mode];
  document.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-pressed', x.dataset.mode === mode));
}
function setTab(tab) {
  app.tab = tab;
  document.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-pressed', x.dataset.tab === tab));
  document.querySelectorAll('[data-panel]').forEach(x => x.hidden = x.dataset.panel !== tab);
  $('mapView').hidden = tab === 'compare'; $('compareView').hidden = tab !== 'compare';
  if (tab !== 'design') setMode('move');
  tab === 'compare' ? compare() : app.redraw();
}
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
document.querySelectorAll('[data-tab], [data-go]').forEach(b => b.onclick = () => setTab(b.dataset.tab || b.dataset.go));
$('drawOwn').onclick = () => { setTab('design'); setMode('draw'); };
$('budget').oninput = e => { app.snapshot(); state.budget = +e.target.value; $('budgetValue').textContent = state.budget; app.changed(); };
// The designer runs only when this button is pressed.
$('design').onclick = () => {
  $('design').disabled = true; $('design').textContent = 'Designing…';
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const sent = JSON.stringify([state.pos, state.rivers, state.budget, state.lines]);
  const done = text => { worker.terminate(); $('design').disabled = false; $('design').textContent = 'Auto-design 3 lines'; if (text) $('status').textContent = text; };
  worker.onerror = () => done('The designer could not run in this browser.');
  worker.onmessage = ({ data }) => {
    if (data.text) { $('status').textContent = data.text + '…'; return; }
    if (data.error) return done(data.error);
    if (sent !== JSON.stringify([state.pos, state.rivers, state.budget, state.lines])) return done('You edited the map while designing, so the result was discarded.');
    done(); app.snapshot(); state.lines = data.lines; app.kind = 'auto'; setTab('design'); app.changed();
  };
  worker.postMessage(state);
};
$('clear').onclick = () => { app.snapshot(); state.lines = [[], [], []]; app.kind = 'hand'; app.changed(); };
$('undoRiver').onclick = () => { app.snapshot(); state.rivers.pop(); app.changed(); };
$('reset').onclick = () => { app.snapshot(); state.pos = state.home.slice(); app.changed(); };
$('zoomIn').onclick = () => app.zoom(1.25);
$('zoomOut').onclick = () => app.zoom(0.8);
$('fit').onclick = () => { app.view = fit($('map'), state.pos); app.redraw(); };
$('theme').onclick = () => {
  const dark = document.body.classList.toggle('dark');
  store.set('mw-dark', dark); app.redraw(); compare();
};

// Saved layouts keep their own lines, stations, rivers and budget.
function listLayouts() {
  for (const id of ['left', 'right']) {
    const old = $(id).value;
    $(id).replaceChildren(...app.layouts.map((l, i) => new Option(l.name, i)));
    $(id).value = old && old < app.layouts.length ? old : Math.max(0, app.layouts.length - (id === 'left' ? 2 : 1));
  }
  compare();
}
function compare() {
  if (!app.layouts.length) {
    ['leftMap', 'rightMap'].forEach(id => $(id).getContext('2d').clearRect(0, 0, $(id).width, $(id).height)); $('table').innerHTML = '<tr><td>Save a layout from the Metrics tab first.</td></tr>'; return; }
  const rows = [['Average travel time (min)', m => m.time.toFixed(1), m => m.time], ['Average train changes', m => m.changes.toFixed(2), m => m.changes],
    ['Track used / budget (km)', (m, l) => `${m.used.toFixed(1)} / ${l.budget}`], ['Areas not covered', m => m.unserved.length, m => m.unserved.length],
    ['Overall score (lower is better)', m => m.score.toFixed(1), m => m.score]];
  const two = ['left', 'right'].map(id => {
    const l = app.layouts[+$(id).value], s = { ...state, ...l };
    draw($(id + 'Map'), s, fit($(id + 'Map'), s.pos), { small: true });
    return { l, m: evaluate(s) };
  });
  if (two[0].l === two[1].l && app.layouts.length < 2) { $('table').innerHTML = '<tr><td>Save a second layout to compare.</td></tr>'; return; }
  $('table').innerHTML = rows.map(([label, show, key]) => `<tr><th>${label}</th>${two.map((x, i) =>
    `<td class="${key && key(x.m) < key(two[1 - i].m) - 0.005 ? 'win' : ''}">${show(x.m, x.l)}</td>`).join('')}</tr>`).join('');
}
$('save').onclick = () => {
  if (!state.lines.some(l => l.length > 1)) { $('status').textContent = 'Draw or design a line before saving.'; return; }
  $('status').textContent = 'Layout saved. Open Compare to see it.';
  const copy = structuredClone({ lines: state.lines, pos: state.pos, rivers: state.rivers, budget: state.budget });
  app.layouts.push({ ...copy, id: crypto.randomUUID(), name: `${app.layouts.length + 1}. ${app.kind}, ${state.budget} km` });
  if (!store.set('mw-layouts', app.layouts)) $('status').textContent = 'Storage unavailable: layout kept for this visit only.'; $('left').replaceChildren(); $('right').replaceChildren(); listLayouts(); sync();
};
$('forget').onclick = async () => {
  if (cloud.enabled) {
    try { await cloud.removeMine(owner); } catch { return note('Could not delete while offline. Try again.'); }
  }
  app.layouts = []; store.set('mw-layouts', []); listLayouts(); sync();
};
$('left').onchange = $('right').onchange = compare;

LINE_COLORS.forEach((c, i) => document.documentElement.style.setProperty('--line' + (i + 1), c));
control($('map'), app);
app.view = fit($('map'), state.pos);
app.changed();
listLayouts();
setMode('move');
setTab('map');
sync();
addEventListener('online', sync);
addEventListener('resize', () => { app.redraw(); if (app.tab === 'compare') compare(); });

// Refit the map when its width changes (rotation, window resize).
let mapWidth = $('map').clientWidth;
new ResizeObserver(() => {
  const w = $('map').clientWidth;
  if (w && w !== mapWidth) { mapWidth = w; app.view = fit($('map'), state.pos); }
  if (w) app.redraw();
}).observe($('map'));
if (matchMedia('(max-width: 900px)').matches) document.querySelector('.legend').open = false;
