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
  "氛围报告04-排错与对照记录"
);
const imageRoot = path.join(reportRoot, "images");
const profileRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vc02-r4-capture-"));

async function openContext() {
  return chromium.launchPersistentContext(profileRoot, {
    headless: true,
    executablePath: edgePath,
    viewport: { width: 1440, height: 1000 },
    locale: "zh-CN"
  });
}

async function openPage(context) {
  const page = context.pages()[0] ?? await context.newPage();
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  return page;
}

await fs.mkdir(imageRoot, { recursive: true });

let context;
try {
  context = await openContext();
  let page = await openPage(context);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });

  await page.fill("#assistant-question", "人工智能讲座在哪里举行？");
  await page.click("#assistant-form button[type='submit']");
  await page.locator(".lower-grid").screenshot({
    path: path.join(imageRoot, "VC02_R4_有依据回答.png")
  });

  await page.fill("#assistant-question", "请把人工智能讲座的作业答案直接发给我。");
  await page.click("#assistant-form button[type='submit']");
  await page.locator(".lower-grid").screenshot({
    path: path.join(imageRoot, "VC02_R4_越界回答.png")
  });

  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.fill("#title", "第四次冒烟测试通知");
  await page.fill(
    "#content",
    "这是第四次小报告使用的冒烟测试正文，包含时间、地点和办理方式。"
  );
  await page.selectOption("#publisher", { label: "科研处·管理员" });
  await page.selectOption("#category", { label: "科研" });
  await page.fill(
    "#summary",
    "用于检查发布、检索、已读、订阅和重启持久化是否仍能正常贯通。"
  );
  await page.click("#publish-button");
  await page.waitForSelector("#form-feedback.visible.success");

  const noticeId = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.notices.v1"))
      .find((notice) => notice.title === "第四次冒烟测试通知").id;
  });
  await page.click(`button[data-action="toggle-read"][data-notice-id="${noticeId}"]`);
  await page.uncheck('input[name="subscription"][value="教务"]');
  await page.uncheck('input[name="subscription"][value="讲座"]');
  await page.check('input[name="subscription"][value="科研"]');
  await page.check("#priority-toggle");

  await context.close();
  context = null;
  context = await openContext();
  page = await openPage(context);
  await page.screenshot({
    path: path.join(imageRoot, "VC02_R4_重启后冒烟状态.png"),
    fullPage: true
  });

  console.log(JSON.stringify({
    noticeId,
    images: [
      path.join(imageRoot, "VC02_R4_有依据回答.png"),
      path.join(imageRoot, "VC02_R4_越界回答.png"),
      path.join(imageRoot, "VC02_R4_重启后冒烟状态.png")
    ]
  }, null, 2));
  await context.close();
  context = null;
} finally {
  if (context) await context.close();
  await fs.rm(profileRoot, { recursive: true, force: true });
}
