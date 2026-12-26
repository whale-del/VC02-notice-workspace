import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const projectRoot = path.resolve(import.meta.dirname, "..");
const stagedOnly = process.argv.includes("--staged");
const exactAllowed = new Set([
  ".gitignore",
  "AGENTS.md",
  "CONTEXT.md",
  "README.md",
  "app.html"
]);
const allowedPrefixes = [
  ".githooks/",
  "docs/",
  "scripts/",
  "tests/",
  "tools/"
];
const dependencyFiles = new Set([
  "package.json",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock"
]);
const textExtensions = new Set([
  ".gitignore",
  ".html",
  ".js",
  ".json",
  ".md",
  ".mjs",
  ".sh",
  ".txt",
  ".yaml",
  ".yml"
]);
const secretPatterns = [
  { label: "私钥内容", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: "AWS 访问键", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: "本机用户绝对路径", pattern: /\b[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s]+/i },
  {
    label: "疑似密钥赋值",
    pattern: /\b(?:api[_-]?key|secret|access[_-]?token|password)\b\s*[:=]\s*["'][^"'\s]{8,}["']/i
  },
  { label: "疑似手机号", pattern: /(?<!\d)1[3-9]\d{9}(?!\d)/ },
  { label: "疑似身份证号", pattern: /(?<!\d)\d{17}[\dXx](?!\d)/ }
];

function git(args, encoding = "utf8") {
  return execFileSync(
    "git",
    ["-c", `safe.directory=${projectRoot}`, ...args],
    { cwd: projectRoot, encoding }
  );
}

function normalize(file) {
  return file.replaceAll("\\", "/");
}

function changedFiles() {
  if (stagedOnly) {
    return git(["diff", "--cached", "--name-only", "--diff-filter=ACMRTUB"])
      .split(/\r?\n/)
      .filter(Boolean)
      .map(normalize);
  }

  const tracked = git(["ls-files"]).split(/\r?\n/).filter(Boolean);
  const untracked = git(["ls-files", "--others", "--exclude-standard"])
    .split(/\r?\n/)
    .filter(Boolean);
  return [...new Set([...tracked, ...untracked].map(normalize))].sort();
}

function isAllowed(file) {
  if (exactAllowed.has(file)) return true;
  if (file === ".env.example") return true;
  return allowedPrefixes.some((prefix) => file.startsWith(prefix));
}

function readContent(file) {
  if (stagedOnly) {
    return git(["show", `:${file}`]);
  }
  return fs.readFileSync(path.join(projectRoot, file), "utf8");
}

function ruleForbiddenPath(file) {
  return /(^|\/)(?:\.env(?:\.|$)|node_modules\/|test-results\/|outputs\/|\.git\/)/i.test(file);
}

const files = changedFiles();
const failures = [];

for (const file of files) {
  if (ruleForbiddenPath(file)) {
    failures.push(`${file}: 命中禁止提交的路径规则`);
    continue;
  }
  if (!isAllowed(file)) {
    failures.push(`${file}: 不在允许修改的目录或文件清单中`);
  }
}

const dependencyChanges = files.filter((file) => dependencyFiles.has(file));
if (dependencyChanges.length && !files.includes("docs/dependencies.md")) {
  failures.push(`${dependencyChanges.join("、")}: 变更依赖清单时必须同时更新 docs/dependencies.md`);
}

if (stagedOnly && files.includes("docs/api.md")) {
  const companions = ["app.html", "tests/contract-publish.mjs"];
  const missing = companions.filter((file) => !files.includes(file));
  if (missing.length) {
    failures.push(`docs/api.md: 核心接口约定修改缺少同提交更新 ${missing.join("、")}`);
  }
}

for (const file of files) {
  if (failures.some((failure) => failure.startsWith(`${file}:`))) continue;
  const extension = path.extname(file) || (file === ".gitignore" ? ".gitignore" : "");
  if (!textExtensions.has(extension)) continue;

  let content;
  try {
    content = readContent(file);
  } catch (error) {
    failures.push(`${file}: 无法读取待检查内容（${error.message}）`);
    continue;
  }
  for (const rule of secretPatterns) {
    if (rule.pattern.test(content)) {
      failures.push(`${file}: 命中${rule.label}规则`);
    }
  }
}

if (failures.length) {
  console.error(`[harness][FAIL] 检查 ${files.length} 个文件，发现 ${failures.length} 项问题`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

const scope = stagedOnly ? "暂存区" : "全仓库";
console.log(`[harness][PASS] ${scope} ${files.length} 个文件符合路径、依赖和敏感信息规则`);
