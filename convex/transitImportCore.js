import { assertValidTransitImport } from "./transitValidation.js";

const MAX_DEPENDENT_PATTERNS_PER_IMPORT = 14_000;

async function findByExternalId(db, table, externalId) {
  return db
    .query(table)
    .withIndex("by_external_id", (query) => query.eq("externalId", externalId))
    .unique();
}

async function upsertDraft(db, table, externalId, fields) {
  const record = {
    ...fields,
    externalId,
    publicationStatus: "draft",
  };
  const existing = await findByExternalId(db, table, externalId);
  if (existing) {
    await db.replace(existing._id, record);
    return { ...record, _id: existing._id };
  }
  const _id = await db.insert(table, record);
  return { ...record, _id };
}

async function dependentPatternsForImport(db, packageValue) {
  const { route, pattern, shape, boardingPoints } = packageValue;
  const [existingRoute, existingShape, existingPattern] = await Promise.all([
    findByExternalId(db, "routes", route.externalId),
    findByExternalId(db, "shapes", shape.externalId),
    findByExternalId(db, "patterns", pattern.externalId),
  ]);
  const existingPointExternalIds = new Map();
  for (const point of boardingPoints) {
    const existing = await findByExternalId(
      db,
      "boardingPoints",
      point.externalId,
    );
    if (existing) existingPointExternalIds.set(existing._id, point.externalId);
  }

  const routeId = existingRoute?._id;
  const shapeId = existingShape?._id;
  if (!routeId && !shapeId && existingPointExternalIds.size === 0) return [];

  const candidates = await db.query("patterns").collect();
  return candidates.flatMap((candidate) => {
    if (candidate._id === existingPattern?._id) return [];

    const sharedPointExternalIds = [
      ...new Set(
        candidate.boardingPoints
          .map((reference) =>
            existingPointExternalIds.get(reference.pointId),
          )
          .filter(Boolean),
      ),
    ];
    const sharedRecords = {
      routeExternalId: candidate.routeId === routeId ? route.externalId : null,
      shapeExternalId: candidate.shapeId === shapeId ? shape.externalId : null,
      boardingPointExternalIds: sharedPointExternalIds,
    };
    if (
      !sharedRecords.routeExternalId &&
      !sharedRecords.shapeExternalId &&
      sharedPointExternalIds.length === 0
    ) {
      return [];
    }

    return [{ pattern: candidate, sharedRecords }];
  });
}

function assertImportImpactWithinLimit(affectedPatterns) {
  if (affectedPatterns.length > MAX_DEPENDENT_PATTERNS_PER_IMPORT) {
    throw new Error(
      `Import would affect too many published patterns (${affectedPatterns.length}); split the update into smaller packages.`,
    );
  }
}

function normalizeImportImpact(affectedPatterns) {
  return affectedPatterns
    .map(({ patternExternalId, publicationStatus, sharedRecords }) => ({
      patternExternalId,
      publicationStatus,
      sharedRecords: {
        routeExternalId: sharedRecords.routeExternalId,
        shapeExternalId: sharedRecords.shapeExternalId,
        boardingPointExternalIds: [
          ...sharedRecords.boardingPointExternalIds,
        ].sort(),
      },
    }))
    .sort((left, right) =>
      left.patternExternalId.localeCompare(right.patternExternalId),
    );
}

export async function inspectTransitImportImpact(db, packageValue) {
  const validation = assertValidTransitImport(packageValue);
  const affectedPatterns = await dependentPatternsForImport(db, packageValue);
  assertImportImpactWithinLimit(affectedPatterns);
  return {
    warnings: validation.warnings,
    affectedPatterns: affectedPatterns.map(({ pattern, sharedRecords }) => ({
      patternExternalId: pattern.externalId,
      headsign: pattern.headsign,
      publicationStatus: pattern.publicationStatus,
      willReturnToDraft: pattern.publicationStatus !== "draft",
      sharedRecords,
    })),
  };
}

export async function importTransitPackage(
  db,
  packageValue,
  { expectedAffectedPatterns } = {},
) {
  const validation = assertValidTransitImport(packageValue);
  const dependentPatterns = await dependentPatternsForImport(db, packageValue);
  assertImportImpactWithinLimit(dependentPatterns);

  if (expectedAffectedPatterns !== undefined) {
    const currentImpact = dependentPatterns.map(
      ({ pattern, sharedRecords }) => ({
        patternExternalId: pattern.externalId,
        publicationStatus: pattern.publicationStatus,
        sharedRecords,
      }),
    );
    if (
      JSON.stringify(normalizeImportImpact(expectedAffectedPatterns)) !==
      JSON.stringify(normalizeImportImpact(currentImpact))
    ) {
      throw new Error(
        "Shared-pattern effects changed after review. Prepare the draft again before saving.",
      );
    }
  }

  for (const { pattern } of dependentPatterns) {
    await db.patch(pattern._id, { publicationStatus: "draft" });
  }
  const { route, pattern, shape, boardingPoints } = packageValue;
  const routeRecord = await upsertDraft(db, "routes", route.externalId, {
    name: route.name,
    mode: route.mode,
    ...(route.vehicleClass ? { vehicleClass: route.vehicleClass } : {}),
    evidence: route.evidence,
    sourceRefs: route.sourceRefs,
    ...(route.verifiedAt ? { verifiedAt: route.verifiedAt } : {}),
  });

  const pointsByExternalId = new Map();
  for (const point of boardingPoints) {
    const record = await upsertDraft(db, "boardingPoints", point.externalId, {
      name: point.name,
      latitude: point.coordinates.latitude,
      longitude: point.coordinates.longitude,
      kind: point.kind,
      ...(point.boardingInstructions
        ? { boardingInstructions: point.boardingInstructions }
        : {}),
      sourceRefs: point.sourceRefs,
      ...(point.observedAt ? { observedAt: point.observedAt } : {}),
      evidence: point.evidence,
    });
    pointsByExternalId.set(point.externalId, record);
  }

  const shapeRecord = await upsertDraft(db, "shapes", shape.externalId, {
    type: "LineString",
    coordinates: shape.coordinates,
  });
  const patternRecord = await upsertDraft(db, "patterns", pattern.externalId, {
    routeId: routeRecord._id,
    ...(pattern.directionLabel ? { directionLabel: pattern.directionLabel } : {}),
    headsign: pattern.headsign,
    shapeId: shapeRecord._id,
    boardingPoints: pattern.boardingPoints.map((reference) => ({
      pointId: pointsByExternalId.get(reference.pointExternalId)._id,
      order: reference.order,
    })),
    sourceRefs: pattern.sourceRefs,
    ...(pattern.observedAt ? { observedAt: pattern.observedAt } : {}),
    ...(pattern.notes ? { notes: pattern.notes } : {}),
    evidence: pattern.evidence,
  });

  return {
    routeExternalId: routeRecord.externalId,
    patternExternalId: patternRecord.externalId,
    publicationStatus: "draft",
    warnings: validation.warnings,
  };
}

export async function previewDraftTransitPattern(db, patternExternalId) {
  const pattern = await findByExternalId(db, "patterns", patternExternalId);
  if (!pattern) {
    throw new Error(`Pattern "${patternExternalId}" was not found.`);
  }
  if (pattern.publicationStatus !== "draft") {
    throw new Error(`Pattern "${patternExternalId}" is not a draft.`);
  }
  const [route, shape] = await Promise.all([
    db.get(pattern.routeId),
    db.get(pattern.shapeId),
  ]);
  if (!route || !shape) {
    throw new Error("Draft pattern is missing its route or shape.");
  }
  const boardingPoints = [];
  for (const reference of pattern.boardingPoints) {
    const point = await db.get(reference.pointId);
    if (!point) {
      throw new Error(
        `Draft pattern references missing boarding point at order ${reference.order}.`,
      );
    }
    boardingPoints.push({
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
      publicationStatus: point.publicationStatus,
      order: reference.order,
    });
  }
  return {
    route: {
      externalId: route.externalId,
      name: route.name,
      mode: route.mode,
      ...(route.vehicleClass ? { vehicleClass: route.vehicleClass } : {}),
      evidence: route.evidence,
      publicationStatus: route.publicationStatus,
      sourceRefs: route.sourceRefs,
      ...(route.verifiedAt ? { verifiedAt: route.verifiedAt } : {}),
    },
    pattern: {
      externalId: pattern.externalId,
      ...(pattern.directionLabel
        ? { directionLabel: pattern.directionLabel }
        : {}),
      headsign: pattern.headsign,
      evidence: pattern.evidence,
      publicationStatus: pattern.publicationStatus,
      sourceRefs: pattern.sourceRefs,
      ...(pattern.observedAt ? { observedAt: pattern.observedAt } : {}),
      ...(pattern.notes ? { notes: pattern.notes } : {}),
    },
    shape: {
      externalId: shape.externalId,
      type: shape.type,
      coordinates: shape.coordinates,
      publicationStatus: shape.publicationStatus,
    },
    boardingPoints,
  };
}

export async function publishTransitPattern(db, patternExternalId) {
  const pattern = await findByExternalId(db, "patterns", patternExternalId);
  if (!pattern) throw new Error(`Pattern "${patternExternalId}" was not found.`);
  const route = await db.get(pattern.routeId);
  const shape = await db.get(pattern.shapeId);
  if (!route || !shape) throw new Error("Pattern is missing its route or shape.");
  if (route.evidence !== "verified" || pattern.evidence !== "verified") {
    throw new Error("Only verified routes and patterns can be published.");
  }
  if (route.sourceRefs.length === 0 || pattern.sourceRefs.length === 0) {
    throw new Error("Add source references to the route and pattern before publishing.");
  }
  if (
    shape.type !== "LineString" ||
    !Array.isArray(shape.coordinates) ||
    shape.coordinates.length < 2 ||
    !shape.coordinates.every(
      (position) =>
        Array.isArray(position) &&
        position.length === 2 &&
        position.every(Number.isFinite) &&
        position[0] >= -180 &&
        position[0] <= 180 &&
        position[1] >= -90 &&
        position[1] <= 90,
    ) ||
    new Set(shape.coordinates.map(([lng, lat]) => `${lng},${lat}`)).size < 2
  ) {
    throw new Error("The pattern requires a valid LineString shape before publishing.");
  }
  if (pattern.boardingPoints.length === 0) {
    throw new Error("Add at least one boarding point before publishing.");
  }

  const pointsById = new Map();
  for (const [index, reference] of pattern.boardingPoints.entries()) {
    if (reference.order !== index + 1) {
      throw new Error("Boarding-point order must be explicit and contiguous.");
    }
    let point = pointsById.get(reference.pointId);
    if (!point) {
      point = await db.get(reference.pointId);
      if (point) pointsById.set(reference.pointId, point);
    }
    if (!point) throw new Error("Pattern references a missing boarding point.");
    if (
      point.evidence !== "verified" ||
      point.sourceRefs.length === 0 ||
      point.kind === "landmark"
    ) {
      throw new Error(
        `Boarding point "${point.externalId}" must be verified, sourced, and boardable.`,
      );
    }
  }

  await db.patch(route._id, { publicationStatus: "published" });
  await db.patch(pattern._id, { publicationStatus: "published" });
  await db.patch(shape._id, { publicationStatus: "published" });
  for (const point of pointsById.values()) {
    await db.patch(point._id, { publicationStatus: "published" });
  }
  return { routeExternalId: route.externalId, patternExternalId, publicationStatus: "published" };
}
