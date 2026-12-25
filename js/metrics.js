import { RULES, cost, buildGraph, dijkstra } from './graph.js';

function context(state) {
  const graph = buildGraph(state);
  // access[home][station]: minutes from a neighbourhood to a station
  const km = state.home.map(h => state.pos.map(p => cost(h, p, state.barriers, state.rivers)));
  const access = km.map(row => row.map(d => d <= 1.2 ? d / RULES.walkKmh * 60 : d / RULES.feederKmh * 60 + 5));
  return { graph, km, access };
}
const search = (c, from) => dijkstra(c.graph, c.graph.nodes.map((n, i) => c.graph.open[i] ? c.access[from][n.s] + RULES.wait : Infinity));

function best(state, c, r, from, to) {
  // Fastest of the metro (walk/feeder + ride) and going directly by road.
  const road = cost(state.home[from], state.home[to], state.barriers, state.rivers);
  let out = { time: road * 1.3 / RULES.busKmh * 60 + 5, changes: 0, end: -1 };
  c.graph.nodes.forEach((n, i) => {
    const t = r.d[i] + c.access[to][n.s];
    if (t < out.time) out = { time: t, changes: r.changes[i], end: i };
  });
  return out;
}

export function trip(state, from, to) {
  const c = context(state), r = search(c, from), out = best(state, c, r, from, to), path = [];
  for (let i = out.end; i >= 0; i = r.prev[i] ?? -1) path.unshift(c.graph.nodes[i]);
  return { ...out, path, road: best(state, { ...c, graph: { nodes: [] } }, r, from, to).time };
}

export function evaluate(state) {
  const c = context(state);
  let time = 0, weight = 0, changes = 0, riders = 0;
  state.home.forEach((_, a) => {
    const r = search(c, a);
    state.home.forEach((_, b) => {
      if (a === b) return;
      const w = state.pop[a] * state.pop[b], t = best(state, c, r, a, b);
      time += w * t.time; weight += w;
      if (t.end >= 0) { changes += w * t.changes; riders += w; }
    });
  });
  const stations = [...new Set(state.lines.filter(l => l.length > 1).flat())];
  const unserved = state.home.map((_, i) => i).filter(i => !stations.some(s => c.km[i][s] <= RULES.served));
  const total = state.pop.reduce((a, b) => a + b, 0);
  const lost = unserved.reduce((a, i) => a + state.pop[i], 0) / total;
  const m = { time: time / weight, changes: riders ? changes / riders : 0, used: c.graph.used, unserved, share: riders / weight };
  m.score = m.time + 2 * m.changes + 40 * lost; // lower is better
  return m;
}
