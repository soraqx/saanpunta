# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React with Vite, deployed as a static frontend on Vercel, with Convex as the
planned transit-data backend. The frontend shell and base map remain usable
without Convex; published transit data is unavailable until a Convex URL and
deployment are configured. JSON and GeoJSON remain portable import/export
formats.

## Users

Primary users are commuters in Bulacan who are unfamiliar with a route or destination, are comparing alternative public transport routes, or navigate by landmarks and vehicle destination signs. They may use a phone outdoors, one-handed, with limited mobile data and an unreliable connection.

Secondary users are developers consuming the transit data and, in a later phase, researchers.

## Product Purpose

Help people understand which public transport to take across Bulacan's cities and municipalities, where and on which side of the road to board, which direction to travel, where to get off, and what fare information is available.

Success means a first-time commuter can identify a mapped direct public transport route, its boarding location and direction, the vehicle's destination sign, where to get off, and the reliability of the fare information. The app must remain useful without location permission and make incomplete survey coverage clear.

## Positioning

A practical local public transport navigation app grounded in manually maintained, corridor-by-corridor transit observations. It distinguishes routes from their direction-specific patterns, boarding points, and mapped shapes, and makes the evidence and gaps behind journey and fare guidance visible.

## Operating Context

Commuters may search by mapped place, landmark, terminal, or stop; some services also pick up at observed informal roadside waiting places. The first release focuses on jeepneys and buses and covers surveyed corridors over time, including complete mapped routes that cross Bulacan's boundary.

The initial dataset is maintained by one person. Convex stores transit records; route import packages use readable JSON and GeoJSON and are validated before an internal mutation writes them. The public frontend reads only published records from Convex. Vercel hosts the static frontend; a missing or unavailable Convex deployment must not prevent the shell, location controls, or base map from working.

## Capabilities and Constraints

- The home experience opens with “Saan punta natin?”; this is a headline, not the confirmed product name. The product name remains undecided.
- Provide an editable origin, destination search, “Hanap ng ruta,” and an immediately visible “Explore map” alternative. The primary action searches public transport routes between the places; it does not book a vehicle or match passengers with drivers. Offer “Use current location” and request browser permission only after a location-dependent action. When location permission is granted for Explore map, attempt to center the map on the user.
- If location is denied, unavailable, or outside mapped coverage, preserve manual search and map-pin selection. Do not label an origin “Current location” before obtaining it, and do not retain location history by default.
- The first release includes route and boarding-point exploration on a map; direction-specific route details; direct public transport route matching; documented fares distinct from commuter-reported fares; local route/place saves without an account; and external correction and fare-report forms.
- A route is a public-facing service; a pattern is one direction or alignment; a boarding point is a terminal, designated stop, or observed informal waiting place; a shape is the mapped vehicle path. Opposite directions may have different roads and boarding points; never derive a return path by reversing an outbound path.
- Describe observed roadside boarding without implying every location is an authorized stop. Nearby points do not imply a safe walking connection. Do not invent crossings, transfers, service hours, frequencies, or precise journey durations.
- Distinguish documented fare policy, calculated fare estimates, and commuter-reported payments. Reports should identify journey segment, vehicle class, passenger category, and observation date where available. Fare aggregates show report counts and recency. Never portray illustrative or unverified information as real-world fact.
- Every published record supports source references and observation or verification dates. Unknown information stays unknown. Distinguish “not mapped” from “no service exists,” and communicate partial surveyed coverage.
- Support loading, unmatched place, no match in mapped route data, unsurveyed area, unavailable/denied location, missing fare/service information, network failure, and previously saved data available offline. A missing mapped route must not be presented as proof that no public transport service exists.
- Load route geometry on demand and keep the initial download small. Serve the app from the deployment domain root and use permanent external entity IDs independent of Convex document IDs. Convex is the published transit-data store; JSON and GeoJSON packages are portable import/export formats. Existing files in `public/data/transit/` are not silently substituted for unavailable Convex data. Transit-data offline availability and basemap offline availability are separate capabilities.
- Map tile and place-search providers must be selected and documented before integration, with attribution, usage, and caching requirements respected. External forms are used initially; never expose write credentials in the frontend.
- Transfer planning, richer service-hour/frequency data, installable PWA and deliberate offline downloads, broad crowdsourcing/moderation, research exports, and accounts or synchronized saves are later-phase possibilities, not first-release commitments.
- Do not imply live vehicle tracking or real-time arrivals.

## Brand Commitments

The name is undecided. “Saan punta natin?” is the opening headline only. Use conversational Filipino for key prompts and familiar English terms where clearer; keep terminology consistent and preserve recognizable place names and vehicle destination signs.

## Evidence on Hand

The product brief establishes intended behavior and data-trust requirements. No verified route dataset or fare records are available. Convex account/deployment setup is user-owned and has not been configured. Test-only illustrative fixtures are not real service data. Do not invent or present sample journeys, fares, or coverage as verified information.

## Product Principles

- Make the next practical action clear: where to board, which sign to look for, which way to travel, and where to get off.
- Show evidence, dates, uncertainty, and survey gaps instead of filling them with plausible guesses.
- Keep manual place search and map-pin selection useful without location permission or a reliable connection.
- Model directions and boarding practices as observed; do not infer return routes, safe walks, service, or authorization.
- Publish coverage corridor by corridor while preserving complete mapped routes across administrative boundaries.

## Accessibility & Inclusion

Prioritize readable, high-contrast text outdoors; comfortable touch targets; accessible forms, keyboard operation, and visible focus; reduced-motion support; and an accessible list or detail alternative to map information. Distinguish routes, boarding points, and user position without relying on color alone. Keep responsive desktop layouts useful as well as mobile-first layouts.
