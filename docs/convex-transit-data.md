# Convex transit data workflow

Convex is the published transit-data store. JSON and GeoJSON remain portable
import/export formats; they are not silently loaded as a fallback when Convex
is missing or unavailable. The commuter frontend only issues public reads. All
writes use internal functions through the Convex CLI; the local authoring page
uses a loopback-only Vite bridge for an explicitly reviewed development-draft
save.

## Data model and publication

The schema is in `convex/schema.js`:

- `routes`: permanent `externalId`, name, mode, optional vehicle class,
  publication status, evidence, sources, optional verification date.
- `patterns`: permanent `externalId`, route document reference, optional
  direction label, headsign, shape document reference, ordered point
  occurrences, sources, observation date, notes, publication status, evidence.
- `boardingPoints`: permanent `externalId`, name, latitude/longitude, kind,
  optional boarding instructions, sources, observation date, publication
  status, evidence.
- `shapes`: permanent `externalId`, GeoJSON LineString coordinates in
  `[longitude, latitude]` order, and publication status.

Convex `_id` references are internal only. Import/export uses external IDs and
resolves them to Convex IDs on each import. Pattern point arrays use one record
per visit with an explicit one-based `order`; the same point ID may occur more
than once for a loop or be shared by other patterns. Return directions are
separate patterns and shapes. `landmark` records cannot appear in the boarding
order.

`publicationStatus` is `draft` or `published`; `evidence` is independently
`test`, `unverified`, or `verified`. Every import upserts by external ID and
sets the imported records back to draft, including a re-import. This safely
requires an explicit review and publication step after edits.

`convex/transit.js` contains only public queries:

- `listPublishedRoutes` returns summaries and never transfers geometry.
- `getPublishedRouteByExternalId` returns a published route and only its
  publishable direction summaries.
- `getPublishedPatternByExternalId` returns the selected published shape and
  its ordered boarding points.

Each detail query checks publication status and excludes test evidence on the
requested record and its required dependencies. Draft or test records are not
made public by knowing their external IDs. The client exposes references to
these queries only; there are no client-callable write functions.

## Local development and draft inspection

1. Install the project dependencies with `npm install`.
2. In a terminal at the repository root, run:

   ```powershell
   npx convex dev
   ```

3. If prompted to choose a deployment, select the intended development
   deployment. For an existing personal Convex project, select its development
   deployment; do not select Production. Keep this command running so it syncs
   backend functions and schema to that development deployment and writes the
   browser-safe `VITE_CONVEX_URL` to the Vite environment file.
4. In a second terminal, run:

   ```powershell
   npm run dev
   ```

   The frontend uses only `VITE_CONVEX_URL`. Convex CLI's
   `CONVEX_DEPLOYMENT` selects the CLI deployment and must not be used by browser
   code. `.env.local` and local Convex state are ignored by Git.

To validate and import the conspicuously illustrative, test-only package into
the selected local deployment:

```powershell
npm run transit:validate -- docs/examples/transit-import.illustrative.json
npm run transit:import -- docs/examples/transit-import.illustrative.json
```

Imports are never automatic. The script validates the package locally and then
calls the documented `convex run` CLI on the active development deployment.
The internal mutation validates it again before writing. To inspect the draft,
use `npx convex data routes`, `npx convex data patterns`,
`npx convex data boardingPoints`, and `npx convex data shapes`, or open the
local Convex dashboard. The public commuter map intentionally will not show
this draft or any record with `evidence: "test"`.

The illustrative file is a format fixture only. Never copy it into production
or change its evidence to make it publishable.

### Save and preview from the local authoring page

The authoring page can open a four-file editor export, edit the in-memory
dataset, save the selected route direction as a development draft, and load the
stored result in a read-only preview. Start or keep the Convex CLI connected to
the intended development deployment, then run in a second terminal:

```powershell
npm.cmd run authoring
```

Open `http://127.0.0.1:5173/tools/authoring.html`. In `.env.local`,
`CONVEX_DEPLOYMENT` must identify that deployment with the `dev:` prefix, and
`VITE_CONVEX_URL` must be its matching browser URL
(`https://<deployment>.convex.cloud`). The authoring bridge checks both values
before every prepare, save, and preview operation. It is unavailable unless
they match. Do not copy deployment credentials into `VITE_*` variables.

Use **Open route files** to load the four local files, make the desired edits,
then select a route and direction and choose **Save development draft**. The
bridge converts the current in-memory files and validates them using the
importer contract. Review conversion warnings and all shared-pattern effects;
explicitly confirm if other patterns are listed. The internal
`savePreparedPackage` mutation rechecks those effects inside the same
transaction that writes, so a change since review rejects the save without
partial writes. Imports update stable external IDs and remain drafts. No
publication occurs.

Choose **Preview saved draft** to query the actual stored development draft by
its pattern external ID. The preview is read-only and does not replace or
discard the local editable copy. Return to editing to continue from that
in-memory copy; subsequent edits are clearly marked as not yet saved to Convex.
Use **Download backup** separately when you also want a local four-file
JSON/GeoJSON backup.

The Vite bridge and all authoring write endpoints are registered only by the
development server and are excluded from production builds. They do not expose
drafts through public queries or put privileged credentials in browser code.
The standalone `transit:convert`, `transit:validate`, and restricted
`transit:import` CLI workflow remains available.

## Import package format

Use the structure and field names in
`docs/examples/transit-import.illustrative.json`. A maintainer package contains
one route, one directional pattern, its LineString shape, and the boarding
points referenced in order:

- `schemaVersion` is `1`.
- Each entity has a stable, unique `externalId`.
- `pattern.routeExternalId` and `pattern.shapeExternalId` reference the route
  and shape in the package.
- Each `pattern.boardingPoints` entry contains a `pointExternalId` and explicit
  contiguous `order`, starting at 1. Repeated point references are allowed at
  different positions.
- Point coordinates use named `latitude` and `longitude`; GeoJSON uses
  `[longitude, latitude]`.
- Route, pattern, and point records carry `evidence` and `sourceRefs`.
  `observedAt`, `verifiedAt`, `directionLabel`, `vehicleClass`, notes, and
  boarding instructions are optional when unknown.
- Package data cannot set publication status; all newly imported or updated
  records become draft.

## Convert a local editor export

The local editor exports four portable source files, while Convex imports one
route direction per package. Convert the export offline; conversion writes only
the requested output JSON and never calls Convex. It accepts explicit paths, so
download suffixes such as `routes (1).json` are supported:

```powershell
npm.cmd run transit:convert -- `
  --routes "$env:USERPROFILE\Downloads\routes (1).json" `
  --patterns "$env:USERPROFILE\Downloads\patterns.json" `
  --boarding-points "$env:USERPROFILE\Downloads\boarding-points.json" `
  --shapes "$env:USERPROFILE\Downloads\shapes.geojson" `
  --route-id "<stable-route-id>" `
  --pattern-id "<stable-direction-pattern-id>" `
  --output "$env:USERPROFILE\Downloads\route-import-package.json"
```

Replace the route and pattern placeholders with the IDs shown in the editor's
exported files. Conversion validates all four input structures and schema
versions, selects exactly that route and direction, resolves its shape and
ordered boarding points, then validates the resulting package with the same
contract used by the importer. The output must be a different path from every
source file. Review the printed included/excluded record IDs and every warning;
the original four files are never modified.

Only unique boarding points referenced by the chosen pattern enter the
package. Repeated visits remain repeated in the ordered references. Unrelated
points—including landmarks—are reported as excluded and left in the original
files. A landmark referenced as a boarding point is a structural error.
Designated stops are retained unchanged and flagged for maintainer
confirmation.

Data-quality warnings do not prevent a structurally valid draft package from
being written. They cover missing sources or observation dates, route
verification claims without supporting source/date information, and
designated-stop confirmation. A verified route status maps only to `verified`;
`unknown` and `in_review` are conservatively represented as `unverified`
because the Convex evidence enum cannot distinguish those statuses. The editor
export has no verification status for patterns or boarding points, so these
always convert as `unverified` and cannot be published without a separate
review and explicit update.

The current import model cannot store route-level `notes` or non-empty GeoJSON
shape `properties`; conversion warns and omits these fields from the package.
They remain in the four source files. The Convex schema is unchanged. The
editor also has no direction label separate from the destination headsign, so
conversion does not invent one. These are packaging/model gaps, not reasons to
change the schema for this workflow.

Validate, import into the active **development** deployment, and inspect its
draft through an internal-only query:

```powershell
npm.cmd run transit:validate -- "$env:USERPROFILE\Downloads\route-import-package.json"
npm.cmd run transit:import -- "$env:USERPROFILE\Downloads\route-import-package.json"
npx.cmd convex run transitImports:previewDraftPattern '{"patternExternalId":"<stable-direction-pattern-id>"}'
```

Ensure `npx.cmd convex dev` is running against the intended development
deployment before import. The preview query returns the route, ordered point
visits, shape coordinates, sources, evidence, and draft status as JSON. It is
an internal Convex query invoked from the CLI—not a public or browser-callable
draft endpoint. Do not use `--prod` for import or preview.

After independent maintainer review, the existing explicit publication command
is:

```powershell
npx.cmd convex run transitImports:publishPattern '{"patternExternalId":"<stable-direction-pattern-id>"}'
```

Publication still requires verified evidence and sources on the route,
pattern, and boarding points. Since this editor export records verification
status only at the route level, a converted package alone cannot publish a
direction. Resolve the conversion warnings and complete independent verification
first; only then set `pattern.evidence` and the evidence of each referenced
boarding point to `verified` in the generated package, with supporting sources
and dates. Re-run validation and import that reviewed package into development
(it still imports as draft), preview it again, and publish only after that
review. Never change evidence just to bypass the publication checks.

The validator rejects unsupported values, duplicate IDs, unresolved
references, invalid coordinates and LineStrings, invalid point order,
landmarks used as boarding places, and oversized packages. It warns about
segments over 50 km and points more than 250 m from the shape; warnings never
snap, reorder, clip, or block the route. Routes are not clipped at Bulacan's
boundary.

The command-line workflow limits a package to 12 KiB so the argument remains
within Windows process-command limits. A package can contain at most 1,000
boarding-point records and a shape at most 8,192 positions. The 12 KiB cap is
well below Convex's 1 MiB per-document, 8,192 array-element, 16 MiB transaction
write, and 16,000-document transaction limits. The import writes at most 1,003
documents in one Convex mutation transaction. Invalid input is rejected before
the first write; Convex mutation transactions are atomic.

Re-importing updates the same table records by external ID and does not create
duplicates. When a route, shape, or boarding point already used by another
pattern is re-imported, each dependent pattern is also returned to draft. The
route, shape, and points remain hidden until explicitly published again, and
each dependent direction must be reviewed and republished individually. This
prevents republishing one shared point from silently making another old
direction public again.

## Explicit publication

After surveying and verifying a real route, update the package's evidence,
source references, and observation/verification dates as appropriate, then
import it to the development deployment. Inspect the records and geometry.
Publication requires verified route, pattern, and boarding-point evidence,
source references, a valid shape, and at least one boardable ordered point.
Test evidence can never pass the publication check.

Publish one reviewed direction from the selected development deployment:

```powershell
npx convex run transitImports:publishPattern '{"patternExternalId":"<stable-pattern-external-id>"}'
```

That internal mutation validates dependencies and publishes the route,
pattern, shape, and referenced boarding points in one transaction. Other
patterns remain unpublished until separately reviewed and published. Never run
the command with `--prod` during development.

## Vercel environments and deployment order

- **Local:** `npx convex dev` selects the local/development backend and writes
  the browser-safe URL to the Vite environment file. `npm run dev` uses it.
- **Vercel Production:** set `VITE_CONVEX_URL` in the Production environment
  to the production Convex deployment URL. This URL is public client
  configuration, not a credential. Deploy backend functions before deploying
  frontend code that depends on them.
- **Vercel Preview:** leave `VITE_CONVEX_URL` unset until a separate preview
  backend is configured; the app then keeps its shell and base map and clearly
  reports transit data unavailable. If preview backend support is later
  enabled, set Preview to a dedicated non-production Convex deployment, never
  to Production by default.
- **Safe release order:** test functions and imports against development; deploy
  the reviewed backend functions/schema to the Convex production deployment;
  set the Vercel Production `VITE_CONVEX_URL` to that deployment; then deploy
  the frontend. Preview remains isolated or unavailable.

The frontend has no write credential, public write mutation, or admin UI. The
local Leaflet authoring page can save only to a matching development deployment
through its local Vite bridge; it cannot write from a production build.
JSON/GeoJSON remain portable import/export formats.

Official references:

- [Convex React quickstart](https://docs.convex.dev/quickstart/react)
- [Convex React deployment URLs](https://docs.convex.dev/client/react/deployment-urls)
- [Convex schemas](https://docs.convex.dev/database/schemas)
- [Internal functions](https://docs.convex.dev/functions/internal-functions)
- [Convex CLI run](https://docs.convex.dev/cli/reference/run)
- [Convex local deployments](https://docs.convex.dev/cli/local-deployments)
- [Convex limits](https://docs.convex.dev/production/state/limits)
