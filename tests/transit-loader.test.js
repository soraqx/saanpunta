import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTransitCatalog, loadTransitShape } from '../src/transit-loader.js';
import { createTransitFixture } from './fixtures/transit-dataset.js';

function response(value) {
  return {
    ok: true,
    json: async () => value,
  };
}

test('catalog metadata loads first and verified route geometry loads on selection', async () => {
  const fixture = createTransitFixture();
  fixture.routes[0].verificationStatus = 'verified';
  fixture.routes[0].verifiedAt = '2026-01-20';
  const files = {
    'routes.json': { schemaVersion: 1, routes: fixture.routes },
    'patterns.json': { schemaVersion: 1, patterns: fixture.patterns },
    'boarding-points.json': {
      schemaVersion: 1,
      boardingPoints: fixture.boardingPoints,
    },
    'shapes.geojson': fixture.shapes,
  };
  const requested = [];
  const fetchMock = async (url) => {
    requested.push(url);
    return response(files[url.slice(url.lastIndexOf('/') + 1)]);
  };

  const catalog = await loadTransitCatalog(fetchMock);

  assert.equal(catalog.routes.length, 1);
  assert.equal(catalog.patterns.length, 2);
  assert.equal(catalog.boardingPoints.length, 1);
  assert.equal(requested.some((url) => url.endsWith('shapes.geojson')), false);

  const shape = await loadTransitShape(
    'fixture-shape-outbound',
    catalog,
    fetchMock,
  );
  assert.equal(shape.geometry.coordinates[0][0], 120.81);
  assert.equal(requested.filter((url) => url.endsWith('shapes.geojson')).length, 1);
});

test('unverified fixture records are not published in the commuter catalog', async () => {
  const fixture = createTransitFixture();
  const files = {
    'routes.json': { schemaVersion: 1, routes: fixture.routes },
    'patterns.json': { schemaVersion: 1, patterns: fixture.patterns },
    'boarding-points.json': {
      schemaVersion: 1,
      boardingPoints: fixture.boardingPoints,
    },
  };
  const catalog = await loadTransitCatalog(async (url) =>
    response(files[url.slice(url.lastIndexOf('/') + 1)]),
  );

  assert.deepEqual(catalog.routes, []);
  assert.deepEqual(catalog.patterns, []);
  assert.deepEqual(catalog.boardingPoints, []);
});
