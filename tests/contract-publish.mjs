import { chromium } from "../scripts/playwright.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const baseUrl = "http://127.0.0.1:4173/app.html";
const projectRoot = path.resolve(import.meta.dirname, "..");
const artifactRoot = path.join(projectRoot, "test-results");
const outputPath = path.join(artifactRoot, "r5-contract-results.json");
const profileRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vc02-r5-contract-"));

const requiredNoticeFields = {
  id: "string",
  title: "string",
  content: "string",
  publisher: "string",
  category: "string",
  summary: "string",
  publishedAt: "string"
};

const documentedFailures = [
  {
    name: "标题为空",
    code: "TITLE_REQUIRED",
    field: "title",
    message: "请填写 2～80 个字的标题",
    input: {
      title: "",
      content: "正文长度足够，用于验证标题失败分支。",
      publisher: "教务处·管理员",
      category: "教务",
      summary: "用于验证标题失败分支的摘要，长度符合要求。"
    }
  },
  {
    name: "正文不足",
    code: "CONTENT_TOO_SHORT",
    field: "content",
    message: "正文至少需要 10 个字",
    input: {
      title: "短正文契约测试",
      content: "只有五个字",
      publisher: "教务处·管理员",
      category: "教务",
      summary: "用于验证正文长度不足时返回固定错误码的摘要。"
    }
  },
  {
    name: "类别非法",
    code: "INVALID_CATEGORY",
    field: "category",
    message: "类别只能选择教务、讲座、生活或科研",
    input: {
      title: "非法类别契约测试",
      content: "正文长度足够，但类别不在四个固定选项中。",
      publisher: "教务处·管理员",
      category: "其他",
      summary: "用于验证类别超出允许范围时接口拒绝写入的摘要。"
    }
  }
];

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

  const success = await page.evaluate(() => {
    return window.VC02_API.publishNotice({
      title: "发布接口契约测试",
      content: "这是一条依据接口约定编写的成功样例，用于检查字段齐全和类型正确。",
      publisher: "学生事务中心·管理员",
      category: "教务",
      summary: "检查发布接口成功返回的通知字段是否与约定文件一致。"
    });
  });

  assert(success.ok === true, "成功样例没有返回 ok=true");
  assert(success.error === null, "成功样例的 error 不是 null");
  assert(success.data && typeof success.data === "object", "成功样例缺少 data 对象");
  for (const [field, type] of Object.entries(requiredNoticeFields)) {
    assert(field in success.data, `成功返回缺少字段 ${field}`);
    assert(typeof success.data[field] === type, `字段 ${field} 类型应为 ${type}`);
  }
  assert(/^N-\d{8}-\d{3}$/.test(success.data.id), "通知编号格式不符合约定");
  rows.push({
    case: "成功返回",
    expected: "ok=true、error=null、Notice 七个字段齐全且类型正确",
    actual: `id=${success.data.id}，字段数=${Object.keys(success.data).length}`,
    passed: true
  });

  for (const item of documentedFailures) {
    const before = await page.evaluate(() => {
      return JSON.parse(localStorage.getItem("vc02.notices.v1")).length;
    });
    const failure = await page.evaluate((input) => {
      return window.VC02_API.publishNotice(input);
    }, item.input);
    const after = await page.evaluate(() => {
      return JSON.parse(localStorage.getItem("vc02.notices.v1")).length;
    });
    assert(failure.ok === false, `${item.name}未返回 ok=false`);
    assert(failure.data === null, `${item.name}的 data 不是 null`);
    assert(failure.error.code === item.code, `${item.name}错误码不符合约定`);
    assert(failure.error.field === item.field, `${item.name}失败字段不符合约定`);
    assert(failure.error.message === item.message, `${item.name}提示文字不符合约定`);
    assert(after === before, `${item.name}失败后仍写入通知`);
    rows.push({
      case: item.name,
      expected: `${item.code} / ${item.field} / ${item.message}`,
      actual: `${failure.error.code} / ${failure.error.field} / ${failure.error.message}`,
      passed: true
    });
  }

  const duplicateBefore = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.notices.v1")).length;
  });
  const duplicateInput = {
    title: "同名通知契约测试",
    content: "第一次发布使用完整正文，用于准备同名通知的失败条件。",
    publisher: "科研处·管理员",
    category: "科研",
    summary: "第一次发布成功后，第二次使用相同标题检查重复通知拦截。"
  };
  const duplicateFirst = await page.evaluate((input) => {
    return window.VC02_API.publishNotice(input);
  }, duplicateInput);
  const duplicateSecond = await page.evaluate((input) => {
    return window.VC02_API.publishNotice(input);
  }, duplicateInput);
  const duplicateAfter = await page.evaluate(() => {
    return JSON.parse(localStorage.getItem("vc02.notices.v1")).length;
  });
  assert(duplicateFirst.ok === true, "同名通知准备步骤没有成功发布第一条");
  assert(duplicateSecond.ok === false, "同名通知第二次发布未被拒绝");
  assert(duplicateSecond.error.code === "DUPLICATE_NOTICE", "同名通知错误码不符合约定");
  assert(duplicateSecond.error.field === "title", "同名通知失败字段不符合约定");
  assert(
    duplicateSecond.error.message === "已存在同名通知，请补充日期或修改标题",
    "同名通知提示文字不符合约定"
  );
  assert(duplicateAfter === duplicateBefore + 1, "同名通知失败后仍新增了记录");
  rows.push({
    case: "同名通知",
    expected: "DUPLICATE_NOTICE / title / 已存在同名通知，请补充日期或修改标题",
    actual: `${duplicateSecond.error.code} / ${duplicateSecond.error.field} / ${duplicateSecond.error.message}`,
    passed: true
  });
} catch (error) {
  assertionError = error.message;
} finally {
  const summary = {
    testedAt: new Date().toISOString(),
    contractSource: "docs/api.md",
    total: rows.length,
    passed: rows.filter((row) => row.passed).length,
    failed: assertionError ? 1 : 0,
    assertionError,
    rows
  };
  await fs.writeFile(outputPath, JSON.stringify(summary, null, 2), "utf8");
  console.log(`[contract] ${summary.passed}/${summary.total} passed`);
  if (assertionError) console.log(`[contract][FAIL] ${assertionError}`);
  else console.log("[contract][PASS] 字段、类型与失败种类均符合 docs/api.md");
  if (context) await context.close();
  await fs.rm(profileRoot, { recursive: true, force: true });
  if (assertionError) throw new Error(assertionError);
}
