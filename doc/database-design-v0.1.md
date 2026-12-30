# 数据库设计 V0.1 — 架构已确认

日期：2026-09-24。对应 003 的 UR-05 / UA-05。**架构与无账号边界已确认；仓储与运维代码已实现，真实 CloudBase 尚未建库或部署。**

## 1. 产品边界与推荐

建议首版维持无注册账号、无跨设备同步：用户对话、行动、记忆保留在本机，云端只保存受邀访问和额度所需数据。这样可以先把真实 AI 的安全使用跑通，不为一轮内测新增完整用户中心。

已确认事实：现有 `src/types/agent.ts` 定义完整会话、动作、摘要和分享草稿；实际数据写在 Taro Storage 中。暂时假设：下一阶段面向小规模受邀朋友。已确认无账号、本地记录。部署地区、模型和实际费用待配置；保留期采用下述工程默认值。

逻辑数据模型先于具体后端；下面推荐落在 CloudBase 文档数据库，与项目现有约束一致。若用户改选关系型数据库，需要重新评审物理结构与迁移，不直接执行此方案。

## 2. 现有本地数据字典

| 实体 / Storage 键 | 主键与主要字段 | 来源 / 用途 | 生命周期 |
|---|---|---|---|
| 记忆授权 `mms:agent-consent:v1` | `version=1`, `granted:boolean`, `decidedAt:number` | 用户明确决定；结构不合法或读取失败按未授权处理 | 保留到用户修改或清除站点数据 |
| 会话 `mms:agent-sessions:v1` | `id`, `phase`, `slots`, `turns`, `task`, `action`, `monsterSlug`, `clarificationCount`, `rescopeCount`, `feedbackCount`, `taskAdjustments`, `memoryEnabled`, 时间字段、`outcome` | 状态机；恢复会话与任务；含原始表达 | 最后更新时间起 14 天，读写时检查 |
| 长期摘要 `mms:agent-memory:v1` | `sessionId`, `completedAt`, `monsterSlug`, `monsterType`, `goalCategory`, `blockerCategory`, `energyLevel`, `actionType`, `plannedSeconds`, `outcome`, `rescopeCount`, `rescopeReasons`, `helpfulness` | 从已获授权会话计算；不含原话 | 用户主动清除前保留 |
| 活跃会话 `mms:agent-active:v1` | 单个 `sessionId` | 指向尚未结束的会话 | 完成、放弃、安全转交、过期、清理时失效 |
| 分享草稿 `mms:agent-share-drafts:v1` | `sessionId`, `createdAt`, `expiresAt`, `monsterSlug`, `outcome`, `completedAt`, `task` | 完成后生成；允许无长期记忆用户短时分享 | 30 分钟；无聊天原文，但任务文本仍可能含用户目标 |
| 图鉴 `mms:gallery` | `collectionId`, `monsterSlug`, `capturedAt`, `count`, `completed` | 获授权会话的怪兽聚合 | 主动清理前保留；按固定 slug 查找 |
| 最近档案 `mms:latest-analysis` | 既有 `AnalysisResult`；`inputText` 落盘前置空 | 兼容档案与分享页 | 被下一次结果覆盖 / 清理；不是原始会话存档 |
| 指标 `mms:agent-events:v1` | `name`, `at`, 非文本 `properties` | 本机事件队列；不是云端运营后台 | 最多 200 条 / 主动清理 |

时间均为毫秒时间戳。动作仅允许 30/120/300/600 秒；阶段、分类、反馈原因、怪兽 slug 必须从现有枚举验证。会话内 `turns` 和 `taskAdjustments` 保持嵌入结构，首版无需拆出消息表和任务表。

本地数据没有数据库索引：目前小规模数组查询足够。后续只有数据量和实际性能证明需要时，再评估 IndexedDB。浏览器关闭时不承诺后台准时删除；应用每次启动/读取/写入检查过期。异常写入的内存覆盖只在当前页面运行期间有效，无法代替持久化。

## 3. 云端实体关系（建议，尚未实施）

```mermaid
erDiagram
  beta_invites ||--o{ beta_access_sessions : issues
  beta_invites ||--o{ model_requests : permits
  model_requests ||--o{ model_attempts : accounts_for
  beta_invites ||--o{ quota_windows : limited_by
  beta_access_sessions {
    string id_token_digest PK
    string invite_id FK
    datetime expires_at
    string status
  }
  beta_invites {
    string id_code_digest PK
    string status
    datetime expires_at
    int used_sessions
  }
  model_requests {
    string id_request_digest PK
    string invite_id FK
    string payload_digest
    string status
  }
  model_attempts {
    string id_attempt PK
    string request_id FK
    int attempt_no
    string status
  }
  quota_windows {
    string id_scope_window PK
    int used
    datetime window_end
  }
```

图中的关系通过服务端验证，不假设文档库具备自动外键。模型 Key、模型供应商地址和签名密钥使用服务端环境/密钥管理，不建前端可读配置集合。16 只怪兽继续用版本化规则文件，不建可随意编辑怪兽的后台。

## 4. 云端集合与字段

所有集合默认禁止客户端直接读写，只允许受控服务端访问。`_id` 使用可确定的摘要键或随机标识，不能使用手机号、邮箱、IP、原始聊天作为主键。以下为代码采用的工程默认保留期。物理时间字段统一存 UTC Unix 毫秒整数（number），下表 Date 表示逻辑时间类型。实际清理任务尚未调度。

### 4.1 `beta_invites` — 内测资格

| 字段 | 类型 / 约束 | 说明 |
|---|---|---|
| `_id` | string，唯一 | 随机高熵邀请码的服务端 HMAC 摘要；不存原码 |
| `status` | active / revoked | 撤销立即生效，每次模型请求再次检查 |
| `expiresAt` | Date | 到期后不能兑换或调用；不能只靠定时清理 |
| `maxSessions` / `usedSessions` | 非负整数 | 控制换取凭据数量，事务增加 |
| `dailyAttemptLimit` | 正整数 | 同一邀请码跨多凭据共享，换凭据不能重置 |
| `createdAt` / `revokedAt` | Date / optional Date | 运维记录，不含收件人姓名 |
| `schemaVersion` | 1 | 迁移标识 |

索引：`_id` 唯一；`status + expiresAt` 用于维护。建议过期或撤销后 30 天清理；该期限内相关凭据必须先失效。不自动向朋友发送邀请码，由负责人分发。

### 4.2 `beta_access_sessions` — 短期访问凭据

| 字段 | 类型 / 约束 | 说明 |
|---|---|---|
| `_id` | string，唯一 | 256 bit 随机不透明 token 的摘要，只在兑换响应返回原 token |
| `inviteId` | string | 指向资格，服务端生成而非信任请求体 |
| `createdAt` / `expiresAt` | Date | 建议有效 8 小时 |
| `status` | active / revoked | 可独立撤销 |
| `cloudConsentVersion` / `cloudConsentAt` | string / Date | 用户明确同意本轮云端处理，与本地记忆授权分开 |
| `schemaVersion` | 1 | 迁移标识 |

索引：`_id`；`inviteId + status`；`expiresAt` 清理。过期 24 小时内清理。前端 token 仅当前页面内存持有，刷新后重新输入邀请码；首版不写 URL、日志或持久本地存储。它是受邀访问身份，不是注册账号。

### 4.3 `quota_windows` — 调用上限

| 字段 | 类型 / 约束 | 说明 |
|---|---|---|
| `_id` | string，唯一且确定 | 环境 + 范围 + 主体摘要 + UTC 窗口起点 |
| `scope` | global_day / invite_day / session_minute / exchange_minute | 总量、资格、瞬时请求、口令尝试分别限制 |
| `subjectDigest` | string | 环境标识 / inviteId / 凭据摘要 / 可信网关来源摘要 |
| `windowStart` / `windowEnd` | Date | 使用服务器 UTC 时间，不采信客户端时间 |
| `used` | 非负整数 | 原子检查并增加，不能先读后无条件覆盖 |
| `expiresAt` | Date | 建议窗口结束后 7 天 |
| `schemaVersion` | 1 | 迁移标识 |

索引：`_id` 原子定位；`expiresAt` 清理。全局/凭据额度从服务端显式配置读取，不允许客户端创建限额。来源摘要只能由已核实的网关字段生成，不能信任任意 `X-Forwarded-For`；缺少可信来源时仍有全环境兑换上限。

### 4.4 `model_requests` — 重复请求控制

| 字段 | 类型 / 约束 | 说明 |
|---|---|---|
| `_id` | string | 资格 + 客户端随机 requestId 的摘要 |
| `inviteId` / `sessionDigest` | string | 来自认证上下文 |
| `payloadDigest` | string | 规范化输入的带密钥摘要，不能存原始 payload |
| `status` | in_progress / finished / failed / unknown | unknown 表示网络或进程退出使结果不可确认 |
| `source` / `reason` | 可选枚举 | model/fallback/safety；timeout/provider_error 等 |
| `createdAt` / `finishedAt` / `expiresAt` | Date | 建议保留 24 小时 |
| `attemptCount` | 0..2 | 仅服务端增加 |

索引：`_id`；`expiresAt`。不保存生成文案用于重放：相同 ID 处理中返回 `REQUEST_IN_PROGRESS`；已结束但浏览器未收到结果返回 `REQUEST_ALREADY_FINISHED`，让用户选择基础模式或明确发起新请求。不能自动再付费调用，也不虚构缓存成功。相同 ID 不同 payload 摘要返回冲突。

### 4.5 `model_attempts` — 每次上游尝试

| 字段 | 类型 / 约束 | 说明 |
|---|---|---|
| `_id` | string | requestId 摘要 + attemptNo，唯一 |
| `requestId` | string | 指向模型请求 |
| `attemptNo` | 1 / 2 | 重试也单独预留额度 |
| `status` | reserved / succeeded / failed / unknown | 无法证明未发送时按已占用额度处理 |
| `createdAt` / `finishedAt` / `expiresAt` | Date | 建议保留 7 天 |
| `latencyMs` / `providerStatus` | number / optional number | 脱敏诊断 |
| `inputTokens` / `outputTokens` | optional 非负整数 | 仅记录供应商真实返回值，未知不记为 0 |
| `reason` | optional 枚举 | 不保存供应商原始错误体 |

索引：`_id`；`requestId + attemptNo`；`expiresAt`。没有用户原文、回复、Authorization 或 API Key。

## 5. 额度和一致性

1. 校验访问资格、凭据、有效期、请求格式与安全边界。
2. 事务内登记 requestId；模型每次尝试前，在另一个短事务内同时核对全局、资格、频率窗口，增加计数并创建 attempt。冲突由有限重试解决，失败则不调用上游。
3. 事务提交后才发起外部模型请求，不能把网络调用放进可能自动重跑的事务回调。
4. 成功/失败单独更新 attempt 与 request 状态；最终记录失败不返还已消耗额度。预留后进程退出也不自动归还，避免账目不明时多次收费。
5. 客户端没有自动重试；服务端最多两次总尝试，每次计入额度；到全局上限停止模型调用。

CloudBase 官方说明服务端 Node SDK 支持事务，事务通过文档 ID 操作；这里据此选择确定性主键及短事务，并仍需在实际环境做并发压测。[事务文档](https://docs.cloudbase.net/database/transaction)

## 6. 权限、删除与部署验收

- 数据库不直接暴露给浏览器；所有读取/计数/撤销操作由服务端验证权限。
- 过期由读取时强制拒绝，另用清理任务删除；不能依赖 TTL 删除是否及时来判断有效期。
- 清除本机记录不会重置云端额度，也不能宣称已删除服务商处理过的数据。云端凭据可撤销，过期技术记录按上述周期清理。
- 必测：两请求同时争夺最后一次额度；事务冲突；服务重启；凭据撤销；同 ID 重复/变更负载；时区跨天；数据库不可用时不调用模型；旧接口不能绕过限额。
- 实施前核实 SDK 版本、索引创建方式、事务返回形态、数据库权限和清理触发器。建库/邀请/撤销/清理脚本见 `scripts/cloudbase-admin.cjs`，权限及索引需按集合清单在平台设置。

## 7. 若需要账号和跨设备同步

这是另一档产品范围，不能简单把本地数组上传。需新增用户身份、设备、独立云存储授权、会话归属、版本冲突、删除标记、撤销令牌和账号注销规则；还需明确原始对话是否允许上云及删除 SLA。用户选定后再给对应表结构与迁移方案。本稿不把这一分支当作已批准。

## 8. 实施说明

[集合与索引清单](../database/cloudbase-schema.json)、[运行部署与验收](backend-deployment-v0.1.md)。实际默认额度建议：全站每日 1,000 次、每邀请每日 20 次、会话每分钟 6 次；全局额度缺失时禁用模型。首版不发送跨会话摘要给模型，历史记忆仍仅在本地规则中使用。
