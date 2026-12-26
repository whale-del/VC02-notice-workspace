# VC02 核心接口约定

本文件固定主路径最关键的一步：发布通知。页面调用 `window.VC02_API.publishNotice(input)`，成功和失败都返回同一层结构。

## 1. 请求

- 调用方式：`VC02_API.publishNotice(input)`
- `input` 是一个对象，包含 `title`、`content`、`publisher`、`category`、`summary`
- `id` 和 `publishedAt` 由接口生成，调用方不得传入

| 参数 | 类型 | 必填 | 规则 |
| --- | --- | --- | --- |
| `title` | string | 是 | 2～80 字符 |
| `content` | string | 是 | 至少 10 个非空白字符 |
| `publisher` | string | 是 | 页面固定发布身份 |
| `category` | string | 是 | 教务、讲座、生活、科研 |
| `summary` | string | 是 | 10～120 字符 |

## 2. 成功返回

```json
{
  "ok": true,
  "data": {
    "id": "N-20261105-004",
    "title": "图书馆周末开放安排",
    "content": "本周六 9:00 至 17:00，二层阅览区开放，其余区域闭馆。",
    "publisher": "后勤集团·管理员",
    "category": "生活",
    "summary": "本周六二层阅览区 9:00 至 17:00 开放，其余区域闭馆。",
    "publishedAt": "2026-11-05T05:20:00.000Z"
  },
  "error": null
}
```

## 3. 失败返回

空正文是本地原型实际会遇到的失败。接口返回 `CONTENT_REQUIRED`，页面直接显示 `message`，且不写入通知列表。

```json
{
  "ok": false,
  "data": null,
  "error": {
    "code": "CONTENT_REQUIRED",
    "field": "content",
    "message": "正文不能为空，请填写至少 10 个字"
  }
}
```

其他固定错误码：

| 错误码 | 触发条件 | 页面提示 |
| --- | --- | --- |
| `TITLE_REQUIRED` | 标题为空或不足 2 字符 | 请填写 2～80 个字的标题 |
| `CONTENT_TOO_SHORT` | 正文为 1～9 个字符 | 正文至少需要 10 个字 |
| `PUBLISHER_REQUIRED` | 发布身份为空或不在列表 | 请选择发布者身份 |
| `INVALID_CATEGORY` | 类别不在四类内 | 类别只能选择教务、讲座、生活或科研 |
| `SUMMARY_REQUIRED` | 摘要为空或长度不合规 | 请填写 10～120 个字的摘要 |
| `DUPLICATE_NOTICE` | 已存在去除首尾空格后同名的不区分大小写通知 | 已存在同名通知，请补充日期或修改标题 |

## 4. 持久化边界

成功返回后，接口先更新内存状态，再写入 `localStorage["vc02.notices.v1"]`。若写入抛出异常，接口返回 `STORAGE_WRITE_FAILED`，不得向调用方报告成功。

本接口使用本地 JSON 存储，不连接学校正式系统，也不保存登录口令。
