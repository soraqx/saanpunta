# Design system

## Direction

The home screen uses the selected Almanac visual reference as an Operate surface: a practical task interface for commuters using a phone outdoors. “Saan punta natin?” is the opening headline, not the app name. The restrained palette keeps the search and map readable in bright light; magenta identifies the main action and selected map pins rather than decorating the page.

## Typography

- **Hanken Grotesk 500/600** for headings, controls, and place names.
- **Newsreader 400/500** for body copy, labels, and explanatory text.
- **IBM Plex Mono 400/500** for coordinates and other measurements only, with tabular numerals.
- Fonts load from Google Fonts with system fallbacks. If the network is unavailable, the interface remains usable with the fallback stacks.

## Colors

Colors are defined as OKLCH custom properties in `src/tokens.css`.

| Token | Value | Use |
| --- | --- | --- |
| `--color-paper` | `oklch(84% 0.012 245)` | Cool slate page background |
| `--color-paper-2` | `oklch(81% 0.012 245)` | Alternate surface and map loading background |
| `--color-paper-3` | `oklch(77% 0.012 245)` | Deeper paper step |
| `--color-sheet` | `oklch(93.5% 0.008 245)` | Search and map work surfaces |
| `--color-ink` | `oklch(16% 0.020 245)` | Primary text and firm rules |
| `--color-ink-2` | `oklch(24% 0.018 245)` | Body text |
| `--color-muted` | `oklch(38% 0.016 245)` | Supporting copy |
| `--color-rule` | `oklch(73% 0.013 240)` | Hairline dividers |
| `--color-rule-2` | `oklch(32% 0.018 240)` | Map border and firm rules |
| `--color-accent` | `oklch(45% 0.180 350)` | Primary action and origin pin |
| `--color-accent-2` | `oklch(37% 0.160 350)` | Active action and destination pin |
| `--color-focus` | `oklch(46% 0.190 350)` | Visible keyboard focus |

Error and success states use the semantic `--color-error` and `--color-success` tokens. Text and controls retain explicit labels, so state is not conveyed by color alone.

## Spacing and layout

The shared scale is `2, 4, 8, 12, 16, 24, 40, 64, 96, 144px`, exposed as `--space-*` tokens. The home screen uses a compact responsive page gutter, a task-and-map split at wide widths, and a single column on small screens. At 900px and below, the map follows the search form. Search actions and location controls remain at least 44px tall; primary actions are 50px tall and inputs are 50px tall.

## Surfaces and components

- Cool slate page ground with pale sheet surfaces and a 2px ink rule at each work surface.
- 1px hairlines separate related information. No card shadows, decorative gradients, or rounded card containers; controls use at most a 2px radius.
- The origin and destination fields share one labeled combobox pattern, with keyboard-operable suggestions and explicit fixture labeling.
- Primary and secondary actions share control geometry; the primary is filled magenta and the map action is outlined.
- The commuter map overlays the selected verified directional shape and numbered boarding points when data exists. The route selector and ordered detail list remain available as text; search pins and user position are separate map markers.
- Focus rings are visible; reduced-motion preferences are honored. The map can be panned by keyboard, with a separate “Set pin at map center” action for selecting a coordinate.

## Map and data boundaries

- **Tiles:** OpenStreetMap standard raster tiles at `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, selected for the initial prototype. Leaflet shows visible OpenStreetMap attribution. Browser caching and referrer behavior are left at their defaults; the app does not prefetch tiles or offer offline basemaps. Tile availability is best-effort and has no SLA. Follow the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/) and [copyright attribution](https://www.openstreetmap.org/copyright). `VITE_MAP_TILE_URL` can override the tile URL at build time.
- **Place search:** no external provider is integrated. The local city and municipality suggestions in `src/data/development-places.js` are development fixtures only and have no coordinates or transit meaning.
- **Transit data:** Convex is the published transit-data store. JSON/GeoJSON import packages are validated and upserted through internal Convex CLI mutations; permanent external IDs remain separate from Convex document IDs. The local `tools/authoring.html` page can save a selected direction only to a matching development deployment through its loopback-only Vite bridge, after reviewing conversion warnings and shared-pattern effects. Its stored-draft preview is read-only and remains separate from the editable local copy. These authoring operations are excluded from production builds. Existing `public/data/transit/` files are not a fallback. See `docs/convex-transit-data.md`.
- **Transit display:** a small Convex data-access layer lists published route summaries, fetches the selected route's published direction summaries, then fetches selected geometry and ordered points. Public reads exclude drafts, test evidence, and patterns with unpublished dependencies. The shell and base map remain usable if Convex is not configured or unavailable; the route area reports that state rather than showing fixtures. No real Bulacan route records are present yet. Journey matching, fare data, and service schedules remain unconnected.
- **Location:** browser permission is requested only after “Use current location” or “Explore map.” The “Explore map” action centers the map after success without changing the origin. Location remains in memory only and is not saved.

## Static deployment

Vite builds static assets for Vercel and emits the production site to `dist/`.
The app is served from the domain root (`/`); do not set a GitHub Pages
repository subpath. No client-side router or Vercel rewrite is required. The
Vercel project should use the Vite framework preset, `npm run build`, and
`dist` as its output directory. The initial production JavaScript bundle is
kept separate from map tiles, which are fetched only for the map viewport.

The Vercel frontend uses the browser-safe `VITE_CONVEX_URL`. Convex is not
configured in this repository; without it, the shell and base map load while
transit data is explicitly unavailable. `CONVEX_DEPLOYMENT` is CLI configuration
written locally by Convex, not a frontend variable. Use separate Convex
development and production deployments. Leave Vercel Preview without a
production URL until a separate preview backend is configured.

Pending integrations include user-owned Convex deployment setup, surveyed
production transit records, journey matching, evidence-backed fare information,
an external place-search provider, and report-form URLs.
