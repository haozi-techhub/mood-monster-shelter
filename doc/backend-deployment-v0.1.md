# 后端运行与部署 V0.1

2026-09-24。架构 A 已确认，代码和本地测试已实现；**尚未连接真实 CloudBase、模型或公网域名**。负责人执行真实环境步骤后，在 003 验收中补证据。

## 1. 本机运行（零模型费用）

使用 Node 22+；本次在 Node 25.9.0 验证。根目录执行：

```bash
npm ci
npm ci --prefix cloudfunctions/shelterApi
npm run typecheck
npm run test:agent
npm run test:backend
npm run test:client
npm run test:understanding
npm run build:backend
```

生产云函数需要支持 Node 20+、原生 fetch/AbortController 的运行时；目标区域是否可选该运行时尚待控制台核实。若不可用，先调整兼容层并复测，不直接上线。客户端测试使用 Node 的 registerHooks，需要 Node 22.15+。

默认本地前端：`npm run dev:h5`，打开 `http://127.0.0.1:10086`。

无费用接口联调，分别在两个终端运行：

```bash
npm run dev:api -- --stub-model
```

```bash
TARO_APP_API_BASE_URL=http://127.0.0.1:10087 npm run dev:h5
```

在“我的 → 云端回应”读取说明，使用 **仅本地测试口令** `local-test-invite-not-for-production` 激活。页面明确标记模拟回应。服务只监听 127.0.0.1，数据库在进程内，重启清空，不能用于线上或并发真实性证明。不传 `--stub-model` 时服务默认关闭模型。模拟服务不会读取真实模型环境变量。

### 004 理解能力 P0 · 2026-12-28

直接运行 `npm run test:understanding` 即可在进程内回放合成用例，无需开端口或提供凭据。浏览器联调使用上面的两个本机进程。前端必须重启才会切换网关地址。独立云授权版本为 `cloud-v2`，旧访问凭据失效。HTTP 路径仍为 `/api/v1/agent/turn`。新版请求增加 `understandingVersion: 2`，省略时只保留原文案合约。

- 输入「我想整理书架，总往后挪，只有两分钟」，模拟服务返回固定证据片段与摆正一本书的建议。页面会标注模拟来源。其他普通句子只返回模拟承接语，由共用规则决策。
- 输入「我想写周报，模拟慢回应」，替身延迟约 6.2 秒。5 秒后选择「基础模式继续」，检查迟到结果不会覆盖当前行动。已经发出的云请求即使被界面忽略，后续使用真实模型时仍可能计费。
- 完成联调后关闭两个临时进程，重新执行 `npm run dev:h5` 恢复默认本地入口。模拟脚本、测试口令与内存仓储都不进入云函数部署包。
- 真实接入前关闭模型开关完成连通性验证，核对供应商支持结构化 JSON 和数据留存约定。获得单次测试预算与全局限额授权后，再做真实质量对比。模型每轮正常调用一次，上限 600 个输出 token，结构错误最多再尝试一次，两次分别占额度。

## 2. 真实环境预备

需要环境 ID/区域、已批准域名、模型供应商/具体模型、供应商留存说明、服务端 Key 与预算。Key 在 CloudBase 控制台服务端变量中填入，不发进聊天，不写 TARO_APP_*。

参考 [服务端变量模板](../cloudfunctions/shelterApi/.env.example)：

- `MODEL_ENABLED=false` 是默认值，先无费用连通。
- `GLOBAL_DAILY_ATTEMPT_LIMIT=1000` 是本轮建议日调用硬上限，缺失时关闭模型；按 UTC 日切换。
- 每个邀请码默认 20 次/天，会话每分钟 6 次；模型重试同样计数。1,000 次不是人民币预算，也不是 1,000 段对话。
- `EXCHANGE_MINUTE_LIMIT=30` 为全环境口令兑换保护；不信任任意转发 IP。
- `ACCESS_HMAC_SECRET` 至少 32 字符随机材料，仅服务端保存；更换会使旧邀请和 token 不再匹配。生成与保存都在受信任环境完成。
- `MODEL_API_URL` 只接受 HTTPS，不跟随上游重定向；填完整 Chat Completions 路径。
- `MODEL_PRIVACY_NOTICE` 是实际服务商处理与留存说明，公开返回给用户；不要在此放秘密。缺少此项不能激活云模式。
- `ALLOWED_ORIGINS` 必须精确到前端 origin，多个用逗号分开；不设通配符。
- HTTP 事件使用 `httpMethod/path/headers/body/isBase64Encoded`。网关若带函数路径前缀，配置 `API_BASE_PATH`。需用目标网关真实事件确认映射，不输出用户请求体。

## 3. 数据库建立与权限

部署 CloudBase Node SDK **3.18.3**。适配器根据此版本的 `startTransaction/get/set/commit/rollback` 源码实现；仅事务冲突重试，业务拒绝不重试。真实环境必须验证不存在文档的读取形态和并发冲突行为。

[数据库设计](database-design-v0.1.md) 给出字段与生命周期；[集合清单](../database/cloudbase-schema.json) 给出索引和权限。代码时间字段统一为 UTC Unix 毫秒整数，不混用本地日期字符串。

在已登录且有服务端权限的可信终端配置变量后：

```bash
node scripts/cloudbase-admin.cjs init
```

该脚本只创建集合。若返回已存在或错误会停止，去控制台确认已有状态；不会覆盖已有记录。**必须在控制台将五个集合客户端读写权限均设为 false，并建立清单索引**。本轮没有伪装成自动完成这些平台设置。

邀请操作（不向朋友自动发消息）：

```bash
INVITE_OUTPUT_FILE=/private/tmp/mms-invite.txt node scripts/cloudbase-admin.cjs invite
```

原始随机口令仅写入新建的 0600 文件，不写日志；重复路径会拒绝覆盖。负责人通过自己的渠道分发，分发后删除本地秘密文件。若建库失败，文件中口令尚无效。日志只展示不可直接用于访问的摘要 ID。

```bash
INVITE_DIGEST=待撤销摘要 node scripts/cloudbase-admin.cjs revoke
node scripts/cloudbase-admin.cjs cleanup
```

清理每集合每条件最多 100 条；可重复执行，也可在受信任环境每日调度。**本轮未创建定时器**。token 到期始终在请求时验证，不依赖清理任务。云端日志不记录请求体、邀请码、token、Key、原话或上游错误体；同时检查网关/平台访问日志配置，避免平台自行收集请求正文。

## 4. 部署顺序与不可跳过的验收

1. `npm run build:backend` 生成 `dist/cloudfunctions`；其中不含本地模拟仓储或测试。上传 `shelterApi`，在平台安装锁定依赖，配置受信任运行身份和上述变量。平台函数超时至少 30 秒，服务代码整体回应截止为 22 秒，上游每次最多 10 秒。
2. **先替换或停用线上旧 `runActionAgent` 的付费实现，以及旧 `analyzeMood`**。新源码前者明确拒绝、后者只返回规则结果。不能留下绕过额度的旧部署。
3. 配置 HTTPS 网关到 `shelterApi.main`。请求 `GET /api/v1/status` 应为协议 1、cloudAvailable=false；未知路径/无凭据请求被拒绝。先完成 CORS、权限、事务并发和数据库故障测试。
4. 在后台发放随机邀请；完成模型/价格/留存说明与费用上限确认后才设 `MODEL_ENABLED=true`，进行少量真实模型与故障样本验收。网络成功和模拟成功分别记证据。
5. 前端唯一新增公开配置：`TARO_APP_API_BASE_URL=https://已批准的网关前缀 npm run build:h5`。小程序使用相同 HTTP 服务，需在小程序平台配置合法 request 域名，并用真实设备验证。
6. 公网静态部署和朋友设备体验完成后，才可标记为在线内测可用。至少覆盖：主动激活、拒绝本地记忆、两轮追问、计时完成、断网基础模式继续、退出、真实模型来源和分享。

真实数据库重点：20 个并发请求争夺最后 1 次额度，重启不恢复日额度，双凭据共享邀请额度，数据库失败不调模型，同 ID 不同负载返回 409，过期邀请与凭据均拦截。内存替身通过不能替代这些检查。

## 5. 停用与回滚

先关闭 MODEL_ENABLED 并发布配置以停止新增模型请求，再回滚 API/前端；不能回滚到不受保护的旧付费函数。清理任务和删除记录不用于额度退款。已发往供应商的在途请求无法保证撤回，预留额度不退，避免重复计费。本地用户记录保留原格式，不做破坏性迁移。
