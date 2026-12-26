// Canvas rendering plus pointer input: drag stations, draw lines and rivers, pan and zoom.
import { dist, cost, track } from './graph.js';
export const LINE_COLORS = ['#d6334c', '#0f8a72', '#7c52c4'];

let links, linksFor; // schematic local roads, worked out once
function localRoads(state) {
  if (linksFor === state.home) return links;
  linksFor = state.home;
  return links = state.home.flatMap(a => state.home.filter(b => b !== a).sort((p, q) => dist(a, p) - dist(a, q)).slice(0, 2)
    .filter(b => !state.barriers.some(x => ['river', 'creek', 'coast'].includes(x.type) && cost(a, b, [x], []) > dist(a, b))).map(b => [a, b]));
}

export function draw(canvas, state, view, opts = {}) {
  const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w) return;
  if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
  if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d'), css = getComputedStyle(document.body);
  const color = n => css.getPropertyValue(n).trim();
  const small = opts.small, size = small ? 0.6 : 1;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.lineCap = g.lineJoin = 'round';
  const P = p => [p[0] * view.k + view.x, p[1] * view.k + view.y];
  const trace = (pts, smooth) => {
    const q = pts.map(P);
    g.beginPath(); g.moveTo(...q[0]);
    for (let i = 1; i < q.length; i++) {
      if (smooth && i < q.length - 1) g.quadraticCurveTo(...q[i], (q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2);
      else g.lineTo(...q[i]);
    }
  };
  const stroke = (pts, c, width, dash = [], smooth) => {
    trace(pts, smooth); g.strokeStyle = c; g.lineWidth = width * size; g.setLineDash(dash); g.stroke(); g.setLineDash([]);
  };
  const label = (text, p, c) => {
    if (small) return;
    g.font = 'italic 600 12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = c; g.fillText(text, ...P(p));
  };
  const find = type => state.barriers.filter(b => b.type === type);
  const [coast] = find('coast'), first = coast.points[0], last = coast.points.at(-1);

  // sea, forests, then roads, railway and water
  trace([[-60, -30], [first[0], -30], ...coast.points, [last[0], 60], [-60, 60]]);
  g.fillStyle = color('--water'); g.fill();
  label('Arabian Sea', [0.3, 17], color('--watertext'));
  find('protected_area').forEach(f => {
    trace(f.points); g.fillStyle = color('--forest'); g.fill();
    stroke(f.points, color('--forestedge'), 1.5);
    const mid = [0, 1].map(i => f.points.slice(1).reduce((s, p) => s + p[i], 0) / (f.points.length - 1));
    label(f.name === 'Sanjay' ? 'National Park' : 'Sanctuary', mid, color('--foresttext'));
  });
  localRoads(state).forEach(l => stroke(l, color('--street'), 2));
  find('highway').forEach(r => { stroke(r.points, color('--roadedge'), 7, [], true); stroke(r.points, color('--road'), 4, [], true); label('NH-48', [r.points[2][0] + 1.3, r.points[2][1]], color('--roadedge')); });
  find('railway').forEach(r => { stroke(r.points, color('--rail'), 5, [], true); stroke(r.points, color('--map'), 2.5, [8, 8], true); });
  [...find('river'), ...find('creek')].forEach(r => {
    stroke(r.points, color('--shore'), 17, [], true); stroke(r.points, color('--water'), 13, [], true);
    label(r.name, [r.points[2][0], r.points[2][1] + (r.type === 'river' ? 0.9 : 1.2)], color('--watertext'));
  });
  state.rivers.forEach(r => { if (r.length > 1) { stroke(r, color('--shore'), 13, [], true); stroke(r, color('--newriver'), 8, [], true); } });

  const spans = []; // bridge positions on screen
  // metro lines follow their real track, including detours and bridges
  const rides = (a, b) => track(state.pos[a], state.pos[b], state.barriers, state.rivers);
  state.lines.forEach((line, l) => line.forEach((s, i) => {
    if (!i) return;
    const t = rides(line[i - 1], s), off = (l - 1) * 3 * size;
    g.save(); g.translate(off, off);
    stroke(t.pts, LINE_COLORS[l], 5);
    t.bridges.forEach(([x, y]) => spans.push([P([x, y])[0] + off, P([x, y])[1] + off]));
    g.restore();
  }));

  // selected trip: walk or feeder legs (dotted) and the train ride (dashed)
  if (opts.route) {
    const { from, to, path } = opts.route, A = state.home[from], B = state.home[to];
    if (!path.length) stroke([A, B], color('--route'), 4, [3, 8]);
    else {
      const ride = path.flatMap((n, i) => i && n.l === path[i - 1].l ? rides(path[i - 1].s, n.s).pts : [state.pos[n.s]]);
      stroke(ride, color('--route'), 11); stroke(ride, color('--glow'), 6, [10, 7]);
      stroke([A, state.pos[path[0].s]], color('--route'), 3, [2, 6]);
      stroke([state.pos[path.at(-1).s], B], color('--route'), 3, [2, 6]);
    }
    [[A, 'A'], [B, 'B']].forEach(([p, t]) => { const [x, y] = P(p); g.fillStyle = color('--route'); g.beginPath(); g.arc(x + 13, y + 11, 9, 0, 7); g.fill(); g.fillStyle = color('--card'); g.font = '700 11px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + 13, y + 11); });
  }

  // bridges go on top, so the highlighted trip does not hide them
  g.fillStyle = color('--card'); g.strokeStyle = color('--ink'); g.lineWidth = 2;
  spans.forEach(([x, y]) => { const r = 6 * size; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.strokeRect(x - r, y - r, 2 * r, 2 * r); });

  const onLine = new Set(state.lines.flat()), boxes = [];
  state.pos.forEach((p, i) => {
    if (dist(p, state.home[i]) > 0.1) stroke([state.home[i], p], color('--muted'), 2, [3, 4]);
    const [x, y] = P(p);
    g.beginPath(); g.arc(x, y, 6 * size, 0, 7);
    g.fillStyle = onLine.has(i) ? color('--card') : color('--lonely'); g.fill();
    g.strokeStyle = color('--ink'); g.lineWidth = 1.5; g.stroke();
    if (small) return;
    // label above the dot: name, then population; move it if it would overlap
    g.font = '600 11px system-ui, sans-serif';
    const name = state.names[i], pop = Math.round(state.pop[i] / 1000) + 'k ' + state.popNote[i];
    const bw = g.measureText(name).width + 4;
    const spots = [[0, -33], [0, 9], [bw / 2 + 9, -13], [-bw / 2 - 9, -13], [0, -59], [0, 35]];
    const box = ([dx, dy]) => [x + dx - bw / 2, y + dy, bw, 25];
    const free = b => !boxes.some(o => b[0] < o[0] + o[2] && o[0] < b[0] + b[2] && b[1] < o[1] + o[3] && o[1] < b[1] + b[3]);
    const spot = spots.find(s => free(box(s)));
    if (!spot && w < 600) return; // narrow screens: zoom in to see more names
    const b = box(spot || spots[0]);
    boxes.push(b);
    g.textAlign = 'center'; g.textBaseline = 'top';
    g.lineWidth = 3; g.strokeStyle = color('--map'); g.fillStyle = color('--ink');
    g.strokeText(name, b[0] + bw / 2, b[1]); g.fillText(name, b[0] + bw / 2, b[1]);
    g.font = '11px system-ui, sans-serif'; g.fillStyle = color('--muted');
    if (w < 600) return;
    g.strokeText(pop, b[0] + bw / 2, b[1] + 12); g.fillText(pop, b[0] + bw / 2, b[1] + 12);
  });
}

export function fit(canvas, points) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]), pad = 45;
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys) - 2.5, Math.max(...ys)];
  const k = Math.min((canvas.clientWidth - 2 * pad) / (x1 - x0), (canvas.clientHeight - 2 * pad) / (y1 - y0));
  return { k, x: canvas.clientWidth / 2 - k * (x0 + x1) / 2, y: canvas.clientHeight / 2 - k * (y0 + y1) / 2 };
}

export function control(canvas, app) {
  let drag = null;
  let pinch = null; // two-finger gesture in progress
  const at = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const world = ([x, y]) => [(x - app.view.x) / app.view.k, (y - app.view.y) / app.view.k];
  canvas.onpointerdown = e => {
    if (!e.isPrimary || pinch) return;
    canvas.setPointerCapture(e.pointerId);
    app.snapshot();
    const screen = at(e), p = world(screen);
    const s = app.state.pos.findIndex(q => dist(p, q) * app.view.k < 12);
    if (app.mode === 'river') { drag = { river: [p] }; app.state.rivers.push(drag.river); }
    else if (app.mode === 'draw' && s >= 0) drag = { tap: s, start: screen };
    else if (app.mode === 'move' && s >= 0) drag = { s, from: app.state.pos[s] };
    else drag = { pan: screen };
  };
  canvas.onpointermove = e => {
    if (!e.isPrimary || pinch || !drag) return;
    const screen = at(e), p = world(screen);
    if (drag.tap !== undefined) { // a tap that turns into a swipe pans the map
      if (dist(screen, drag.start) > 10) drag = { pan: screen };
      return;
    }
    if (drag.river) { if (dist(p, drag.river.at(-1)) > 0.3) { drag.river.push(p); app.changed(); } }
    else if (drag.pan) { app.view.x += screen[0] - drag.pan[0]; app.view.y += screen[1] - drag.pan[1]; drag.pan = screen; app.redraw(); }
    else if (!app.blocked(p)) { app.state.pos[drag.s] = p; app.changed(); }
  };
  canvas.onpointerup = canvas.onpointercancel = e => {
    if (!e.isPrimary) return;
    if (drag?.tap !== undefined && e.type === 'pointerup') app.toggle(drag.tap);
    if (drag?.river && drag.river.length < 2) { app.state.rivers.pop(); app.changed(); }
    drag = null;
  };
  app.zoom = (f, [x, y] = [canvas.clientWidth / 2, canvas.clientHeight / 2]) => {
    const v = app.view;
    f = Math.min(200, Math.max(3, v.k * f)) / v.k; // keep the zoom within useful limits
    app.view = { k: v.k * f, x: x - (x - v.x) * f, y: y - (y - v.y) * f };
    app.redraw();
  };
  // Pinch zoom uses touch events, which phone browsers report reliably for two fingers.
  const measure = ([a, b]) => { const p = at(a), q = at(b); return { gap: dist(p, q) || 1, mid: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] }; };
  const touch = e => {
    e.preventDefault(); // stop the browser zooming or scrolling the page instead
    if (e.touches.length < 2) { pinch = null; return; }
    const now = measure(e.touches);
    if (!pinch) { // undo whatever the first finger started
      if (drag?.river) { app.state.rivers.pop(); app.changed(); }
      if (drag?.from) { app.state.pos[drag.s] = drag.from; app.changed(); }
      drag = null;
    } else {
      app.view.x += now.mid[0] - pinch.mid[0]; app.view.y += now.mid[1] - pinch.mid[1];
      app.zoom(now.gap / pinch.gap, now.mid);
    }
    pinch = now;
  };
  canvas.addEventListener('touchstart', touch, { passive: false });
  canvas.addEventListener('touchmove', touch, { passive: false });
  const lift = e => { if (e.touches.length < 2) pinch = null; };
  canvas.addEventListener('touchend', lift);
  canvas.addEventListener('touchcancel', lift);
  for (const type of ['gesturestart', 'gesturechange']) canvas.addEventListener(type, e => e.preventDefault()); // iPhone Safari
  canvas.onwheel = e => { e.preventDefault(); app.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, at(e)); };
}
