import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TESTS = path.join(ROOT, "tests");
const files = readdirSync(TESTS, { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".test.mjs"))
  .map((entry) => path.join(TESTS, entry.name))
  .sort();

if (files.length === 0) {
  process.stderr.write("No test files found.\n");
  process.exitCode = 1;
} else {
  const result = spawnSync(process.execPath, ["--test", ...files], {
    cwd: ROOT,
    stdio: "inherit",
    windowsHide: true,
    shell: false
  });

  if (result.error) {
    process.stderr.write(`Failed to start the Node test runner: ${result.error.message}\n`);
    process.exitCode = 1;
  } else {
    process.exitCode = result.status ?? 1;
  }
}
