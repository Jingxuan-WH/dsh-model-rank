window.__ModuleLoader__.load({ id: "dsh-model-rank", factory: (require) => {
  var module = { exports: {} }; var exports = module.exports;
  'use strict';

  // dsh-model-rank · client half
  // - 左侧栏入口（sidebar.panellist 图标行）+ 主面板（main keyed slot）
  // - 数据来自宿主 RPC GET /_dsh/dsh-model-rank/snapshot（宿主每日抓取的本地快照），
  //   先读 localStorage 缓存立即渲染，再后台对齐最新快照 —— 打开即是显示，不等网络。
  // - React 由 bundle 的 require('react') 提供（seed 模块）。

  const React = require('react');
  const h = React.createElement;
  const { useState, useEffect, useMemo, useRef, useCallback } = React;

  const PLUGIN_ID = 'dsh-model-rank';
  const PANEL_KEY = 'model-rank';
  const SLOT_ORDER = 60;
  const RPC_BASE = '/_dsh/dsh-model-rank';
  const CACHE_KEY = 'dsh-model-rank:snapshot';
  const TAB_KEY = 'dsh-model-rank:tab';
  const RPC_TIMEOUT_MS = 20000;
  // 本机用量（GET /usage，见 .team/API-CONTRACT.md）：缓存 key 与轮询节奏
  const USAGE_CACHE_KEY = 'dsh-model-rank:usage';
  const USAGE_RANGE_KEY = 'dsh-model-rank:usage-range';
  // 本机用量按工具筛选（宿主 lib/usage-tools.js 的工具 id；文案在 i18n 表 tool.<id>）
  const USAGE_TOOL_KEY = 'dsh-model-rank:usage-tool';
  const USAGE_VIEW_KEY = 'dsh-model-rank:usage-view';
  const USAGE_VIEWS = ['overview', 'activity', 'ranking'];
  const USAGE_TOOL_IDS = ['dsh', 'claude', 'codex', 'gemini', 'qwen', 'opencode'];
  const USAGE_TIMEOUT_MS = 15000;
  const USAGE_POLL_MS = 60000;
  const USAGE_DEFAULT_RANGE = 'd7';
  // 文案在 i18n 表里（range.<id> / range.<id>.hint），这里只保留 id 与顺序
  const USAGE_RANGES = [{ id: 'today' }, { id: 'd7' }, { id: 'd30' }, { id: 'all' }];

  // <i18n>
  // ---------------------------------------------------------------------------
  // 界面语言（zh / en）：字符串表 + t(key, vars)
  // 语言判定顺序（每次 t() 现读，不缓存，宿主切换语言后下一次渲染即生效）：
  //   1) DSH 客户端 locale 服务（apply 里经 ctx.inject(['locale']) 可选注入）的 getSnapshot().active；
  //   2) document.documentElement.lang（DSH 的 LocaleRuntime 会把当前语言同步到 <html lang>）；
  //   3) navigator.languages[0] / navigator.language；
  //   4) 都读不到 → 中文。
  // zh* → 中文；其它任何语言 → 英文（与 DSH 自身「未覆盖的语言回退英文」一致）。
  // 数据源 / 模型 / 厂商名（LMArena、LiveBench、OpenRouter …）不翻译。
  // ---------------------------------------------------------------------------
  const STRINGS = {
    zh: {
      'app.title': '模型排行',
      'list.sep': '、',
      'common.unknownError': '未知错误',
      'common.unknownReason': '未知原因',
      'common.connected': '已接入',
      'common.localProvider': '本机 provider：{provider}',
      'common.rank': '名次',
      'common.model': '模型',
      'common.vendor': '厂商',
      'common.status': '状态',
      'common.accessStatus': '接入状态',
      'common.byRank': '按名次',
      'common.byModel': '按模型名',
      'common.rowsTotal': '共 {n} 行',
      'common.calls': '{n} 次调用',
      'common.sessions': '{n} 个会话',
      'common.models': '{n} 个模型',
      'common.channels': '{n} 个渠道',
      'common.est': '估算',
      'common.prev': '上一页',
      'common.next': '下一页',
      'common.retry': '重试',
      'common.notJson': '响应不是 JSON',
      'csv.connectedProvider': '已接入 provider',
      'empty.noMatch': '没有匹配的模型',
      'empty.tryKeyword': '换个关键词试试。',
      'empty.tryUnfilter': '试试关闭"仅看已接入"。',
      'empty.tryUnfilterOrKeyword': '试试关闭"仅看已接入"，或换一个关键词。',
      'range.today': '今日',
      'range.today.hint': '本机时区自然日',
      'range.d7': '近 7 天',
      'range.d7.hint': '含今天的最近 7 个自然日',
      'range.d30': '近 30 天',
      'range.d30.hint': '含今天的最近 30 个自然日',
      'range.all': '全部',
      'range.all.hint': '全部可读取的会话日志',
      'tab.arena': 'Arena 对战',
      'tab.arena.note': 'LMArena 文本对战榜（人类盲测 Bradley-Terry 评分）',
      'tab.aa': '综合智能',
      'tab.aa.note': 'Artificial Analysis 智能指数（0–100）',
      'tab.livebench': '能力榜',
      'tab.livebench.note': 'LiveBench 2.0 长任务能力榜（官方公开 CSV，按官方类别权重加权）',
      'tab.week': 'OpenRouter 周',
      'tab.week.note': '真实开发者用量（tokens）',
      'tab.month': 'OpenRouter 月',
      'tab.month.note': '近 30 天用量',
      'tab.share': '市场份额',
      'tab.share.note': '各厂商请求份额',
      'tab.local': '本机接入',
      'tab.local.note': '我的模型用量、渠道分布与接入清单',
      'fmt.free': '免费',
      'fmt.ttft': '{s}s 首字',
      'fmt.justNow': '刚刚',
      'fmt.minAgo': '{n} 分钟前',
      'fmt.hourAgo': '{n} 小时前',
      'fmt.resetSoon': '即将重置',
      'fmt.resetMin': '{n} 分钟后重置',
      'fmt.resetHour': '{n} 小时后重置',
      'fmt.resetDay': '{n} 天后重置',
      'cov.needRefresh': '需联网刷新后估算',
      'cov.noPriced': '暂无可定价模型',
      'cov.needRefresh.title': '当前范围还没有可匹配公开价格的模型；联网刷新后显示估算',
      'cov.needRefresh.tag': '需联网刷新后估算',
      'cov.noPriced.title': '当前范围的模型都没有公开价格，无法估算费用',
      'cov.partial': '覆盖 {pct}',
      'cov.partial.tag': '定价覆盖 {pct}',
      'cov.partial.title': '该范围已匹配到公开价格的 token 占比',
      'sort.title': '{title}（点击切换排序）',
      'sort.click': '点击切换排序',
      'export.unsupported': '当前环境不支持文件下载',
      'export.failed': '导出失败：{error}',
      'export.title': '导出当前筛选结果（UTF-8 BOM CSV，共 {n} 行）',
      'export.doneAria': '已导出 CSV',
      'export.aria': '导出当前列表为 CSV',
      'export.done': '✓ 已导出',
      'export.button': '导出 CSV',
      'src.stale': '数据源待更新（显示上次成功数据）',
      'src.pending': '待联网更新',
      'src.pendingBundled': '待联网更新（内置快照不含第三方数据）',
      'src.failed': '抓取失败：{error}',
      'src.ok': '数据源正常',
      'src.aria': '{label}：{msg}',
      'src.ariaAsOf': '，数据截至 {asOf}',
      'src.requestUrl': '请求地址：{url}',
      'src.home': '数据来源：{home}',
      'src.asOf': '数据截至 {asOf}',
      'src.lastSuccess': '上次成功 {when}',
      'src.staleBadge': '数据源待更新',
      'src.staleBadge.title': '该数据源最近一次抓取失败，显示的是上一次成功的数据',
      'search.placeholder': '搜索模型 / 厂商 / 已接入名字…',
      'search.aria': '搜索模型',
      'search.clear': '清空搜索',
      'search.local': '搜索本机模型或渠道',
      'head.bundledGen': '（{when}生成）',
      'head.bundledNote': '内置快照{gen} · 等待联网更新',
      'head.updated': '数据更新于 {when}',
      'head.updatedNone': '数据更新于 —',
      'head.orAsOf': '· OpenRouter 截点 {asOf}',
      'head.daily': '· 每天自动刷新一次',
      'head.bundledBadge': '内置快照',
      'head.bundledBadge.title': '这是插件内置的快照（宿主还没完成首次联网刷新）',
      'head.refreshAria': '立即刷新榜单数据',
      'head.refreshing': '正在刷新…',
      'head.refresh': '刷新数据',
      'arena.empty': '暂无对战榜数据',
      'arena.emptyBody': 'LMArena 数据源本次刷新失败且没有历史缓存。',
      'arena.title': 'Arena 对战榜',
      'arena.subtitle': '共 {total} 行 · 当前显示 {shown} 行',
      'arena.csvOrg': '机构',
      'arena.csvCi': '置信区间宽度',
      'arena.votes': '票数',
      'arena.byScore': '按评分（条形为榜内相对位置）',
      'arena.ci.title': 'rating 的 95% 置信区间宽度',
      'arena.ci': '95% 置信',
      'arena.byVotes': '按投票数',
      'arena.relPos': '榜内相对位置',
      'arena.note': '共 {total} 个模型参战（本表显示 Top {n}）。Arena Score 是人类盲测的 Bradley-Terry 评分，口径独立，不可与"综合智能"指数互相比较。',
      'aa.empty': '暂无综合智能数据',
      'aa.emptyBody': '当前快照不含 Artificial Analysis 数据（该数据源只在宿主联网刷新时实时抓取，随包内置快照不再包含第三方数据）。稍后点右上角「刷新数据」即可。',
      'aa.title': 'Artificial Analysis 综合智能',
      'aa.csvProvider': '提供方',
      'aa.intel': '智能指数',
      'aa.csvPrice': '价格3:1 (USD/1M)',
      'aa.csvSpeed': '速度 (t/s)',
      'aa.csvTtft': '首字 (s)',
      'aa.context': '上下文',
      'aa.byIntel': '按智能指数（0–100）',
      'aa.price': '价格 3:1',
      'aa.byPrice': '按 Artificial Analysis 3:1 混合价（USD / 每百万 tokens）',
      'aa.speed': '速度',
      'aa.bySpeed': '按输出速度',
      'aa.byContext': '按上下文窗口',
      'aa.openWeights': '开源',
      'aa.intelRange': '智能指数（0–100）',
      'aa.estimated.title': '该指数为估算值',
      'aa.estimated': '(估)',
      'aa.priceTitle': '输入 {input} · 输出 {output} · 缓存命中 {cacheHit} / 1M tokens',
      'aa.per1m': '每 1M tokens',
      'or.emptyFiltered': '"仅看已接入"下无命中；看看别的榜单或关闭筛选。',
      'or.emptyBody': '暂无数据。',
      'or.monthTitle': 'OpenRouter 月榜',
      'or.weekTitle': 'OpenRouter 周榜',
      'or.change': '变化',
      'or.byVendor': '按厂商名',
      'or.byTokens': '按榜单 tokens 量级',
      'or.byChange': '按变化百分比',
      'or.weekTokens': '本周 tokens',
      'or.monthTokens': '近 30 天 tokens',
      'share.emptyLocal': '没有本机已接入的厂商',
      'share.empty': '暂无份额数据',
      'share.emptyLocalBody': '关闭「仅看已接入」可查看完整厂商份额。',
      'share.share': '份额',
      'share.hint': '选择排序方式，点厂商可查看明细',
      'share.basis': '份额口径：OpenRouter 各厂商请求占比 · 当前按 {key}{dir}',
      'share.asc': '升序',
      'share.desc': '降序',
      'share.sortBy': '按{key}排序',
      'share.chip.rank': '按名次',
      'share.chip.author': '按厂商',
      'share.chip.share': '按份额',
      'lb.weights': '官方类别权重：{list}',
      'lb.weightsNone': '官方类别权重',
      'lb.empty': '暂无能力榜数据',
      'lb.emptyBody': '能力榜数据在宿主首次联网刷新后出现（内置快照不含第三方数据）。',
      'lb.noScores': '本次未解析到有效分数',
      'lb.staleBody': '数据源本次刷新失败，页面保留上次成功的数据。',
      'lb.waitBody': '等待下一次联网刷新。',
      'lb.overall': '综合分',
      'lb.csvWeight': '{name}(权重×{w})',
      'lb.title': 'LiveBench 能力榜',
      'lb.stale.title': '数据源最近一次抓取失败，显示的是上次成功的数据',
      'lb.ranked': '{n} 个模型计入总分',
      'lb.sub': '综合分 = 官方类别加权均值（缺类不计入分母{overall}；官方 notes 有「等权」表述，本插件以官方权重配置为准）',
      'lb.subOverallSep': '，',
      'lb.method.equal': '本版本为等权均值',
      'lb.officialTable': '官方 table.csv',
      'lb.notesSummary': '数据口径与官方说明（{n} 条）',
      'lb.notesHint': '口径提示：官方 notes 中有「等权」表述，但官方 categories.json 的 _overall_weights 为 Long Agentic×2 / Coding×1.5 / Design×1.5（其余×1），两者矛盾；本插件以官方权重配置为准（加权均值）。',
      'lb.filterAria': '能力类别筛选',
      'lb.category': '类别：',
      'lb.byOverall': '按官方加权综合分',
      'lb.overallChip': '综合',
      'lb.catChip.title': '{name}：官方权重 ×{w}（点击只看该类分数）',
      'lb.legend.title': '热格颜色四档（低 → 高）：分数越高颜色越深；列头缩写对应 {n} 个官方类别，悬停可看类别全名与权重。{weights}',
      'lb.legend': '热格',
      'lb.subtitle': '共 {n} 行 · 当前 {metric} 口径',
      'lb.byOverallTh': '按官方加权综合分（0–100；官方 notes 有「等权」表述但 categories.json 给权重，以权重为准）',
      'lb.catScore': '{name} 分',
      'lb.byCat': '按{name}类别分',
      'lb.heads.title': '{n} 个官方类别分数：颜色越深分越高（四档），悬停查看精确分与官方权重',
      'lb.heads': '{n} 类分项',
      'lb.codes.title': '列缩写依次对应 {n} 个官方类别（悬停单个缩写看全名与权重）',
      'lb.code.title': '{name}（官方权重 ×{w}）',
      'lb.officialModel': 'LiveBench 官方模型',
      'lb.overallRange': '官方加权综合分（0–100）',
      'lb.heatMissing': '{name}：无该类别分数（官方权重 ×{w}）',
      'lb.heat.title': '{name}：{score} 分（官方权重 ×{w}）；颜色越深分越高',
      'lb.heat.aria': '{name} {score} 分',
      'lb.foot': '来源 LiveBench · livebench.ai（官方公开 CSV）；总分 = 官方类别加权均值，与 Arena / 综合智能指数口径不可混比。官方 notes 中存在「等权」表述，本插件以官方权重配置（categories[].weight）为准，详见 README。',
      'usage.rangeAria': '用量统计范围',
      'usage.ofAll': '占累计 {pct}',
      'usage.est.title': '估算：按 Artificial Analysis 公开价格 × token 用量（USD），仅供参考',
      'usage.estLabel': '估算 ',
      'usage.callsLabel': '调用 ',
      'usage.sessionsLabel': '会话 ',
      'usage.estValue': '估算 {cost}',
      'usage.rangeSessions': '{label} · {n} 个会话',
      'usage.myRanking': '我的模型用量排行',
      'usage.myRankingSub': '{range} · {n} 个模型 · 按 tokens 排序',
      'usage.noMatch': '没有匹配的用量记录',
      'usage.noUsage': '这段时间还没有模型用量',
      'usage.tokensShare': 'tokens / 占比',
      'usage.calls.title': '去重后的计费调用次数（usage 事件）',
      'usage.calls': '调用',
      'usage.cost.title': '按 Artificial Analysis 公开价格估算，仅供参考',
      'usage.cost': '估算费用',
      'usage.aaIndex': 'Artificial Analysis 智能指数（0–100）',
      'usage.aa': 'AA 智能',
      'usage.orWeek.title': 'OpenRouter 周榜名次（全球开发者用量）',
      'usage.orWeek': 'OR 周名次',
      'usage.moreChannels': ' 等 {n} 个渠道',
      'usage.share': '{pct} 占比',
      'usage.shareNone': '占比 —',
      'usage.costCell.title': '按 AA 公开价格估算（USD）',
      'usage.noPrice': '无价格',
      'usage.aaNamed': '{name} · Artificial Analysis 智能指数（0–100）',
      'usage.aaMissing': '该模型未匹配到 Artificial Analysis 数据（内置快照不含 AA，需宿主联网刷新）',
      'usage.orRank': 'OpenRouter 周榜第 {n} 名',
      'usage.orMissing': '该模型未出现在 OpenRouter 周榜',
      'usage.rankingPages': '模型用量排行翻页',
      'usage.byChannel': '渠道用量分布',
      'usage.byChannelEmpty': '该范围内还没有渠道用量。',
      'usage.channelsTotal': '共 {n} 个渠道{range}',
      'usage.channelCalls': '{tokens} · {n} 次',
      'usage.trend': '近 14 天趋势',
      'usage.trendEmpty': '还没有按天聚合的数据。',
      'usage.trendSub': '每日 tokens · 今日高亮',
      'usage.trendAria': '近 14 天每日 tokens 趋势柱状图',
      'usage.peak': '峰值 {v}',
      'usage.trendTotal': '14 天合计 {v} tokens',
      'usage.trendFoot': '单位按天聚合，来自宿主 /usage 的 byDay',
      'usage.toolAria': '按工具筛选用量',
      'usage.toolAll': '全部工具',
      'usage.toolAll.hint': '合并本机所有 AI 编程工具的用量',
      'usage.toolOnly.hint': '只看 {tool} 的用量',
      'usage.byTool': '按工具分布',
      'usage.byToolSub': '{n} 个工具{range}',
      'usage.toolMeta': '{tokens} · {n} 次 · {cost}',
      'usage.toolPick': '只看 {tool}',
      'usage.toolsOf': '来自 {tools}',
      'usage.priceRule': '费用按榜单快照里 Artificial Analysis 的公开价格估算（USD）：新模型进入快照后自动有价，不用更新插件；匹配不到的模型标「无价格」，不计入估算。',
      'usage.toolStatus': '{tool}：日志 {files} · 已解析 {parsed} · 事件 {events}',
      'usage.toolNotFound': '{tool}：未检测到',
      'usage.duplicates': '跨文件去重 {n} 条',
      'tool.dsh': 'DeepSeek Harness',
      'tool.claude': 'Claude Code',
      'tool.codex': 'Codex CLI',
      'tool.gemini': 'Gemini CLI',
      'tool.qwen': 'Qwen Code',
      'tool.opencode': 'OpenCode',
      'uv.aria': '切换用量视图',
      'uv.overview': '概览',
      'uv.overview.hint': '总量、各工具占比、每小时 token 与明细',
      'uv.activity': '每日活跃',
      'uv.activity.hint': '按天的活跃热力图（全部历史）',
      'uv.ranking': '模型排行',
      'uv.ranking.hint': '四个时间范围的 KPI、趋势、渠道分布与可搜索的模型排行',
      'ov.sessions': '{n} 个会话',
      'ov.toolSessions': '{n} 个会话',
      'ov.toolLine': '占 token 的 {pct} · {cost}',
      'ov.toolPick': '只看 {tool}',
      'ov.toolAll': '查看全部工具',
      'ov.chart.hour': '每小时处理的 token',
      'ov.chart.day': '每天处理的 token',
      'ov.chart.aria': '{title}，共 {n} 个时间点',
      'ov.chart.empty': '这个范围内还没有用量',
      'ov.totals': '总计',
      'ov.total': '处理的 token',
      'ov.cached': '缓存的输入',
      'ov.uncached': '未缓存的输入',
      'ov.output': '输出',
      'ov.savings': '缓存节省（估算）',
      'ov.savings.title': '缓存读取按缓存命中价而不是输入价计费省下的钱：只统计 Artificial Analysis 同时给出两种价格的模型。',
      'ov.byType': '按类型统计的 token',
      'ov.type.input': '输入',
      'ov.type.cacheRead': '缓存读取',
      'ov.type.cacheWrite': '缓存写入',
      'ov.type.output': '输出',
      'ov.details': '明细',
      'ov.detailsAria': '明细按模型或按时间',
      'ov.byModel': '模型',
      'ov.byHour': '小时',
      'ov.byDay': '天',
      'ov.col.model': '模型',
      'ov.col.hour': '时间',
      'ov.col.cost': '费用',
      'ov.col.share': '占比',
      'ov.col.tokens': 'token',
      'ov.showAll': '显示全部 {n} 行',
      'ov.showLess': '收起',
      'ov.estNote': '费用和缓存节省都是按 Artificial Analysis 公开价格算出的估算值，不是账单；匹配不到价格的模型显示「无价格」。',
      'act.title': '每日活跃',
      'act.modeAria': '按月或按年查看',
      'act.month': '月',
      'act.year': '年',
      'act.metricAria': '热力图指标',
      'act.metric': '指标',
      'act.metric.tokens': 'Tokens',
      'act.metric.cost': '费用',
      'act.metric.calls': '消息数',
      'act.metric.calls.hint': '模型回复的条数（去重后的用量事件数）',
      'act.metric.cost.hint': '估算费用（USD），只含能匹配到价格的模型',
      'act.prevYear': '上一年',
      'act.nextYear': '下一年',
      'act.prevMonth': '上个月',
      'act.nextMonth': '下个月',
      'act.yearLabel': '{y} 年',
      'act.monthLabel': '{y} 年 {mname}',
      'act.less': '少',
      'act.more': '多',
      'act.mon': '周一',
      'act.thu': '周四',
      'act.sun': '周日',
      'act.weekdays': '一,二,三,四,五,六,日',
      'act.monthShort': '{mname}',
      'act.cell': '{date} · {tokens} tokens · {cost} · {calls} 条消息',
      'act.cellEmpty': '{date} · 没有用量',
      'act.summary': '活跃 {days} 天 · 合计 {total}',
      'act.best': '最多的一天：{date}（{value}）',
      'act.empty': '这段时间没有用量',
      'act.costNote': '费用是估算值，只含能匹配到价格的模型。',
      'acct.noCredential': '未配置凭据（credential=none），无法读取余额与套餐窗口；配置后可自动显示。',
      'acct.unsupported': '该 provider 不支持余额/套餐查询，或本次未返回数据（不影响用量统计）。',
      'acct.title': '账户余额 / 套餐窗口',
      'acct.sub': '只读自本机 dsh-usage 快照',
      'acct.env': '环境变量',
      'acct.none': '无凭据',
      'acct.account': '账户',
      'acct.credSource': '凭据来源：{c}',
      'acct.balance': '账户余额',
      'acct.noBalance': '未返回余额数字（可能为订阅制/后付费账户）',
      'acct.window': '窗口',
      'acct.resetAt': '重置时间：{time}',
      'acct.noPlan': '未返回套餐窗口数据',
      'local.pending': '清单待同步',
      'local.matched': '匹配 {n} 个',
      'local.collapse': '收起模型',
      'local.expand': '展开模型 +{n}',
      'local.modelPages': '{name}模型翻页',
      'local.ofLocal': '占本机 {pct}',
      'local.ranked': '已接入模型的榜单位置 · {n} 条',
      'local.rankedPages': '榜单位置翻页',
      'local.score': '评分 {v}',
      'local.index': '指数 {v}',
      'local.overall': '综合分 {v}',
      'local.inventory': '接入清单',
      'local.matchedChannels': '匹配 {n} 个渠道',
      'local.noMatch': '没有匹配的模型或渠道',
      'local.noInventory': '暂未读到本机接入清单，下次刷新时会自动检查。',
      'local.pendingModels': '已检测到渠道，模型清单将在同步后补全。',
      'local.channelPages': '接入渠道翻页',
      'usage.title': '本机用量',
      'usage.badge': '只读本地',
      'usage.fromLogs': '来自本机 AI 编程工具的会话日志（DSH、Claude Code、Codex 等），只读不上传',
      'usage.readAt': '用量读取：{when}',
      'usage.reload.title': '只重新读取本机会话日志，与顶部「刷新数据」（抓取公开榜单）相互独立',
      'usage.reading': '正在读取…',
      'usage.reload': '重新读取用量',
      'usage.unavailable': '用量数据暂不可用',
      'usage.readFailed': '读取失败：{error}。本机榜单功能不受影响；宿主恢复后会自动出现（也可点「重试读取」）。',
      'usage.noEndpoint': '宿主暂未提供 /usage 接口。本机榜单功能不受影响；宿主提供用量接口后会自动出现。',
      'usage.retryRead': '重试读取',
      'usage.refreshFailed': '用量刷新失败：{error}（当前显示上次成功读取的数据）',
      'usage.details': '统计详情',
      'usage.files': '日志文件 {files} · 已解析 {parsed} · 用量事件 {events}',
      'usage.hostComputed': '宿主计算：{when}{took}',
      'usage.took': ' · 耗时 {ms}ms',
      'usage.accountsRead': '账户数据已读取',
      'usage.none': '还没有本机用量记录',
      'usage.noneBody': '有会话产生用量后，这里会自动更新。统计也包含可读取的历史记录。',
      'usage.reloadShort': '重新读取',
      'usage.overview': '用量概览',
      'usage.errEmpty': '用量数据为空',
      'usage.errFailed': '用量服务返回失败',
      'usage.errFormat': '用量数据格式不符',
      'usage.errTimeout': '用量读取超时（{s}s）',
      'drawer.connected': '已接入 · {provider}',
      'drawer.arenaScore': 'Arena 分',
      'drawer.est': ' · 估算',
      'drawer.lbOverall': 'LiveBench 综合分',
      'drawer.v1': 'v1 口径',
      'drawer.price31': '价格 3:1（USD/1M）',
      'drawer.thisWeek': '本周',
      'drawer.last30': '近 30 天',
      'drawer.vsPrev': '对比上一周期',
      'drawer.reqShare': '请求份额',
      'drawer.connectedVendor': '已接入厂商',
      'drawer.summary': '综评',
      'drawer.io': '输入 / 输出',
      'drawer.ioValue': '{input} / {output} · 每 1M tokens',
      'drawer.cacheHit': '缓存命中价',
      'drawer.blended': '3:1 混合价',
      'drawer.ctxWindow': '上下文窗口',
      'drawer.outSpeed': '输出速度',
      'drawer.taskCost': '单任务估算成本',
      'drawer.modalities': '输入 / 输出模态',
      'drawer.textImage': '文本 + 图像',
      'drawer.text': '文本',
      'drawer.released': '发布日期',
      'drawer.specs': '价格与规格 · Artificial Analysis 口径',
      'drawer.points': '{v} 分',
      'drawer.aaBench': 'AA 基准分项',
      'drawer.aaBenchNote': '比率类指标按 0–100% 展示，GDPval 为原始分。',
      'drawer.lbCats': 'LiveBench 能力分项 · {release}{v1}',
      'drawer.lbWeighted': '官方加权综合分',
      'drawer.rankSuffix': ' · 第 {n} 名',
      'drawer.lbNote': '按官方类别权重加权（缺失类别不计入分母）；与 Arena / 智能指数口径独立。',
      'drawer.myUsage': '我的用量 · 近 30 天',
      'drawer.sources': '数据来源',
      'drawer.aria': '{title} 明细',
      'drawer.weight': '{name}：官方权重 ×{w}',
      'drawer.usageSub': '占比 {share} · 估算 {cost}',
      'drawer.localRank': '本地排名 #{n}',
      'drawer.orWeekly': 'OpenRouter 周榜 #{n}{tokens}',
      'drawer.close': '关闭明细',
      'drawer.close.title': '关闭（Esc）',
      'drawer.foot': '数据来自当前快照 / 用量缓存，不额外请求；金额为按公开价格估算。',
      'boundary.title': '视图渲染失败',
      'boundary.body': '当前数据可能异常；点「重试」或切换标签页后可恢复，其余榜单功能不受影响。',
      'boundary.tab': '「{tab}」视图渲染失败',
      'boundary.panel': '模型排行面板渲染失败',
      'refresh.throttled': '刚刷新过（10 分钟最小间隔），请稍后再试。',
      'refresh.forceLimited': '强制刷新过于频繁（每小时最多 3 次），请稍后再试。',
      'refresh.busy': '上一次刷新还在进行中，稍等即可看到结果。',
      'refresh.failed': '刷新失败：{error}',
      'refresh.updated': '榜单已更新',
      'refresh.requestFailed': '刷新请求失败：{error}',
      'panel.metaError': '数据源刷新失败：{message}',
      'panel.writeError': '快照写入失败：{message}',
      'host.noDshHome': '未配置 DSH_HOME，无法定位会话日志，用量从 0 开始',
      'host.noSessionsDir': '未找到会话日志目录（{dir}），用量从 0 开始',
      'host.walkFailed': '会话目录遍历失败（{error}），用量可能不完整',
      'host.statFailed': '{n} 个会话文件无法读取元信息，已跳过',
      'host.cacheVersion': '用量磁盘缓存版本不符，已丢弃重建',
      'host.cacheHome': '用量磁盘缓存路径与当前 DSH_HOME 不符，已丢弃重建',
      'host.cacheShape': '用量磁盘缓存结构异常，已丢弃重建',
      'host.cacheCorrupt': '用量磁盘缓存损坏，已丢弃重建',
      'host.cacheWriteFailed': '用量磁盘缓存写入失败（{error}），下次将重新扫描',
      'host.balanceReadFailed': '账户余额文件读取失败（{error}），已跳过',
      'host.noZstd': '当前 Node 运行时缺少 zstd 解压能力，已跳过 {n} 个 .zstd 会话文件（升级到 Node ≥ 22.15 可恢复）',
      'host.parseFailed': '{n} 个会话文件解析失败（坏帧 / 被占用），已跳过且不影响其它文件',
      'host.scanBudget': '本次扫描超过 {ms}ms 时间预算，{n} 个已变化文件未纳入统计（本次为部分结果），下次调用会继续增量补全',
      'host.noAaPrices': '快照里没有可匹配的 Artificial Analysis 价格数据，费用无法估算（联网刷新后自动恢复）',
      'host.usageDegraded': '用量统计内部异常（已降级为空数据）：{error}',
      'host.allSourcesFailed': '全部数据源抓取失败，已保留旧快照并标记「数据源待更新」',
      'host.writeFailed': '{error}',
      'host.toolWalkFailed': '{tool} 日志目录遍历失败（{error}），该工具用量可能不完整',
      'host.toolNoSqlite': '当前运行时不支持 node:sqlite，已跳过 {tool} 数据库（升级到 Node ≥ 22.13 可恢复）',
      'host.toolNoZstd': '当前 Node 运行时缺少 zstd 解压能力，已跳过 {n} 个 {tool} 压缩日志（升级到 Node ≥ 22.15 可恢复）',
      'host.toolParseFailed': '{tool}：{n} 个日志文件解析失败，已跳过且不影响其它工具',
      'panel.loading': '正在载入榜单…',
      'panel.noData': '还没有榜单数据',
      'panel.loadFailed': '载入失败：{error}',
      'panel.firstSync': '首次同步完成后，这里会显示榜单。',
      'panel.fetchNow': '立即抓取',
      'panel.recordedAt': '记录时间：{at}',
      'panel.onlyLocal.title': '只显示本机已接入的模型',
      'panel.onlyLocal': '仅看已接入',
      'panel.footCounts': '{arena} 个对战榜模型 · {aa} 个智能榜模型 · {lb} 个能力榜模型 · 榜单每天自动刷新一次',
      'panel.attribution': '来源数据署名：LMArena（CC BY 4.0）· OpenRouter（CC BY 4.0）· Artificial Analysis（运行时抓取）· LiveBench（livebench.ai 官方公开数据）',
      'panel.tablist': '榜单切换',
    },
    en: {
      'app.title': 'Model Rank',
      'list.sep': ', ',
      'common.unknownError': 'Unknown error',
      'common.unknownReason': 'unknown reason',
      'common.connected': 'Connected',
      'common.localProvider': 'Local provider: {provider}',
      'common.rank': 'Rank',
      'common.model': 'Model',
      'common.vendor': 'Vendor',
      'common.status': 'Status',
      'common.accessStatus': 'Status',
      'common.byRank': 'By rank',
      'common.byModel': 'By model name',
      'common.rowsTotal': '{n} rows',
      'common.calls': '{n} calls',
      'common.sessions': '{n} sessions',
      'common.models': '{n} models',
      'common.channels': '{n} channels',
      'common.est': 'est.',
      'common.prev': 'Previous',
      'common.next': 'Next',
      'common.retry': 'Retry',
      'common.notJson': 'Response is not JSON',
      'csv.connectedProvider': 'Connected provider',
      'empty.noMatch': 'No matching models',
      'empty.tryKeyword': 'Try a different keyword.',
      'empty.tryUnfilter': 'Try turning off "Connected only".',
      'empty.tryUnfilterOrKeyword': 'Try turning off "Connected only", or use a different keyword.',
      'range.today': 'Today',
      'range.today.hint': 'The current calendar day in local time',
      'range.d7': 'Last 7 days',
      'range.d7.hint': 'The last 7 calendar days, including today',
      'range.d30': 'Last 30 days',
      'range.d30.hint': 'The last 30 calendar days, including today',
      'range.all': 'All time',
      'range.all.hint': 'Every readable session log',
      'tab.arena': 'Arena',
      'tab.arena.note': 'LMArena text arena (blind human votes, Bradley-Terry ratings)',
      'tab.aa': 'Intelligence',
      'tab.aa.note': 'Artificial Analysis Intelligence Index (0–100)',
      'tab.livebench': 'Capability',
      'tab.livebench.note': 'LiveBench 2.0 long-task capability board (official public CSV, weighted by the official category weights)',
      'tab.week': 'OpenRouter Week',
      'tab.week.note': 'Real developer usage (tokens)',
      'tab.month': 'OpenRouter Month',
      'tab.month.note': 'Usage over the last 30 days',
      'tab.share': 'Market Share',
      'tab.share.note': 'Request share by vendor',
      'tab.local': 'Local',
      'tab.local.note': 'My model usage, channel breakdown and connected models',
      'fmt.free': 'Free',
      'fmt.ttft': '{s}s TTFT',
      'fmt.justNow': 'just now',
      'fmt.minAgo': '{n} min ago',
      'fmt.hourAgo': '{n} h ago',
      'fmt.resetSoon': 'resets soon',
      'fmt.resetMin': 'resets in {n} min',
      'fmt.resetHour': 'resets in {n} h',
      'fmt.resetDay': 'resets in {n} d',
      'cov.needRefresh': 'Estimated after an online refresh',
      'cov.noPriced': 'No priced models yet',
      'cov.needRefresh.title': 'No model in this range matches a public price yet; estimates appear after an online refresh',
      'cov.needRefresh.tag': 'Est. after refresh',
      'cov.noPriced.title': 'None of the models in this range has a public price, so cost cannot be estimated',
      'cov.partial': '{pct} covered',
      'cov.partial.tag': '{pct} priced',
      'cov.partial.title': 'Share of tokens in this range matched to a public price',
      'sort.title': '{title} (click to sort)',
      'sort.click': 'Click to sort',
      'export.unsupported': 'File download is not supported here',
      'export.failed': 'Export failed: {error}',
      'export.title': 'Export the current filtered rows (UTF-8 BOM CSV, {n} rows)',
      'export.doneAria': 'CSV exported',
      'export.aria': 'Export the current list as CSV',
      'export.done': '✓ Exported',
      'export.button': 'Export CSV',
      'src.stale': 'Source needs an update (showing the last successful data)',
      'src.pending': 'Waiting for an online update',
      'src.pendingBundled': 'Waiting for an online update (the bundled snapshot has no third-party data)',
      'src.failed': 'Fetch failed: {error}',
      'src.ok': 'Source OK',
      'src.aria': '{label}: {msg}',
      'src.ariaAsOf': ', data as of {asOf}',
      'src.requestUrl': 'Request URL: {url}',
      'src.home': 'Data source: {home}',
      'src.asOf': 'Data as of {asOf}',
      'src.lastSuccess': 'Last success {when}',
      'src.staleBadge': 'Source needs an update',
      'src.staleBadge.title': 'The latest fetch from this source failed; showing the last successful data',
      'search.placeholder': 'Search models / vendors / connected names…',
      'search.aria': 'Search models',
      'search.clear': 'Clear search',
      'search.local': 'Search local models or channels',
      'head.bundledGen': ' (generated {when})',
      'head.bundledNote': 'Bundled snapshot{gen} · waiting for an online update',
      'head.updated': 'Data updated {when}',
      'head.updatedNone': 'Data updated —',
      'head.orAsOf': '· OpenRouter as of {asOf}',
      'head.daily': '· Refreshes automatically once a day',
      'head.bundledBadge': 'Bundled snapshot',
      'head.bundledBadge.title': 'This is the snapshot bundled with the plugin (the host has not finished its first online refresh)',
      'head.refreshAria': 'Refresh leaderboard data now',
      'head.refreshing': 'Refreshing…',
      'head.refresh': 'Refresh data',
      'arena.empty': 'No arena data yet',
      'arena.emptyBody': 'The LMArena source failed this refresh and there is no cached copy.',
      'arena.title': 'Arena leaderboard',
      'arena.subtitle': '{total} rows · showing {shown}',
      'arena.csvOrg': 'Organization',
      'arena.csvCi': 'CI width',
      'arena.votes': 'Votes',
      'arena.byScore': 'By score (the bar shows the relative position on this board)',
      'arena.ci.title': 'Width of the 95% confidence interval of the rating',
      'arena.ci': '95% CI',
      'arena.byVotes': 'By votes',
      'arena.relPos': 'Relative position on this board',
      'arena.note': '{total} models ranked (top {n} shown). Arena Score is a Bradley-Terry rating from blind human votes on its own scale; it is not comparable with the Intelligence Index.',
      'aa.empty': 'No intelligence data yet',
      'aa.emptyBody': 'This snapshot has no Artificial Analysis data (that source is fetched only when the host refreshes online; the bundled snapshot carries no third-party data). Click "Refresh data" at the top right.',
      'aa.title': 'Artificial Analysis Intelligence',
      'aa.csvProvider': 'Provider',
      'aa.intel': 'Intelligence',
      'aa.csvPrice': 'Price 3:1 (USD/1M)',
      'aa.csvSpeed': 'Speed (t/s)',
      'aa.csvTtft': 'TTFT (s)',
      'aa.context': 'Context',
      'aa.byIntel': 'By Intelligence Index (0–100)',
      'aa.price': 'Price 3:1',
      'aa.byPrice': 'By Artificial Analysis 3:1 blended price (USD per 1M tokens)',
      'aa.speed': 'Speed',
      'aa.bySpeed': 'By output speed',
      'aa.byContext': 'By context window',
      'aa.openWeights': 'Open weights',
      'aa.intelRange': 'Intelligence Index (0–100)',
      'aa.estimated.title': 'This index is an estimate',
      'aa.estimated': '(est.)',
      'aa.priceTitle': 'Input {input} · Output {output} · Cache hit {cacheHit} / 1M tokens',
      'aa.per1m': 'per 1M tokens',
      'or.emptyFiltered': 'Nothing matches "Connected only"; try another board or turn off the filter.',
      'or.emptyBody': 'No data yet.',
      'or.monthTitle': 'OpenRouter monthly',
      'or.weekTitle': 'OpenRouter weekly',
      'or.change': 'Change',
      'or.byVendor': 'By vendor name',
      'or.byTokens': 'By token volume',
      'or.byChange': 'By percent change',
      'or.weekTokens': 'Tokens this week',
      'or.monthTokens': 'Tokens (30 days)',
      'share.emptyLocal': 'No connected vendors',
      'share.empty': 'No share data yet',
      'share.emptyLocalBody': 'Turn off "Connected only" to see every vendor.',
      'share.share': 'Share',
      'share.hint': 'Pick a sort order; click a vendor for details',
      'share.basis': 'Share = each vendor\'s share of OpenRouter requests · sorted by {key}, {dir}',
      'share.asc': 'ascending',
      'share.desc': 'descending',
      'share.sortBy': 'Sort by {key}',
      'share.chip.rank': 'By rank',
      'share.chip.author': 'By vendor',
      'share.chip.share': 'By share',
      'lb.weights': 'Official category weights: {list}',
      'lb.weightsNone': 'Official category weights',
      'lb.empty': 'No capability data yet',
      'lb.emptyBody': 'Capability data appears after the host\'s first online refresh (the bundled snapshot has no third-party data).',
      'lb.noScores': 'No valid scores were parsed this time',
      'lb.staleBody': 'The source failed this refresh; the page keeps the last successful data.',
      'lb.waitBody': 'Waiting for the next online refresh.',
      'lb.overall': 'Overall',
      'lb.csvWeight': '{name} (weight ×{w})',
      'lb.title': 'LiveBench capability',
      'lb.stale.title': 'The latest fetch from this source failed; showing the last successful data',
      'lb.ranked': '{n} models in the overall ranking',
      'lb.sub': 'Overall = weighted mean of the official categories (missing categories are left out of the denominator{overall}; the official notes describe "equal weights", but this plugin follows the official weight config)',
      'lb.subOverallSep': '; ',
      'lb.method.equal': 'this release uses an equal-weight mean',
      'lb.officialTable': 'official table.csv',
      'lb.notesSummary': 'Methodology and official notes ({n})',
      'lb.notesHint': 'Note: the official notes describe "equal weights", but _overall_weights in the official categories.json is Long Agentic ×2 / Coding ×1.5 / Design ×1.5 (others ×1). The two conflict; this plugin follows the official weight config (weighted mean).',
      'lb.filterAria': 'Filter by capability category',
      'lb.category': 'Category:',
      'lb.byOverall': 'By official weighted overall score',
      'lb.overallChip': 'Overall',
      'lb.catChip.title': '{name}: official weight ×{w} (click to show only this category)',
      'lb.legend.title': 'Heat cells use four shades (low → high): darker means a higher score. Column codes map to the {n} official categories; hover for full names and weights. {weights}',
      'lb.legend': 'Heat',
      'lb.subtitle': '{n} rows · metric: {metric}',
      'lb.byOverallTh': 'By official weighted overall (0–100; the official notes say "equal weights" but categories.json gives weights, which this plugin follows)',
      'lb.catScore': '{name} score',
      'lb.byCat': 'By {name} score',
      'lb.heads.title': '{n} official category scores: darker means higher (four shades); hover for the exact score and official weight',
      'lb.heads': '{n} categories',
      'lb.codes.title': 'The codes map to the {n} official categories in order (hover a code for its full name and weight)',
      'lb.code.title': '{name} (official weight ×{w})',
      'lb.officialModel': 'LiveBench official model',
      'lb.overallRange': 'Official weighted overall (0–100)',
      'lb.heatMissing': '{name}: no score in this category (official weight ×{w})',
      'lb.heat.title': '{name}: {score} (official weight ×{w}); darker means higher',
      'lb.heat.aria': '{name} {score} points',
      'lb.foot': 'Source: LiveBench · livebench.ai (official public CSV). Overall = weighted mean of the official categories and is not comparable with Arena or the Intelligence Index. The official notes mention "equal weights"; this plugin follows the official weight config (categories[].weight) — see the README.',
      'usage.rangeAria': 'Usage range',
      'usage.ofAll': '{pct} of all time',
      'usage.est.title': 'Estimate: Artificial Analysis public prices × token usage (USD), for reference only',
      'usage.estLabel': 'Est. ',
      'usage.callsLabel': 'Calls ',
      'usage.sessionsLabel': 'Sessions ',
      'usage.estValue': 'Est. {cost}',
      'usage.rangeSessions': '{label} · {n} sessions',
      'usage.myRanking': 'My model usage ranking',
      'usage.myRankingSub': '{range} · {n} models · sorted by tokens',
      'usage.noMatch': 'No matching usage records',
      'usage.noUsage': 'No model usage in this period yet',
      'usage.tokensShare': 'Tokens / share',
      'usage.calls.title': 'Deduplicated billable calls (usage events)',
      'usage.calls': 'Calls',
      'usage.cost.title': 'Estimated from Artificial Analysis public prices, for reference only',
      'usage.cost': 'Est. cost',
      'usage.aaIndex': 'Artificial Analysis Intelligence Index (0–100)',
      'usage.aa': 'AA index',
      'usage.orWeek.title': 'OpenRouter weekly rank (global developer usage)',
      'usage.orWeek': 'OR weekly',
      'usage.moreChannels': ' ({n} channels)',
      'usage.share': '{pct} share',
      'usage.shareNone': 'Share —',
      'usage.costCell.title': 'Estimated from AA public prices (USD)',
      'usage.noPrice': 'no price',
      'usage.aaNamed': '{name} · Artificial Analysis Intelligence Index (0–100)',
      'usage.aaMissing': 'No Artificial Analysis match for this model (the bundled snapshot has no AA data; the host needs an online refresh)',
      'usage.orRank': '#{n} on the OpenRouter weekly board',
      'usage.orMissing': 'This model is not on the OpenRouter weekly board',
      'usage.rankingPages': 'Model usage ranking pages',
      'usage.byChannel': 'Usage by channel',
      'usage.byChannelEmpty': 'No channel usage in this range yet.',
      'usage.channelsTotal': '{n} channels{range}',
      'usage.channelCalls': '{tokens} · {n} calls',
      'usage.trend': '14-day trend',
      'usage.trendEmpty': 'No daily data yet.',
      'usage.trendSub': 'Daily tokens · today highlighted',
      'usage.trendAria': 'Bar chart of daily tokens over the last 14 days',
      'usage.peak': 'Peak {v}',
      'usage.trendTotal': '14-day total {v} tokens',
      'usage.trendFoot': 'Aggregated per day from byDay in the host /usage',
      'usage.toolAria': 'Filter usage by tool',
      'usage.toolAll': 'All tools',
      'usage.toolAll.hint': 'Usage from every AI coding tool on this machine',
      'usage.toolOnly.hint': 'Only usage from {tool}',
      'usage.byTool': 'Usage by tool',
      'usage.byToolSub': '{n} tools{range}',
      'usage.toolMeta': '{tokens} · {n} calls · {cost}',
      'usage.toolPick': 'Show only {tool}',
      'usage.toolsOf': 'via {tools}',
      'usage.priceRule': 'Cost is estimated from the Artificial Analysis public prices in the leaderboard snapshot (USD). New models are priced as soon as they enter the snapshot, with no plugin update; models without a match show "no price" and are left out of the estimate.',
      'usage.toolStatus': '{tool}: {files} logs · parsed {parsed} · {events} events',
      'usage.toolNotFound': '{tool}: not found',
      'usage.duplicates': '{n} duplicates removed across files',
      'tool.dsh': 'DeepSeek Harness',
      'tool.claude': 'Claude Code',
      'tool.codex': 'Codex CLI',
      'tool.gemini': 'Gemini CLI',
      'tool.qwen': 'Qwen Code',
      'tool.opencode': 'OpenCode',
      'uv.aria': 'Switch usage view',
      'uv.overview': 'Overview',
      'uv.overview.hint': 'Totals, share by tool, tokens per hour and details',
      'uv.activity': 'Daily activity',
      'uv.activity.hint': 'Activity heatmap by day (all history)',
      'uv.ranking': 'Model ranking',
      'uv.ranking.hint': 'KPIs for four ranges, trend, provider split and a searchable model ranking',
      'ov.sessions': '{n} sessions',
      'ov.toolSessions': '{n} sessions',
      'ov.toolLine': '{pct} of tokens · {cost}',
      'ov.toolPick': 'Show {tool} only',
      'ov.toolAll': 'Show all tools',
      'ov.chart.hour': 'Tokens per hour',
      'ov.chart.day': 'Tokens per day',
      'ov.chart.aria': '{title}, {n} points',
      'ov.chart.empty': 'No usage in this range yet',
      'ov.totals': 'Totals',
      'ov.total': 'Processed tokens',
      'ov.cached': 'Cached input',
      'ov.uncached': 'Uncached input',
      'ov.output': 'Output',
      'ov.savings': 'Cache savings (est.)',
      'ov.savings.title': 'What cache reads saved by being billed at the cache-hit price instead of the input price. Only models where Artificial Analysis lists both prices are counted.',
      'ov.byType': 'Tokens by type',
      'ov.type.input': 'Input',
      'ov.type.cacheRead': 'Cache read',
      'ov.type.cacheWrite': 'Cache write',
      'ov.type.output': 'Output',
      'ov.details': 'Details',
      'ov.detailsAria': 'Details by model or by time',
      'ov.byModel': 'Model',
      'ov.byHour': 'Hour',
      'ov.byDay': 'Day',
      'ov.col.model': 'Model',
      'ov.col.hour': 'Time',
      'ov.col.cost': 'Cost',
      'ov.col.share': 'Share',
      'ov.col.tokens': 'Tokens',
      'ov.showAll': 'Show all {n} rows',
      'ov.showLess': 'Show less',
      'ov.estNote': 'Cost and cache savings are estimates from Artificial Analysis public prices, not a bill. Models without a matching price show "no price".',
      'act.title': 'Daily activity',
      'act.modeAria': 'View by month or year',
      'act.month': 'Month',
      'act.year': 'Year',
      'act.metricAria': 'Heatmap metric',
      'act.metric': 'Metric',
      'act.metric.tokens': 'Tokens',
      'act.metric.cost': 'Cost',
      'act.metric.calls': 'Messages',
      'act.metric.calls.hint': 'Model replies (deduplicated usage events)',
      'act.metric.cost.hint': 'Estimated cost (USD), priced models only',
      'act.prevYear': 'Previous year',
      'act.nextYear': 'Next year',
      'act.prevMonth': 'Previous month',
      'act.nextMonth': 'Next month',
      'act.yearLabel': '{y}',
      'act.monthLabel': '{mname} {y}',
      'act.less': 'Less',
      'act.more': 'More',
      'act.mon': 'Mon',
      'act.thu': 'Thu',
      'act.sun': 'Sun',
      'act.weekdays': 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
      'act.monthShort': '{mname}',
      'act.cell': '{date} · {tokens} tokens · {cost} · {calls} messages',
      'act.cellEmpty': '{date} · no usage',
      'act.summary': '{days} active days · {total} in total',
      'act.best': 'Busiest day: {date} ({value})',
      'act.empty': 'No usage in this period',
      'act.costNote': 'Cost is an estimate and covers priced models only.',
      'acct.noCredential': 'No credential configured (credential=none), so balance and plan windows cannot be read; they appear automatically once one is configured.',
      'acct.unsupported': 'This provider does not support balance or plan queries, or returned no data this time (usage stats are unaffected).',
      'acct.title': 'Account balance / plan windows',
      'acct.sub': 'Read-only from the local dsh-usage snapshot',
      'acct.env': 'Env var',
      'acct.none': 'No credential',
      'acct.account': 'Account',
      'acct.credSource': 'Credential source: {c}',
      'acct.balance': 'balance',
      'acct.noBalance': 'No balance returned (possibly a subscription or postpaid account)',
      'acct.window': 'Window',
      'acct.resetAt': 'Resets at: {time}',
      'acct.noPlan': 'No plan window data returned',
      'local.pending': 'list pending sync',
      'local.matched': '{n} matched',
      'local.collapse': 'Collapse models',
      'local.expand': 'Show models +{n}',
      'local.modelPages': '{name} model pages',
      'local.ofLocal': '{pct} of local usage',
      'local.ranked': 'Leaderboard positions of connected models · {n}',
      'local.rankedPages': 'Leaderboard position pages',
      'local.score': 'Score {v}',
      'local.index': 'Index {v}',
      'local.overall': 'Overall {v}',
      'local.inventory': 'Connected models',
      'local.matchedChannels': '{n} matching channels',
      'local.noMatch': 'No matching models or channels',
      'local.noInventory': 'No local model list yet; it is checked again on the next refresh.',
      'local.pendingModels': 'Channels detected; the model list fills in after the next sync.',
      'local.channelPages': 'Channel pages',
      'usage.title': 'Local usage',
      'usage.badge': 'Local, read-only',
      'usage.fromLogs': 'From local AI coding tool logs (DSH, Claude Code, Codex and more); read-only, never uploaded',
      'usage.readAt': 'Usage read {when}',
      'usage.reload.title': 'Re-reads local session logs only; separate from "Refresh data" at the top, which fetches the public leaderboards',
      'usage.reading': 'Reading…',
      'usage.reload': 'Reload usage',
      'usage.unavailable': 'Usage data unavailable',
      'usage.readFailed': 'Read failed: {error}. Leaderboards are unaffected; usage appears once the host recovers (or click "Retry").',
      'usage.noEndpoint': 'The host does not provide /usage yet. Leaderboards are unaffected; usage appears once the host provides it.',
      'usage.retryRead': 'Retry',
      'usage.refreshFailed': 'Usage refresh failed: {error} (showing the last successful read)',
      'usage.details': 'Stats details',
      'usage.files': 'Log files {files} · parsed {parsed} · usage events {events}',
      'usage.hostComputed': 'Host computed {when}{took}',
      'usage.took': ' · took {ms}ms',
      'usage.accountsRead': 'Account data loaded',
      'usage.none': 'No local usage yet',
      'usage.noneBody': 'This updates automatically once sessions use tokens. Readable history is included.',
      'usage.reloadShort': 'Reload',
      'usage.overview': 'Usage overview',
      'usage.errEmpty': 'Usage data is empty',
      'usage.errFailed': 'The usage service reported a failure',
      'usage.errFormat': 'Usage data has an unexpected format',
      'usage.errTimeout': 'Usage read timed out ({s}s)',
      'drawer.connected': 'Connected · {provider}',
      'drawer.arenaScore': 'Arena score',
      'drawer.est': ' · est.',
      'drawer.lbOverall': 'LiveBench overall',
      'drawer.v1': 'v1 method',
      'drawer.price31': 'Price 3:1 (USD/1M)',
      'drawer.thisWeek': 'This week',
      'drawer.last30': 'Last 30 days',
      'drawer.vsPrev': 'vs. previous period',
      'drawer.reqShare': 'Request share',
      'drawer.connectedVendor': 'Connected vendor',
      'drawer.summary': 'Summary',
      'drawer.io': 'Input / output',
      'drawer.ioValue': '{input} / {output} · per 1M tokens',
      'drawer.cacheHit': 'Cache hit price',
      'drawer.blended': '3:1 blended price',
      'drawer.ctxWindow': 'Context window',
      'drawer.outSpeed': 'Output speed',
      'drawer.taskCost': 'Est. cost per task',
      'drawer.modalities': 'Input / output modalities',
      'drawer.textImage': 'Text + image',
      'drawer.text': 'Text',
      'drawer.released': 'Release date',
      'drawer.specs': 'Price & specs · Artificial Analysis',
      'drawer.points': '{v} pts',
      'drawer.aaBench': 'AA benchmarks',
      'drawer.aaBenchNote': 'Ratio metrics are shown as 0–100%; GDPval is a raw score.',
      'drawer.lbCats': 'LiveBench categories · {release}{v1}',
      'drawer.lbWeighted': 'Official weighted overall',
      'drawer.rankSuffix': ' · rank #{n}',
      'drawer.lbNote': 'Weighted by the official category weights (missing categories are left out of the denominator); independent of Arena and the Intelligence Index.',
      'drawer.myUsage': 'My usage · last 30 days',
      'drawer.sources': 'Data sources',
      'drawer.aria': '{title} details',
      'drawer.weight': '{name}: official weight ×{w}',
      'drawer.usageSub': 'Share {share} · est. {cost}',
      'drawer.localRank': 'Local rank #{n}',
      'drawer.orWeekly': 'OpenRouter weekly #{n}{tokens}',
      'drawer.close': 'Close details',
      'drawer.close.title': 'Close (Esc)',
      'drawer.foot': 'Data comes from the current snapshot and usage cache with no extra requests; amounts are estimates from public prices.',
      'boundary.title': 'This view failed to render',
      'boundary.body': 'The current data may be malformed. Click "Retry" or switch tabs to recover; other boards are unaffected.',
      'boundary.tab': 'The "{tab}" view failed to render',
      'boundary.panel': 'The Model Rank panel failed to render',
      'refresh.throttled': 'Refreshed recently (10-minute minimum interval). Please try again later.',
      'refresh.forceLimited': 'Forced refreshes are too frequent (at most 3 per hour). Please try again later.',
      'refresh.busy': 'The previous refresh is still running; results will appear shortly.',
      'refresh.failed': 'Refresh failed: {error}',
      'refresh.updated': 'Leaderboards updated',
      'refresh.requestFailed': 'Refresh request failed: {error}',
      'panel.metaError': 'Source refresh failed: {message}',
      'panel.writeError': 'Snapshot write failed: {message}',
      'host.noDshHome': 'DSH_HOME is not set, so session logs cannot be found; usage starts from 0',
      'host.noSessionsDir': 'Session log folder not found ({dir}); usage starts from 0',
      'host.walkFailed': 'Could not list the session folder ({error}); usage may be incomplete',
      'host.statFailed': '{n} session files could not be inspected and were skipped',
      'host.cacheVersion': 'The usage disk cache is from another version; it was discarded and will be rebuilt',
      'host.cacheHome': 'The usage disk cache belongs to a different DSH_HOME; it was discarded and will be rebuilt',
      'host.cacheShape': 'The usage disk cache has an unexpected structure; it was discarded and will be rebuilt',
      'host.cacheCorrupt': 'The usage disk cache is corrupted; it was discarded and will be rebuilt',
      'host.cacheWriteFailed': 'Could not write the usage disk cache ({error}); the next read will rescan',
      'host.balanceReadFailed': 'Could not read the account balance file ({error}); skipped',
      'host.noZstd': 'This Node runtime cannot decompress zstd; skipped {n} .zstd session files (Node ≥ 22.15 restores them)',
      'host.parseFailed': '{n} session files could not be parsed (corrupt frames or file in use); skipped without affecting the others',
      'host.scanBudget': 'This scan exceeded its {ms} ms time budget; {n} changed files are not counted yet (partial result). The next read continues incrementally',
      'host.noAaPrices': 'The snapshot has no matching Artificial Analysis prices, so cost cannot be estimated (restored after an online refresh)',
      'host.usageDegraded': 'Usage statistics hit an internal error (showing empty data): {error}',
      'host.allSourcesFailed': 'All sources failed to fetch; the previous snapshot is kept and marked "needs an update"',
      'host.writeFailed': '{error}',
      'host.toolWalkFailed': 'Could not list the {tool} log folder ({error}); its usage may be incomplete',
      'host.toolNoSqlite': 'This runtime has no node:sqlite, so the {tool} database was skipped (Node ≥ 22.13 restores it)',
      'host.toolNoZstd': 'This Node runtime cannot decompress zstd; skipped {n} compressed {tool} logs (Node ≥ 22.15 restores them)',
      'host.toolParseFailed': '{tool}: {n} log files could not be parsed; skipped without affecting other tools',
      'panel.loading': 'Loading leaderboards…',
      'panel.noData': 'No leaderboard data yet',
      'panel.loadFailed': 'Load failed: {error}',
      'panel.firstSync': 'Leaderboards appear here after the first sync.',
      'panel.fetchNow': 'Fetch now',
      'panel.recordedAt': 'Recorded at: {at}',
      'panel.onlyLocal.title': 'Show only models connected on this machine',
      'panel.onlyLocal': 'Connected only',
      'panel.footCounts': '{arena} arena models · {aa} intelligence models · {lb} capability models · leaderboards refresh once a day',
      'panel.attribution': 'Attribution: LMArena (CC BY 4.0) · OpenRouter (CC BY 4.0) · Artificial Analysis (fetched at runtime) · LiveBench (official public data from livebench.ai)',
      'panel.tablist': 'Leaderboards',
    },
  };

  const LOCALE = { service: null, listeners: new Set(), observer: null, last: null };

  // BCP 47 标签 → 'zh' | 'en'；空值返回 null（交给下一级来源）
  function langFromTag(tag) {
    const value = String(tag == null ? '' : tag).trim().toLowerCase();
    if (!value) return null;
    return value === 'zh' || value.startsWith('zh-') || value.startsWith('zh_') ? 'zh' : 'en';
  }

  function currentLang() {
    const svc = LOCALE.service;
    if (svc) {
      try {
        const snap = typeof svc.getSnapshot === 'function' ? svc.getSnapshot()
          : (typeof svc.getLocale === 'function' ? svc.getLocale() : null);
        const lang = snap && langFromTag(snap.active);
        if (lang) return lang;
      } catch { /* 宿主 locale 服务异常：退回文档语言 */ }
    }
    try {
      const lang = typeof document !== 'undefined' && document && document.documentElement
        ? langFromTag(document.documentElement.lang) : null;
      if (lang) return lang;
    } catch { /* noop */ }
    try {
      if (typeof navigator !== 'undefined' && navigator) {
        const lang = langFromTag((Array.isArray(navigator.languages) && navigator.languages[0]) || navigator.language);
        if (lang) return lang;
      }
    } catch { /* noop */ }
    return 'zh';
  }

  // Intl / toLocaleString 用的完整标签
  function localeTag() { return currentLang() === 'en' ? 'en-US' : 'zh-CN'; }

  function t(key, vars) {
    const table = STRINGS[currentLang()] || STRINGS.zh;
    let text = table[key];
    if (text === undefined) text = STRINGS.zh[key];
    if (text === undefined) return key;
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, (m, name) => (Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m));
  }

  // 语言变化通知：宿主 locale 服务 subscribe + <html lang> MutationObserver；只在判定结果变化时通知
  function notifyLangChange() {
    const lang = currentLang();
    if (lang === LOCALE.last) return;
    LOCALE.last = lang;
    LOCALE.listeners.forEach((fn) => { try { fn(lang); } catch { /* noop */ } });
  }

  function subscribeLang(fn) {
    LOCALE.listeners.add(fn);
    if (LOCALE.last === null) LOCALE.last = currentLang();
    if (!LOCALE.observer) {
      try {
        if (typeof MutationObserver === 'function' && typeof document !== 'undefined' && document && document.documentElement) {
          LOCALE.observer = new MutationObserver(notifyLangChange);
          LOCALE.observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
        }
      } catch { LOCALE.observer = null; }
    }
    return () => {
      LOCALE.listeners.delete(fn);
      if (!LOCALE.listeners.size && LOCALE.observer) {
        try { LOCALE.observer.disconnect(); } catch { /* noop */ }
        LOCALE.observer = null;
      }
    };
  }

  // 接入宿主 locale 服务；返回解绑函数（服务被卸载时回退到 <html lang> / navigator）
  function attachLocaleService(svc) {
    if (!svc || typeof svc !== 'object') return () => {};
    LOCALE.service = svc;
    let unsubscribe = null;
    try { if (typeof svc.subscribe === 'function') unsubscribe = svc.subscribe(notifyLangChange); } catch { unsubscribe = null; }
    notifyLangChange();
    return () => {
      try { if (typeof unsubscribe === 'function') unsubscribe(); } catch { /* noop */ }
      if (LOCALE.service === svc) LOCALE.service = null;
      notifyLangChange();
    };
  }

  // 面板根组件用：语言变化时整棵树重渲染（t() 本身每次现读语言）
  function useLang() {
    const [lang, setLang] = useState(currentLang);
    useEffect(() => {
      const stop = subscribeLang((next) => setLang(next));
      setLang(currentLang());
      return stop;
    }, []);
    return lang;
  }

  // 宿主（lib/usage.js、lib/index.js）生成的提示是固定中文句式：按句式识别后换成当前语言的文案；
  // 认不出的原样显示。中文表与宿主原句逐字一致（validate-client 有断言），所以中文界面显示不变。
  // 例外：快照写盘错误宿主自带「快照写盘失败：」前缀，面板外层已有同义前缀，这里去掉避免重复。
  const HOST_TEXT = [
    [/^未配置 DSH_HOME，无法定位会话日志，用量从 0 开始$/, 'host.noDshHome', []],
    [/^未找到会话日志目录（([\s\S]*)），用量从 0 开始$/, 'host.noSessionsDir', ['dir']],
    [/^会话目录遍历失败（([\s\S]*)），用量可能不完整$/, 'host.walkFailed', ['error']],
    [/^(\d+) 个会话文件无法读取元信息，已跳过$/, 'host.statFailed', ['n']],
    [/^用量磁盘缓存版本不符，已丢弃重建$/, 'host.cacheVersion', []],
    [/^用量磁盘缓存路径与当前 DSH_HOME 不符，已丢弃重建$/, 'host.cacheHome', []],
    [/^用量磁盘缓存结构异常，已丢弃重建$/, 'host.cacheShape', []],
    [/^用量磁盘缓存损坏，已丢弃重建$/, 'host.cacheCorrupt', []],
    [/^用量磁盘缓存写入失败（([\s\S]*)），下次将重新扫描$/, 'host.cacheWriteFailed', ['error']],
    [/^账户余额文件读取失败（([\s\S]*)），已跳过$/, 'host.balanceReadFailed', ['error']],
    [/^当前 Node 运行时缺少 zstd 解压能力，已跳过 (\d+) 个 \.zstd 会话文件（升级到 Node ≥ 22\.15 可恢复）$/, 'host.noZstd', ['n']],
    [/^(\d+) 个会话文件解析失败（坏帧 \/ 被占用），已跳过且不影响其它文件$/, 'host.parseFailed', ['n']],
    [/^本次扫描超过 (\d+)ms 时间预算，(\d+) 个已变化文件未纳入统计（本次为部分结果），下次调用会继续增量补全$/, 'host.scanBudget', ['ms', 'n']],
    [/^快照里没有可匹配的 Artificial Analysis 价格数据，费用无法估算（联网刷新后自动恢复）$/, 'host.noAaPrices', []],
    [/^用量统计内部异常（已降级为空数据）：([\s\S]*)$/, 'host.usageDegraded', ['error']],
    [/^全部数据源抓取失败，已保留旧快照并标记「数据源待更新」$/, 'host.allSourcesFailed', []],
    [/^快照写盘失败：([\s\S]*)$/, 'host.writeFailed', ['error']],
    [/^(.+?) 日志目录遍历失败（([\s\S]*)），该工具用量可能不完整$/, 'host.toolWalkFailed', ['tool', 'error']],
    [/^当前运行时不支持 node:sqlite，已跳过 (.+?) 数据库（升级到 Node ≥ 22\.13 可恢复）$/, 'host.toolNoSqlite', ['tool']],
    [/^当前 Node 运行时缺少 zstd 解压能力，已跳过 (\d+) 个 (.+?) 压缩日志（升级到 Node ≥ 22\.15 可恢复）$/, 'host.toolNoZstd', ['n', 'tool']],
    [/^(.+?)：(\d+) 个日志文件解析失败，已跳过且不影响其它工具$/, 'host.toolParseFailed', ['tool', 'n']],
  ];

  function hostText(message) {
    const text = String(message == null ? '' : message);
    for (const [re, key, names] of HOST_TEXT) {
      const m = re.exec(text);
      if (!m) continue;
      const vars = {};
      names.forEach((name, i) => { vars[name] = m[i + 1]; });
      return t(key, vars);
    }
    return text;
  }

  // </i18n>

  // ---------------------------------------------------------------------------
  // 样式（scoped，全部取 DSW alias 主题 token，dark 模式自动跟随）
  // ---------------------------------------------------------------------------
  const STYLE_ID = 'dsh-model-rank-styles';
  const CSS = `/* ==========================================================================
   dsh-model-rank · 视觉系统 v2（designer 阶段 B）
   规范：.team/design/design-spec.md
   - 颜色只走 --mrr-* 语义变量，--mrr-* 只映射 DSH token（--dsw-alias-*），暗色自动适配
   - 粘性 tab 栏 + 粘性表头；卡片 overflow:clip（不能 hidden，否则表头吸附错位）
   - <900px 表格转卡片（依赖 td[data-label]）
   ========================================================================== */
.mrr-root{
  --mrr-fg:var(--dsw-alias-label-primary,#181c23);
  --mrr-fg2:var(--dsw-alias-label-secondary,#4b5563);
  --mrr-fg3:var(--dsw-alias-label-tertiary,#7b8494);
  --mrr-fg-dim:var(--dsw-alias-label-dimmed,#a8afba);
  --mrr-bg:var(--dsw-alias-bg-layer-1,#fff);
  --mrr-bg-soft:var(--dsw-alias-bg-module-platform,rgba(16,24,40,.035));
  --mrr-bg-raised:var(--dsw-alias-bg-layer-3,#fff);
  --mrr-line:var(--dsw-alias-border-l2,rgba(0,0,0,.10));
  --mrr-line-soft:var(--dsw-alias-border-l1,rgba(0,0,0,.06));
  --mrr-accent:var(--dsw-alias-state-business-primary,var(--dsw-static-deepseek-500,#4176e6));
  --mrr-accent-soft:color-mix(in srgb,var(--mrr-accent) 12%,transparent);
  --mrr-hover:var(--dsw-alias-interactive-bg-hover,rgba(38,49,72,.06));
  --mrr-active:var(--dsw-alias-interactive-bg-active,rgba(38,49,72,.10));
  --mrr-link:var(--dsw-alias-link,#4176e6);
  --mrr-good:var(--dsw-alias-state-success-primary,#12b76a);
  --mrr-warn:var(--dsw-alias-state-warning-primary,#f59e0b);
  --mrr-bad:var(--dsw-alias-state-danger-primary,#e5484d);
  --mrr-mask:var(--dsw-alias-bg-mask-1,rgba(16,24,40,.32));
  --mrr-mono:var(--dsw-alias-mono-font-family,ui-monospace,"Cascadia Mono",Consolas,monospace);
  color:var(--mrr-fg); background:var(--mrr-bg);
  box-sizing:border-box; height:100%; width:100%; overflow-y:auto; overflow-x:hidden;
  padding:0 clamp(10px,2.2vw,26px) 32px; font-variant-numeric:tabular-nums;
  font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",system-ui,sans-serif;
  -webkit-font-smoothing:antialiased;
}
.mrr-root *{ box-sizing:border-box; }
.mrr-inner{ container:rank-panel / inline-size; max-width:1152px; margin:0 auto; width:100%; }

/* ---------- 顶栏 ---------- */
.mrr-head{ display:flex; align-items:flex-end; justify-content:space-between; gap:16px; padding:22px 0 0; }
.mrr-headtitle{ min-width:0; }
.mrr-headtitle h1{ margin:0; font-size:18px; line-height:26px; font-weight:600; letter-spacing:.2px; display:flex; align-items:baseline; gap:8px; }
.mrr-sub{ margin-top:3px; display:flex; align-items:center; gap:4px 8px; flex-wrap:wrap; font-size:12px; line-height:18px; color:var(--mrr-fg3); }
.mrr-sub b{ color:var(--mrr-fg2); font-weight:500; }
.mrr-sub a{ color:var(--mrr-fg3); text-decoration:none; border-bottom:1px dotted var(--mrr-line); }
.mrr-sub a:hover{ color:var(--mrr-accent); }
.mrr-headactions{ display:flex; align-items:center; gap:12px; flex-shrink:0; }
.mrr-uptodate{ font-size:11.5px; color:var(--mrr-fg3); text-decoration:none; border-bottom:1px dotted var(--mrr-line); white-space:nowrap; }
.mrr-uptodate:hover{ color:var(--mrr-accent); }
.mrr-refreshbtn{ appearance:none; height:30px; padding:0 12px; border-radius:8px; cursor:pointer;
  border:1px solid var(--mrr-line); background:var(--mrr-bg); color:var(--mrr-fg2);
  font:500 12.5px/1 -apple-system,"Segoe UI","PingFang SC",system-ui,sans-serif;
  display:inline-flex; align-items:center; gap:6px; white-space:nowrap;
  transition:background-color .12s ease-out,border-color .12s ease-out,color .12s ease-out; }
.mrr-refreshbtn:hover{ background:var(--mrr-hover); color:var(--mrr-fg); }
.mrr-refreshbtn:active{ background:var(--mrr-active); }
.mrr-refreshbtn:disabled{ opacity:.6; cursor:default; }
.mrr-refreshbtn[data-busy="1"]{ color:var(--mrr-accent); border-color:color-mix(in srgb,var(--mrr-accent) 36%,transparent); }
.mrr-spin{ display:inline-block; width:12px; height:12px; border:1.6px solid currentColor; border-top-color:transparent; border-radius:50%; animation:mrr-spin .8s linear infinite; }
@keyframes mrr-spin{ to{ transform:rotate(360deg); } }

/* ---------- tab 栏（下划线式 + 粘性） ---------- */
.mrr-tabs{ position:sticky; top:0; z-index:2; display:flex; gap:2px; align-items:flex-end;
  margin-top:8px; border-bottom:1px solid var(--mrr-line-soft);
  background:var(--mrr-bg); }
.mrr-tab{ appearance:none; border:0; background:transparent; cursor:pointer; position:relative;
  display:inline-flex; align-items:baseline; gap:6px; padding:8px 12px 10px; border-radius:8px 8px 0 0;
  font:500 13px/18px -apple-system,"Segoe UI","PingFang SC",system-ui,sans-serif;
  color:var(--mrr-fg2); white-space:nowrap; transition:background-color .12s,color .12s; }
.mrr-tab:hover{ background:var(--mrr-hover); color:var(--mrr-fg); }
.mrr-tab:focus-visible{ outline:2px solid var(--mrr-accent); outline-offset:-2px; }
.mrr-tab[data-active="1"]{ color:var(--mrr-accent); font-weight:600; }
.mrr-tab[data-active="1"]::after{ content:""; position:absolute; left:10px; right:10px; bottom:-1px; height:2px; border-radius:2px; background:var(--mrr-accent); }
.mrr-tab .mrr-tabcount{ font-size:11px; font-weight:500; color:var(--mrr-fg3); margin-left:0; letter-spacing:0; }
.mrr-tab[data-active="1"] .mrr-tabcount{ color:var(--mrr-accent); opacity:.82; }

/* ---------- 工具栏 / 搜索 / chip ---------- */
.mrr-filters{ display:flex; align-items:center; gap:10px; flex-wrap:wrap; padding:12px 0; }
.mrr-search{ position:relative; flex:1 1 260px; max-width:360px; min-width:180px; }
.mrr-search input{ width:100%; height:32px; appearance:none; border:1px solid var(--mrr-line); border-radius:8px;
  background:var(--mrr-bg); color:var(--mrr-fg); font-size:12.5px; padding:0 12px 0 30px; outline:none;
  transition:border-color .12s,box-shadow .12s; }
.mrr-search input::placeholder{ color:var(--mrr-fg-dim); }
.mrr-search input:focus{ border-color:var(--mrr-accent); box-shadow:0 0 0 3px var(--mrr-accent-soft); }
.mrr-search input{ padding-right:34px; }
.mrr-search input::-webkit-search-cancel-button{ display:none; }
.mrr-search svg{ position:absolute; left:10px; top:50%; transform:translateY(-50%); opacity:.5; pointer-events:none; }
.mrr-chip{ appearance:none; display:inline-flex; align-items:center; gap:6px; height:27px; padding:0 10px; border-radius:999px; cursor:pointer;
  border:1px solid var(--mrr-line); background:transparent; color:var(--mrr-fg2);
  font:600 11.5px/1 -apple-system,"Segoe UI","PingFang SC",system-ui,sans-serif; white-space:nowrap;
  transition:background-color .12s,color .12s,border-color .12s; }
.mrr-chip:hover{ background:var(--mrr-hover); color:var(--mrr-fg); }
.mrr-chip:focus-visible{ outline:2px solid var(--mrr-accent); outline-offset:2px; }
.mrr-chip[data-active="1"]{ background:var(--mrr-accent-soft); color:var(--mrr-accent); border-color:transparent; }
.mrr-chip[data-active="1"]::before{ content:""; width:5px; height:5px; border-radius:50%; background:currentColor; }

/* ---------- 卡片 ---------- */
.mrr-card{ border:1px solid var(--mrr-line-soft); border-radius:10px; background:var(--mrr-bg);
  overflow:hidden; overflow:clip; display:flex; flex-direction:column; min-width:0; }
.mrr-tablebar{ display:flex; align-items:center; gap:10px; padding:9px 16px; min-height:40px;
  border-bottom:1px solid var(--mrr-line-soft); }
.mrr-tablebar-title{ font-size:14px; line-height:20px; font-weight:600; color:var(--mrr-fg); }
.mrr-tablebar-sub{ font-size:11px; color:var(--mrr-fg3); margin-right:auto; }
.mrr-exportbtn{ appearance:none; height:26px; padding:0 10px; border-radius:7px; cursor:pointer; white-space:nowrap;
  border:1px solid var(--mrr-line); background:var(--mrr-bg); color:var(--mrr-fg2); font-size:11.5px; font-weight:500; }
.mrr-exportbtn:hover{ background:var(--mrr-hover); color:var(--mrr-fg); }
.mrr-exportbtn:focus-visible{ outline:2px solid var(--mrr-accent); outline-offset:2px; }
.mrr-exportnote{ font-size:11px; color:var(--mrr-bad); }

/* ---------- 表格 ---------- */
.mrr-table{ width:100%; border-collapse:separate; border-spacing:0; font-size:12.5px; }
.mrr-table thead{ position:sticky; top:38px; z-index:1; }
.mrr-table thead th{ text-align:left; font:500 11px/14px -apple-system,"Segoe UI","PingFang SC",system-ui,sans-serif;
  letter-spacing:.04em; color:var(--mrr-fg3); padding:8px 12px; white-space:nowrap;
  background:var(--mrr-bg);
  border-bottom:1px solid var(--mrr-line); }
.mrr-table thead th:first-child{ padding-left:14px; }
.mrr-table thead th:last-child{ padding-right:16px; }
.mrr-table tbody td{ padding:6px 12px; border-bottom:1px solid var(--mrr-line-soft); vertical-align:middle; }
.mrr-table tbody td:first-child{ padding-left:14px; }
.mrr-table tbody td:last-child{ padding-right:16px; }
.mrr-table tbody tr{ transition:background-color .12s ease-out,box-shadow .12s ease-out; }
.mrr-table tbody tr:last-child td{ border-bottom:0; }
.mrr-table tbody tr:hover{ background:var(--mrr-hover); box-shadow:inset 2px 0 0 var(--mrr-accent); }
.mrr-row-clickable{ cursor:pointer; }
.mrr-row-clickable:focus-visible{ outline:2px solid var(--mrr-accent); outline-offset:-2px; }
.mrr-td-rank{ width:46px; text-align:center; white-space:nowrap; }
.mrr-td-rank .mrr-num{ font-size:12.5px; font-weight:500; color:var(--mrr-fg3); }
.mrr-table tbody tr:hover .mrr-td-rank .mrr-num{ color:var(--mrr-fg2); }

/* 名次 chip（取代金/银/铜圆章） */
.mrr-medal{ display:inline-flex; width:20px; height:20px; align-items:center; justify-content:center;
  border-radius:6px; font-size:11.5px; font-weight:700; font-variant-numeric:tabular-nums; }
.mrr-medal[data-medal="1"]{ background:var(--mrr-accent); color:#fff; }
.mrr-medal[data-medal="2"],.mrr-medal[data-medal="3"]{ background:var(--mrr-accent-soft); color:var(--mrr-accent); }

/* 模型单元格 */
.mrr-modelname{ display:flex; flex-direction:column; gap:1px; min-width:0; }
.mrr-modelname b{ display:block; font-weight:600; font-size:13px; line-height:18px; color:var(--mrr-fg);
  white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:330px; }
.mrr-modelname span{ display:block; font-size:11px; line-height:15px; color:var(--mrr-fg3);
  white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:330px; }
.mrr-badges{ display:inline-flex; gap:5px; flex-wrap:wrap; }
.mrr-badge{ display:inline-flex; align-items:center; gap:5px; height:19px; padding:0 7px; border-radius:999px;
  font-size:10.5px; line-height:1; font-weight:600; white-space:nowrap; }
.mrr-badge[data-kind="local"]{ background:var(--mrr-accent-soft); color:var(--mrr-accent); }
.mrr-badge[data-kind="default"]{ background:color-mix(in srgb,var(--mrr-good) 14%,transparent); color:var(--mrr-good); }
.mrr-badge[data-kind="open"]{ border:1px solid var(--mrr-line); color:var(--mrr-fg3); background:transparent; }
.mrr-badge[data-kind="stale"]{ background:color-mix(in srgb,var(--mrr-warn) 15%,transparent); color:color-mix(in srgb,var(--mrr-warn) 78%,var(--mrr-fg)); }
.mrr-muted{ color:var(--mrr-fg3); }

/* 数值 / 条形 */
.mrr-barwrap{ display:flex; align-items:center; justify-content:flex-end; gap:10px; min-width:0; }
.mrr-bar{ flex:0 0 88px; height:5px; border-radius:3px; background:var(--mrr-bg-soft); position:relative; overflow:hidden; }
.mrr-bar i{ display:block; position:absolute; inset:0; border-radius:3px; background:var(--mrr-accent); }
.mrr-barval{ font-size:12.5px; font-weight:600; color:var(--mrr-fg); font-variant-numeric:tabular-nums; }
.mrr-num{ font-size:12.5px; font-weight:600; color:var(--mrr-fg); font-variant-numeric:tabular-nums; }
.mrr-cell2{ display:flex; flex-direction:column; gap:1px; line-height:1.35; }
.mrr-cell2 small{ font-size:10.5px; color:var(--mrr-fg3); font-weight:400; }
.mrr-change{ font-size:11px; font-weight:600; display:inline-flex; align-items:center; gap:2px; font-variant-numeric:tabular-nums; }
.mrr-change[data-kind="up"]{ color:var(--mrr-good); }
.mrr-change[data-kind="down"]{ color:var(--mrr-bad); }
.mrr-change[data-kind="new"]{ color:var(--mrr-accent); }

/* 表头排序 */
.mrr-th-sort{ cursor:pointer; user-select:none; }
.mrr-th-sort:hover{ color:var(--mrr-fg2); }
.mrr-th-sort:focus-visible{ outline:2px solid var(--mrr-accent); outline-offset:-2px; }
.mrr-th-sort[data-active="1"]{ color:var(--mrr-accent); }
.mrr-th-sort .mrr-sortarrow{ font-size:9px; margin-left:3px; opacity:.8; }

/* 数据源状态条 */
.mrr-srcbar{ display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin:0 0 10px; padding:7px 12px;
  border:1px solid var(--mrr-line-soft); border-radius:8px; background:var(--mrr-bg-soft);
  font-size:11px; line-height:16px; color:var(--mrr-fg3); }
.mrr-srcbar-dot{ width:6px; height:6px; border-radius:50%; background:var(--mrr-good); flex:0 0 auto;
  box-shadow:0 0 0 3px color-mix(in srgb,var(--mrr-good) 16%,transparent); }
.mrr-srcbar[data-kind="warn"] .mrr-srcbar-dot{ background:var(--mrr-warn); box-shadow:0 0 0 3px color-mix(in srgb,var(--mrr-warn) 18%,transparent); }
.mrr-srcbar-name{ font-weight:600; color:var(--mrr-fg2); }
.mrr-srcbar-msg{ color:var(--mrr-fg2); }
.mrr-srcbar[data-kind="warn"] .mrr-srcbar-msg{ color:color-mix(in srgb,var(--mrr-warn) 74%,var(--mrr-fg)); }
.mrr-srcbar-link{ color:var(--mrr-fg3); text-decoration:none; border-bottom:1px dotted var(--mrr-line); }
.mrr-srcbar-link:hover{ color:var(--mrr-accent); }
.mrr-srcbar-asof{ margin-left:auto; font-variant-numeric:tabular-nums; }
.mrr-srcbar-asof + .mrr-srcbar-asof{ margin-left:0; }

/* 分享榜列表 */
.mrr-share{ display:flex; align-items:center; gap:14px; padding:0 16px; height:52px; border-bottom:1px solid var(--mrr-line-soft); }
.mrr-share:last-child{ border-bottom:0; }
.mrr-share:hover{ background:var(--mrr-hover); }
.mrr-share .mrr-sharerank{ width:22px; text-align:center; font-size:12px; font-weight:600; color:var(--mrr-fg3); }
.mrr-share .mrr-shareauthor{ flex:0 0 130px; display:flex; align-items:center; gap:7px; font-weight:600; font-size:12.8px; }
.mrr-share .mrr-sharebar{ flex:1; height:6px; border-radius:3px; background:var(--mrr-bg-soft); position:relative; overflow:hidden; }
.mrr-share .mrr-sharebar i{ display:block; position:absolute; inset:0; border-radius:3px; background:var(--mrr-accent); transition:width .3s; }
.mrr-shareval{ flex:0 0 56px; text-align:right; font-weight:600; }

/* 接入清单 */
.mrr-localgrid{ display:grid; grid-template-columns:repeat(auto-fill,minmax(232px,1fr)); gap:10px; padding:12px 14px 14px; }
.mrr-localcard{ border:1px solid var(--mrr-line-soft); border-radius:8px; padding:10px 12px 11px; background:var(--mrr-bg); }
.mrr-localmodels{ display:flex; flex-wrap:wrap; gap:4px; }
.mrr-modelchip{ font-size:11px; line-height:1; background:var(--mrr-bg-soft); border:1px solid transparent;
  color:var(--mrr-fg2); padding:4px 7px; border-radius:999px; white-space:nowrap; }
.mrr-modelchip[data-hit="1"]{ background:var(--mrr-accent-soft); color:var(--mrr-accent); }

/* 说明 / 空态 / footer */
.mrr-note{ margin-top:auto; padding:7px 16px; border-top:1px solid var(--mrr-line-soft);
  font-size:11px; line-height:17px; color:var(--mrr-fg3); display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; }
.mrr-empty{ padding:46px 20px 50px; text-align:center; color:var(--mrr-fg3); }
.mrr-empty h2{ color:var(--mrr-fg); font-size:15px; line-height:22px; font-weight:600; margin:0 0 6px; }
.mrr-empty p{ margin:0 auto 16px; max-width:360px; font-size:12.5px; line-height:20px; }
.mrr-ranklist{ display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:8px; padding:6px 18px 16px; }
.mrr-rankrow{ display:flex; align-items:center; gap:10px; border:1px solid var(--mrr-line-soft); border-radius:8px; padding:8px 12px; }
.mrr-rankrow .mrr-myrank{ width:28px; text-align:center; font-weight:700; color:var(--mrr-accent); }
.mrr-rankrow b{ font-size:12.5px; }
.mrr-rankrow small{ margin-left:auto; color:var(--mrr-fg3); font-size:11px; }
.mrr-footer{ margin-top:12px; padding-top:8px; border-top:1px solid var(--mrr-line-soft);
  display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap;
  font-size:11px; line-height:17px; color:var(--mrr-fg3); }
.mrr-footer a{ color:inherit; text-decoration:none; border-bottom:1px dotted var(--mrr-line); }
.mrr-footer a:hover{ color:var(--mrr-accent); }
.mrr-err{ margin:0 0 10px; padding:9px 12px; border-radius:8px; font-size:12px; line-height:18px; color:var(--mrr-fg2);
  border:1px solid color-mix(in srgb,var(--mrr-bad) 26%,transparent);
  background:color-mix(in srgb,var(--mrr-bad) 7%,transparent); }
.mrr-loading{ padding:48px 0; text-align:center; color:var(--mrr-fg3); font-size:13px; }

/* ==========================================================================
   本机用量仪表盘（mrr-usage-*）
   ========================================================================== */
.mrr-usage{ display:flex; flex-direction:column; gap:10px; }
.mrr-usage-head{ display:flex; align-items:flex-end; justify-content:space-between; gap:12px; padding:2px 2px 0; }
.mrr-usage-title{ margin:0; font-size:15px; line-height:22px; font-weight:600; letter-spacing:.2px; display:flex; align-items:center; gap:8px; }
.mrr-usage-title .mrr-usage-titlebadge{ font-size:10px; font-weight:600; letter-spacing:.02em; padding:2px 7px; border-radius:6px;
  background:var(--mrr-accent-soft); color:var(--mrr-accent); }
.mrr-usage-sub{ margin-top:2px; font-size:11.5px; line-height:17px; color:var(--mrr-fg3); display:flex; align-items:center; gap:4px 12px; flex-wrap:wrap; }
.mrr-usage-actions{ display:flex; align-items:center; gap:8px; flex-shrink:0; }
.mrr-usage-ghostbtn{ appearance:none; height:28px; padding:0 11px; border:1px solid var(--mrr-line); border-radius:8px;
  background:var(--mrr-bg); color:var(--mrr-fg2); font-size:11.5px; font-weight:500; cursor:pointer;
  transition:background-color .12s,color .12s; }
.mrr-usage-ghostbtn:hover{ background:var(--mrr-hover); color:var(--mrr-fg); }
.mrr-usage-ghostbtn:disabled{ opacity:.6; cursor:default; }
.mrr-usage-meta{ display:flex; flex-wrap:wrap; gap:3px 16px; padding:0 2px; font-size:10.5px; line-height:16px; color:var(--mrr-fg3); }
.mrr-usage-warns{ display:flex; flex-direction:column; gap:5px; }
.mrr-usage-warn{ font-size:11.5px; line-height:17px; color:var(--mrr-fg2);
  background:color-mix(in srgb,var(--mrr-warn) 9%,transparent); border-radius:8px; padding:6px 10px; }

/* 概览：标题 + 范围切换 + KPI */
.mrr-usage-overview{ display:flex; flex-direction:column; gap:8px; margin-top:2px; }
.mrr-usage-overview-head{ display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
.mrr-usage-overview-head h3{ margin:0; font-size:14px; line-height:20px; font-weight:600; }
.mrr-usage-overview-actions{ display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
.mrr-usage-toolbar{ display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
.mrr-usage-seg{ display:inline-flex; align-items:center; gap:2px; padding:2px; border:1px solid var(--mrr-line-soft); border-radius:8px; background:var(--mrr-bg-soft); }
.mrr-usage-seg button{ appearance:none; border:0; background:transparent; color:var(--mrr-fg3); cursor:pointer;
  height:24px; padding:0 10px; border-radius:6px; font-size:11.5px; font-weight:500; white-space:nowrap; transition:background-color .12s,color .12s; }
.mrr-usage-seg button:hover{ color:var(--mrr-fg2); }
.mrr-usage-seg button:focus-visible{ outline:2px solid var(--mrr-accent); outline-offset:1px; }
.mrr-usage-seg button[data-active="1"]{ background:var(--mrr-bg); color:var(--mrr-fg); font-weight:600; box-shadow:0 1px 2px rgba(15,23,42,.07); }
.mrr-usage-rangesum{ font-size:11.5px; color:var(--mrr-fg3); display:flex; gap:4px 12px; flex-wrap:wrap; }
.mrr-usage-rangesum b{ color:var(--mrr-fg2); font-weight:600; }

/* 用量视图切换 + 概览（mrr-ov-*）+ 每日活跃（mrr-act-*）：白底、黑灰、大号数字、细分隔线，只有工具用强调色 */
.mrr-root{ --mrr-tool-dsh:#4f6bed; --mrr-tool-claude:#d9774f; --mrr-tool-codex:#1f2329; --mrr-tool-gemini:#3b82f6;
  --mrr-tool-qwen:#8b5cf6; --mrr-tool-opencode:#0f9d76; --mrr-tool-other:#9aa3af; }
.mrr-usage-viewbar{ display:flex; align-items:center; justify-content:space-between; gap:8px 12px; flex-wrap:wrap; margin-top:2px; }
.mrr-usage-viewbar-r{ display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.mrr-usage-viewseg button{ height:26px; padding:0 12px; font-size:12px; }
.mrr-ov, .mrr-act{ border:1px solid var(--mrr-line-soft); border-radius:12px; background:var(--mrr-bg); padding:18px 20px 16px;
  display:flex; flex-direction:column; gap:22px; }
.mrr-ov-h{ margin:0; font-size:13.5px; line-height:20px; font-weight:600; color:var(--mrr-fg); }
.mrr-ov-top{ display:grid; grid-template-columns:minmax(220px,300px) minmax(0,1fr); gap:28px; align-items:start; }
.mrr-ov-hero{ font-size:40px; line-height:44px; font-weight:700; letter-spacing:-.02em; color:var(--mrr-fg); }
.mrr-ov-herosub{ margin-top:2px; font-size:12.5px; color:var(--mrr-fg3); }
.mrr-ov-tools{ margin-top:18px; display:flex; flex-direction:column; gap:4px; }
.mrr-ov-tool{ appearance:none; border:0; background:transparent; text-align:left; cursor:pointer; padding:7px 8px; margin:0 -8px;
  border-radius:8px; display:flex; flex-direction:column; gap:3px; color:var(--mrr-fg); transition:background-color .12s; }
.mrr-ov-tool:hover{ background:var(--mrr-hover); }
.mrr-ov-tool:focus-visible{ outline:2px solid var(--mrr-accent); outline-offset:1px; }
.mrr-ov-toolhead{ display:flex; align-items:center; gap:7px; font-size:14px; }
.mrr-ov-toolhead b{ font-weight:500; }
.mrr-ov-toolhead small{ font-size:11.5px; color:var(--mrr-fg3); }
.mrr-ov-tooltok{ margin-left:auto; font-size:14px; font-weight:500; }
.mrr-ov-toolsub{ font-size:11.5px; color:var(--mrr-fg3); padding-left:15px; }
.mrr-ov-dot{ display:inline-block; width:8px; height:8px; border-radius:50%; flex-shrink:0; }
.mrr-ov-chart{ min-width:0; display:flex; flex-direction:column; gap:6px; }
.mrr-ov-chart svg{ width:100%; height:230px; display:block; overflow:visible; }
.mrr-ov-chartempty{ height:200px; display:flex; align-items:center; justify-content:center; font-size:12px; color:var(--mrr-fg3);
  border:1px dashed var(--mrr-line-soft); border-radius:10px; }
.mrr-ov-grid{ stroke:var(--mrr-line-soft); stroke-width:1; vector-effect:non-scaling-stroke; }
.mrr-ov-axis{ font-size:10.5px; fill:var(--mrr-fg3); }
.mrr-ov-area{ fill:currentColor; fill-opacity:.12; stroke:none; }
.mrr-ov-line{ fill:none; stroke:currentColor; stroke-width:2; stroke-linejoin:round; vector-effect:non-scaling-stroke; }
.mrr-ov-hit{ fill:transparent; }
.mrr-ov-hit:hover{ fill:var(--mrr-hover); }
.mrr-ov-block{ display:flex; flex-direction:column; gap:10px; }
.mrr-ov-stats{ display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:12px; }
.mrr-ov-stat{ display:flex; flex-direction:column; gap:4px; min-width:0; }
.mrr-ov-stat span{ font-size:11.5px; color:var(--mrr-fg3); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.mrr-ov-stat b{ font-size:20px; line-height:26px; font-weight:500; color:var(--mrr-fg); }
.mrr-ov-typebar{ display:flex; gap:3px; height:8px; max-width:560px; }
.mrr-ov-typebar i{ display:block; min-width:4px; border-radius:4px; }
.mrr-ov-typebar i[data-type="input"], .mrr-ov-legend [data-type="input"] i{ background:color-mix(in srgb,var(--mrr-fg) 62%,var(--mrr-bg)); }
.mrr-ov-typebar i[data-type="cacheRead"], .mrr-ov-legend [data-type="cacheRead"] i{ background:color-mix(in srgb,var(--mrr-fg) 26%,var(--mrr-bg)); }
.mrr-ov-typebar i[data-type="cacheWrite"], .mrr-ov-legend [data-type="cacheWrite"] i{ background:color-mix(in srgb,var(--mrr-fg) 45%,var(--mrr-bg)); }
.mrr-ov-typebar i[data-type="output"], .mrr-ov-legend [data-type="output"] i{ background:var(--mrr-fg); }
.mrr-ov-legend{ display:flex; flex-wrap:wrap; gap:6px 18px; font-size:12px; color:var(--mrr-fg3); }
.mrr-ov-legend span{ display:inline-flex; align-items:center; gap:6px; }
.mrr-ov-legend i{ width:9px; height:9px; border-radius:2px; display:inline-block; }
.mrr-ov-legend b{ color:var(--mrr-fg); font-weight:500; }
.mrr-ov-dhead{ display:flex; align-items:center; justify-content:space-between; gap:10px; }
.mrr-ov-table{ width:100%; border-collapse:collapse; font-size:13px; }
.mrr-ov-table th{ text-align:left; font-size:11.5px; font-weight:500; color:var(--mrr-fg3); padding:6px 8px; border-bottom:1px solid var(--mrr-line); }
.mrr-ov-table td{ padding:10px 8px 9px; border-bottom:1px solid var(--mrr-line-soft); vertical-align:middle; color:var(--mrr-fg); }
.mrr-ov-r{ text-align:right !important; white-space:nowrap; }
.mrr-ov-num0{ width:26px; color:var(--mrr-fg3) !important; font-size:12px; }
.mrr-ov-dimnum{ color:var(--mrr-fg2) !important; }
.mrr-ov-name{ width:60%; }
.mrr-ov-namerow{ display:flex; align-items:center; gap:8px; min-width:0; }
.mrr-ov-namerow span{ overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mrr-ov-underline{ display:block; height:2px; margin-top:5px; border-radius:1px; max-width:100%; }
.mrr-ov-more{ align-self:flex-start; }
.mrr-ov-note{ margin:0; padding:0; border:0; font-size:11px; color:var(--mrr-fg3); }

.mrr-act-head{ display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
.mrr-act-controls{ display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.mrr-act-metriclabel{ font-size:11.5px; color:var(--mrr-fg3); margin-left:4px; }
.mrr-act-nav{ display:flex; align-items:center; justify-content:space-between; }
.mrr-act-period{ font-size:16px; font-weight:600; color:var(--mrr-fg); font-variant-numeric:tabular-nums; }
.mrr-act-arrow{ appearance:none; width:30px; height:30px; border-radius:8px; border:1px solid var(--mrr-line-soft); background:var(--mrr-bg);
  color:var(--mrr-fg2); cursor:pointer; font-size:14px; }
.mrr-act-arrow:hover:not(:disabled){ background:var(--mrr-hover); color:var(--mrr-fg); }
.mrr-act-arrow:disabled{ opacity:.35; cursor:default; }
.mrr-act-legend{ display:flex; align-items:center; justify-content:flex-end; gap:3px; font-size:11px; color:var(--mrr-fg3); }
.mrr-act-legend span{ margin:0 4px; }
.mrr-act-legend .mrr-act-cell{ width:11px; height:11px; }
.mrr-act-cell{ display:block; border-radius:3px; background:color-mix(in srgb,var(--mrr-fg) 6%,var(--mrr-bg)); }
.mrr-act-cell[data-level="1"]{ background:color-mix(in srgb,var(--mrr-fg) 15%,var(--mrr-bg)); }
.mrr-act-cell[data-level="2"]{ background:color-mix(in srgb,var(--mrr-fg) 25%,var(--mrr-bg)); }
.mrr-act-cell[data-level="3"]{ background:color-mix(in srgb,var(--mrr-fg) 37%,var(--mrr-bg)); }
.mrr-act-cell[data-level="4"]{ background:color-mix(in srgb,var(--mrr-fg) 50%,var(--mrr-bg)); }
.mrr-act-cell[data-level="5"]{ background:color-mix(in srgb,var(--mrr-fg) 63%,var(--mrr-bg)); }
.mrr-act-cell[data-level="6"]{ background:color-mix(in srgb,var(--mrr-fg) 77%,var(--mrr-bg)); }
.mrr-act-cell[data-level="7"]{ background:color-mix(in srgb,var(--mrr-fg) 92%,var(--mrr-bg)); }
.mrr-act-cell[data-out="1"]{ visibility:hidden; }
.mrr-act-cell[data-future="1"]{ opacity:.45; }
.mrr-act-cell[data-today="1"]{ box-shadow:0 0 0 1.5px var(--mrr-accent); }
.mrr-act-year{ display:flex; flex-direction:column; gap:6px; }
.mrr-act-months{ display:grid; grid-template-columns:repeat(var(--weeks),minmax(0,1fr)); gap:3px; margin-left:34px;
  font-size:11px; color:var(--mrr-fg3); }
.mrr-act-months span{ white-space:nowrap; }
.mrr-act-body{ display:flex; gap:6px; }
.mrr-act-wd{ width:28px; display:grid; grid-template-rows:repeat(7,minmax(0,1fr)); gap:3px; font-size:10.5px; color:var(--mrr-fg3); }
.mrr-act-wd span{ display:flex; align-items:center; white-space:nowrap; }
.mrr-act-weeks{ flex:1; min-width:0; display:grid; grid-template-columns:repeat(var(--weeks),minmax(0,1fr)); gap:3px; }
.mrr-act-week{ display:grid; grid-template-rows:repeat(7,auto); gap:3px; }
.mrr-act-week .mrr-act-cell{ aspect-ratio:1; }
.mrr-act-month{ display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:5px; max-width:360px; width:100%; margin:0 auto; }
.mrr-act-mwd{ text-align:center; font-size:11px; color:var(--mrr-fg3); padding-bottom:2px; }
.mrr-act-month .mrr-act-cell{ aspect-ratio:1; display:flex; align-items:flex-start; justify-content:flex-start; padding:4px 5px; border-radius:6px; }
.mrr-act-month .mrr-act-cell small{ font-size:10.5px; color:var(--mrr-fg2); }
.mrr-act-month .mrr-act-cell[data-level="5"] small, .mrr-act-month .mrr-act-cell[data-level="6"] small,
.mrr-act-month .mrr-act-cell[data-level="7"] small{ color:var(--mrr-bg); }
.mrr-act-foot{ display:flex; flex-wrap:wrap; gap:4px 16px; font-size:12px; color:var(--mrr-fg2); }

.mrr-usage-kpis{ display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; }
.mrr-usage-kpi{ border:1px solid var(--mrr-line-soft); border-radius:10px; background:var(--mrr-bg);
  padding:9px 13px 10px; display:flex; flex-direction:column; gap:3px; min-width:0; transition:border-color .12s; }
.mrr-usage-kpi:hover{ border-color:var(--mrr-line); }
.mrr-usage-kpi-label{ font-size:11.5px; line-height:16px; color:var(--mrr-fg3); font-weight:500; }
.mrr-usage-kpi-tag{ font-size:9.5px; letter-spacing:.02em; padding:1px 6px; border-radius:5px; background:var(--mrr-bg-soft); color:var(--mrr-fg3); margin-left:6px; }
.mrr-usage-kpi-main{ display:flex; align-items:flex-end; justify-content:space-between; gap:8px; }
.mrr-usage-kpi-value{ font-size:22px; line-height:26px; font-weight:600; letter-spacing:-.3px; color:var(--mrr-fg); white-space:nowrap; font-variant-numeric:tabular-nums; }
.mrr-usage-kpi-value small{ font-size:11px; font-weight:500; letter-spacing:0; color:var(--mrr-fg3); margin-left:3px; }
.mrr-usage-kpi-meta{ display:flex; align-items:baseline; gap:3px 10px; flex-wrap:wrap; font-size:11px; line-height:16px; color:var(--mrr-fg3); }
.mrr-usage-kpi-meta b{ color:var(--mrr-fg2); font-weight:600; font-variant-numeric:tabular-nums; }
.mrr-usage-kpi-share{ margin-top:auto; height:3px; border-radius:3px; background:var(--mrr-bg-soft); overflow:hidden; }
.mrr-usage-kpi-share i{ display:block; height:100%; border-radius:3px; background:color-mix(in srgb,var(--mrr-accent) 45%,transparent); }
.mrr-usage-spark{ flex:0 0 auto; color:var(--mrr-accent); opacity:.85; }
.mrr-usage-spark svg{ display:block; width:64px; height:18px; }
.mrr-usage-spark polyline{ fill:none; stroke:currentColor; stroke-width:1.4; stroke-linecap:round; stroke-linejoin:round; }
.mrr-usage-cred{ font-size:9.5px; padding:1px 6px; border-radius:5px; background:var(--mrr-bg-soft); color:var(--mrr-fg3); }

/* 区块（用量页卡片） */
.mrr-usage-section{ border:1px solid var(--mrr-line-soft); border-radius:10px; background:var(--mrr-bg); overflow:hidden; display:flex; flex-direction:column; }
.mrr-usage-sectionhead{ display:flex; align-items:baseline; justify-content:space-between; gap:10px; flex-wrap:wrap;
  padding:9px 16px; min-height:40px; border-bottom:1px solid var(--mrr-line-soft); }
.mrr-usage-sectionhead h3{ margin:0; font-size:14px; line-height:20px; font-weight:600; display:flex; align-items:center; gap:8px; }
.mrr-usage-sectionhead .mrr-usage-sechead-sub{ font-size:11px; color:var(--mrr-fg3); }
.mrr-usage-grid2{ display:grid; grid-template-columns:1.62fr 1fr; gap:12px; align-items:start; }

/* 模型用量表 */
.mrr-usage-modeltable td{ padding:6px 12px; }
.mrr-usage-modeltable tbody tr{ height:40px; }
.mrr-usage-tokencell{ display:flex; flex-direction:column; gap:3px; min-width:120px; }
.mrr-usage-tokenline{ display:flex; align-items:baseline; gap:6px; }
.mrr-usage-tokenline b{ font-weight:600; font-size:12.5px; color:var(--mrr-fg); font-variant-numeric:tabular-nums; }
.mrr-usage-tokenline small{ color:var(--mrr-fg3); font-size:10.5px; }
.mrr-usage-sharebar{ height:4px; border-radius:3px; background:var(--mrr-bg-soft); overflow:hidden; }
.mrr-usage-sharebar i{ display:block; height:100%; border-radius:3px; background:var(--mrr-accent); opacity:.62; }
.mrr-usage-modelname{ display:flex; flex-direction:column; gap:1px; min-width:0; }
.mrr-usage-modelname b{ font-weight:600; font-size:13px; line-height:18px; color:var(--mrr-fg); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:260px; }
.mrr-usage-modelname span{ font-size:11px; line-height:15px; color:var(--mrr-fg3); }
.mrr-usage-cell2{ display:flex; flex-direction:column; gap:1px; line-height:1.35; }
.mrr-usage-cell2 small{ color:var(--mrr-fg3); font-size:10.5px; }
.mrr-usage-dim{ color:var(--mrr-fg3); }
.mrr-usage-num{ font-variant-numeric:tabular-nums; font-weight:600; color:var(--mrr-fg2); }

/* 厂商分布 */
.mrr-usage-providers{ display:flex; flex-direction:column; gap:1px; padding:4px 16px 8px; }
.mrr-usage-prow{ display:flex; align-items:center; gap:10px; min-width:0; height:28px; }
.mrr-usage-pname{ flex:0 0 92px; font-size:12px; font-weight:500; color:var(--mrr-fg2); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.mrr-usage-pbar{ flex:1 1 auto; height:6px; border-radius:3px; background:var(--mrr-bg-soft); overflow:hidden; }
.mrr-usage-pbar i{ display:block; height:100%; border-radius:3px; background:var(--mrr-accent); }
.mrr-usage-prow:nth-child(n+2) .mrr-usage-pbar i{ opacity:.62; }
.mrr-usage-pval{ flex:0 0 44px; text-align:right; font-size:11.5px; font-weight:600; font-variant-numeric:tabular-nums; }
.mrr-usage-pmeta{ flex:0 0 104px; text-align:right; font-size:10.5px; color:var(--mrr-fg3); white-space:nowrap; }

/* 按工具分布 / 工具筛选 / 排行里的工具标签 */
.mrr-usage-toolrow{ appearance:none; border:0; background:transparent; width:100%; padding:0 6px; margin:0 -6px; box-sizing:content-box;
  font:inherit; color:inherit; text-align:left; cursor:pointer; border-radius:6px; }
.mrr-usage-toolrow:hover{ background:var(--mrr-hover); }
.mrr-usage-toolrow:focus-visible{ outline:2px solid var(--mrr-accent); outline-offset:1px; }
.mrr-usage-toolrow .mrr-usage-pname{ flex-basis:120px; }
.mrr-usage-toolrow .mrr-usage-pmeta{ flex-basis:168px; }
.mrr-usage-toolseg{ max-width:100%; overflow-x:auto; }
.mrr-usage-toolseg button{ white-space:nowrap; }
.mrr-usage-modelname .mrr-usage-tooltags{ display:flex; flex-wrap:wrap; gap:4px; margin-top:2px; }
.mrr-usage-tooltags i{ font-style:normal; font-size:10px; line-height:15px; padding:0 5px; border-radius:4px;
  background:var(--mrr-bg-soft); color:var(--mrr-fg3); border:1px solid var(--mrr-line-soft); white-space:nowrap; }
.mrr-usage-pricenote{ margin:6px 16px 10px; font-size:11px; color:var(--mrr-fg3); }

/* 趋势图 */
.mrr-usage-chart{ padding:8px 12px 4px; }
.mrr-usage-chart svg{ display:block; width:100%; height:auto; overflow:visible; }
.mrr-usage-chart rect{ fill:color-mix(in srgb,var(--mrr-accent) 42%,transparent); transition:fill .12s; }
.mrr-usage-chart rect[data-today="1"]{ fill:var(--mrr-accent); }
.mrr-usage-chart rect:hover{ fill:var(--mrr-accent); }
.mrr-usage-chart .mrr-usage-axis{ fill:var(--mrr-fg3); font-size:10px; }
.mrr-usage-chart .mrr-usage-gridline{ stroke:var(--mrr-line-soft); stroke-width:1; }
.mrr-usage-chartfoot{ display:flex; align-items:center; justify-content:space-between; gap:10px; padding:0 16px 8px; font-size:10.5px; color:var(--mrr-fg3); }

/* 账户 */
.mrr-usage-accounts{ display:flex; flex-direction:column; gap:0; padding:2px 14px 8px; }
.mrr-usage-account{ padding:6px 0 7px; border-bottom:1px solid var(--mrr-line-soft); display:flex; flex-direction:column; gap:4px; }
.mrr-usage-account:last-child{ border-bottom:0; padding-bottom:4px; }
.mrr-usage-accounthead{ display:flex; align-items:baseline; gap:8px; flex-wrap:wrap; }
.mrr-usage-accounthead b{ font-size:12.5px; color:var(--mrr-fg); font-weight:600; }
.mrr-usage-accounthead .mrr-usage-dim{ margin-left:auto; font-size:10.5px; }
.mrr-usage-balance{ font-size:16px; line-height:20px; font-weight:600; color:var(--mrr-fg); display:flex; align-items:baseline; gap:5px; font-variant-numeric:tabular-nums; }
.mrr-usage-balance small{ font-size:10.5px; font-weight:500; color:var(--mrr-fg3); }
.mrr-usage-plan{ display:grid; grid-template-columns:34px 1fr auto; align-items:center; gap:8px; font-size:10.5px; color:var(--mrr-fg3); height:18px; }
.mrr-usage-planbar{ height:4px; border-radius:3px; background:var(--mrr-bg-soft); overflow:hidden; }
.mrr-usage-planbar i{ display:block; height:100%; border-radius:3px; background:var(--mrr-accent); }
.mrr-usage-acct-state{ font-size:11px; line-height:17px; color:var(--mrr-fg3); }

/* 接入清单（用量页内） */
.mrr-usage-connusage{ margin-top:7px; padding-top:6px; border-top:1px solid var(--mrr-line-soft);
  display:flex; align-items:center; gap:4px 10px; flex-wrap:wrap; font-size:10.5px; color:var(--mrr-fg3); }
.mrr-usage-connusage b{ color:var(--mrr-fg2); font-weight:600; font-variant-numeric:tabular-nums; }

/* 空态 / 骨架 */
.mrr-usage-empty{ border:1px solid var(--mrr-line-soft); border-radius:10px; padding:40px 20px; text-align:center; color:var(--mrr-fg3); }
.mrr-usage-empty b{ display:block; color:var(--mrr-fg); font-size:15px; font-weight:600; margin-bottom:6px; }
.mrr-usage-empty p{ margin:0 auto 14px; max-width:420px; font-size:12.5px; line-height:20px; }
.mrr-usage-skeleton{ padding:14px 16px; display:flex; flex-direction:column; gap:9px; }
.mrr-usage-skbar{ height:12px; border-radius:6px; background:var(--mrr-bg-soft); position:relative; overflow:hidden; }
.mrr-usage-skbar::after{ content:""; position:absolute; inset:0; transform:translateX(-100%);
  background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--mrr-bg) 65%,transparent),transparent); animation:mrr-shimmer 1.4s linear infinite; }
.mrr-usage-skbar[data-w="1"]{ width:100%; } .mrr-usage-skbar[data-w="2"]{ width:72%; } .mrr-usage-skbar[data-w="3"]{ width:46%; }
@keyframes mrr-shimmer{ to{ transform:translateX(100%); } }

/* ==========================================================================
   能力榜（mrr-lb-*）
   ========================================================================== */
.mrr-lb{ display:flex; flex-direction:column; gap:10px; }
.mrr-lb-head{ display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:0 2px 2px; font-size:11.5px; line-height:18px; color:var(--mrr-fg3); }
.mrr-lb-titleline{ display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.mrr-lb-titleline h2{ margin:0; font-size:14px; line-height:20px; font-weight:600; color:var(--mrr-fg); }
.mrr-lb-badge{ display:inline-flex; align-items:center; height:21px; padding:0 8px; border-radius:6px;
  background:var(--mrr-accent-soft); color:var(--mrr-accent); font-size:11px; font-weight:600; letter-spacing:.01em; }
.mrr-lb-sub{ font-size:11.5px; color:var(--mrr-fg3); display:flex; align-items:center; gap:4px 10px; flex-wrap:wrap; }
.mrr-lb-sub a{ color:var(--mrr-fg3); text-decoration:none; border-bottom:1px dotted var(--mrr-line); }
.mrr-lb-sub a:hover{ color:var(--mrr-accent); }
.mrr-lb-notes{ font-size:11.5px; line-height:17px; color:var(--mrr-fg3); }
.mrr-lb-notes summary{ cursor:pointer; color:var(--mrr-fg2); }
.mrr-lb-notes ul{ margin:6px 0 0; padding-left:18px; display:flex; flex-direction:column; gap:3px; }
.mrr-lb-chips{ display:flex; align-items:center; gap:6px; flex-wrap:wrap; padding:0 0 2px; }
.mrr-lb-chiplabel{ font-size:10.5px; letter-spacing:.04em; color:var(--mrr-fg3); margin-right:2px; }
.mrr-lb-table td{ padding:6px 12px; }
.mrr-lb-heats{ display:inline-flex; gap:3px; justify-content:flex-end; }
.mrr-lb-heat{ display:inline-flex; width:22px; height:22px; border-radius:4px; align-items:center; justify-content:center;
  background:var(--mrr-bg-soft); color:var(--mrr-fg3); font-size:9.5px; font-weight:600; font-variant-numeric:tabular-nums; }
.mrr-lb-heat[data-tier="0"]{ background:color-mix(in srgb,var(--mrr-accent) 12%,transparent); color:var(--mrr-fg2); }
.mrr-lb-heat[data-tier="1"]{ background:color-mix(in srgb,var(--mrr-accent) 30%,transparent); color:var(--mrr-fg); }
.mrr-lb-heat[data-tier="2"]{ background:color-mix(in srgb,var(--mrr-accent) 55%,transparent); color:#fff; }
.mrr-lb-heat[data-tier="3"]{ background:color-mix(in srgb,var(--mrr-accent) 85%,transparent); color:#fff; }
.mrr-lb-heat[data-missing="1"]{ background:transparent; border:1px dashed var(--mrr-line); color:var(--mrr-fg-dim); }
.mrr-lb-heat[data-sel="1"]{ box-shadow:0 0 0 1.5px var(--mrr-accent); }
/* 注意：th 不能改成 flex（会脱离 table-cell 导致列错位），用块级内容 + 右对齐代替 */
.mrr-table thead th.mrr-lb-cell-head{ text-align:right; padding-top:6px; padding-bottom:6px; }
.mrr-lb-cell-head > span:first-child{ display:block; }
.mrr-lb-cell-head .mrr-lb-codes{ display:flex; justify-content:flex-end; gap:3px; margin-top:3px; }
.mrr-lb-codes span{ width:22px; text-align:center; font-size:8.5px; line-height:11px; letter-spacing:.05em; color:var(--mrr-fg-dim); font-weight:600; }
.mrr-lb-legend{ display:inline-flex; align-items:center; gap:3px; margin-left:6px; }
.mrr-lb-legend i{ width:9px; height:9px; border-radius:2px; display:inline-block; }
.mrr-lb-legend i[data-tier="0"]{ background:color-mix(in srgb,var(--mrr-accent) 12%,transparent); }
.mrr-lb-legend i[data-tier="1"]{ background:color-mix(in srgb,var(--mrr-accent) 30%,transparent); }
.mrr-lb-legend i[data-tier="2"]{ background:color-mix(in srgb,var(--mrr-accent) 55%,transparent); }
.mrr-lb-legend i[data-tier="3"]{ background:color-mix(in srgb,var(--mrr-accent) 85%,transparent); }
.mrr-lb-catname{ color:var(--mrr-fg2); }
.mrr-lb-foot{ font-size:11px; line-height:17px; color:var(--mrr-fg3); padding:0 2px; display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; }

/* ==========================================================================
   明细抽屉
   ========================================================================== */
.mrr-drawer-mask{ position:fixed; inset:0; z-index:40; background:var(--mrr-mask); display:flex; justify-content:flex-end; }
.mrr-drawer-mask[data-state="closing"]{ pointer-events:none; }
.mrr-drawer{ width:min(420px,92vw); height:100%; background:var(--mrr-bg-raised); border-left:1px solid var(--mrr-line);
  box-shadow:-8px 0 32px rgba(15,23,42,.16); display:flex; flex-direction:column; overflow:hidden; }
.mrr-drawer-head{ flex:0 0 auto; display:flex; align-items:flex-start; gap:10px; padding:15px 14px 12px 16px; border-bottom:1px solid var(--mrr-line-soft); }
.mrr-drawer-head-main{ min-width:0; flex:1; }
.mrr-drawer-head h2{ margin:0 0 3px; font-size:15px; line-height:22px; font-weight:600; color:var(--mrr-fg); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.mrr-drawer-sub{ display:flex; align-items:center; gap:6px; flex-wrap:wrap; font-size:11.5px; line-height:16px; color:var(--mrr-fg3); }
.mrr-drawer-close{ appearance:none; flex:0 0 auto; width:28px; height:28px; border:0; border-radius:7px;
  background:transparent; color:var(--mrr-fg3); font-size:17px; line-height:1; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; }
.mrr-drawer-close:hover{ background:var(--mrr-hover); color:var(--mrr-fg); }
.mrr-drawer-close:focus-visible{ outline:2px solid var(--mrr-accent); outline-offset:2px; }
.mrr-drawer-body{ flex:1; overflow-y:auto; padding:2px 16px 22px; }
.mrr-drawer-sec{ padding:12px 0 3px; border-top:1px solid var(--mrr-line-soft); }
.mrr-drawer-sec:first-child{ border-top:0; }
.mrr-drawer-label{ margin:0 0 8px; font-size:10.5px; line-height:14px; font-weight:500; letter-spacing:.06em; color:var(--mrr-fg3); }
.mrr-kvgrid{ display:grid; grid-template-columns:1fr 1fr; gap:9px 12px; }
.mrr-kv{ display:flex; flex-direction:column; gap:2px; min-width:0; }
.mrr-kv-label{ font-size:10.5px; line-height:14px; color:var(--mrr-fg3); }
.mrr-kv-value{ font-size:14px; line-height:19px; font-weight:600; color:var(--mrr-fg); display:flex; align-items:baseline; gap:5px; font-variant-numeric:tabular-nums; }
.mrr-kv-value small{ font-size:10.5px; font-weight:500; color:var(--mrr-fg3); }
.mrr-kvrow{ display:flex; align-items:baseline; justify-content:space-between; gap:12px; padding:4px 0; font-size:12px; line-height:18px; }
.mrr-kvrow span:first-child{ color:var(--mrr-fg3); }
.mrr-kvrow b{ font-weight:600; color:var(--mrr-fg); font-variant-numeric:tabular-nums; text-align:right; }
.mrr-bench{ display:flex; align-items:center; gap:9px; height:25px; }
.mrr-bench-name{ flex:0 0 138px; font-size:11.5px; color:var(--mrr-fg2); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.mrr-bench-w{ font-size:9.5px; color:var(--mrr-fg-dim); margin-left:3px; }
.mrr-bench-track{ flex:1; height:4px; border-radius:3px; background:var(--mrr-bg-soft); overflow:hidden; }
.mrr-bench-track i{ display:block; height:100%; border-radius:3px; background:var(--mrr-accent); }
.mrr-bench-track[data-quiet="1"] i{ opacity:.55; }
.mrr-bench-val{ flex:0 0 48px; text-align:right; font-size:11.5px; font-weight:600; font-variant-numeric:tabular-nums; }
.mrr-usagebox{ border:1px solid var(--mrr-line-soft); border-radius:8px; padding:9px 12px; background:var(--mrr-bg-soft); }
.mrr-usagebox-top{ display:flex; align-items:baseline; gap:8px; flex-wrap:wrap; }
.mrr-usagebox-top b{ font-size:17px; line-height:22px; font-weight:600; color:var(--mrr-fg); font-variant-numeric:tabular-nums; }
.mrr-usagebox-top b small{ font-size:11px; font-weight:500; color:var(--mrr-fg3); margin-left:2px; }
.mrr-usagebox-sub{ margin-top:3px; font-size:11px; line-height:17px; color:var(--mrr-fg3); display:flex; gap:3px 8px; flex-wrap:wrap; }
.mrr-drawer-foot{ font-size:10.5px; line-height:17px; color:var(--mrr-fg3); padding:0; }

/* ---------- 窄屏：表格转卡片 ---------- */
@container rank-panel (max-width:900px){

  .mrr-head{ padding-top:16px; flex-wrap:wrap; align-items:flex-start; }
  .mrr-headtitle h1{ font-size:17px; line-height:24px; }
  .mrr-headactions{ margin-left:0; }
  .mrr-tabs{ overflow-x:auto; scrollbar-width:none; -ms-overflow-style:none;
    -webkit-mask-image:linear-gradient(to right,#000 calc(100% - 22px),transparent);
    mask-image:linear-gradient(to right,#000 calc(100% - 22px),transparent); }
  .mrr-tabs::-webkit-scrollbar{ display:none; }
  .mrr-filters{ padding:10px 0; }
  .mrr-search{ max-width:none; flex-basis:100%; }
  .mrr-usage-grid2{ grid-template-columns:1fr; }
  .mrr-usage-kpis{ grid-template-columns:repeat(2,minmax(0,1fr)); }
  .mrr-usage-kpi-value{ font-size:20px; }
  .mrr-usage-overview-head{ align-items:flex-start; }

  .mrr-footer{ flex-direction:column; }
  .mrr-srcbar-asof{ margin-left:0; }
  .mrr-table colgroup, .mrr-table thead{ display:none; }
  .mrr-table thead:has(.mrr-th-sort){ display:block; position:static; }
  .mrr-table thead:has(.mrr-th-sort) tr{ display:flex; gap:4px; padding:6px; flex-wrap:wrap; }
  .mrr-table thead:has(.mrr-th-sort) th{ display:none; }
  .mrr-table thead:has(.mrr-th-sort) th.mrr-th-sort{ display:block; position:static; min-width:0!important; width:auto; padding:5px 8px; border:0; border-radius:5px; }
  .mrr-table thead th.mrr-th-sort[data-active="1"]{ background:var(--mrr-accent-soft); }
  .mrr-table, .mrr-table tbody{ display:block; }
  .mrr-table tbody tr{ display:flex; flex-wrap:wrap; align-items:center; gap:3px 8px;
    height:auto; margin:0 0 8px; padding:10px 12px; border:1px solid var(--mrr-line-soft); border-radius:9px; }
  .mrr-table tbody tr:last-child{ margin-bottom:0; }
  .mrr-table tbody td{ display:block; padding:0; border:0; }
  .mrr-table tbody tr:hover{ box-shadow:none; }
  .mrr-table tbody td[data-label]{ order:6; flex:0 0 auto; display:inline-flex; align-items:baseline; gap:5px; }
  .mrr-table tbody td[data-label]:not(.mrr-td-status)::before{ content:attr(data-label); font-size:10.5px; color:var(--mrr-fg-dim); white-space:nowrap; }
  .mrr-table tbody td.mrr-td-rank{ order:1; width:auto; min-width:22px; }
  .mrr-table tbody td.mrr-td-model{ order:2; flex:1 1 45%; min-width:0; }
  .mrr-table tbody td.mrr-td-status{ order:3; margin-left:auto; text-align:right; }
  .mrr-table tbody td.mrr-td-metric{ order:4; flex:0 0 100%; display:flex; align-items:center; gap:8px; margin-top:3px; }
  .mrr-table tbody td.mrr-td-metric::before{ content:attr(data-label); font-size:10.5px; color:var(--mrr-fg-dim); min-width:64px; }
  .mrr-table tbody td.mrr-td-heat{ order:5; flex:0 0 100%; margin-top:3px; }
  .mrr-table tbody td .mrr-bar{ flex:0 0 64px; }
  .mrr-modelname b,.mrr-modelname span{ max-width:100%; }
  .mrr-lb-heats{ justify-content:flex-start; }
  .mrr-lb-head{ align-items:flex-start; }
  .mrr-usage-pmeta{ flex-basis:84px; }
  .mrr-usage-pname{ flex-basis:76px; }
}
@container rank-panel (max-width:620px){
  .mrr-usage-kpis{ grid-template-columns:1fr; }
  .mrr-usage-seg{ overflow-x:auto; }
  .mrr-usage-accounthead .mrr-usage-dim{ display:none; }

}
@media(max-width:620px){
  .mrr-drawer{ width:100%; }
  .mrr-kvgrid{ grid-template-columns:1fr; }
}
@media (prefers-reduced-motion: reduce){
  .mrr-root *{ animation-duration:.01ms !important; animation-iteration-count:1 !important; transition-duration:.01ms !important; }
}
[data-ds-dark-theme] .mrr-root{ --mrr-good:#3dd68c; --mrr-bad:#ff6369; }
[data-ds-dark-theme] .mrr-root{ --mrr-tool-codex:#e6e8eb; --mrr-tool-dsh:#7c93ff; }
@container rank-panel (max-width:900px){
  .mrr-ov-top{ grid-template-columns:minmax(0,1fr); gap:18px; }
  .mrr-ov-stats{ grid-template-columns:repeat(3,minmax(0,1fr)); }
}
@container rank-panel (max-width:620px){
  .mrr-ov, .mrr-act{ padding:14px 12px; gap:18px; }
  .mrr-ov-hero{ font-size:32px; line-height:36px; }
  .mrr-ov-stats{ grid-template-columns:repeat(2,minmax(0,1fr)); }
  .mrr-ov-stat b{ font-size:17px; }
  .mrr-ov-name{ width:auto; }
  .mrr-act-wd{ display:none; }
  .mrr-act-months{ margin-left:0; font-size:9.5px; }
  .mrr-act-weeks, .mrr-act-months, .mrr-act-week{ gap:2px; }
  .mrr-act-cell{ border-radius:2px; }
}

/* 状态点 / 状态条分隔符（designer 阶段 B 新增结构） */
.mrr-livedot{ width:6px; height:6px; border-radius:50%; background:var(--mrr-good); flex:0 0 auto;
  box-shadow:0 0 0 3px color-mix(in srgb,var(--mrr-good) 16%,transparent); }
.mrr-livedot[data-kind="stale"]{ background:var(--mrr-warn); box-shadow:0 0 0 3px color-mix(in srgb,var(--mrr-warn) 18%,transparent); }
.mrr-livedot[data-kind="off"]{ background:var(--mrr-fg-dim); box-shadow:none; }
.mrr-srcbar-sep{ color:var(--mrr-fg-dim); }

.mrr-drawer-org{ display:inline-flex; align-items:center; gap:5px; }
.mrr-drawer-title{ font-size:15px; }
.mrr-drawer-link{ font-size:12px; color:var(--mrr-link); text-decoration:none; border-bottom:1px dotted color-mix(in srgb,var(--mrr-link) 40%,transparent); }
.mrr-drawer-link:hover{ border-bottom-style:solid; }
.mrr-usagebox-unit{ font-size:11px; font-weight:500; color:var(--mrr-fg3); margin-left:2px; }
.mrr-drawer-foot{ flex:0 0 auto; padding:10px 16px 12px; border-top:1px solid var(--mrr-line-soft); }

/* 数字列对齐（designer 阶段 B 补丁 2） */
.mrr-table thead th.mrr-th-num{ text-align:right; }
.mrr-table tbody td.mrr-td-num{ text-align:right; white-space:nowrap; }
.mrr-table thead th.mrr-th-num .mrr-sortarrow{ margin-left:2px; }

/* 用量模型表：右栏窄容器下的列宽收紧（保证 7 列在 1180 不溢出） */
.mrr-usage-modeltable td, .mrr-usage-modeltable th{ padding-left:8px; padding-right:8px; }
.mrr-usage-modeltable td:first-child, .mrr-usage-modeltable th:first-child{ padding-left:12px; width:38px; }
.mrr-usage-modeltable td:last-child, .mrr-usage-modeltable th:last-child{ padding-right:12px; }
.mrr-usage-modeltable .mrr-usage-modelname b{ max-width:248px; }
.mrr-usage-modeltable .mrr-usage-tokencell{ min-width:104px; }


/* Lead 复核意见补丁（designer 阶段 B 补丁 3） */
.mrr-usage-linkbtn{ appearance:none; border:0; background:transparent; color:var(--mrr-fg3); cursor:pointer;
  font-size:11.5px; line-height:18px; padding:2px 4px; border-radius:5px;
  text-decoration:underline; text-decoration-style:dotted; text-underline-offset:3px; }
.mrr-usage-linkbtn:hover{ color:var(--mrr-accent); }
.mrr-usage-linkbtn:disabled{ opacity:.6; cursor:default; text-decoration:none; }
.mrr-usage-linkbtn:focus-visible{ outline:2px solid var(--mrr-accent); outline-offset:2px; }
.mrr-lb-codes span{ font-size:9.5px; }
.mrr-lb-legend{ cursor:help; }
.mrr-lb-legend .mrr-lb-chiplabel{ letter-spacing:.04em; color:var(--mrr-fg3); }

.mrr-directory{ display:grid; gap:8px; }
.mrr-localgrid{ grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr)); align-items:start; }
.mrr-localcard{ min-width:0; }
.mrr-channel-head{ display:flex; align-items:center; flex-wrap:wrap; justify-content:space-between; gap:3px 8px; margin:0 0 7px; }
.mrr-localcard h4{ margin:0; font-size:13px; overflow-wrap:anywhere; }
.mrr-localcard h4 small{ display:inline-block; margin-left:8px; color:var(--mrr-fg3); font-weight:400; }
.mrr-modelchip{ max-width:100%; border-radius:7px; white-space:normal; overflow-wrap:anywhere; line-height:1.3; }
.mrr-modelchip small{ display:block; font:10px/1.4 var(--mrr-mono); color:var(--mrr-fg3); }
.mrr-disclosure,.mrr-pages button,.mrr-clear{ font:inherit; color:var(--mrr-link); background:transparent; border:0; border-radius:5px; cursor:pointer; }
.mrr-disclosure{ display:inline-flex; align-items:center; gap:7px; margin:0; min-height:28px; padding:4px 3px; font-size:12px; }
.mrr-disclosure::before{ content:""; width:6px; height:6px; border:solid currentColor; border-width:0 1.5px 1.5px 0; transform:rotate(-45deg); transition:transform var(--mrr-motion-fast) var(--mrr-motion-ease); }
.mrr-disclosure[aria-expanded=true]::before{ transform:rotate(45deg); }
.mrr-ranked>.mrr-disclosure{ margin:0; padding:10px 14px; }
.mrr-pages{ display:flex; align-items:center; justify-content:flex-end; gap:8px; padding:5px 10px; font-size:12px; color:var(--mrr-fg3); }
.mrr-pages button{ min-height:28px; padding:2px 6px; }
.mrr-pages button:disabled{ color:var(--mrr-fg-dim); cursor:default; }
.mrr-pages button:not(:disabled):hover,.mrr-disclosure:hover,.mrr-clear:hover{ background:var(--mrr-hover); }
.mrr-clear{ position:absolute; right:2px; top:2px; width:28px; height:28px; font-size:18px; }
.mrr-diagnostics{ color:var(--mrr-fg3); font-size:12px; }
.mrr-diagnostics summary{ cursor:pointer; }
.mrr-rankrow b{ min-width:0; overflow-wrap:anywhere; }
.mrr-localmodels,.mrr-ranklist{ animation:mrr-tab-enter var(--mrr-motion-fast) var(--mrr-motion-ease); }
@container rank-panel (max-width:620px){
  .mrr-usage-overview-head,.mrr-usage-head{ flex-wrap:wrap; }
  .mrr-usage-kpis{ grid-template-columns:repeat(2,minmax(0,1fr)); }
  .mrr-share{ gap:6px; padding:0 8px; }
  .mrr-share .mrr-shareauthor{ flex:0 1 42%; min-width:0; overflow-wrap:anywhere; }
  .mrr-usage-overview-actions,.mrr-usage-toolbar,.mrr-search{ min-width:0; max-width:100%; }
}

@container rank-panel (max-width:620px){
  .mrr-usage-toolrow .mrr-usage-pname{ flex-basis:92px; }
  .mrr-usage-toolrow .mrr-usage-pmeta{ flex-basis:auto; flex-shrink:1; min-width:0; overflow:hidden; text-overflow:ellipsis; }
}
@container rank-panel (max-width:380px){
  .mrr-usage-kpis{ grid-template-columns:1fr; }
  .mrr-usage-toolrow .mrr-usage-pmeta{ display:none; }
}
.mrr-tab::after{ content:""; position:absolute; left:10px; right:10px; bottom:0; height:2px; border-radius:2px; background:var(--mrr-accent); transform:scaleX(.6); opacity:0;
  transition:transform var(--mrr-motion-fast) var(--mrr-motion-ease),opacity var(--mrr-motion-fast) var(--mrr-motion-ease); }
.mrr-tab[data-active="1"]::after{ bottom:0; transform:scaleX(1); opacity:1; }
.mrr-th-sort .mrr-sortarrow{ display:inline-block; transition:transform var(--mrr-motion-fast) var(--mrr-motion-ease); }
.mrr-th-sort[aria-sort="ascending"] .mrr-sortarrow{ transform:rotate(180deg); }
.mrr-refresh-feedback{ color:var(--mrr-fg3); font-size:12px; }
.mrr-exportbtn{ min-width:74px; }
/* Unified motion: state changes only; never animate sorting or table geometry. */
.mrr-root{
  --mrr-motion-fast:120ms;
  --mrr-motion-normal:200ms;
  --mrr-motion-exit:140ms;
  --mrr-motion-ease:cubic-bezier(.2,.8,.2,1);
}
.mrr-tabpanel{ animation:mrr-tab-enter var(--mrr-motion-normal) var(--mrr-motion-ease); }
@keyframes mrr-tab-enter{ from{ opacity:.75; } to{ opacity:1; } }
.mrr-root button,.mrr-root a,.mrr-root .mrr-search input,.mrr-root .mrr-usage-kpi,
.mrr-root .mrr-table tbody tr,.mrr-root .mrr-usage-chart rect{
  transition-property:background-color,border-color,color,box-shadow,fill;
  transition-duration:var(--mrr-motion-fast);
  transition-timing-function:var(--mrr-motion-ease);
}
.mrr-root button,.mrr-root a{ touch-action:manipulation; }
.mrr-root button:focus-visible,.mrr-root a:focus-visible{
  outline:2px solid var(--mrr-accent); outline-offset:2px;
}
.mrr-root button:not(:disabled):active{ background-color:var(--mrr-active); }
.mrr-root .mrr-share .mrr-sharebar i{ transition:none; }
.mrr-drawer-body{ overscroll-behavior:contain; }
@media (prefers-reduced-motion: reduce){
  .mrr-root{ --mrr-motion-fast:0ms; --mrr-motion-normal:0ms; --mrr-motion-exit:0ms; }
  .mrr-root,.mrr-root::before,.mrr-root::after,
  .mrr-root *,.mrr-root *::before,.mrr-root *::after{
    animation:none !important; transition:none !important; scroll-behavior:auto !important;
  }
}
`;

function installStyles() {
    let el = document.getElementById(STYLE_ID);
    if (el) return () => {};
    el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = CSS;
    (document.head || document.documentElement).appendChild(el);
    return () => { try { el && el.remove(); } catch { /* noop */ } };
  }

  // ---------------------------------------------------------------------------
  // 工具
  // ---------------------------------------------------------------------------

  function rpcGet(method) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RPC_TIMEOUT_MS);
    return fetch(`${RPC_BASE}/${method}`, { method: 'GET', signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then((raw) => { clearTimeout(timer); try { return JSON.parse(raw); } catch { throw new Error(t('common.notJson')); } })
      .catch((err) => { clearTimeout(timer); throw err; });
  }

  function rpcPost(method, body, timeoutMs = 60000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetch(`${RPC_BASE}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then((raw) => { clearTimeout(timer); try { return JSON.parse(raw); } catch { throw new Error(t('common.notJson')); } })
      .catch((err) => { clearTimeout(timer); throw err; });
  }

  function fmtCtx(tokens) {
    if (typeof tokens !== 'number' || !Number.isFinite(tokens)) return '—';
    if (tokens >= 1_000_000) {
      const m = tokens / 1_000_000;
      return `${Number.isInteger(m) ? m : m.toFixed(m < 10 ? 1 : 0)}M`;
    }
    if (tokens >= 1000) return `${Math.round(tokens / 1000)}K`;
    return String(tokens);
  }

  function fmtPrice(v) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
    if (v === 0) return t('fmt.free');
    if (v < 1) return '$' + v.toFixed(2).replace(/0$/, '');
    return '$' + (v < 10 ? v.toFixed(v % 1 === 0 ? 0 : 1) : Math.round(v));
  }

  function fmtSpeed(v) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
    return `${Math.round(v)} t/s`;
  }

  function fmtTtft(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms)) return null;
    return t('fmt.ttft', { s: (ms / 1000).toFixed(2) });
  }

  function relTime(isoLike) {
    const ts = Date.parse(isoLike);
    if (!Number.isFinite(ts)) return '';
    const diff = Date.now() - ts;
    if (diff < 60_000) return t('fmt.justNow');
    const min = Math.floor(diff / 60_000);
    if (min < 60) return t('fmt.minAgo', { n: min });
    const hr = Math.floor(min / 60);
    if (hr < 24) return t('fmt.hourAgo', { n: hr });
    // 超过一天显示日期：zh-CN →「12月3日」，en-US →「Dec 3」
    const d = new Date(ts);
    try {
      return d.toLocaleDateString(localeTag(), currentLang() === 'en' ? { month: 'short', day: 'numeric' } : { month: 'long', day: 'numeric' });
    } catch {
      return currentLang() === 'en' ? `${d.getMonth() + 1}/${d.getDate()}` : `${d.getMonth() + 1}月${d.getDate()}日`;
    }
  }

  // 搜索/匹配归一化：NFKC + 小写 + 去括注 + 只保留 Unicode 字母/数字 + 去尾部 contributor。
  // - 保留中文/日文/西里尔等（P1-04：旧实现只留 [a-z0-9]，中文搜索会退化成空查询=全放行）；
  // - \p{L}/\p{N} 用 RegExp 字符串构造，旧引擎不支持 u 属性类时回退到 CJK 等常见区段。
  const SEARCH_STRIP_RE = (() => {
    try { return new RegExp('[^\\p{L}\\p{N}]+', 'gu'); } catch { /* older engines */ }
    return /[^a-z0-9\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]+/g;
  })();
  function normKey(str) {
    return String(str || '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .replace(SEARCH_STRIP_RE, '')
      .replace(/contributor$/, '');
  }

  // ---------------------------------------------------------------------------
  // 用量口径：格式化 / 日期（所有数字来自宿主 /usage，本层只做展示，不推算业务数字）
  // ---------------------------------------------------------------------------

  function fmtTokens(n) {
    if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
    if (n >= 1e9) { const v = n / 1e9; return `${v >= 10 ? Math.round(v) : v.toFixed(1)}B`; }
    if (n >= 1e6) { const v = n / 1e6; return `${v >= 100 ? Math.round(v) : v.toFixed(1)}M`; }
    if (n >= 1e3) { const v = n / 1e3; return `${v >= 100 ? Math.round(v) : v.toFixed(1)}K`; }
    return String(Math.round(n));
  }

  function fmtInt(n) {
    if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  // 费用是估算值：null 表示「一个模型都无法定价」，必须显示 — 而不是 0
  function fmtCost(v) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
    if (v === 0) return '$0.00';
    if (v < 0.01) return '<$0.01';
    if (v < 1) return '$' + v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    if (v >= 1000) return '$' + fmtInt(v);
    return '$' + v.toFixed(2);
  }

  function fmtPct(ratio) {
    if (typeof ratio !== 'number' || !Number.isFinite(ratio)) return '—';
    const p = ratio * 100;
    if (p === 0) return '0%';
    if (p < 0.1) return '<0.1%';
    return `${p >= 10 ? Math.round(p) : p.toFixed(1)}%`;
  }

  // O1：costCoverage=0 有两种语义——「没有任何可定价模型」≠「0% 覆盖」，
  // 不能显示「定价覆盖 0%」（内置快照/首次联网前 AA 价格为空时会出现）。
  function costCoverageInfo(metrics, coverage) {
    if (typeof coverage !== 'number' || !Number.isFinite(coverage) || coverage < 0) return null;
    if (coverage === 0) {
      const noPriced = !metrics || metrics.estimatedCostUsd == null;
      const text = noPriced ? t('cov.needRefresh') : t('cov.noPriced');
      return {
        kind: 'none',
        text,
        tag: noPriced ? t('cov.needRefresh.tag') : text,
        title: noPriced ? t('cov.needRefresh.title') : t('cov.noPriced.title'),
      };
    }
    const pct = fmtPct(coverage);
    return { kind: 'partial', text: t('cov.partial', { pct }), tag: t('cov.partial.tag', { pct }), title: t('cov.partial.title') };
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  // 本机时区自然日（与宿主 Asia/Shanghai 的自然日分桶保持一致；同一台机器时区一致）
  function localDayKey(date) {
    const d = date instanceof Date ? date : new Date(date || Date.now());
    if (!Number.isFinite(d.getTime())) return '';
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function fmtSessionCount(n) {
    if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
    return fmtInt(n);
  }

  // 未来时间（套餐窗口重置）：与 relTime 互补
  function fmtEta(isoLike) {
    const ts = Date.parse(isoLike);
    if (!Number.isFinite(ts)) return '';
    const diff = ts - Date.now();
    if (diff <= 0) return t('fmt.resetSoon');
    const min = Math.floor(diff / 60_000);
    if (min < 60) return t('fmt.resetMin', { n: Math.max(1, min) });
    const hr = Math.floor(min / 60);
    if (hr < 24) return t('fmt.resetHour', { n: hr });
    return t('fmt.resetDay', { n: Math.floor(hr / 24) });
  }

  // 把契约里的 ranges 收敛成一个「永远有结构」的视图，字段缺失时全部降级为 — / 空
  function usageRangeView(usage, range) {
    const ranges = (usage && usage.ranges) || {};
    const fallback = (usage && usage.totals) || {};
    const bucket = ranges[range] || {};
    return {
      metrics: bucket.metrics || (range === 'all' ? fallback : {}),
      byModel: Array.isArray(bucket.byModel) ? bucket.byModel : [],
      byProvider: Array.isArray(bucket.byProvider) ? bucket.byProvider : [],
      byTool: Array.isArray(bucket.byTool) ? bucket.byTool : [],
      costCoverage: typeof bucket.costCoverage === 'number' ? bucket.costCoverage : null,
    };
  }

  // 工具 id → 产品名（未知 id 原样显示）
  function toolName(id) {
    const key = `tool.${id}`;
    const text = t(key);
    return text === key ? String(id || '') : text;
  }

  // 有用量的工具（宿主 views 里 totals 非零），按累计 tokens 降序
  function usageToolsWithData(usage) {
    const views = usage && usage.views && typeof usage.views === 'object' ? usage.views : {};
    const tokensOf = (id) => {
      const m = views[id] && views[id].totals;
      return m && typeof m.totalTokens === 'number' ? m.totalTokens : 0;
    };
    return Object.keys(views)
      .filter((id) => {
        const m = views[id] && views[id].totals;
        return !!m && ((typeof m.calls === 'number' && m.calls > 0) || tokensOf(id) > 0);
      })
      .sort((a, b) => tokensOf(b) - tokensOf(a) || USAGE_TOOL_IDS.indexOf(a) - USAGE_TOOL_IDS.indexOf(b));
  }

  // 选中某个工具时，用它的完整视图替换报告里的 totals / ranges / byDay（其它字段沿用整份报告）
  function usageScoped(usage, tool) {
    if (!usage || !tool || tool === 'all') return usage;
    const view = usage.views && usage.views[tool];
    if (!view || typeof view !== 'object') return usage;
    return { ...usage, totals: view.totals, ranges: view.ranges, byDay: view.byDay, byHour: view.byHour, calendar: view.calendar, costCoverage: view.costCoverage };
  }

  function usageDaySeries(byDay, days) {
    const list = Array.isArray(byDay) ? byDay : [];
    const tail = days > 0 ? list.slice(-days) : list;
    return tail.map((d) => ({
      day: d && typeof d.day === 'string' ? d.day : '',
      tokens: d && typeof d.totalTokens === 'number' && Number.isFinite(d.totalTokens) ? d.totalTokens : 0,
      calls: d && typeof d.calls === 'number' && Number.isFinite(d.calls) ? d.calls : 0,
    }));
  }

  function usageHasData(usage) {
    if (!usage || typeof usage !== 'object') return false;
    const totals = usage.totals || {};
    if ((typeof totals.calls === 'number' && totals.calls > 0)
      || (typeof totals.totalTokens === 'number' && totals.totalTokens > 0)) return true;
    // totals 缺失时以 ranges 兜底判断
    const ranges = usage.ranges || {};
    for (const key of ['today', 'd7', 'd30', 'all']) {
      const m = (ranges[key] && ranges[key].metrics) || {};
      if ((typeof m.calls === 'number' && m.calls > 0)
        || (typeof m.totalTokens === 'number' && m.totalTokens > 0)) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // 榜单通用：排序 / CSV 导出 / 数据源状态条
  // ---------------------------------------------------------------------------

  // 表格排序：局部 state，不请求宿主；缺失值永远排最后
  function useTableSort(defaultKey, defaultDir) {
    const [sort, setSort] = useState({ key: defaultKey, dir: typeof defaultDir === 'number' ? defaultDir : 1 });
    const onSort = useCallback((key, dir) => {
      setSort((prev) => (prev.key === key
        ? { key, dir: -prev.dir }
        : { key, dir: typeof dir === 'number' ? dir : 1 }));
    }, []);
    return [sort, onSort];
  }

  function compareSortValues(a, b, dir) {
    const aMissing = a === null || a === undefined || (typeof a === 'number' && !Number.isFinite(a)) || a === '';
    const bMissing = b === null || b === undefined || (typeof b === 'number' && !Number.isFinite(b)) || b === '';
    if (aMissing && bMissing) return 0;
    if (aMissing) return 1;
    if (bMissing) return -1;
    if (typeof a === 'number' && typeof b === 'number') return dir === 1 ? a - b : b - a;
    const as = String(a).toLowerCase();
    const bs = String(b).toLowerCase();
    if (as === bs) return 0;
    const base = as < bs ? -1 : 1;
    return dir === 1 ? base : -base;
  }

  function applyTableSort(rows, sort, getter) {
    if (!Array.isArray(rows) || !sort || typeof getter !== 'function') return rows;
    return rows.slice().sort((a, b) => compareSortValues(getter(a), getter(b), sort.dir));
  }

  // 表头单元格：可点击排序 + 键盘可达 + aria-sort
  function SortableTh({ label, colKey, sort, onSort, defaultDir, title, className, style }) {
    const active = sort && sort.key === colKey;
    const dir = active ? sort.dir : 0;
    const onActivate = () => onSort(colKey, defaultDir);
    return h('th', {
      className: `mrr-th-sort${className ? ' ' + className : ''}`,
      'data-active': active ? '1' : '0',
      'aria-sort': active ? (dir === 1 ? 'ascending' : 'descending') : 'none',
      title: title ? t('sort.title', { title }) : t('sort.click'),
      tabIndex: 0,
      style,
      onClick: onActivate,
      onKeyDown: (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); onActivate(); }
      },
    }, label, active ? h('span', { className: 'mrr-sortarrow', 'aria-hidden': true }, '▼') : null);
  }

  // tokens 展示串（"742B" / "1.2T"）→ 可比较数字；解析不出来则不参与数值排序
  function parseTokenLabel(label) {
    if (typeof label === 'number' && Number.isFinite(label)) return label;
    const raw = String(label == null ? '' : label).trim().replace(/,/g, '');
    const m = raw.match(/^([\d.]+)\s*([KMBT])?$/i);
    if (!m) return null;
    const mult = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[String(m[2] || '').toUpperCase()] || 1;
    const n = parseFloat(m[1]);
    return Number.isFinite(n) ? n * mult : null;
  }

  const CSV_BOM = '\uFEFF';
  function csvCell(value) {
    const raw = value === null || value === undefined ? '' : String(value);
    // LB-05：CSV/Excel 公式注入防护（OWASP）——以 = + - @ Tab CR 开头的单元格前置单引号，
    // 使 Excel/WPS 按文本处理而不是当公式执行（模型名/厂商名等来自第三方榜单，不可信）。
    const s = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  function buildCsv(header, rows) {
    return CSV_BOM + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }
  function csvDateStamp() {
    const d = new Date();
    return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
  }
  // 浏览器端触发下载；失败返回 { ok:false, error }，由调用方给出提示（SSR / 无 Blob 环境不会崩）
  function downloadCsv(filename, csvText) {
    try {
      if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
        return { ok: false, error: t('export.unsupported') };
      }
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      (document.body || document.documentElement).appendChild(a);
      a.click();
      setTimeout(() => {
        try { a.remove(); } catch { /* noop */ }
        try { URL.revokeObjectURL(url); } catch { /* noop */ }
      }, 0);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  }

  // 每个榜单卡片顶部的工具条：标题/副标题 + 导出 CSV（导出当前筛选+排序后的行）
  function TableToolbar({ title, subtitle, filename, header, rows }) {
    // note: null | { ok: true } | { ok: false, error }（存状态而非文案，切语言后提示也跟着变）
    const [note, setNote] = useState(null);
    const timer = useRef(null);
    useEffect(() => () => clearTimeout(timer.current), []);
    const onExport = () => {
      const result = downloadCsv(filename, buildCsv(header, rows));
      clearTimeout(timer.current);
      setNote(result.ok ? { ok: true } : { ok: false, error: result.error });
      if (result.ok) timer.current = setTimeout(() => setNote(null), 2200);
    };
    const exported = !!(note && note.ok);
    return h('div', { className: 'mrr-tablebar' },
      h('span', { className: 'mrr-tablebar-title' }, title),
      subtitle ? h('span', { className: 'mrr-tablebar-sub' }, subtitle) : h('span', { className: 'mrr-tablebar-sub' }),
      note && !note.ok ? h('span', { className: 'mrr-exportnote', role: 'alert' }, t('export.failed', { error: note.error })) : null,
      h('button', {
        type: 'button', className: 'mrr-exportbtn', disabled: !rows.length,
        onClick: onExport,
        title: t('export.title', { n: rows.length }),
        'aria-live': 'polite', 'aria-label': exported ? t('export.doneAria') : t('export.aria'),
      }, exported ? t('export.done') : t('export.button')));
  }

  // 数据源状态：来源名 / ok / 失败原因 / 上次成功；来源 key 见 pipeline.fetchSources().sources
  const SOURCE_META = {
    arena: { label: 'LMArena', key: 'lmarena-dataset', section: 'arena', home: 'https://lmarena.ai/' },
    aa: { label: 'Artificial Analysis', key: 'aa-models', section: 'aa', home: 'https://artificialanalysis.ai/models' },
    usage: { label: 'OpenRouter', key: 'openrouter-rankings', section: 'usage', home: 'https://openrouter.ai/rankings' },
    livebench: { label: 'LiveBench', key: 'livebench-data', section: 'livebench', home: 'https://livebench.ai/' },
  };

  function SourceStatusBar({ sourceId, snapshot, meta }) {
    const info = SOURCE_META[sourceId];
    if (!info) return null;
    const section = snapshot && snapshot[info.section];
    const sourceInfo = (snapshot && snapshot.sources && snapshot.sources[info.key])
      || (meta && meta.sourceInfo && meta.sourceInfo[info.key])
      || null;
    const ok = !!(sourceInfo && sourceInfo.ok);
    const stale = !!(section && section.stale);
    const rawError = sourceInfo && sourceInfo.error ? String(sourceInfo.error) : '';
    // 内置快照阶段：宿主标记 ok=false + "runtime fetch only"，不是抓取失败，用「待联网更新」措辞
    const pendingOnline = !ok && (!sourceInfo || /runtime fetch only|bundled|内置快照|尚未抓取/i.test(rawError));
    const warn = stale || !ok;
    const lastSuccess = meta && meta.lastSuccessMs ? relTime(new Date(meta.lastSuccessMs).toISOString()) : '';
    const asOf = section && section.asOf;
    const msg = stale
      ? t('src.stale')
      : (!sourceInfo
          ? t('src.pending')
          : (pendingOnline ? t('src.pendingBundled') : (!ok ? t('src.failed', { error: rawError || t('common.unknownReason') }) : t('src.ok'))));
    const ariaLabel = t('src.aria', { label: info.label, msg }) + (asOf ? t('src.ariaAsOf', { asOf }) : '');
    return h('div', { className: 'mrr-srcbar', role: 'status', 'aria-live': 'polite', 'aria-label': ariaLabel, 'data-kind': warn ? 'warn' : 'ok', title: sourceInfo && sourceInfo.url ? t('src.requestUrl', { url: sourceInfo.url }) : undefined },
      h('span', { className: 'mrr-srcbar-dot', 'aria-hidden': true }),
      h('a', { className: 'mrr-srcbar-name mrr-srcbar-link', href: info.home, target: '_blank', rel: 'noopener noreferrer', title: t('src.home', { home: info.home }) }, info.label),
      h('span', { className: 'mrr-srcbar-sep', 'aria-hidden': true }, '·'),
      h('span', { className: 'mrr-srcbar-msg' }, msg),
      asOf ? h('span', { className: 'mrr-srcbar-asof' }, t('src.asOf', { asOf })) : null,
      lastSuccess ? h('span', { className: 'mrr-srcbar-asof' }, t('src.lastSuccess', { when: lastSuccess })) : null,
    );
  }

  // 综合分口径：weighted-mean 已在句子里说明，不再重复；equal-mean 用文案说明；未知取值原样附上
  function lbMethodSuffix(method) {
    if (!method || method === 'weighted-mean') return '';
    return t('lb.subOverallSep') + (method === 'equal-mean' ? t('lb.method.equal') : String(method));
  }

  // tab 文案见 i18n 表 tab.<id> / tab.<id>.note
  const TABS = [{ id: 'arena' }, { id: 'aa' }, { id: 'livebench' }, { id: 'week' }, { id: 'month' }, { id: 'share' }, { id: 'local' }];

  // ---------------------------------------------------------------------------
  // 组件
  // ---------------------------------------------------------------------------

  function PanelIcon(props) {
    const size = (props && props.size) || 16;
    return h('svg', {
      className: 'mrr-sidebarIcon', 'aria-hidden': true, focusable: false,
      width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
      stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round',
    },
      h('path', { d: 'M2.5 13.5h11' }),
      h('path', { d: 'M4.5 13.5V9.8a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v3.7' }),
      h('path', { d: 'M9.5 13.5V6.8a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v6.7' }),
      h('circle', { cx: '7.9', cy: '3.4', r: '1.6' }),
      h('path', { d: 'M7.9 5v1.6' }));
  }

  function Medal({ rank }) {
    if (rank >= 1 && rank <= 3) {
      return h('span', { className: 'mrr-medal', 'data-medal': String(rank) }, String(rank));
    }
    return h('span', { className: 'mrr-num' }, String(rank));
  }

  function Badge({ kind, children, title }) {
    return h('span', { className: 'mrr-badge', 'data-kind': kind, title: title || undefined }, children);
  }

  function Bar({ value, max }) {
    const pct = (typeof value === 'number' && max > 0) ? Math.max(4, Math.min(100, Math.round((value / max) * 100))) : 0;
    return h('div', { className: 'mrr-barwrap' },
      h('div', { className: 'mrr-bar' }, h('i', { style: { width: pct + '%' } })),
      h('span', { className: 'mrr-barval' }, typeof value === 'number' ? value.toFixed(1) : '—'),
    );
  }

  function ChangeBadge({ change }) {
    if (!change || !change.kind) return null;
    if (change.kind === 'new') return h('span', { className: 'mrr-change', 'data-kind': 'new' }, 'NEW');
    const arrow = change.kind === 'up' ? '▲' : '▼';
    const pct = change.pct != null ? `${arrow} ${change.pct}%` : arrow;
    return h('span', { className: 'mrr-change', 'data-kind': change.kind }, pct);
  }

  function SearchBox({ value, onChange, placeholder }) {
    const input = useRef(null);
    return h('div', { className: 'mrr-search' },
      h('svg', { width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, 'aria-hidden': true },
        h('circle', { cx: '7', cy: '7', r: '4.4' }), h('path', { d: 'M10.4 10.4 14 14' })),
      h('input', {
        ref: input, type: 'search', value, placeholder: placeholder || t('search.placeholder'), onChange: (e) => onChange(e.target.value),
        'aria-label': placeholder || t('search.aria'),
      }),
      value ? h('button', { type: 'button', className: 'mrr-clear', 'aria-label': t('search.clear'),
        onClick: () => { onChange(''); input.current?.focus(); } }, '×') : null);
  }

  function PanelHeader({ refreshNote, meta, inventory, onRefresh, refreshing, hasSnapshot, snapshot }) {
    const asOf = meta && meta.usageAsOf;
    const bundled = meta && meta.bundled;
    const lastSuccessMs = meta && meta.lastSuccessMs;
    const updated = lastSuccessMs ? relTime(new Date(lastSuccessMs).toISOString()) : '';
    // bundled 且从未联网成功：不显示「更新于 —」，明确说明是内置快照、等待联网更新
    const bundledNote = bundled
      ? (lastSuccessMs ? '' : t('head.bundledNote', { gen: snapshot && snapshot.fetchedAt ? t('head.bundledGen', { when: relTime(snapshot.fetchedAt) }) : '' }))
      : '';
    return h('div', { className: 'mrr-head' },
      h('div', { className: 'mrr-headtitle' },
        h('h1', null, t('app.title')),
        h('div', { className: 'mrr-sub' },
          h('span', { className: 'mrr-livedot', 'data-kind': bundled ? 'stale' : 'ok', 'aria-hidden': true }),
          h('span', null, lastSuccessMs ? t('head.updated', { when: updated }) : (bundledNote || t('head.updatedNone'))),
          asOf ? h('span', null, t('head.orAsOf', { asOf })) : null,
          h('span', null, t('head.daily')),
          bundled ? h(Badge, { kind: 'stale', title: t('head.bundledBadge.title') }, t('head.bundledBadge')) : null,
        ),
      ),
      h('div', { className: 'mrr-headactions' },
        h('span', { className: 'mrr-refresh-feedback', role: 'status' }, refreshNote),
        h('button', { className: 'mrr-refreshbtn', 'data-busy': refreshing ? '1' : '0', disabled: !!refreshing, onClick: onRefresh, 'aria-label': t('head.refreshAria'), 'aria-busy': refreshing ? 'true' : 'false' },
          refreshing ? h('i', { className: 'mrr-spin' }) : null,
          refreshing ? t('head.refreshing') : t('head.refresh')),
      ),
    );
  }

  function fmtVotes(v) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
    // 中文按「万」，英文按 K（千）：12345 →「1.2万」/「12.3K」
    if (currentLang() === 'en') return v >= 10000 ? `${(v / 1000).toFixed(1)}K` : v.toLocaleString('en-US');
    if (v >= 10000) return `${(v / 10000).toFixed(1)}万`;
    return String(v);
  }

  function ArenaTable({ arena, query, onlyLocal, onRowOpen }) {
    const rows = Array.isArray(arena && arena.rows) ? arena.rows : [];
    const [sort, onSort] = useTableSort('rank', 1);
    const visible = useMemo(() => {
      const q = normKey(query);
      if (!q && !onlyLocal) return rows;
      return rows.filter((row) => {
        if (onlyLocal && !row.local) return false;
        if (!q) return true;
        const hay = normKey([row.model, row.orgDisplay, row.local && row.local.id].filter(Boolean).join(' '));
        return hay.includes(q);
      });
    }, [rows, query, onlyLocal]);
    const sorted = useMemo(() => applyTableSort(visible, sort, (row) => {
      if (sort.key === 'model') return row.model || null;
      if (sort.key === 'rating') return typeof row.rating === 'number' ? row.rating : null;
      if (sort.key === 'votes') return typeof row.votes === 'number' ? row.votes : null;
      return typeof row.rank === 'number' ? row.rank : null;
    }), [visible, sort]);

    if (!rows.length) {
      return h('div', { className: 'mrr-card' }, h('div', { className: 'mrr-empty' },
        h('h2', null, t('arena.empty')),
        h('p', null, t('arena.emptyBody'))));
    }
    if (!visible.length) {
      return h('div', { className: 'mrr-card' }, h('div', { className: 'mrr-empty' },
        h('h2', null, t('empty.noMatch')), h('p', null, onlyLocal ? t('empty.tryUnfilter') : t('empty.tryKeyword'))));
    }

    const ratings = sorted.map((r) => r.rating).filter((v) => typeof v === 'number');
    const min = ratings.length ? Math.min(...ratings) : 0;
    const max = ratings.length ? Math.max(...ratings) : 1;
    const span = Math.max(1, max - min);
    const confOf = (row) => (row.ratingLower != null && row.ratingUpper != null ? `${(row.ratingUpper - row.ratingLower).toFixed(1)}` : null);
    const rowOpenProps = (row) => (onRowOpen ? {
      className: 'mrr-row-clickable',
      tabIndex: 0,
      onClick: () => onRowOpen({ source: 'arena', row }),
      onKeyDown: (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); onRowOpen({ source: 'arena', row }); }
      },
    } : {});

    return h('div', { className: 'mrr-card' },
      h(TableToolbar, {
        title: t('arena.title'), subtitle: t('arena.subtitle', { total: rows.length, shown: sorted.length }),
        filename: `dsh-model-rank-arena-${csvDateStamp()}.csv`,
        header: [t('common.rank'), t('common.model'), t('arena.csvOrg'), 'Arena Score', t('arena.csvCi'), t('arena.votes'), t('csv.connectedProvider')],
        rows: sorted.map((row) => [row.rank, row.model, row.orgDisplay || row.orgKey || '', row.rating != null ? row.rating.toFixed(1) : '', confOf(row) || '', row.votes != null ? row.votes : '', row.local ? (row.local.providerDisplay || row.local.provider || t('common.connected')) : '']),
      }),
      h('table', { className: 'mrr-table' },
        h('thead', null, h('tr', null,
          h(SortableTh, { label: '#', colKey: 'rank', sort, onSort, defaultDir: 1, className: 'mrr-td-rank', title: t('common.byRank') }),
          h(SortableTh, { label: t('common.model'), colKey: 'model', sort, onSort, defaultDir: 1, title: t('common.byModel') }),
          h(SortableTh, { label: 'Arena Score', colKey: 'rating', sort, onSort, defaultDir: -1, title: t('arena.byScore'), className: 'mrr-th-num', style: { minWidth: '186px' } }),
          h('th', { className: 'mrr-th-num', title: t('arena.ci.title') }, t('arena.ci')),
          h(SortableTh, { label: t('arena.votes'), colKey: 'votes', sort, onSort, defaultDir: -1, title: t('arena.byVotes'), className: 'mrr-th-num' }),
          h('th', null, t('common.accessStatus')),
        )),
        h('tbody', null, sorted.map((row) => {
          const pct = typeof row.rating === 'number' ? Math.max(4, Math.round(((row.rating - min) / span) * 97) + 3) : 0;
          const ci = confOf(row);
          return h('tr', { key: `${row.rank}-${row.model}`, ...rowOpenProps(row) },
            h('td', { className: 'mrr-td-rank' }, h(Medal, { rank: row.rank })),
            h('td', { className: 'mrr-td-model' },
              h('div', { className: 'mrr-modelname' },
                h('b', { title: row.model }, row.model),
                h('span', null, row.orgDisplay || row.orgKey || '—'),
              ),
            ),
            h('td', { className: 'mrr-td-metric', 'data-label': 'Arena Score' },
              h('div', { className: 'mrr-barwrap' },
                h('div', { className: 'mrr-bar', title: t('arena.relPos') }, h('i', { style: { width: pct + '%' } })),
                h('span', { className: 'mrr-barval' }, row.rating != null ? row.rating.toFixed(1) : '—'),
              ),
            ),
            h('td', { className: 'mrr-td-num mrr-muted', 'data-label': t('arena.ci') }, ci ? `± ${ci}` : '—'),
            h('td', { className: 'mrr-td-num mrr-muted', 'data-label': t('arena.votes') }, fmtVotes(row.votes)),
            h('td', { className: 'mrr-td-status', 'data-label': t('common.status') }, row.local
              ? h('div', { className: 'mrr-badges' }, h(Badge, { kind: 'local', title: t('common.localProvider', { provider: row.local.provider }) }, t('common.connected')))
              : h('span', { className: 'mrr-muted' }, '—')),
          );
        })),
      ),
      h('div', { className: 'mrr-note' },
        t('arena.note', { total: arena.totalModels || rows.length, n: rows.length }),
      ),
    );
  }

  function AaTable({ models, query, onlyLocal, onRowOpen }) {
    const hasSource = Array.isArray(models) && models.some((mm) => mm && !/deprecated/i.test(mm.name || ''));
    const [sort, onSort] = useTableSort('rank', 1);
    const visible = useMemo(() => {
      const list = (Array.isArray(models) ? models : []).filter((mm) => !/deprecated/i.test((mm && mm.name) || ''));
      if (!list.length) return [];
      const maxHeight = Math.max(...list.map((mm) => (typeof mm.intelligence === 'number' ? mm.intelligence : 0)), 1);
      const q = normKey(query);
      const out = list.filter((mm) => {
        if (onlyLocal && !mm.local) return false;
        if (!q) return true;
        const hay = normKey([mm.name, mm.provider, mm.slug, mm.local && mm.local.id].filter(Boolean).join(' '));
        return hay.includes(q);
      });
      return { rows: out, maxHeight };
    }, [models, query, onlyLocal]);
    const sorted = useMemo(() => applyTableSort(visible.rows || [], sort, (mm) => {
      if (sort.key === 'model') return mm.name || mm.slug || null;
      if (sort.key === 'intelligence') return typeof mm.intelligence === 'number' ? mm.intelligence : null;
      if (sort.key === 'price') return mm.price && typeof mm.price.blended31 === 'number' ? mm.price.blended31 : null;
      if (sort.key === 'speed') return mm.speed && typeof mm.speed.tokensPerSec === 'number' ? mm.speed.tokensPerSec : null;
      if (sort.key === 'context') return typeof mm.contextTokens === 'number' ? mm.contextTokens : null;
      return typeof mm.rank === 'number' ? mm.rank : null;
    }), [visible, sort]);

    if (!hasSource) {
      return h('div', { className: 'mrr-card' }, h('div', { className: 'mrr-empty' },
        h('h2', null, t('aa.empty')),
        h('p', null, t('aa.emptyBody'))));
    }
    if (!visible.rows.length) {
      return h('div', { className: 'mrr-card' }, h('div', { className: 'mrr-empty' },
        h('h2', null, t('empty.noMatch')), h('p', null, onlyLocal ? t('empty.tryUnfilterOrKeyword') : t('empty.tryKeyword'))));
    }
    const rowOpenProps = (mm) => (onRowOpen ? {
      className: 'mrr-row-clickable',
      tabIndex: 0,
      onClick: () => onRowOpen({ source: 'aa', row: mm }),
      onKeyDown: (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); onRowOpen({ source: 'aa', row: mm }); }
      },
    } : {});

    return h('div', { className: 'mrr-card' },
      h(TableToolbar, {
        title: t('aa.title'), subtitle: t('arena.subtitle', { total: visible.rows.length, shown: sorted.length }),
        filename: `dsh-model-rank-artificial-analysis-${csvDateStamp()}.csv`,
        header: [t('common.rank'), t('common.model'), t('aa.csvProvider'), t('aa.intel'), t('aa.csvPrice'), t('aa.csvSpeed'), t('aa.csvTtft'), t('aa.context'), t('csv.connectedProvider')],
        rows: sorted.map((mm) => {
          const p = mm.price || {};
          const speed = mm.speed || {};
          return [mm.rank, mm.name || mm.slug, mm.provider || '', mm.intelligence != null ? mm.intelligence : '',
            p.blended31 != null ? p.blended31 : '',
            speed.tokensPerSec != null ? Math.round(speed.tokensPerSec) : '',
            speed.ttftMs != null ? (speed.ttftMs / 1000).toFixed(2) : '',
            mm.contextTokens != null ? mm.contextTokens : '',
            mm.local ? (mm.local.providerDisplay || mm.local.provider || t('common.connected')) : ''];
        }),
      }),
      h('table', { className: 'mrr-table' },
        h('thead', null, h('tr', null,
          h(SortableTh, { label: '#', colKey: 'rank', sort, onSort, defaultDir: 1, className: 'mrr-td-rank', title: t('common.byRank') }),
          h(SortableTh, { label: t('common.model'), colKey: 'model', sort, onSort, defaultDir: 1, title: t('common.byModel') }),
          h(SortableTh, { label: t('aa.intel'), colKey: 'intelligence', sort, onSort, defaultDir: -1, title: t('aa.byIntel'), className: 'mrr-th-num', style: { minWidth: '186px' } }),
          h(SortableTh, { label: t('aa.price'), colKey: 'price', sort, onSort, defaultDir: 1, title: t('aa.byPrice'), className: 'mrr-th-num' }),
          h(SortableTh, { label: t('aa.speed'), colKey: 'speed', sort, onSort, defaultDir: -1, title: t('aa.bySpeed'), className: 'mrr-th-num' }),
          h(SortableTh, { label: t('aa.context'), colKey: 'context', sort, onSort, defaultDir: -1, title: t('aa.byContext'), className: 'mrr-th-num' }),
          h('th', null, t('common.accessStatus')),
        )),
        h('tbody', null, sorted.map((mm) => {
          const p = mm.price || {};
          const speed = mm.speed || {};
          return h('tr', { key: mm.slug || mm.rank, ...rowOpenProps(mm) },
            h('td', { className: 'mrr-td-rank' }, h(Medal, { rank: mm.rank })),
            h('td', { className: 'mrr-td-model' },
              h('div', { className: 'mrr-modelname' },
                h('b', { title: mm.name || '' }, mm.name || mm.slug),
                h('span', null,
                  mm.provider || '—',
                  mm.suffix ? ` · ${mm.suffix}` : '',
                  mm.openWeights ? ` · ${t('aa.openWeights')}` : '',
                ),
              ),
            ),
            h('td', { className: 'mrr-td-metric', 'data-label': t('aa.intel') },
              h('div', { className: 'mrr-barwrap' },
                h('div', { className: 'mrr-bar', title: t('aa.intelRange') }, h('i', { style: { width: Math.max(4, Math.round(((mm.intelligence || 0) / (visible.maxHeight || 1)) * 100)) + '%' } })),
                h('span', { className: 'mrr-barval' }, mm.intelligence != null ? mm.intelligence.toFixed(1) : '—'),
                mm.intelligenceEstimated ? h('span', { className: 'mrr-muted', title: t('aa.estimated.title') }, t('aa.estimated')) : null,
              ),
            ),
            h('td', null,
              h('div', { className: 'mrr-cell2' },
                h('span', { title: p.input != null ? t('aa.priceTitle', { input: fmtPrice(p.input), output: fmtPrice(p.output), cacheHit: fmtPrice(p.cacheHit) }) : undefined },
                  p.blended31 != null ? fmtPrice(p.blended31) : '—'),
                p.blended31 > 0 ? h('small', null, t('aa.per1m')) : null,
              ),
            ),
            h('td', null,
              h('div', { className: 'mrr-cell2' },
                h('span', null, fmtSpeed(speed.tokensPerSec)),
                h('small', null, fmtTtft(speed.ttftMs) || ''),
              ),
            ),
            h('td', { className: 'mrr-muted' }, `${fmtCtx(mm.contextTokens)}`),
            h('td', null,
              mm.local
                ? h('div', { className: 'mrr-badges' },
                    h(Badge, { kind: 'local', title: t('common.localProvider', { provider: mm.local.provider }) }, t('common.connected')))
                : h('span', { className: 'mrr-muted' }, '—')),
          );
        })),
      ));
  }

  function UsageTable({ rows, query, onlyLocal, tokensHeader, source, onRowOpen }) {
    const [sort, onSort] = useTableSort('rank', 1);
    const visible = useMemo(() => {
      const q = normKey(query);
      return (Array.isArray(rows) ? rows : []).filter((row) => {
        if (onlyLocal && !row.local) return false;
        if (!q) return true;
        const hay = normKey([row.model, row.authorDisplay, row.slug, row.local && row.local.id].filter(Boolean).join(' '));
        return hay.includes(q);
      });
    }, [rows, query, onlyLocal]);
    const sorted = useMemo(() => applyTableSort(visible, sort, (row) => {
      if (sort.key === 'model') return row.model || null;
      if (sort.key === 'author') return row.authorDisplay || null;
      if (sort.key === 'tokens') return parseTokenLabel(row.tokens && row.tokens.label);
      if (sort.key === 'change') return row.change && typeof row.change.pct === 'number' ? row.change.pct : null;
      return typeof row.rank === 'number' ? row.rank : null;
    }), [visible, sort]);

    if (!visible.length) {
      return h('div', { className: 'mrr-card' }, h('div', { className: 'mrr-empty' },
        h('h2', null, t('empty.noMatch')),
        h('p', null, onlyLocal ? t('or.emptyFiltered') : t('or.emptyBody'))));
    }
    const sourceName = source === 'month' ? 'openrouter-month' : 'openrouter-week';
    const rowOpenProps = (row) => (onRowOpen ? {
      className: 'mrr-row-clickable',
      tabIndex: 0,
      onClick: () => onRowOpen({ source: source || 'week', row }),
      onKeyDown: (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); onRowOpen({ source: source || 'week', row }); }
      },
    } : {});

    return h('div', { className: 'mrr-card' },
      h(TableToolbar, {
        title: source === 'month' ? t('or.monthTitle') : t('or.weekTitle'),
        subtitle: t('common.rowsTotal', { n: sorted.length }),
        filename: `dsh-model-rank-${sourceName}-${csvDateStamp()}.csv`,
        header: [t('common.rank'), t('common.model'), t('common.vendor'), tokensHeader || 'tokens', t('or.change'), t('csv.connectedProvider')],
        rows: sorted.map((row) => [row.rank, row.model, row.authorDisplay || '', (row.tokens && row.tokens.label) || '',
          row.change ? (row.change.kind === 'new' ? 'NEW' : `${row.change.kind === 'up' ? '+' : '-'}${row.change.pct != null ? row.change.pct + '%' : ''}`) : '',
          row.local ? (row.local.providerDisplay || row.local.provider || t('common.connected')) : '']),
      }),
      h('table', { className: 'mrr-table' },
        h('thead', null, h('tr', null,
          h(SortableTh, { label: '#', colKey: 'rank', sort, onSort, defaultDir: 1, className: 'mrr-td-rank', title: t('common.byRank') }),
          h(SortableTh, { label: t('common.model'), colKey: 'model', sort, onSort, defaultDir: 1, title: t('common.byModel') }),
          h(SortableTh, { label: t('common.vendor'), colKey: 'author', sort, onSort, defaultDir: 1, title: t('or.byVendor') }),
          h(SortableTh, { label: tokensHeader, colKey: 'tokens', sort, onSort, defaultDir: -1, title: t('or.byTokens') }),
          h(SortableTh, { label: t('or.change'), colKey: 'change', sort, onSort, defaultDir: -1, title: t('or.byChange') }),
          h('th', null, t('common.accessStatus')),
        )),
        h('tbody', null, sorted.map((row) => h('tr', { key: `${row.rank}-${row.model}`, ...rowOpenProps(row) },
          h('td', { className: 'mrr-td-rank' }, h(Medal, { rank: row.rank })),
          h('td', null, h('div', { className: 'mrr-modelname' }, h('b', null, row.model))),
          h('td', { className: 'mrr-muted' }, row.authorDisplay || '—'),
          h('td', null, h('span', { style: { fontWeight: 600 } }, (row.tokens && row.tokens.label) || '—')),
          h('td', null, h(ChangeBadge, { change: row.change })),
          h('td', null, row.local
            ? h('div', { className: 'mrr-badges' }, h(Badge, { kind: 'local', title: t('common.localProvider', { provider: row.local.provider }) }, t('common.connected')))
            : h('span', { className: 'mrr-muted' }, '—')),
        ))),
      ));
  }

  // P1-14：市场份额页「仅看已接入」的过滤语义抽成纯函数（orgMatched=本机已接入厂商），便于离线断言
  function filterShareRows(rows, query, onlyLocal) {
    const q = normKey(query);
    let list = Array.isArray(rows) ? rows : [];
    if (onlyLocal) list = list.filter((row) => !!(row && row.orgMatched));
    if (!q) return list;
    return list.filter((row) => normKey(`${row.author} ${row.authorKey}`).includes(q));
  }

  // 市场份额排序键的显示名（名次 / 厂商 / 份额）
  function shareKeyName(key) {
    return key === 'rank' ? t('common.rank') : key === 'author' ? t('common.vendor') : t('share.share');
  }

  function ShareList({ rows, query, onlyLocal, onRowOpen }) {
    const [sort, onSort] = useTableSort('rank', 1);
    const visible = useMemo(() => filterShareRows(rows, query, onlyLocal), [rows, query, onlyLocal]);
    const shareNum = (row) => {
      const num = parseFloat(String(row.share || '').replace('%', ''));
      return Number.isFinite(num) ? num : null;
    };
    const sorted = useMemo(() => applyTableSort(visible, sort, (row) => {
      if (sort.key === 'author') return row.author || null;
      if (sort.key === 'share') return shareNum(row);
      return typeof row.rank === 'number' ? row.rank : null;
    }), [visible, sort]);
    if (!sorted.length) return h('div', { className: 'mrr-card' }, h('div', { className: 'mrr-empty' },
      h('h2', null, onlyLocal ? t('share.emptyLocal') : t('share.empty')),
      onlyLocal ? h('p', null, t('share.emptyLocalBody')) : null));

    const maxShare = Math.max(...sorted.map((r) => shareNum(r) || 0), 1);
    const rowOpenProps = (row) => (onRowOpen ? {
      className: 'mrr-share mrr-row-clickable',
      tabIndex: 0,
      role: 'button',
      onClick: () => onRowOpen({ source: 'share', row }),
      onKeyDown: (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); onRowOpen({ source: 'share', row }); }
      },
    } : { className: 'mrr-share' });

    return h('div', { className: 'mrr-card' },
      h(TableToolbar, {
        title: t('tab.share'), subtitle: t('common.rowsTotal', { n: sorted.length }),
        filename: `dsh-model-rank-market-share-${csvDateStamp()}.csv`,
        header: [t('common.rank'), t('common.vendor'), t('share.share'), t('common.connected')],
        rows: sorted.map((row) => [row.rank, row.author, row.share || '', row.orgMatched ? t('common.connected') : '']),
      }),
      h('div', { className: 'mrr-tablebar-sub', style: { padding: '6px 12px 0' } }, t('share.hint')),
      sorted.map((row) => {
        const num = shareNum(row);
        const width = num != null ? Math.max(3, Math.round((num / maxShare) * 100)) : 0;
        return h('div', { key: row.author, ...rowOpenProps(row) },
          h('div', { className: 'mrr-sharerank' }, String(row.rank)),
          h('div', { className: 'mrr-shareauthor' },
            row.author,
            row.orgMatched ? h('span', { className: 'mrr-badges', style: { marginLeft: 6, display: 'inline-flex' } }, h(Badge, { kind: 'local' }, t('common.connected'))) : null,
          ),
          h('div', { className: 'mrr-sharebar' }, h('i', { style: { width: width + '%' } })),
          h('div', { className: 'mrr-shareval' }, row.share || '—'),
        );
      }),
      h('div', { className: 'mrr-tablebar' },
        h('span', { className: 'mrr-tablebar-sub' }, t('share.basis', { key: shareKeyName(sort.key).toLowerCase(), dir: sort.dir === 1 ? t('share.asc') : t('share.desc') })),
        ...['rank', 'author', 'share'].map((key) => h('button', {
          key, type: 'button', className: 'mrr-chip', 'data-active': sort.key === key ? '1' : '0',
          onClick: () => onSort(key, key === 'rank' || key === 'author' ? 1 : -1),
          title: t('share.sortBy', { key: shareKeyName(key).toLowerCase() }),
        }, t('share.chip.' + key))),
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // LiveBench 2.0 能力榜（mrr-lb-*）
  // 快照结构见 .team/research.md §6.3：generation/release/releaseId/asOf/source/overall/
  // categories/rows/ranked/notes/stale/fetchedAt；rows[].scores 按 categories[].key 取分，
  // overall = 官方类别加权均值（缺类不计入分母）；rows[].local 只在运行时快照存在（内置快照已 strip）。
  // ---------------------------------------------------------------------------

  // 类别三字母代码（列头标签用；未知类别按名称前 3 个字母兜底）
  const LIVEBENCH_CATEGORY_CODES = {
    long_agentic: 'AGT', reasoning: 'REA', coding: 'COD', browser: 'BRS',
    data_analysis: 'DAT', research: 'RES', design: 'DES', agentic: 'AGT',
  };
  function livebenchCategoryCode(cat) {
    if (!cat) return '';
    if (LIVEBENCH_CATEGORY_CODES[cat.key]) return LIVEBENCH_CATEGORY_CODES[cat.key];
    const name = String(cat.name || cat.key || '').replace(/[^A-Za-z]/g, '');
    return (name.slice(0, 3) || String(cat.key || '').slice(0, 3)).toUpperCase();
  }

  function livebenchGenerationLabel(lb) {
    return lb && lb.generation === 'v1' ? 'LiveBench v1' : 'LiveBench 2.0';
  }

  function livebenchScoreOf(row, key) {
    if (!row || !row.scores || typeof row.scores !== 'object') return null;
    const v = row.scores[key];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  }

  // 每类分数在本次 release 内的 25/50/75 分位，用于 mini 热格四档底色
  function livebenchHeatThresholds(lb) {
    const categories = lb && Array.isArray(lb.categories) ? lb.categories.filter((c) => c && c.key) : [];
    const rows = lb && Array.isArray(lb.rows) ? lb.rows : [];
    const out = {};
    for (const cat of categories) {
      const values = rows.map((r) => livebenchScoreOf(r, cat.key)).filter((v) => v != null).sort((a, b) => a - b);
      if (!values.length) { out[cat.key] = null; continue; }
      const at = (p) => values[Math.min(values.length - 1, Math.max(0, Math.floor((values.length - 1) * p)))];
      out[cat.key] = [at(0.25), at(0.5), at(0.75)];
    }
    return out;
  }

  function livebenchHeatTier(score, thresholds) {
    if (score == null || !Array.isArray(thresholds) || thresholds.length < 3) return 0;
    if (score >= thresholds[2]) return 3;
    if (score >= thresholds[1]) return 2;
    if (score >= thresholds[0]) return 1;
    return 0;
  }

  function LivebenchSection({ livebench, query, onlyLocal, snapshot, meta, onRowOpen }) {
    const [categoryKey, setCategoryKey] = useState('overall');
    const [sort, onSort] = useTableSort('overall', -1);
    const lb = livebench && typeof livebench === 'object' ? livebench : null;
    const categories = lb && Array.isArray(lb.categories) ? lb.categories.filter((c) => c && c.key) : [];
    const rows = lb && Array.isArray(lb.rows) ? lb.rows : [];
    const thresholds = useMemo(() => livebenchHeatThresholds(lb), [lb]);
    const activeCategory = categoryKey === 'overall' ? null : (categories.find((c) => c.key === categoryKey) || null);
    const activeKey = activeCategory ? activeCategory.key : null;
    const weightTitle = categories.length
      ? t('lb.weights', { list: categories.map((c) => `${c.name || c.key} ×${c.weight != null ? c.weight : 1}`).join(t('list.sep')) })
      : t('lb.weightsNone');

    // 空态：宿主还没有抓到 LiveBench 数据（内置快照不含第三方数据）
    if (!lb) {
      return h('div', null,
        h(SourceStatusBar, { sourceId: 'livebench', snapshot, meta }),
        h('div', { className: 'mrr-card' }, h('div', { className: 'mrr-empty' },
          h('h2', null, t('lb.empty')),
          h('p', null, t('lb.emptyBody')))));
    }
    if (!rows.length) {
      return h('div', null,
        h(SourceStatusBar, { sourceId: 'livebench', snapshot, meta }),
        h('div', { className: 'mrr-card' }, h('div', { className: 'mrr-empty' },
          h('h2', null, t('lb.noScores')),
          h('p', null, lb.stale ? t('lb.staleBody') : t('lb.waitBody')))));
    }

    const q = normKey(query);
    const filtered = rows.filter((row) => {
      if (onlyLocal && !row.local) return false;
      if (!q) return true;
      return normKey([row.display, row.model, row.local && row.local.id, row.local && row.local.provider].filter(Boolean).join(' ')).includes(q);
    });
    const sorted = applyTableSort(filtered, sort, (row) => {
      if (sort.key === 'model') return row.display || row.model || null;
      if (sort.key === 'rank') return typeof row.rank === 'number' ? row.rank : null;
      if (sort.key === 'local') return row.local ? 1 : 0;
      if (activeKey && sort.key === activeKey) return livebenchScoreOf(row, activeKey);
      return typeof row.overall === 'number' ? row.overall : null;
    });
    const csvHeader = [t('common.rank'), t('common.model'), t('lb.overall'), ...categories.map((c) => (c.weight != null ? t('lb.csvWeight', { name: c.name || c.key, w: c.weight }) : (c.name || c.key))), t('csv.connectedProvider')];
    const csvRows = sorted.map((row) => [
      row.rank,
      row.display || row.model,
      typeof row.overall === 'number' ? row.overall.toFixed(2) : '',
      ...categories.map((c) => { const v = livebenchScoreOf(row, c.key); return v == null ? '' : v.toFixed(1); }),
      row.local ? (row.local.providerDisplay || row.local.provider || t('common.connected')) : '',
    ]);
    const rowOpenProps = (row) => (onRowOpen ? {
      className: 'mrr-row-clickable',
      tabIndex: 0,
      onClick: () => onRowOpen({ source: 'livebench', row, category: activeKey, livebench: lb }),
      onKeyDown: (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); onRowOpen({ source: 'livebench', row, category: activeKey, livebench: lb }); }
      },
    } : {});

    return h('div', { className: 'mrr-lb' },
      h(SourceStatusBar, { sourceId: 'livebench', snapshot, meta }),
      h('div', { className: 'mrr-lb-head' },
        h('div', { className: 'mrr-lb-titleline' },
          h('h2', null, t('lb.title')),
          h('span', { className: 'mrr-lb-badge', title: weightTitle },
            `${livebenchGenerationLabel(lb)}${lb.release ? ' · ' + lb.release : (lb.releaseId ? ' · ' + lb.releaseId : '')}`),
          lb.stale ? h(Badge, { kind: 'stale', title: t('lb.stale.title') }, t('src.staleBadge')) : null,
          h('span', { className: 'mrr-muted', style: { fontSize: 11 } }, t('lb.ranked', { n: typeof lb.ranked === 'number' ? lb.ranked : rows.length })),
        ),
        h('div', { className: 'mrr-lb-sub' },
          h('span', null, t('lb.sub', { overall: lbMethodSuffix(lb.overall) })),
          h('a', { href: (lb.source && lb.source.home) || 'https://livebench.ai/', target: '_blank', rel: 'noopener noreferrer' }, 'livebench.ai'),
          lb.source && lb.source.table ? h('a', { href: lb.source.table, target: '_blank', rel: 'noopener noreferrer' }, t('lb.officialTable')) : null,
        ),
        Array.isArray(lb.notes) && lb.notes.length
          ? h('details', { className: 'mrr-lb-notes' },
              h('summary', null, t('lb.notesSummary', { n: lb.notes.length })),
              h('div', { className: 'mrr-usagebox-sub' }, t('lb.notesHint')),
              h('ul', null, lb.notes.map((note, i) => h('li', { key: i }, String(note)))))
          : null,
      ),
      h('div', { className: 'mrr-lb-chips', role: 'group', 'aria-label': t('lb.filterAria') },
        h('span', { className: 'mrr-lb-chiplabel' }, t('lb.category')),
        h('button', {
          type: 'button', className: 'mrr-chip', 'data-active': categoryKey === 'overall' ? '1' : '0',
          'aria-pressed': categoryKey === 'overall' ? 'true' : 'false',
          onClick: () => setCategoryKey('overall'), title: t('lb.byOverall'),
        }, t('lb.overallChip')),
        categories.map((cat) => h('button', {
          key: cat.key, type: 'button', className: 'mrr-chip',
          'data-active': categoryKey === cat.key ? '1' : '0',
          'aria-pressed': categoryKey === cat.key ? 'true' : 'false',
          onClick: () => setCategoryKey(cat.key),
          title: t('lb.catChip.title', { name: cat.name || cat.key, w: cat.weight != null ? cat.weight : 1 }),
        }, cat.name || cat.key)),
        h('span', { className: 'mrr-lb-legend', title: t('lb.legend.title', { n: categories.length, weights: weightTitle }), 'aria-hidden': true },
          h('span', { className: 'mrr-lb-chiplabel', style: { marginLeft: '6px' } }, t('lb.legend')),
          h('i', { 'data-tier': '0' }), h('i', { 'data-tier': '1' }), h('i', { 'data-tier': '2' }), h('i', { 'data-tier': '3' })),
      ),
      filtered.length
        ? h('div', { className: 'mrr-card' },
            h(TableToolbar, {
              title: t('lb.title'), subtitle: t('lb.subtitle', { n: filtered.length, metric: categoryKey === 'overall' ? t('lb.overall') : (activeCategory && (activeCategory.name || activeCategory.key)) || t('lb.overall') }),
              filename: `dsh-model-rank-livebench-${(lb.releaseId || lb.release || csvDateStamp()).toString().replace(/[^\w-]/g, '')}-${csvDateStamp()}.csv`,
              header: csvHeader, rows: csvRows,
            }),
            h('table', { className: 'mrr-table mrr-lb-table' },
              h('thead', null, h('tr', null,
                h(SortableTh, { label: '#', colKey: 'rank', sort, onSort, defaultDir: 1, className: 'mrr-td-rank', title: t('common.byRank') }),
                h(SortableTh, { label: t('common.model'), colKey: 'model', sort, onSort, defaultDir: 1, title: t('common.byModel') }),
                h(SortableTh, { label: t('lb.overall'), colKey: 'overall', sort, onSort, defaultDir: -1, title: t('lb.byOverallTh'), className: 'mrr-th-num', style: { minWidth: '186px' } }),
                activeCategory
                  ? h(SortableTh, { label: t('lb.catScore', { name: activeCategory.name || activeCategory.key }), colKey: activeCategory.key, sort, onSort, defaultDir: -1, title: t('lb.byCat', { name: activeCategory.name || activeCategory.key }) })
                  : null,
                h('th', { className: 'mrr-lb-cell-head', title: t('lb.heads.title', { n: categories.length }) },
                  h('span', null, t('lb.heads', { n: categories.length })),
                  h('span', { className: 'mrr-lb-codes', 'aria-hidden': true, title: t('lb.codes.title', { n: categories.length }) },
                    categories.map((cat) => h('span', { key: cat.key, title: t('lb.code.title', { name: cat.name || cat.key, w: cat.weight != null ? cat.weight : 1 }) }, livebenchCategoryCode(cat))))),
                h('th', null, t('common.accessStatus')),
              )),
              h('tbody', null, sorted.map((row) => {
                const overall = typeof row.overall === 'number' ? row.overall : null;
                const barPct = overall != null ? Math.max(4, Math.min(100, Math.round(overall))) : 0;
                const activeScore = activeKey ? livebenchScoreOf(row, activeKey) : null;
                return h('tr', { key: row.model || row.rank, ...rowOpenProps(row) },
                  h('td', { className: 'mrr-td-rank' }, h(Medal, { rank: row.rank })),
                  h('td', { className: 'mrr-td-model' },
                    h('div', { className: 'mrr-modelname' },
                      h('b', { title: row.model || '' }, row.display || row.model),
                      h('span', null, row.local
                        ? (row.local.providerDisplay || row.local.provider || t('common.connected'))
                        : (row.model !== row.display ? row.model : t('lb.officialModel'))),
                    ),
                  ),
                  h('td', { className: 'mrr-td-metric', 'data-label': t('lb.overall') },
                    h('div', { className: 'mrr-barwrap' },
                      h('div', { className: 'mrr-bar', title: t('lb.overallRange') }, h('i', { style: { width: barPct + '%' } })),
                      h('span', { className: 'mrr-barval' }, overall != null ? overall.toFixed(2) : '—'),
                    ),
                  ),
                  activeCategory
                    ? h('td', { className: 'mrr-td-num', 'data-label': activeCategory.name || activeCategory.key }, h('span', { className: 'mrr-usage-num mrr-lb-catname' }, activeScore != null ? activeScore.toFixed(1) : '—'))
                    : null,
                  h('td', { className: 'mrr-td-heat' },
                    h('div', { className: 'mrr-lb-heats' },
                      categories.map((cat) => {
                        const score = livebenchScoreOf(row, cat.key);
                        const sel = activeKey === cat.key ? '1' : '0';
                        if (score == null) {
                          return h('span', {
                            key: cat.key, className: 'mrr-lb-heat', 'data-missing': '1', 'data-sel': sel,
                            title: t('lb.heatMissing', { name: cat.name || cat.key, w: cat.weight != null ? cat.weight : 1 }),
                          }, '—');
                        }
                        const tier = livebenchHeatTier(score, thresholds[cat.key]);
                        return h('span', {
                          key: cat.key, className: 'mrr-lb-heat', 'data-tier': String(tier), 'data-sel': sel,
                          title: t('lb.heat.title', { name: cat.name || cat.key, score: score.toFixed(1), w: cat.weight != null ? cat.weight : 1 }),
                          'aria-label': t('lb.heat.aria', { name: cat.name || cat.key, score: score.toFixed(1) }),
                        }, String(Math.round(score)));
                      })),
                  ),
                  h('td', { className: 'mrr-td-status', 'data-label': t('common.status') }, row.local
                    ? h('div', { className: 'mrr-badges' }, h(Badge, { kind: 'local', title: t('common.localProvider', { provider: row.local.provider }) }, t('common.connected')))
                    : h('span', { className: 'mrr-muted' }, '—')),
                );
              })),
            ))
        : h('div', { className: 'mrr-card' }, h('div', { className: 'mrr-empty' },
            h('h2', null, t('empty.noMatch')),
            h('p', null, onlyLocal ? t('empty.tryUnfilter') : t('empty.tryKeyword')))),
      h('div', { className: 'mrr-lb-foot' }, t('lb.foot')),
    );
  }

  // ---------------------------------------------------------------------------
  // 本机用量仪表盘（mrr-usage-*）
  // 数据全部来自宿主 GET /usage（契约见 .team/API-CONTRACT.md）：
  //   - 客户端只做展示，不二次推算业务口径；range 切换只切本地数据、不重新请求；
  //   - 缺失 / 无法定价的字段显示 —，绝不用 0 冒充；
  //   - 整块是独立子组件，designer 做视觉重构时可直接替换结构与 mrr-usage-* 样式。
  // ---------------------------------------------------------------------------

  const CURRENCY_SYMBOL = { CNY: '¥', USD: '$', EUR: '€', GBP: '£', JPY: '¥' };

  function fmtMoney(total, currency) {
    if (typeof total !== 'number' || !Number.isFinite(total)) return '—';
    const sym = CURRENCY_SYMBOL[String(currency || '').toUpperCase()] || (currency ? String(currency) + ' ' : '');
    return sym + total.toFixed(2);
  }

  function UsageRangeSwitch({ range, onChange }) {
    return h('div', { className: 'mrr-usage-seg', role: 'group', 'aria-label': t('usage.rangeAria') },
      USAGE_RANGES.map((r) => h('button', {
        key: r.id, type: 'button',
        'data-active': range === r.id ? '1' : '0',
        'aria-pressed': range === r.id ? 'true' : 'false',
        title: t(`range.${r.id}.hint`),
        onClick: () => onChange(r.id),
      }, t(`range.${r.id}`))));
  }

  function UsageToolSwitch({ tools, tool, onChange }) {
    if (!Array.isArray(tools) || tools.length < 2) return null;
    return h('div', { className: 'mrr-usage-seg mrr-usage-toolseg', role: 'group', 'aria-label': t('usage.toolAria') },
      ['all', ...tools].map((id) => h('button', {
        key: id, type: 'button',
        'data-active': tool === id ? '1' : '0',
        'aria-pressed': tool === id ? 'true' : 'false',
        title: id === 'all' ? t('usage.toolAll.hint') : t('usage.toolOnly.hint', { tool: toolName(id) }),
        onClick: () => onChange(id),
      }, id === 'all' ? t('usage.toolAll') : toolName(id))));
  }

  // 按工具分布：当前范围内各工具的 tokens 占比；点一行 = 只看该工具
  function UsageToolBars({ view, rangeLabel, onPick }) {
    const rows = (view && Array.isArray(view.byTool) ? view.byTool : []).filter((r) => r && r.tool);
    if (rows.length < 2) return null;
    return h('div', { className: 'mrr-usage-section' },
      h('div', { className: 'mrr-usage-sectionhead' },
        h('h3', null, t('usage.byTool')),
        h('span', { className: 'mrr-usage-sechead-sub' }, t('usage.byToolSub', { n: rows.length, range: rangeLabel ? ` · ${rangeLabel}` : '' }))),
      h('div', { className: 'mrr-usage-providers mrr-usage-tools' }, rows.map((r) => {
        const share = typeof r.share === 'number' ? r.share : null;
        const name = toolName(r.tool);
        return h('button', {
          type: 'button', className: 'mrr-usage-prow mrr-usage-toolrow', key: r.tool, 'data-tool': r.tool,
          title: t('usage.toolPick', { tool: name }),
          onClick: () => onPick && onPick(r.tool),
        },
          h('span', { className: 'mrr-usage-pname' }, name),
          h('span', { className: 'mrr-usage-pbar', 'aria-hidden': true },
            h('i', { style: { width: (share != null ? Math.max(2, Math.min(100, Math.round(share * 100))) : 0) + '%' } })),
          h('span', { className: 'mrr-usage-pval' }, share != null ? fmtPct(share) : '—'),
          h('span', { className: 'mrr-usage-pmeta' },
            t('usage.toolMeta', { tokens: fmtTokens(r.totalTokens), n: fmtInt(r.calls), cost: fmtCost(r.estimatedCostUsd) })));
      })));
  }

  // KPI 卡：四个口径的 tokens / 估算费用 / 调用 / 会话；底部 sparkline 用 byDay 尾窗
  function UsageSparkline({ byDay, days }) {
    const series = usageDaySeries(byDay, days);
    const values = series.map((d) => d.tokens);
    const W = 64;
    const H = 18;
    let points;
    if (values.length >= 2) {
      const max = Math.max(...values, 1);
      const min = Math.min(...values, 0);
      const span = Math.max(1, max - min);
      points = values.map((v, i) => `${((i / (values.length - 1)) * (W - 2) + 1).toFixed(1)},${(H - 2 - ((v - min) / span) * (H - 4)).toFixed(1)}`).join(' ');
    } else {
      // 数据不足：退化平线（不伪造趋势）
      points = `1,${H / 2} ${W - 1},${H / 2}`;
    }
    return h('div', { className: 'mrr-usage-spark', 'aria-hidden': true },
      h('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, preserveAspectRatio: 'none', focusable: false },
        h('polyline', { points })));
  }

  function UsageKpiCards({ usage }) {
    const allTokens = usage && usage.totals && typeof usage.totals.totalTokens === 'number'
      ? usage.totals.totalTokens : null;
    return h('div', { className: 'mrr-usage-kpis' },
      USAGE_RANGES.map((item) => {
        const view = usageRangeView(usage, item.id);
        const m = view.metrics || {};
        const ratio = (allTokens != null && allTokens > 0 && typeof m.totalTokens === 'number')
          ? Math.min(1, m.totalTokens / allTokens) : null;
        const coverageInfo = costCoverageInfo(m, view.costCoverage);
        const sparkDays = item.id === 'd30' || item.id === 'all' ? 30 : 7;
        return h('div', { className: 'mrr-usage-kpi', key: item.id, title: t(`range.${item.id}.hint`) },
          h('div', { className: 'mrr-usage-kpi-label' },
            h('span', null, t(`range.${item.id}`)),
            item.id === 'all'
              ? (coverageInfo ? h('span', { className: 'mrr-usage-kpi-tag', title: coverageInfo.title }, coverageInfo.tag) : null)
              : (ratio != null ? h('span', { className: 'mrr-usage-kpi-tag' }, t('usage.ofAll', { pct: fmtPct(ratio) })) : null),
          ),
          h('div', { className: 'mrr-usage-kpi-main' },
            h('div', { className: 'mrr-usage-kpi-value' }, fmtTokens(m.totalTokens), h('small', null, 'tokens')),
            h(UsageSparkline, { byDay: usage && usage.byDay, days: sparkDays }),
          ),
          h('div', { className: 'mrr-usage-kpi-meta' },
            h('span', { title: t('usage.est.title') },
              t('usage.estLabel'), h('b', null, fmtCost(m.estimatedCostUsd)),
              coverageInfo && coverageInfo.kind === 'partial' && typeof view.costCoverage === 'number' && view.costCoverage < 1
                ? h('small', { className: 'mrr-usage-dim', title: coverageInfo.title }, ` · ${coverageInfo.text}`) : null),
            h('span', null, t('usage.callsLabel'), h('b', null, fmtInt(m.calls))),
            h('span', null, t('usage.sessionsLabel'), h('b', null, fmtSessionCount(m.sessions))),
          ),
          ratio != null && item.id !== 'all'
            ? h('div', { className: 'mrr-usage-kpi-share', 'aria-hidden': true },
                h('i', { style: { width: Math.max(2, Math.round(ratio * 100)) + '%' } }))
            : null,
        );
      }));
  }

  function UsageRangeSummary({ range, view }) {
    const m = (view && view.metrics) || {};
    const label = USAGE_RANGES.some((r) => r.id === range) ? t(`range.${range}`) : '';
    const coverageInfo = costCoverageInfo(m, view && view.costCoverage);
    return h('div', { className: 'mrr-usage-rangesum' },
      h('span', null, t('usage.rangeSessions', { label, n: fmtSessionCount(m.sessions) })),
      h('span', null, t('common.calls', { n: fmtInt(m.calls) })),
      h('span', null, `${fmtTokens(m.totalTokens)} tokens`),
      h('span', null, t('usage.estValue', { cost: fmtCost(m.estimatedCostUsd) })),
      coverageInfo
        ? h('span', { title: coverageInfo.title }, coverageInfo.tag)
        : null,
    );
  }

  // 我的模型用量排行：名次 / 模型+provider / tokens+占比 / 调用 / 估算费用 / AA 智能指数 / OR 周名次
  // Clamp immediately when a refresh removes the last page.
  function usePage(count, size, memory) {
    const [requested, setPage] = useState(memory?.page || 0);
    const goTo = (next) => {
      setPage(next);
      if (memory) memory.page = next;
    };
    const pages = Math.ceil(count / size);
    const page = Math.max(0, Math.min(requested, pages - 1));
    return { page, pages, start: page * size, end: (page + 1) * size, goTo };
  }

  function PageControls({ paging, label }) {
    const { page, pages, goTo } = paging;
    if (pages < 2) return null;
    return h('nav', { className: 'mrr-pages', 'aria-label': label },
      h('button', { type: 'button', disabled: !page, onClick: () => goTo(page - 1) }, t('common.prev')),
      h('span', { role: 'status' }, `${page + 1} / ${pages}`),
      h('button', { type: 'button', disabled: page + 1 >= pages, onClick: () => goTo(page + 1) }, t('common.next')));
  }

  function UsageModelTable({ view, query, rangeLabel, inventory }) {
    const rows = Array.isArray(view && view.byModel) ? view.byModel : [];
    const q = normKey(query);
    const channelNames = new Map((inventory?.userProviders || []).map((p) => [p.name, p.display]));
    const visible = q
      ? rows.filter((r) => {
          const channels = r.providers?.length ? r.providers : [r.provider];
          const tools = Array.isArray(r.tools) ? r.tools.map(toolName) : [];
          return normKey([r.display, r.model, ...channels, ...channels.map((id) => channelNames.get(id)), ...tools].join(' ')).includes(q);
        })
      : rows;
    const paging = usePage(visible.length, 10);
    const rangeTokens = view && view.metrics && typeof view.metrics.totalTokens === 'number' ? view.metrics.totalTokens : 0;

    return h('div', { className: 'mrr-usage-section' },
      h('div', { className: 'mrr-usage-sectionhead' },
        h('h3', null, t('usage.myRanking')),
        h('span', { className: 'mrr-usage-sechead-sub' }, t('usage.myRankingSub', { range: rangeLabel, n: visible.length }))),
      !visible.length ? h('p', { className: 'mrr-note' }, q ? t('usage.noMatch') : t('usage.noUsage')) :
      h('table', { className: 'mrr-table mrr-usage-modeltable' },
        h('thead', null, h('tr', null,
          h('th', { className: 'mrr-td-rank' }, '#'),
          h('th', null, t('common.model')),
          h('th', { className: 'mrr-th-num', style: { minWidth: '150px' } }, t('usage.tokensShare')),
          h('th', { className: 'mrr-th-num', title: t('usage.calls.title') }, t('usage.calls')),
          h('th', { className: 'mrr-th-num', title: t('usage.cost.title') }, t('usage.cost')),
          h('th', { className: 'mrr-th-num', title: t('usage.aaIndex') }, t('usage.aa')),
          h('th', { className: 'mrr-th-num', title: t('usage.orWeek.title') }, t('usage.orWeek')),
        )),
        h('tbody', null, visible.slice(paging.start, paging.end).map((r, i) => {
          const rank = typeof r.localRank === 'number' ? r.localRank : paging.start + i + 1;
          const share = typeof r.share === 'number' ? r.share
            : (rangeTokens > 0 && typeof r.totalTokens === 'number' ? r.totalTokens / rangeTokens : null);
          const aa = r.aa && typeof r.aa.intelligence === 'number' ? r.aa : null;
          const gw = r.globalWeekly && r.globalWeekly.rank != null ? r.globalWeekly : null;
          const providerNames = Array.isArray(r.providers) && r.providers.length ? r.providers : (r.provider ? [r.provider] : []);
          const toolNames = Array.isArray(r.tools) ? r.tools.map(toolName) : [];
          return h('tr', { key: `${rank}-${r.model || i}` },
            h('td', { className: 'mrr-td-rank' }, h(Medal, { rank })),
            h('td', { className: 'mrr-td-model' },
              h('div', { className: 'mrr-usage-modelname' },
                h('b', { title: r.model || r.display || '' }, r.display || r.model || '—'),
                h('span', { title: providerNames.join(' / ') },
                  providerNames[0] || '—', providerNames.length > 1 ? t('usage.moreChannels', { n: providerNames.length }) : ''),
                toolNames.length
                  ? h('span', { className: 'mrr-usage-tooltags', title: t('usage.toolsOf', { tools: toolNames.join(' / ') }) },
                      toolNames.map((name) => h('i', { key: name }, name)))
                  : null,
              )),
            h('td', { className: 'mrr-td-metric', 'data-label': 'tokens' },
              h('div', { className: 'mrr-usage-tokencell' },
                h('div', { className: 'mrr-usage-sharebar' },
                  h('i', { style: { width: (share != null ? Math.max(2, Math.min(100, Math.round(share * 100))) : 0) + '%' } })),
                h('div', { className: 'mrr-usage-tokenline' },
                  h('b', { title: typeof r.totalTokens === 'number' ? `${fmtInt(r.totalTokens)} tokens` : undefined }, fmtTokens(r.totalTokens)),
                  h('small', null, share != null ? t('usage.share', { pct: fmtPct(share) }) : t('usage.shareNone'))),
              )),
            h('td', { className: 'mrr-td-num', 'data-label': t('usage.calls') }, h('span', { className: 'mrr-usage-num' }, fmtInt(r.calls))),
            h('td', { className: 'mrr-td-num', 'data-label': t('usage.cost') },
              h('div', { className: 'mrr-usage-cell2' },
                h('span', { title: t('usage.costCell.title') }, fmtCost(r.estimatedCostUsd)),
                typeof r.estimatedCostUsd === 'number' ? h('small', null, t('common.est')) : h('small', null, t('usage.noPrice')),
              )),
            h('td', { className: 'mrr-td-num', 'data-label': t('usage.aa') }, aa
              ? h('span', {
                  className: 'mrr-usage-num',
                  title: aa.name ? t('usage.aaNamed', { name: aa.name }) : t('usage.aaIndex'),
                }, aa.intelligence.toFixed(1))
              : h('span', { className: 'mrr-usage-dim', title: t('usage.aaMissing') }, '—')),
            h('td', { className: 'mrr-td-num', 'data-label': t('usage.orWeek') }, gw
              ? h('div', { className: 'mrr-usage-cell2' },
                  h('span', { className: 'mrr-usage-num', title: t('usage.orRank', { n: gw.rank }) }, `#${gw.rank}`),
                  (gw.tokensLabel || gw.authorDisplay) ? h('small', null, gw.tokensLabel || gw.authorDisplay) : null)
              : h('span', { className: 'mrr-usage-dim', title: t('usage.orMissing') }, '—')),
          );
        })),
      ), h(PageControls, { paging, label: t('usage.rankingPages') }),
      visible.length ? h('p', { className: 'mrr-note mrr-usage-pricenote' }, t('usage.priceRule')) : null);
  }

  function UsageProviderBars({ view, rangeLabel }) {
    const rows = (view && view.byProvider) || [];
    if (!rows.length) {
      return h('div', { className: 'mrr-usage-section' },
        h('div', { className: 'mrr-usage-sectionhead' }, h('h3', null, t('usage.byChannel'))),
        h('div', { className: 'mrr-usage-providers' }, h('span', { className: 'mrr-usage-dim', style: { fontSize: 12 } }, t('usage.byChannelEmpty'))));
    }
    return h('div', { className: 'mrr-usage-section' },
      h('div', { className: 'mrr-usage-sectionhead' },
        h('h3', null, t('usage.byChannel')),
        h('span', { className: 'mrr-usage-sechead-sub' }, t('usage.channelsTotal', { n: rows.length, range: rangeLabel ? ` · ${rangeLabel}` : '' }))),
      h('div', { className: 'mrr-usage-providers' }, rows.map((r, i) => {
        const share = typeof r.share === 'number' ? r.share : null;
        return h('div', { className: 'mrr-usage-prow', key: `${r.provider || i}` },
          h('div', { className: 'mrr-usage-pname', title: r.provider || '' }, r.display || r.provider || '—'),
          h('div', { className: 'mrr-usage-pbar', 'aria-hidden': true },
            h('i', { style: { width: (share != null ? Math.max(2, Math.min(100, Math.round(share * 100))) : 0) + '%' } })),
          h('div', { className: 'mrr-usage-pval' }, share != null ? fmtPct(share) : '—'),
          h('div', { className: 'mrr-usage-pmeta' },
            t('usage.channelCalls', { tokens: fmtTokens(r.totalTokens), n: fmtInt(r.calls) })),
        );
      })));
  }

  // 近 14 天 tokens 趋势：纯 SVG，无第三方库；今日高亮 + hover title
  function UsageTrendChart({ byDay }) {
    const series = usageDaySeries(byDay, 14);
    const total = series.reduce((sum, d) => sum + d.tokens, 0);
    if (!series.length) {
      return h('div', { className: 'mrr-usage-section' },
        h('div', { className: 'mrr-usage-sectionhead' }, h('h3', null, t('usage.trend'))),
        h('div', { className: 'mrr-usage-providers' }, h('span', { className: 'mrr-usage-dim', style: { fontSize: 12 } }, t('usage.trendEmpty'))));
    }
    const W = 560; const H = 112; const plotH = 88; const top = 14; const gap = 4;
    const barW = Math.max(3, (W - gap * (series.length - 1)) / series.length);
    const max = Math.max(...series.map((d) => d.tokens), 1);
    const todayKey = localDayKey(new Date());
    return h('div', { className: 'mrr-usage-section' },
      h('div', { className: 'mrr-usage-sectionhead' },
        h('h3', null, t('usage.trend')),
        h('span', { className: 'mrr-usage-sechead-sub' }, t('usage.trendSub'))),
      h('div', { className: 'mrr-usage-chart' },
        h('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': t('usage.trendAria') },
          h('line', { className: 'mrr-usage-gridline', x1: 0, y1: plotH, x2: W, y2: plotH }),
          series.map((d, i) => {
            const bh = d.tokens > 0 ? Math.max(2, Math.round((d.tokens / max) * (plotH - top))) : 1;
            return h('rect', {
              key: d.day || i,
              x: i * (barW + gap), y: plotH - bh, width: barW, height: bh, rx: 2,
              'data-today': d.day === todayKey ? '1' : undefined,
            }, h('title', null, `${d.day || '—'} · ${fmtTokens(d.tokens)} tokens · ${t('common.calls', { n: fmtInt(d.calls) })}`));
          }),
          h('text', { className: 'mrr-usage-axis', x: 0, y: 9 }, t('usage.peak', { v: fmtTokens(max) })),
          h('text', { className: 'mrr-usage-axis', x: 0, y: H - 2 }, series[0].day.slice(5)),
          h('text', { className: 'mrr-usage-axis', x: W, y: H - 2, textAnchor: 'end' }, series[series.length - 1].day.slice(5)),
        )),
      h('div', { className: 'mrr-usage-chartfoot' },
        h('span', null, t('usage.trendTotal', { v: fmtTokens(total) })),
        h('span', null, t('usage.trendFoot'))),
    );
  }

  // 账户余额 / 套餐窗口：accounts 为空数组时整块不渲染
  // 账户三态：#1 有余额/套餐数据；#2 未配置凭据；#3 该 provider 不支持余额/套餐查询
  function usageAccountState(a) {
    const balance = a && a.balance;
    const plans = a && Array.isArray(a.plan) ? a.plan : [];
    const hasBalance = !!(balance && typeof balance.total === 'number');
    const hasPlan = plans.some((p) => p && typeof p.percent === 'number');
    if (hasBalance || hasPlan) return 'ok';
    const credential = a && typeof a.credential === 'string' ? a.credential : '';
    if (!credential || credential === 'none') return 'no-credential';
    return 'unsupported';
  }

  function UsageAccounts({ accounts }) {
    const list = Array.isArray(accounts) ? accounts : [];
    if (!list.length) return null;
    const stateText = {
      'no-credential': t('acct.noCredential'),
      unsupported: t('acct.unsupported'),
    };
    return h('div', { className: 'mrr-usage-section' },
      h('div', { className: 'mrr-usage-sectionhead' },
        h('h3', null, t('acct.title')),
        h('span', { className: 'mrr-usage-sechead-sub' }, t('acct.sub'))),
      h('div', { className: 'mrr-usage-accounts' }, list.map((a, i) => {
        const balance = a && a.balance;
        const plans = (a && Array.isArray(a.plan)) ? a.plan : [];
        const state = usageAccountState(a);
        const credential = a && typeof a.credential === 'string' && a.credential ? a.credential : 'none';
        const credentialLabel = credential === 'env' ? t('acct.env') : credential === 'none' ? t('acct.none') : credential;
        return h('div', { className: 'mrr-usage-account', key: (a && (a.provider || a.displayName)) || i, 'data-state': state },
          h('div', { className: 'mrr-usage-accounthead' },
            h('b', null, (a && (a.displayName || a.provider)) || t('acct.account')),
            h('span', { className: 'mrr-usage-cred', title: t('acct.credSource', { c: credential }) }, credentialLabel),
            balance && balance.updatedAt
              ? h('span', { className: 'mrr-usage-dim' }, `${relTime(new Date(balance.updatedAt).toISOString())}`)
              : null),
          state === 'ok'
            ? (balance && typeof balance.total === 'number'
                ? h('div', { className: 'mrr-usage-balance' },
                    fmtMoney(balance.total, balance.currency),
                    h('small', null, t('acct.balance')))
                : h('div', { className: 'mrr-usage-acct-state' }, t('acct.noBalance')))
            : h('div', { className: 'mrr-usage-acct-state' }, stateText[state] || stateText.unsupported),
          state === 'ok'
            ? (plans.length
                ? plans.map((p, j) => {
                    const percent = typeof p.percent === 'number' && Number.isFinite(p.percent) ? Math.max(0, Math.min(100, p.percent)) : null;
                    return h('div', { className: 'mrr-usage-plan', key: (p && p.key) || j },
                      h('span', null, (p && p.key) || t('acct.window')),
                      h('div', { className: 'mrr-usage-planbar' },
                        h('i', { style: { width: (percent != null ? percent : 0) + '%' } })),
                      h('span', { title: p && p.resetsAt ? t('acct.resetAt', { time: new Date(p.resetsAt).toLocaleString(localeTag()) }) : undefined },
                        `${percent != null ? Math.round(percent) + '%' : '—'}${p && p.resetsAt ? ` · ${fmtEta(p.resetsAt)}` : ''}`));
                  })
                : h('div', { className: 'mrr-usage-acct-state' }, t('acct.noPlan')))
            : null,
        );
      })));
  }

  function ProviderCard({ provider, models, matched, stats, memory }) {
    const [expanded, setExpanded] = useState(memory?.expanded || !!matched);
    const preview = 3;
    const paging = usePage(models.length, 12, memory);
    const items = expanded ? models.slice(paging.start, paging.end) : models.slice(0, preview);
    const toggle = () => {
      setExpanded(!expanded);
      if (memory) memory.expanded = !expanded;
      paging.goTo(0);
    };
    return h('article', { className: 'mrr-localcard' },
      h('div', { className: 'mrr-channel-head' },
        h('h4', null, provider.display || provider.name,
          h('small', null, provider.pending ? t('local.pending') : matched ? t('local.matched', { n: models.length }) : t('common.models', { n: models.length }))),
        models.length > preview ? h('button', { className: 'mrr-disclosure', type: 'button',
          'aria-expanded': expanded, onClick: toggle }, expanded ? t('local.collapse') : t('local.expand', { n: models.length - preview })) : null),
      items.length ? h('div', { className: 'mrr-localmodels', key: expanded + ':' + paging.page }, items.map((m) =>
        h('span', { key: m.id, className: 'mrr-modelchip', title: m.id }, m.name || m.id,
          (expanded || matched) && m.id && m.name && m.id !== m.name ? h('small', null, m.id) : null))) : null,
      expanded ? h(PageControls, { paging, label: t('local.modelPages', { name: provider.display || provider.name }) }) : null,
      stats ? h('div', { className: 'mrr-usage-connusage' },
        h('span', null, `${fmtTokens(stats.totalTokens)} tokens`), h('span', null, t('local.ofLocal', { pct: fmtPct(stats.share) })),
        h('span', null, t('common.calls', { n: fmtInt(stats.calls) }))) : null);
  }

  function RankedConnections({ rows }) {
    const [open, setOpen] = useState(false);
    const paging = usePage(rows.length, 8);
    if (!rows.length) return null;
    return h('section', { className: 'mrr-usage-section mrr-ranked' },
      h('button', { type: 'button', className: 'mrr-disclosure', 'aria-expanded': open,
        onClick: () => { setOpen(!open); paging.goTo(0); } }, t('local.ranked', { n: rows.length })),
      open ? h('div', { className: 'mrr-ranklist', key: paging.page }, rows.slice(paging.start, paging.end).map((r, i) =>
        h('div', { className: 'mrr-rankrow', key: i }, h('span', { className: 'mrr-myrank' }, `#${r.rank}`),
          h('b', null, r.name), h('small', null, [r.source, r.extra].filter(Boolean).join(' · '))))) : null,
      open ? h(PageControls, { paging, label: t('local.rankedPages') }) : null);
  }

  // 接入清单：现有 provider 卡片 + 各 provider 的本机用量；下方保留「已接入模型在榜单上的位置」
  function UsageConnections({ inventory, usage, query, snapshot, browse }) {
    const providers = (inventory && inventory.userProviders) || [];
    const usageProviderMap = {};
    for (const row of usageRangeView(usage, 'all').byProvider) {
      if (row && row.provider) usageProviderMap[normKey(row.provider)] = row;
    }
    // 冷启动（内置快照无 profile 清单）时：用 /usage 实时 inventory 撑标题/计数与 provider 卡片骨架
    const usageInv = (usage && usage.inventory) || null;
    const usageProviderNames = usageInv && Array.isArray(usageInv.providers) ? usageInv.providers.filter((x) => typeof x === 'string' && x) : [];
    const providerCards = providers.length
      ? providers
      : usageProviderNames.map((name) => ({ name, display: null, models: [], pending: true }));
    const modelCount = (inventory && inventory.userModelsCount != null)
      ? inventory.userModelsCount
      : (usageInv && typeof usageInv.models === 'number' ? usageInv.models : null);
    const aa = (snapshot && snapshot.aa && snapshot.aa.models) || [];
    const useaa = (snapshot && snapshot.usage && snapshot.usage.weekly) || [];
    const arenaRows = (snapshot && snapshot.arena && snapshot.arena.rows) || [];
    const lbRows = (snapshot && snapshot.livebench && snapshot.livebench.rows) || [];
    const q = normKey(query);
    const myRanked = [];
    for (const row of arenaRows) if (row.local) myRanked.push({ local: row.local, source: t('tab.arena'), rank: row.rank, name: row.model, extra: row.rating != null ? t('local.score', { v: row.rating }) : '' });
    for (const mm of aa) if (mm.local) myRanked.push({ local: mm.local, source: t('tab.aa'), rank: mm.rank, name: mm.name, extra: mm.intelligence != null ? t('local.index', { v: mm.intelligence.toFixed(1) }) : '' });
    for (const row of lbRows) if (row.local) myRanked.push({ local: row.local, source: t('lb.title'), rank: row.rank, name: row.display || row.model, extra: row.overall != null ? t('local.overall', { v: row.overall.toFixed(2) }) : '' });
    for (const row of useaa) if (row.local) myRanked.push({ local: row.local, source: t('or.weekTitle'), rank: row.rank, name: row.model, extra: row.tokens && row.tokens.label });
    const filteredRanked = q ? myRanked.filter((r) => normKey([r.name, r.local.id, r.local.provider, r.local.providerDisplay].join(' ')).includes(q)) : myRanked;

    const groups = providerCards.flatMap((provider) => {
      const all = Array.isArray(provider.models) ? provider.models : [];
      const channelMatches = !q || normKey([provider.name, provider.display].join(' ')).includes(q);
      const models = channelMatches ? all : all.filter((m) => normKey([m.name, m.id].join(' ')).includes(q));
      return channelMatches || models.length ? [{ provider, models, matched: !channelMatches }] : [];
    });
    const paging = usePage(groups.length, 6, q ? null : browse);
    const cardMemory = (name) => {
      if (q) return null;
      if (!browse.cards.has(name)) browse.cards.set(name, {});
      return browse.cards.get(name);
    };
    return h('div', { className: 'mrr-directory' },
      h('section', { className: 'mrr-usage-section' },
        h('div', { className: 'mrr-usage-sectionhead' }, h('h3', null, t('local.inventory')),
          h('span', { className: 'mrr-usage-sechead-sub', role: 'status' },
            q ? t('local.matchedChannels', { n: groups.length }) : [t('common.channels', { n: groups.length }), modelCount != null && t('common.models', { n: modelCount })].filter(Boolean).join(' · '))),
        groups.length ? h('div', { className: 'mrr-localgrid' }, groups.slice(paging.start, paging.end).map(({ provider, models, matched }) =>
          h(ProviderCard, { key: provider.name, provider, models, matched, memory: cardMemory(provider.name), stats: usageProviderMap[normKey(provider.name)] }))) :
          h('p', { className: 'mrr-note' }, q ? t('local.noMatch') : t('local.noInventory')),
        !providers.length && providerCards.length ? h('p', { className: 'mrr-note' }, t('local.pendingModels')) : null,
        h(PageControls, { paging, label: t('local.channelPages') })),
      h(RankedConnections, { rows: filteredRanked }));
  }

  // ---------------------------------------------------------------------------
  // 用量视图：概览（mrr-ov-*）与每日活跃热力图（mrr-act-*）
  // 数字全部来自宿主 /usage（byTool / byModel / byHour / byDay / calendar）；本层只做展示。
  // 宿主按 Asia/Shanghai 分桶，这里的日期与小时标签也固定用这个时区，避免和宿主错位。
  // ---------------------------------------------------------------------------

  const USAGE_TZ = 'Asia/Shanghai';
  const SH_OFFSET_MS = 8 * 3_600_000;

  function shDayKey(ms) {
    const n = Number(ms);
    return Number.isFinite(n) ? new Date(n + SH_OFFSET_MS).toISOString().slice(0, 10) : '';
  }

  function toolColor(id) {
    return `var(--mrr-tool-${USAGE_TOOL_IDS.includes(id) ? id : 'other'})`;
  }

  function fmtWith(options, ms) {
    try { return new Intl.DateTimeFormat(localeTag(), { timeZone: USAGE_TZ, ...options }).format(new Date(ms)); } catch { return ''; }
  }
  function dayMs(dayKey) { return Date.parse(`${dayKey}T00:00:00.000Z`) - SH_OFFSET_MS; }
  function fmtHourLabel(ms) { return fmtWith({ hour: 'numeric' }, ms); }
  function fmtDayShort(dayKey) { return fmtWith({ month: 'short', day: 'numeric' }, dayMs(dayKey) + 12 * 3_600_000); }
  function fmtHourFull(ms) { return `${fmtWith({ month: 'short', day: 'numeric' }, ms)} ${fmtHourLabel(ms)}`; }

  function numOr0(v) { return typeof v === 'number' && Number.isFinite(v) ? v : 0; }

  // 概览里的占比保留一位小数（99.6% 不能显示成 100%）
  function fmtShare(ratio) {
    if (typeof ratio !== 'number' || !Number.isFinite(ratio)) return '—';
    const p = ratio * 100;
    if (p === 0) return '0%';
    if (p < 0.1) return '<0.1%';
    if (p >= 100) return '100%';
    return `${Math.min(99.9, Math.round(p * 10) / 10).toFixed(1)}%`;
  }

  // 「好看」的坐标上限：1 / 2 / 2.5 / 5 / 10 × 10^k
  function niceStep(raw) {
    if (!(raw > 0)) return 1;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const f = raw / pow;
    const m = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return m * pow;
  }

  // 单调三次插值（Fritsch–Carlson）：曲线平滑但不会冲到 0 以下或越过峰值
  function monotonePath(pts) {
    if (!pts.length) return '';
    if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
    const n = pts.length;
    const dx = []; const slope = [];
    for (let i = 0; i < n - 1; i += 1) {
      dx.push(pts[i + 1][0] - pts[i][0]);
      slope.push(dx[i] ? (pts[i + 1][1] - pts[i][1]) / dx[i] : 0);
    }
    const m = [slope[0]];
    for (let i = 1; i < n - 1; i += 1) m.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2);
    m.push(slope[n - 2]);
    for (let i = 0; i < n - 1; i += 1) {
      if (slope[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      const a = m[i] / slope[i]; const b = m[i + 1] / slope[i]; const s2 = a * a + b * b;
      if (s2 > 9) { const k = 3 / Math.sqrt(s2); m[i] = k * a * slope[i]; m[i + 1] = k * b * slope[i]; }
    }
    let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < n - 1; i += 1) {
      const h3 = dx[i] / 3;
      d += `C${(pts[i][0] + h3).toFixed(1)},${(pts[i][1] + m[i] * h3).toFixed(1)} ${(pts[i + 1][0] - h3).toFixed(1)},${(pts[i + 1][1] - m[i + 1] * h3).toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`;
    }
    return d;
  }

  // 概览图的时间序列：今日 / 近 7 天按小时（只到当前小时），近 30 天 / 全部按天
  function overviewSeries(scoped, range) {
    if (range === 'today' || range === 'd7') {
      const list = Array.isArray(scoped && scoped.byHour) ? scoped.byHour : [];
      const now = Date.now();
      const todayKey = shDayKey(now);
      const rows = list.filter((b) => b && Number.isFinite(b.t) && b.t <= now && (range === 'd7' || shDayKey(b.t) === todayKey));
      return {
        unit: 'hour',
        points: rows.map((b) => ({
          key: String(b.t), t: b.t, label: range === 'd7' ? fmtHourFull(b.t) : fmtHourLabel(b.t), full: fmtHourFull(b.t),
          tokens: numOr0(b.totalTokens), cost: b.estimatedCostUsd, calls: numOr0(b.calls), tools: b.tools || {},
        })),
      };
    }
    const days = Array.isArray(scoped && scoped.byDay) ? scoped.byDay : [];
    const tail = range === 'd30' ? days.slice(-30) : days;
    return {
      unit: 'day',
      points: tail.filter((d) => d && typeof d.day === 'string').map((d) => ({
        key: d.day, day: d.day, label: fmtDayShort(d.day), full: fmtDayShort(d.day),
        tokens: numOr0(d.totalTokens), cost: d.estimatedCostUsd, calls: numOr0(d.calls), tools: d.tools || {},
      })),
    };
  }

  function OverviewChart({ series, tools, single }) {
    const pts = series.points;
    const title = series.unit === 'hour' ? t('ov.chart.hour') : t('ov.chart.day');
    const total = pts.reduce((sum, p) => sum + p.tokens, 0);
    if (!pts.length || total <= 0) {
      return h('div', { className: 'mrr-ov-chart' },
        h('h3', { className: 'mrr-ov-h' }, title),
        h('div', { className: 'mrr-ov-chartempty' }, t('ov.chart.empty')));
    }
    // 一条线一个工具（重叠面积，不堆叠）；只有一个工具或已筛选时画总量
    const lines = !single && tools.length > 1
      ? tools.map((id) => ({ id, values: pts.map((p) => numOr0(p.tools[id])) }))
      : [{ id: single || (tools.length === 1 ? tools[0] : 'all'), values: pts.map((p) => p.tokens) }];
    const W = 640; const H = 230; const L = 46; const R = 8; const T = 10; const B = 26;
    const plotW = W - L - R; const plotH = H - T - B;
    const peak = Math.max(1, ...lines.map((ln) => Math.max(...ln.values)));
    const step = niceStep(peak / 3);
    const yMax = step * Math.ceil(peak / step);
    const xOf = (i) => L + (pts.length === 1 ? plotW / 2 : (i / (pts.length - 1)) * plotW);
    const yOf = (v) => T + plotH - (v / yMax) * plotH;
    const ticks = [];
    for (let v = 0; v <= yMax + step / 2; v += step) ticks.push(v);
    const labelIdx = pts.length > 2 ? [0, Math.floor((pts.length - 1) / 2), pts.length - 1] : pts.map((_, i) => i);
    const colW = pts.length > 1 ? plotW / (pts.length - 1) : plotW;
    return h('div', { className: 'mrr-ov-chart' },
      h('h3', { className: 'mrr-ov-h' }, title),
      h('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': t('ov.chart.aria', { title, n: pts.length }), preserveAspectRatio: 'none' },
        ticks.map((v) => h('g', { key: v },
          h('line', { className: 'mrr-ov-grid', x1: L, x2: W - R, y1: yOf(v), y2: yOf(v) }),
          h('text', { className: 'mrr-ov-axis', x: L - 8, y: yOf(v) + 4, textAnchor: 'end' }, v === 0 ? '0' : fmtTokens(v)))),
        lines.map((ln) => {
          const p = ln.values.map((v, i) => [xOf(i), yOf(v)]);
          const d = monotonePath(p);
          const base = yOf(0);
          return h('g', { key: ln.id, className: 'mrr-ov-series', 'data-tool': ln.id, style: { color: ln.id === 'all' ? 'var(--mrr-fg)' : toolColor(ln.id) } },
            h('path', { className: 'mrr-ov-area', d: `${d}L${p[p.length - 1][0].toFixed(1)},${base}L${p[0][0].toFixed(1)},${base}Z` }),
            h('path', { className: 'mrr-ov-line', d }));
        }),
        pts.map((pt, i) => h('rect', {
          key: pt.key, className: 'mrr-ov-hit',
          x: Math.max(L, xOf(i) - colW / 2), y: T, width: Math.max(1, Math.min(colW, W - R - Math.max(L, xOf(i) - colW / 2))), height: plotH,
        }, h('title', null, [
          `${pt.full} · ${fmtTokens(pt.tokens)} tokens · ${fmtCost(pt.cost)}`,
          ...(!single && tools.length > 1 ? tools.filter((id) => numOr0(pt.tools[id]) > 0).map((id) => `${toolName(id)} ${fmtTokens(pt.tools[id])}`) : []),
        ].join('\n')))),
        labelIdx.map((i, k) => h('text', {
          key: `x${i}`, className: 'mrr-ov-axis', x: xOf(i), y: H - 6,
          textAnchor: k === 0 && labelIdx.length > 1 ? 'start' : k === labelIdx.length - 1 && labelIdx.length > 1 ? 'end' : 'middle',
        }, pts[i].label)),
      ));
  }

  function OverviewTypeBar({ m }) {
    const parts = [
      { id: 'input', v: numOr0(m.inputTokens) },
      { id: 'cacheRead', v: numOr0(m.cacheReadTokens) },
      { id: 'cacheWrite', v: numOr0(m.cacheWriteTokens) },
      { id: 'output', v: numOr0(m.outputTokens) },
    ];
    const sum = parts.reduce((a, p) => a + p.v, 0);
    return h('div', { className: 'mrr-ov-block' },
      h('h3', { className: 'mrr-ov-h' }, t('ov.byType')),
      h('div', { className: 'mrr-ov-typebar', role: 'img', 'aria-label': parts.map((p) => `${t(`ov.type.${p.id}`)} ${fmtTokens(p.v)}`).join(' · ') },
        sum > 0 ? parts.filter((p) => p.v > 0).map((p) => h('i', { key: p.id, 'data-type': p.id, style: { flexGrow: p.v / sum } })) : null),
      h('div', { className: 'mrr-ov-legend' }, parts.map((p) => h('span', { key: p.id, 'data-type': p.id },
        h('i', { 'aria-hidden': true }), t(`ov.type.${p.id}`), h('b', null, fmtTokens(p.v))))));
  }

  function OverviewDetails({ view, series, range, total }) {
    const [mode, setMode] = useState('model');
    const [open, setOpen] = useState(false);
    const timeUnit = range === 'today' || range === 'd7' ? 'hour' : 'day';
    let rows;
    if (mode === 'model') {
      rows = (view.byModel || []).filter((r) => r && numOr0(r.totalTokens) > 0).map((r) => ({
        key: r.model, name: r.display || r.model, title: r.model, tool: Array.isArray(r.tools) && r.tools[0] ? r.tools[0] : 'other',
        cost: r.estimatedCostUsd, priced: r.priceSource != null || typeof r.estimatedCostUsd === 'number',
        tokens: numOr0(r.totalTokens), share: typeof r.share === 'number' ? r.share : (total > 0 ? numOr0(r.totalTokens) / total : 0),
      }));
    } else {
      rows = series.points.filter((p) => p.tokens > 0).slice().reverse().map((p) => {
        const top = Object.keys(p.tools || {}).sort((a, b) => numOr0(p.tools[b]) - numOr0(p.tools[a]))[0];
        return { key: p.key, name: p.full, title: p.full, tool: top || 'other', cost: p.cost, priced: true, tokens: p.tokens, share: total > 0 ? p.tokens / total : 0 };
      });
    }
    const LIMIT = 10;
    const shown = open ? rows : rows.slice(0, LIMIT);
    const maxShare = Math.max(0.0001, ...rows.map((r) => r.share));
    return h('div', { className: 'mrr-ov-block' },
      h('div', { className: 'mrr-ov-dhead' },
        h('h3', { className: 'mrr-ov-h' }, t('ov.details')),
        h('div', { className: 'mrr-usage-seg', role: 'group', 'aria-label': t('ov.detailsAria') },
          ['model', 'time'].map((id) => h('button', {
            key: id, type: 'button', 'data-active': mode === id ? '1' : '0', 'aria-pressed': mode === id ? 'true' : 'false',
            onClick: () => { setMode(id); setOpen(false); },
          }, id === 'model' ? t('ov.byModel') : (timeUnit === 'hour' ? t('ov.byHour') : t('ov.byDay')))))),
      h('table', { className: 'mrr-ov-table' },
        h('thead', null, h('tr', null,
          h('th', { className: 'mrr-ov-num0' }, '#'),
          h('th', null, mode === 'model' ? t('ov.col.model') : t('ov.col.hour')),
          h('th', { className: 'mrr-ov-r' }, t('ov.col.cost')),
          h('th', { className: 'mrr-ov-r' }, t('ov.col.share')),
          h('th', { className: 'mrr-ov-r' }, t('ov.col.tokens')))),
        h('tbody', null, shown.map((r, i) => h('tr', { key: r.key, 'data-tool': r.tool },
          h('td', { className: 'mrr-ov-num0' }, String(i + 1)),
          h('td', { className: 'mrr-ov-name' },
            h('span', { className: 'mrr-ov-namerow', title: r.title },
              h('i', { className: 'mrr-ov-dot', style: { background: toolColor(r.tool) }, 'aria-hidden': true }),
              h('span', null, r.name)),
            h('span', { className: 'mrr-ov-underline', 'aria-hidden': true, style: { width: `${Math.max(1.5, (r.share / maxShare) * 100)}%`, background: toolColor(r.tool) } })),
          h('td', { className: 'mrr-ov-r' }, typeof r.cost === 'number' ? fmtCost(r.cost) : h('span', { className: 'mrr-usage-dim' }, mode === 'model' && !r.priced ? t('usage.noPrice') : '—')),
          h('td', { className: 'mrr-ov-r mrr-ov-dimnum' }, fmtShare(r.share)),
          h('td', { className: 'mrr-ov-r' }, fmtTokens(r.tokens)))))),
      rows.length > LIMIT
        ? h('button', { type: 'button', className: 'mrr-usage-linkbtn mrr-ov-more', onClick: () => setOpen(!open) }, open ? t('ov.showLess') : t('ov.showAll', { n: rows.length }))
        : null,
      h('p', { className: 'mrr-note mrr-ov-note' }, t('ov.estNote')));
  }

  function UsageOverview({ scoped, view, range, tool, onPickTool }) {
    const m = view.metrics || {};
    const total = numOr0(m.totalTokens);
    const byTool = (view.byTool || []).filter((r) => r && r.tool && numOr0(r.totalTokens) > 0);
    const series = overviewSeries(scoped, range);
    const single = tool && tool !== 'all' ? tool : null;
    const chartTools = byTool.map((r) => r.tool);
    const stats = [
      { id: 'total', label: t('ov.total'), value: fmtTokens(total) },
      { id: 'cached', label: t('ov.cached'), value: fmtTokens(m.cacheReadTokens) },
      { id: 'uncached', label: t('ov.uncached'), value: fmtTokens(m.inputTokens) },
      { id: 'output', label: t('ov.output'), value: fmtTokens(m.outputTokens) },
      { id: 'savings', label: t('ov.savings'), value: fmtCost(m.cacheSavingsUsd), title: t('ov.savings.title') },
    ];
    return h('div', { className: 'mrr-ov' },
      h('div', { className: 'mrr-ov-top' },
        h('div', { className: 'mrr-ov-left' },
          h('div', { className: 'mrr-ov-hero' }, fmtTokens(total)),
          h('div', { className: 'mrr-ov-herosub' }, t('ov.sessions', { n: fmtSessionCount(m.sessions) })),
          h('div', { className: 'mrr-ov-tools' }, byTool.map((r) => h('button', {
            key: r.tool, type: 'button', className: 'mrr-ov-tool', 'data-tool': r.tool,
            title: single ? t('ov.toolAll') : t('ov.toolPick', { tool: toolName(r.tool) }),
            onClick: () => onPickTool && onPickTool(single ? 'all' : r.tool),
          },
            h('span', { className: 'mrr-ov-toolhead' },
              h('i', { className: 'mrr-ov-dot', style: { background: toolColor(r.tool) }, 'aria-hidden': true }),
              h('b', null, toolName(r.tool)),
              h('small', null, t('ov.toolSessions', { n: fmtSessionCount(r.sessions) })),
              h('span', { className: 'mrr-ov-tooltok' }, fmtTokens(r.totalTokens))),
            h('span', { className: 'mrr-ov-toolsub' }, t('ov.toolLine', { pct: fmtShare(r.share), cost: fmtCost(r.estimatedCostUsd) })))))),
        h(OverviewChart, { series, tools: chartTools, single })),
      h('div', { className: 'mrr-ov-block' },
        h('h3', { className: 'mrr-ov-h' }, t('ov.totals')),
        h('div', { className: 'mrr-ov-stats' }, stats.map((s) => h('div', { key: s.id, className: 'mrr-ov-stat', 'data-stat': s.id, title: s.title },
          h('span', null, s.label), h('b', null, s.value))))),
      h(OverviewTypeBar, { m }),
      h(OverviewDetails, { key: `${range}|${tool}`, view, series, range, total }));
  }

  // 每日活跃：GitHub 式日历热力图（年）或单月日历（月）；指标 tokens / 费用 / 消息数
  const ACT_LEVELS = 7;

  function actValue(entry, metric) {
    if (!entry) return 0;
    if (metric === 'cost') return numOr0(entry.cost);
    if (metric === 'calls') return numOr0(entry.calls);
    return numOr0(entry.tokens);
  }
  function actFmt(v, metric) {
    if (metric === 'cost') return fmtCost(v);
    if (metric === 'calls') return fmtInt(v);
    return `${fmtTokens(v)} tokens`;
  }
  function utcKey(ms) { return new Date(ms).toISOString().slice(0, 10); }
  function keyMs(key) { return Date.parse(`${key}T00:00:00.000Z`); }

  function UsageActivity({ calendar }) {
    const list = Array.isArray(calendar) ? calendar.filter((d) => d && typeof d.day === 'string') : [];
    const byDay = new Map(list.map((d) => [d.day, d]));
    const todayKey = shDayKey(Date.now());
    const thisYear = Number(todayKey.slice(0, 4));
    const thisMonth = Number(todayKey.slice(5, 7));
    const firstYear = list.length ? Math.min(thisYear, Number(list[0].day.slice(0, 4))) : thisYear;
    const [mode, setMode] = useState('year');
    const [metric, setMetric] = useState('tokens');
    const [cursor, setCursor] = useState({ y: thisYear, m: thisMonth });
    const y = Math.min(thisYear, Math.max(firstYear, cursor.y));
    const mo = cursor.m;
    // 可见区间的日期
    let start; let end;
    if (mode === 'year') { start = `${y}-01-01`; end = `${y}-12-31`; } else {
      start = `${y}-${pad2(mo)}-01`;
      end = utcKey(Date.UTC(y, mo, 0));
    }
    const inPeriod = list.filter((d) => d.day >= start && d.day <= end);
    const values = inPeriod.map((d) => actValue(d, metric)).filter((v) => v > 0).sort((a, b) => a - b);
    const levelOf = (v) => {
      if (!(v > 0) || !values.length) return 0;
      if (values.length === 1) return ACT_LEVELS;
      let idx = 0;
      while (idx < values.length && values[idx] < v) idx += 1;
      return 1 + Math.min(ACT_LEVELS - 1, Math.floor((idx / (values.length - 1)) * (ACT_LEVELS - 1) + 1e-9));
    };
    const cellTitle = (key) => {
      const e = byDay.get(key);
      const date = fmtDayShort(key);
      return e ? t('act.cell', { date: `${key.slice(0, 4)} ${date}`, tokens: fmtTokens(numOr0(e.tokens)), cost: fmtCost(e.cost), calls: fmtInt(numOr0(e.calls)) })
        : t('act.cellEmpty', { date: `${key.slice(0, 4)} ${date}` });
    };
    const cell = (key, extra) => {
      const e = byDay.get(key);
      const level = levelOf(actValue(e, metric));
      return h('span', { key, className: 'mrr-act-cell', 'data-level': String(level), 'data-today': key === todayKey ? '1' : undefined, 'data-future': key > todayKey ? '1' : undefined, title: cellTitle(key) }, extra || null);
    };
    const monthName = (m) => fmtWith({ month: 'short' }, Date.UTC(2026, m - 1, 15) - SH_OFFSET_MS);

    let grid;
    if (mode === 'year') {
      const jan1 = keyMs(start);
      const lead = (new Date(jan1).getUTCDay() + 6) % 7; // 周一 = 0
      const gridStart = jan1 - lead * 86_400_000;
      const weeks = [];
      for (let w = 0; w < 54; w += 1) {
        const days = [];
        for (let d = 0; d < 7; d += 1) days.push(utcKey(gridStart + (w * 7 + d) * 86_400_000));
        if (days[0] > end) break;
        weeks.push(days);
      }
      const monthCols = [];
      weeks.forEach((days, wi) => {
        const first = days.find((k) => k >= start && k <= end && k.endsWith('-01'));
        if (first) monthCols.push({ col: wi, m: Number(first.slice(5, 7)) });
      });
      grid = h('div', { className: 'mrr-act-year', style: { '--weeks': weeks.length } },
        h('div', { className: 'mrr-act-months', 'aria-hidden': true },
          monthCols.map((mc) => h('span', { key: mc.m, style: { gridColumn: `${mc.col + 1} / span 4` } }, t('act.monthShort', { m: mc.m, mname: monthName(mc.m) })))),
        h('div', { className: 'mrr-act-body' },
          h('div', { className: 'mrr-act-wd', 'aria-hidden': true },
            h('span', { style: { gridRow: 1 } }, t('act.mon')), h('span', { style: { gridRow: 4 } }, t('act.thu')), h('span', { style: { gridRow: 7 } }, t('act.sun'))),
          h('div', { className: 'mrr-act-weeks' }, weeks.map((days, wi) => h('div', { key: wi, className: 'mrr-act-week' },
            days.map((key) => (key < start || key > end ? h('span', { key, className: 'mrr-act-cell', 'data-out': '1' }) : cell(key))))))));
    } else {
      const first = keyMs(start);
      const lead = (new Date(first).getUTCDay() + 6) % 7;
      const count = Number(end.slice(8, 10));
      const cells = [];
      for (let i = 0; i < lead; i += 1) cells.push(h('span', { key: `pad${i}`, className: 'mrr-act-cell', 'data-out': '1' }));
      for (let d = 1; d <= count; d += 1) {
        const key = `${start.slice(0, 8)}${pad2(d)}`;
        cells.push(cell(key, h('small', null, String(d))));
      }
      grid = h('div', { className: 'mrr-act-month' },
        t('act.weekdays').split(',').map((w) => h('span', { key: `w${w}`, className: 'mrr-act-mwd' }, w)),
        cells);
    }

    const canPrev = mode === 'year' ? y > firstYear : (y > firstYear || mo > 1);
    const canNext = mode === 'year' ? y < thisYear : (y < thisYear || mo < thisMonth);
    const move = (delta) => {
      if (mode === 'year') { setCursor({ y: y + delta, m: mo }); return; }
      let ny = y; let nm = mo + delta;
      if (nm < 1) { nm = 12; ny -= 1; }
      if (nm > 12) { nm = 1; ny += 1; }
      setCursor({ y: ny, m: nm });
    };
    const periodLabel = mode === 'year' ? t('act.yearLabel', { y }) : t('act.monthLabel', { y, m: mo, mname: monthName(mo) });
    const totalValue = inPeriod.reduce((sum, d) => sum + actValue(d, metric), 0);
    const activeDays = inPeriod.filter((d) => numOr0(d.tokens) > 0 || numOr0(d.calls) > 0).length;
    let best = null;
    for (const d of inPeriod) if (!best || actValue(d, metric) > actValue(best, metric)) best = d;
    const seg = (items, value, onChange, aria) => h('div', { className: 'mrr-usage-seg', role: 'group', 'aria-label': aria },
      items.map((it) => h('button', {
        key: it.id, type: 'button', 'data-active': value === it.id ? '1' : '0', 'aria-pressed': value === it.id ? 'true' : 'false',
        title: it.title, onClick: () => onChange(it.id),
      }, it.label)));
    return h('div', { className: 'mrr-act', 'data-mode': mode },
      h('div', { className: 'mrr-act-head' },
        h('h3', { className: 'mrr-ov-h' }, t('act.title')),
        h('div', { className: 'mrr-act-controls' },
          seg([{ id: 'month', label: t('act.month') }, { id: 'year', label: t('act.year') }], mode, setMode, t('act.modeAria')),
          h('span', { className: 'mrr-act-metriclabel' }, t('act.metric')),
          seg([
            { id: 'tokens', label: t('act.metric.tokens') },
            { id: 'cost', label: t('act.metric.cost'), title: t('act.metric.cost.hint') },
            { id: 'calls', label: t('act.metric.calls'), title: t('act.metric.calls.hint') },
          ], metric, setMetric, t('act.metricAria')))),
      h('div', { className: 'mrr-act-nav' },
        h('button', { type: 'button', className: 'mrr-act-arrow', disabled: !canPrev, 'aria-label': mode === 'year' ? t('act.prevYear') : t('act.prevMonth'), onClick: () => move(-1) }, '←'),
        h('b', { className: 'mrr-act-period' }, periodLabel),
        h('button', { type: 'button', className: 'mrr-act-arrow', disabled: !canNext, 'aria-label': mode === 'year' ? t('act.nextYear') : t('act.nextMonth'), onClick: () => move(1) }, '→')),
      h('div', { className: 'mrr-act-legend', 'aria-hidden': true },
        h('span', null, t('act.less')),
        Array.from({ length: ACT_LEVELS + 1 }, (_, i) => h('i', { key: i, className: 'mrr-act-cell', 'data-level': String(i) })),
        h('span', null, t('act.more'))),
      grid,
      h('div', { className: 'mrr-act-foot' },
        activeDays
          ? [h('span', { key: 's' }, t('act.summary', { days: fmtInt(activeDays), total: actFmt(totalValue, metric) })),
            best && actValue(best, metric) > 0 ? h('span', { key: 'b' }, t('act.best', { date: fmtDayShort(best.day), value: actFmt(actValue(best, metric), metric) })) : null]
          : h('span', null, t('act.empty')),
        metric === 'cost' ? h('span', { className: 'mrr-usage-dim' }, t('act.costNote')) : null));
  }

  function UsagePanel({ usage, loading, error, fetchedAt, refreshing, onReload, query, inventory }) {
    const [range, setRange] = useState(() => {
      try {
        const saved = localStorage.getItem(USAGE_RANGE_KEY);
        if (USAGE_RANGES.some((r) => r.id === saved)) return saved;
      } catch { /* 无 localStorage 时用默认 */ }
      return USAGE_DEFAULT_RANGE;
    });
    const changeRange = useCallback((id) => {
      setRange(id);
      try { localStorage.setItem(USAGE_RANGE_KEY, id); } catch { /* noop */ }
    }, []);
    const [toolPick, setToolPick] = useState(() => {
      try { return localStorage.getItem(USAGE_TOOL_KEY) || 'all'; } catch { return 'all'; }
    });
    const changeTool = useCallback((id) => {
      setToolPick(id);
      try { localStorage.setItem(USAGE_TOOL_KEY, id); } catch { /* noop */ }
    }, []);
    const [usageView, setUsageView] = useState(() => {
      try {
        const saved = localStorage.getItem(USAGE_VIEW_KEY);
        if (USAGE_VIEWS.includes(saved)) return saved;
      } catch { /* noop */ }
      return 'overview';
    });
    const changeView = useCallback((id) => {
      setUsageView(id);
      try { localStorage.setItem(USAGE_VIEW_KEY, id); } catch { /* noop */ }
    }, []);

    const head = h('div', { className: 'mrr-usage-head' },
      h('div', null,
        h('h2', { className: 'mrr-usage-title' }, t('usage.title'), h('span', { className: 'mrr-usage-titlebadge' }, t('usage.badge'))),
        h('div', { className: 'mrr-usage-sub' },
          h('span', null, t('usage.fromLogs')),
          fetchedAt ? h('span', null, t('usage.readAt', { when: relTime(new Date(fetchedAt).toISOString()) })) : null,
        ),
      ),
      h('div', { className: 'mrr-usage-actions' },
        h('button', {
          className: 'mrr-usage-linkbtn', onClick: onReload, disabled: !!refreshing,
          title: t('usage.reload.title'),
        }, refreshing ? t('usage.reading') : t('usage.reload')),
      ),
    );

    // 无缓存且首次加载：骨架屏
    if (!usage) {
      if (loading) {
        return h('div', { className: 'mrr-usage' }, head,
          h('div', { className: 'mrr-usage-kpis' }, [1, 2, 3, 4].map((i) => h('div', { className: 'mrr-usage-kpi', key: i },
            h('div', { className: 'mrr-usage-skbar', 'data-w': '3' }),
            h('div', { className: 'mrr-usage-skbar', 'data-w': '2' }),
            h('div', { className: 'mrr-usage-skbar', 'data-w': '1' })))),
          h('div', { className: 'mrr-usage-section' }, h('div', { className: 'mrr-usage-skeleton' },
            h('div', { className: 'mrr-usage-skbar', 'data-w': '1' }),
            h('div', { className: 'mrr-usage-skbar', 'data-w': '2' }),
            h('div', { className: 'mrr-usage-skbar', 'data-w': '1' }))));
      }
      return h('div', { className: 'mrr-usage' }, head,
        h('div', { className: 'mrr-usage-empty' },
          h('b', null, t('usage.unavailable')),
          h('p', null, error ? t('usage.readFailed', { error }) : t('usage.noEndpoint')),
          h('button', { className: 'mrr-refreshbtn', onClick: onReload, disabled: !!refreshing }, t('usage.retryRead'))));
    }

    // 按工具筛选：记住的工具这次没有用量时退回「全部工具」
    const toolsWithData = usageToolsWithData(usage);
    const tool = toolPick !== 'all' && toolsWithData.includes(toolPick) && toolsWithData.length > 1 ? toolPick : 'all';
    const scoped = usageScoped(usage, tool);
    const view = usageRangeView(scoped, range);
    const rootView = usageRangeView(usage, range);
    const rangeLabel = USAGE_RANGES.some((r) => r.id === range) ? t(`range.${range}`) : '';
    const hasData = usageHasData(usage);
    const warnings = Array.isArray(usage.warnings) ? usage.warnings.filter((w) => typeof w === 'string' && w) : [];
    const sessions = (usage.sources && usage.sources.sessions) || {};
    const accountsInfo = (usage.sources && usage.sources.accounts) || null;
    const errorNotice = error
      ? h('div', { className: 'mrr-err' }, t('usage.refreshFailed', { error }))
      : null;
    const toolSources = Array.isArray(usage.sources && usage.sources.tools) ? usage.sources.tools.filter((x) => x && x.id) : [];
    const metaLine = h('details', { className: 'mrr-diagnostics' }, h('summary', null, t('usage.details')), h('div', { className: 'mrr-usage-meta' },
      h('span', null, t('usage.files', { files: fmtInt(sessions.files), parsed: fmtInt(sessions.parsed), events: fmtInt(sessions.events) })),
      typeof sessions.duplicates === 'number' && sessions.duplicates > 0 ? h('span', null, t('usage.duplicates', { n: fmtInt(sessions.duplicates) })) : null,
      toolSources.map((src) => h('span', { key: src.id, 'data-tool': src.id, title: Array.isArray(src.dirs) ? src.dirs.join('\n') : undefined },
        src.detected
          ? t('usage.toolStatus', { tool: toolName(src.id), files: fmtInt(src.files), parsed: fmtInt(src.parsed), events: fmtInt(src.events) })
          : t('usage.toolNotFound', { tool: toolName(src.id) }))),
      usage.generatedAt ? h('span', null, t('usage.hostComputed', { when: relTime(new Date(usage.generatedAt).toISOString()), took: typeof usage.durationMs === 'number' ? t('usage.took', { ms: usage.durationMs }) : '' })) : null,
      accountsInfo && accountsInfo.available ? h('span', null, t('usage.accountsRead')) : null,
    ));
    const warnList = warnings.length
      ? h('div', { className: 'mrr-usage-warns' },
          warnings.slice(0, 4).map((w, i) => h('div', { className: 'mrr-usage-warn', key: i }, hostText(w))))
      : null;

    const emptyState = !hasData
      ? h('div', { className: 'mrr-usage-empty' },
          h('b', null, t('usage.none')),
          h('p', null, t('usage.noneBody')),
          h('button', { className: 'mrr-refreshbtn', onClick: onReload, disabled: !!refreshing }, t('usage.reloadShort')))
      : null;

    const viewSwitch = h('div', { className: 'mrr-usage-seg mrr-usage-viewseg', role: 'group', 'aria-label': t('uv.aria') },
      USAGE_VIEWS.map((id) => h('button', {
        key: id, type: 'button', 'data-view': id,
        'data-active': usageView === id ? '1' : '0', 'aria-pressed': usageView === id ? 'true' : 'false',
        title: t(`uv.${id}.hint`), onClick: () => changeView(id),
      }, t(`uv.${id}`))));
    const viewbar = hasData
      ? h('div', { className: 'mrr-usage-viewbar' },
          viewSwitch,
          h('div', { className: 'mrr-usage-viewbar-r' },
            h(UsageToolSwitch, { tools: toolsWithData, tool, onChange: changeTool }),
            usageView !== 'activity' ? h(UsageRangeSwitch, { range, onChange: changeRange }) : null))
      : null;
    const toolbar = hasData
      ? h('div', { className: 'mrr-usage-toolbar' }, h(UsageRangeSummary, { range, view }))
      : null;

    const modelSection = hasData ? h(UsageModelTable, { key: `${range}|${tool}|${normKey(query)}`, view, query, rangeLabel, inventory }) : null;
    const overview = hasData
      ? h('div', { className: 'mrr-usage-overview' },
          h('div', { className: 'mrr-usage-overview-head' },
            h('h3', null, t('usage.overview')),
            h('div', { className: 'mrr-usage-overview-actions' }, toolbar)),
          h(UsageKpiCards, { usage: scoped }))
      : emptyState;
    const toolRow = hasData && tool === 'all' ? h(UsageToolBars, { view: rootView, rangeLabel, onPick: changeTool }) : null;
    const trendRow = hasData
      ? h('div', { className: 'mrr-usage-grid2' },
          h(UsageTrendChart, { byDay: scoped.byDay }),
          h(UsageProviderBars, { view, rangeLabel }))
      : null;
    let body;
    if (!hasData) body = [emptyState];
    else if (usageView === 'overview') body = [h(UsageOverview, { key: 'ov', scoped, view, range, tool, onPickTool: changeTool })];
    else if (usageView === 'activity') body = [h(UsageActivity, { key: 'act', calendar: scoped.calendar })];
    else body = [overview, toolRow, trendRow, modelSection];
    return h('div', { className: 'mrr-usage', 'data-view': hasData ? usageView : undefined },
      head,
      errorNotice,
      warnList,
      viewbar,
      ...body,
      h(UsageAccounts, { accounts: usage.accounts }),
      metaLine,
    );
  }

  // ---------------------------------------------------------------------------
  // 数据 hooks
  // ---------------------------------------------------------------------------

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.snapshot && parsed.snapshot.version === 1) return parsed;
    } catch { /* 缓存损坏按无缓存处理 */ }
    return null;
  }

  function writeCache(payloadObj) {
    try {
      if (payloadObj && payloadObj.snapshot) {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ snapshot: payloadObj.snapshot, meta: payloadObj.meta, inventory: payloadObj.inventory, at: payloadObj.nowMs }));
      }
    } catch { /* 存不下就算了 */ }
  }

  // ---------------------------------------------------------------------------
  // 本机用量数据流（契约见 .team/API-CONTRACT.md）
  //   - 打开面板：localStorage 缓存先渲染，同时与 snapshot 并行请求 /usage；
  //   - 手动刷新：与榜单刷新并行；
  //   - 面板挂载且 document.visibilityState==='visible' 时每 60s 静默刷新，失败静默保留旧数据。
  // ---------------------------------------------------------------------------

  function normalizeUsagePayload(data) {
    if (!data || typeof data !== 'object') throw new Error(t('usage.errEmpty'));
    if (data.ok === false) throw new Error(hostText(data.error || (Array.isArray(data.warnings) && data.warnings[0])) || t('usage.errFailed'));
    if (!data.totals || typeof data.totals !== 'object' || !data.ranges || typeof data.ranges !== 'object') {
      throw new Error(t('usage.errFormat'));
    }
    return data;
  }

  function fetchUsage() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), USAGE_TIMEOUT_MS);
    return fetch(`${RPC_BASE}/usage`, { method: 'GET', signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then((raw) => {
        clearTimeout(timer);
        let data;
        try { data = JSON.parse(raw); } catch { throw new Error(t('common.notJson')); }
        return normalizeUsagePayload(data);
      })
      .catch((err) => {
        clearTimeout(timer);
        if (err && err.name === 'AbortError') throw new Error(t('usage.errTimeout', { s: Math.round(USAGE_TIMEOUT_MS / 1000) }));
        throw err;
      });
  }

  function readUsageCache() {
    try {
      const raw = localStorage.getItem(USAGE_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const usage = parsed && parsed.usage;
      if (!usage || typeof usage !== 'object') return null;
      if (usage.version != null && usage.version !== 1) return null;
      if (!usage.totals || !usage.ranges) return null;
      return { usage, at: typeof parsed.at === 'number' ? parsed.at : null };
    } catch { /* 缓存损坏按无缓存处理 */ }
    return null;
  }

  function writeUsageCache(usage) {
    try {
      localStorage.setItem(USAGE_CACHE_KEY, JSON.stringify({ usage, at: Date.now() }));
    } catch { /* 容量不足就算了，下次仍可直接拉 RPC */ }
  }

  function useUsageData() {
    const cachedRef = useRef(undefined);
    if (cachedRef.current === undefined) cachedRef.current = readUsageCache();
    const initial = cachedRef.current;
    const [usage, setUsage] = useState(initial ? initial.usage : null);
    const [fetchedAt, setFetchedAt] = useState(initial ? initial.at : null);
    const [loading, setLoading] = useState(!initial);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);
    const mountedRef = useRef(true);
    const inflightRef = useRef(false);

    useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);

    const load = useCallback((opts) => {
      const silent = !!(opts && opts.silent);
      if (inflightRef.current) return;
      inflightRef.current = true;
      if (!silent && mountedRef.current) setRefreshing(true);
      fetchUsage()
        .then((data) => {
          if (!mountedRef.current) return;
          setUsage(data);
          setFetchedAt(Date.now());
          setError(null);
          setLoading(false);
          writeUsageCache(data);
        })
        .catch((err) => {
          if (!mountedRef.current) return;
          setLoading(false);
          // 静默刷新失败不打扰用户，保留旧数据
          if (!silent) setError(String((err && err.message) || err));
        })
        .finally(() => {
          inflightRef.current = false;
          if (!silent && mountedRef.current) setRefreshing(false);
        });
    }, []);

    useEffect(() => {
      load({ silent: false });
      const tick = () => {
        try {
          if (typeof document !== 'undefined' && document.visibilityState && document.visibilityState !== 'visible') return;
        } catch { /* noop */ }
        load({ silent: true });
      };
      const timer = setInterval(tick, USAGE_POLL_MS);
      let onVisibility = null;
      try {
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          onVisibility = () => {
            try { if (document.visibilityState === 'visible') load({ silent: true }); } catch { /* noop */ }
          };
          document.addEventListener('visibilitychange', onVisibility);
        }
      } catch { /* noop */ }
      return () => {
        clearInterval(timer);
        try {
          if (onVisibility && typeof document.removeEventListener === 'function') document.removeEventListener('visibilitychange', onVisibility);
        } catch { /* noop */ }
      };
    }, [load]);

    return { usage, fetchedAt, loading, refreshing, error, reload: load };
  }

  // ---------------------------------------------------------------------------
  // 明细抽屉（designer 阶段 B 会统一重构视觉；这里提供稳定的 onRowOpen 契约与基础可达性）
  //   onRowOpen({ source, row, ... }) —— source: arena | aa | week | month | share | livebench
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // 明细抽屉（designer 阶段 B 重构）：MRR_DRAWER_V2
  //   - 入参契约保持 onRowOpen({ source, row, extra }) 不变：source: arena | aa | week | month | share | livebench
  //   - 内容分组：综评 / 价格与规格 / AA 基准分项 / LiveBench 能力分项 / 我的用量 / 外部数据源
  //   - 数据全部来自已加载的 snapshot + usage 缓存，不发新请求
  //   - 可访问性：role=dialog + aria-modal、Esc/遮罩关闭、focus trap、关闭后焦点还原
  // ---------------------------------------------------------------------------

  const AA_BENCHMARK_DEFS = [
    ['gdpval', 'GDPval', 'raw'],
    ['terminalBench', 'Terminal-Bench 4.0', 'pct'],
    ['frontierCode', 'FrontierCode', 'pct'],
    ['livecodebench', 'LiveCodeBench', 'pct'],
    ['aime25', 'AIME 2025', 'pct'],
    ['hle', 'Humanity’s Last Exam', 'pct'],
    ['gpqa', 'GPQA Diamond', 'pct'],
  ];

  const DETAIL_LINKS = [
    { label: 'Artificial Analysis', href: 'https://artificialanalysis.ai/models' },
    { label: 'OpenRouter', href: 'https://openrouter.ai/rankings' },
    { label: 'LMArena', href: 'https://lmarena.ai/' },
    { label: 'LiveBench', href: 'https://livebench.ai/' },
  ];

  function detailNormBase(name) {
    return normKey(String(name || '').replace(/\s*\([^)]*\)\s*$/, ''));
  }

  function detailMatchAa(snapshot, seed) {
    const list = snapshot && snapshot.aa && Array.isArray(snapshot.aa.models) ? snapshot.aa.models : [];
    const base = detailNormBase(seed);
    if (!list.length || !base) return null;
    return list.find((m) => {
      const mb = detailNormBase(m.name || m.slug);
      return mb === base || (mb && base.startsWith(mb)) || (base && mb.startsWith(base));
    }) || null;
  }

  function detailMatchArena(snapshot, seed) {
    const rows = snapshot && snapshot.arena && Array.isArray(snapshot.arena.rows) ? snapshot.arena.rows : [];
    const base = detailNormBase(seed);
    if (!base) return null;
    return rows.find((r) => detailNormBase(r.model) === base) || null;
  }

  function detailMatchLivebench(snapshot, seed) {
    const lb = snapshot && snapshot.livebench;
    const rows = lb && Array.isArray(lb.rows) ? lb.rows : [];
    const base = detailNormBase(seed);
    if (!base) return null;
    return rows.find((r) => detailNormBase(r.display || r.model) === base) || null;
  }

  function detailMatchUsage(usagePayload, seed) {
    const ranges = usagePayload && usagePayload.ranges;
    const range = (ranges && ranges.d30) || (ranges && ranges.d7) || null;
    const list = range && Array.isArray(range.byModel) ? range.byModel : [];
    const base = detailNormBase(seed);
    const raw = normKey(seed);
    if (!list.length) return null;
    return list.find((m) => (base && detailNormBase(m.display || m.model) === base) || (raw && normKey(m.model) === raw)) || null;
  }

  function detailScoreToPct(value, mode) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    if (mode === 'raw') return Math.max(2, Math.min(100, Math.round((value / 2200) * 100)));
    return Math.max(2, Math.min(100, Math.round(value * 100)));
  }

  function buildRowDetail(detail, ctx) {
    if (!detail || !detail.row) return null;
    const row = detail.row;
    const source = detail.source;
    const snapshot = (ctx && ctx.snapshot) || null;
    const usagePayload = (ctx && ctx.usage) || null;
    const seed = source === 'arena' ? row.model
      : source === 'livebench' ? (row.display || row.model)
        : source === 'aa' ? (row.name || row.slug)
          : source === 'share' ? row.author
            : row.model;
    const aa = source === 'aa' ? row : detailMatchAa(snapshot, seed);
    const arena = source === 'arena' ? row : detailMatchArena(snapshot, seed);
    const lbRow = source === 'livebench' ? row : detailMatchLivebench(snapshot, seed);
    const usageRow = detailMatchUsage(usagePayload, seed);
    const lbData = detail.livebench || (snapshot && snapshot.livebench) || null;
    const local = row.local || (aa && aa.local) || (lbRow && lbRow.local) || null;
    const org = (aa && aa.provider) || (arena && (arena.orgDisplay || arena.orgKey)) || (lbRow && lbRow.local && lbRow.local.providerDisplay) || (source === 'share' ? row.authorKey : '') || '—';

    const title = source === 'arena' ? row.model
      : source === 'livebench' ? (row.display || row.model)
        : source === 'aa' ? (row.name || row.slug)
          : source === 'share' ? row.author
            : row.model;
    const subtitleBits = [h('span', { key: 'org', className: 'mrr-drawer-org' }, org)];
    if (local) subtitleBits.push(h(Badge, { key: 'local', kind: 'local', title: t('common.localProvider', { provider: local.provider || '' }) }, t('drawer.connected', { provider: local.providerDisplay || local.provider || '' })));
    if (aa && aa.openWeights) subtitleBits.push(h(Badge, { key: 'open', kind: 'open' }, t('aa.openWeights')));

    const sections = [];

    /* ---- 综评 ---- */
    const kv = [];
    if (arena) kv.push({ label: t('drawer.arenaScore'), value: arena.rating != null ? arena.rating.toFixed(1) : '—', sub: arena.rank != null ? '#' + arena.rank : null });
    if (aa && aa.intelligence != null) kv.push({ label: t('aa.intel'), value: aa.intelligence.toFixed(1), sub: (aa.rank != null ? '#' + aa.rank : '') + (aa.intelligenceEstimated ? t('drawer.est') : '') || null });
    if (lbRow && lbRow.overall != null) kv.push({ label: t('drawer.lbOverall'), value: lbRow.overall.toFixed(2), sub: lbRow.rank != null ? '#' + lbRow.rank : (lbData && lbData.generation === 'v1' ? t('drawer.v1') : null) });
    if (aa && aa.price && aa.price.blended31 != null) kv.push({ label: t('drawer.price31'), value: fmtPrice(aa.price.blended31), sub: null });
    if (source === 'week' || source === 'month') {
      kv.push({ label: 'tokens', value: (row.tokens && row.tokens.label) || '—', sub: source === 'week' ? t('drawer.thisWeek') : t('drawer.last30') });
      if (row.change) kv.push({ label: t('or.change'), value: row.change.kind === 'new' ? 'NEW' : `${row.change.kind === 'up' ? '▲' : '▼'} ${row.change.pct != null ? row.change.pct + '%' : ''}`, sub: t('drawer.vsPrev') });
    }
    if (source === 'share') {
      kv.push({ label: t('drawer.reqShare'), value: row.share || '—', sub: row.orgMatched ? t('drawer.connectedVendor') : null });
      kv.push({ label: t('common.rank'), value: row.rank != null ? '#' + row.rank : '—', sub: null });
    }
    if (kv.length) sections.push({ label: t('drawer.summary'), kind: 'kv', items: kv });

    /* ---- 价格与规格 ---- */
    if (aa) {
      const price = aa.price || {};
      const speed = aa.speed || {};
      const rows = [];
      if (price.input != null || price.output != null) rows.push({ label: t('drawer.io'), value: t('drawer.ioValue', { input: fmtPrice(price.input), output: fmtPrice(price.output) }) });
      if (price.cacheHit != null) rows.push({ label: t('drawer.cacheHit'), value: `${fmtPrice(price.cacheHit)} / 1M` });
      if (price.blended31 != null) rows.push({ label: t('drawer.blended'), value: `${fmtPrice(price.blended31)} / 1M` });
      if (aa.contextTokens != null) rows.push({ label: t('drawer.ctxWindow'), value: fmtCtx(aa.contextTokens) + ' tokens' });
      if (speed.tokensPerSec != null) rows.push({ label: t('drawer.outSpeed'), value: `${fmtSpeed(speed.tokensPerSec)}${fmtTtft(speed.ttftMs) ? ' · ' + fmtTtft(speed.ttftMs) : ''}` });
      if (aa.costPerTask != null) rows.push({ label: t('drawer.taskCost'), value: fmtCost(aa.costPerTask) });
      if (aa.modalities) rows.push({ label: t('drawer.modalities'), value: aa.modalities.image ? t('drawer.textImage') : t('drawer.text') });
      if (aa.releasedOn) rows.push({ label: t('drawer.released'), value: String(aa.releasedOn) });
      if (rows.length) sections.push({ label: t('drawer.specs'), kind: 'kvrows', items: rows });
    }

    /* ---- AA 基准分项 ---- */
    if (aa && aa.benchmarks) {
      const items = [];
      for (const [key, name, mode] of AA_BENCHMARK_DEFS) {
        const v = aa.benchmarks[key];
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const pct = detailScoreToPct(v, mode);
        items.push({ name, pct: pct || 2, text: mode === 'raw' ? t('drawer.points', { v: Math.round(v) }) : `${Math.round(v * 100)}%` });
      }
      if (items.length) sections.push({ label: t('drawer.aaBench'), kind: 'bench', items, note: t('drawer.aaBenchNote') });
    }

    /* ---- LiveBench 能力分项 ---- */
    if (lbRow && lbData) {
      const categories = Array.isArray(lbData.categories) ? lbData.categories.filter((c) => c && c.key) : [];
      const scores = lbRow.scores || {};
      const items = [];
      let wsum = 0;
      let sum = 0;
      for (const cat of categories) {
        const v = typeof scores[cat.key] === 'number' ? scores[cat.key] : null;
        const w = cat.weight != null ? cat.weight : 1;
        wsum += w;
        if (v != null) sum += v * w;
        items.push({
          name: cat.name || cat.key,
          weight: cat.weight != null ? cat.weight : null,
          pct: v != null ? Math.max(2, Math.min(100, Math.round(v))) : 2,
          text: v != null ? v.toFixed(1) : '—',
        });
      }
      const weighted = wsum > 0 && lbRow.overall != null ? lbRow.overall.toFixed(2) : (wsum > 0 ? (sum / wsum).toFixed(2) : '—');
      sections.push({
        label: t('drawer.lbCats', { release: (lbData.release || lbData.releaseId || '').toString(), v1: lbData.generation === 'v1' ? ' · v1' : '' }),
        kind: 'bench',
        items,
        rows: [{ label: t('drawer.lbWeighted'), value: `${weighted}${lbRow.rank != null ? t('drawer.rankSuffix', { n: lbRow.rank }) : ''}` }],
        note: t('drawer.lbNote'),
      });
    }

    /* ---- 我的用量 ---- */
    if (usageRow) {
      sections.push({
        label: t('drawer.myUsage'),
        kind: 'usage',
        data: {
          tokens: usageRow.totalTokens,
          calls: usageRow.calls,
          share: usageRow.share,
          cost: usageRow.estimatedCostUsd,
          rank: usageRow.localRank,
          weekly: usageRow.globalWeekly,
        },
      });
    }

    sections.push({ label: t('drawer.sources'), kind: 'links', items: DETAIL_LINKS });

    return {
      title,
      subtitleBits,
      sections,
      sourceLabel: source,
      ariaLabel: t('drawer.aria', { title }),
    };
  }

  function useDrawerPresence(detail) {
    const [retained, setRetained] = useState(detail);
    const maskRef = useRef(null);
    const panelRef = useRef(null);
    const frameRef = useRef(null);
    const open = !!detail;
    // Retain the last open row synchronously, including an open/close in consecutive frames.
    if (detail && detail !== retained) setRetained(detail);
    const useMotionEffect = typeof window !== 'undefined' && window.document ? React.useLayoutEffect : useEffect;
    useMotionEffect(() => {
      const mask = maskRef.current;
      const panel = panelRef.current;
      if (!mask || !panel) return undefined;
      let disposed = false;
      let completed = false;
      let deadline;
      let animations = [];
      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      const finish = () => {
        if (disposed || completed) return;
        completed = true;
        clearTimeout(deadline);
        if (!open) { frameRef.current = null; setRetained(null); }
      };
      const settle = () => {
        finish();
        animations.forEach((animation) => animation.cancel());
      };
      const onPreference = () => { if (media.matches) settle(); };
      media.addEventListener('change', onPreference);
      const style = getComputedStyle(mask);
      const rawDuration = style.getPropertyValue(open ? '--mrr-motion-normal' : '--mrr-motion-exit').trim();
      const duration = parseFloat(rawDuration) * (rawDuration.endsWith('ms') ? 1 : 1000);
      if (media.matches || !mask.animate || !panel.animate || !duration) finish();
      else {
        const previous = frameRef.current;
        const options = { duration, easing: style.getPropertyValue('--mrr-motion-ease').trim(), fill: 'both' };
        animations = [
          mask.animate([previous ? previous.mask : { opacity: open ? 0 : 1 }, { opacity: open ? 1 : 0 }], options),
          panel.animate([previous ? previous.panel : { opacity: open ? .6 : 1, transform: open ? 'translateX(20px)' : 'translateX(0)' },
            { opacity: open ? 1 : .6, transform: open ? 'translateX(0)' : 'translateX(20px)' }], options),
        ];
        // Embedded renderers can suspend the animation timeline while their tab is hidden.
        if (!open) deadline = setTimeout(finish, duration + 80);
        Promise.all(animations.map((animation) => animation.finished)).then(finish, finish);
      }
      return () => {
        disposed = true;
        clearTimeout(deadline);
        media.removeEventListener('change', onPreference);
        // Sample before cancel: direction changes start from the actual on-screen frame.
        if (open || !completed) {
          const maskStyle = getComputedStyle(mask);
          const panelStyle = getComputedStyle(panel);
          frameRef.current = { mask: { opacity: maskStyle.opacity }, panel: { opacity: panelStyle.opacity, transform: panelStyle.transform } };
        }
        animations.forEach((animation) => animation.cancel());
      };
    }, [open]);
    return { visibleDetail: detail || retained, maskRef, panelRef, open };
  }

  function RowDetailDrawer({ detail, onClose, snapshot, usage }) {
    const { visibleDetail, maskRef, panelRef, open } = useDrawerPresence(detail);
    const closeRef = useRef(null);
    const restoreRef = useRef(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const dismiss = () => { if (open) onCloseRef.current(); };

    useEffect(() => {
      if (!open) return undefined;
      try { restoreRef.current = document.activeElement; } catch { restoreRef.current = null; }
      const timer = setTimeout(() => {
        const btn = closeRef.current;
        if (btn && btn.focus) { try { btn.focus({ preventScroll: true }); } catch { /* noop */ } }
      }, 0);
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCloseRef.current(); return; }
        if (e.key !== 'Tab') return;
        const panel = panelRef.current;
        if (!panel) return;
        let nodes;
        try {
          nodes = panel.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), input, select, textarea');
        } catch { return; }
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && (active === first || active === panel)) { e.preventDefault(); try { last.focus(); } catch { /* noop */ } }
        else if (!e.shiftKey && active === last) { e.preventDefault(); try { first.focus(); } catch { /* noop */ } }
      };
      try { document.addEventListener('keydown', onKey, true); } catch { /* noop */ }
      return () => {
        clearTimeout(timer);
        try { document.removeEventListener('keydown', onKey, true); } catch { /* noop */ }
        const prev = restoreRef.current;
        const panel = panelRef.current;
        // Do not steal focus if the caller already moved it (for example to another tab).
        if (prev && prev.isConnected && prev.focus && (!panel || panel.contains(document.activeElement) || document.activeElement === document.body)) {
          try { prev.focus({ preventScroll: true }); } catch { /* noop */ }
        }
      };
    }, [open]);

    const info = buildRowDetail(visibleDetail, { snapshot, usage });
    if (!info) return null;

    const renderSectionBody = (sec) => {
      if (sec.kind === 'kv') {
        return h('div', { className: 'mrr-kvgrid' }, sec.items.map((it, j) => h('div', { className: 'mrr-kv', key: j },
          h('span', { className: 'mrr-kv-label' }, it.label),
          h('span', { className: 'mrr-kv-value' }, it.value, it.sub ? h('small', null, it.sub) : null))));
      }
      if (sec.kind === 'kvrows') {
        return h('div', null, sec.items.map((it, j) => h('div', { className: 'mrr-kvrow', key: j },
          h('span', null, it.label), h('b', null, it.value))));
      }
      if (sec.kind === 'bench') {
        return h('div', null,
          (sec.rows || []).map((it, j) => h('div', { className: 'mrr-kvrow', key: 'r' + j }, h('span', null, it.label), h('b', null, it.value))),
          sec.items.map((it, j) => h('div', { className: 'mrr-bench', key: j, title: it.weight != null ? t('drawer.weight', { name: it.name, w: it.weight }) : it.name },
            h('span', { className: 'mrr-bench-name' }, it.name, it.weight != null ? h('span', { className: 'mrr-bench-w' }, '×' + it.weight) : null),
            h('span', { className: 'mrr-bench-track', 'data-quiet': it.pct < 50 ? '1' : '0' }, h('i', { style: { width: it.pct + '%' } })),
            h('span', { className: 'mrr-bench-val' }, it.text))),
          sec.note ? h('div', { className: 'mrr-usagebox-sub', style: { marginTop: '6px' } }, sec.note) : null);
      }
      if (sec.kind === 'usage') {
        const u = sec.data || {};
        return h('div', { className: 'mrr-usagebox' },
          h('div', { className: 'mrr-usagebox-top' },
            h('b', null, fmtTokens(u.tokens), h('small', { className: 'mrr-usagebox-unit' }, 'tokens')),
            h('span', { className: 'mrr-usagebox-sub' }, t('drawer.usageSub', { share: typeof u.share === 'number' ? fmtPct(u.share) : '—', cost: fmtCost(u.cost) }))),
          h('div', { className: 'mrr-usagebox-sub' },
            h('span', null, t('common.calls', { n: fmtInt(u.calls) })),
            u.rank != null ? h('span', null, t('drawer.localRank', { n: u.rank })) : null,
            u.weekly && u.weekly.rank != null ? h('span', null, t('drawer.orWeekly', { n: u.weekly.rank, tokens: u.weekly.tokensLabel ? ' · ' + u.weekly.tokensLabel : '' })) : null));
      }
      if (sec.kind === 'links') {
        return h('div', { className: 'mrr-usagebox-sub' }, sec.items.map((it, j) => h('a', {
          key: j, className: 'mrr-drawer-link', href: it.href, target: '_blank', rel: 'noopener noreferrer',
        }, it.label, ' ↗')));
      }
      return null;
    };

    return h('div', { className: 'mrr-drawer-mask', role: 'presentation', ref: maskRef,
      'data-state': open ? 'open' : 'closing', inert: open ? undefined : '', 'aria-hidden': open ? undefined : true, onClick: dismiss },
      h('aside', {
        className: 'mrr-drawer', role: 'dialog', 'aria-modal': open ? 'true' : undefined, 'aria-label': info.ariaLabel,
        ref: panelRef, tabIndex: -1, onClick: (e) => e.stopPropagation(),
      },
        h('div', { className: 'mrr-drawer-head' },
          h('div', { className: 'mrr-drawer-head-main' },
            h('h2', { className: 'mrr-drawer-title' }, info.title),
            h('div', { className: 'mrr-drawer-sub' }, info.subtitleBits)),
          h('button', {
            type: 'button', className: 'mrr-drawer-close', ref: closeRef, onClick: dismiss,
            'aria-label': t('drawer.close'), title: t('drawer.close.title'),
          }, '×')),
        h('div', { className: 'mrr-drawer-body' },
          info.sections.map((sec, i) => h('section', { className: 'mrr-drawer-sec', key: i },
            h('h3', { className: 'mrr-drawer-label' }, sec.label),
            renderSectionBody(sec)))),
        h('div', { className: 'mrr-drawer-foot' }, t('drawer.foot')),
      ));
  }

  /**
   * 面板级错误边界（P1-06）：任何一段数据/渲染异常只降级当前区域，不白屏整面板。
   * 注意：这是浏览器渲染边界；SSR/validate-client 里靠各表格的 Array.isArray 防御兜底。
   */
  class PanelBoundary extends React.Component {
    constructor(props) {
      super(props);
      this.state = { error: null };
    }
    static getDerivedStateFromError(error) {
      return { error };
    }
    render() {
      if (this.state.error) {
        const message = String((this.state.error && this.state.error.message) || this.state.error || t('common.unknownError'));
        return h('div', { className: 'mrr-card', role: 'alert' },
          h('div', { className: 'mrr-empty' },
            h('h2', null, this.props.title || t('boundary.title')),
            h('p', null, message),
            h('p', null, t('boundary.body')),
            h('button', { type: 'button', className: 'mrr-refreshbtn', onClick: () => this.setState({ error: null }) }, t('common.retry'))));
      }
      return this.props.children;
    }
  }

  // P1-05：手动刷新结果 → 提示映射抽成纯函数（throttled/busy/ok:false/ok:true 四态），便于离线断言
  function refreshFeedback(result) {
    if (!result || typeof result !== 'object') return { type: 'unknown', message: null };
    if (result.reason === 'throttled') return { type: 'throttled', message: t('refresh.throttled') };
    if (result.reason === 'force-limited') return { type: 'force-limited', message: t('refresh.forceLimited') };
    if (result.reason === 'busy') return { type: 'busy', message: t('refresh.busy') };
    if (result.ok === false) return { type: 'error', message: t('refresh.failed', { error: result.error || t('common.unknownError') }) };
    if (result.ok === true) return { type: 'ok', message: null };
    return { type: 'unknown', message: null };
  }

  function Panel(props) {
    // 订阅界面语言：宿主切换语言后整面板重渲染（文案由 t() 现读）
    useLang();
    const cachedRef = useRef(undefined);
    if (cachedRef.current === undefined) cachedRef.current = readCache();
    const cached = cachedRef.current;
    const [payload, setPayload] = useState(cached);
    const [refreshNote, setRefreshNote] = useState('');
    const feedbackTimer = useRef(null);
    useEffect(() => () => clearTimeout(feedbackTimer.current), []);
    // 普通提示 4.2s 后淡出；「上一次刷新还在进行中」保持到宿主刷新完成为止。
    const showRefreshNote = useCallback((message, sticky) => {
      clearTimeout(feedbackTimer.current);
      feedbackTimer.current = null;
      setRefreshNote(message || '');
      if (message && !sticky) feedbackTimer.current = setTimeout(() => setRefreshNote(''), 4200);
    }, []);
    const [meta, setMeta] = useState(cached ? cached.meta : null);
    const [inventory, setInventory] = useState(cached ? cached.inventory : null);
    const [loading, setLoading] = useState(!cached);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);
    const [tab, setTab] = useState(() => {
      try { const saved = localStorage.getItem(TAB_KEY); return TABS.some((tabDef) => tabDef.id === saved) ? saved : 'arena'; } catch { return 'arena'; }
    });
    const [query, setQuery] = useState('');
    const [localInput, setLocalQuery] = useState('');
    const localQuery = React.useDeferredValue(localInput);
    const browseState = useRef({ page: 0, cards: new Map() });
    const [onlyLocal, setOnlyLocal] = useState(false);
    const [detail, setDetail] = useState(null);
    const mountedRef = useRef(true);
    // 快照同步状态：同一时刻最多一个 GET、一个 POST；generation 递增即作废之前发出的请求。
    const snapshotSyncRef = useRef({ get: null, post: false, generation: 0,
      meta: cached ? cached.meta : null, hasSnapshot: !!cached, busy: false, fastSince: null, schedule: null });
    // 用量与榜单并行拉取：打开面板即同时发起，互不阻塞（缓存优先，见 useUsageData）
    const usageState = useUsageData();
    const reloadUsage = usageState.reload;

    useEffect(() => {
      mountedRef.current = true;
      return () => { mountedRef.current = false; snapshotSyncRef.current.generation++; };
    }, []);

    const applyPayload = useCallback((p) => {
      if (!mountedRef.current || !p || !p.snapshot) return;
      snapshotSyncRef.current.meta = p.meta || null;
      snapshotSyncRef.current.hasSnapshot = true;
      setPayload(p);
      setMeta(p.meta || null);
      setInventory(p.inventory || null);
      writeCache(p);
    }, []);

    // 跟踪宿主快照：宿主正在刷新（或仍是内置快照）时 5s 一查，最多 2 分钟，其余 60s；
    // 页面隐藏时不轮询，回到可见时补查一次；上一个 GET 未结束前不发下一个。
    useEffect(() => {
      const sync = snapshotSyncRef.current;
      let disposed = false;
      let timer = null;
      const visible = () => typeof document === 'undefined' || !document.visibilityState || document.visibilityState === 'visible';
      const pollDelay = () => {
        const tracking = sync.busy || (sync.meta && (sync.meta.refreshing || sync.meta.bundled));
        if (!tracking) sync.fastSince = null;
        else if (sync.fastSince === null) sync.fastSince = Date.now();
        return tracking && Date.now() - sync.fastSince < 120000 ? 5000 : 60000;
      };
      const schedule = () => {
        if (disposed) return;
        clearTimeout(timer);
        timer = setTimeout(tick, pollDelay());
      };
      const load = () => {
        if (sync.get) return sync.get;
        const generation = sync.generation;
        const current = () => !disposed && mountedRef.current && generation === sync.generation;
        const request = rpcGet('snapshot')
          .then((p) => {
            if (!current()) return;
            applyPayload(p);
            setLoading(false);
            if (sync.busy && p && p.snapshot && !(p.meta && p.meta.refreshing)) {
              sync.busy = false;
              showRefreshNote(t('refresh.updated'));
            }
          })
          .catch((err) => {
            if (!current()) return;
            setLoading(false);
            // 后台失败保留上一份可用快照与提示，不打断用户。
            if (!sync.hasSnapshot) setError(String((err && err.message) || err));
          })
          .finally(() => { if (sync.get === request) sync.get = null; });
        sync.get = request;
        return request;
      };
      function tick() {
        timer = null;
        if (disposed) return;
        if (!visible() || sync.post) { schedule(); return; }
        // 递归调度：本次请求结束后才开始计下一次间隔。
        load().finally(schedule);
      }
      const onVisibility = () => { if (visible()) { clearTimeout(timer); tick(); } };
      sync.schedule = schedule;
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
      tick();
      return () => {
        disposed = true;
        clearTimeout(timer);
        // 作废的 GET 不能被下一次挂载复用（StrictMode 会卸载后立即重挂）。
        sync.get = null;
        if (sync.schedule === schedule) sync.schedule = null;
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      };
    }, [applyPayload, showRefreshNote]);

    const onRefresh = useCallback(async () => {
      const sync = snapshotSyncRef.current;
      if (!mountedRef.current || sync.post) return;
      sync.post = true;
      // 手动刷新作废它之前发出的所有 GET（包括首次加载），旧响应不能覆盖新结果。
      const generation = ++sync.generation;
      const current = () => mountedRef.current && generation === sync.generation;
      showRefreshNote('');
      setRefreshing(true);
      setError(null);
      // 手动刷新：榜单与用量两者都刷（互不阻塞）
      reloadUsage({ silent: false });
      try {
        // P1-03：host 最坏抓取 ~93s（4 源并行 + 重试），客户端超时放宽到 120s 避免「实际成功却报失败」
        const result = await rpcPost('refresh', {}, 120000);
        if (!current()) return;
        // P1-05：先判执行结果（throttled/busy/失败），再应用可能附带的旧快照——
        // host 的 refresh 响应总带 snapshot，旧顺序会让下面的分支永远不执行。
        const feedback = refreshFeedback(result);
        sync.busy = feedback.type === 'busy';
        if (sync.busy) sync.fastSince = Date.now();
        if (feedback.type === 'error') setError(feedback.message);
        else showRefreshNote(feedback.message || (feedback.type === 'ok' ? t('refresh.updated') : ''), sync.busy);
        if (result && result.snapshot) applyPayload(result.snapshot);
        // 即使响应没带快照，这次 POST 也已取代首次 GET，不能停在加载态。
        setLoading(false);
      } catch (err) {
        if (current()) {
          setLoading(false);
          setError(t('refresh.requestFailed', { error: String((err && err.message) || err) }));
        }
      } finally {
        sync.post = false;
        if (current()) { setRefreshing(false); if (sync.schedule) sync.schedule(); }
      }
    }, [applyPayload, reloadUsage, showRefreshNote]);

    const changeTab = useCallback((id) => {
      setTab(id);
      setDetail(null); // 切 tab 关闭明细抽屉
      try { localStorage.setItem(TAB_KEY, id); } catch { /* noop */ }
    }, []);

    // 明细抽屉稳定接口（designer 阶段 B 的抽屉直接复用；source: arena|aa|week|month|share|livebench）
    const openRowDetail = useCallback((nextDetail) => { setDetail(nextDetail); }, []);
    const closeRowDetail = useCallback(() => { setDetail(null); }, []);
    // tab 键盘导航：←/→ 循环、Home/End；roving tabindex
    const tabKeyHandler = useCallback((e) => {
      const ids = TABS.map((tabDef) => tabDef.id);
      const cur = ids.indexOf(tab);
      let next = -1;
      if (e.key === 'ArrowRight') next = (cur + 1) % ids.length;
      else if (e.key === 'ArrowLeft') next = (cur - 1 + ids.length) % ids.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = ids.length - 1;
      if (next < 0) return;
      e.preventDefault();
      changeTab(ids[next]);
      const el = document.getElementById('mrr-tab-' + ids[next]);
      if (el && el.focus) el.focus();
    }, [tab, changeTab]);

    const snapshot = payload && payload.snapshot;
    const arena = (snapshot && snapshot.arena) || null;
    const aa = (snapshot && snapshot.aa) || null;
    const livebench = (snapshot && snapshot.livebench) || null;
    const usage = (snapshot && snapshot.usage) || null;
    const staleBadge = (section) => section && section.stale ? h(Badge, { kind: 'stale', title: t('src.staleBadge.title') }, t('src.staleBadge')) : null;
    // P1-13：宿主最近一次抓取/写盘失败要可见（SourceStatusBar 只覆盖单源状态，这里补全局 banner）
    const metaError = meta && (meta.lastError || meta.lastWriteError) ? (meta.lastError || meta.lastWriteError) : null;
    const metaErrorText = meta && meta.lastError
      ? t('panel.metaError', { message: hostText(meta.lastError.message) || t('common.unknownError') })
      : (meta && meta.lastWriteError ? t('panel.writeError', { message: hostText(meta.lastWriteError.message) || t('common.unknownError') }) : '');

    let body = null;
    if (!snapshot && tab !== 'local') {
      body = loading
        ? h('div', { className: 'mrr-card' }, h('div', { className: 'mrr-loading' }, t('panel.loading')))
        : h('div', { className: 'mrr-card' },
            h('div', { className: 'mrr-empty' },
              h('h2', null, t('panel.noData')),
              h('p', null, error ? t('panel.loadFailed', { error }) : t('panel.firstSync')),
              h('button', { className: 'mrr-refreshbtn', onClick: onRefresh, disabled: refreshing },
                refreshing ? h('i', { className: 'mrr-spin' }) : null, refreshing ? t('head.refreshing') : t('panel.fetchNow'))),
          );
    } else {
      const showFilters = tab === 'arena' || tab === 'aa' || tab === 'livebench' || tab === 'week' || tab === 'month' || tab === 'share' || tab === 'local';
      const isLocalTab = tab === 'local';
      const tokenHeader = tab === 'week' ? t('or.weekTokens') : t('or.monthTokens');
      body = h('div', { key: tab, id: 'mrr-panel-' + tab, className: 'mrr-tabpanel', role: 'tabpanel', 'aria-labelledby': 'mrr-tab-' + tab },
        error ? h('div', { className: 'mrr-err', role: 'status', 'aria-live': 'polite' }, error) : null,
        metaErrorText ? h('div', { className: 'mrr-err', role: 'status', 'aria-live': 'polite', title: metaError && metaError.at ? t('panel.recordedAt', { at: metaError.at }) : undefined }, metaErrorText) : null,
        showFilters && !isLocalTab
          ? h('div', { className: 'mrr-filters' },
              h(SearchBox, { value: query, onChange: setQuery }),
              h('button', { className: 'mrr-chip', 'data-active': onlyLocal ? '1' : '0', 'aria-pressed': onlyLocal, onClick: () => setOnlyLocal((v) => !v), title: t('panel.onlyLocal.title') },
                t('panel.onlyLocal')),
            )
          : null,
        tab === 'arena' ? h('div', null,
          h(SourceStatusBar, { sourceId: 'arena', snapshot, meta }),
          staleBadge(arena),
          h(ArenaTable, { arena, query, onlyLocal, onRowOpen: openRowDetail })) : null,
        tab === 'aa' ? h('div', null,
          h(SourceStatusBar, { sourceId: 'aa', snapshot, meta }),
          staleBadge(aa),
          h(AaTable, { models: aa && aa.models, query, onlyLocal, onRowOpen: openRowDetail })) : null,
        tab === 'livebench' ? h(LivebenchSection, {
          livebench, query, onlyLocal, snapshot, meta, onRowOpen: openRowDetail,
        }) : null,
        tab === 'week' ? h('div', null,
          h(SourceStatusBar, { sourceId: 'usage', snapshot, meta }),
          staleBadge(usage),
          h(UsageTable, { rows: usage && usage.weekly, query, onlyLocal, tokensHeader: tokenHeader, source: 'week', onRowOpen: openRowDetail })) : null,
        tab === 'month' ? h('div', null,
          h(SourceStatusBar, { sourceId: 'usage', snapshot, meta }),
          staleBadge(usage),
          h(UsageTable, { rows: usage && usage.month, query, onlyLocal, tokensHeader: tokenHeader, source: 'month', onRowOpen: openRowDetail })) : null,
        tab === 'share' ? h('div', null,
          h(SourceStatusBar, { sourceId: 'usage', snapshot, meta }),
          staleBadge(usage),
          h(ShareList, { rows: usage && usage.marketShare, query, onlyLocal, onRowOpen: openRowDetail })) : null,
        tab === 'local' ? h('div', { className: 'mrr-usage' },
          h('div', { className: 'mrr-filters' }, h(SearchBox, { value: localInput, onChange: setLocalQuery, placeholder: t('search.local') })),
          h(UsageConnections, { key: normKey(localQuery), browse: browseState.current, inventory, usage: usageState.usage, query: localQuery, snapshot }),
          h(UsagePanel, { ...usageState, inventory, onReload: () => reloadUsage({ silent: false }), query: localQuery })) : null,
        h('div', { className: 'mrr-footer' },
          h('span', null, t('panel.footCounts', { arena: arena && arena.rows ? arena.rows.length : 0, aa: aa && aa.models ? aa.models.length : 0, lb: livebench && livebench.rows ? livebench.rows.length : 0 })),
          h('span', null, t('panel.attribution')),
        ),
      );
    }

    // P1-06：per-tab 错误边界（key 随 tab 变化，切 tab 自动重置错误态）
    const tabLabel = TABS.some((tabDef) => tabDef.id === tab) ? t(`tab.${tab}`) : tab;
    body = h(PanelBoundary, { key: 'panel-boundary-' + tab, title: t('boundary.tab', { tab: tabLabel }) }, body);

    return h(PanelBoundary, { title: t('boundary.panel') }, h('div', { className: 'mrr-root', lang: currentLang() === 'en' ? 'en' : 'zh-CN' },
      h('div', { className: 'mrr-inner' },
        h(PanelHeader, { refreshNote, meta, inventory, onRefresh, refreshing, hasSnapshot: !!snapshot, snapshot }),
        h('div', { className: 'mrr-tabs', role: 'tablist', 'aria-label': t('panel.tablist'), onKeyDown: tabKeyHandler }, TABS.map((tabDef) => {
          const id = tabDef.id;
          const count = id === 'arena' ? (arena && arena.rows ? arena.rows.length : 0)
            : id === 'aa' ? (aa && aa.models ? aa.models.length : 0)
            : id === 'livebench' ? (livebench && livebench.rows ? livebench.rows.length : 0)
            : id === 'week' ? (usage && usage.weekly ? usage.weekly.length : 0)
            : id === 'month' ? (usage && usage.month ? usage.month.length : 0)
            : id === 'share' ? (usage && usage.marketShare ? usage.marketShare.length : 0)
            : (inventory && inventory.userModelsCount) || 0;
          const active = tab === id;
          return h('button', {
            key: id, type: 'button', role: 'tab', className: 'mrr-tab',
            id: 'mrr-tab-' + id, 'data-tab': id, 'data-active': active ? '1' : '0',
            'aria-selected': active ? 'true' : 'false', 'aria-controls': 'mrr-panel-' + id,
            tabIndex: active ? 0 : -1,
            onClick: () => changeTab(id), title: t(`tab.${id}.note`),
          }, t(`tab.${id}`), count > 0 ? h('span', { className: 'mrr-tabcount' }, String(count)) : null);
        })),
        body,
      ),
      h(RowDetailDrawer, { detail, onClose: closeRowDetail, snapshot, usage: usageState.usage })));
  }

  // ---------------------------------------------------------------------------
  // 注册（cordis 插件形态：slots 服务晚到也不崩）
  // ---------------------------------------------------------------------------

  function waitSlots(ctx) {
    return new Promise((resolve) => {
      let slots = null;
      try { slots = ctx.slots || (ctx.get && ctx.get('slots')); } catch { slots = null; }
      if (slots) return resolve(slots);
      let i = 0;
      const tick = () => {
        i += 1;
        let s = null;
        try { s = ctx.slots || (ctx.get && ctx.get('slots')); } catch { s = null; }
        if (s || i > 80) return resolve(s);
        const delay = Math.min(300 + i * 20, 1000);
        setTimeout(tick, delay);
      };
      tick();
    });
  }

  // 宿主界面语言：DSH 客户端提供 locale 服务（getSnapshot().active / subscribe）。
  // 宿主的 cordis 把 inject 里列出的服务一律视为必需，所以不写进 inject（旧宿主没有 locale 时面板仍要能用），
  // 改用 ctx.inject(['locale'], …) 可选接入：服务出现时绑定、卸载时自动解绑并退回 <html lang> / navigator。
  function attachHostLocale(ctx) {
    if (!ctx) return;
    if (typeof ctx.inject === 'function') {
      try {
        ctx.inject(['locale'], (sub) => {
          let svc = null;
          try { svc = sub && sub.locale; } catch { svc = null; }
          const detach = attachLocaleService(svc);
          if (sub && typeof sub.effect === 'function') sub.effect(() => detach, `${PLUGIN_ID}: host locale`);
        });
        return;
      } catch { /* 不支持声明式注入的宿主：走下面的直接读取 */ }
    }
    let svc = null;
    try { svc = ctx.locale || (typeof ctx.get === 'function' ? ctx.get('locale') : null); } catch { svc = null; }
    if (!svc) return;
    const detach = attachLocaleService(svc);
    if (typeof ctx.effect === 'function') ctx.effect(() => detach, `${PLUGIN_ID}: host locale`);
  }

  async function apply(ctx) {
    attachHostLocale(ctx);
    const slots = await waitSlots(ctx);
    if (!slots) {
      try { console.warn('[dsh-model-rank] slots 服务未就绪，侧栏入口未注册'); } catch { /* noop */ }
      return;
    }

    try { console.debug('[dsh-model-rank] slots ready'); } catch { /* noop */ }

    ctx.effect(() => installStyles(), `${PLUGIN_ID}: styles`);

    ctx.effect(() => {
      const stopMain = slots.inject('main', () => {
        const stop = slots.register({ name: 'main', key: PANEL_KEY }, Panel);
        return stop;
      });
      const stopSidebar = slots.inject('sidebar.panellist', () => {
        const stop = slots.register({
          name: 'sidebar.panellist',
          id: PANEL_KEY,
          order: SLOT_ORDER,
          // 函数形式的 label 由宿主在渲染时求值（与 DSH 内置面板同一写法），切换语言后侧栏提示同步更新
          label: () => t('app.title'),
        }, PanelIcon);
        return stop;
      });
      return () => {
        try { stopSidebar && stopSidebar(); } catch { /* noop */ }
        try { stopMain && stopMain(); } catch { /* noop */ }
      };
    }, `${PLUGIN_ID}: panel + sidebar entry`);
  }

  module.exports = {
    inject: ['slots'],
    apply,
    // 仅测试出口（validate-client 离线断言用；不参与插件契约，宿主/loader 只读 inject/apply）
    __test: {
      hostText,
      lbMethodSuffix,
      normKey,
      csvCell,
      buildCsv,
      compareSortValues,
      applyTableSort,
      costCoverageInfo,
      refreshFeedback,
      filterShareRows,
      fmtCtx,
      fmtPrice,
      fmtVotes,
      relTime,
      // i18n：字符串表、t()、语言判定（测试用来按当前语言取期望文案，并校验 zh/en 键与占位符一致）
      STRINGS,
      t,
      currentLang,
      langFromTag,
      attachLocaleService,
      RowDetailDrawer,
      fmtShare,
      niceStep,
      monotonePath,
    },
  };

  return module.exports;
} });
