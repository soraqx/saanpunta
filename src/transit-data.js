export const TRANSIT_SCHEMA_VERSION = 1;
export const BOARDING_POINT_KINDS = [
  'terminal',
  'designated_stop',
  'informal_boarding_point',
  'landmark',
];
export const VERIFICATION_STATUSES = [
  'unknown',
  'unverified',
  'in_review',
  'verified',
];
export const BOARDING_POINT_SHAPE_WARNING_METERS = 250;

const SOURCE_FILENAMES = [
  'routes.json',
  'patterns.json',
  'boarding-points.json',
  'shapes.geojson',
];

export function canonicalTransitSourceFilename(filename) {
  if (typeof filename !== 'string') return null;
  const match = filename.match(
    /^(routes|patterns|boarding-points|shapes)(?: \(\d+\))?\.(json|geojson)$/i,
  );
  if (!match) return null;
  const canonical = `${match[1].toLowerCase()}.${match[2].toLowerCase()}`;
  return SOURCE_FILENAMES.includes(canonical) ? canonical : null;
}

export function mapTransitSourceFiles(files) {
  if (!Array.isArray(files) || files.length !== SOURCE_FILENAMES.length) {
    throw new Error('Select exactly the four exported source files.');
  }

  const filesByName = {};
  for (const file of files) {
    const canonicalName = canonicalTransitSourceFilename(file?.name);
    if (!canonicalName) {
      throw new Error(`Unexpected source filename: ${file?.name ?? '(unnamed)'}.`);
    }
    if (Object.prototype.hasOwnProperty.call(filesByName, canonicalName)) {
      throw new Error(
        `Ambiguous file selection: more than one file maps to ${canonicalName}. Select only one copy.`,
      );
    }
    filesByName[canonicalName] = file;
  }

  const missingFiles = SOURCE_FILENAMES.filter(
    (filename) => !Object.prototype.hasOwnProperty.call(filesByName, filename),
  );
  if (missingFiles.length > 0) {
    throw new Error(
      `Select all four source files. Missing: ${missingFiles.join(', ')}.`,
    );
  }
  return filesByName;
}

export function createEmptyTransitDataset() {
  return {
    routes: [],
    patterns: [],
    boardingPoints: [],
    shapes: {
      type: 'FeatureCollection',
      features: [],
    },
  };
}

export function createEntityId(prefix) {
  const suffix =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${suffix}`;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function validateSourceRefs(record, path, warnings, errors) {
  if (record.sourceRefs === undefined) {
    warnings.push(`${path}: source references are missing.`);
    return;
  }
  if (!Array.isArray(record.sourceRefs)) {
    errors.push(`${path}.sourceRefs must be an array of non-empty citations or URLs.`);
  } else if (record.sourceRefs.length === 0) {
    warnings.push(`${path}: source references are missing.`);
  } else if (record.sourceRefs.some((source) => !isNonEmptyString(source))) {
    errors.push(`${path}.sourceRefs must be an array of non-empty citations or URLs.`);
  }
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

function distanceToShapeMeters(point, coordinates) {
  let minimum = Number.POSITIVE_INFINITY;
  for (let index = 1; index < coordinates.length; index += 1) {
    minimum = Math.min(
      minimum,
      pointToSegmentMeters(point, coordinates[index - 1], coordinates[index]),
    );
  }
  return minimum;
}

export function validateTransitDataset(dataset, { requireShapes = true } = {}) {
  const errors = [];
  const warnings = [];
  if (!isRecord(dataset)) {
    return { errors: ['Dataset must be an object.'], warnings };
  }

  for (const key of ['routes', 'patterns', 'boardingPoints']) {
    if (!Array.isArray(dataset[key])) {
      errors.push(`${key} must be an array.`);
    }
  }
  if (
    !isRecord(dataset.shapes) ||
    dataset.shapes.type !== 'FeatureCollection' ||
    !Array.isArray(dataset.shapes.features)
  ) {
    errors.push('shapes must be a GeoJSON FeatureCollection.');
  }
  if (errors.length > 0) return { errors, warnings };

  const routeIds = new Set();
  const patternIds = new Set();
  const pointIds = new Set();
  const shapeIds = new Set();

  dataset.routes.forEach((route, index) => {
    const path = `routes[${index}]`;
    if (!isRecord(route)) {
      errors.push(`${path} must be an object.`);
      return;
    }
    if (!isNonEmptyString(route.id)) errors.push(`${path}.id is required.`);
    else if (routeIds.has(route.id)) errors.push(`${path}.id "${route.id}" is duplicated.`);
    else routeIds.add(route.id);
    for (const key of ['name', 'mode', 'vehicleClass']) {
      if (!isNonEmptyString(route[key])) errors.push(`${path}.${key} is required.`);
    }
    if (!Array.isArray(route.patternIds)) {
      errors.push(`${path}.patternIds must be an array.`);
    } else if (route.patternIds.length === 0) {
      warnings.push(`${path}: no directional patterns are recorded.`);
    } else {
      if (route.patternIds.some((patternId) => !isNonEmptyString(patternId))) {
        errors.push(`${path}.patternIds must contain non-empty pattern IDs.`);
      }
      if (new Set(route.patternIds).size !== route.patternIds.length) {
        errors.push(`${path}.patternIds contains duplicate references.`);
      }
    }
    if (!VERIFICATION_STATUSES.includes(route.verificationStatus)) {
      errors.push(
        `${path}.verificationStatus must be one of: ${VERIFICATION_STATUSES.join(', ')}.`,
      );
    }
    if (route.verifiedAt !== undefined && route.verifiedAt !== '' && !isValidDate(route.verifiedAt)) {
      errors.push(`${path}.verifiedAt must use YYYY-MM-DD.`);
    }
    if (route.notes !== undefined && typeof route.notes !== 'string') {
      errors.push(`${path}.notes must be text when provided.`);
    }
    if (route.verificationStatus === 'verified' && !route.verifiedAt) {
      warnings.push(`${path}: verification date is missing.`);
    }
    validateSourceRefs(route, path, warnings, errors);
  });

  dataset.patterns.forEach((pattern, index) => {
    const path = `patterns[${index}]`;
    if (!isRecord(pattern)) {
      errors.push(`${path} must be an object.`);
      return;
    }
    if (!isNonEmptyString(pattern.id)) errors.push(`${path}.id is required.`);
    else if (patternIds.has(pattern.id)) errors.push(`${path}.id "${pattern.id}" is duplicated.`);
    else patternIds.add(pattern.id);
    for (const key of ['routeId', 'headsign', 'shapeId']) {
      if (!isNonEmptyString(pattern[key])) errors.push(`${path}.${key} is required.`);
    }
    if (!Array.isArray(pattern.boardingPoints)) {
      errors.push(`${path}.boardingPoints must be an ordered array.`);
    } else {
      if (pattern.boardingPoints.length === 0) {
        warnings.push(`${path}: no boarding points are recorded.`);
      }
      pattern.boardingPoints.forEach((reference, referenceIndex) => {
        const referencePath = `${path}.boardingPoints[${referenceIndex}]`;
        if (!isRecord(reference) || !isNonEmptyString(reference.pointId)) {
          errors.push(`${referencePath}.pointId is required.`);
          return;
        }
        if (!Number.isInteger(reference.order) || reference.order !== referenceIndex + 1) {
          errors.push(
            `${referencePath}.order must explicitly match its position (${referenceIndex + 1}).`,
          );
        }
      });
    }
    if (pattern.observedAt && !isValidDate(pattern.observedAt)) {
      errors.push(`${path}.observedAt must use YYYY-MM-DD.`);
    } else if (!pattern.observedAt) {
      warnings.push(`${path}: observation date is missing.`);
    }
    if (pattern.notes !== undefined && typeof pattern.notes !== 'string') {
      errors.push(`${path}.notes must be text when provided.`);
    }
    validateSourceRefs(pattern, path, warnings, errors);
  });

  dataset.boardingPoints.forEach((point, index) => {
    const path = `boardingPoints[${index}]`;
    if (!isRecord(point)) {
      errors.push(`${path} must be an object.`);
      return;
    }
    if (!isNonEmptyString(point.id)) errors.push(`${path}.id is required.`);
    else if (pointIds.has(point.id)) errors.push(`${path}.id "${point.id}" is duplicated.`);
    else pointIds.add(point.id);
    if (!isNonEmptyString(point.name)) errors.push(`${path}.name is required.`);
    if (!BOARDING_POINT_KINDS.includes(point.kind)) {
      errors.push(`${path}.kind must be one of: ${BOARDING_POINT_KINDS.join(', ')}.`);
    }
    if (
      !isRecord(point.coordinates) ||
      typeof point.coordinates.lat !== 'number' ||
      typeof point.coordinates.lng !== 'number' ||
      !Number.isFinite(point.coordinates.lat) ||
      !Number.isFinite(point.coordinates.lng) ||
      point.coordinates.lat < -90 ||
      point.coordinates.lat > 90 ||
      point.coordinates.lng < -180 ||
      point.coordinates.lng > 180
    ) {
      errors.push(`${path}.coordinates must contain valid latitude and longitude.`);
    }
    if (point.observedAt && !isValidDate(point.observedAt)) {
      errors.push(`${path}.observedAt must use YYYY-MM-DD.`);
    } else if (!point.observedAt) {
      warnings.push(`${path}: observation date is missing.`);
    }
    if (
      point.boardingInstructions !== undefined &&
      typeof point.boardingInstructions !== 'string'
    ) {
      errors.push(`${path}.boardingInstructions must be text when provided.`);
    }
    validateSourceRefs(point, path, warnings, errors);
  });

  dataset.shapes.features.forEach((feature, index) => {
    const path = `shapes.features[${index}]`;
    if (!isRecord(feature) || feature.type !== 'Feature') {
      errors.push(`${path} must be a GeoJSON Feature.`);
      return;
    }
    if (!isNonEmptyString(feature.id)) errors.push(`${path}.id is required.`);
    else if (shapeIds.has(feature.id)) errors.push(`${path}.id "${feature.id}" is duplicated.`);
    else shapeIds.add(feature.id);
    if (!isRecord(feature.properties)) {
      errors.push(`${path}.properties must be an object.`);
    }
    if (!isRecord(feature.geometry) || feature.geometry.type !== 'LineString') {
      errors.push(`${path}.geometry must be a GeoJSON LineString.`);
      return;
    }
    const coordinates = feature.geometry.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length < 2) {
      errors.push(`${path} LineString needs at least two positions.`);
      return;
    }
    const validPositions = coordinates.every(
      (position) =>
        Array.isArray(position) &&
        position.length === 2 &&
        typeof position[0] === 'number' &&
        typeof position[1] === 'number' &&
        Number.isFinite(position[0]) &&
        Number.isFinite(position[1]) &&
        position[0] >= -180 &&
        position[0] <= 180 &&
        position[1] >= -90 &&
        position[1] <= 90,
    );
    if (!validPositions) {
      errors.push(`${path} coordinates must be [longitude, latitude] within valid ranges.`);
    } else if (
      new Set(coordinates.map((position) => `${position[0]},${position[1]}`)).size < 2
    ) {
      errors.push(`${path} must contain at least two distinct positions.`);
    }
  });

  const routesById = new Map(
    dataset.routes.filter(isRecord).map((route) => [route.id, route]),
  );
  const patternsById = new Map(
    dataset.patterns.filter(isRecord).map((pattern) => [pattern.id, pattern]),
  );
  const pointsById = new Map(
    dataset.boardingPoints.filter(isRecord).map((point) => [point.id, point]),
  );
  const shapesById = new Map(
    dataset.shapes.features
      .filter(isRecord)
      .map((feature) => [feature.id, feature]),
  );

  dataset.routes.forEach((route, routeIndex) => {
    if (!isRecord(route) || !Array.isArray(route.patternIds)) return;
    route.patternIds.forEach((patternId) => {
      const pattern = patternsById.get(patternId);
      if (!pattern) {
        errors.push(`routes[${routeIndex}].patternIds references missing pattern "${patternId}".`);
      } else if (pattern.routeId !== route.id) {
        errors.push(`Pattern "${patternId}" refers to a different route.`);
      }
    });
  });

  dataset.patterns.forEach((pattern, patternIndex) => {
    if (!isRecord(pattern)) return;
    if (!routesById.has(pattern.routeId)) {
      errors.push(`patterns[${patternIndex}].routeId references missing route "${pattern.routeId}".`);
    } else if (
      !Array.isArray(routesById.get(pattern.routeId).patternIds) ||
      !routesById.get(pattern.routeId).patternIds.includes(pattern.id)
    ) {
      errors.push(`Route "${pattern.routeId}" does not reference pattern "${pattern.id}".`);
    }
    if (requireShapes && !shapesById.has(pattern.shapeId)) {
      errors.push(`patterns[${patternIndex}].shapeId references missing shape "${pattern.shapeId}".`);
    }
    const feature = shapesById.get(pattern.shapeId);
    if (
      feature &&
      feature.geometry?.type === 'LineString' &&
      Array.isArray(feature.geometry.coordinates) &&
      feature.geometry.coordinates.every(
        (position) =>
          Array.isArray(position) &&
          position.length === 2 &&
          Number.isFinite(position[0]) &&
          Number.isFinite(position[1]),
      )
    ) {
      const shape = feature.geometry.coordinates;
      const references = Array.isArray(pattern.boardingPoints)
        ? pattern.boardingPoints
        : [];
      references.forEach((reference, referenceIndex) => {
        if (!isRecord(reference)) return;
        const point = pointsById.get(reference.pointId);
        if (!point) {
          errors.push(
            `patterns[${patternIndex}].boardingPoints[${referenceIndex}] references missing point "${reference.pointId}".`,
          );
        } else if (point.kind === 'landmark') {
          errors.push(
            `Point "${point.id}" is a landmark and cannot be placed in a pattern's boarding order.`,
          );
        } else if (
          isRecord(point.coordinates) &&
          Number.isFinite(point.coordinates.lng) &&
          Number.isFinite(point.coordinates.lat)
        ) {
          const pointPosition = [point.coordinates.lng, point.coordinates.lat];
          const distance = distanceToShapeMeters(pointPosition, shape);
          if (distance > BOARDING_POINT_SHAPE_WARNING_METERS) {
            warnings.push(
              `Point "${point.id}" is about ${Math.round(distance)} m from pattern "${pattern.id}" shape (review; not auto-snapped).`,
            );
          }
        }
      });
    } else {
      const references = Array.isArray(pattern.boardingPoints)
        ? pattern.boardingPoints
        : [];
      references.forEach((reference, referenceIndex) => {
        if (!isRecord(reference)) return;
        if (!pointsById.has(reference.pointId)) {
          errors.push(
            `patterns[${patternIndex}].boardingPoints[${referenceIndex}] references missing point "${reference.pointId}".`,
          );
        }
      });
    }
  });

  return { errors, warnings };
}

export function serializeTransitFiles(dataset) {
  const validation = validateTransitDataset(dataset);
  if (validation.errors.length > 0) {
    throw new Error(`Cannot export invalid transit data: ${validation.errors.join(' ')}`);
  }
  return {
    'routes.json': JSON.stringify(
      { schemaVersion: TRANSIT_SCHEMA_VERSION, routes: dataset.routes },
      null,
      2,
    ),
    'patterns.json': JSON.stringify(
      { schemaVersion: TRANSIT_SCHEMA_VERSION, patterns: dataset.patterns },
      null,
      2,
    ),
    'boarding-points.json': JSON.stringify(
      {
        schemaVersion: TRANSIT_SCHEMA_VERSION,
        boardingPoints: dataset.boardingPoints,
      },
      null,
      2,
    ),
    'shapes.geojson': JSON.stringify(dataset.shapes, null, 2),
  };
}

export function parseTransitFiles(contentsByName) {
  const missingFiles = SOURCE_FILENAMES.filter(
    (filename) => typeof contentsByName?.[filename] !== 'string',
  );
  if (missingFiles.length > 0) {
    throw new Error(`Select all four source files. Missing: ${missingFiles.join(', ')}.`);
  }

  let routesFile;
  let patternsFile;
  let boardingPointsFile;
  let shapes;
  try {
    routesFile = JSON.parse(contentsByName['routes.json']);
    patternsFile = JSON.parse(contentsByName['patterns.json']);
    boardingPointsFile = JSON.parse(contentsByName['boarding-points.json']);
    shapes = JSON.parse(contentsByName['shapes.geojson']);
  } catch {
    throw new Error('One or more selected source files contain invalid JSON.');
  }

  for (const [filename, file] of [
    ['routes.json', routesFile],
    ['patterns.json', patternsFile],
    ['boarding-points.json', boardingPointsFile],
  ]) {
    if (file?.schemaVersion !== TRANSIT_SCHEMA_VERSION) {
      throw new Error(`${filename} must declare schemaVersion ${TRANSIT_SCHEMA_VERSION}.`);
    }
  }
  const dataset = {
    routes: routesFile.routes,
    patterns: patternsFile.patterns,
    boardingPoints: boardingPointsFile.boardingPoints,
    shapes,
  };
  const validation = validateTransitDataset(dataset);
  if (validation.errors.length > 0) {
    throw new Error(`Import validation failed: ${validation.errors.join(' ')}`);
  }
  return { dataset, warnings: validation.warnings };
}
