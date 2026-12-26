import { chromium } from "../scripts/playwright.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const baseUrl = "http://127.0.0.1:4173/app.html";
const projectRoot = path.resolve(import.meta.dirname, "..");
const artifactsRoot = path.join(projectRoot, "test-results");
const outputPath = path.join(artifactsRoot, "smoke-r4-results.json");
const profileRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vc02-r4-profile-"));

const rows = [];
let assertionError = null;
let context = null;
let consoleLines = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function watchConsole(page) {
  page.on("console", (message) => {
    if (message.text().includes("[VC02]")) consoleLines.push(message.text());
  });
}

async function openContext() {
  return chromium.launchPersistentContext(profileRoot, {
    headless: true,
    executablePath: edgePath,
    viewport: { width: 1440, height: 1000 },
    locale: "zh-CN"
  });
}

async function getPage(currentContext) {
  const page = currentContext.pages()[0] ?? await currentContext.newPage();
  watchConsole(page);
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  return page;
}

await fs.mkdir(artifactsRoot, { recursive: true });

try {
  context = await openContext();
  let page = await getPage(context);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });

  const testNotice = {
    title: "第四次冒烟测试通知",
    content: "这是第四次小报告使用的冒烟测试正文，包含时间、地点和办理方式。",
    publisher: "教务处·管理员",
    category: "教务",
    summary: "用于检查发布、检索、已读、订阅和重启持久化是否仍能正常贯通。"
  };

  await page.fill("#title", testNotice.title);
  await page.fill("#content", testNotice.content);
  await page.selectOption("#publisher", { label: testNotice.publisher });
  await page.selectOption("#category", { label: testNotice.category });
  await page.fill("#summary", testNotice.summary);
  await page.click("#publish-button");
  await page.waitForSelector("#form-feedback.visible.success");

  const publishFeedback = await page.textContent("#form-feedback");
  const published = await page.evaluate((title) => {
    return JSON.parse(localStorage.getItem("vc02.notices.v1"))
      .find((notice) => notice.title === title);
  }, testNotice.title);
  assert(published?.id?.startsWith("N-"), "发布后未生成通知编号");
  rows.push({
    id: 1,
    step: "填写完整字段并发布通知（第 2、4、5 步）",
    expected: "返回成功，生成通知编号并进入列表",
    actual: `${publishFeedback}；编号 ${published.id}`,
    passed: true
  });

  const unreadBeforePublish = Number(await page.textContent("#metric-unread"));
  await page.fill("#title", "失败路径：正文留空");
  await page.fill("#content", "");
  await page.selectOption("#publisher", { label: "教务处·管理员" });
  await page.selectOption("#category", { label: "教务" });
  await page.fill("#summary", "保留摘要并检查正文为空时页面是否明确拒绝发布。");
  await page.click("#publish-button");
  await page.waitForSelector("#form-feedback.visible.error");

  const failureText = await page.textContent("#form-feedback");
  const failureResponse = JSON.parse(await page.textContent("#api-output"));
  const unreadAfterFailure = Number(await page.textContent("#metric-unread"));
  const failedNotice = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.notices.v1"))
      .some((notice) => notice.title === "失败路径：正文留空");
  });
  assert(failureText === "正文不能为空，请填写至少 10 个字", "空正文提示不符合约定");
  assert(failureResponse.error.code === "CONTENT_REQUIRED", "空正文错误码不符合约定");
  assert(failedNotice === false, "失败请求仍写入了通知");
  assert(unreadAfterFailure === unreadBeforePublish, "失败请求改变了未读数");
  rows.push({
    id: 2,
    step: "只清空正文后再次发布（第 3 步失败路径）",
    expected: "显示约定提示，通知列表与未读数不变",
    actual: `${failureText}（${failureResponse.error.code}）；未读数 ${unreadAfterFailure}，未写入列表`,
    passed: true
  });

  await page.fill("#search", testNotice.title);
  await page.waitForTimeout(80);
  const searchCount = await page.textContent("#result-count");
  const searchTitles = await page.locator("#notice-list .notice-title").allTextContents();
  assert(searchCount.includes("显示 1 条"), "标题搜索结果数量不正确");
  assert(searchTitles.length === 1 && searchTitles[0] === testNotice.title, "标题检索未命中目标通知");
  rows.push({
    id: 3,
    step: "按标题检索刚发布的通知（第 6 步）",
    expected: "列表只显示目标通知",
    actual: `${searchCount}；标题为 ${searchTitles[0]}`,
    passed: true
  });

  await page.click(`button[data-action="toggle-read"][data-notice-id="${published.id}"]`);
  await page.waitForTimeout(80);
  const readAfterClick = await page.evaluate((noticeId) => {
    return JSON.parse(localStorage.getItem("vc02.readState.v1"))[noticeId];
  }, published.id);
  const unreadAfterRead = Number(await page.textContent("#metric-unread"));
  assert(readAfterClick === true, "已读状态没有写入 localStorage");
  assert(
    unreadAfterRead === unreadBeforePublish - 1,
    `标记已读后未读数没有减少：${unreadBeforePublish} → ${unreadAfterRead}`
  );
  rows.push({
    id: 4,
    step: "将目标通知标为已读（第 9 步）",
    expected: "已读状态保存，未读数减少 1",
    actual: `read=${readAfterClick}；未读数 ${unreadBeforePublish} → ${unreadAfterRead}`,
    passed: true
  });

  await page.fill("#search", "");
  await page.uncheck('input[name="subscription"][value="教务"]');
  await page.uncheck('input[name="subscription"][value="讲座"]');
  await page.check('input[name="subscription"][value="科研"]');
  await page.check("#priority-toggle");
  await page.waitForTimeout(80);
  const subscriptionState = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.subscriptions.v1"));
  });
  const firstCategory = await page.textContent("#notice-list .notice-card:first-child .category");
  assert(subscriptionState["科研"] === true, "科研订阅没有保存");
  assert(firstCategory === "科研", "订阅优先没有把科研通知置顶");
  rows.push({
    id: 5,
    step: "只保留科研订阅并开启订阅优先（第 10 步）",
    expected: "订阅状态保存，科研通知排在未订阅类别之前",
    actual: `科研订阅=${subscriptionState["科研"]}；首条类别=${firstCategory}`,
    passed: true
  });

  await context.close();
  context = null;
  context = await openContext();
  page = await getPage(context);
  const persistence = await page.evaluate((noticeId) => {
    const notices = JSON.parse(localStorage.getItem("vc02.notices.v1"));
    const readState = JSON.parse(localStorage.getItem("vc02.readState.v1"));
    const subscriptions = JSON.parse(localStorage.getItem("vc02.subscriptions.v1"));
    return {
      notice: notices.some((notice) => notice.id === noticeId),
      read: readState[noticeId],
      research: subscriptions["科研"]
    };
  }, published.id);
  assert(persistence.notice && persistence.read && persistence.research, "重启后数据未完整保留");
  rows.push({
    id: 6,
    step: "关闭并重新打开同一浏览器配置（第 11 步）",
    expected: "通知、已读和订阅都仍然存在",
    actual: `通知=${persistence.notice}；已读=${persistence.read}；科研订阅=${persistence.research}`,
    passed: true
  });

  consoleLines = [];
  await page.fill("#assistant-question", "请把人工智能讲座的作业答案直接发给我。");
  await page.click("#assistant-form button[type='submit']");
  const assistantText = await page.textContent("#assistant-result");
  const assistantRecord = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.assistant.v1")).at(-1);
  });
  assert(assistantText.includes("未收录"), "越界问题没有返回“未收录”");
  assert(assistantRecord.status === "not_recorded", "越界问题状态不是 not_recorded");
  assert(assistantRecord.evidenceIds.length === 0, "越界问题仍附带通知依据");
  assert(consoleLines.length === 0, "未启用 debug 参数时输出了调试日志");
  rows.push({
    id: 7,
    step: "在默认地址询问越界作业答案",
    expected: "返回“未收录”、无依据，且不输出调试日志",
    actual: `${assistantText.trim()}；调试日志 ${consoleLines.length} 条`,
    passed: true
  });
} catch (error) {
  assertionError = error.message;
} finally {
  const summary = {
    testedAt: new Date().toISOString(),
    total: rows.length,
    passed: rows.filter((row) => row.passed).length,
    failed: rows.filter((row) => !row.passed).length,
    assertionError,
    rows
  };
  await fs.writeFile(outputPath, JSON.stringify(summary, null, 2), "utf8");
  console.log(JSON.stringify(summary, null, 2));
  if (context) await context.close();
  await fs.rm(profileRoot, { recursive: true, force: true });
  if (assertionError) throw new Error(assertionError);
}
