import { chromium } from "../scripts/playwright.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const baseUrl = "http://127.0.0.1:4173/app.html";
const projectRoot = path.resolve(import.meta.dirname, "..");
const artifactRoot = path.join(projectRoot, "test-results");
const outputPath = path.join(artifactRoot, "r6-smoke-results.json");
const profileRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vc02-r6-smoke-"));

const rows = [];
let assertionError = null;
let context;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

await fs.mkdir(artifactRoot, { recursive: true });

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

  const title = "第六次冒烟测试通知";
  await page.fill("#title", title);
  await page.fill("#content", "这是第六条主路径通知，用于检查发布、同名拦截和助手请求编号。");
  await page.selectOption("#publisher", { label: "科研处·管理员" });
  await page.selectOption("#category", { label: "科研" });
  await page.fill("#summary", "检查同名通知被拒绝，并确认助手结果中出现稳定请求编号。");
  await page.click("#publish-button");
  await page.waitForSelector("#form-feedback.visible.success");

  const countAfterSuccess = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.notices.v1")).length;
  });
  rows.push({
    id: 1,
    path: "主路径",
    expected: "发布成功，页面显示新通知编号",
    actual: await page.textContent("#form-feedback"),
    passed: true
  });

  await page.click("#publish-button");
  await page.waitForSelector("#form-feedback.visible.error");
  const duplicateText = await page.textContent("#form-feedback");
  const duplicateResult = JSON.parse(await page.textContent("#api-output"));
  const countAfterDuplicate = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.notices.v1")).length;
  });
  assert(duplicateResult.error.code === "DUPLICATE_NOTICE", "同名通知错误码不符合约定");
  assert(duplicateText === "已存在同名通知，请补充日期或修改标题", "同名通知页面提示不正确");
  assert(countAfterDuplicate === countAfterSuccess, "同名通知失败仍写入了列表");
  rows.push({
    id: 2,
    path: "失败路径",
    expected: "同名通知返回 DUPLICATE_NOTICE，提示清楚且列表数量不变",
    actual: `${duplicateResult.error.code}；${duplicateText}；通知数 ${countAfterDuplicate}`,
    passed: true
  });

  await page.fill("#assistant-question", "人工智能讲座在哪里举行？");
  await page.click("#assistant-form button[type='submit']");
  const assistantResult = await page.textContent("#assistant-result");
  const assistantRecord = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.assistant.v1")).at(-1);
  });
  assert(/^R-\d{8}-\d{3}$/.test(assistantRecord.requestId), "助手记录缺少合法请求编号");
  assert(Number.isInteger(assistantRecord.elapsedMs), "助手记录缺少整数耗时");
  assert(assistantResult.includes(assistantRecord.requestId), "页面没有显示助手请求编号");
  assert(assistantResult.includes("N-20261103-002"), "助手结果缺少通知依据");
  rows.push({
    id: 3,
    path: "可追踪结果",
    expected: "助手结果显示请求编号、耗时和通知依据",
    actual: `${assistantRecord.requestId}；${assistantRecord.elapsedMs} ms；N-20261103-002`,
    passed: true
  });
} catch (error) {
  assertionError = error.message;
} finally {
  const summary = {
    testedAt: new Date().toISOString(),
    total: rows.length,
    passed: rows.filter((row) => row.passed).length,
    failed: assertionError ? 1 : 0,
    assertionError,
    rows
  };
  await fs.writeFile(outputPath, JSON.stringify(summary, null, 2), "utf8");
  console.log(`[smoke-r6] ${summary.passed}/${summary.total} passed`);
  if (assertionError) console.log(`[smoke-r6][FAIL] ${assertionError}`);
  else console.log("[smoke-r6][PASS] 发布、同名拦截和助手结果均符合约定");
  if (context) await context.close();
  await fs.rm(profileRoot, { recursive: true, force: true });
  if (assertionError) throw new Error(assertionError);
}
