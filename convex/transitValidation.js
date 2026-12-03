export const TRANSIT_IMPORT_SCHEMA_VERSION = 1;
export const MAX_IMPORT_BYTES = 12 * 1024;
export const MAX_SHAPE_POSITIONS = 8192;
export const MAX_BOARDING_POINTS = 1000;
export const BOARDING_POINT_KINDS = [
  "terminal",
  "designated_stop",
  "informal_boarding_point",
  "landmark",
];
export const EVIDENCE_VALUES = ["test", "unverified", "verified"];
export const ROUTE_MODES = ["jeepney", "bus", "other", "unknown"];

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = (value) =>
  typeof value === "string" && value.trim().length > 0;
const isDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
};

function validateSources(value, path, errors, warnings) {
  if (!Array.isArray(value) || value.some((source) => !isNonEmptyString(source))) {
    errors.push(`${path} must be an array of non-empty source references.`);
    return;
  }
  if (value.length === 0) warnings.push(`${path} has no source references.`);
}

function pointToSegmentMeters(point, start, end) {
  const latitudeScale = 110_540;
  const longitudeScale = 111_320 * Math.cos((point[1] * Math.PI) / 180);
  const x1 = (start[0] - point[0]) * longitudeScale;
  const y1 = (start[1] - point[1]) * latitudeScale;
  const x2 = (end[0] - point[0]) * longitudeScale;
  const y2 = (end[1] - point[1]) * latitudeScale;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const denominator = dx * dx + dy * dy;
  const fraction =
    denominator === 0
      ? 0
      : Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / denominator));
  return Math.hypot(x1 + fraction * dx, y1 + fraction * dy);
}

function distanceToLineStringMeters(point, coordinates) {
  let minimum = Number.POSITIVE_INFINITY;
  for (let index = 1; index < coordinates.length; index += 1) {
    minimum = Math.min(
      minimum,
      pointToSegmentMeters(point, coordinates[index - 1], coordinates[index]),
    );
  }
  return minimum;
}

function validateEntityId(value, path, ids, errors) {
  if (!isNonEmptyString(value)) {
    errors.push(`${path} is required.`);
  } else if (ids.has(value)) {
    errors.push(`Duplicate external ID "${value}".`);
  } else {
    ids.add(value);
  }
}

function validateAllowedFields(value, allowedFields, path, errors) {
  for (const field of Object.keys(value)) {
    if (!allowedFields.includes(field)) {
      errors.push(`${path}.${field} is not supported by schemaVersion 1.`);
    }
  }
}

export function validateTransitImport(packageValue) {
  const errors = [];
  const warnings = [];
  if (!isObject(packageValue)) {
    return { errors: ["Import package must be an object."], warnings };
  }

  let packageBytes;
  try {
    packageBytes = new TextEncoder().encode(JSON.stringify(packageValue)).length;
  } catch {
    return { errors: ["Import package must be JSON-serializable."], warnings };
  }
  if (packageBytes > MAX_IMPORT_BYTES) {
    errors.push(`Import package exceeds the ${MAX_IMPORT_BYTES}-byte safety limit.`);
  }
  if (packageValue.schemaVersion !== TRANSIT_IMPORT_SCHEMA_VERSION) {
    errors.push(`schemaVersion must be ${TRANSIT_IMPORT_SCHEMA_VERSION}.`);
  }
  validateAllowedFields(
    packageValue,
    ["schemaVersion", "route", "pattern", "shape", "boardingPoints"],
    "package",
    errors,
  );

  const { route, pattern, shape, boardingPoints } = packageValue;
  if (!isObject(route)) errors.push("route must be an object.");
  if (!isObject(pattern)) errors.push("pattern must be an object.");
  if (!isObject(shape)) errors.push("shape must be an object.");
  if (!Array.isArray(boardingPoints)) {
    errors.push("boardingPoints must be an array.");
  } else if (boardingPoints.length > MAX_BOARDING_POINTS) {
    errors.push(`boardingPoints cannot exceed ${MAX_BOARDING_POINTS} records.`);
  }
  if (!isObject(route) || !isObject(pattern) || !isObject(shape) || !Array.isArray(boardingPoints)) {
    return { errors, warnings };
  }

  const entityIds = new Set();
  validateAllowedFields(
    route,
    ["externalId", "name", "mode", "vehicleClass", "evidence", "sourceRefs", "verifiedAt"],
    "route",
    errors,
  );
  validateAllowedFields(
    pattern,
    [
      "externalId",
      "routeExternalId",
      "directionLabel",
      "headsign",
      "shapeExternalId",
      "boardingPoints",
      "sourceRefs",
      "observedAt",
      "notes",
      "evidence",
    ],
    "pattern",
    errors,
  );
  validateAllowedFields(
    shape,
    ["externalId", "type", "coordinates"],
    "shape",
    errors,
  );
  validateEntityId(route.externalId, "route.externalId", entityIds, errors);
  validateEntityId(pattern.externalId, "pattern.externalId", entityIds, errors);
  validateEntityId(shape.externalId, "shape.externalId", entityIds, errors);
  route.externalId === pattern.routeExternalId ||
    errors.push("pattern.routeExternalId must reference route.externalId in this package.");
  shape.externalId === pattern.shapeExternalId ||
    errors.push("pattern.shapeExternalId must reference shape.externalId in this package.");

  if (!isNonEmptyString(route.name)) errors.push("route.name is required.");
  if (!ROUTE_MODES.includes(route.mode)) {
    errors.push(`route.mode must be one of: ${ROUTE_MODES.join(", ")}.`);
  }
  if (route.vehicleClass !== undefined && !isNonEmptyString(route.vehicleClass)) {
    errors.push("route.vehicleClass must be a non-empty string when provided.");
  }
  if (!EVIDENCE_VALUES.includes(route.evidence)) {
    errors.push(`route.evidence must be one of: ${EVIDENCE_VALUES.join(", ")}.`);
  }
  validateSources(route.sourceRefs, "route.sourceRefs", errors, warnings);
  if (route.verifiedAt !== undefined && !isDate(route.verifiedAt)) {
    errors.push("route.verifiedAt must use YYYY-MM-DD.");
  }

  if (pattern.directionLabel !== undefined && !isNonEmptyString(pattern.directionLabel)) {
    errors.push("pattern.directionLabel must be a non-empty string when provided.");
  }
  if (!isNonEmptyString(pattern.headsign)) errors.push("pattern.headsign is required.");
  if (!EVIDENCE_VALUES.includes(pattern.evidence)) {
    errors.push(`pattern.evidence must be one of: ${EVIDENCE_VALUES.join(", ")}.`);
  }
  if (pattern.observedAt !== undefined && !isDate(pattern.observedAt)) {
    errors.push("pattern.observedAt must use YYYY-MM-DD.");
  }
  if (pattern.notes !== undefined && typeof pattern.notes !== "string") {
    errors.push("pattern.notes must be text when provided.");
  }
  validateSources(pattern.sourceRefs, "pattern.sourceRefs", errors, warnings);

  if (shape.type !== "LineString" || !Array.isArray(shape.coordinates)) {
    errors.push("shape must contain a GeoJSON LineString coordinate array.");
  } else {
    if (shape.coordinates.length < 2) {
      errors.push("shape.coordinates needs at least two positions.");
    }
    if (shape.coordinates.length > MAX_SHAPE_POSITIONS) {
      errors.push(`shape.coordinates cannot exceed ${MAX_SHAPE_POSITIONS} positions.`);
    }
    const validPositions = shape.coordinates.every(
      (position) =>
        Array.isArray(position) &&
        position.length === 2 &&
        position.every(Number.isFinite) &&
        position[0] >= -180 &&
        position[0] <= 180 &&
        position[1] >= -90 &&
        position[1] <= 90,
    );
    if (!validPositions) {
      errors.push("shape.coordinates must use valid [longitude, latitude] pairs.");
    } else {
      if (new Set(shape.coordinates.map(([lng, lat]) => `${lng},${lat}`)).size < 2) {
        errors.push("shape must contain at least two distinct positions.");
      }
      for (let index = 1; index < shape.coordinates.length; index += 1) {
        const [lng1, lat1] = shape.coordinates[index - 1];
        const [lng2, lat2] = shape.coordinates[index];
        if (Math.hypot((lng2 - lng1) * 111_320, (lat2 - lat1) * 110_540) > 50_000) {
          warnings.push(`shape has a segment over 50 km near position ${index + 1}; review geometry.`);
        }
      }
    }
  }

  const pointIds = new Set();
  const pointsById = new Map();
  boardingPoints.forEach((point, index) => {
    const path = `boardingPoints[${index}]`;
    if (!isObject(point)) {
      errors.push(`${path} must be an object.`);
      return;
    }
    validateAllowedFields(
      point,
      [
        "externalId",
        "name",
        "coordinates",
        "kind",
        "boardingInstructions",
        "sourceRefs",
        "observedAt",
        "evidence",
      ],
      path,
      errors,
    );
    validateEntityId(point.externalId, `${path}.externalId`, entityIds, errors);
    pointIds.add(point.externalId);
    pointsById.set(point.externalId, point);
    if (!isNonEmptyString(point.name)) errors.push(`${path}.name is required.`);
    if (!BOARDING_POINT_KINDS.includes(point.kind)) {
      errors.push(`${path}.kind must be one of: ${BOARDING_POINT_KINDS.join(", ")}.`);
    }
    if (
      !isObject(point.coordinates) ||
      typeof point.coordinates.latitude !== "number" ||
      typeof point.coordinates.longitude !== "number" ||
      !Number.isFinite(point.coordinates.latitude) ||
      !Number.isFinite(point.coordinates.longitude) ||
      point.coordinates.latitude < -90 ||
      point.coordinates.latitude > 90 ||
      point.coordinates.longitude < -180 ||
      point.coordinates.longitude > 180
    ) {
      errors.push(`${path}.coordinates must contain valid latitude and longitude.`);
    } else {
      validateAllowedFields(
        point.coordinates,
        ["latitude", "longitude"],
        `${path}.coordinates`,
        errors,
      );
    }
    if (
      point.boardingInstructions !== undefined &&
      typeof point.boardingInstructions !== "string"
    ) {
      errors.push(`${path}.boardingInstructions must be text when provided.`);
    }
    if (point.observedAt !== undefined && !isDate(point.observedAt)) {
      errors.push(`${path}.observedAt must use YYYY-MM-DD.`);
    }
    if (!EVIDENCE_VALUES.includes(point.evidence)) {
      errors.push(`${path}.evidence must be one of: ${EVIDENCE_VALUES.join(", ")}.`);
    }
    validateSources(point.sourceRefs, `${path}.sourceRefs`, errors, warnings);
  });

  if (!Array.isArray(pattern.boardingPoints) || pattern.boardingPoints.length === 0) {
    errors.push("pattern.boardingPoints must contain at least one ordered reference.");
  } else {
    pattern.boardingPoints.forEach((reference, index) => {
      const path = `pattern.boardingPoints[${index}]`;
      if (!isObject(reference) || !isNonEmptyString(reference.pointExternalId)) {
        errors.push(`${path}.pointExternalId is required.`);
        return;
      }
      validateAllowedFields(
        reference,
        ["pointExternalId", "order"],
        path,
        errors,
      );
      if (!Number.isInteger(reference.order) || reference.order !== index + 1) {
        errors.push(`${path}.order must explicitly equal ${index + 1}.`);
      }
      if (!pointIds.has(reference.pointExternalId)) {
        errors.push(`${path} references missing point "${reference.pointExternalId}".`);
      }
      const point = pointsById.get(reference.pointExternalId);
      if (point?.kind === "landmark") {
        errors.push(`${path} cannot use landmark "${reference.pointExternalId}" as a boarding point.`);
      }
    });
  }

  if (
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
    )
  ) {
    for (const point of boardingPoints) {
      if (
        isObject(point?.coordinates) &&
        Number.isFinite(point.coordinates.longitude) &&
        Number.isFinite(point.coordinates.latitude) &&
        point.coordinates.longitude >= -180 &&
        point.coordinates.longitude <= 180 &&
        point.coordinates.latitude >= -90 &&
        point.coordinates.latitude <= 90
      ) {
        const distance = distanceToLineStringMeters(
          [point.coordinates.longitude, point.coordinates.latitude],
          shape.coordinates,
        );
        if (distance > 250) {
          warnings.push(
            `Point "${point.externalId}" is about ${Math.round(distance)} m from the shape; review, do not auto-snap.`,
          );
        }
      }
    }
  }

  return { errors, warnings };
}

export function assertValidTransitImport(packageValue) {
  const validation = validateTransitImport(packageValue);
  if (validation.errors.length > 0) {
    throw new Error(`Transit import rejected: ${validation.errors.join(" ")}`);
  }
  return validation;
}
