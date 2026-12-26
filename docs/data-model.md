# VC02 数据对象与字段

本文件只定义主路径使用的数据对象。浏览器本地存储使用 JSON 记录，键名在表中逐项列出。

## 1. Notice（通知）

存储键：`vc02.notices.v1`，值为 Notice 数组。

| 字段 | 类型 | 规则 |
| --- | --- | --- |
| `id` | string | 必填、唯一；格式为 `N-YYYYMMDD-三位序号`。 |
| `title` | string | 必填；去除首尾空格后 2～80 个字符。 |
| `content` | string | 必填；去除首尾空格后至少 10 个字符，保存原文。 |
| `publisher` | string | 必填；固定发布身份列表中的一项，不允许空字符串。 |
| `category` | string | 必填；只能为 `教务`、`讲座`、`生活`、`科研`。 |
| `summary` | string | 必填；10～120 个字符，不得替代原文。 |
| `publishedAt` | string | 必填；ISO 8601 时间字符串，由发布接口生成。 |

## 2. ReadState（阅读状态）

存储键：`vc02.readState.v1`，值为“通知 ID -> 布尔值”的对象。

| 字段 | 类型 | 规则 |
| --- | --- | --- |
| key | string | Notice 的 `id`，必须能在通知列表中找到。 |
| value | boolean | `true` 为已读，`false` 为未读；默认未读。 |

## 3. Subscription（类别订阅）

存储键：`vc02.subscriptions.v1`，值为“类别 -> 布尔值”的对象。

| 字段 | 类型 | 规则 |
| --- | --- | --- |
| key | string | 只能是四个通知类别之一。 |
| value | boolean | 表示该类别是否订阅。 |

## 4. AssistantRecord（助手问答记录）

存储键：`vc02.assistant.v1`，值为 AssistantRecord 数组。

| 字段 | 类型 | 规则 |
| --- | --- | --- |
| `id` | string | 必填、唯一；格式为 `A-YYYYMMDD-三位序号`。 |
| `requestId` | string | 必填、唯一；格式为 `R-YYYYMMDD-三位序号`。 |
| `question` | string | 必填；用户原始问题，去除首尾空格后 2～120 个字符。 |
| `answer` | string | 必填；有依据时回答，未找到时明确写“未收录”。 |
| `evidenceIds` | string[] | 有依据时为 Notice ID 数组；未收录时为空数组。 |
| `status` | string | 只能是 `answered` 或 `not_recorded`。 |
| `elapsedMs` | number | 必填；本次规则检索从开始到生成记录的非负整数毫秒数。 |
| `createdAt` | string | 必填；ISO 8601 时间字符串。 |

## 5. SummaryReview（摘要对照）

存储键：`vc02.summaryReviews.v1`，值为摘要对照数组。

| 字段 | 类型 | 规则 |
| --- | --- | --- |
| `noticeId` | string | 必填；引用一条 Notice。 |
| `summaryExcerpt` | string | 必填；当前摘要节选。 |
| `sourceExcerpt` | string | 必填；原文中的对应依据。 |
| `verdict` | string | 只能为 `忠实`、`需复核`、`不忠实`。 |
| `note` | string | 可选；说明偏差和修正结果。 |

本轮主路径不采集姓名、学号、手机号、身份证号、精确位置或支付信息。
