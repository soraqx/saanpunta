import {
  TRANSIT_SCHEMA_VERSION,
  validateTransitDataset,
} from './transit-data.js';

const EMPTY_SHAPES = { type: 'FeatureCollection', features: [] };
let shapesRequest;

function dataUrl(filename) {
  const base = import.meta.env?.BASE_URL ?? '/';
  return `${base}data/transit/${filename}`;
}

async function fetchJson(fetchImpl, filename) {
  const response = await fetchImpl(dataUrl(filename));
  if (!response.ok) {
    throw new Error(`Transit data request failed (${response.status}): ${filename}`);
  }
  return response.json();
}

function unwrapMetadata(file, filename, key) {
  if (file?.schemaVersion !== TRANSIT_SCHEMA_VERSION || !Array.isArray(file[key])) {
    throw new Error(`${filename} has an unsupported or invalid data format.`);
  }
  return file[key];
}

export async function loadTransitCatalog(fetchImpl = fetch) {
  const [routesFile, patternsFile, pointsFile] = await Promise.all([
    fetchJson(fetchImpl, 'routes.json'),
    fetchJson(fetchImpl, 'patterns.json'),
    fetchJson(fetchImpl, 'boarding-points.json'),
  ]);
  const allRoutes = unwrapMetadata(routesFile, 'routes.json', 'routes');
  const allPatterns = unwrapMetadata(patternsFile, 'patterns.json', 'patterns');
  const allBoardingPoints = unwrapMetadata(
    pointsFile,
    'boarding-points.json',
    'boardingPoints',
  );
  const metadata = {
    routes: allRoutes,
    patterns: allPatterns,
    boardingPoints: allBoardingPoints,
    shapes: EMPTY_SHAPES,
  };
  const validation = validateTransitDataset(metadata, { requireShapes: false });
  if (validation.errors.length > 0) {
    throw new Error(`Transit catalog is invalid: ${validation.errors.join(' ')}`);
  }

  const verifiedRoutes = allRoutes.filter(
    (route) => route.verificationStatus === 'verified',
  );
  const verifiedRouteIds = new Set(verifiedRoutes.map((route) => route.id));
  const patterns = allPatterns.filter((pattern) =>
    verifiedRouteIds.has(pattern.routeId),
  );
  const usedPointIds = new Set(
    patterns.flatMap((pattern) =>
      pattern.boardingPoints.map((reference) => reference.pointId),
    ),
  );

  return {
    routes: verifiedRoutes,
    patterns,
    boardingPoints: allBoardingPoints.filter((point) => usedPointIds.has(point.id)),
    metadata,
  };
}

export async function loadTransitShape(shapeId, catalog, fetchImpl = fetch) {
  if (!shapesRequest) {
    shapesRequest = fetchJson(fetchImpl, 'shapes.geojson').catch((error) => {
      shapesRequest = undefined;
      throw error;
    });
  }
  const shapes = await shapesRequest;
  const feature = shapes?.features?.find((item) => item?.id === shapeId);
  if (!feature) {
    throw new Error(`Transit shape "${shapeId}" was not found in shapes.geojson.`);
  }
  const validation = validateTransitDataset(
    { ...catalog.metadata, shapes },
    { requireShapes: true },
  );
  if (validation.errors.length > 0) {
    throw new Error(`Transit geometry is invalid: ${validation.errors.join(' ')}`);
  }
  return feature;
}
