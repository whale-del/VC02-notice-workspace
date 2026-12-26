import { chromium } from "../scripts/playwright.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const baseUrl = "http://127.0.0.1:4173/app.html";
const projectRoot = path.resolve(import.meta.dirname, "..");
const artifactRoot = path.join(projectRoot, "test-results");
const outputPath = path.join(artifactRoot, "r5-smoke-results.json");
const profileRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vc02-r5-smoke-"));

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

  const title = "第五次冒烟测试通知";
  await page.fill("#title", title);
  await page.fill("#content", "这是第五次小报告的主路径通知正文，包含时间、地点和办理方式。");
  await page.selectOption("#publisher", { label: "教务处·管理员" });
  await page.selectOption("#category", { label: "教务" });
  await page.fill("#summary", "用于确认发布接口可以生成编号，并把通知写入本地列表。");
  await page.click("#publish-button");
  await page.waitForSelector("#form-feedback.visible.success");

  const published = await page.evaluate((noticeTitle) => {
    return JSON.parse(localStorage.getItem("vc02.notices.v1"))
      .find((notice) => notice.title === noticeTitle);
  }, title);
  assert(published?.id?.startsWith("N-"), "主路径没有生成通知编号");
  rows.push({
    id: 1,
    path: "主路径",
    checks: "发布后返回成功、生成通知编号并写入 vc02.notices.v1",
    actual: `${await page.textContent("#form-feedback")}；编号 ${published.id}`,
    passed: true
  });

  const countBeforeFailure = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.notices.v1")).length;
  });
  await page.fill("#title", "第五次失败路径");
  await page.fill("#content", "");
  await page.fill("#summary", "保留其他字段，只清空正文，检查是否拒绝写入。");
  await page.click("#publish-button");
  await page.waitForSelector("#form-feedback.visible.error");

  const failureText = await page.textContent("#form-feedback");
  const failure = JSON.parse(await page.textContent("#api-output"));
  const countAfterFailure = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.notices.v1")).length;
  });
  assert(
    failure.error.code === "CONTENT_REQUIRED",
    `空正文错误码不符合约定：${failure.error.code}`
  );
  assert(failure.error.message === failureText, "页面提示与接口 message 不一致");
  assert(countAfterFailure === countBeforeFailure, "失败路径仍然写入了通知");
  rows.push({
    id: 2,
    path: "失败路径",
    checks: "空正文返回 CONTENT_REQUIRED，显示约定提示且不写入通知",
    actual: `${failure.error.code}；${failureText}；通知数 ${countAfterFailure}`,
    passed: true
  });

  const assistantCountBefore = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.assistant.v1")).length;
  });
  await page.fill("#assistant-question", "问".repeat(121));
  await page.click("#assistant-form button[type='submit']");
  const longQuestionText = (await page.textContent("#assistant-result")).trim();
  const assistantCountAfter = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.assistant.v1")).length;
  });
  assert(longQuestionText.includes("问题过长"), "121 字问题没有显示“问题过长”");
  assert(
    longQuestionText.includes("问题不能超过 120 个字"),
    "121 字问题的提示不符合数据规则"
  );
  assert(assistantCountAfter === assistantCountBefore, "超长问题仍然写入了助手记录");
  rows.push({
    id: 3,
    path: "字段规则",
    checks: "121 字问题被拒绝，显示固定提示且不新增助手记录",
    actual: `${longQuestionText.replace(/\s+/g, " ")}；记录数 ${assistantCountAfter}`,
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
  console.log(`[smoke] ${summary.passed}/${summary.total} passed`);
  if (assertionError) console.log(`[smoke][FAIL] ${assertionError}`);
  else console.log("[smoke][PASS] 主路径与失败路径均符合约定");
  if (context) await context.close();
  await fs.rm(profileRoot, { recursive: true, force: true });
  if (assertionError) throw new Error(assertionError);
}
