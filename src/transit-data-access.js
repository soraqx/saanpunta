import { makeFunctionReference } from "convex/server";

export const transitQueries = Object.freeze({
  listPublishedRoutes: makeFunctionReference("transit:listPublishedRoutes"),
  getPublishedRouteByExternalId: makeFunctionReference(
    "transit:getPublishedRouteByExternalId",
  ),
  getPublishedPatternByExternalId: makeFunctionReference(
    "transit:getPublishedPatternByExternalId",
  ),
});

export function adaptRouteSummary(route) {
  return {
    id: route.externalId,
    name: route.name,
    mode: route.mode,
    vehicleClass: route.vehicleClass ?? "Unknown",
    evidence: route.evidence,
    sourceRefs: route.sourceRefs,
    verifiedAt: route.verifiedAt,
    patternCount: route.patternCount,
  };
}

export function adaptPatternSummary(pattern) {
  return {
    id: pattern.externalId,
    routeId: pattern.routeExternalId,
    directionLabel: pattern.directionLabel ?? "",
    headsign: pattern.headsign,
    shapeId: pattern.shapeExternalId,
    evidence: pattern.evidence,
    sourceRefs: pattern.sourceRefs,
    observedAt: pattern.observedAt,
    notes: pattern.notes,
  };
}

export function adaptPatternDetails(result) {
  if (!result) return null;
  return {
    feature: {
      type: "Feature",
      id: result.shape.externalId,
      properties: {},
      geometry: {
        type: "LineString",
        coordinates: result.shape.coordinates,
      },
    },
    boardingPoints: result.boardingPoints.map((point) => ({
      id: point.externalId,
      name: point.name,
      kind: point.kind,
      coordinates: {
        lat: point.latitude,
        lng: point.longitude,
      },
      boardingInstructions: point.boardingInstructions,
      sourceRefs: point.sourceRefs,
      observedAt: point.observedAt,
      evidence: point.evidence,
      order: point.order,
    })),
  };
}
