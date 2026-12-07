import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const metadata = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
assert.equal(manifest.manifest_version, 3);
assert.equal(manifest.version, metadata.version, "Manifest and package versions must agree");
for (const path of [manifest.background.service_worker, manifest.action.default_popup, ...Object.values(manifest.icons)]) {
  assert.ok(existsSync(join(root, path)), `Missing extension asset: ${path}`);
}
let count = 0;
for (const directory of [".", "tests", "scripts"]) {
  for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
    if (!entry.isFile() || !/\.m?js$/.test(entry.name)) continue;
    execFileSync(process.execPath, ["--check", join(root, directory, entry.name)], { stdio: "inherit" });
    count++;
  }
}
console.log(`Manifest assets and ${count} JavaScript files validated.`);
