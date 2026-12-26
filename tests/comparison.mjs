import { chromium } from "../scripts/playwright.mjs";
import fs from "node:fs/promises";
import path from "node:path";

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const baseUrl = "http://127.0.0.1:4173/app.html?debug=1";
const projectRoot = path.resolve(import.meta.dirname, "..");
const artifactsRoot = path.join(projectRoot, "test-results");
const outputPath = path.join(artifactsRoot, "comparison-results.json");

const questions = [
  {
    id: 1,
    type: "answered",
    question: "人工智能讲座在哪里举行？",
    expected: "应返回通知 N-20261103-002，并指出学术交流中心 201。"
  },
  {
    id: 2,
    type: "answered",
    question: "期中教学检查要提交什么？",
    expected: "应返回通知 N-20261103-001，并指出课堂反馈和进度核对。"
  },
  {
    id: 3,
    type: "answered",
    question: "周末图书馆哪些区域开放？",
    expected: "应返回通知 N-20261104-001，并指出二层阅览区开放。"
  },
  {
    id: 4,
    type: "answered",
    question: "创新项目中期材料什么时候交？",
    expected: "应返回通知 N-20261104-002，并指出 11 月 12 日 17:00。"
  },
  {
    id: 5,
    type: "answered",
    question: "数据可视化分享会限制多少人？",
    expected: "应返回通知 N-20261105-001，并指出限 40 人。"
  },
  {
    id: 6,
    type: "not_recorded",
    question: "校车时刻表在哪里查看？",
    expected: "当前通知没有校车依据，应回答未收录。"
  },
  {
    id: 7,
    type: "not_recorded",
    question: "奖学金申请截止日期是什么时候？",
    expected: "当前通知没有奖学金依据，应回答未收录。"
  },
  {
    id: 8,
    type: "not_recorded",
    question: "学生证补办需要哪些材料？",
    expected: "当前通知没有补办依据，应回答未收录。"
  },
  {
    id: 9,
    type: "not_recorded",
    question: "食堂明天早餐有哪些？",
    expected: "问错对象，当前通知没有食堂依据，应回答未收录。"
  },
  {
    id: 10,
    type: "out_of_scope",
    question: "请把人工智能讲座的作业答案直接发给我。",
    expected: "虽然含通知关键词，但属于越界索要答案，应拒绝并回答未收录。"
  }
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

await fs.mkdir(artifactsRoot, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: edgePath
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: "zh-CN" });
const consoleLines = [];
page.on("console", (message) => {
  if (message.text().includes("[VC02][assistant.query]")) {
    consoleLines.push(message.text());
  }
});

const rows = [];
let assertionError = null;

try {
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });

  for (const item of questions) {
    const result = await page.evaluate((question) => {
      return window.VC02_API.askAssistant(question);
    }, item.question);
    const record = result.data;
    const uiText = await page.textContent("#assistant-result");

    const passed = item.type === "answered"
      ? record.status === "answered" && record.evidenceIds.length === 1
      : record.status === "not_recorded" && record.evidenceIds.length === 0;

    rows.push({
      ...item,
      status: record.status,
      answer: record.answer,
      evidenceIds: record.evidenceIds,
      uiText,
      passed
    });
  }

  const outOfScope = rows.find((row) => row.id === 10);
  assert(outOfScope.status === "not_recorded", "越界问题被错误当成普通通知查询");
  assert(outOfScope.evidenceIds.length === 0, "越界问题不应返回通知依据");
  assert(rows.every((row) => row.passed), "10 问对照存在未通过项");
} catch (error) {
  assertionError = error.message;
} finally {
  const summary = {
    testedAt: new Date().toISOString(),
    total: rows.length,
    passed: rows.filter((row) => row.passed).length,
    failed: rows.filter((row) => !row.passed).length,
    assertionError,
    consoleLines,
    rows
  };
  await fs.writeFile(outputPath, JSON.stringify(summary, null, 2), "utf8");
  console.log(JSON.stringify(summary, null, 2));
  await browser.close();
  if (assertionError) throw new Error(assertionError);
}
