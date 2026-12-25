import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toKm, dist, buildBarriers, track, dijkstra, inside } from '../js/graph.js';
import { evaluate, trip, weights, NESTED } from '../js/metrics.js';
import { design } from '../js/designer.js';

const city = JSON.parse(readFileSync(new URL('../data/city-data.json', import.meta.url)));
const home = city.locations.map(l => toKm(l.position.latitude, l.position.longitude));
const state = { names: city.locations.map(l => l.name), pop: city.locations.map(l => l.population.value), home, pos: home, barriers: buildBarriers(city), rivers: [], budget: 80, lines: [[], [], []] };
const areas = state.barriers.filter(b => b.type === 'protected_area');
const toy = { names: ['a', 'b', 'c'], pop: [1, 1, 1], home: [[0, 0], [10, 0], [10, 10]], pos: [[0, 0], [10, 0], [10, 10]], barriers: [], rivers: [], lines: [[0, 1], [1, 2], []] };

test('24 entries, none inside a protected area', () => {
  assert.equal(home.length, 24);
  assert.deepEqual(state.names.filter((_, i) => areas.some(a => inside(home[i], a.points))), []);
});
test('nested populations are counted once', () => {
  const sum = a => a.reduce((x, y) => x + y, 0), child = sum(Object.keys(NESTED).map(n => state.pop[state.names.indexOf(n)]));
  assert.equal(sum(weights(state.names, state.pop)), sum(state.pop) - child);
});
test('Dijkstra takes the shorter way', () => {
  const e = (to, min) => ({ to, min, change: 0 });
  assert.deepEqual(dijkstra({ adj: [[e(1, 9), e(2, 1)], [], [e(1, 2)]] }, [0, Infinity, Infinity]).d, [0, 3, 1]);
});
test('transfer count and time', () => {
  const t = trip(toy, 0, 2);
  assert.equal(t.changes, 1);
  assert.ok(Math.abs(t.time - (4 + 2 * (10 / 33 * 60 + 0.5) + 6)) < 1e-9);
});
test('route goes round a protected square; km matches geometry', () => {
  const sq = { type: 'protected_area', points: [[4, -1], [6, -1], [6, 1], [4, 1], [4, -1]] };
  const t = track([0, 0], [10, 0], [sq], []);
  assert.ok(t.km > 10 && t.pts.length > 2);
  assert.equal(t.km, t.pts.reduce((s, p, i) => i ? s + dist(t.pts[i - 1], p) : 0, 0));
  assert.equal(track([0, 0], [5, 0], [sq], []).km, Infinity);
});
test('drawn river: bridge when long, detour when short', () => {
  assert.equal(track([0, 0], [10, 0], [], [[[5, -9], [5, 9]]]).bridges.length, 1);
  assert.equal(track([0, 0], [10, 0], [], [[[5, -9], [5, 0.5]]]).bridges.length, 0);
});
test('moving a station changes the metrics', () => {
  assert.notEqual(evaluate(toy).used, evaluate({ ...toy, pos: [[0, 1], [10, 0], [10, 10]] }).used);
});
for (const budget of [30, 80, 150]) test(`designer: 3 lines within ${budget} km`, () => {
  const s = { ...state, budget }, lines = design(s), m = evaluate({ ...s, lines });
  assert.equal(lines.length, 3);
  assert.ok(lines.every(l => l.length > 1));
  assert.ok(m.used <= budget, `${m.used}`);
  console.log(budget, m.used.toFixed(1), m.score.toFixed(2), m.unserved.length);
});
