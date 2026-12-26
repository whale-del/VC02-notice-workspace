import { execFileSync } from "node:child_process";
import path from "node:path";

const projectRoot = path.resolve(import.meta.dirname, "..");

execFileSync(
  "git",
  ["-c", `safe.directory=${projectRoot}`, "config", "--local", "core.hooksPath", ".githooks"],
  { cwd: projectRoot, stdio: "inherit" }
);

console.log("[hooks] 已启用 .githooks/pre-commit");
