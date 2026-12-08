<p align="center">
  <a href="README.en.md">English</a> · <strong>简体中文</strong>
</p>

<h1 align="center">dsh-model-rank · 模型排行</h1>

<p align="center">
  <strong>接了一堆模型，到底该用哪个？在 DSH 侧栏里一眼看清。</strong><br>
  <sub>DeepSeek Harness（DSH）侧栏插件：六张公开榜单 + 你自己的本机用量，支持桌面版与 <code>dsh web</code>。</sub>
</p>

<p align="center">
  <a href="https://github.com/Jingxuan-WH/dsh-model-rank/releases/latest"><img src="https://img.shields.io/github/v/release/Jingxuan-WH/dsh-model-rank?label=release" alt="release"></a>
  <a href="https://github.com/Jingxuan-WH/dsh-model-rank/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Jingxuan-WH/dsh-model-rank/ci.yml?label=CI" alt="CI"></a>
  <img src="https://img.shields.io/badge/DSH-0.2.x-4f46e5" alt="DSH 0.2.x">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Jingxuan-WH/dsh-model-rank" alt="License: MIT"></a>
</p>

<p align="center">
  <img src="docs/local.png" alt="本机接入页：渠道接入清单与本机用量仪表盘（示例数据）" width="900">
</p>

## ✨ 亮点

- **一个面板看全六张榜单**：人类盲测、综合智能、任务能力、真实用量、市场份额，各自独立展示，不硬凑「总分」。
- **自动标出你接入的模型**：读取本机 DSH 配置，在每张榜单上标「已接入」，一键只看你能用的。
- **统计你真实的用量**：DSH 和 Claude Code、Codex、Gemini CLI、Qwen Code、OpenCode 的 token 用量与估算花费，可按工具筛选。
- **打开即显示**：宿主每天在后台刷新数据，面板先读本地缓存，不用等网络。
- **零配置、不上传**：不需要 API key，本机数据只读，不离开你的电脑。

## 📸 截图

| 能力榜（LiveBench 2.0） | Arena 对战榜 |
|:---:|:---:|
| <img src="docs/livebench.png" alt="能力榜：官方加权综合分与 7 类分项，已接入模型带标记" width="440"> | <img src="docs/preview.png" alt="Arena 对战榜：人类盲测评分排序，已接入模型带标记" width="440"> |

## 🚀 安装

> **要求**：DSH 0.2.x（已在 0.2.1-rc.5、0.2.3-alpha.2 实测）。DSH 自带的运行时即可，无需另装 Node。

**桌面版**：打开 **设置 → 插件 → 添加插件**，粘贴下面的地址，按提示重启 DSH。

```text
https://github.com/Jingxuan-WH/dsh-model-rank
```

**Web 版（`dsh web`）**：运行下面的命令，然后重启 `dsh web`。

```bash
dsh plugin --profile web add https://github.com/Jingxuan-WH/dsh-model-rank
```

装好后，左侧栏会出现「模型排行」图标，点开能看到七个标签页。升级时重新安装一次即可；卸载在插件页移除，或运行 `dsh plugin --profile web remove dsh-model-rank`。

## 🧭 七个标签页

| 标签页 | 看什么 | 数据来源 |
|---|---|---|
| **Arena 对战** | 人类两两盲测的 Bradley-Terry 评分、置信区间、票数 | [LMArena](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset) |
| **综合智能** | 智能指数（0–100），以及价格、速度、上下文长度、是否开源 | [Artificial Analysis](https://artificialanalysis.ai/models) ¹ |
| **能力榜** | LiveBench 2.0 长任务 / Agent 能力：官方加权综合分 + 各类分项 | [LiveBench](https://livebench.ai/) ¹ |
| **OpenRouter 周 / 月** | 近 7 天 / 30 天真实的 token 用量排行 | [OpenRouter](https://openrouter.ai/rankings) |
| **市场份额** | 各厂商的请求份额（周） | [OpenRouter](https://openrouter.ai/rankings) |
| **本机接入** | 你接入的渠道与模型；用量分「概览」「每日活跃」「模型排行」三个视图 | 你自己的电脑 |

<sub>¹ 只在你的电脑上运行时抓取，不随安装包分发，所以刚装好时这两页可能是空的，等宿主第一次联网刷新后会自动出现。</sub>

各榜单测量的东西完全不同（偏好评分 ≠ 能力指数 ≠ 用量），所以**彼此不可比**，面板不做合并或跨榜排序。所有榜单都支持表头排序和搜索，可以导出当前筛选结果为 CSV。在 Arena、综合智能、能力榜里点击模型行，会打开明细抽屉。

## 📊 本机用量怎么算

| 工具 | 读取位置（只读） |
|---|---|
| DSH | `~/.dsh/sessions/**`；接入清单读 `~/.dsh/profiles/*/cordis.patch.yml`，账户余额读 `~/.dsh/dsh-usage/provider-snapshots.json`（有则显示） |
| Claude Code | `~/.claude/projects/**`（含子代理；支持 `CLAUDE_CONFIG_DIR`） |
| Codex CLI | `~/.codex/sessions/**`、`~/.codex/archived_sessions/**`（支持 `CODEX_HOME`） |
| Gemini CLI | `~/.gemini/tmp/*/chats/` |
| Qwen Code | `~/.qwen/projects/*/chats/`、`~/.qwen/tmp/*/chats/` |
| OpenCode | `~/.local/share/opencode/opencode.db`（支持 `XDG_DATA_HOME`） |

- **视图**：「概览」显示总量、各工具占比、每小时（今日 / 近 7 天）或每天的 token 曲线、按类型的 token 和明细；「每日活跃」是按天的热力图，可按年或按月看，指标可选 tokens、费用或消息数；「模型排行」是原来的 KPI、趋势和可搜索的排行。
- **范围**：今日、近 7 天、近 30 天和全部历史（包括装插件之前的会话），按北京时间自然日分桶。
- **tokens**：分别统计未缓存输入、缓存读、缓存写和输出，四项相加就是总量。同一条记录出现在多个文件里时（比如流式重写、子代理、恢复或分叉的会话），只计一次。
- **花费**：用榜单里 Artificial Analysis 的公开价格乘以 token 用量得到**估算值，不是账单**。「缓存节省」是缓存读取按缓存命中价而不是输入价计费省下的钱，只算 AA 同时给出两种价格的模型。新模型进榜后会自动有价格，不用更新插件；匹配不到价格的模型显示「无价格」，插件不按相近的模型猜价。面板会注明有多大比例的 token 已计价。
- **容错**：没装的工具显示「未检测到」；某个工具的文件损坏只会给一条提示，不影响其它工具。

## 🔒 隐私

- **只读、不上传**：没有遥测，也不需要登录或服务端；聚合结果和导出的 CSV 都只留在你的电脑上。
- **网络**：只有宿主会访问上表列出的公开榜单页面，浏览器里的面板不发起任何外部请求。
- **缓存**：存放在 `~/.dsh/dsh-model-rank/`（可用 `DSH_MODEL_RANK_DATA_DIR` 修改），里面只有聚合后的数字，没有会话原文、账号或 key。卸载插件后缓存仍保留，可以手动删除。

## ❓ 常见问题

<details>
<summary><b>装好了，侧栏里却没有入口？</b></summary>

先重启一次 DSH，再刷新页面。桌面版的 profile 由应用管理，请用应用里的插件页安装；Web 版请确认插件装到了当前使用的 profile。
</details>

<details>
<summary><b>数据多久更新一次？点「刷新数据」为什么没变化？</b></summary>

宿主抓取成功后 24 小时内不会重抓，失败后 2 小时重试；手动刷新至少间隔 10 分钟。每个榜单顶部会显示数据源的版本和同步时间。
</details>

<details>
<summary><b>能力榜的综合分怎么算？</b></summary>

按 LiveBench 官方 `categories.json` 里的权重做加权平均：Long Agentic 为 2.0，Coding 和 Design 各为 1.5，其余类别为 1.0；没有分数的类别不计入分母。官方 `notes.json` 里有一处写成等权，与权重配置不一致，本插件以权重配置为准。
</details>

<details>
<summary><b>为什么我接入的模型没有「已接入」标记？</b></summary>

插件按模型名归一化后匹配榜单（会去掉厂商前缀、日期版本、<code>:free</code> 这类后缀），部分渠道自定义的模型名可能匹配不上。遇到这种情况，欢迎附上模型名提 issue。
</details>

<details>
<summary><b>有英文界面吗？</b></summary>

有。界面语言跟随 DSH：中文环境显示中文，其它语言显示英文。模型名、厂商名和数据源名称不翻译。
</details>

## 🛠️ 开发

插件不需要构建：`lib/index.js` 是宿主端（抓取、快照、本地 RPC），`lib/client.js` 是面板 UI（单文件），`lib/usage*.js` 负责统计本机用量。

```bash
npm install
npm test        # 运行 scripts/validate-*.mjs，全部离线，不读取真实会话
```

完整测试需要 Node 24（CI 上使用的版本）。提交 PR 前请先读 [CONTRIBUTING.md](CONTRIBUTING.md)，里面写有隐私红线和代码约定。

<details>
<summary>环境变量与本地 API</summary>

| 环境变量 | 默认值 | 作用 |
|---|---|---|
| `DSH_MODEL_RANK_DATA_DIR` | `~/.dsh/dsh-model-rank` | 缓存目录 |
| `DSH_MODEL_RANK_REFRESH_MS` | 24h | 抓取成功后的冷却时间 |
| `DSH_MODEL_RANK_RETRY_MS` | 2h | 抓取失败后的重试间隔 |
| `DSH_MODEL_RANK_MIN_GAP_MS` | 10min | 手动刷新的最小间隔 |

本地 RPC 只接受本机回环地址上已认证的连接：`GET /_dsh/dsh-model-rank/{snapshot,status,usage}`，`POST /_dsh/dsh-model-rank/refresh`。带 `{"force":true}` 的强制刷新每小时最多 3 次。
</details>

## 📄 许可与声明

- 代码采用 [MIT](LICENSE) 许可。榜单数据的权利归各数据源：LMArena 与 OpenRouter 数据为 CC BY 4.0；Artificial Analysis 与 LiveBench 的数据只在运行时抓取，不随仓库分发。
- 本项目与上述数据源均无关联。本机用量的日志格式参考了 [Tokdash](https://github.com/JingbiaoMei/Tokdash)（MIT），没有拷贝其代码。
- 截图使用的是示例数据。如果这个插件帮你省了时间，欢迎点个 ⭐。
