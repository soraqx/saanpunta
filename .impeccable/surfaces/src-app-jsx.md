---
version: 1
slug: "src-app-jsx"
primary_target: "src/App.jsx"
related_targets: []
---

# Home surface brief

Scope: Single-screen home route. Mode: Operate.
Audience and job: Bulacan commuters need to enter an origin and destination and understand whether the app can support their trip.
Action/task: Search for a public transport route between two places, optionally request location, and choose a map pin.
Proof/content: Canonical route files are currently empty; place suggestions are clearly marked development fixtures. Only verified route records display on the map.
Constraints: Mobile-first, Vercel-hosted static frontend, no location history, preserve manual use, keep providers and data limits explicit. Convex is planned but not integrated.
Map tiles: OpenStreetMap standard raster tiles; show attribution, honor browser caching, no prefetch or offline use, best-effort only.
Unresolved: Place-search provider, reviewed transit data, fare evidence, and external report-form URLs.

## Direction contract

THESIS: Put the commuter's next decision first; refuse a marketing hero, dashboard, or fabricated route result.
OWN-WORLD: Almanac's slate paper, pale sheet, blue-black ink, Hanken Grotesk, Newsreader, mono figures, hairlines, and restrained magenta.
STORY: Enter two places, use location only on request, inspect a verified mapped direction when available, and see an honest empty state otherwise.
FIRST VIEWPORT: Compact title and journey form lead; the primary action and Explore map stay together. The Bulacan base map sits beside the form on desktop and below it on mobile.
FORM: Task-led search-and-map split, chosen directly from the specified commuter task. Seed key: none; no concept roll for this precise request.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
