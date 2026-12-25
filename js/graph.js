// Geometry, barrier checks, adjacency-list graph and Dijkstra.
export const RULES = { metroKmh: 33, dwell: 0.5, wait: 4, transfer: 6, walkKmh: 4.5, feederKmh: 15, busKmh: 18, served: 2,
  penalty: { river: 2, creek: 2, userRiver: 2, railway: 0.5, highway: 0.3, protected_area: 3 } };
export const toKm = (lat, lng) => [(lng - 72.73) * 104.8, (19.5 - lat) * 111];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cross = (a, b, c, d) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;

// The data gives short sample points per locality; join them into barrier lines.
export function buildBarriers(city) {
  const raw = city.locations.flatMap(l => l.barriers);
  const pts = list => list.flatMap(b => b.barrier_points.map(p => toKm(p.lat, p.lng)));
  const byX = a => a.sort((p, q) => p[0] - q[0]);
  const spine = type => { // average railway/highway samples in 1.5 km north-south bands
    const bands = {};
    pts(raw.filter(b => b.type === type)).forEach(p => (bands[Math.round(p[1] / 1.5)] ||= []).push(p));
    return Object.keys(bands).sort((a, b) => a - b).map(k => [0, 1].map(i => bands[k].reduce((s, p) => s + p[i], 0) / bands[k].length));
  };
  const water = raw.filter(b => b.type === 'river' || b.type === 'creek');
  const all = pts(water), vasaiY = [toKm(19.342, 0)[1], toKm(19.32, 0)[1]], northY = toKm(19.475, 0)[1];
  const isVasai = p => p[1] >= vasaiY[0] && p[1] <= vasaiY[1] && p[0] > 6;
  const rest = water.map(b => pts([b]).filter(p => !isVasai(p) && p[1] > northY)).filter(a => a.length > 1);
  return [
    { type: 'river', points: byX(all.filter(p => p[1] <= northY)) },
    { type: 'creek', points: byX(all.filter(isVasai)) },
    ...rest.map(points => ({ type: 'creek', points })),
    { type: 'railway', points: spine('railway') },
    { type: 'highway', points: spine('highway') },
    ...raw.filter(b => b.type === 'protected_area').map(b => ({ type: b.type, points: pts([b]) }))
  ];
}

// Length of a->b in km, plus a penalty for each kind of barrier it crosses.
export function cost(a, b, barriers, rivers) {
  const hit = line => line.some((p, i) => i && cross(a, b, line[i - 1], p));
  const types = new Set(barriers.filter(x => hit(x.points)).map(x => x.type));
  let km = dist(a, b);
  types.forEach(t => km += RULES.penalty[t]);
  rivers.forEach(r => { if (hit(r)) km += RULES.penalty.userRiver; });
  return km;
}

// One node per (station, line). Edges are rides along a line or changes between lines.
export function buildGraph(state) {
  const nodes = [], adj = [], at = {};
  let used = 0;
  state.lines.forEach((line, l) => line.forEach((s, i) => {
    const id = nodes.push({ s, l }) - 1;
    adj.push([]);
    (at[s] ||= []).forEach(o => {
      adj[id].push({ to: o, min: RULES.transfer, change: 1 });
      adj[o].push({ to: id, min: RULES.transfer, change: 1 });
    });
    at[s].push(id);
    if (i) {
      const km = cost(state.pos[line[i - 1]], state.pos[s], state.barriers, state.rivers);
      used += km;
      const min = km / RULES.metroKmh * 60 + RULES.dwell;
      adj[id].push({ to: id - 1, min, change: 0 });
      adj[id - 1].push({ to: id, min, change: 0 });
    }
  }));
  // A line with a single station has no track, so trains cannot use it.
  return { nodes, adj, used, open: nodes.map(n => state.lines[n.l].length > 1) };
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
