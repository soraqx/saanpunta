import { parseTransitFiles } from "../src/transit-data.js";
import { assertValidTransitImport } from "../convex/transitValidation.js";

const SOURCE_FILENAMES = [
  "routes.json",
  "patterns.json",
  "boarding-points.json",
  "shapes.geojson",
];

function sourceRefs(record) {
  return record.sourceRefs ?? [];
}

function addSourceWarnings(record, label, warnings) {
  if (!record.sourceRefs?.length) {
    warnings.push(`${label} has no source references.`);
  }
}

export function convertTransitExport(contentsByName, { routeId, patternId }) {
  const { dataset } = parseTransitFiles(contentsByName);
  const route = dataset.routes.find((candidate) => candidate.id === routeId);
  if (!route) throw new Error(`Route ID "${routeId}" was not found in routes.json.`);

  const pattern = dataset.patterns.find(
    (candidate) => candidate.id === patternId,
  );
  if (!pattern) {
    throw new Error(`Pattern ID "${patternId}" was not found in patterns.json.`);
  }
  if (pattern.routeId !== route.id || !route.patternIds.includes(pattern.id)) {
    throw new Error(
      `Pattern "${pattern.id}" is not listed as a direction of route "${route.id}".`,
    );
  }

  const shape = dataset.shapes.features.find(
    (feature) => feature.id === pattern.shapeId,
  );
  if (!shape) {
    throw new Error(
      `Pattern "${pattern.id}" references missing GeoJSON shape "${pattern.shapeId}".`,
    );
  }

  const pointsById = new Map(
    dataset.boardingPoints.map((point) => [point.id, point]),
  );
  const usedPointIds = [];
  const uniqueUsedPointIds = new Set();
  const orderedReferences = pattern.boardingPoints.map((reference) => {
    const point = pointsById.get(reference.pointId);
    if (!point) {
      throw new Error(
        `Pattern "${pattern.id}" references missing boarding point "${reference.pointId}" at order ${reference.order}.`,
      );
    }
    if (point.kind === "landmark") {
      throw new Error(
        `Pattern "${pattern.id}" lists landmark "${point.id}" as a boarding point; remove it from the ordered list in the editor.`,
      );
    }
    if (!uniqueUsedPointIds.has(point.id)) {
      usedPointIds.push(point.id);
      uniqueUsedPointIds.add(point.id);
    }
    return {
      pointExternalId: point.id,
      order: reference.order,
    };
  });
  const boardingPoints = usedPointIds.map((id) => pointsById.get(id));

  const warnings = [];
  addSourceWarnings(route, `Route "${route.id}"`, warnings);
  addSourceWarnings(pattern, `Pattern "${pattern.id}"`, warnings);
  if (!pattern.observedAt) {
    warnings.push(`Pattern "${pattern.id}" has no observation date.`);
  }
  if (route.verificationStatus === "verified") {
    if (!route.sourceRefs?.length) {
      warnings.push(
        `Route "${route.id}" claims verified status without source references.`,
      );
    }
    if (!route.verifiedAt) {
      warnings.push(
        `Route "${route.id}" claims verified status without a verification date.`,
      );
    }
  } else if (route.verificationStatus !== "unverified") {
    warnings.push(
      `Route "${route.id}" status "${route.verificationStatus}" is represented as unverified; the Convex importer cannot retain this finer status.`,
    );
  }
  warnings.push(
    `Pattern "${pattern.id}" has no verification status in the editor export; imported as unverified.`,
  );
  for (const point of boardingPoints) {
    addSourceWarnings(point, `Boarding point "${point.id}"`, warnings);
    if (!point.observedAt) {
      warnings.push(`Boarding point "${point.id}" has no observation date.`);
    }
    if (point.kind === "designated_stop") {
      warnings.push(
        `Boarding point "${point.id}" is marked designated_stop; confirm its designation before publication.`,
      );
    }
  }
  warnings.push(
    `Boarding points have no verification status in the editor export; ${boardingPoints.length} included point record(s) imported as unverified.`,
  );
  if (route.notes) {
    warnings.push(
      `Route "${route.id}" has notes that the current Convex import model cannot store; they remain in the source files and were not copied into the package.`,
    );
  }
  if (
    shape.properties &&
    typeof shape.properties === "object" &&
    Object.keys(shape.properties).length > 0
  ) {
    warnings.push(
      `Shape "${shape.id}" has GeoJSON properties the current Convex import model cannot store; they remain in the source files and were not copied into the package.`,
    );
  }

  const packageValue = {
    schemaVersion: 1,
    route: {
      externalId: route.id,
      name: route.name,
      mode: route.mode,
      ...(route.vehicleClass ? { vehicleClass: route.vehicleClass } : {}),
      evidence:
        route.verificationStatus === "verified" ? "verified" : "unverified",
      sourceRefs: sourceRefs(route),
      ...(route.verifiedAt ? { verifiedAt: route.verifiedAt } : {}),
    },
    pattern: {
      externalId: pattern.id,
      routeExternalId: route.id,
      headsign: pattern.headsign,
      shapeExternalId: shape.id,
      boardingPoints: orderedReferences,
      sourceRefs: sourceRefs(pattern),
      ...(pattern.observedAt ? { observedAt: pattern.observedAt } : {}),
      ...(pattern.notes ? { notes: pattern.notes } : {}),
      evidence: "unverified",
    },
    shape: {
      externalId: shape.id,
      type: "LineString",
      coordinates: shape.geometry.coordinates,
    },
    boardingPoints: boardingPoints.map((point) => ({
      externalId: point.id,
      name: point.name,
      coordinates: {
        latitude: point.coordinates.lat,
        longitude: point.coordinates.lng,
      },
      kind: point.kind,
      ...(point.boardingInstructions
        ? { boardingInstructions: point.boardingInstructions }
        : {}),
      sourceRefs: sourceRefs(point),
      ...(point.observedAt ? { observedAt: point.observedAt } : {}),
      evidence: "unverified",
    })),
  };
  const importValidation = assertValidTransitImport(packageValue);
  warnings.push(...importValidation.warnings);

  const selectedPatternIds = new Set([pattern.id]);
  const excluded = {
    routes: dataset.routes
      .filter((candidate) => candidate.id !== route.id)
      .map((candidate) => candidate.id),
    patterns: dataset.patterns
      .filter((candidate) => !selectedPatternIds.has(candidate.id))
      .map((candidate) => candidate.id),
    boardingPoints: dataset.boardingPoints
      .filter((point) => !uniqueUsedPointIds.has(point.id))
      .map((point) => ({ id: point.id, kind: point.kind })),
    shapes: dataset.shapes.features
      .filter((feature) => feature.id !== shape.id)
      .map((feature) => feature.id),
  };

  return {
    packageValue,
    warnings: [...new Set(warnings)],
    report: {
      included: {
        route: route.id,
        pattern: pattern.id,
        shape: shape.id,
        boardingPointRecords: usedPointIds,
        orderedBoardingVisits: orderedReferences.map(
          (reference) => reference.pointExternalId,
        ),
      },
      excluded,
      importWarnings: importValidation.warnings,
    },
  };
}

export function transitExportSourceNames() {
  return [...SOURCE_FILENAMES];
}
