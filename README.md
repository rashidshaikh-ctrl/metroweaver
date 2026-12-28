MetroWeaver
Design 3 metro lines for Vasai-Virar and Mira-Bhayandar within a track budget.
NOTE: The color sceheme has been changed it's a bit different from the demo video

Live demo: https://rashidshaikh-ctrl.github.io/metroweaver/

Run it
`python3 -m http.server` in this folder, then open http://localhost:8000.
GitHub: Settings > Pages > Deploy from a branch > main, / (root).

## Rules of the model (edit `RULES` in `js/graph.js`)
- Metro 33 km/h + 0.5 min per stop, 4 min first wait, 6 min per train change.
- Walk at 4.5 km/h up to 1.2 km, otherwise feeder at 15 km/h + 5 min.
- Direct road trip: 1.3 x distance at 18 km/h + 5 min. A trip uses whichever is faster.
- Rivers, creek, railway and highway are crossed on marked bridges; distance is the drawn length. Protected areas are routed around.
- Drawn river: go round an end if it adds under 2 km, otherwise bridge.
- Covered: a station on a line within 2 km of track-style distance.
- Averages are weighted by population at both ends. Average changes counts metro trips only (not direct road).
- Nested areas are subtracted from the broader one (see `NESTED` in `js/metrics.js`). Some nestings are only "likely" or "may" in the data notes.
- Score (lower is better) = time + 2 x changes x metro share + 40 x uncovered population share.
- Only Arnala's figure is census-based (2011); the rest are 2024 estimates.

## Tests
`node --test` (Node 20+).

## Limits
- Barrier shapes are approximated from a few sample points.
- The sea/coast is not treated as an obstacle.
- Road trips use the same geometry as track, not a real road network.
- The designer is a heuristic, not a proven best network.

## Online saving (Supabase)
1. Create a free project at https://supabase.com.
2. In SQL Editor, run `supabase.sql`.
3. Copy the project URL and the publishable (or anon) key into `js/cloud-config.js`. Never use the secret/service_role key.
4. Commit and push.

Saved layouts are shared: every visitor can see them and add their own. "Delete my saved layouts" removes only those saved from your device. Without setup, or offline, layouts stay in the browser.
