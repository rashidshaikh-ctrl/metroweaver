// Simple search-and-improve: grow 3 lines, then trim ends and regrow.
import { dist } from './graph.js';
import { evaluate } from './metrics.js';

export function design(state) {
  const run = lines => evaluate({ ...state, lines });
  let lines = [[], [], []], now = run(lines);

  for (let l = 0; l < 3; l++) { // seed each line with its most useful first link
    let pick = null;
    state.pos.forEach((p, a) => state.pos.forEach((q, b) => {
      if (b <= a || dist(p, q) > 8) return;
      const next = lines.map((x, i) => i === l ? [a, b] : x), m = run(next);
      const value = (now.score - m.score) / (m.used - now.used);
      if (m.used <= state.budget / (3 - l) + now.used * (2 - l) / (3 - l) && (!pick || value > pick.value)) pick = { next, m, value };
    }));
    if (pick) ({ next: lines, m: now } = pick);
  }

  const grow = () => {
    for (;;) {
      let pick = null;
      lines.forEach((line, l) => {
        if (!line.length) return;
        state.pos.forEach((p, s) => {
          if (line.includes(s)) return;
          [0, line.length].forEach(at => {
            if (dist(p, state.pos[line[at ? at - 1 : 0]]) > 8) return;
            const next = lines.map((x, i) => i === l ? [...x.slice(0, at), s, ...x.slice(at)] : x), m = run(next);
            const value = (now.score - m.score) / Math.max(m.used - now.used, 0.1);
            if (m.used <= state.budget && now.score - m.score > 0.01 && (!pick || value > pick.value)) pick = { next, m, value };
          });
        });
      });
      if (!pick) return;
      ({ next: lines, m: now } = pick);
    }
  };
  grow();

  for (let pass = 0; pass < 2; pass++) for (let l = 0; l < 3; l++) for (const end of [0, -1]) {
    if (lines[l].length < 3) continue;
    const before = { lines, now };
    lines = lines.map((x, i) => i !== l ? x : end ? x.slice(0, -1) : x.slice(1));
    now = run(lines);
    grow();
    if (now.score >= before.now.score - 0.01) ({ lines, now } = before);
  }
  return lines;
}
