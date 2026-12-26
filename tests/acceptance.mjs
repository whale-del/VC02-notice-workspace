import { chromium } from "../scripts/playwright.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const baseUrl = "http://127.0.0.1:4173/app.html";
const projectRoot = path.resolve(import.meta.dirname, "..");
const reportRoot = path.resolve(
  projectRoot,
  "..",
  "..",
  "outputs",
  "氛围报告03-接口与数据实现"
);
const imageRoot = path.join(reportRoot, "images");
const profileRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vc02-r3-profile-"));
const artifactRoot = path.join(os.tmpdir(), "vc02-r3-test-artifacts");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function openContext() {
  return chromium.launchPersistentContext(profileRoot, {
    headless: true,
    executablePath: edgePath,
    viewport: { width: 1440, height: 1000 },
    locale: "zh-CN"
  });
}

await fs.mkdir(imageRoot, { recursive: true });
await fs.mkdir(artifactRoot, { recursive: true });

let context;
try {
  context = await openContext();
  let page = context.pages()[0] ?? await context.newPage();
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });

  const storeKeys = await page.evaluate(() => Object.keys(localStorage).sort());
  assert(storeKeys.includes("vc02.notices.v1"), "通知示例数据未初始化");

  const success = await page.evaluate(() => {
    return window.VC02_API.publishNotice({
      title: "接口验证通知",
      content: "这是一条用于第三次小报告验收的测试通知，包含发布日期和本地保存说明。",
      publisher: "学生事务中心·管理员",
      category: "教务",
      summary: "用于第三次报告验收的测试通知，检查发布接口、列表展示和重启后的本地保存。"
    });
  });
  assert(success.ok === true, "publishNotice 成功用例返回失败");
  assert(success.error === null, "成功返回的 error 应为 null");
  assert(success.data.id.startsWith("N-"), "成功返回缺少通知编号");

  await page.fill("#title", "失败用例：正文留空");
  await page.fill("#content", "");
  await page.selectOption("#publisher", { label: "教务处·管理员" });
  await page.selectOption("#category", { label: "教务" });
  await page.fill(
    "#summary",
    "这条摘要保留在表单中，用来核对失败后已填写内容不会丢失。"
  );
  await page.click("#publish-button");
  await page.waitForSelector("#form-feedback.visible.error");

  const uiFailureMessage = await page.textContent("#form-feedback");
  const preservedTitle = await page.inputValue("#title");
  const preservedSummary = await page.inputValue("#summary");
  assert(uiFailureMessage === "正文不能为空，请填写至少 10 个字", "空正文提示与约定不一致");
  assert(preservedTitle === "失败用例：正文留空", "失败后标题被清空");
  assert(preservedSummary.length > 10, "失败后摘要被清空");

  await page.screenshot({
    path: path.join(imageRoot, "VC02_R3_失败提示与表单保留.png"),
    fullPage: true
  });

  const shortBody = await page.evaluate(() => {
    return window.VC02_API.publishNotice({
      title: "短正文测试",
      content: "只有五个字",
      publisher: "教务处·管理员",
      category: "教务",
      summary: "用于验证正文长度不足时接口拒绝写入的测试摘要。"
    });
  });
  assert(shortBody.ok === false, "短正文用例未被拒绝");
  assert(shortBody.error.code === "CONTENT_TOO_SHORT", "短正文错误码不正确");

  await page.setViewportSize({ width: 1440, height: 1000 });
  await context.close();
  context = null;

  context = await openContext();
  page = context.pages()[0] ?? await context.newPage();
  await page.goto(baseUrl, { waitUntil: "networkidle" });

  const persistedBeforeAction = await page.evaluate(() => {
    const notices = JSON.parse(localStorage.getItem("vc02.notices.v1"));
    return notices.some((notice) => notice.title === "接口验证通知");
  });
  assert(persistedBeforeAction, "重启后未找到测试通知");

  await page.fill("#search", "接口验证通知");
  await page.waitForTimeout(100);
  await page.click("button[data-action='toggle-read']");
  await page.check('input[name="subscription"][value="科研"]');
  await page.check("#priority-toggle");

  const persistedState = await page.evaluate(() => {
    const notices = JSON.parse(localStorage.getItem("vc02.notices.v1"));
    const notice = notices.find((item) => item.title === "接口验证通知");
    const readState = JSON.parse(localStorage.getItem("vc02.readState.v1"));
    const subscriptions = JSON.parse(localStorage.getItem("vc02.subscriptions.v1"));
    return {
      notice,
      read: readState[notice.id],
      researchSubscribed: subscriptions["科研"],
      subscriptionKeys: Object.keys(subscriptions).sort()
    };
  });
  assert(persistedState.read === true, "已读状态未写入 localStorage");
  assert(persistedState.researchSubscribed === true, "订阅状态未写入 localStorage");

  await page.fill("#assistant-question", "校车时刻表在哪里查看？");
  await page.click("#assistant-form button[type='submit']");
  const assistantText = await page.textContent("#assistant-result");
  assert(assistantText.includes("未收录"), "无依据问题未返回“未收录”");

  const assistantRecord = await page.evaluate(() => {
    const records = JSON.parse(localStorage.getItem("vc02.assistant.v1"));
    return records.at(-1);
  });
  assert(assistantRecord.status === "not_recorded", "助手记录状态不是 not_recorded");
  assert(assistantRecord.evidenceIds.length === 0, "未收录记录不应带依据编号");

  await page.screenshot({
    path: path.join(imageRoot, "VC02_R3_重启持久化与未收录.png"),
    fullPage: true
  });

  const report = {
    testedAt: new Date().toISOString(),
    url: baseUrl,
    storeKeys,
    success,
    uiFailure: {
      message: uiFailureMessage,
      preservedTitle,
      preservedSummary
    },
    shortBody,
    persistence: {
      noticeFoundAfterRestart: persistedBeforeAction,
      noticeId: persistedState.notice.id,
      read: persistedState.read,
      researchSubscribed: persistedState.researchSubscribed,
      subscriptionKeys: persistedState.subscriptionKeys
    },
    assistant: assistantRecord,
    screenshots: [
      path.join(imageRoot, "VC02_R3_失败提示与表单保留.png"),
      path.join(imageRoot, "VC02_R3_重启持久化与未收录.png")
    ]
  };

  const reportPath = path.join(artifactRoot, "acceptance-results.json");
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2), "utf8");
  console.log(JSON.stringify(report, null, 2));
  console.log(`\nacceptance-results: ${reportPath}`);
  await context.close();
  context = null;
} finally {
  if (context) await context.close();
  await fs.rm(profileRoot, { recursive: true, force: true });
}
