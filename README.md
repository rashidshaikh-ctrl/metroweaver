# MetroWeaver
Design 3 metro lines for Vasai-Virar and Mira-Bhayandar within a track budget.

**Live demo:** https://rashidshaikh-ctrl.github.io/metroweaver/

## Run it
`python3 -m http.server` in this folder, then open http://localhost:8000.
GitHub: Settings > Pages > Deploy from a branch > main, / (root).

## Rules of the model (edit `RULES` in `js/graph.js`)
- Metro 33 km/h + 0.5 min per stop, 4 min first wait, 6 min per train change.
- Walk at 4.5 km/h up to 1.2 km, otherwise feeder at 15 km/h + 5 min.
- Direct road trip: 1.3 x distance at 18 km/h + 5 min. A trip uses whichever is faster.
- Barrier penalty (extra km): river, creek or coast 2, forest 3, railway 0.5, highway 0.3.
- A drawn river: track goes round one end if shorter, otherwise a bridge (+2 km).
- An area is covered if a station on a line is within 2 km (barriers included).
- Averages are weighted by the population at both ends.
- Score = average time + 2 x average changes + 40 x share of people not covered.

## Limits
- Barrier lines are joined from a few sample points, so they are approximate.
- Many populations are estimates and some areas overlap (see `data/city-data.json`).
- The designer is a heuristic: a good layout, not a proven best one.
