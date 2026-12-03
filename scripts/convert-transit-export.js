import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  convertTransitExport,
  transitExportSourceNames,
} from "./transit-export-converter.js";

const OPTION_TO_FILE = {
  "--routes": "routes.json",
  "--patterns": "patterns.json",
  "--boarding-points": "boarding-points.json",
  "--shapes": "shapes.geojson",
};
const REQUIRED_OPTIONS = [
  ...Object.keys(OPTION_TO_FILE),
  "--route-id",
  "--pattern-id",
  "--output",
];

function usage() {
  console.log(
    [
      "Usage:",
      "  npm run transit:convert -- --routes <path> --patterns <path> \\",
      "    --boarding-points <path> --shapes <path> --route-id <id> \\",
      "    --pattern-id <id> --output <new-package.json>",
      "",
      "The command validates and converts files only. It never contacts Convex.",
    ].join("\n"),
  );
}

function parseOptions(args) {
  const options = new Map();
  for (let index = 0; index < args.length; index += 1) {
    const key = args[index];
    if (!REQUIRED_OPTIONS.includes(key)) {
      throw new Error(`Unknown option "${key}".`);
    }
    if (options.has(key)) throw new Error(`Option "${key}" was provided twice.`);
    const value = args[index + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`Option "${key}" requires a value.`);
    }
    options.set(key, value);
    index += 1;
  }
  const missing = REQUIRED_OPTIONS.filter((option) => !options.has(option));
  if (missing.length > 0) {
    throw new Error(`Missing required options: ${missing.join(", ")}.`);
  }
  return options;
}

function readJson(path, label) {
  let contents;
  try {
    contents = readFileSync(path, "utf8");
  } catch (error) {
    throw new Error(`Could not read ${label} file "${path}": ${error.message}`);
  }
  try {
    return JSON.parse(contents);
  } catch (error) {
    throw new Error(`${label} file "${path}" is not valid JSON: ${error.message}`);
  }
}

function main() {
  if (process.argv.includes("--help")) {
    usage();
    return;
  }
  const options = parseOptions(process.argv.slice(2));
  const inputPaths = new Map();
  for (const [option, filename] of Object.entries(OPTION_TO_FILE)) {
    inputPaths.set(filename, resolve(process.cwd(), options.get(option)));
  }
  const outputPath = resolve(process.cwd(), options.get("--output"));
  const normalizedOutput = outputPath.toLowerCase();
  if ([...inputPaths.values()].some((path) => path.toLowerCase() === normalizedOutput)) {
    throw new Error("Output path must be separate from all four source files.");
  }

  const parsedFiles = new Map(
    [...inputPaths].map(([filename, path]) => [
      filename,
      readJson(path, filename),
    ]),
  );
  const contentsByName = Object.fromEntries(
    transitExportSourceNames().map((filename) => [
      filename,
      JSON.stringify(parsedFiles.get(filename)),
    ]),
  );
  const result = convertTransitExport(contentsByName, {
    routeId: options.get("--route-id"),
    patternId: options.get("--pattern-id"),
  });

  writeFileSync(
    outputPath,
    `${JSON.stringify(result.packageValue, null, 2)}\n`,
    "utf8",
  );
  console.log(`Converted package written to ${outputPath}`);
  console.log(
    `Included route ${result.report.included.route}, pattern ${result.report.included.pattern}, shape ${result.report.included.shape}.`,
  );
  console.log(
    `Included boarding-point records (${result.report.included.boardingPointRecords.length}): ${result.report.included.boardingPointRecords.join(", ") || "none"}`,
  );
  console.log(
    `Preserved ordered boarding visits (${result.report.included.orderedBoardingVisits.length}): ${result.report.included.orderedBoardingVisits.join(" -> ") || "none"}`,
  );
  for (const [kind, records] of Object.entries(result.report.excluded)) {
    for (const record of records) {
      const id = typeof record === "string" ? record : `${record.id} (${record.kind})`;
      console.log(`Excluded ${kind}: ${id}`);
    }
  }
  for (const warning of result.warnings) {
    console.warn(`Review warning: ${warning}`);
  }
  console.log("Conversion only: no import or publication was performed.");
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
