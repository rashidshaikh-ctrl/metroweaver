# Fixes
- Nested populations no longer double-counted.
- Fixed penalty distances replaced by bridges and protected-area detours.
- Direct road trips no longer pay barrier penalties as fake km.
- Designer: runs in a Web Worker, always 3 lines, no repeated links, mid-line insertion, cached distances.
- Drags recalculate at most once per frame.
- Invalid data, corrupt or blocked storage handled; compare needs two layouts.
- Added line distances, score, unserved population, data years.

# Test results
node --test: 10/10 pass. Chromium at 1280px and 390px: no console errors, no sideways scroll.
