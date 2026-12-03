import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { assertValidTransitImport } from "../convex/transitValidation.js";
import { convertTransitExport } from "../scripts/transit-export-converter.js";
import { serializeTransitFiles } from "../src/transit-data.js";
import { createEditorExportFixture } from "./fixtures/editor-export.js";

const routeId = "fixture-route";
const patternId = "fixture-outbound";
const sourceNames = [
  "routes.json",
  "patterns.json",
  "boarding-points.json",
  "shapes.geojson",
];

function serializedFixture() {
  return serializeTransitFiles(createEditorExportFixture());
}

test("conversion produces an importer-valid package with five ordered visits", () => {
  const result = convertTransitExport(serializedFixture(), {
    routeId,
    patternId,
  });
  const validation = assertValidTransitImport(result.packageValue);

  assert.deepEqual(validation.errors, []);
  assert.deepEqual(
    result.packageValue.pattern.boardingPoints.map((reference) => [
      reference.pointExternalId,
      reference.order,
    ]),
    [
      ["fixture-stop-1", 1],
      ["fixture-stop-2", 2],
      ["fixture-stop-3", 3],
      ["fixture-stop-4", 4],
      ["fixture-stop-5", 5],
    ],
  );
  assert.equal(result.packageValue.boardingPoints.length, 5);
  assert.equal(result.packageValue.route.evidence, "unverified");
  assert.equal(result.packageValue.pattern.evidence, "unverified");
  assert.deepEqual(result.packageValue.route.sourceRefs, [
    "Test fixture only; not a real service",
  ]);
  assert.equal(
    result.packageValue.pattern.notes,
    "Illustrative geometry for tests only.",
  );
  assert.deepEqual(result.packageValue.boardingPoints[0].coordinates, {
    latitude: 14.84,
    longitude: 120.81,
  });
  assert.equal(
    result.packageValue.boardingPoints[0].observedAt,
    "2026-01-15",
  );
  assert.deepEqual(result.packageValue.boardingPoints[0].sourceRefs, [
    "Test fixture only",
  ]);
  assert.ok(
    result.packageValue.boardingPoints.every(
      (point) => point.kind !== "landmark" && point.evidence === "unverified",
    ),
  );
  assert.deepEqual(
    result.report.excluded.boardingPoints.map((point) => point.id),
    ["fixture-landmark-one", "fixture-landmark-two"],
  );
  assert.equal(result.packageValue.shape.coordinates[1][0], 120.82);
  assert.deepEqual(result.packageValue.pattern.sourceRefs, []);
  assert.ok(result.warnings.some((warning) => warning.includes("designated_stop")));
  assert.ok(result.warnings.some((warning) => warning.includes("no observation date")));
  assert.ok(
    result.warnings.some((warning) =>
      warning.includes("notes that the current Convex import model cannot store"),
    ),
  );
});

test("unsupported verification states are conservatively mapped and warned", () => {
  const dataset = createEditorExportFixture();
  dataset.routes[0].verificationStatus = "verified";
  dataset.routes[0].sourceRefs = [];
  delete dataset.routes[0].verifiedAt;
  const result = convertTransitExport(serializeTransitFiles(dataset), {
    routeId,
    patternId,
  });

  assert.equal(result.packageValue.route.evidence, "verified");
  assert.ok(
    result.warnings.some((warning) =>
      warning.includes("claims verified status without source references"),
    ),
  );
  assert.ok(
    result.warnings.some((warning) =>
      warning.includes("claims verified status without a verification date"),
    ),
  );
});

test("missing point references fail with the missing stable ID in the error", () => {
  const files = serializedFixture();
  const pointsFile = JSON.parse(files["boarding-points.json"]);
  pointsFile.boardingPoints = pointsFile.boardingPoints.filter(
    (point) => point.id !== "fixture-stop-3",
  );
  files["boarding-points.json"] = JSON.stringify(pointsFile);

  assert.throws(
    () => convertTransitExport(files, { routeId, patternId }),
    /references missing point "fixture-stop-3"/,
  );
});

test("CLI accepts renamed explicit source paths and leaves all source files unchanged", (t) => {
  const temporaryDirectory = mkdtempSync(join(tmpdir(), "transit-convert-"));
  t.after(() => rmSync(temporaryDirectory, { recursive: true, force: true }));
  const serialized = serializedFixture();
  const inputPaths = new Map([
    ["routes.json", join(temporaryDirectory, "routes (1).json")],
    ["patterns.json", join(temporaryDirectory, "patterns-export.json")],
    ["boarding-points.json", join(temporaryDirectory, "points.json")],
    ["shapes.geojson", join(temporaryDirectory, "route-shapes.geojson")],
  ]);
  for (const filename of sourceNames) {
    writeFileSync(inputPaths.get(filename), serialized[filename], "utf8");
  }
  const originals = new Map(
    [...inputPaths].map(([filename, path]) => [filename, readFileSync(path, "utf8")]),
  );
  const outputPath = join(temporaryDirectory, "convex-package.json");
  const cliPath = resolve("scripts/convert-transit-export.js");
  const output = execFileSync(
    process.execPath,
    [
      cliPath,
      "--routes",
      inputPaths.get("routes.json"),
      "--patterns",
      inputPaths.get("patterns.json"),
      "--boarding-points",
      inputPaths.get("boarding-points.json"),
      "--shapes",
      inputPaths.get("shapes.geojson"),
      "--route-id",
      routeId,
      "--pattern-id",
      patternId,
      "--output",
      outputPath,
    ],
    { cwd: process.cwd(), encoding: "utf8" },
  );

  for (const [filename, path] of inputPaths) {
    assert.equal(readFileSync(path, "utf8"), originals.get(filename));
  }
  const packageValue = JSON.parse(readFileSync(outputPath, "utf8"));
  assert.equal(packageValue.pattern.boardingPoints.length, 5);
  assert.match(output, /Conversion only: no import or publication was performed\./);
  assert.match(output, /Excluded boardingPoints: fixture-landmark-one \(landmark\)/);
});
