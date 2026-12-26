import { chromium } from "../scripts/playwright.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const baseUrl = "http://127.0.0.1:4173/app.html";
const projectRoot = path.resolve(import.meta.dirname, "..");
const artifactRoot = path.join(projectRoot, "test-results");
const outputPath = path.join(artifactRoot, "r6-assistant-contract-results.json");
const profileRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vc02-r6-assistant-contract-"));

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
    viewport: { width: 1280, height: 900 },
    locale: "zh-CN"
  });
  const page = context.pages()[0] ?? await context.newPage();
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });

  const answered = await page.evaluate(() => {
    return window.VC02_API.askAssistant("人工智能讲座在哪里举行？");
  });
  assert(answered.ok === true, "可回答问题没有返回 ok=true");
  assert(answered.error === null, "可回答问题没有返回 error=null");
  assert(answered.data.status === "answered", "可回答问题状态不是 answered");
  assert(answered.data.evidenceIds.includes("N-20261103-002"), "可回答问题依据编号不正确");
  assert(/^A-\d{8}-\d{3}$/.test(answered.data.id), "助手记录编号格式不符合约定");
  assert(/^R-\d{8}-\d{3}$/.test(answered.data.requestId), "请求编号格式不符合约定");
  assert(Number.isInteger(answered.data.elapsedMs), "elapsedMs 不是整数");
  assert(answered.data.elapsedMs >= 0, "elapsedMs 不是非负数");
  assert(!Number.isNaN(Date.parse(answered.data.createdAt)), "createdAt 不是合法时间");
  rows.push({
    case: "有依据",
    expected: "answered、依据 N-20261103-002、记录号与请求号格式正确",
    actual: `${answered.data.status}；${answered.data.evidenceIds.join("、")}；${answered.data.requestId}`,
    passed: true
  });

  const notRecorded = await page.evaluate(() => {
    return window.VC02_API.askAssistant("校车时刻表在哪里查看？");
  });
  assert(notRecorded.ok === true, "未收录回答没有返回 ok=true");
  assert(notRecorded.data.status === "not_recorded", "未收录状态不正确");
  assert(notRecorded.data.answer === "未收录", "未收录回答文字不正确");
  assert(notRecorded.data.evidenceIds.length === 0, "未收录仍返回了依据编号");
  assert(notRecorded.data.requestId !== answered.data.requestId, "两次调用复用了请求编号");
  rows.push({
    case: "未收录",
    expected: "not_recorded、answer=未收录、依据为空、请求编号唯一",
    actual: `${notRecorded.data.status}；${notRecorded.data.requestId}`,
    passed: true
  });

  const countBefore = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.assistant.v1")).length;
  });
  const tooLong = await page.evaluate(() => {
    return window.VC02_API.askAssistant("问".repeat(121));
  });
  const countAfter = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.assistant.v1")).length;
  });
  assert(tooLong.ok === false, "超长问题没有被拒绝");
  assert(tooLong.code === "QUESTION_TOO_LONG", "超长问题错误码不符合约定");
  assert(tooLong.field === "question", "超长问题失败字段不符合约定");
  assert(tooLong.message === "问题不能超过 120 个字", "超长问题提示不符合约定");
  assert(countAfter === countBefore, "超长问题仍然写入了助手记录");
  rows.push({
    case: "超长问题",
    expected: "QUESTION_TOO_LONG / question / 问题不能超过 120 个字",
    actual: `${tooLong.code} / ${tooLong.field} / ${tooLong.message}`,
    passed: true
  });
} catch (error) {
  assertionError = error.message;
} finally {
  const summary = {
    testedAt: new Date().toISOString(),
    contractSource: "docs/data-model.md",
    total: rows.length,
    passed: rows.filter((row) => row.passed).length,
    failed: assertionError ? 1 : 0,
    assertionError,
    rows
  };
  await fs.writeFile(outputPath, JSON.stringify(summary, null, 2), "utf8");
  console.log(`[assistant-contract] ${summary.passed}/${summary.total} passed`);
  if (assertionError) console.log(`[assistant-contract][FAIL] ${assertionError}`);
  else console.log("[assistant-contract][PASS] 字段、类型与失败种类均符合 docs/data-model.md");
  if (context) await context.close();
  await fs.rm(profileRoot, { recursive: true, force: true });
  if (assertionError) throw new Error(assertionError);
}
