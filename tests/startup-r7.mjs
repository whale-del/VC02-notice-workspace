import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const projectRoot = path.resolve(import.meta.dirname, "..");
const artifactRoot = path.join(projectRoot, "test-results");
const outputPath = path.join(artifactRoot, "r7-startup-results.json");
const port = 4187;
const url = `http://127.0.0.1:${port}/app.html`;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function waitForStart(child, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error("等待本地服务启动超时")), timeoutMs);
    const onData = (chunk) => {
      output += chunk.toString("utf8");
      if (output.includes("[serve] 已启动")) {
        clearTimeout(timer);
        resolve(output);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`本地服务提前退出，状态 ${code}：${output.trim()}`));
    });
  });
}

await fs.mkdir(artifactRoot, { recursive: true });
const child = spawn(process.execPath, ["scripts/serve.mjs"], {
  cwd: projectRoot,
  env: { ...process.env, PORT: String(port) },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true
});
let assertionError = null;
let startupOutput = "";
let status = 0;
let containsMain = false;
let stopped = false;
let refusedAfterStop = false;

try {
  startupOutput = await waitForStart(child);
  const response = await fetch(url);
  status = response.status;
  const html = await response.text();
  containsMain = html.includes("通知公告工作台") && html.includes("摘要对照记录");
  assert(status === 200, `启动后返回状态 ${status}`);
  assert(containsMain, "启动后的页面缺少主入口或摘要对照区域");

  child.kill("SIGINT");
  await Promise.race([
    new Promise((resolve) => child.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 1500))
  ]);
  if (child.exitCode === null) child.kill();
  await new Promise((resolve) => setTimeout(resolve, 300));
  stopped = child.exitCode !== null || child.signalCode !== null;
  try {
    await fetch(url);
  } catch {
    refusedAfterStop = true;
  }
  assert(stopped, "停止命令后服务进程仍在运行");
  assert(refusedAfterStop, "停止后端口仍可访问");
} catch (error) {
  assertionError = error.message;
} finally {
  if (child.exitCode === null) child.kill();
  const summary = {
    testedAt: new Date().toISOString(),
    command: `PORT=${port} node scripts/serve.mjs`,
    url,
    status,
    containsMain,
    stopped,
    refusedAfterStop,
    startupOutput: startupOutput.trim(),
    assertionError
  };
  await fs.writeFile(outputPath, JSON.stringify(summary, null, 2), "utf8");
  console.log(`[startup] HTTP ${status}；页面关键内容=${containsMain}`);
  if (assertionError) console.log(`[startup][FAIL] ${assertionError}`);
  else console.log("[startup][PASS] 独立启动成功，停止后端口拒绝连接");
  if (assertionError) process.exitCode = 1;
}
