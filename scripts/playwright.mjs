import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

function bundledPlaywrightSpecifier() {
  const candidate = path.resolve(
    path.dirname(process.execPath),
    "..",
    "node_modules",
    "playwright",
    "index.mjs"
  );
  return fs.existsSync(candidate) ? pathToFileURL(candidate).href : null;
}

const specifier =
  process.env.PLAYWRIGHT_MODULE || bundledPlaywrightSpecifier() || "playwright";
const playwright = await import(specifier);

export const chromium = playwright.chromium;
