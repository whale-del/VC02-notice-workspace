import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const projectRoot = path.resolve(import.meta.dirname, "..");
const outputPath = path.resolve(
  projectRoot,
  process.argv[2] || "VC02_notice_workspace_source.zip"
);
const limitBytes = 10 * 1024 * 1024;

function git(args) {
  return execFileSync(
    "git",
    ["-c", `safe.directory=${projectRoot}`, ...args],
    { cwd: projectRoot }
  );
}

await fs.mkdir(path.dirname(outputPath), { recursive: true });
const trackedFiles = git(["ls-files", "-z"])
  .toString("utf8")
  .split("\0")
  .filter(Boolean);

git([
  "archive",
  "--format=zip",
  `--output=${outputPath}`,
  "--prefix=VC02_notice_workspace/",
  "HEAD"
]);

const stat = await fs.stat(outputPath);
const sizeText = `${(stat.size / 1024).toFixed(1)} KB`;
console.log(`[package] 打包 ${trackedFiles.length} 个 Git 跟踪文件`);
console.log(`[package] 输出：${path.basename(outputPath)}（${sizeText}）`);
if (stat.size > limitBytes) {
  console.error("[package][FAIL] 源码包超过 10 MB");
  process.exit(1);
}
console.log("[package][PASS] 源码包仅含 Git 跟踪文件，且小于 10 MB");
