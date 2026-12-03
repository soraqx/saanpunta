import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mapTransitSourceFiles,
  parseTransitFiles,
  serializeTransitFiles,
  validateTransitDataset,
} from '../src/transit-data.js';
import { createTransitFixture } from './fixtures/transit-dataset.js';

test('source export and import preserve IDs, geometry, and explicit boarding order', () => {
  const fixture = createTransitFixture();
  const exported = serializeTransitFiles(fixture);
  const imported = parseTransitFiles(exported).dataset;

  assert.deepEqual(imported, fixture);
  assert.deepEqual(
    imported.patterns[0].boardingPoints.map((reference) => reference.order),
    [1],
  );
  assert.equal(imported.patterns[0].boardingPoints[0].pointId, 'fixture-terminal');
});

test('source file selection accepts download suffixes and rejects duplicate file types', () => {
  const selected = mapTransitSourceFiles([
    { name: 'routes (1).json' },
    { name: 'patterns.json' },
    { name: 'boarding-points.json' },
    { name: 'shapes.geojson' },
  ]);
  assert.ok(selected['routes.json']);

  assert.throws(
    () =>
      mapTransitSourceFiles([
        { name: 'routes.json' },
        { name: 'routes (1).json' },
        { name: 'patterns.json' },
        { name: 'shapes.geojson' },
      ]),
    /more than one file maps to routes\.json/,
  );
});

test('one boarding point can be referenced by multiple directional patterns', () => {
  const validation = validateTransitDataset(createTransitFixture());

  assert.deepEqual(validation.errors, []);
  assert.equal(
    createTransitFixture().patterns.filter((pattern) =>
      pattern.boardingPoints.some((reference) => reference.pointId === 'fixture-terminal'),
    ).length,
    2,
  );
});

test('a loop can visit the same boarding point multiple times in explicit order', () => {
  const fixture = createTransitFixture();
  fixture.patterns[0].boardingPoints.push({
    pointId: 'fixture-terminal',
    order: 2,
  });

  assert.deepEqual(validateTransitDataset(fixture).errors, []);
});

test('invalid imports are rejected before a dataset can replace the editor session', () => {
  const files = serializeTransitFiles(createTransitFixture());
  const shapes = JSON.parse(files['shapes.geojson']);
  shapes.features[0].geometry.coordinates = [[120.81, 14.84]];
  files['shapes.geojson'] = JSON.stringify(shapes);

  assert.throws(() => parseTransitFiles(files), /at least two positions/);
});

test('landmarks cannot be placed in a pattern boarding order', () => {
  const fixture = createTransitFixture();
  fixture.boardingPoints[0].kind = 'landmark';

  assert.match(
    validateTransitDataset(fixture).errors.join(' '),
    /cannot be placed in a pattern's boarding order/,
  );
});
