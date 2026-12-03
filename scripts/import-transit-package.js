import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { assertValidTransitImport } from "../convex/transitValidation.js";

const validateOnly = process.argv[2] === "--validate-only";
const packagePath = process.argv[validateOnly ? 3 : 2];
if (!packagePath) {
  console.error(
    "Usage: npm run transit:import -- <path-to-transit-import-package.json>\n" +
      "       node scripts/import-transit-package.js --validate-only <path-to-package.json>",
  );
  process.exit(2);
}

const absolutePackagePath = resolve(process.cwd(), packagePath);
const packageValue = JSON.parse(readFileSync(absolutePackagePath, "utf8"));
const validation = assertValidTransitImport(packageValue);
for (const warning of validation.warnings) {
  console.warn(`Review warning: ${warning}`);
}
if (validateOnly) {
  console.log("Transit import package is valid.");
  process.exit(0);
}

const cliPath = resolve(process.cwd(), "node_modules/convex/bin/main.js");
try {
  execFileSync(
    process.execPath,
    [
      cliPath,
      "run",
      "transitImports:importPackage",
      JSON.stringify({ package: packageValue }),
    ],
    {
      cwd: process.cwd(),
      stdio: "inherit",
      windowsHide: true,
    },
  );
} catch (error) {
  if (typeof error.status === "number") {
    process.exitCode = error.status;
  } else {
    console.error(`Could not run Convex CLI: ${error.message}`);
    process.exitCode = 1;
  }
}
