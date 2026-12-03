import assert from "node:assert/strict";
import test from "node:test";
import {
  importTransitPackage,
  inspectTransitImportImpact,
  previewDraftTransitPattern,
  publishTransitPattern,
} from "../convex/transitImportCore.js";
import {
  getPublishedPattern,
  getPublishedRoute,
  listPublishedRouteSummaries,
} from "../convex/transitQueries.js";
import { validateTransitImport } from "../convex/transitValidation.js";
import {
  adaptPatternDetails,
  adaptPatternSummary,
  adaptRouteSummary,
  transitQueries,
} from "../src/transit-data-access.js";
import { createTransitImportPackage } from "./fixtures/transit-import-package.js";

class MemoryDatabase {
  constructor() {
    this.tables = new Map(
      ["routes", "patterns", "boardingPoints", "shapes"].map((table) => [
        table,
        [],
      ]),
    );
    this.nextId = 1;
    this.writeCount = 0;
  }

  query(table) {
    const records = this.tables.get(table);
    return {
      collect: async () => records,
      withIndex: (indexName, expression) => {
        let field;
        let value;
        expression({
          eq: (nextField, nextValue) => {
            field = nextField;
            value = nextValue;
            return null;
          },
        });
        const matches = () => records.filter((record) => record[field] === value);
        return {
          unique: async () => {
            const result = matches();
            if (result.length > 1) throw new Error(`Duplicate index ${indexName}.`);
            return result[0] ?? null;
          },
          collect: async () => matches(),
        };
      },
    };
  }

  async insert(table, value) {
    this.writeCount += 1;
    const record = { ...value, _id: `${table}:${this.nextId++}` };
    this.tables.get(table).push(record);
    return record._id;
  }

  async replace(id, value) {
    this.writeCount += 1;
    const records = [...this.tables.values()].flat();
    const index = records.findIndex((record) => record._id === id);
    if (index < 0) throw new Error(`Missing document ${id}.`);
    const existing = records[index];
    const table = [...this.tables.entries()].find(([, rows]) =>
      rows.some((record) => record._id === id),
    )[0];
    const tableRecords = this.tables.get(table);
    const tableIndex = tableRecords.findIndex((record) => record._id === id);
    tableRecords[tableIndex] = { ...value, _id: existing._id };
  }

  async patch(id, value) {
    this.writeCount += 1;
    for (const records of this.tables.values()) {
      const record = records.find((item) => item._id === id);
      if (record) {
        Object.assign(record, value);
        return;
      }
    }
    throw new Error(`Missing document ${id}.`);
  }

  async get(id) {
    for (const records of this.tables.values()) {
      const record = records.find((item) => item._id === id);
      if (record) return record;
    }
    return null;
  }
}

function context(db) {
  return { db };
}

function verifiedPackage() {
  const packageValue = createTransitImportPackage();
  packageValue.route.evidence = "verified";
  packageValue.pattern.evidence = "verified";
  packageValue.route.verifiedAt = "2026-01-20";
  packageValue.boardingPoints.forEach((point) => {
    point.evidence = "verified";
  });
  return packageValue;
}

test("import validation rejects malformed packages before any writes", async () => {
  const packageValue = createTransitImportPackage();
  packageValue.pattern.boardingPoints[1].order = 3;
  const db = new MemoryDatabase();

  assert.ok(validateTransitImport(packageValue).errors.length > 0);
  await assert.rejects(importTransitPackage(db, packageValue), /Transit import rejected/);
  assert.equal(db.writeCount, 0);
});

test("import rejects unsupported fields instead of silently dropping metadata", async () => {
  const packageValue = createTransitImportPackage();
  packageValue.pattern.destinationSign = "Unsupported field";
  const db = new MemoryDatabase();

  assert.ok(
    validateTransitImport(packageValue).errors.some((error) =>
      error.includes("pattern.destinationSign"),
    ),
  );
  await assert.rejects(importTransitPackage(db, packageValue), /Transit import rejected/);
  assert.equal(db.writeCount, 0);
});

test("re-import upserts stable external IDs and retains repeated ordered visits", async () => {
  const db = new MemoryDatabase();
  const packageValue = createTransitImportPackage();

  await importTransitPackage(db, packageValue);
  const firstIds = Object.fromEntries(
    [...db.tables].map(([table, rows]) => [table, rows.map((row) => row._id)]),
  );
  await importTransitPackage(db, packageValue);

  assert.deepEqual(
    Object.fromEntries(
      [...db.tables].map(([table, rows]) => [table, rows.map((row) => row._id)]),
    ),
    firstIds,
  );
  assert.deepEqual(
    db.tables.get("patterns")[0].boardingPoints.map((reference) => reference.order),
    [1, 2, 3],
  );
  assert.equal(
    db.tables.get("patterns")[0].boardingPoints[0].pointId,
    db.tables.get("patterns")[0].boardingPoints[2].pointId,
  );
  assert.ok(
    [...db.tables.values()]
      .flat()
      .every((record) => record.publicationStatus === "draft"),
  );
});

test("internal draft preview returns shape and boarding points in explicit order", async () => {
  const db = new MemoryDatabase();
  await importTransitPackage(db, createTransitImportPackage());

  const preview = await previewDraftTransitPattern(db, "test-pattern");
  assert.equal(preview.pattern.publicationStatus, "draft");
  assert.deepEqual(
    preview.boardingPoints.map((point) => [point.externalId, point.order]),
    [
      ["test-terminal", 1],
      ["test-waiting-point", 2],
      ["test-terminal", 3],
    ],
  );
  assert.equal(preview.shape.type, "LineString");
  await assert.rejects(
    previewDraftTransitPattern(db, "missing-pattern"),
    /was not found/,
  );
});

test("import impact preview identifies shared published patterns without writing", async () => {
  const db = new MemoryDatabase();
  const firstPackage = verifiedPackage();
  await importTransitPackage(db, firstPackage);
  await publishTransitPattern(db, firstPackage.pattern.externalId);

  const secondPackage = verifiedPackage();
  secondPackage.pattern.externalId = "second-pattern";
  secondPackage.pattern.headsign = "Second illustrative direction";
  secondPackage.pattern.shapeExternalId = "second-shape";
  secondPackage.shape.externalId = "second-shape";
  const writesBeforePreview = db.writeCount;

  const impact = await inspectTransitImportImpact(db, secondPackage);

  assert.equal(db.writeCount, writesBeforePreview);
  assert.deepEqual(impact.affectedPatterns, [
    {
      patternExternalId: "test-pattern",
      headsign: firstPackage.pattern.headsign,
      publicationStatus: "published",
      willReturnToDraft: true,
      sharedRecords: {
        routeExternalId: "test-route",
        shapeExternalId: null,
        boardingPointExternalIds: ["test-terminal", "test-waiting-point"],
      },
    },
  ]);
});

test("prepared save rejects changed shared-pattern effects before writing", async () => {
  const db = new MemoryDatabase();
  const firstPackage = verifiedPackage();
  await importTransitPackage(db, firstPackage);
  await publishTransitPattern(db, firstPackage.pattern.externalId);

  const secondPackage = verifiedPackage();
  secondPackage.pattern.externalId = "second-pattern";
  secondPackage.pattern.headsign = "Second illustrative direction";
  secondPackage.pattern.shapeExternalId = "second-shape";
  secondPackage.shape.externalId = "second-shape";
  const impact = await inspectTransitImportImpact(db, secondPackage);
  const expectedAffectedPatterns = impact.affectedPatterns.map(
    ({ patternExternalId, publicationStatus, sharedRecords }) => ({
      patternExternalId,
      publicationStatus,
      sharedRecords,
    }),
  );

  const existingPattern = db.tables
    .get("patterns")
    .find((record) => record.externalId === "test-pattern");
  existingPattern.routeId = "routes:changed";
  existingPattern.shapeId = "shapes:changed";
  existingPattern.boardingPoints = [];
  const writesBeforeSave = db.writeCount;

  await assert.rejects(
    importTransitPackage(db, secondPackage, { expectedAffectedPatterns }),
    /effects changed after review/,
  );
  assert.equal(db.writeCount, writesBeforeSave);
  assert.equal(existingPattern.publicationStatus, "published");
  assert.equal(
    db.tables.get("patterns").some(
      (record) => record.externalId === "second-pattern",
    ),
    false,
  );
});

test("public list and direct lookups exclude drafts and test evidence", async () => {
  const db = new MemoryDatabase();
  await importTransitPackage(db, createTransitImportPackage());

  assert.deepEqual(await listPublishedRouteSummaries(context(db)), []);
  assert.equal(await getPublishedRoute(context(db), "test-route"), null);
  assert.equal(await getPublishedPattern(context(db), "test-pattern"), null);

  for (const records of db.tables.values()) {
    records.forEach((record) => {
      record.publicationStatus = "published";
    });
  }
  assert.deepEqual(await listPublishedRouteSummaries(context(db)), []);
  assert.equal(await getPublishedRoute(context(db), "test-route"), null);
  assert.equal(await getPublishedPattern(context(db), "test-pattern"), null);

  db.tables.get("routes")[0].evidence = "verified";
  db.tables.get("patterns")[0].evidence = "unverified";
  assert.deepEqual(await listPublishedRouteSummaries(context(db)), []);
  assert.equal(await getPublishedPattern(context(db), "test-pattern"), null);
});

test("publication rejects unverified dependencies without partial publishing", async () => {
  const db = new MemoryDatabase();
  const packageValue = verifiedPackage();
  packageValue.boardingPoints[1].evidence = "unverified";
  await importTransitPackage(db, packageValue);
  const writesBefore = db.writeCount;

  await assert.rejects(
    publishTransitPattern(db, "test-pattern"),
    /must be verified, sourced, and boardable/,
  );
  assert.equal(db.writeCount, writesBefore);
  assert.ok(
    [...db.tables.values()]
      .flat()
      .every((record) => record.publicationStatus === "draft"),
  );
});

test("verified pattern publication exposes only complete route data", async () => {
  const db = new MemoryDatabase();
  await importTransitPackage(db, verifiedPackage());

  const result = await publishTransitPattern(db, "test-pattern");
  assert.equal(result.publicationStatus, "published");
  assert.equal((await listPublishedRouteSummaries(context(db))).length, 1);
  assert.equal(
    (await getPublishedRoute(context(db), "test-route")).patterns.length,
    1,
  );

  const details = await getPublishedPattern(context(db), "test-pattern");
  assert.equal(details.shape.type, "LineString");
  assert.deepEqual(
    details.boardingPoints.map((point) => point.order),
    [1, 2, 3],
  );
  assert.equal(
    details.boardingPoints[0].externalId,
    details.boardingPoints[2].externalId,
  );
});

test("re-importing shared records requires each dependent pattern to be republished", async () => {
  const db = new MemoryDatabase();
  await importTransitPackage(db, verifiedPackage());
  await publishTransitPattern(db, "test-pattern");

  const secondPackage = verifiedPackage();
  secondPackage.pattern.externalId = "second-pattern";
  secondPackage.pattern.headsign = "Second illustrative direction";
  secondPackage.shape.externalId = "second-shape";
  secondPackage.pattern.shapeExternalId = "second-shape";
  await importTransitPackage(db, secondPackage);

  assert.equal(
    db.tables.get("patterns").find((record) => record.externalId === "test-pattern")
      .publicationStatus,
    "draft",
  );
  await publishTransitPattern(db, "second-pattern");
  assert.deepEqual(
    (await getPublishedRoute(context(db), "test-route")).patterns.map(
      (pattern) => pattern.externalId,
    ),
    ["second-pattern"],
  );
});

test("frontend data adapter preserves GeoJSON and ordered boarding details", () => {
  const route = adaptRouteSummary({
    externalId: "route-id",
    name: "Test route",
    mode: "bus",
    evidence: "verified",
    sourceRefs: ["Test source"],
    patternCount: 1,
  });
  const pattern = adaptPatternSummary({
    externalId: "pattern-id",
    routeExternalId: "route-id",
    headsign: "Test sign",
    shapeExternalId: "shape-id",
    evidence: "verified",
    sourceRefs: ["Test source"],
  });
  const details = adaptPatternDetails({
    shape: {
      externalId: "shape-id",
      type: "LineString",
      coordinates: [
        [120.81, 14.84],
        [120.82, 14.85],
      ],
    },
    boardingPoints: [
      {
        externalId: "point-id",
        name: "Test terminal",
        latitude: 14.84,
        longitude: 120.81,
        kind: "terminal",
        boardingInstructions: "Use the east entrance.",
        order: 1,
      },
    ],
  });

  assert.equal(route.id, "route-id");
  assert.equal(pattern.shapeId, "shape-id");
  assert.deepEqual(details.feature.geometry.coordinates[0], [120.81, 14.84]);
  assert.equal(details.boardingPoints[0].coordinates.lat, 14.84);
  assert.equal(details.boardingPoints[0].order, 1);
  assert.deepEqual(Object.keys(transitQueries), [
    "listPublishedRoutes",
    "getPublishedRouteByExternalId",
    "getPublishedPatternByExternalId",
  ]);
});
