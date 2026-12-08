# Changelog

本项目所有值得注意的变更记录在这里。格式参考
[Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循
[Semantic Versioning](https://semver.org/lang/zh-CN/)。

## [Unreleased]

## [0.5.0] - 2026-12-08

### Added

- **本机用量的三个视图**：「本机接入」的用量区分成「概览」「每日活跃」「模型排行」，选择会被记住。
  - 「概览」：大号总量与会话数；逐工具的会话数、tokens、占比和估算费用（点一行只看该工具）；今日 / 近 7 天按小时、近 30 天 / 全部按天的 token 曲线，每个工具一条线；处理的 token、缓存的输入、未缓存的输入、输出与缓存节省（估算）；按类型的 token 条；明细表可按模型或按时间看。
  - 「每日活跃」：按天的热力图，按年（GitHub 式日历）或按月看，指标可选 tokens、费用或消息数，可前后翻年 / 月。
  - 「模型排行」：原来的 KPI 卡、趋势、渠道分布和可搜索的模型排行。
- 宿主 `/usage` 新增 `byHour`（近 7 天 168 个小时桶，按工具拆分）、`calendar`（全部历史里有用量的每一天）和 `cacheSavingsUsd`（缓存读按缓存命中价计费省下的钱，只算 AA 同时给出输入价和命中价的模型，否则为 null）；逐工具视图同样带这些字段。

## [0.4.0] - 2026-12-03

### Added

- **本机所有 AI 编程工具的用量**：「本机接入」的用量仪表盘除 DSH 会话外，还只读统计 Claude Code（`~/.claude/projects`）、Codex CLI（`~/.codex/sessions`、`archived_sessions`，含 `.jsonl.zst`）、Gemini CLI（`~/.gemini/tmp/*/chats`）、Qwen Code（`~/.qwen/projects/*/chats`）与 OpenCode（`opencode.db`，旧版消息文件兜底）。新增按工具筛选、「按工具分布」、排行行内的来源工具标签与逐工具的统计详情；跨文件去重（流式写入、子代理、恢复 / fork 副本）。费用仍只按榜单快照里的 AA 价格匹配，新模型进快照即自动有价，匹配不到显示「无价格」。某个工具缺失或文件损坏只影响它自己（给 warning）。日志格式参考 [Tokdash](https://github.com/JingbiaoMei/Tokdash)（MIT），未拷贝代码。磁盘缓存版本升到 2（升级后首次读取会重建一次）。
- **英文界面**：面板全部界面文案（标签页、表头、提示、空态、按钮、aria-label、刷新反馈、明细抽屉、CSV 表头）
  改由内置的 zh / en 字符串表提供。语言跟随 DSH：优先读宿主 `locale` 服务（`getSnapshot().active`，通过
  `ctx.inject(['locale'])` 可选接入，旧宿主没有该服务时面板照常工作），其次 `<html lang>`、`navigator.language`，
  都读不到时用中文；`zh*` 为中文，其它语言为英文。宿主切换语言后面板与侧栏入口提示随之更新。
- 日期、票数等格式随界面语言（英文显示「Dec 3」「12.3K」，中文仍为「12月3日」「1.2万」）；按天分桶仍按 Asia/Shanghai。
- 宿主半边生成的提示（本机用量 warnings、数据源刷新失败 / 快照写入失败横幅）由客户端按固定句式识别后翻译；认不出的句子原样显示，
  中文界面显示不变。已知缺口：公开数据源抓取失败时的底层诊断信息仍原样透传。
- 在真实 DSH（0.2.x 桌面版）里中英文各走查一遍后顺带修正：「全部」卡片的「需联网刷新后估算」徽标在英文下换行撑高卡片
  （改用短标签）；明细抽屉底部说明文字贴边（补内边距）；智能指数表无价格 / 免费时仍显示「每 1M tokens」；能力榜说明行
  露出内部标记 `weighted-mean`；「该范围内还没有 渠道用量」多余空格；快照写盘失败横幅前缀重复（「快照写入失败：快照写盘失败：…」）。

### Changed

- 重写中英文 README：按「亮点 → 截图 → 安装 → 七个标签页 → 本机用量 → 隐私 → 常见问题 → 开发」组织，去掉重复内容和过时的路线图，常见问题与开发细节默认折叠。

### Fixed

- **刷新竞态**：手动刷新会作废之前发出的榜单请求，打开面板时的旧响应（成功或失败）不再覆盖刷新结果和本地缓存；
  连点「刷新数据」只提交一次。刷新被拒、或响应不带快照时，首次加载也会结束，不会一直停在加载态。
- **跟踪宿主刷新**：宿主正在刷新、或仍是内置快照时，面板每 5 秒查一次（最多 2 分钟），之后每 60 秒查一次；
  轮询只在上一个请求结束后才开始计时；页面隐藏时不轮询，回到可见时补查一次。
- 「上一次刷新还在进行中」改为保持显示，直到宿主刷新完成，再提示「榜单已更新」；此前 4.2 秒后就消失了。

### Tests

- CI 安装锁定的测试依赖（React 18 + react-test-renderer），用 `npm test` 跑全部离线回归，不再只查语法。
- 新增回归：快照同步与刷新竞态、500 个模型的接入清单交互、动效与明细抽屉生命周期。
- `validate-client` 的输出改写到系统临时目录，不再写进仓库。
- 界面相关回归（`validate-client` / `validate-local` / `validate-local-interactions` / `validate-snapshot-sync`）
  改为按当前语言从字符串表取期望文案，并在 zh、en 两种语言下各跑一遍；新增英文渲染下「除数据原文外无中日韩字符」的断言
  （覆盖 7 个标签页、空态、错误横幅与各来源的明细抽屉），以及 zh/en 键与占位符一致、语言判定顺序等单元断言。
- 以上是离线回归，不能代替在真实 DSH 里用浏览器验收（截图、深浅色、帧率）。

## [0.3.0] - 2026-11-25

- 本机接入清单移至页首。每个渠道预览 3 个模型，按需展开、翻页；支持跨渠道搜索模型名称与 ID，用量为空时仍能浏览接入清单。
- 模型用量排行每页 10 行，公开榜单位置按需显示。窄面板保留排行榜排序，搜索可直接清空并继续输入。
- 适配 DSH 0.2.3 的认证路由，修复新宿主读取榜单和用量时的 HTTP 500。
- 统一标签切换、展开、按下和抽屉进退的节奏；关闭明细后焦点回到原行。「减少动态效果」覆盖抽屉、骨架屏与加载图标。

## [0.2.1] - 2026-11-01

### Fixed

- **市场份额页行样式塌陷（v0.2.0 回归）**：市场份额每一行同时需要布局类 `.mrr-share` 与可点击类
  `.mrr-row-clickable`，但行属性展开让后者覆盖了前者，导致行退化为块级堆叠、份额条消失。
  已合并类名修复，并在 `validate-client` 增加 SSR 回归断言（行样式类必须并存、份额条/数值存在）。
- 本次为纯客户端修复，数据口径与宿主侧行为不变；已安装用户刷新页面或重启 DSH 后生效。

## [0.2.0] - 2026-11-01

> 功能大版本 + 数据/隐私口径调整；各榜单的**计算方法未变**（新增的能力榜是独立口径）。

### Added

- **能力榜（LiveBench 2.0）——第 7 个标签页**：LiveBench 2.0 长任务 / Agent 能力榜，
  官方**加权综合分**（权重取自官方 `categories.json`，缺失套件不计入分母）+ 7 类分项
  （Long Agentic / Reasoning / Coding / Browser / Data Analysis / Research / Design）。
  面板显示当前 LiveBench release；支持搜索、仅看已接入、排序、CSV 导出与明细抽屉。
  数据**仅在本机运行时抓取，不随仓库 / 安装包分发**，宿主首次联网刷新成功后出现。
- **本机用量仪表盘**（位于「本机接入」标签页内；tab 名保持「本机接入」，页面内区块标题为「本机用量」）：
  - KPI 卡片：今日 / 近 7 天 / 近 30 天 / 累计的 tokens、**估算**花费、调用次数；
  - 范围切换（今日 / 近 7 天 / 近 30 天 / 全部，只切本地数据）；
  - 「我的模型用量排行」：按 tokens 排序，附占比条、AA 智能指数与 OpenRouter 周榜位次（能匹配到时）；
  - 厂商（provider）用量分布、近 14 天 token 趋势、provider 接入卡片；
  - 本机存在 `dsh-usage` 账户快照时，展示渠道余额 / 套餐窗口（只读、可选）；
  - 统计口径：只读本机会话日志，按 **Asia/Shanghai 自然日**分桶；统计覆盖宿主能读到的全部会话日志
    （含插件安装前的历史；旧日志清理后对应数字减少）；费用按 Artificial Analysis 公开价估算并显示
    **定价覆盖度**，无公开价的模型显示「—」（不用 0 冒充）。
- 新增宿主 RPC `GET /_dsh/dsh-model-rank/usage`（本地聚合，带磁盘增量缓存）。
- **模型明细抽屉**：点击 Arena / 综合智能 / 能力榜 的模型行查看分项、价格速度与本机用量。
- **CSV 导出**：每个榜单导出**当前筛选结果**（本地生成、带 UTF-8 BOM，Excel 打开中文不乱码）。
- **数据源状态条**：每个榜单头部显示来源、版本 / 同步时间与 stale 提示。
- 仓库补充 `README.en.md`、`CONTRIBUTING.md`、本 `CHANGELOG.md`、Issue/PR 模板。
- 新增轻量 CI（`.github/workflows/ci.yml`）：语法检查 + manifest/内置快照隐私自检，不联网、不装依赖。

### Changed

- 「本机接入」标签页内新增本机用量仪表盘（tab 名保持「本机接入」），接入清单保留。
- 视觉改版：更克制的排行视觉、粘性表头、窄屏表格转卡片、跟随 DSH 明暗主题 token；
  明细抽屉随视觉重构上线。
- 榜单通用交互：支持表头排序；每个榜单可导出当前筛选结果。
- README 重构为中文主 + 英文（`README.en.md`），补充数据口径、隐私说明、常见问题与路线图。
- 宿主运行时要求 `node:zlib` 的 zstd 解码能力：`engines.node` 提升为 **>= 22.15.0**；
  更低版本会跳过 `.zstd` 压缩会话日志并给出 warning（未压缩日志不受影响）。

### Removed / 数据与隐私

- **内置兜底快照（随仓库 / 安装包分发）不再包含 Artificial Analysis（AA）数据、本机 provider/model
  清单与 `local` 标记。** 内置快照只保留 LMArena 与 OpenRouter 数据；**0.1.0 的内置快照曾包含 AA
  数据，0.2.0 起移除**。
- Artificial Analysis 数据仅在本机插件运行时抓取并缓存于本机，不再随仓库 / 安装包分发；
  「综合智能」页在首次运行时抓取成功前可能为空，属预期。
- LiveBench 能力榜数据同样仅在本机运行时抓取，**从不随包分发**。
- 仓库内测试数据、截图一律使用示例数据（`demo-*`），不含真实 provider/模型/会话信息。
- 代码许可（MIT）与数据许可相互独立；四类公开数据（LMArena / AA / LiveBench / OpenRouter）
  口径互不可比，插件不做跨榜合并或总分。

### Fixed

- 宿主调度：启动/重启后的首个检查不再绕过 24h 冷却；抓取失败按 2h 退避重试；内置快照首次安装仍允许立即刷新一次。
- 空数据/异常数据不再白屏：面板增加错误边界与逐 tab 降级，`aa=null`、`models=[]`、行数据非数组等场景都有明确空态与重试入口。
- RPC 语义：未知方法 404、方法不符 405（带 `Allow`）、畸形 URL 400、保留 401/403、响应防二次写、body 超限先 pause 再 413、尾斜杠归一。
- 刷新保护：`POST /refresh` 的 `force` 刷新增加绝对频率上限（每小时最多 3 次），超出返回 `force-limited` 与重试时间；客户端有对应提示。
- 解析器健壮性：OpenRouter 改按表头列名映射（列漂移/乱序不再产生错位行）、表格识别放宽；AA `initialModels` 空格变体可解析；Arena rank 统一数字、asOf 取最新发布日期；涨跌箭头全变体兼容；作者名规范化（如 Z.ai→zhipu）。
- 数据源适配：Arena 改用 Hugging Face datasets-server `/rows` 分页 + 本地分类筛选（原 `/filter` 端点自 2026-11 起对匿名请求返回 422），增加单源 40s 预算与逐页降级，避免上游端点变更导致整源失效。
- 中文与 Unicode 搜索/匹配：名称归一化改为 NFKC + Unicode 字母数字（CJK 关键词可命中）。
- 体验与无障碍：刷新结果提示明确（节流/忙/force 上限/失败）、数据源状态条 `role=status`、错误横幅 `aria-live`、标签页 `←→`/`Home`/`End` 键盘导航。
- 验证脚本：`validate-host` / `validate-client` 去掉硬编码本机路径（可在任意目录运行）；新增离线 `validate-parsers.mjs`，`validate-usage` / `validate-livebench` 断言扩充。

## [0.1.0] - 2026-11-01

首个公开版本。

### Added

- DSH 侧栏「模型排行」面板（`main` slot）与侧栏入口（`sidebar.panellist`）。
- 六个标签页：Arena 对战（LMArena 盲测 Bradley-Terry 评分）、综合智能（Artificial Analysis
  智能指数）、OpenRouter 周榜、OpenRouter 月榜、市场份额、本机接入。
- 宿主侧每日快照管线：抓取 LMArena 官方 HF 数据集、Artificial Analysis 页面数据、
  OpenRouter rankings 页面表格；成功冷却 24h、失败 2h 重试、手动刷新 10 分钟节流。
- 内置兜底快照 `data/snapshot.json`；面板先读浏览器缓存立即渲染，再与 RPC 快照对齐。
  注意：该版本的**内置快照曾包含 Artificial Analysis 数据**，0.2.0 起移除。
- 本机模型高亮：读取 `DSH_HOME/profiles/*/cordis.patch.yml` 的 `llm-pi-ai` 清单并做名称归一化匹配。
- RPC：`GET /_dsh/dsh-model-rank/snapshot`、`GET /_dsh/dsh-model-rank/status`、
  `POST /_dsh/dsh-model-rank/refresh`。
- 环境变量：`DSH_MODEL_RANK_DATA_DIR`、`DSH_MODEL_RANK_REFRESH_MS`、
  `DSH_MODEL_RANK_RETRY_MS`、`DSH_MODEL_RANK_MIN_GAP_MS`。
