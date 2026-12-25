import { RULES, cost, buildGraph, dijkstra } from './graph.js';

// Child localities that the dataset notes place (or may place) inside a broader figure.
export const NESTED = { 'Global City': 'Virar West', Waliv: 'Vasai East', Sativali: 'Vasai East', 'Vasai Road W': 'Vasai West', 'Ramdev Park': 'Mira Road E' };
// Weights: a parent keeps only the remainder after its children, so nobody is counted twice.
export function weights(names, pop) {
  const out = pop.slice();
  Object.entries(NESTED).forEach(([c, p]) => {
    const i = names.indexOf(c), j = names.indexOf(p);
    if (i >= 0 && j >= 0) out[j] = Math.max(0, out[j] - pop[i]);
  });
  return out;
}
function context(state, memo = new Map()) {
  const km = (a, b) => {
    const k = `${a},${b}`;
    if (!memo.has(k)) memo.set(k, cost(a, b, state.barriers, state.rivers));
    return memo.get(k);
  };
  const toStation = state.home.map(h => state.pos.map(p => km(h, p)));
  const access = toStation.map(row => row.map(d => Math.min(d <= 1.2 ? Infinity : d / RULES.feederKmh * 60 + 5, d / RULES.walkKmh * 60)));
  return { graph: buildGraph(state, km), km, toStation, access };
}
const search = (c, from) => dijkstra(c.graph, c.graph.nodes.map((n, i) => c.graph.open[i] ? c.access[from][n.s] + RULES.wait : Infinity));
const roadTime = (state, c, a, b) => a === b ? 0 : c.km(state.home[a], state.home[b]) * 1.3 / RULES.busKmh * 60 + 5;
function best(state, c, r, from, to) {
  let out = { time: roadTime(state, c, from, to), changes: 0, end: -1 };
  if (from !== to) c.graph.nodes.forEach((n, i) => {
    const t = r.d[i] + c.access[to][n.s];
    if (t < out.time) out = { time: t, changes: r.changes[i], end: i };
  });
  return out;
}
export function trip(state, from, to) {
  const c = context(state), r = search(c, from), out = best(state, c, r, from, to), path = [];
  for (let i = out.end; i >= 0; i = r.prev[i] ?? -1) path.unshift(c.graph.nodes[i]);
  return { ...out, path, road: roadTime(state, c, from, to) };
}
export function evaluate(state, memo) {
  const c = context(state, memo), pop = weights(state.names, state.pop);
  let time = 0, weight = 0, changes = 0, riders = 0;
  state.home.forEach((_, a) => {
    const r = search(c, a);
    state.home.forEach((_, b) => {
      const w = a === b ? 0 : pop[a] * pop[b];
      if (!w) return;
      const t = best(state, c, r, a, b);
      if (!(t.time < Infinity)) return;
      time += w * t.time; weight += w;
      if (t.end >= 0) { changes += w * t.changes; riders += w; }
    });
  });
  const stations = [...new Set(state.lines.filter(l => l.length > 1).flat())];
  const unserved = state.home.map((_, i) => i).filter(i => !stations.some(s => c.toStation[i][s] <= RULES.served));
  const total = pop.reduce((a, b) => a + b, 0), unservedPop = unserved.reduce((s, i) => s + pop[i], 0);
  const m = { time: weight ? time / weight : 0, changes: riders ? changes / riders : 0, used: c.graph.used, lineKm: c.graph.lineKm, unserved, unservedPop, total, share: weight ? riders / weight : 0 };
  m.score = m.time + 2 * m.changes * m.share + 40 * unservedPop / total; // lower is better
  return m;
}
