import { chromium } from "../scripts/playwright.mjs";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const host = "127.0.0.1";
const projectRoot = path.resolve(import.meta.dirname, "..");
const artifactRoot = path.join(projectRoot, "test-results");
const reportRoot = path.resolve(
  projectRoot,
  "..",
  "..",
  "outputs",
  "氛围报告06-过程约束与质量门禁"
);
const imageRoot = path.join(reportRoot, "images");
const profileRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vc02-r6-capture-"));

const mimeTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"]
]);

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function staticServer() {
  return http.createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url, `http://${host}`);
      const pathname = decodeURIComponent(requestUrl.pathname);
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

function selectedLines(text, patterns) {
  return text
    .split(/\r?\n/)
    .filter((line) => patterns.some((pattern) => pattern.test(line)))
    .join("\n");
}

const baseStyles = `
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #edf1f4;
    color: #17232e;
    font-family: "Microsoft YaHei UI", "Microsoft YaHei", sans-serif;
  }
  .board { width: 1440px; padding: 52px 58px 60px; }
  .eyebrow { margin-bottom: 11px; color: #236b5f; font-size: 15px; font-weight: 700; letter-spacing: 0; }
  h1 { margin: 0; font-size: 36px; line-height: 1.3; letter-spacing: 0; }
  .lead { margin: 12px 0 30px; color: #586976; font-size: 17px; line-height: 1.65; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px; }
  .card { overflow: hidden; padding: 24px; background: #fff; border: 1px solid #d4dde3; border-radius: 8px; }
  .card h2 { margin: 0 0 15px; font-size: 21px; letter-spacing: 0; }
  .status { display: inline-block; padding: 5px 10px; border-radius: 5px; font-size: 13px; font-weight: 700; }
  .pass { color: #17644c; background: #e6f4ed; }
  .fail { color: #9d3030; background: #fbeaea; }
  pre {
    min-height: 204px;
    margin: 17px 0 0;
    padding: 17px;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    color: #24333f;
    background: #f4f7f8;
    border: 1px solid #e1e7ea;
    border-radius: 6px;
    font: 13px/1.65 "Cascadia Mono", Consolas, monospace;
  }
  .meta { margin: 24px 0 0; color: #74818a; font-size: 13px; }
`;

async function shotHtml(context, html, fileName) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.setContent(html, { waitUntil: "load" });
  await page.locator(".board").screenshot({ path: path.join(imageRoot, fileName) });
  await page.close();
}

async function renderHarnessEvidence(context, denyText, passText) {
  await shotHtml(context, `<!doctype html>
    <html lang="zh-CN">
    <head><meta charset="utf-8"><style>${baseStyles}</style></head>
    <body><main class="board">
      <div class="eyebrow">VC02 · 提交前 Harness</div>
      <h1>同一道提交前检查：先拦下临时产物，再放行允许文件</h1>
      <p class="lead">下面两段来自本机提交钩子的实际终端输出，没有修改失败原因，也没有绕过非 0 退出状态。</p>
      <div class="grid">
        <article class="card">
          <h2>违规暂存：拦截</h2>
          <span class="status fail">退出状态 1</span>
          <pre>${escapeHtml(denyText.trim())}</pre>
        </article>
        <article class="card">
          <h2>正常暂存：放行</h2>
          <span class="status pass">检查通过</span>
          <pre>${escapeHtml(passText.trim())}</pre>
        </article>
      </div>
      <p class="meta">检查入口：scripts/harness-check.mjs --staged · 钩子：.githooks/pre-commit</p>
    </main></body></html>`, "VC02_R6_提交钩子拦截与放行.png");
}

async function renderGateEvidence(context, redText, greenText) {
  await shotHtml(context, `<!doctype html>
    <html lang="zh-CN">
    <head><meta charset="utf-8"><style>${baseStyles}</style></head>
    <body><main class="board">
      <div class="eyebrow">VC02 · 一条命令运行完整质量门禁</div>
      <h1>先故意改错错误码看到红灯，恢复后五项检查一次通过</h1>
      <p class="lead">失败由 R6 冒烟指出“同名通知错误码不符合约定”；恢复约定后，原有检查项和断言均保留。</p>
      <div class="grid">
        <article class="card">
          <h2>红灯停在 3/5</h2>
          <span class="status fail">质量门禁失败</span>
          <pre>${escapeHtml(redText.trim())}</pre>
        </article>
        <article class="card">
          <h2>恢复后完整通过</h2>
          <span class="status pass">5/5 通过</span>
          <pre>${escapeHtml(greenText.trim())}</pre>
        </article>
      </div>
      <p class="meta">运行命令：node scripts/quality-gate.mjs · 失败和通过均返回可复核的终端输出</p>
    </main></body></html>`, "VC02_R6_质量门禁红绿记录.png");
}

await fs.mkdir(imageRoot, { recursive: true });

const server = staticServer();
let context;

try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, host, resolve);
  });
  const { port } = server.address();
  const baseUrl = `http://${host}:${port}/app.html`;

  context = await chromium.launchPersistentContext(profileRoot, {
    headless: true,
    executablePath: edgePath,
    viewport: { width: 1440, height: 1100 },
    locale: "zh-CN"
  });

  const denyText = await fs.readFile(path.join(artifactRoot, "r6-hook-deny-output.txt"), "utf8");
  const passText = await fs.readFile(path.join(artifactRoot, "r6-hook-pass-output.txt"), "utf8");
  await renderHarnessEvidence(context, denyText, passText);

  const gateRed = await fs.readFile(path.join(artifactRoot, "r6-gate-red-output.txt"), "utf8");
  const gateGreen = await fs.readFile(path.join(artifactRoot, "r6-gate-green-output.txt"), "utf8");
  const redSummary = selectedLines(gateRed, [
    /^\[gate\] 1\/5/,
    /^\[gate\] 3\/5/,
    /^\[smoke-r6\]/,
    /^\[gate\]\[FAIL\]/
  ]);
  const greenSummary = selectedLines(gateGreen, [
    /^\[harness\]\[PASS\]/,
    /^\[gate\] [1-5]\/5/,
    /^\[smoke-r6\]/,
    /^\[contract\]/,
    /^\[assistant-contract\]/,
    /^\[gate\]\[PASS\]/
  ]);
  await renderGateEvidence(context, redSummary, greenSummary);

  const page = context.pages()[0] ?? await context.newPage();
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });

  await page.fill("#title", "第六次冒烟测试通知");
  await page.fill("#content", "这是第六条主路径通知，用于检查发布、同名拦截和助手请求编号。");
  await page.selectOption("#publisher", { label: "科研处·管理员" });
  await page.selectOption("#category", { label: "科研" });
  await page.fill("#summary", "检查同名通知被拒绝，并确认助手结果中出现稳定请求编号。");
  await page.click("#publish-button");
  await page.waitForSelector("#form-feedback.visible.success");
  await page.click("#publish-button");
  await page.waitForSelector("#form-feedback.visible.error");
  const apiDetails = page.locator(".api-output");
  if (!(await apiDetails.evaluate((element) => element.open))) {
    await apiDetails.locator("summary").click();
  }
  await page.locator(".publish-panel").screenshot({
    path: path.join(imageRoot, "VC02_R6_同名通知失败.png")
  });

  await page.fill("#assistant-question", "人工智能讲座在哪里举行？");
  await page.click("#assistant-form button[type='submit']");
  await page.waitForFunction(() => {
    return /R-\d{8}-\d{3}/.test(document.querySelector("#assistant-result")?.textContent ?? "");
  });
  await page.locator(".lower-panel").last().screenshot({
    path: path.join(imageRoot, "VC02_R6_助手请求追踪.png")
  });

  console.log(JSON.stringify({
    reportRoot,
    images: [
      "VC02_R6_提交钩子拦截与放行.png",
      "VC02_R6_质量门禁红绿记录.png",
      "VC02_R6_同名通知失败.png",
      "VC02_R6_助手请求追踪.png"
    ].map((name) => path.join(imageRoot, name))
  }, null, 2));
} finally {
  if (context) await context.close();
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(profileRoot, { recursive: true, force: true });
}
