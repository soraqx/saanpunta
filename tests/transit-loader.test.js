import assert from "node:assert/strict";
import test from "node:test";
import {
  adaptPatternDetails,
  adaptPatternSummary,
  adaptRouteSummary,
  transitQueries,
} from "../src/transit-data-access.js";

test("Convex summaries adapt to the existing route-detail contract", () => {
  const route = adaptRouteSummary({
    externalId: "route-1",
    name: "Test service",
    mode: "jeepney",
    evidence: "verified",
    sourceRefs: ["Observation"],
    patternCount: 1,
  });
  const pattern = adaptPatternSummary({
    externalId: "pattern-1",
    routeExternalId: "route-1",
    directionLabel: "Outbound",
    headsign: "Test destination",
    shapeExternalId: "shape-1",
    evidence: "verified",
    sourceRefs: ["Observation"],
    observedAt: "2026-01-15",
  });
  const details = adaptPatternDetails({
    shape: {
      externalId: "shape-1",
      type: "LineString",
      coordinates: [
        [120.81, 14.84],
        [120.82, 14.85],
      ],
    },
    boardingPoints: [
      {
        externalId: "point-1",
        name: "Test terminal",
        latitude: 14.84,
        longitude: 120.81,
        kind: "terminal",
        order: 1,
      },
    ],
  });

  assert.equal(route.id, "route-1");
  assert.equal(pattern.routeId, "route-1");
  assert.equal(details.feature.id, "shape-1");
  assert.equal(details.boardingPoints[0].id, "point-1");
  assert.equal(details.boardingPoints[0].order, 1);
});

test("frontend Convex references contain only public read functions", () => {
  assert.deepEqual(Object.keys(transitQueries), [
    "listPublishedRoutes",
    "getPublishedRouteByExternalId",
    "getPublishedPatternByExternalId",
  ]);
});
