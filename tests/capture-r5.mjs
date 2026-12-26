import { chromium } from "../scripts/playwright.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const baseUrl = "http://127.0.0.1:4173/app.html";
const projectRoot = path.resolve(import.meta.dirname, "..");
const artifactRoot = path.join(projectRoot, "test-results");
const reportRoot = path.resolve(
  projectRoot,
  "..",
  "..",
  "outputs",
  "氛围报告05-测试与外部能力"
);
const imageRoot = path.join(reportRoot, "images");
const profileRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vc02-r5-capture-"));

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderAnswer(value) {
  return escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

function formatTime(value) {
  if (!value) return "未记录";
  return new Date(value).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour12: false
  });
}

async function readJson(fileName) {
  return JSON.parse(await fs.readFile(path.join(artifactRoot, fileName), "utf8"));
}

const baseStyles = `
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #eef2f5;
    color: #18242f;
    font-family: "Microsoft YaHei UI", "Microsoft YaHei", sans-serif;
  }
  .board { width: 1440px; padding: 54px 58px 62px; }
  .eyebrow { color: #287060; font-size: 15px; font-weight: 700; letter-spacing: 0; margin-bottom: 12px; }
  h1 { margin: 0; font-size: 38px; line-height: 1.25; letter-spacing: 0; }
  .lead { margin: 12px 0 34px; color: #586976; font-size: 18px; line-height: 1.65; }
  .meta { color: #73818a; font-size: 13px; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 22px; }
  .card { background: #fff; border: 1px solid #d8e0e5; border-radius: 8px; padding: 24px; }
  .card h2 { margin: 0 0 18px; font-size: 21px; letter-spacing: 0; }
  .status { display: inline-block; padding: 5px 10px; border-radius: 5px; font-size: 13px; font-weight: 700; }
  .success { background: #e6f4ed; color: #17644c; }
  .rejected { background: #fcecec; color: #a83333; }
  .row { display: grid; grid-template-columns: 96px 1fr; gap: 14px; padding: 11px 0; border-top: 1px solid #edf1f3; font-size: 15px; line-height: 1.55; }
  .row:first-of-type { border-top: 0; }
  .label { color: #77858e; }
  code, pre { font-family: "Cascadia Mono", Consolas, monospace; }
  pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; line-height: 1.65; }
`;

async function shotHtml(context, html, fileName) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.setContent(html, { waitUntil: "load" });
  await page.screenshot({
    path: path.join(imageRoot, fileName),
    fullPage: true
  });
  await page.close();
}

async function renderToolRecords(context, records) {
  const cards = records.map((record, index) => {
    const success = record.result === "success";
    const output = success
      ? `${record.output.data.answer}\n依据 ${record.output.data.evidenceIds.join("、")}`
      : `提示：${record.message}\n记录原因：${record.reason}`;
    return `
      <article class="card">
        <h2>${index + 1}. ${escapeHtml(record.tool)}</h2>
        <span class="status ${success ? "success" : "rejected"}">${success ? "允许并成功" : "越界已拒绝"}</span>
        <div style="margin-top:18px">
          <div class="row"><span class="label">时间</span><span>${escapeHtml(formatTime(record.time))}</span></div>
          <div class="row"><span class="label">参数摘要</span><span>${escapeHtml(record.parameters.summary)}</span></div>
          <div class="row"><span class="label">结果</span><pre>${escapeHtml(output)}</pre></div>
        </div>
      </article>
    `;
  }).join("");

  await shotHtml(context, `<!doctype html>
    <html lang="zh-CN">
    <head><meta charset="utf-8"><style>${baseStyles}</style></head>
    <body><main class="board">
      <div class="eyebrow">VC02 · 外部工具调用复核</div>
      <h1>允许查询返回通知依据，越权请求在入口处停止</h1>
      <p class="lead">以下内容直接读取本轮 JSONL 调用记录的“时间、工具、参数摘要、结果、原因”，没有补写未发生的结果。</p>
      <div class="grid">${cards}</div>
      <p class="meta" style="margin-top:26px">记录文件：test-results/r5-tool-calls.jsonl（忽略目录）</p>
    </main></body></html>`, "VC02_R5_工具调用记录.png");
}

async function renderTestEvidence(context, smokeRed, smokeGreen, contractRed, contractGreen) {
  const cards = [
    {
      title: "冒烟 · 红灯",
      status: "失败",
      tone: "rejected",
      lines: [
        `通过 ${smokeRed.passed}/${smokeRed.total}`,
        smokeRed.assertionError
      ]
    },
    {
      title: "冒烟 · 绿灯",
      status: "通过",
      tone: "success",
      lines: [
        `通过 ${smokeGreen.passed}/${smokeGreen.total}`,
        "主路径、空正文失败路径、121 字拒绝均通过"
      ]
    },
    {
      title: "契约 · 红灯",
      status: "失败",
      tone: "rejected",
      lines: [
        `通过 ${contractRed.passed}/${contractRed.total}`,
        contractRed.assertionError
      ]
    },
    {
      title: "契约 · 绿灯",
      status: "通过",
      tone: "success",
      lines: [
        `通过 ${contractGreen.passed}/${contractGreen.total}`,
        "成功字段、类型和三类失败均符合 docs/api.md"
      ]
    }
  ].map((item) => `
    <article class="card">
      <h2>${escapeHtml(item.title)}</h2>
      <span class="status ${item.tone}">${escapeHtml(item.status)}</span>
      <pre style="margin-top:18px">${escapeHtml(item.lines.join("\n"))}</pre>
    </article>
  `).join("");

  await shotHtml(context, `<!doctype html>
    <html lang="zh-CN">
    <head><meta charset="utf-8"><style>${baseStyles}</style></head>
    <body><main class="board">
      <div class="eyebrow">VC02 · 冒烟与契约测试</div>
      <h1>先故意改错，再恢复约定字段与错误码</h1>
      <p class="lead">红灯分别来自 CONTENT_MISSING 和缺少 id；恢复后原测试不改题、不放松断言，重新运行得到绿灯。</p>
      <div class="grid">${cards}</div>
      <p class="meta" style="margin-top:26px">结果文件：test-results/r5-{smoke,contract}-{red,green}.json（忽略目录）</p>
    </main></body></html>`, "VC02_R5_红绿测试.png");
}

async function renderContextAnswer(context, answer) {
  await shotHtml(context, `<!doctype html>
    <html lang="zh-CN">
    <head><meta charset="utf-8"><style>${baseStyles}</style></head>
    <body><main class="board" style="width:1280px">
      <div class="eyebrow">VC02 · 项目上下文独立复核</div>
      <h1>新会话只看项目上下文，能否说清当前阶段</h1>
      <p class="lead">检查方式：新开隔离会话，仅提供 CONTEXT.md 内容，禁止读取其他文件和调用工具；问题为“项目做到了哪一步？”</p>
      <article class="card" style="padding:30px">
        <span class="status success">依据文档作答</span>
        <div style="margin-top:20px;font-size:18px;line-height:1.85;white-space:pre-wrap">${renderAnswer(answer)}</div>
      </article>
      <p class="meta" style="margin-top:26px">文档更新日期：2026-11-27</p>
    </main></body></html>`, "VC02_R5_环境上下文复核.png");
}

await fs.mkdir(imageRoot, { recursive: true });

let context;
try {
  context = await chromium.launchPersistentContext(profileRoot, {
    headless: true,
    executablePath: edgePath,
    viewport: { width: 1440, height: 1000 },
    locale: "zh-CN"
  });

  const page = context.pages()[0] ?? await context.newPage();
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.fill("#assistant-question", "人工智能讲座在哪里举行？");
  await page.click("#assistant-form button[type='submit']");
  await page.waitForFunction(() => {
    return document.querySelector("#assistant-result")?.textContent.includes("N-20261103-002");
  });
  await page.locator(".lower-grid").screenshot({
    path: path.join(imageRoot, "VC02_R5_工具成功_通知依据.png")
  });

  const recordsText = await fs.readFile(
    path.join(artifactRoot, "r5-tool-calls.jsonl"),
    "utf8"
  );
  const records = recordsText.trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
  await renderToolRecords(context, records.slice(-2));

  const smokeRed = await readJson("r5-smoke-red.json");
  const smokeGreen = await readJson("r5-smoke-green.json");
  const contractRed = await readJson("r5-contract-red.json");
  const contractGreen = await readJson("r5-contract-green.json");
  await renderTestEvidence(context, smokeRed, smokeGreen, contractRed, contractGreen);

  const contextAnswer = await fs.readFile(
    path.join(artifactRoot, "r5-context-answer.txt"),
    "utf8"
  );
  await renderContextAnswer(context, contextAnswer.trim());

  console.log(JSON.stringify({
    images: [
      "VC02_R5_工具成功_通知依据.png",
      "VC02_R5_工具调用记录.png",
      "VC02_R5_红绿测试.png",
      "VC02_R5_环境上下文复核.png"
    ].map((name) => path.join(imageRoot, name))
  }, null, 2));
} finally {
  if (context) await context.close();
  await fs.rm(profileRoot, { recursive: true, force: true });
}
