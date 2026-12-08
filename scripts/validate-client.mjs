// dsh-model-rank · headless client validation
// 目的：证明 lib/client.js 的 factory 能在真实 React 下物化，
//       注册到的 main 面板与侧栏图标组件能用「运行时快照 fixture」渲染出 HTML，并覆盖：
//       - 7 个 tab（含「能力榜」）与「本机接入」= 本机用量仪表盘；
//       - 数据源状态条 / 表头排序（aria-sort）/ CSV 导出按钮 / 明细抽屉入口；
//       - 内置快照净化（aa=null、无 local 标记）下不崩，且带 local 的运行时 fixture 能渲染「已接入」徽标。
// 用法（先临时装 dev 依赖，不进 package.json；跑完可删 node_modules）：
//   npm.cmd install --no-save --no-audit --no-fund react@18.3.1 react-dom@18.3.1
//   node scripts/validate-client.mjs
// 说明：bundled data/snapshot.json 是「净化版」（无 AA / 无本机清单 / 无 local），
//       所以本脚本在内存里注入 demo 假数据 fixture（demo-1/demo-2 + Demo Model A–D），
//       既验证净化版能渲染，也验证有 local 时「已接入」徽标与能力榜 tab 正常。
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCALES, CJK_RE, escHtml, cjkSnippets } from './i18n-helpers.mjs';

// P1-15：不写死本机绝对路径（脚本可复制到其它 checkout / CI 运行）
const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const dshNodeModules = join(packageRoot, 'node_modules');

const requireFrom = createRequire(join(packageRoot, 'probe.js'));
const React = requireFrom(join(dshNodeModules, 'react'));
const ReactDOMServer = requireFrom(join(dshNodeModules, 'react-dom', 'server.js'));

// ---- 运行时快照 fixture：在净化版 bundled 快照上注入 demo 数据（不写回文件）----
const bundled = JSON.parse(readFileSync(join(packageRoot, 'data', 'snapshot.json'), 'utf8'));
const snapshot = JSON.parse(JSON.stringify(bundled));
const nowMs = Date.now();
const dayKey = (offset) => {
  const d = new Date(nowMs);
  d.setDate(d.getDate() - offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// 1) AA fixture（bundled 净化后 aa === null，这里补 demo 行验证榜单渲染）
snapshot.aa = {
  asOf: dayKey(0),
  stale: false,
  models: [
    { rank: 1, name: 'Demo Model A', provider: 'Demo Labs', slug: 'demo-a', intelligence: 53.2, price: { input: 0.55, output: 2.2, cacheHit: 0.12, blended31: 1 }, speed: { tokensPerSec: 96, ttftMs: 410 }, contextTokens: 262000, local: { provider: 'demo-1', providerDisplay: 'Demo Gateway A', id: 'demo-model-a' } },
    { rank: 2, name: 'Demo Model B', provider: 'Demo Inc', slug: 'demo-b', intelligence: 44.8, price: { input: 0.3, output: 1.2, cacheHit: 0.06, blended31: 0.55 }, speed: { tokensPerSec: 120, ttftMs: 360 }, contextTokens: 131000 },
  ],
};

// 2) LiveBench fixture（结构严格按 .team/research.md §6.3；rows 的 local 也为 demo 值）
const lbCategories = [
  { key: 'long_agentic', name: 'Long Agentic', weight: 2 },
  { key: 'reasoning', name: 'Reasoning', weight: 1 },
  { key: 'coding', name: 'Coding', weight: 1.5 },
  { key: 'browser', name: 'Browser', weight: 1 },
  { key: 'data_analysis', name: 'Data Analysis', weight: 1 },
  { key: 'research', name: 'Research', weight: 1 },
  { key: 'design', name: 'Design', weight: 1.5 },
];
const lbScores = (base) => {
  const out = {};
  lbCategories.forEach((cat, i) => { out[cat.key] = Math.round((base - i * 3.1) * 10) / 10; });
  return out;
};
const lbRows = [
  { model: 'demo-model-a', display: 'Demo Model A', scores: lbScores(88), overall: 86.42, rank: 1, local: { provider: 'demo-1', providerDisplay: 'Demo Gateway A', id: 'demo-model-a' } },
  { model: 'demo-model-b', display: 'Demo Model B', scores: lbScores(79), overall: 77.13, rank: 2 },
  { model: 'demo-model-c', display: 'Demo Model C', scores: lbScores(71), overall: 69.87, rank: 3, local: { provider: 'demo-2', providerDisplay: 'Demo Gateway B', id: 'demo-model-c' } },
];
snapshot.livebench = {
  generation: 'v2',
  release: '2026-10-25',
  releaseId: '20261025',
  asOf: '2026-10-25',
  source: {
    home: 'https://livebench.ai/',
    table: 'https://livebench.ai/data/20261025/table.csv',
    categories: 'https://livebench.ai/data/20261025/categories.json',
    notes: 'https://livebench.ai/data/20261025/notes.json',
  },
  overall: 'weighted-mean',
  categories: lbCategories,
  rows: lbRows,
  ranked: lbRows.length,
  notes: ['Demo 口径说明 1（fixture）。', 'Demo 口径说明 2（fixture）。'],
  stale: false,
  fetchedAt: new Date(nowMs).toISOString(),
};

// 3) bundled 快照里 arena 行没有 local：运行时 fixture 给第一行补 demo local，验证徽标
if (snapshot.arena && Array.isArray(snapshot.arena.rows) && snapshot.arena.rows.length) {
  snapshot.arena.rows[0].local = { provider: 'demo-1', providerDisplay: 'Demo Gateway A', id: 'demo-model-a' };
}
if (snapshot.usage && Array.isArray(snapshot.usage.weekly) && snapshot.usage.weekly.length) {
  snapshot.usage.weekly[0].local = { provider: 'demo-1', providerDisplay: 'Demo Gateway A', id: 'demo-model-a' };
}
snapshot.sources = {
  ...(snapshot.sources || {}),
  'livebench-data': { url: 'https://livebench.ai/data/20261025/table.csv', ok: true, error: null },
};

const inventoryFixture = {
  userModelsCount: 3,
  userProviders: [
    { name: 'demo-1', display: 'Demo Gateway A', models: [{ id: 'demo-model-a', name: 'Demo Model A' }, { id: 'demo-model-b', name: 'Demo Model B' }] },
    { name: 'demo-2', display: 'Demo Gateway B', models: [{ id: 'demo-model-c', name: 'Demo Model C' }] },
  ],
  defaultModel: 'demo-model-a',
};
const metaFixture = {
  refreshing: false,
  lastSuccessMs: nowMs - 3 * 3600 * 1000,
  usageAsOf: (snapshot.usage && snapshot.usage.asOf) || null,
  bundled: false,
  sourceInfo: snapshot.sources,
};
const snapshotCachePayload = { snapshot, meta: metaFixture, inventory: inventoryFixture, at: nowMs };

// ---- 本机用量 fixture（契约 v1.1：顶层 + 每个 range 都有 costCoverage）----
const mkMetrics = (total, calls, cost, sessions) => ({
  inputTokens: Math.round(total * 0.5), outputTokens: Math.round(total * 0.14),
  cacheReadTokens: Math.round(total * 0.32), cacheWriteTokens: Math.round(total * 0.04),
  reasoningTokens: 0, totalTokens: total, calls, sessions, estimatedCostUsd: cost,
  cacheSavingsUsd: typeof cost === 'number' ? Math.round(cost * 2.5 * 100) / 100 : null,
});
// 近 7 天的小时桶（宿主 byHour：Asia/Shanghai 自然日对齐、168 个、补零）；最近 3 个小时有用量
const SH = 8 * 3600e3;
const shDay = (ms) => new Date(ms + SH).toISOString().slice(0, 10);
const d7StartMs = Date.parse(`${shDay(nowMs - 6 * 86400e3)}T00:00:00.000Z`) - SH;
const curHour = Math.floor(nowMs / 3600e3) * 3600e3;
const byHourFixture = [];
for (let i = 0; i < 168; i++) {
  const t = d7StartMs + i * 3600e3;
  const back = (curHour - t) / 3600e3;
  const hot = back >= 0 && back < 3;
  byHourFixture.push(hot
    ? { t, totalTokens: 300_000 * (3 - back), calls: 2, estimatedCostUsd: 0.05, tools: { claude: 200_000 * (3 - back), codex: 100_000 * (3 - back) } }
    : { t, totalTokens: 0, calls: 0, estimatedCostUsd: null, tools: {} });
}
// 每日活跃热力图（宿主 calendar：有用量的每一天，稀疏、升序）
const calendarFixture = [];
for (let i = 40; i >= 0; i -= 3) calendarFixture.push({ day: shDay(nowMs - i * 86400e3), tokens: 500_000 + i * 40_000, calls: 5 + i, cost: i % 2 ? 0.3 : null });
const byDayFixture = [];
for (let i = 13; i >= 0; i--) byDayFixture.push({ day: dayKey(i), ...mkMetrics(1_000_000 + i * 80_000, 8 + i, 0.4, 2) });
const usageModelA = {
  model: 'demo-model-a', display: 'Demo Model A', provider: 'demo-1', providers: ['demo-1'], tools: ['claude', 'dsh'], priceSource: 'aa',
  ...mkMetrics(12_000_000, 40, 4.2, 5), share: 0.75, localRank: 1,
  aa: { slug: 'demo-a', name: 'Demo Model A', intelligence: 53.2, price: { input: 0.55, output: 2.2, cacheHit: 0.12 }, blended31: 1 },
  globalWeekly: { rank: 9, tokensLabel: '742B', authorDisplay: 'Demo Labs' }, arenaRank: 1,
};
const usageModelB = {
  model: 'demo-model-c', display: 'Demo Model C', provider: 'demo-2', providers: ['demo-2'], tools: ['codex'], priceSource: null,
  ...mkMetrics(4_000_000, 15, null, 3), share: 0.25, localRank: 2,
  aa: null, globalWeekly: null, arenaRank: null,
};
const usageRangeFixture = (total, calls, cost) => ({
  metrics: mkMetrics(total, calls, cost, 4),
  byModel: [usageModelA, usageModelB],
  byProvider: [
    { provider: 'demo-1', display: 'Demo Gateway A', ...mkMetrics(Math.round(total * 0.75), 30, cost, 3), share: 0.75, models: 1 },
    { provider: 'demo-2', display: 'Demo Gateway B', ...mkMetrics(Math.round(total * 0.25), 10, null, 1), share: 0.25, models: 1 },
  ],
  byTool: [
    { tool: 'claude', display: 'Claude Code', ...mkMetrics(Math.round(total * 0.6), 20, cost, 2), share: 0.6, models: 1, costCoverage: 1 },
    { tool: 'codex', display: 'Codex CLI', ...mkMetrics(Math.round(total * 0.25), 10, null, 1), share: 0.25, models: 1, costCoverage: 0 },
    { tool: 'dsh', display: 'DeepSeek Harness', ...mkMetrics(Math.round(total * 0.15), 10, null, 1), share: 0.15, models: 1, costCoverage: 0 },
  ],
  costCoverage: 0.75,
});
// 逐工具视图（宿主 report.views）：选中某个工具时 KPI / 趋势 / 排行都换成它的
const usageToolView = (share) => ({
  totals: mkMetrics(Math.round(16_000_000 * share), 20, 2.1, 2),
  ranges: {
    today: usageRangeFixture(Math.round(2_000_000 * share), 3, 0.3),
    d7: usageRangeFixture(Math.round(9_000_000 * share), 12, 1.1),
    d30: usageRangeFixture(Math.round(15_000_000 * share), 18, 2.0),
    all: usageRangeFixture(Math.round(16_000_000 * share), 20, 2.1),
  },
  byDay: byDayFixture,
  byHour: byHourFixture,
  calendar: calendarFixture,
  costCoverage: 1,
});
const usageFixture = {
  version: 1, ok: true, generatedAt: nowMs - 20_000, durationMs: 11,
  sources: {
    sessions: { dir: '/demo/.dsh/sessions', files: 6, parsed: 6, reparsed: 0, failed: 0, skipped: 0, events: 55, duplicates: 4, cache: 'warm' },
    tools: [
      { id: 'dsh', label: 'DeepSeek Harness', detected: true, dirs: ['/demo/.dsh/sessions'], files: 2, parsed: 2, failed: 0, skipped: 0, events: 10 },
      { id: 'claude', label: 'Claude Code', detected: true, dirs: ['/demo/.claude/projects'], files: 3, parsed: 3, failed: 0, skipped: 0, events: 25 },
      { id: 'codex', label: 'Codex CLI', detected: true, dirs: ['/demo/.codex/sessions'], files: 1, parsed: 1, failed: 0, skipped: 0, events: 20 },
      { id: 'gemini', label: 'Gemini CLI', detected: false, dirs: [], files: 0, parsed: 0, failed: 0, skipped: 0, events: 0 },
    ],
    accounts: { available: true, path: '/demo/.dsh/dsh-usage/provider-snapshots.json' },
  },
  totals: mkMetrics(16_000_000, 55, 4.2, 5),
  ranges: {
    today: usageRangeFixture(2_000_000, 6, 0.7),
    d7: usageRangeFixture(9_000_000, 30, 2.4),
    d30: usageRangeFixture(15_000_000, 52, 4.0),
    all: usageRangeFixture(16_000_000, 55, 4.2),
  },
  byDay: byDayFixture,
  byHour: byHourFixture,
  calendar: calendarFixture,
  accounts: [
    { provider: 'demo-1', displayName: 'Demo Gateway A', credential: 'env', balance: { currency: 'CNY', total: 128.5, updatedAt: nowMs - 7200e3 }, plan: [{ key: '5h', percent: 62, resetsAt: new Date(nowMs + 7200e3).toISOString() }] },
    { provider: 'demo-2', displayName: 'Demo Gateway B', credential: 'none', balance: null, plan: [] },
  ],
  inventory: { models: 3, providers: ['demo-1', 'demo-2'] },
  views: { claude: usageToolView(0.6), codex: usageToolView(0.25), dsh: usageToolView(0.15) },
  costCoverage: 0.75,
  // 第 1 条是认不出的句子（按数据原样显示）；后两条是宿主 lib/usage.js 的真实句式，英文界面必须被翻译
  // 第 4 条是外部工具的解析失败句式（带工具名）
  warnings: ['demo：1 个会话文件解析失败，已跳过（不影响其余统计）。', '2 个会话文件解析失败（坏帧 / 被占用），已跳过且不影响其它文件', '快照里没有可匹配的 Artificial Analysis 价格数据，费用无法估算（联网刷新后自动恢复）', 'Codex CLI：1 个日志文件解析失败，已跳过且不影响其它工具'],
};

// ---- window.__ModuleLoader__ 队列壳 + localStorage/document 桩 ----
const registrations = [];
globalThis.window = {
  __ModuleLoader__: {
    load(registration) { registrations.push(registration); },
  },
};
const store = new Map([['dsh-model-rank:snapshot', JSON.stringify(snapshotCachePayload)]]);
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.document = {
  head: { appendChild() {} },
  getElementById() { return null; },
  createElement: () => ({}),
  // DSH 的 LocaleRuntime 会把界面语言同步到 <html lang>；测试按语言切换它
  documentElement: { lang: 'zh-CN' },
};

// ---- 加载 client bundle（模拟 loader 语义）----
const code = readFileSync(join(packageRoot, 'lib', 'client.js'), 'utf8');
new Function('window', code)(globalThis.window);
if (registrations.length !== 1) throw new Error(`期望注册 1 个 bundle，实际 ${registrations.length}`);
const reg = registrations[0];
if (reg.id !== 'dsh-model-rank') throw new Error(`注册 id 不对：${reg.id}`);

// require 语义：本 bundle 只用 seed 模块 react
const factoryRequire = (spec) => {
  if (spec === 'react') return React;
  throw new Error(`client bundle 请求了未预期的模块: ${spec}`);
};
const clientExports = reg.factory(factoryRequire);
console.log('materialized ok; exports keys:', Object.keys(clientExports));
if (clientExports.inject?.[0] !== 'slots') throw new Error('exports.inject 应为 ["slots"]');

// ---- slots stub ----
const registered = [];
const injected = [];
const effects = [];
const slots = {
  inject(name, fn) { injected.push(name); fn(); return () => {}; },
  register(options, Component) { registered.push({ options, Component }); return () => {}; },
};
const ctx = {
  slots,
  get() { return undefined; },
  effect(fn, label) { effects.push(label); try { const d = fn(); return d; } catch (e) { throw e; } },
  reflect: { provide() {} },
};
await clientExports.apply(ctx);
console.log('injected slots:', injected.join(', '));
console.log('effects:', effects.join(', '));
console.log('registered:', registered.map((r) => `${r.options.name}(${r.options.key || r.options.id})`).join(', '));

// ---- 渲染组件为静态 HTML ----
const main = registered.find((r) => r.options.name === 'main');
const icon = registered.find((r) => r.options.name === 'sidebar.panellist');
if (!main || !icon) throw new Error('main 或 sidebar.panellist 未注册');

// 每个 tab 单独渲染一次（localStorage 里先放 tab key + 用量缓存）
// 「本机接入」的用量视图默认是「概览」；原有断言针对「模型排行」视图，显式指定
function renderPanelCustom(tab, snapshotObj, usageObj, metaObj, usageView = 'ranking', usageRange = null) {
  store.set('dsh-model-rank:usage-view', usageView);
  if (usageRange) store.set('dsh-model-rank:usage-range', usageRange); else store.delete('dsh-model-rank:usage-range');
  store.set('dsh-model-rank:snapshot', JSON.stringify({ snapshot: snapshotObj, meta: metaObj || metaFixture, inventory: inventoryFixture, at: nowMs }));
  store.set('dsh-model-rank:tab', tab);
  store.set('dsh-model-rank:usage', JSON.stringify({ usage: usageObj || usageFixture, at: nowMs - 40_000 }));
  return ReactDOMServer.renderToStaticMarkup(React.createElement(main.Component, {}));
}
function renderPanel(tab) {
  // 每次都用原始 fixture，避免前一个用例污染
  return renderPanelCustom(tab, snapshot, usageFixture, metaFixture);
}

// ---- 界面语言：同一份断言分别在 zh / en 下跑（期望文案取自 client 的字符串表）----
// 语言判定读 <html lang>（DSH 的 LocaleRuntime 会同步它）；这里直接切 document.documentElement.lang。
const T = clientExports.__test || {};
const L = (key, vars) => T.t(key, vars);
const has = (html, text) => html.includes(escHtml(text));
// 数据原文（fixture 里的 LiveBench notes / 宿主 warnings）不属于界面文案，英文扫描时剔除
const dataText = [...(snapshot.livebench.notes || []), usageFixture.warnings[0]];
const DRAWER_DETAILS = [
  { source: 'arena', row: snapshot.arena.rows[0] },
  { source: 'aa', row: snapshot.aa.models[0] },
  { source: 'livebench', row: snapshot.livebench.rows[0], livebench: snapshot.livebench },
  { source: 'week', row: snapshot.usage.weekly[0] },
  { source: 'share', row: (snapshot.usage.marketShare || [])[0] },
].filter((d) => d.row);

function renderAll() {
  const out = {};
  out.arena = renderPanel('arena');
  out.aa = renderPanel('aa');
  out.local = renderPanel('local');
  out.localOverview = renderPanelCustom('local', snapshot, usageFixture, metaFixture, 'overview');
  out.localOverviewToday = renderPanelCustom('local', snapshot, usageFixture, metaFixture, 'overview', 'today');
  out.localOverviewAll = renderPanelCustom('local', snapshot, usageFixture, metaFixture, 'overview', 'all');
  out.localActivity = renderPanelCustom('local', snapshot, usageFixture, metaFixture, 'activity');
  store.delete('dsh-model-rank:usage-view');
  out.localDefault = renderPanelCustom('local', snapshot, usageFixture, metaFixture, 'bogus');
  out.livebench = renderPanel('livebench');
  out.week = renderPanel('week');
  out.month = renderPanel('month');
  out.share = renderPanel('share');

  // 空态：bundled 快照（livebench=null + livebench-data 标记 runtime-fetch-only + lastSuccessMs=null）
  // 验证：能力榜空态文案 / 状态条「待联网更新」措辞 / 页头「内置快照 · 等待联网更新」
  const savedLivebench = snapshot.livebench;
  const savedSources = snapshot.sources;
  snapshot.livebench = null;
  snapshot.sources = {
    ...snapshot.sources,
    'livebench-data': { url: 'https://livebench.ai/', ok: false, error: 'bundled snapshot excludes LiveBench data (runtime fetch only)' },
  };
  const bundledMeta = { ...metaFixture, bundled: true, lastSuccessMs: null };
  out.livebenchEmpty = renderPanelCustom('livebench', snapshot, usageFixture, bundledMeta);
  out.bundledFetchedAt = snapshot.fetchedAt;
  snapshot.livebench = savedLivebench;
  snapshot.sources = savedSources;

  // ---- P0-02 回归：真正渲染 aa tab（bundled 净化后 aa=null；以及空数组/异常类型），确保不崩 ----
  const aaNullSnapshot = JSON.parse(JSON.stringify(snapshot));
  aaNullSnapshot.aa = null;
  const aaEmptySnapshot = JSON.parse(JSON.stringify(snapshot));
  aaEmptySnapshot.aa = { asOf: null, models: [], stale: false };
  const aaStringSnapshot = JSON.parse(JSON.stringify(snapshot));
  aaStringSnapshot.aa = 'oops';
  const arenaBadSnapshot = JSON.parse(JSON.stringify(snapshot));
  arenaBadSnapshot.arena = { asOf: null, totalModels: 0, rows: 'oops', stale: false };
  out.aaNull = renderPanelCustom('aa', aaNullSnapshot);
  out.aaEmpty = renderPanelCustom('aa', aaEmptySnapshot);
  out.aaString = renderPanelCustom('aa', aaStringSnapshot);
  out.arenaBad = renderPanelCustom('arena', arenaBadSnapshot);

  // ---- O1：costCoverage=0 且无已定价模型时，不得显示「定价覆盖 0%」----
  const zeroCoverageUsage = JSON.parse(JSON.stringify(usageFixture));
  for (const key of Object.keys(zeroCoverageUsage.ranges)) {
    zeroCoverageUsage.ranges[key].costCoverage = 0;
    zeroCoverageUsage.ranges[key].metrics.estimatedCostUsd = null;
  }
  zeroCoverageUsage.costCoverage = 0;
  zeroCoverageUsage.totals.estimatedCostUsd = null;
  out.zeroCoverage = renderPanelCustom('local', snapshot, zeroCoverageUsage);

  // ---- P1-13：host 最近一次失败要可见（meta.lastError / meta.lastWriteError 横幅）----
  const errorMeta = { ...metaFixture, lastError: { message: '全部数据源抓取失败，已保留旧快照并标记「数据源待更新」', at: '2026-11-01T00:00:00.000Z' }, lastWriteError: null };
  const writeErrorMeta = { ...metaFixture, lastError: null, lastWriteError: { message: '快照写盘失败：EACCES demo', at: '2026-11-01T00:00:00.000Z' } };
  out.metaError = renderPanelCustom('arena', snapshot, usageFixture, errorMeta);
  out.writeError = renderPanelCustom('arena', snapshot, usageFixture, writeErrorMeta);

  // 明细抽屉：各来源各渲染一次（静态渲染，不跑动效）
  out.drawers = DRAWER_DETAILS.map((detail) => ReactDOMServer.renderToStaticMarkup(
    React.createElement(T.RowDetailDrawer, { detail, onClose() {}, snapshot, usage: usageFixture })));
  return out;
}

const failed = [];
const iconHtml = ReactDOMServer.renderToStaticMarkup(React.createElement(icon.Component, { size: 16, active: false }));
for (const lang of LOCALES) {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  if (T.currentLang() !== lang) throw new Error(`<html lang> 切换到 ${lang} 后 currentLang() 应为 ${lang}，实际 ${T.currentLang()}`);
  const P = renderAll();
  const panelHtml = P.arena;
  const panelLocal = P.local;
  const panelLivebench = P.livebench;
  const panelShare = P.share;
  if (lang === 'zh') {
    console.log('\nicon html:', iconHtml.slice(0, 220), '...');
    console.log('panel bytes:', { arena: panelHtml.length, local: panelLocal.length, livebench: panelLivebench.length, livebenchEmpty: P.livebenchEmpty.length });
    // 输出物写到临时目录，避免污染工作区与仓库
    const outDir = mkdtempSync(join(tmpdir(), 'dsh-model-rank-validation-'));
    writeFileSync(join(outDir, 'dsh-model-rank-panel.html'), panelHtml, 'utf8');
    writeFileSync(join(outDir, 'dsh-model-rank-panel-local.html'), panelLocal, 'utf8');
    writeFileSync(join(outDir, 'dsh-model-rank-panel-livebench.html'), panelLivebench, 'utf8');
  }
  const bundledNote = L('head.bundledNote', { gen: P.bundledFetchedAt ? L('head.bundledGen', { when: T.relTime(P.bundledFetchedAt) }) : '' });

  // ---- 关键断言（原有断言全部保留，文案按当前语言取字符串表）----
  const checks = [
    ['根容器', panelHtml.includes('mrr-root')],
    ['Arena 对战 tab', has(panelHtml, L('tab.arena'))],
    ['Arena Score 列', panelHtml.includes('Arena Score')],
    ['已接入徽标（运行时 fixture 带 local）', has(panelHtml, L('common.connected'))],
    ['刷新数据按钮', has(panelHtml, L('head.refresh'))],
    ['榜单截点（snapshot.usage.asOf）', panelHtml.includes(snapshot.usage?.asOf || 'usage-as-of')],
    ['综合智能 tab', has(panelHtml, L('tab.aa'))],
    ['能力榜 tab', has(panelHtml, L('tab.livebench'))],
    ['OpenRouter 周 tab', has(panelHtml, L('tab.week'))],
    ['市场份额 tab', has(panelHtml, L('tab.share'))],
    // v0.2.0 回归：市场份额行必须同时保留布局类 .mrr-share 与可点击类 .mrr-row-clickable
    // （rowOpenProps 的 className 曾覆盖基础类，导致行退化为块级堆叠、份额条消失）
    ['市场份额行保留布局类（mrr-share + mrr-row-clickable 并存）', panelShare.includes('mrr-share mrr-row-clickable')],
    ['市场份额行含份额条与数值', panelShare.includes('mrr-sharebar') && panelShare.includes('mrr-shareval')],
    ['市场份额行不再退化为纯块级（无裸 mrr-share 行）', !panelShare.includes('class="mrr-share"')],
    ['本机接入 tab', has(panelHtml, L('tab.local'))],
    ['仅看已接入 chip', has(panelHtml, L('panel.onlyLocal'))],
    ['数据源状态条', panelHtml.includes('mrr-srcbar') && panelHtml.includes('LMArena')],
    ['表头排序 aria-sort', panelHtml.includes('aria-sort=')],
    ['排序箭头占位可点击表头', panelHtml.includes('mrr-th-sort')],
    ['CSV 导出按钮（榜单）', has(panelHtml, L('export.button'))],
    ['明细抽屉入口可点击行', panelHtml.includes('mrr-row-clickable')],
    ['能力榜 release 徽标', panelLivebench.includes('LiveBench 2.0') && panelLivebench.includes('2026-10-25')],
    ['能力榜类别 chips', panelLivebench.includes('Long Agentic') && panelLivebench.includes('Coding') && has(panelLivebench, L('lb.overallChip'))],
    ['能力榜热格（7 类）', (panelLivebench.match(/mrr-lb-heat/g) || []).length >= lbCategories.length],
    ['能力榜权重 tooltip', has(panelLivebench, L('lb.catChip.title', { name: 'Long Agentic', w: 2 }))],
    ['能力榜来源署名', panelLivebench.includes('livebench.ai')],
    ['能力榜空态（livebench=null）', has(P.livebenchEmpty, L('lb.empty')) && has(P.livebenchEmpty, L('lb.emptyBody'))],
    ['能力榜内置快照状态条措辞（待联网更新）', has(P.livebenchEmpty, L('src.pendingBundled'))],
    ['bundled 页头文案（内置快照 · 等待联网更新）', has(P.livebenchEmpty, bundledNote)],
    ['本机用量标题', has(panelLocal, L('usage.title'))],
    ['用量 KPI 四口径', ['today', 'd7', 'd30', 'all'].every((id) => has(panelLocal, L(`range.${id}`))) && has(panelLocal, L('usage.ofAll', { pct: '13%' }))],
    ['用量 KPI sparkline', panelLocal.includes('mrr-usage-spark') && panelLocal.includes('<polyline')],
    ['用量费用估算 + 覆盖度文案', has(panelLocal, L('usage.estValue', { cost: '$2.40' })) && has(panelLocal, L('cov.partial', { pct: '75%' }))],
    ['我的模型用量排行', has(panelLocal, L('usage.myRanking'))],
    ['provider 分布', has(panelLocal, L('usage.byChannel'))],
    ['近 14 天趋势 SVG', has(panelLocal, L('usage.trend')) && panelLocal.includes('<svg')],
    ['账户余额 / 套餐窗口', has(panelLocal, L('acct.title'))],
    ['账户凭据三态文案', has(panelLocal, L('acct.none')) && has(panelLocal, L('acct.noCredential'))],
    ['接入清单', has(panelLocal, L('local.inventory'))],
    ['用量页不伪造缺失（—）', panelLocal.includes('>—<') || panelLocal.includes('>—')],
    // ---- 结构与 a11y（设计稿阶段 B 的稳定契约）----
    ['tablist role', panelHtml.includes('role="tablist"') && panelHtml.includes(`aria-label="${escHtml(L('panel.tablist'))}"`)],
    ['tab aria-selected', panelHtml.includes('role="tab"') && panelHtml.includes('aria-selected="true"')],
    ['tabpanel role/labelledby', panelHtml.includes('role="tabpanel"') && panelHtml.includes('aria-labelledby=')],
    ['数据源状态条 role=status', panelHtml.includes('role="status"') && panelHtml.includes('aria-live="polite"')],
    ['已接入徽标结构化断言', panelHtml.includes('data-kind="local"')],
    ['面板根节点 lang 与界面语言一致', panelHtml.includes(`lang="${lang === 'en' ? 'en' : 'zh-CN'}"`)],
    // ---- P0-02：aa tab 三态不得崩溃且有明确空态 ----
    ['aa=null 点综合智能不崩', P.aaNull.includes('mrr-root') && has(P.aaNull, L('aa.empty'))],
    ['aa=models[] 空态', has(P.aaEmpty, L('aa.empty'))],
    ['aa 类型异常不崩（降级空态）', has(P.aaString, L('aa.empty'))],
    ['arena.rows 非数组降级不崩', P.arenaBad.includes('mrr-root') && has(P.arenaBad, L('tab.arena'))],
    // ---- O1：0 覆盖语义不得误导 ----
    ['O1 无定价不显示“定价覆盖 0%”', has(P.zeroCoverage, L('cov.needRefresh.tag')) && !has(P.zeroCoverage, L('cov.partial.tag', { pct: '0%' }))],
    // ---- P1-13：错误可见性 ----
    ['P1-13 数据源刷新失败可见（宿主句式已本地化）', has(P.metaError, L('panel.metaError', { message: L('host.allSourcesFailed') })) && P.metaError.includes('role="status"')],
    ['P1-13 快照写入失败可见且不重复前缀', has(P.writeError, L('panel.writeError', { message: 'EACCES demo' })) && !P.writeError.includes('快照写盘失败')],
    ['宿主用量 warnings 按句式本地化', has(P.local, L('host.parseFailed', { n: 2 })) && has(P.local, L('host.noAaPrices'))],
    ['外部工具 warning（带工具名）按句式本地化', has(P.local, L('host.toolParseFailed', { tool: 'Codex CLI', n: 1 }))],
    ['按工具筛选：全部工具 + 有用量的工具', has(panelLocal, L('usage.toolAll')) && panelLocal.includes(`aria-label="${escHtml(L('usage.toolAria'))}"`)
      && ['tool.claude', 'tool.codex', 'tool.dsh'].every((k) => has(panelLocal, L(k)))],
    ['按工具分布：三行 + 点选提示', has(panelLocal, L('usage.byTool')) && (panelLocal.match(/mrr-usage-toolrow/g) || []).length === 3
      && has(panelLocal, L('usage.toolPick', { tool: L('tool.claude') }))],
    ['排行行内的来源工具标签', panelLocal.includes('mrr-usage-tooltags') && has(panelLocal, L('usage.toolsOf', { tools: `${L('tool.claude')} / ${L('tool.dsh')}` }))],
    ['价格口径说明（AA 快照、无价格不估算）', has(panelLocal, L('usage.priceRule'))],
    ['统计详情：逐工具状态 + 未检测到 + 去重条数', has(panelLocal, L('usage.toolStatus', { tool: L('tool.claude'), files: 3, parsed: 3, events: 25 }))
      && has(panelLocal, L('usage.toolNotFound', { tool: L('tool.gemini') })) && has(panelLocal, L('usage.duplicates', { n: 4 }))],
    // ---- 用量视图：概览 / 每日活跃 / 模型排行 ----
    ['视图切换：三个视图按钮', ['overview', 'activity', 'ranking'].every((id) => P.localOverview.includes(`data-view="${id}"`))
      && has(P.localOverview, L('uv.overview')) && has(P.localOverview, L('uv.activity')) && has(P.localOverview, L('uv.ranking'))],
    ['视图：未知的记忆值退回概览', P.localDefault.includes('class="mrr-ov"') && P.localDefault.includes('data-view="overview"')],
    ['概览：大号总量 + 会话数', P.localOverview.includes('mrr-ov-hero') && P.localOverview.includes('>9.0M<') && has(P.localOverview, L('ov.sessions', { n: 4 }))],
    ['概览：逐工具行（点选 + 份额 + 费用）', (P.localOverview.match(/class="mrr-ov-tool"/g) || []).length === 3
      && has(P.localOverview, L('ov.toolLine', { pct: '60.0%', cost: '$2.40' })) && has(P.localOverview, L('ov.toolPick', { tool: L('tool.codex') }))],
    ['概览：近 7 天按小时画每个工具一条线', has(P.localOverview, L('ov.chart.hour')) && (P.localOverview.match(/class="mrr-ov-series"/g) || []).length === 3
      && P.localOverview.includes('data-tool="claude"') && P.localOverview.includes('mrr-ov-line')],
    ['概览：今日只画今天的小时', has(P.localOverviewToday, L('ov.chart.hour')) && (P.localOverviewToday.match(/class="mrr-ov-hit"/g) || []).length <= 24],
    ['概览：全部范围按天', has(P.localOverviewAll, L('ov.chart.day')) && (P.localOverviewAll.match(/class="mrr-ov-hit"/g) || []).length === byDayFixture.length],
    ['概览：总计五项（含缓存节省估算）', ['ov.total', 'ov.cached', 'ov.uncached', 'ov.output', 'ov.savings'].every((k) => has(P.localOverview, L(k)))
      && P.localOverview.includes('$6.00') && has(P.localOverview, L('ov.savings.title'))],
    ['概览：按类型的 token 条（四段）', (P.localOverview.match(/<i data-type="/g) || []).length === 4 && has(P.localOverview, L('ov.type.cacheWrite'))],
    ['概览：明细表（模型、无价格、下划线）', has(P.localOverview, L('ov.details')) && P.localOverview.includes('mrr-ov-underline')
      && has(P.localOverview, 'Demo Model A') && has(P.localOverview, L('usage.noPrice')) && has(P.localOverview, L('ov.estNote'))],
    ['每日活跃：年视图热力图', P.localActivity.includes('class="mrr-act"') && P.localActivity.includes('data-mode="year"')
      && (P.localActivity.match(/class="mrr-act-week"/g) || []).length >= 52 && P.localActivity.includes('data-level="7"')],
    ['每日活跃：指标与月 / 年切换', ['act.month', 'act.year', 'act.metric.tokens', 'act.metric.cost', 'act.metric.calls'].every((k) => has(P.localActivity, L(k)))
      && has(P.localActivity, L('act.less')) && has(P.localActivity, L('act.more'))],
    ['每日活跃：不显示时间范围切换', !P.localActivity.includes(`aria-label="${escHtml(L('usage.rangeAria'))}"`)],
    ['每日活跃：活跃天数小结', has(P.localActivity, L('act.summary', { days: String(calendarFixture.filter((d) => d.day.slice(0, 4) === shDay(nowMs).slice(0, 4)).length), total: '' }).replace(/\s*$/, '').split(' · ')[0])],
    // ---- LB-19：LiveBench 官方口径矛盾说明 ----
    ['LiveBench 官方口径矛盾说明', has(panelLivebench, L('lb.notesHint')) && has(panelLivebench, L('lb.foot'))
      && has(panelLivebench, L('lb.sub', { overall: T.lbMethodSuffix(snapshot.livebench.overall) }))],
    // ---- 明细抽屉：各来源都能渲染，关闭按钮可读 ----
    ['明细抽屉各来源渲染', P.drawers.length >= 4 && P.drawers.every((html) => html.includes('role="dialog"') && has(html, L('drawer.close')))],
  ];
  // 英文界面：除数据原文外不得残留中日韩字符（模型/厂商名来自数据，fixture 里均为 ASCII）
  if (lang === 'en') {
    const pages = Object.entries(P).filter(([, v]) => typeof v === 'string' && v.startsWith('<'))
      .concat(P.drawers.map((html, i) => [`drawer:${DRAWER_DETAILS[i].source}`, html]));
    for (const [name, html] of pages) {
      const leftovers = cjkSnippets(html, dataText);
      checks.push([`英文界面无中文残留：${name}`, leftovers.length === 0]);
      if (leftovers.length) console.log(`  [${name}] 残留：`, leftovers.slice(0, 5));
    }
  }
  console.log(`\n== 界面语言 ${lang} ==`);
  for (const [name, ok] of checks) {
    if (!ok) failed.push(`[${lang}] ${name}`);
    console.log(`${ok ? '√' : '×'} [${lang}] ${name}`);
  }
}
document.documentElement.lang = 'zh-CN';

// ---- 纯函数单元断言（通过 client bundle 的 __test 出口；P1-04/LB-05/排序稳定性）----
const unitFailures = [];
let unitTotal = 0;
function unit(name, fn) {
  unitTotal += 1;
  let ok = false;
  let detail = '';
  try {
    ok = fn() === true;
  } catch (err) {
    detail = String((err && err.message) || err);
  }
  if (!ok) unitFailures.push(name);
  console.log(`${ok ? '√' : '×'} [unit] ${name}${detail ? ' — ' + detail : ''}`);
}
unit('__test 出口存在', () => !!T && typeof T.normKey === 'function' && typeof T.csvCell === 'function');
unit('P1-04 normKey 保留中文：智能', () => T.normKey('智能') === '智能');
unit('P1-04 normKey 中英混合：GLM 智能', () => T.normKey('GLM 智能') === 'glm智能');
unit('P1-04 normKey NFKC 全角：ＧＰＴ－４Ｏ', () => T.normKey('ＧＰＴ－４Ｏ') === 'gpt4o');
unit('P1-04 normKey 去括注/contributor', () => T.normKey('Claude (Opus 4.6)') === 'claude' && T.normKey('model-contributor') === 'model');
unit('LB-05 csvCell = 注入防护', () => T.csvCell('=1+1') === "'=1+1");
unit('LB-05 csvCell + 注入防护', () => T.csvCell('+SUM(A1)') === "'+SUM(A1)");
unit('LB-05 csvCell - 注入防护', () => T.csvCell('-2+3') === "'-2+3");
unit('LB-05 csvCell @ 注入防护', () => T.csvCell('@cmd') === "'@cmd");
unit('LB-05 csvCell Tab/CR 注入防护', () => {
  const tab = T.csvCell('\tx');
  const cr = T.csvCell('\rx');
  return tab === "'\tx" && /^"'\r/.test(cr);
});
unit('LB-05 csvCell 正常值/引号转义', () => T.csvCell('normal') === 'normal' && T.csvCell('a,b') === '"a,b"' && T.csvCell('a"b') === '"a""b"');
unit('LB-05 buildCsv BOM+CRLF', () => T.buildCsv(['a'], [['x']]) === '\uFEFFa\r\nx\r\n');
unit('排序：数值升序且缺失值最后', () => {
  const rows = [{ v: 2 }, { v: null }, { v: 1 }, { v: 1 }];
  const out = T.applyTableSort(rows, { key: 'v', dir: 1 }, (r) => r.v);
  return JSON.stringify(out.map((r) => r.v)) === '[1,1,2,null]';
});
unit('排序：降序且缺失值仍最后', () => {
  const rows = [{ v: 2 }, { v: null }, { v: 1 }];
  const out = T.applyTableSort(rows, { key: 'v', dir: -1 }, (r) => r.v);
  return JSON.stringify(out.map((r) => r.v)) === '[2,1,null]';
});
unit('排序：相等值稳定（保持原序）', () => {
  const rows = [{ id: 'a', v: 1 }, { id: 'b', v: 1 }, { id: 'c', v: 1 }];
  const out = T.applyTableSort(rows, { key: 'v', dir: 1 }, (r) => r.v);
  return out.map((r) => r.id).join('') === 'abc';
});
unit('O1 costCoverage=0 无价格→提示文案', () => {
  const info = T.costCoverageInfo({ estimatedCostUsd: null }, 0);
  return !!info && info.kind === 'none' && (info.text === T.t('cov.needRefresh') || info.text === T.t('cov.noPriced'));
});
unit('P1-05 刷新四态映射', () => {
  return T.refreshFeedback({ reason: 'throttled' }).type === 'throttled'
    && T.refreshFeedback({ reason: 'busy' }).type === 'busy'
    && T.refreshFeedback({ reason: 'force-limited' }).type === 'force-limited'
    && T.refreshFeedback({ ok: false, error: 'boom' }).type === 'error'
    && /boom/.test(T.refreshFeedback({ ok: false, error: 'boom' }).message)
    && T.refreshFeedback({ ok: true }).type === 'ok'
    && T.refreshFeedback({ ok: true }).message === null;
});
unit('P1-14 marketShare 仅看已接入过滤', () => {
  const rows = [
    { author: 'Demo A', authorKey: 'demoa', orgMatched: true },
    { author: 'Demo B', authorKey: 'demob', orgMatched: false },
  ];
  return T.filterShareRows(rows, '', true).length === 1
    && T.filterShareRows(rows, '', true)[0].author === 'Demo A'
    && T.filterShareRows(rows, '', false).length === 2
    && T.filterShareRows(rows, 'demo b', false).length === 1;
});

// ---- 界面语言（i18n）----
const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
unit('i18n zh/en 键集合一致', () => {
  const zh = Object.keys(T.STRINGS.zh).sort();
  const en = Object.keys(T.STRINGS.en).sort();
  const missing = zh.filter((k) => !(k in T.STRINGS.en)).concat(en.filter((k) => !(k in T.STRINGS.zh)));
  if (missing.length) throw new Error('缺键：' + missing.join(', '));
  return zh.length > 100;
});
unit('i18n zh/en 占位符一致', () => {
  const bad = Object.keys(T.STRINGS.zh).filter((k) => placeholders(T.STRINGS.zh[k]) !== placeholders(T.STRINGS.en[k]));
  if (bad.length) throw new Error('占位符不一致：' + bad.join(', '));
  return true;
});
unit('i18n 英文表不含中日韩字符', () => {
  const bad = Object.entries(T.STRINGS.en).filter(([, v]) => CJK_RE.test(v)).map(([k]) => k);
  if (bad.length) throw new Error(bad.join(', '));
  return true;
});
unit('i18n langFromTag：zh* → zh，其它 → en，空 → null', () => T.langFromTag('zh-CN') === 'zh' && T.langFromTag('zh_TW') === 'zh'
  && T.langFromTag('ZH') === 'zh' && T.langFromTag('en-US') === 'en' && T.langFromTag('ja') === 'en' && T.langFromTag('') === null && T.langFromTag(null) === null);
unit('i18n t() 插值与缺键回退', () => {
  document.documentElement.lang = 'en';
  const ok = T.t('common.rowsTotal', { n: 3 }) === '3 rows' && T.t('no.such.key') === 'no.such.key' && T.t('arena.subtitle', { total: 1 }) === '1 rows · showing {shown}';
  document.documentElement.lang = 'zh-CN';
  return ok && T.t('common.rowsTotal', { n: 3 }) === '共 3 行';
});
unit('i18n 判定顺序：宿主 locale 服务 > <html lang> > navigator > 默认中文', () => {
  const saved = document.documentElement.lang;
  const navDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    let active = 'en';
    const listeners = new Set();
    const svc = { getSnapshot: () => ({ active, revision: 0 }), subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); } };
    document.documentElement.lang = 'zh-CN';
    const detach = T.attachLocaleService(svc);
    const step1 = T.currentLang() === 'en';            // 服务优先于 <html lang>
    active = 'zh';
    listeners.forEach((fn) => fn());
    const step2 = T.currentLang() === 'zh';            // 跟随服务切换
    active = 'ja';
    const step3 = T.currentLang() === 'en';            // 未覆盖语言回退英文
    detach();
    const step4 = T.currentLang() === 'zh' && listeners.size === 0; // 解绑后回到 <html lang>，并退订
    document.documentElement.lang = '';
    Object.defineProperty(globalThis, 'navigator', { value: { languages: ['en-GB'], language: 'en-GB' }, configurable: true, writable: true });
    const step5 = T.currentLang() === 'en';            // <html lang> 为空 → navigator
    Object.defineProperty(globalThis, 'navigator', { value: undefined, configurable: true, writable: true });
    const step6 = T.currentLang() === 'zh';            // 都没有 → 中文
    return step1 && step2 && step3 && step4 && step5 && step6;
  } finally {
    if (navDesc) Object.defineProperty(globalThis, 'navigator', navDesc); else delete globalThis.navigator;
    document.documentElement.lang = saved;
  }
});
unit('i18n 宿主 locale 服务异常时不抛错、退回 <html lang>', () => {
  const detach = T.attachLocaleService({ getSnapshot() { throw new Error('boom'); }, subscribe() { throw new Error('boom'); } });
  try { return T.currentLang() === 'zh'; } finally { detach(); }
});
unit('i18n 数字/日期随语言：票数 万 / K，刷新反馈文案', () => {
  document.documentElement.lang = 'en';
  const en = T.fmtVotes(12345) === '12.3K' && T.fmtVotes(4567) === '4,567' && T.fmtPrice(0) === 'Free'
    && T.refreshFeedback({ reason: 'busy' }).message === T.STRINGS.en['refresh.busy']
    && /^[A-Z][a-z]{2} \d{1,2}$/.test(T.relTime(new Date(Date.now() - 3 * 86400e3).toISOString()));
  document.documentElement.lang = 'zh-CN';
  const zh = T.fmtVotes(12345) === '1.2万' && T.fmtVotes(4567) === '4567' && T.fmtPrice(0) === '免费'
    && T.refreshFeedback({ reason: 'busy' }).message === T.STRINGS.zh['refresh.busy']
    && /^\d{1,2}月\d{1,2}日$/.test(T.relTime(new Date(Date.now() - 3 * 86400e3).toISOString()));
  return en && zh;
});
unit('宿主句式：中文表与 lib/usage.js / lib/index.js 原句一致', () => {
  const hostSource = ['usage.js', 'index.js'].map((f) => readFileSync(new URL(`../lib/${f}`, import.meta.url), 'utf8')).join('\n');
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const missing = Object.keys(T.STRINGS.zh).filter((k) => k.startsWith('host.') && k !== 'host.writeFailed').filter((k) => {
    const pattern = T.STRINGS.zh[k].split(/\{\w+\}/).map(esc).join('\\$\\{[^}]+\\}');
    return !new RegExp(pattern).test(hostSource);
  });
  if (missing.length) throw new Error('宿主已改句式，需同步 HOST_TEXT / host.* 文案：' + missing.join(', '));
  return /快照写盘失败：\$\{/.test(hostSource);
});
unit('宿主句式：中文原样、英文翻译、认不出的原样', () => {
  const vars = { n: '3', ms: '1500', dir: '/tmp/demo', error: 'EACCES', tool: 'Codex CLI' };
  const keys = Object.keys(T.STRINGS.zh).filter((k) => k.startsWith('host.') && k !== 'host.writeFailed');
  const bad = [];
  for (const k of keys) {
    document.documentElement.lang = 'zh-CN';
    const sample = T.t(k, vars);
    if (T.hostText(sample) !== sample) bad.push(`zh:${k}`);
    document.documentElement.lang = 'en';
    if (T.hostText(sample) !== T.t(k, vars)) bad.push(`en:${k}`);
  }
  document.documentElement.lang = 'en';
  const writeEn = T.hostText('快照写盘失败：EACCES') === 'EACCES' && T.hostText('something else') === 'something else';
  document.documentElement.lang = 'zh-CN';
  if (bad.length) throw new Error(bad.join(', '));
  return writeEn && T.hostText('快照写盘失败：EACCES') === 'EACCES' && T.hostText(null) === '';
});
unit('LiveBench 口径后缀：weighted-mean 不重复、equal-mean 用文案', () => T.lbMethodSuffix('weighted-mean') === '' && T.lbMethodSuffix(null) === ''
  && T.lbMethodSuffix('equal-mean') === T.t('lb.subOverallSep') + T.t('lb.method.equal') && T.lbMethodSuffix('x') === T.t('lb.subOverallSep') + 'x');
unit('概览占比一位小数：99.56% 不显示成 100%', () => T.fmtShare(0.9956) === '99.6%' && T.fmtShare(0.9999) === '99.9%' && T.fmtShare(1) === '100%'
  && T.fmtShare(0.004) === '0.4%' && T.fmtShare(0.0004) === '<0.1%' && T.fmtShare(0) === '0%' && T.fmtShare(null) === '—');
unit('概览坐标轴：好看的刻度', () => T.niceStep(3.3e7 / 3) === 2e7 && T.niceStep(7) === 10 && T.niceStep(2.2) === 2.5 && T.niceStep(0) === 1);
unit('概览曲线：单调插值不越界（不冲到 0 以下）', () => {
  const d = T.monotonePath([[0, 100], [10, 0], [20, 100], [30, 100]]);
  const ys = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => Number(m[2]));
  return d.startsWith('M0.0,100.0') && ys.every((y) => y >= 0 && y <= 100);
});
unit('侧栏入口 label 随语言求值（函数形式）', () => {
  const label = icon.options.label;
  if (typeof label !== 'function') return false;
  document.documentElement.lang = 'en';
  const en = label();
  document.documentElement.lang = 'zh-CN';
  return en === 'Model Rank' && label() === '模型排行';
});

const allFailed = failed.concat(unitFailures);
if (allFailed.length) throw new Error(`渲染/单元断言失败：${allFailed.join('、')}`);
console.log(`\n√ 全部断言通过（zh/en 两种界面语言 × 结构断言 + 英文无中文残留 + 纯函数 ${unitTotal} 项）：7 tab / 能力榜 / 本机用量 / 排序·CSV·状态条 / 空态 / aa 回归 / O1 / LB-19 / 抽屉 / i18n`);
