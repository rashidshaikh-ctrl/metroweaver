// Heuristic: seed 3 lines, grow greedily, then drop stops and regrow. Not proven optimal.
import { dist } from './graph.js';
import { evaluate } from './metrics.js';

export function design(state, progress = () => {}) {
  const memo = new Map(), run = lines => evaluate({ ...state, lines }, memo);
  const ids = state.pos.map((_, i) => i);
  const links = ids.flatMap(a => ids.filter(b => b > a).map(b => [a, b]));
  const used = (lines, a, b) => lines.some(l => l.some((s, i) => i && ((s === a && l[i - 1] === b) || (s === b && l[i - 1] === a))));
  let lines = [[], [], []], now = run(lines);
  for (let l = 0; l < 3; l++) {
    progress(`Starting line ${l + 1} of 3`);
    let pick = null;
    for (const [a, b] of links) {
      if (dist(state.pos[a], state.pos[b]) > 8 || used(lines, a, b)) continue;
      const next = lines.map((x, i) => i === l ? [a, b] : x), m = run(next);
      const value = (now.score - m.score) / Math.max(m.used - now.used, 0.5);
      // keep room for the lines still to be started
      if (m.used <= state.budget - (2 - l) * 4 && (!pick || value > pick.value)) pick = { next, m, value };
    }
    if (!pick) throw new Error('Budget too small for three lines.');
    ({ next: lines, m: now } = pick);
  }
  const grow = () => {
    for (;;) {
      let pick = null;
      lines.forEach((line, l) => ids.forEach(s => {
        if (line.includes(s)) return;
        for (let at = 0; at <= line.length; at++) {
          const near = [line[at - 1], line[at]].filter(x => x !== undefined);
          if (near.some(n => dist(state.pos[s], state.pos[n]) > 8 || used(lines, s, n))) continue;
          const next = lines.map((x, i) => i === l ? [...x.slice(0, at), s, ...x.slice(at)] : x), m = run(next);
          const gain = now.score - m.score, value = gain / Math.max(m.used - now.used, 0.1);
          if (m.used <= state.budget && gain > 0.01 && (!pick || value > pick.value)) pick = { next, m, value };
        }
      }));
      if (!pick) return;
      ({ next: lines, m: now } = pick);
    }
  };
  progress('Growing lines'); grow();
  for (let l = 0; l < 3; l++) {
    progress(`Improving line ${l + 1} of 3`);
    for (const s of [...lines[l]]) {
      if (lines[l].length < 3 || !lines[l].includes(s)) continue;
      const before = { lines, now };
      lines = lines.map((x, i) => i === l ? x.filter(y => y !== s) : x);
      now = run(lines);
      if (now.used <= state.budget) grow();
      if (now.used > state.budget || now.score >= before.now.score - 0.01) ({ lines, now } = before);
    }
  }
  return lines;
}
