/**
 * Run multiple commands in parallel and fail if any command fails.
 *
 * Usage:
 *   node scripts/run-parallel.cjs "cmd1,cmd2,cmd3"
 *
 * Commands are comma-separated. Each command runs in its own child process
 * with stdio inherited so output appears in order. The script exits 0 only
 * if every command exits 0.
 */

const { spawnSync } = require("child_process");

const raw = process.argv[2];
if (!raw) {
  console.error("Usage: run-parallel.cjs <comma-separated-commands>");
  process.exit(1);
}

const commands = raw.split(",").map((s) => s.trim()).filter(Boolean);
if (!commands.length) {
  process.exit(0);
}

const results = commands.map((cmd) =>
  spawnSync(cmd, { stdio: "inherit", shell: true }),
);

const failed = results.filter((r) => r.status !== 0);
if (failed.length > 0) {
  console.error(`\n[run-parallel] ${failed.length}/${commands.length} command(s) failed`);
  process.exit(1);
}
