// Canvas rendering plus pointer input: drag stations, draw lines and rivers, pan and zoom.
import { dist } from './graph.js';
export const LINE_COLORS = ['#d6334c', '#0f8a72', '#7c52c4'];

export function draw(canvas, state, view, opts = {}) {
  const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
  if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d'), css = getComputedStyle(document.body);
  const color = n => css.getPropertyValue(n).trim();
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const P = p => [p[0] * view.k + view.x, p[1] * view.k + view.y];
  const path = (pts, stroke, width, dash = [], off = 0) => {
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(P(p)[0] + off, P(p)[1] + off) : g.moveTo(P(p)[0] + off, P(p)[1] + off));
    g.strokeStyle = stroke; g.lineWidth = width; g.setLineDash(dash); g.lineCap = g.lineJoin = 'round'; g.stroke(); g.setLineDash([]);
  };
  const look = { river: ['--water', 9], creek: ['--water', 6], railway: ['--rail', 2, [7, 5]], highway: ['--road', 3], protected_area: ['--forest', 12] };
  state.barriers.forEach(b => { const [c, width, dash] = look[b.type]; path(b.points, color(c), width, dash); });
  state.rivers.forEach(r => path(r, color('--newriver'), 8));
  state.lines.forEach((l, i) => path(l.map(s => state.pos[s]), LINE_COLORS[i], opts.small ? 3 : 4, [], (i - 1) * (opts.small ? 2 : 4)));
  if (opts.route) path(opts.route.map(n => state.pos[n.s]), color('--route'), 4, [8, 7]);

  const onLine = new Set(state.lines.flat()), boxes = [];
  state.pos.forEach((p, i) => {
    const [x, y] = P(p);
    g.beginPath(); g.arc(x, y, opts.small ? 3.5 : 6, 0, 7);
    g.fillStyle = onLine.has(i) ? color('--card') : color('--lonely'); g.fill();
    g.strokeStyle = color('--ink'); g.lineWidth = 1.5; g.stroke();
    if (opts.small) return;
    // label above the dot: name, then population; move further out if it would overlap
    g.font = '600 11px system-ui, sans-serif';
    const name = state.names[i], pop = Math.round(state.pop[i] / 1000) + 'k';
    const bw = Math.max(g.measureText(name).width, g.measureText(pop).width) + 4;
    const spots = [[0, -33], [0, 9], [bw / 2 + 9, -13], [-bw / 2 - 9, -13], [0, -59], [0, 35]];
    const box = ([dx, dy]) => [x + dx - bw / 2, y + dy, bw, 25];
    const free = b => !boxes.some(o => b[0] < o[0] + o[2] && o[0] < b[0] + b[2] && b[1] < o[1] + o[3] && o[1] < b[1] + b[3]);
    const b = box(spots.find(s => free(box(s))) || spots[0]);
    boxes.push(b);
    g.textAlign = 'center'; g.textBaseline = 'top';
    g.lineWidth = 3; g.strokeStyle = color('--map'); g.fillStyle = color('--ink');
    g.strokeText(name, b[0] + bw / 2, b[1]); g.fillText(name, b[0] + bw / 2, b[1]);
    g.font = '11px system-ui, sans-serif'; g.fillStyle = color('--muted');
    g.strokeText(pop, b[0] + bw / 2, b[1] + 12); g.fillText(pop, b[0] + bw / 2, b[1] + 12);
  });
}

export function fit(canvas, points) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]), pad = 45;
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min((canvas.clientWidth - 2 * pad) / (x1 - x0), (canvas.clientHeight - 2 * pad) / (y1 - y0));
  return { k, x: canvas.clientWidth / 2 - k * (x0 + x1) / 2, y: canvas.clientHeight / 2 - k * (y0 + y1) / 2 };
}

export function control(canvas, app) {
  let drag = null;
  const at = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const world = ([x, y]) => [(x - app.view.x) / app.view.k, (y - app.view.y) / app.view.k];
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    const screen = at(e), p = world(screen);
    const s = app.state.pos.findIndex(q => dist(p, q) * app.view.k < 12);
    if (app.mode === 'river') { drag = { river: [p] }; app.state.rivers.push(drag.river); }
    else if (app.mode === 'draw' && s >= 0) app.toggle(s);
    else if (app.mode === 'move' && s >= 0) drag = { s };
    else drag = { pan: screen };
  };
  canvas.onpointermove = e => {
    if (!drag) return;
    const screen = at(e), p = world(screen);
    if (drag.river) { if (dist(p, drag.river.at(-1)) > 0.3) { drag.river.push(p); app.changed(); } }
    else if (drag.pan) { app.view.x += screen[0] - drag.pan[0]; app.view.y += screen[1] - drag.pan[1]; drag.pan = screen; app.redraw(); }
    else { app.state.pos[drag.s] = p; app.changed(); }
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    if (drag?.river && drag.river.length < 2) app.state.rivers.pop();
    drag = null;
  };
  app.zoom = (f, [x, y] = [canvas.clientWidth / 2, canvas.clientHeight / 2]) => {
    const v = app.view;
    app.view = { k: v.k * f, x: x - (x - v.x) * f, y: y - (y - v.y) * f };
    app.redraw();
  };
  canvas.onwheel = e => { e.preventDefault(); app.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, at(e)); };
}
