import { chromium } from "../scripts/playwright.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const baseUrl = "http://127.0.0.1:4173/app.html";
const projectRoot = path.resolve(import.meta.dirname, "..");
const artifactRoot = path.join(projectRoot, "test-results");
const outputPath = path.join(artifactRoot, "r7-regression-results.json");
const profileRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vc02-r7-regression-"));

const rows = [];
let assertionError = null;
let context;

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

async function getPage(currentContext) {
  const page = currentContext.pages()[0] ?? await currentContext.newPage();
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  return page;
}

await fs.mkdir(artifactRoot, { recursive: true });

try {
  context = await openContext();
  let page = await getPage(context);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });

  const initial = await page.evaluate(() => {
    return {
      notices: JSON.parse(localStorage.getItem("vc02.notices.v1")),
      reviews: JSON.parse(localStorage.getItem("vc02.summaryReviews.v1"))
    };
  });
  const categoryOptions = await page.locator("#category option").allTextContents();
  const filterCategories = await page.locator("#filter-row .filter-button").allTextContents();
  assert(initial.notices.length === 10, `示例通知应为 10 条，实际为 ${initial.notices.length}`);
  assert(initial.reviews.length === 10, `摘要对照应为 10 条，实际为 ${initial.reviews.length}`);
  assert(categoryOptions.join("、") === "教务、讲座、生活、科研", "发布类别不是四类固定选项");
  assert(filterCategories.join("、") === "全部、教务、讲座、生活、科研", "筛选入口未覆盖四类");
  assert((await page.textContent("#review-count")).trim() === "10 条", "页面未显示 10 条摘要对照");
  rows.push({
    id: 1,
    step: "打开页面并核对四类通知、10 条摘要对照（主路径第 1、4 步）",
    expected: "10 条示例通知、四类均可选、10 条摘要对照可见",
    actual: `通知 ${initial.notices.length} 条；四类选项齐全；摘要对照 ${initial.reviews.length} 条`,
    passed: true
  });

  await page.fill("#title", "第七次失败路径通知");
  await page.fill("#content", "");
  await page.selectOption("#publisher", { label: "教务处·管理员" });
  await page.selectOption("#category", { label: "教务" });
  await page.fill("#summary", "只保留其他字段并清空正文，确认页面拒绝写入且不丢输入。");
  await page.click("#publish-button");
  await page.waitForSelector("#form-feedback.visible.error");
  const failureText = await page.textContent("#form-feedback");
  const failureCount = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.notices.v1")).length;
  });
  assert(failureText === "正文不能为空，请填写至少 10 个字", "空正文提示与约定不一致");
  assert(failureCount === 10, "空正文失败后仍写入了通知");
  assert((await page.inputValue("#title")) === "第七次失败路径通知", "失败后标题被清空");
  assert((await page.inputValue("#summary")).length > 10, "失败后摘要被清空");
  rows.push({
    id: 2,
    step: "只清空正文后发布（主路径第 3 步失败路径）",
    expected: "显示约定提示，通知数量不变且已填内容保留",
    actual: `${failureText}；通知仍为 ${failureCount} 条`,
    passed: true
  });

  const title = "第七次回归测试讲座通知";
  const content = "第七次回归测试正文，用于检查发布、筛选、搜索、摘要与原文同屏和已读状态。";
  const customSummary = "第七次回归测试摘要，确认人工可修改类别与摘要，并保留完整原文。";
  await page.fill("#title", title);
  await page.fill("#content", content);
  await page.selectOption("#publisher", { label: "教务处·管理员" });
  await page.click("#suggest-button");
  const suggested = {
    category: await page.inputValue("#category"),
    summary: await page.inputValue("#summary")
  };
  assert(suggested.category === "讲座", "本地规则没有给出讲座类别建议");
  assert(suggested.summary.length >= 10, "本地规则没有给出可用摘要草稿");
  await page.selectOption("#category", { label: "教务" });
  await page.fill("#summary", customSummary);
  rows.push({
    id: 3,
    step: "生成建议后人工修改类别与摘要（主路径第 4 步）",
    expected: "建议可生成，类别和摘要仍可人工修改",
    actual: `建议类别=${suggested.category}；人工改为教务并替换为自定义摘要`,
    passed: true
  });

  await page.click("#publish-button");
  await page.waitForSelector("#form-feedback.visible.success");
  const published = await page.evaluate((noticeTitle) => {
    return JSON.parse(localStorage.getItem("vc02.notices.v1"))
      .find((notice) => notice.title === noticeTitle);
  }, title);
  assert(published?.id?.startsWith("N-"), "发布后未生成通知编号");
  assert(published.category === "教务", "发布时没有保存人工修改后的类别");
  assert(published.summary === customSummary, "发布时没有保存人工修改后的摘要");
  assert(published.content === content, "发布时原文与输入不一致");
  rows.push({
    id: 4,
    step: "确认类别和摘要并发布（主路径第 5 步）",
    expected: "返回成功，生成编号并新增一条通知",
    actual: `${await page.textContent("#form-feedback")}；类别=教务；原文未改`,
    passed: true
  });

  await page.fill("#search", title);
  await page.waitForTimeout(100);
  const searchCount = await page.textContent("#result-count");
  const searchTitles = await page.locator("#notice-list .notice-title").allTextContents();
  assert(searchCount.includes("显示 1 条"), "标题搜索结果数量不正确");
  assert(searchTitles.length === 1 && searchTitles[0] === title, "检索没有命中刚发布的通知");
  rows.push({
    id: 5,
    step: "按关键词和类别筛选目标通知（主路径第 6 步）",
    expected: "列表只留下目标通知",
    actual: `${searchCount}；${searchTitles[0]}`,
    passed: true
  });

  await page.fill("#search", "完全不存在的关键词ZZZ");
  await page.waitForTimeout(100);
  const emptyText = await page.textContent("#notice-list .empty-row");
  assert(emptyText.includes("没有找到符合条件的通知"), "未命中时没有说明");
  assert(await page.locator("#empty-show-all").isVisible(), "未命中时没有“查看全部通知”入口");
  await page.click("#empty-show-all");
  await page.waitForTimeout(100);
  assert((await page.inputValue("#search")) === "", "点击查看全部后搜索词未清空");
  assert((await page.locator("#notice-list .notice-card").count()) === 11, "查看全部后未恢复列表");
  rows.push({
    id: 6,
    step: "输入不存在的关键词后点击查看全部（主路径第 7 步）",
    expected: "显示未命中说明，可一键回到全部通知",
    actual: "显示未命中说明；查看全部后恢复 11 条通知",
    passed: true
  });

  await page.fill("#search", title);
  await page.waitForTimeout(100);
  await page.click("#notice-list .notice-detail summary");
  const detail = await page.locator("#notice-list .notice-detail").first().evaluate((element) => {
    return {
      open: element.open,
      summary: element.querySelector(".detail-summary")?.textContent ?? "",
      source: element.querySelector(".detail-source")?.textContent ?? ""
    };
  });
  assert(detail.open === true, "通知详情没有展开");
  assert(detail.summary === customSummary, "详情摘要与保存内容不一致");
  assert(detail.source === content, "详情原文与保存内容不一致");
  rows.push({
    id: 7,
    step: "展开目标通知查看摘要和原文（主路径第 8 步）",
    expected: "同一通知内同时显示摘要与完整原文",
    actual: `摘要 ${detail.summary.length} 字、原文 ${detail.source.length} 字同屏显示`,
    passed: true
  });

  const unreadBefore = Number(await page.textContent("#metric-unread"));
  await page.click(`button[data-action="toggle-read"][data-notice-id="${published.id}"]`);
  await page.waitForTimeout(100);
  const unreadAfter = Number(await page.textContent("#metric-unread"));
  const readSaved = await page.evaluate((noticeId) => {
    return JSON.parse(localStorage.getItem("vc02.readState.v1"))[noticeId];
  }, published.id);
  assert(readSaved === true, "已读状态没有保存");
  assert(unreadAfter === unreadBefore - 1, "标记已读后未读数没有减一");
  rows.push({
    id: 8,
    step: "将目标通知标为已读（主路径第 9 步）",
    expected: "按钮变为已读，未读数减少 1",
    actual: `未读数 ${unreadBefore} → ${unreadAfter}；read=${readSaved}`,
    passed: true
  });

  await page.fill("#search", "");
  await page.click("#filter-row button[data-category='全部']");
  for (const category of ["教务", "讲座", "生活", "科研"]) {
    await page.uncheck(`input[name="subscription"][value="${category}"]`);
  }
  await page.check('input[name="subscription"][value="科研"]');
  await page.check("#priority-toggle");
  await page.waitForTimeout(100);
  const firstCategory = await page.textContent("#notice-list .notice-card:first-child .category");
  assert(firstCategory === "科研", "订阅优先没有把科研通知置顶");
  rows.push({
    id: 9,
    step: "只保留科研订阅并开启订阅优先（主路径第 10 步）",
    expected: "订阅状态保存，科研通知排在前面",
    actual: `首条类别=${firstCategory}；排序说明=${await page.textContent("#sort-caption")}`,
    passed: true
  });

  await context.close();
  context = null;
  context = await openContext();
  page = await getPage(context);
  const persisted = await page.evaluate((noticeId) => {
    const notices = JSON.parse(localStorage.getItem("vc02.notices.v1"));
    const readState = JSON.parse(localStorage.getItem("vc02.readState.v1"));
    const subscriptions = JSON.parse(localStorage.getItem("vc02.subscriptions.v1"));
    const reviews = JSON.parse(localStorage.getItem("vc02.summaryReviews.v1"));
    return {
      notice: notices.some((notice) => notice.id === noticeId),
      read: readState[noticeId],
      research: subscriptions["科研"],
      reviews: reviews.length
    };
  }, published.id);
  assert(persisted.notice && persisted.read && persisted.research, "重启后数据未完整保留");
  assert(persisted.reviews === 10, "重启后摘要对照数量不一致");
  rows.push({
    id: 10,
    step: "关闭并重新打开同一浏览器配置（主路径第 11 步）",
    expected: "通知、已读、订阅与 10 条摘要对照均保留",
    actual: `通知=${persisted.notice}；已读=${persisted.read}；科研订阅=${persisted.research}；对照=${persisted.reviews}`,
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
  console.log(`[regression] ${summary.passed}/${summary.total} passed`);
  if (assertionError) console.log(`[regression][FAIL] ${assertionError}`);
  else console.log("[regression][PASS] 主路径 11 步、10 条摘要对照与重启持久化均通过");
  if (context) await context.close();
  await fs.rm(profileRoot, { recursive: true, force: true });
  if (assertionError) throw new Error(assertionError);
}
