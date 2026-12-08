<p align="center">
  <strong>English</strong> · <a href="README.md">简体中文</a>
</p>

<h1 align="center">dsh-model-rank</h1>

<p align="center">
  <strong>A dozen models wired up. Which one should you use? See it at a glance in the DSH sidebar.</strong><br>
  <sub>A sidebar plugin for DeepSeek Harness (DSH): six public leaderboards plus your own local usage, in the desktop app and <code>dsh web</code>.</sub>
</p>

<p align="center">
  <a href="https://github.com/Jingxuan-WH/dsh-model-rank/releases/latest"><img src="https://img.shields.io/github/v/release/Jingxuan-WH/dsh-model-rank?label=release" alt="release"></a>
  <a href="https://github.com/Jingxuan-WH/dsh-model-rank/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Jingxuan-WH/dsh-model-rank/ci.yml?label=CI" alt="CI"></a>
  <img src="https://img.shields.io/badge/DSH-0.2.x-4f46e5" alt="DSH 0.2.x">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Jingxuan-WH/dsh-model-rank" alt="License: MIT"></a>
</p>

<p align="center">
  <img src="docs/local.png" alt="Local tab: connected providers and the local usage dashboard (demo data)" width="900">
</p>

## ✨ Highlights

- **Six leaderboards in one panel**: blind human votes, an intelligence index, task capability, real usage and market share. Each stays on its own tab, with no made-up "overall score".
- **Your models are marked**: it reads your local DSH config and tags connected models on every board, so you can filter to the ones you can use.
- **Your real usage**: token usage and estimated cost from DSH, Claude Code, Codex, Gemini CLI, Qwen Code and OpenCode, with a per-tool filter.
- **Opens instantly**: the host refreshes data daily in the background, and the panel renders from local cache without waiting on the network.
- **No setup, nothing uploaded**: no API key needed; local data is read-only and never leaves your machine.

## 📸 Screenshots

| Capability (LiveBench 2.0) | Arena |
|:---:|:---:|
| <img src="docs/livebench.png" alt="Capability board: official weighted overall score plus 7 categories, connected models marked" width="440"> | <img src="docs/preview.png" alt="Arena board: blind human ratings, connected models marked" width="440"> |

## 🚀 Install

> **Requires** DSH 0.2.x (tested on 0.2.1-rc.5 and 0.2.3-alpha.2). The runtime bundled with DSH is enough, so you don't need to install Node separately.

**Desktop app**: open **Settings → Plugins → Add plugin**, paste the address below, then restart DSH when asked.

```text
https://github.com/Jingxuan-WH/dsh-model-rank
```

**`dsh web`**: run the command below, then restart `dsh web`.

```bash
dsh plugin --profile web add https://github.com/Jingxuan-WH/dsh-model-rank
```

A "Model Rank" icon then appears in the left sidebar; open it to see seven tabs. To upgrade, install again. To uninstall, remove the plugin on the Plugins page, or run `dsh plugin --profile web remove dsh-model-rank`.

## 🧭 The seven tabs

| Tab | What it shows | Source |
|---|---|---|
| **Arena** | Bradley-Terry ratings from blind pairwise human votes, with confidence intervals and vote counts | [LMArena](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset) |
| **Intelligence** | Intelligence Index (0–100), with price, speed, context length and open weights | [Artificial Analysis](https://artificialanalysis.ai/models) ¹ |
| **Capability** | LiveBench 2.0 long-task / agent capability: the official weighted overall score and each category | [LiveBench](https://livebench.ai/) ¹ |
| **OpenRouter Week / Month** | Real token usage over the last 7 / 30 days | [OpenRouter](https://openrouter.ai/rankings) |
| **Market Share** | Weekly request share by vendor | [OpenRouter](https://openrouter.ai/rankings) |
| **Local** | Your connected providers and models; usage in three views: Overview, Daily activity and Model ranking | Your own machine |

<sub>¹ Fetched only at runtime on your machine and never shipped in the package. These two tabs may be empty right after install and fill in after the host's first successful refresh.</sub>

The boards measure different things (preference ≠ capability index ≠ usage), so **they are not comparable**, and the panel never merges or cross-ranks them. Every board can be sorted by its column headers and searched, and you can export the current filtered view as CSV. Clicking a model row in Arena, Intelligence or Capability opens a detail drawer.

## 📊 How local usage is counted

| Tool | Where it reads (read-only) |
|---|---|
| DSH | `~/.dsh/sessions/**`; connected models come from `~/.dsh/profiles/*/cordis.patch.yml`, and account balances from `~/.dsh/dsh-usage/provider-snapshots.json` when that file exists |
| Claude Code | `~/.claude/projects/**` (subagents included; honors `CLAUDE_CONFIG_DIR`) |
| Codex CLI | `~/.codex/sessions/**`, `~/.codex/archived_sessions/**` (honors `CODEX_HOME`) |
| Gemini CLI | `~/.gemini/tmp/*/chats/` |
| Qwen Code | `~/.qwen/projects/*/chats/`, `~/.qwen/tmp/*/chats/` |
| OpenCode | `~/.local/share/opencode/opencode.db` (honors `XDG_DATA_HOME`) |

- **Views**: Overview shows the total, share by tool, a tokens-per-hour (today / last 7 days) or per-day chart, tokens by type and a details table. Daily activity is a heatmap by day, by year or by month, for tokens, cost or messages. Model ranking is the earlier KPI, trend and searchable ranking.
- **Ranges**: today, the last 7 days, the last 30 days, and all history (including sessions from before you installed the plugin). Days are calendar days in Asia/Shanghai time.
- **Tokens**: uncached input, cache reads, cache writes and output are counted separately, and the total is their sum. A record that shows up in several files (streaming rewrites, subagents, resumed or forked sessions) is counted once.
- **Cost**: the Artificial Analysis public price from the leaderboard snapshot × your token usage. This is an **estimate, not a bill**. "Cache savings" is what cache reads saved by being billed at the cache-hit price instead of the input price, counted only for models where AA lists both prices. New models get a price as soon as they enter the snapshot, with no plugin update. Models without a matching price show "no price"; the plugin never guesses one from a similar model. The panel also shows what share of your tokens is priced.
- **Failures**: a tool that isn't installed shows as "not detected". If one tool's files are broken, you get a warning and the other tools are unaffected.

## 🔒 Privacy

- **Read-only, nothing uploaded**: no telemetry, login or server. Aggregates and CSV exports stay on your machine.
- **Network**: only the host visits the public leaderboard pages listed above. The panel in the browser makes no external requests.
- **Cache**: stored in `~/.dsh/dsh-model-rank/` (change it with `DSH_MODEL_RANK_DATA_DIR`). It holds aggregated numbers only, with no session text, accounts or keys. The cache stays after you uninstall, and you can delete it by hand.

## ❓ FAQ

<details>
<summary><b>I installed it but there's no sidebar entry.</b></summary>

Restart DSH once, then reload the page. The desktop app manages its own profile, so install from its Plugins page. With `dsh web`, make sure you installed into the profile you are using.
</details>

<details>
<summary><b>How often does data update? Why did "Refresh" change nothing?</b></summary>

After a successful fetch, the host waits 24 hours before fetching again; after a failure, it retries in 2 hours. Manual refreshes must be at least 10 minutes apart. The top of each board shows its source version and sync time.
</details>

<details>
<summary><b>How is the Capability overall score computed?</b></summary>

It is a weighted mean using the weights in LiveBench's official `categories.json`: 2.0 for Long Agentic, 1.5 each for Coding and Design, and 1.0 for the rest. Categories without a score are left out of the denominator. The official `notes.json` says all suites count equally, which contradicts that file; this plugin follows the weights.
</details>

<details>
<summary><b>Why isn't one of my models marked as connected?</b></summary>

Matching uses normalized names (vendor prefixes, date versions and suffixes like <code>:free</code> are stripped), so a provider's own custom model name may not match. If that happens, please open an issue with the model name.
</details>

<details>
<summary><b>Is there a Chinese UI?</b></summary>

Yes. The UI follows the DSH language: Chinese for `zh*`, English for everything else. Model, vendor and source names are not translated.
</details>

## 🛠️ Development

The plugin has no build step. `lib/index.js` is the host side (fetching, snapshots, local RPC), `lib/client.js` is the panel UI (a single file), and `lib/usage*.js` handles local usage.

```bash
npm install
npm test        # runs scripts/validate-*.mjs, fully offline, never reads real sessions
```

The full suite needs Node 24, the version CI uses. Before opening a PR, read [CONTRIBUTING.md](CONTRIBUTING.md), which covers the privacy rules and code conventions.

<details>
<summary>Environment variables and local API</summary>

| Variable | Default | Purpose |
|---|---|---|
| `DSH_MODEL_RANK_DATA_DIR` | `~/.dsh/dsh-model-rank` | Cache directory |
| `DSH_MODEL_RANK_REFRESH_MS` | 24h | Cooldown after a successful fetch |
| `DSH_MODEL_RANK_RETRY_MS` | 2h | Retry delay after a failure |
| `DSH_MODEL_RANK_MIN_GAP_MS` | 10min | Minimum gap between manual refreshes |

The local RPC accepts only authenticated connections on loopback: `GET /_dsh/dsh-model-rank/{snapshot,status,usage}` and `POST /_dsh/dsh-model-rank/refresh`. A forced refresh with `{"force":true}` is allowed at most 3 times an hour.
</details>

## 📄 License and notices

- Code is [MIT](LICENSE). Leaderboard data belongs to its sources: LMArena and OpenRouter data are CC BY 4.0; Artificial Analysis and LiveBench data are fetched only at runtime and never shipped in this repository.
- This project is not affiliated with any of these sources. Local usage log formats were informed by [Tokdash](https://github.com/JingbiaoMei/Tokdash) (MIT); none of its code is copied.
- Screenshots use demo data. If this plugin saves you time, a ⭐ is appreciated.
