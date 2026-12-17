import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const value = (key) => {
  const index = args.indexOf(key);
  return index >= 0 ? args[index + 1] : undefined;
};
const required = [
  "--installation-id",
  "--schema-version",
  "--app-version",
  "--backup-id",
  "--window-id",
  "--window-started-at",
  "--window-ends-at",
  "--artifact-root",
];
for (const key of required) {
  const supplied = value(key);
  if (supplied === undefined || supplied.length === 0 || supplied.startsWith("--")) {
    throw new Error(`${key} is required`);
  }
}

const repoRoot = resolve(process.env.KASIR_REPO_ROOT ?? process.cwd());
const drillRunner = join(repoRoot, "scripts", "drill", "run-drills.ts");
if (!existsSync(drillRunner)) throw new Error(`missing drill runner: ${drillRunner}`);
const artifactRoot = resolve(value("--artifact-root"));
mkdirSync(artifactRoot, { recursive: true });

const bindingArgs = [
  "--migration-installation-id", value("--installation-id"),
  "--migration-schema-version", value("--schema-version"),
  "--migration-app-version", value("--app-version"),
  "--migration-backup-id", value("--backup-id"),
  "--execution-window-id", value("--window-id"),
  "--execution-window-started-at", value("--window-started-at"),
  "--execution-window-ended-at", value("--window-ends-at"),
];

for (const drill of ["restore", "power-loss", "continuity", "rollback"]) {
  const artifact = join(artifactRoot, `${drill}.evidence.json`);
  const workDir = join(artifactRoot, `work-${drill}`);
  const result = spawnSync(process.execPath, [
    drillRunner,
    "--drill", drill,
    "--work-dir", workDir,
    "--artifact", artifact,
    ...bindingArgs,
  ], { cwd: repoRoot, encoding: "utf8", timeout: 15 * 60_000 });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.stderr.write(`DRILL ${drill} FAILED status=${result.status} error=${result.error ? String(result.error) : ""}
STDOUT:
${result.stdout ?? ""}
STDERR:
${result.stderr ?? ""}
`);
    process.exit(result.status ?? 1);
  }
  if (!existsSync(artifact)) throw new Error(`${drill} drill did not produce ${artifact}`);
}

console.log(JSON.stringify({ status: "pass", artifactRoot }, null, 2));
