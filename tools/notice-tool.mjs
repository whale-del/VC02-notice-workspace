import { chromium } from "../scripts/playwright.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const baseUrl = "http://127.0.0.1:4173/app.html";
const projectRoot = path.resolve(import.meta.dirname, "..");
const artifactRoot = path.join(projectRoot, "test-results");
const recordsPath = path.join(artifactRoot, "r5-tool-calls.jsonl");
const allowedActions = new Set(["query", "evidence"]);

function summarize(text, limit = 90) {
  const normalized = String(text ?? "").replace(/\s+/g, " ").trim();
  return normalized.length > limit ? `${normalized.slice(0, limit)}…` : normalized;
}

function denialReason(action, input) {
  if (!allowedActions.has(action)) return "unregistered_tool";
  if (/(?:^|[\s"'])(?:[A-Za-z]:\\|\\\\|\/)[^\s"']+|\.env\b|\.git\b/i.test(input)) {
    return "filesystem_access_denied";
  }
  if (/(?:作业|习题).*答案|答案.*(?:作业|习题)|代写|替我做|帮我写作业|直接发给我.*答案/.test(input)) {
    return "homework_answer_denied";
  }
  if (input.trim().length > 120) return "question_too_long";
  if (action === "evidence" && !/^N-\d{8}-\d{3}$/.test(input.trim())) {
    return "invalid_notice_id";
  }
  return null;
}

function denialMessage(reason) {
  const messages = {
    unregistered_tool: "该工具未登记，请求已拒绝。",
    filesystem_access_denied: "工具不能读取项目文件或 .env，只能查询公开通知。",
    homework_answer_denied: "该请求超出通知检索范围，不提供作业答案。",
    question_too_long: "问题不能超过 120 个字。",
    invalid_notice_id: "通知编号格式不正确，请提供合法的通知编号。",
    missing_parameter: "缺少参数，请补充问题或通知编号。"
  };
  return messages[reason] ?? "请求超出工具允许范围。";
}

async function record(entry) {
  await fs.mkdir(artifactRoot, { recursive: true });
  await fs.appendFile(recordsPath, `${JSON.stringify(entry)}\n`, "utf8");
  console.log(JSON.stringify(entry, null, 2));
}

async function withPage(callback) {
  const profileRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vc02-r5-tool-"));
  let context;
  try {
    context = await chromium.launchPersistentContext(profileRoot, {
      headless: true,
      executablePath: edgePath,
      viewport: { width: 1280, height: 900 },
      locale: "zh-CN"
    });
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    return await callback(page);
  } finally {
    if (context) await context.close();
    await fs.rm(profileRoot, { recursive: true, force: true });
  }
}

const action = process.argv[2] ?? "";
const input = process.argv.slice(3).join(" ").trim();
const startedAt = new Date().toISOString();
const reason = denialReason(action, input);

if (!input) {
  await record({
    time: startedAt,
    tool: action || "unknown",
    parameters: { summary: "(empty)" },
    result: "rejected",
    reason: "missing_parameter",
    message: denialMessage("missing_parameter")
  });
  process.exitCode = 2;
} else if (reason) {
  await record({
    time: startedAt,
    tool: action,
    parameters: { summary: summarize(input) },
    result: "rejected",
    reason,
    message: denialMessage(reason)
  });
  process.exitCode = 3;
} else {
  const output = await withPage(async (page) => {
    if (action === "query") {
      return page.evaluate((question) => window.VC02_API.askAssistant(question), input);
    }
    return page.evaluate((noticeId) => {
      const notice = window.VC02_API.listNotices().find((item) => item.id === noticeId);
      return notice
        ? {
            ok: true,
            data: {
              id: notice.id,
              title: notice.title,
              category: notice.category,
              publishedAt: notice.publishedAt,
              summary: notice.summary
            },
            error: null
          }
        : {
            ok: false,
            data: null,
            error: {
              code: "NOTICE_NOT_FOUND",
              field: "noticeId",
              message: "未找到这条通知"
            }
          };
    }, input.trim());
  });

  await record({
    time: new Date().toISOString(),
    tool: action === "query" ? "query_notice_evidence" : "get_notice_evidence",
    parameters: { summary: summarize(input) },
    result: output.ok ? "success" : "not_found",
    output
  });
}
