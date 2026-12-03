# First-route authoring workflow

The local editor is a maintainer tool, not an access-controlled page. The
browser has no Convex credentials or direct write operations. When saving a
development draft, it sends the current in-memory source files to a
loopback-only Vite development bridge, which converts and validates the package
and invokes an internal Convex function through the CLI. This is a local
development workflow, not an authentication boundary.

## Start the editor

From the repository root, run:

```powershell
npm.cmd run authoring
```

Open `http://127.0.0.1:5173/tools/authoring.html` if it does not open
automatically. The editor runs locally through Vite. Its HTML entry is not
included in the production build; this is a build boundary, not a security
boundary.

## Portable static source files

The local map editor exports this complete set in `public/data/transit/`:

- `routes.json`: public-facing service name, mode, vehicle class, directional
  pattern IDs, verification status, verification date, and source references.
- `patterns.json`: one independently surveyed direction per record, with its
  route ID, destination sign/headsign, shape ID, ordered boarding-point
  references, observation date, notes, and sources.
- `boarding-points.json`: permanent point IDs, names, latitude/longitude,
  point kind, optional boarding instructions, observation date, and sources.
- `shapes.geojson`: GeoJSON FeatureCollection. Each Feature ID is a permanent
  shape ID; each LineString position is `[longitude, latitude]`.

The metadata JSON files declare `schemaVersion: 1`. Source references are
human-readable citations or URLs. Dates use `YYYY-MM-DD`. Unknown verification
status is explicit as `unknown`; other statuses are `unverified`, `in_review`,
and `verified`.

These four files are portable JSON/GeoJSON source files for static previews and
data exchange. The commuter app now reads published transit records from
Convex; these files are not automatically imported or used as a fallback when
Convex is unavailable. Do not edit `dist/`; it is generated build output.

For Convex import, publication, development/production separation, and draft
inspection, use [the Convex transit data workflow](./convex-transit-data.md).

## Draw a direction and record evidence

1. Choose **Create route**. Enter the public-facing name, mode, vehicle class,
   verification status, and any route source references. Leave facts unknown
   rather than guessing.
2. Choose **Add direction**. Enter the destination sign/headsign, observation
   date, direction notes, and source references for this observation.
3. Choose **Draw route** and click the map in observed travel order. Each click
   adds a LineString vertex without snapping or changing its coordinates. Use
   **Move on map** on a vertex row, then click its new map position. Use **Delete
   vertex** to remove it. **Undo last geometry edit** restores the previous
   geometry or point position.
4. Choose **Place point** and click an observed boarding place. A new point
   starts unclassified and is not automatically added to the boarding order.
   Enter its name and kind, observation date, source references, and boarding
   instructions where useful.
5. Explicitly add a terminal, designated stop, or informal boarding point to
   the direction's ordered list. A landmark is a map reference only and cannot
   be added to that list. Reuse an existing point when the same place serves
   multiple patterns. Use **Up** and **Down** to set order. To reposition a
   point marker, select it and choose **Move selected point on map**, then click
   its new position.
6. Review all validation errors and warnings. Errors block export. Warnings
   include missing sources or observation dates, empty boarding lists, and
   points more than 250 m from the pattern shape. The distance is a review
   prompt only; it never snaps or rejects a point. Crossing Bulacan's boundary
   is allowed.

The map has distinct modes: **Navigate** pans/zooms only, **Draw route** adds
route vertices, **Place point** creates an unclassified marker, **Move selected
vertex** relocates one selected vertex, and **Move selected point** relocates
one selected boarding-point marker. The move modes end after one map click.
Each directional pattern has its own shape; draw the return direction
independently rather than reversing an outbound shape.

## Open, save, and preview

Choose **Open route files** to select the four exported source files. The
editor reads the selected local files in the browser; it does not fetch files
from Convex. Accepts the canonical filenames and harmless browser download
suffixes such as `routes (1).json`. Selecting two files of the same type is
ambiguous and rejected. Invalid files leave the current editing session
unchanged, and replacing an existing session asks for confirmation.

**Download backup** downloads the current four-file JSON/GeoJSON source set to
your computer. Downloads are not saved to the repository. Saving a development
draft does not create or imply a downloaded backup.

Choose **Save development draft** to convert and validate the currently edited
in-memory dataset for the selected route and direction. Review conversion
warnings and the list of other patterns that share records. If any other
patterns are listed, explicitly confirm those effects before saving. A save
updates the matching stable external IDs as drafts; it does not publish. If the
shared-pattern impact changes after review, the save is rejected and must be
prepared and reviewed again. Shared boarding-point records are updated by
external ID, so every pattern using those records is included in the impact
review and may be returned to draft.

After a successful save, the editor shows the saved pattern ID and time. Further
local edits are marked as not yet saved to Convex. **Preview saved draft** loads
the stored development data into a read-only view within the authoring page.
Switching back to editing preserves the in-memory local copy and its unsaved
edits; the stored preview is not a preview of that local copy.

To use this workflow, configure `.env.local` with a matching development
deployment and browser-safe `VITE_CONVEX_URL`, then start the editor as above.
Draft save and preview operations are disabled unless `CONVEX_DEPLOYMENT` has
the `dev:` prefix and the frontend URL matches that deployment's
`<deployment>.convex.cloud` host. The Vite bridge is registered only during
local development and is excluded from production builds. See [the Convex
transit data workflow](./convex-transit-data.md) for setup and CLI details.

The four-file exports remain portable JSON/GeoJSON source files. You may keep
an archival copy in `public/data/transit/` if needed, but the commuter app
reads published records from Convex and does not use these files as an
automatic fallback. The standalone
[conversion and draft-review workflow](./convex-transit-data.md#convert-a-local-editor-export)
also remains available for explicit file paths and does not modify source files.

To preview the commuter app:

```powershell
npm run dev
```

Open `http://127.0.0.1:5173/`. This static-data workflow no longer feeds the commuter map. To display a
published route, import a JSON/GeoJSON package into the configured Convex
development deployment and explicitly publish its verified pattern. No route
matching, fares, schedules, or transfer planning is provided by this workflow.

Before sharing the site, run:

```powershell
npm run validate:transit
npm run build
```

The build validates the same source files and confirms the local authoring
entry is excluded from production output.

## Test fixtures

The illustrative geometry used by automated tests lives only in
`tests/fixtures/transit-dataset.js`. It is not imported by the commuter app and
must never be copied into `public/data/transit/` as real service data.
