# 心情怪兽收容所

**[打开在线体验](https://mood-monster-shelter.vercel.app/)** · 电脑和手机浏览器均可使用，无需登录。当前使用本地规则，未接入真实模型。记录按授权保存在当前浏览器中，朋友打开首页看不到你的记录。

一款面向年轻人的轻量情绪与行动陪伴 Agent：输入一句当前状态，由紫色收容员补齐必要信息、捕获固定体系内的心情怪兽，并陪用户完成一个能立刻开始的小动作。

当前产品与技术基线见 [`doc/mood-monster-agent-v0.4-plan.md`](doc/mood-monster-agent-v0.4-plan.md)，页面视觉与适配基线见 [`doc/mood-monster-visual-design-guidelines-v0.1.md`](doc/mood-monster-visual-design-guidelines-v0.1.md)。

## 当前新增目标与开发流程

2026-08-26 起按 [SDD 流程](specs/README.md) 开发。当前新增目标是 [Web 朋友内测版](specs/001-web-friends-beta/spec.md)：复用 Taro H5，接通受保护的真实模型调用，并交付可访问的链接。

**2026-12-27 复测通过，电脑和手机布局的 H5 均可在本机使用。** 启动后打开 [心情怪兽收容所](http://127.0.0.1:10086/)。本地模式用规则选择怪兽和行动，无需账号、云环境或模型密钥。已验证中断后继续、行动与照顾两条路径、记录授权、PNG 下载。详见 [本轮验收记录](specs/003-usable-release/acceptance.md#2026-12-27-缺陷复测)。

[可用性完善与后端设计](specs/003-usable-release/spec.md) 已有受保护 HTTP 接口，本机联调用模拟服务。真实 CloudBase、模型和微信真机仍待验收。[004 理解能力 P0](specs/004-ai-understanding/acceptance.md) 已完成本机开发和零费用模拟联调。2026-12-30 起 Vercel 关联 GitHub 的 `main` 分支，按 [vercel.json](vercel.json) 仅发布 `dist/h5`，构建时将云端接口地址留空。另行同意后，受保护的接口可接收模型提出的事实、卡点、问题和动作候选，由程序核对依据、选择怪兽和时长。只在点击后计时。

**建议先试一次改口。** 输入「我想写周报，但一直拖延」，在行动卡点「理解偏了」，再输入「其实周报已经写完了，我只想检查数字，只有两分钟」。应撤下写作建议，改为核对一个数字。输入「我就想吐槽两句，先别给建议」可以只说一句就结束。

用户已确认 CloudBase 云函数模块化单体 + 文档数据库 + HTTP，无账号、本机记录。[数据模型](doc/database-design-v0.1.md)、[架构决策](doc/backend-architecture-review-v0.1.md)、[运行与部署](doc/backend-deployment-v0.1.md)、[验收记录](specs/003-usable-release/acceptance.md)。代码完成、本地测试和真实上线分别记录。

## 当前完成内容

- 首页输入、快捷情绪、热门怪兽与自定义底部导航
- 每轮只追问必要信息，支持改口、短倾诉、暂停、切换照顾或行动、调整时长和主动评价
- 捕获动画与分阶段加载文案
- 16 只固定怪兽的本地规则匹配
- 情绪类先照顾、借口/混合类直接行动的双路径编排
- 30 秒 / 2 分钟 / 5 分钟 / 10 分钟微行动、可靠计时、完成反馈与最多两次自动降阶
- 今日怪兽卡、借口死亡证明、怪兽出院证明
- Canvas 分享图按允许的任务类别、通用文案和实际时长生成，草稿暂存 30 分钟
- 本地图鉴、行动记录详情、14 天任务调整时间线与过期摘要视图
- 完成 3 次后解锁的真实自然周行动洞察
- 14 天本地完整会话、长期结构化摘要、记忆授权与一键清理
- 高风险输入安全回应，不生成娱乐化怪兽结果
- CloudBase `shelterApi`：独立云授权、邀请码、短期凭据、事务额度、幂等与版本化理解结果校验
- 旧 `runActionAgent` 禁用，`analyzeMood` 只保留无费用规则兼容输出
- 云失败可明确选择本地继续；按条标记回应来源
- 不包含原始对话的本地指标事件队列
- 微信小程序与 H5 双端构建

## 技术栈

- Taro 4.2 + React 18 + TypeScript
- Less 自定义视觉系统
- 微信小程序与 H5 共用代码；当前新增 Web 朋友内测交付，具体状态见上方 SDD 规格
- CloudBase Cloud Functions
- Taro Storage / 微信 Storage
- 小程序 Canvas 分享卡

模型 API Key 只能配置在 CloudBase 云函数环境变量中，前端不会直接调用大模型。

## 本地运行

已有依赖时，在项目根目录运行以下命令即可体验网页。

```bash
npm run dev:h5
```

首次安装请先在根目录执行 `npm ci`。要运行完整测试或联调模拟后端，还需执行 `npm ci --prefix cloudfunctions/shelterApi`。本轮验证使用 Node.js 25.9.0，测试使用 Node.js 的 TypeScript 加载与模块注册接口。

1. 打开 [本机网页](http://127.0.0.1:10086/)，选择「我又拖延了」并点击「开始收容」。
2. 选择记忆方式。允许记忆后可以刷新续做。「仅完成这一次」不留长期记录，完成后分享草稿暂存 30 分钟。
3. 点击「直接给我方案」查看明日鸽子怪的第一步。可选「换一步」或「太难了」。计时后确认达到完成标准，再生成出院证明。

开发服务只监听本机 `127.0.0.1:10086`。宽度达到 1024 CSS px 时显示桌面工作室，较窄视口使用手机布局。H5 开发输出在 `dist/h5-dev`，正式构建在 `dist/h5`，两者分开。H5 重启会重新编译页面配置，首次打开可能多等几秒。

### 微信小程序

```bash
npm run dev:weapp
```

将项目根目录导入微信开发者工具，`miniprogramRoot` 已配置为 `dist/weapp/`。

## 构建

```bash
npm run typecheck
npm run test:agent
npm run test:backend
npm run test:client
npm run test:understanding
npm run build:backend
npm run build:weapp
npm run build:h5
```

## CloudBase 接入

按 [后端部署手册](doc/backend-deployment-v0.1.md) 建库、配置权限、替换旧函数、发布受保护 API。服务端默认关闭模型，建议全站每天 1,000 次模型尝试、邀请码每天 20 次；真实模型和预算尚待配置。

本地零费用接口联调：先 `npm ci --prefix cloudfunctions/shelterApi`，运行 `npm run dev:api -- --stub-model`；另一终端运行 `TARO_APP_API_BASE_URL=http://127.0.0.1:10087 npm run dev:h5`。测试邀请码和限制见部署手册，不能部署模拟服务到公网。

前端只配置公开的 `TARO_APP_API_BASE_URL`，不再使用 Taro.cloud 调用旧函数。

## 角色素材

- 小程序运行时素材：`src/assets/monsters/`，已缩放以控制主包体积。
- 高清透明 PNG 原稿：`artwork/monsters/`。
- 统一生成规范与角色提示词：[PROMPTS.md](artwork/monsters/PROMPTS.md)。
- 首页品牌标题固定使用 `src/assets/brand/home-wordmark.png`，不得用普通字体或 CSS 文字重绘；视觉规则见设计规范。
- 项目仍保留 ZCOOL KuaiLe 精简字体子集及 SIL Open Font License 1.1 授权文件：`src/assets/fonts/ZCOOL-KuaiLe-OFL.txt`。

当前微信小程序构建产物约 1.8 MB。若后续增加更多动作、皮肤或海报大图，建议把高清素材迁移到 CloudBase Storage，仅在主包保留低分辨率占位图。

## 目录

```text
src/
  pages/          首页 / Agent / 加载 / 结果 / 分享 / 图鉴 / 行动详情 / 发现 / 我的
  components/     页面头部、底部导航、品牌与角色卡片
  data/           固定 16 只怪兽规则表
  services/       Agent 编排、云函数接口、本地记忆、指标与兼容分析服务
  types/          Agent 状态、槽位、动作、会话和记忆类型
  utils/          安全输入识别
  assets/         运行时角色素材
cloudfunctions/
  shelterApi/     受保护 HTTP API、事务仓储、模型适配
  analyzeMood/    无模型费用的旧格式兼容入口
  runActionAgent/ 禁用的旧入口
database/         CloudBase 集合、索引、权限清单
scripts/          本地联调、后端打包、数据库运维
artwork/
  monsters/       高清透明角色原稿与提示词
doc/
  mood-monster-agent-v0.4-plan.md  当前迭代执行基线
  mood-monster-visual-design-guidelines-v0.1.md  视觉设计与手机适配基线
```
