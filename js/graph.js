// Geometry, barrier checks, adjacency-list graph and Dijkstra.
export const RULES = { metroKmh: 33, dwell: 0.5, wait: 4, transfer: 6, walkKmh: 4.5, feederKmh: 15, busKmh: 18, served: 2, detour: 2, maxForestPad: 0.2 };
export const toKm = (lat, lng) => [(lng - 72.73) * 104.8, (19.5 - lat) * 111];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cross = (a, b, c, d) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;

// Outline of a set of points (convex hull), used for the forest areas.
function hull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = list => list.reduce((h, q) => { while (h.length > 1 && turn(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); return h; }, []).slice(0, -1);
  const h = [...half(p), ...half(p.slice().reverse())];
  return [...h, h[0]];
}

// The data gives short sample points per locality; join them into barrier shapes.
export function buildBarriers(city) {
  const raw = city.locations.flatMap(l => l.barriers);
  const pts = list => list.flatMap(b => b.barrier_points.map(p => toKm(p.lat, p.lng)));
  const bands = (points, pick) => { // one point per 1.5 km north-south band
    const out = {};
    points.forEach(p => (out[Math.round(p[1] / 1.5)] ||= []).push(p));
    return Object.keys(out).sort((a, b) => a - b).map(k => pick(out[k]));
  };
  const average = list => [0, 1].map(i => list.reduce((s, p) => s + p[i], 0) / list.length);
  const westmost = list => list.reduce((a, b) => b[0] < a[0] ? b : a);
  const water = pts(raw.filter(b => b.type === 'river' || b.type === 'creek'));
  const north = toKm(19.475, 0)[1], top = toKm(19.342, 0)[1], bottom = toKm(19.32, 0)[1];
  const vasai = p => p[1] >= top && p[1] <= bottom && p[0] > 6;
  const byX = a => a.sort((p, q) => p[0] - q[0]);
  const coast = bands(water.filter(p => p[1] > north && !vasai(p) && p[0] < 10), westmost);
  const creek = byX(water.filter(vasai));
  const river = byX(water.filter(p => p[1] <= north));
  const forest = name => {
    const p = pts(raw.filter(b => b.type === 'protected_area' && b.name.includes(name)));
    return { type: 'protected_area', name, points: hull([...p, ...p.map(q => [q[0] + 3, q[1]])]) };
  };
  return [
    { type: 'river', name: 'Vaitarna River', points: [...river, [river.at(-1)[0] + 12, river.at(-1)[1] + 0.6]] },
    { type: 'creek', name: 'Vasai Creek', points: [[creek[0][0] - 5, creek[0][1]], ...creek, [creek.at(-1)[0] + 7, creek.at(-1)[1] - 0.8]] },
    { type: 'coast', name: 'Arabian Sea', points: coast },
    { type: 'railway', name: 'Western Railway', points: bands(pts(raw.filter(b => b.type === 'railway')), average) },
    { type: 'highway', name: 'NH-48', points: bands(pts(raw.filter(b => b.type === 'highway')), average) },
    forest('Tungareshwar'), forest('Sanjay')
  ];
}

const hits = (a, b, line) => line.some((p, i) => i && cross(a, b, line[i - 1], p));

const length = pts => pts.reduce((sum, p, i) => i ? sum + dist(pts[i - 1], p) : 0, 0);
export const inside = (p, poly) => poly.reduce((odd, a, i) => {
  const b = poly[i - 1];
  return b && (a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) ? !odd : odd;
}, false);
const blocked = (a, b, areas) => areas.some(f => hits(a, b, f.points) || inside([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], f.points));
const crossing = (p, q, c, d) => { const t = turn(c, d, p) / (turn(c, d, p) - turn(c, d, q)); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };

// Shortest polyline round protected areas (visibility graph + Dijkstra). null if impossible.
function around(a, b, areas) {
  if (areas.some(f => inside(a, f.points) || inside(b, f.points))) return null;
  if (!blocked(a, b, areas)) return [a, b];
  const pts = [a, b];
  areas.forEach(f => {
    const v = f.points.slice(1), c = [0, 1].map(k => v.reduce((s, p) => s + p[k], 0) / v.length);
    v.forEach(p => { const d = dist(c, p) || 1; pts.push([0, 1].map(k => p[k] + (p[k] - c[k]) / d * RULES.maxForestPad)); });
  });
  const adj = pts.map((p, i) => pts.flatMap((q, j) => i !== j && !blocked(p, q, areas) ? [{ to: j, min: dist(p, q), change: 0 }] : []));
  const r = dijkstra({ adj }, pts.map((_, i) => i ? Infinity : 0));
  if (!(r.d[1] < Infinity)) return null;
  const path = [];
  for (let i = 1; i !== undefined; i = r.prev[i]) path.unshift(pts[i]);
  return path;
}

// Track geometry from a to b. km is always the length of pts. Water, rail and road are
// crossed on marked bridges; protected areas are avoided; a drawn river is rounded if cheap.
export function track(a, b, barriers, rivers) {
  const areas = barriers.filter(x => x.type === 'protected_area');
  let pts = around(a, b, areas);
  if (!pts) return { pts: [], bridges: [], km: Infinity };
  rivers.forEach(river => {
    if (river.length < 2) return;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i];
      if (!hits(p, q, river)) continue;
      let best = null, added = RULES.detour;
      for (const [end, next] of [[river[0], river[1]], [river.at(-1), river.at(-2)]]) {
        const len = dist(end, next) || 1, round = [0, 1].map(k => end[k] + (end[k] - next[k]) / len * 0.5);
        const extra = dist(p, round) + dist(round, q) - dist(p, q);
        if (extra < added && !hits(p, round, river) && !hits(round, q, river) && !blocked(p, round, areas) && !blocked(round, q, areas)) { best = round; added = extra; }
      }
      if (best) { pts = [...pts.slice(0, i), best, ...pts.slice(i)]; i++; }
    }
  });
  const bridges = [];
  [...barriers.filter(x => ['river', 'creek', 'railway', 'highway'].includes(x.type)).map(x => x.points), ...rivers].forEach(line => {
    for (let i = 1; i < pts.length; i++) for (let j = 1; j < line.length; j++)
      if (cross(pts[i - 1], pts[i], line[j - 1], line[j])) bridges.push(crossing(pts[i - 1], pts[i], line[j - 1], line[j]));
  });
  return { pts, bridges, km: length(pts) };
}
export const cost = (a, b, barriers, rivers) => track(a, b, barriers, rivers).km;

// One node per (station, line). Edges are rides along a line or changes between lines.
export function buildGraph(state, km_ = (a, b) => cost(a, b, state.barriers, state.rivers)) {
  const nodes = [], adj = [], at = {};
  let used = 0;
  const lineKm = state.lines.map(() => 0);
  state.lines.forEach((line, l) => line.forEach((s, i) => {
    const id = nodes.push({ s, l }) - 1;
    adj.push([]);
    (at[s] ||= []).forEach(o => {
      adj[id].push({ to: o, min: RULES.transfer, change: 1 });
      adj[o].push({ to: id, min: RULES.transfer, change: 1 });
    });
    at[s].push(id);
    if (i) {
      const km = km_(state.pos[line[i - 1]], state.pos[s]);
      used += km; lineKm[l] += km;
      const min = km / RULES.metroKmh * 60 + RULES.dwell;
      adj[id].push({ to: id - 1, min, change: 0 });
      adj[id - 1].push({ to: id, min, change: 0 });
    }
  }));
  // A line with a single station has no track, so trains cannot use it.
  return { nodes, adj, used, lineKm, open: nodes.map(n => state.lines[n.l].length > 1) };
}

export function dijkstra(graph, start) {
  const d = start.slice(), prev = [], changes = d.map(() => 0), done = [];
  for (;;) {
    let u = -1;
    for (let i = 0; i < d.length; i++) if (!done[i] && d[i] < Infinity && (u < 0 || d[i] < d[u])) u = i;
    if (u < 0) return { d, prev, changes };
    done[u] = true;
    for (const e of graph.adj[u]) if (d[u] + e.min < d[e.to]) {
      d[e.to] = d[u] + e.min; prev[e.to] = u; changes[e.to] = changes[u] + e.change;
    }
  }
}
