import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";

const projectRoot = path.resolve(import.meta.dirname, "..");
const nodeExecutable = process.execPath;
const port = 4173;
const host = "127.0.0.1";

const mimeTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"]
]);

async function run(command, args, label) {
  console.log(`\n[gate] ${label}`);
  const exitCode = await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: projectRoot,
      stdio: "inherit",
      windowsHide: true
    });
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
  if (exitCode !== 0) {
    throw new Error(`${label}失败，退出状态 ${exitCode}`);
  }
}

async function javascriptFiles() {
  const roots = ["scripts", "tests", "tools"];
  const rows = [];
  for (const root of roots) {
    const files = await fs.readdir(path.join(projectRoot, root), { withFileTypes: true });
    for (const file of files) {
      if (file.isFile() && /\.(?:mjs|js)$/.test(file.name)) {
        rows.push(path.join(root, file.name));
      }
    }
  }
  return rows.sort();
}

function staticServer() {
  return http.createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, `http://${host}:${port}`).pathname);
      const relativePath = pathname === "/" ? "app.html" : pathname.replace(/^\/+/, "");
      const absolutePath = path.resolve(projectRoot, relativePath);
      if (!absolutePath.startsWith(`${projectRoot}${path.sep}`)) {
        response.writeHead(403).end("Forbidden");
        return;
      }
      const body = await fs.readFile(absolutePath);
      response.writeHead(200, {
        "Content-Type": mimeTypes.get(path.extname(absolutePath)) ?? "application/octet-stream"
      });
      response.end(body);
    } catch {
      response.writeHead(404).end("Not Found");
    }
  });
}

const server = staticServer();

try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });

  await run(nodeExecutable, ["scripts/harness-check.mjs"], "1/6 路径、依赖与敏感信息扫描");

  const scripts = await javascriptFiles();
  for (const script of scripts) {
    await run(nodeExecutable, ["--check", script], `2/6 语法检查 ${script}`);
  }

  await run(nodeExecutable, ["tests/smoke-r6.mjs"], "3/6 R6 业务冒烟");
  await run(nodeExecutable, ["tests/regression-r7.mjs"], "4/6 R7 主路径回归");
  await run(nodeExecutable, ["tests/contract-publish.mjs"], "5/6 发布接口契约");
  await run(nodeExecutable, ["tests/contract-assistant.mjs"], "6/6 助手记录契约");

  console.log("\n[gate][PASS] 6 项检查全部通过");
} catch (error) {
  console.error(`\n[gate][FAIL] ${error.message}`);
  process.exitCode = 1;
} finally {
  await new Promise((resolve) => server.close(resolve));
}
