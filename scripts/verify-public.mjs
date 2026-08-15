import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const gitOutput = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { cwd: root, encoding: "utf8" });
const files = gitOutput.split("\0").filter(Boolean);
assert.ok(files.length > 0, "No public candidate files found.");

const forbiddenPaths = ["node_modules/", "data/", "work/", "outputs/", "audit/", "handoffs/", "indexes/", "context/"];
for (const file of files) {
  const portable = file.replaceAll("\\", "/");
  assert.equal(forbiddenPaths.some((prefix) => portable.startsWith(prefix)), false, `Ignored project data entered the public set: ${file}`);
}

const secretPatterns = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/u,
  /gh[pousr]_[A-Za-z0-9]{20,}/u,
  /AIza[0-9A-Za-z_-]{30,}/u,
  /ya29\.[0-9A-Za-z_-]{20,}/u,
  /"(?:accessToken|refreshToken|clientSecret|developerToken)"\s*:\s*"(?!synthetic)[^"$]{8,}"/u,
];
const machinePath = new RegExp(["C:", "Users", "ALIENWARE"].join("\\\\"), "iu");

for (const file of files) {
  const absolute = path.join(root, file);
  const buffer = readFileSync(absolute);
  if (buffer.includes(0)) continue;
  const text = buffer.toString("utf8");
  assert.equal(machinePath.test(text), false, `Machine-specific profile path found in ${file}`);
  for (const pattern of secretPatterns) assert.equal(pattern.test(text), false, `Secret-like value found in ${file}`);
  if (file.startsWith("src/") || file.startsWith("src\\")) {
    assert.equal(/googleAds:mutate|\/mutate\b/iu.test(text), false, `Mutation endpoint found in ${file}`);
  }
}

const npmCli = process.env.npm_execpath;
assert.ok(npmCli && path.isAbsolute(npmCli), "npm_execpath must identify the active npm CLI.");
const packOutput = execFileSync(process.execPath, [npmCli, "pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: root, encoding: "utf8" });
const pack = JSON.parse(packOutput);
assert.equal(pack.length, 1, "Expected exactly one npm package preview.");
const packageFiles = pack[0].files.map((item) => item.path);
for (const required of ["README.md", "LICENSE", "dist/cli.js", "skills/google-ads-guard/SKILL.md"]) {
  assert.ok(packageFiles.includes(required), `Package preview is missing ${required}`);
}
assert.equal(packageFiles.some((file) => file.startsWith("tests/") || file.startsWith("data/") || file.startsWith("work/")), false, "Private or test data entered the npm package.");

process.stdout.write(`${JSON.stringify({ ok: true, scannedFiles: files.length, packageFiles: packageFiles.length })}\n`);
