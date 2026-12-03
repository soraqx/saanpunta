async function byExternalId(ctx, table, externalId) {
  return ctx.db
    .query(table)
    .withIndex("by_external_id", (query) => query.eq("externalId", externalId))
    .unique();
}

function isPublicRecord(record) {
  return Boolean(
    record &&
      record.publicationStatus === "published" &&
      record.evidence === "verified",
  );
}

function isValidShape(shape) {
  return Boolean(
    shape &&
      shape.publicationStatus === "published" &&
      shape.type === "LineString" &&
      Array.isArray(shape.coordinates) &&
      shape.coordinates.length >= 2 &&
      shape.coordinates.every(
        (position) =>
          Array.isArray(position) &&
          position.length === 2 &&
          position.every(Number.isFinite) &&
          position[0] >= -180 &&
          position[0] <= 180 &&
          position[1] >= -90 &&
          position[1] <= 90,
      ) &&
      new Set(shape.coordinates.map(([lng, lat]) => `${lng},${lat}`)).size > 1,
  );
}

function routeSummary(route, patternCount) {
  return {
    externalId: route.externalId,
    name: route.name,
    mode: route.mode,
    ...(route.vehicleClass ? { vehicleClass: route.vehicleClass } : {}),
    evidence: route.evidence,
    sourceRefs: route.sourceRefs,
    ...(route.verifiedAt ? { verifiedAt: route.verifiedAt } : {}),
    patternCount,
  };
}

function patternSummary(pattern) {
  return {
    externalId: pattern.externalId,
    ...(pattern.directionLabel ? { directionLabel: pattern.directionLabel } : {}),
    headsign: pattern.headsign,
    evidence: pattern.evidence,
    sourceRefs: pattern.sourceRefs,
    ...(pattern.observedAt ? { observedAt: pattern.observedAt } : {}),
    ...(pattern.notes ? { notes: pattern.notes } : {}),
  };
}

async function publicPatternDependencies(ctx, pattern) {
  if (!isPublicRecord(pattern)) return null;
  const [route, shape] = await Promise.all([
    ctx.db.get(pattern.routeId),
    ctx.db.get(pattern.shapeId),
  ]);
  if (!isPublicRecord(route) || !isValidShape(shape)) {
    return null;
  }
  if (pattern.boardingPoints.length === 0) return null;

  const points = [];
  for (const reference of pattern.boardingPoints) {
    if (reference.order !== points.length + 1) return null;
    const point = await ctx.db.get(reference.pointId);
    if (
      !isPublicRecord(point) ||
      point.kind === "landmark" ||
      !Number.isFinite(point.latitude) ||
      !Number.isFinite(point.longitude) ||
      point.latitude < -90 ||
      point.latitude > 90 ||
      point.longitude < -180 ||
      point.longitude > 180
    ) {
      return null;
    }
    points.push(point);
  }
  return { route, shape, points };
}

export async function listPublishedRouteSummaries(ctx) {
  const routes = await ctx.db
    .query("routes")
    .withIndex("by_publication", (query) => query.eq("publicationStatus", "published"))
    .collect();
  const summaries = [];
  for (const route of routes) {
    if (!isPublicRecord(route)) continue;
    const patterns = await ctx.db
      .query("patterns")
      .withIndex("by_route", (query) => query.eq("routeId", route._id))
      .collect();
    let patternCount = 0;
    for (const pattern of patterns) {
      if (await publicPatternDependencies(ctx, pattern)) patternCount += 1;
    }
    if (patternCount > 0) summaries.push(routeSummary(route, patternCount));
  }
  return summaries;
}

export async function getPublishedRoute(ctx, routeExternalId) {
  if (typeof routeExternalId !== "string" || routeExternalId.trim() === "") return null;
  const route = await byExternalId(ctx, "routes", routeExternalId);
  if (!isPublicRecord(route)) return null;
  const patterns = await ctx.db
    .query("patterns")
    .withIndex("by_route", (query) => query.eq("routeId", route._id))
    .collect();
  const publishedPatterns = [];
  for (const pattern of patterns) {
    const dependencies = await publicPatternDependencies(ctx, pattern);
    if (dependencies) {
      publishedPatterns.push({
        ...patternSummary(pattern),
        routeExternalId: route.externalId,
        shapeExternalId: dependencies.shape.externalId,
      });
    }
  }
  if (publishedPatterns.length === 0) return null;
  return {
    route: routeSummary(route, publishedPatterns.length),
    patterns: publishedPatterns,
  };
}

export async function getPublishedPattern(ctx, patternExternalId) {
  if (typeof patternExternalId !== "string" || patternExternalId.trim() === "") {
    return null;
  }
  const pattern = await byExternalId(ctx, "patterns", patternExternalId);
  const dependencies = await publicPatternDependencies(ctx, pattern);
  if (!dependencies) return null;
  const { route, shape, points } = dependencies;
  return {
    route: routeSummary(route, 1),
    pattern: {
      ...patternSummary(pattern),
      routeExternalId: route.externalId,
      shapeExternalId: shape.externalId,
    },
    shape: {
      externalId: shape.externalId,
      type: shape.type,
      coordinates: shape.coordinates,
    },
    boardingPoints: pattern.boardingPoints.map((reference, index) => {
      const point = points[index];
      return {
        externalId: point.externalId,
        name: point.name,
        latitude: point.latitude,
        longitude: point.longitude,
        kind: point.kind,
        ...(point.boardingInstructions
          ? { boardingInstructions: point.boardingInstructions }
          : {}),
        sourceRefs: point.sourceRefs,
        ...(point.observedAt ? { observedAt: point.observedAt } : {}),
        evidence: point.evidence,
        order: reference.order,
      };
    }),
  };
}
