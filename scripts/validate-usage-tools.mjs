// dsh-model-rank · scripts/validate-usage-tools.mjs
// 本机其它 AI 编程工具的用量统计（lib/usage-tools.js + lib/usage.js 聚合）离线回归。
// 用 scripts/fixtures/usage-tools/ 下的小型日志在 TEMP 里搭一个假的用户主目录，完全不碰真实数据：
//   - 解析：Claude Code / Codex CLI（含 .jsonl.zst）/ Gemini CLI（.json + .jsonl）/ Qwen Code / OpenCode（旧版消息文件 + SQLite）；
//   - 去重：Claude 流式多次写入取最终值、跨文件同 message.id 只计一次；Codex 恢复副本与 fork 回放只计一次；
//           Gemini 同 id、Qwen /branch 复制的同 uuid 只计一次；OpenCode 数据库与旧文件同时存在时只读数据库；
//   - 价格：用快照里 AA 价格按 normKey 口径匹配（含日期后缀），匹配不到为 null（无价格），新模型进快照后自动有价；
//   - 报告形状：byTool / views / byModel.tools / byDay.tools / sources.tools；
//   - 容错：缺失工具不报错、坏文件只计入该工具的 failed 并给 warning、目录不可读给 warning、增量缓存。
// 当前运行时缺 zstd（Node < 22.15）或 node:sqlite 时，对应用例改为断言「跳过 + warning」。
//
// 运行：node scripts/validate-usage-tools.mjs     退出码 0 = 全部通过
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import zlib from 'node:zlib'

import { canDecodeZstd, createUsageReporter, resolveToolRoots } from '../lib/usage.js'
import { loadSqlite, parseClaudeText, parseCodexText } from '../lib/usage-tools.js'

const FIX = new URL('./fixtures/usage-tools/', import.meta.url);
const fixture = (name) => readFileSync(new URL(name, FIX), 'utf8');
const NOW = Date.parse('2026-11-01T10:00:00.000Z'); // Asia/Shanghai 2026-11-01 18:00
const ZSTD = canDecodeZstd();
const SQLITE = await loadSqlite();

let failures = 0;
let checks = 0;
function check(ok, message) {
  checks += 1;
  if (ok) console.log(`  √ ${message}`);
  else {
    failures += 1;
    console.error(`  × ${message}`);
  }
}
function eq(actual, expected, message) {
  const ok = Object.is(actual, expected);
  check(ok, ok ? message : `${message}（期望 ${expected}，实际 ${actual}）`);
}
function close(actual, expected, message, tolerance = 1e-9) {
  const ok = typeof actual === 'number' && Math.abs(actual - expected) <= tolerance;
  check(ok, ok ? message : `${message}（期望 ≈${expected}，实际 ${actual}）`);
}

function put(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

const aaRow = (slug, name, input, output, cacheHit) => ({ slug, name, provider: 'Demo', intelligence: 50, price: { input, output, cacheHit } });
const SNAPSHOT = {
  fetchedAt: '2026-11-01T00:00:00.000Z',
  aa: {
    models: [
      aaRow('claude-opus-5-5', 'Claude Opus 5.5 (Max, Default Fallback)', 4, 20, 0.2),
      aaRow('claude-haiku-5-5', 'Claude Haiku 5.5 (Max)', 0.1, 0.5, 0.01),
      aaRow('claude-sonnet-5-5', 'Claude Sonnet 5.5', 2, 10, 0.1),
      aaRow('gpt-6-2-astra', 'GPT-6.2 Astra', 1.25, 10, 0.125),
      aaRow('gemini-4-neon', 'Gemini 4 Neon', 1, 5, 0.25),
    ],
  },
  usage: { weekly: [] },
  arena: { rows: [] },
};

// ---------------------------------------------------------------------------
// 搭假主目录
// ---------------------------------------------------------------------------
const root = mkdtempSync(join(tmpdir(), 'dsh-usage-tools-'));
const home = join(root, 'home');
const dshHome = join(home, '.dsh');
put(join(dshHome, 'sessions', 'session-d1', 'session.jsonl'), [
  JSON.stringify({ type: 'request/header', seq: 1, time: Date.parse('2026-11-01T06:00:00Z'), data: { header: { config: { provider: 'demo', model: 'gpt-6.2-astra' } } } }),
  JSON.stringify({ type: 'assistant/message', seq: 2, time: Date.parse('2026-11-01T06:00:01Z'), data: { turn: 1, step: 1, usage: { inputTokens: 10, outputTokens: 5 } } }),
].join('\n') + '\n');
const claudeMain = join(home, '.claude', 'projects', '-demo-proj', 'aaaa-1111.jsonl');
put(claudeMain, fixture('claude-main.jsonl'));
put(join(home, '.claude', 'projects', '-demo-proj', 'aaaa-1111', 'subagents', 'agent-1.jsonl'), fixture('claude-subagent.jsonl'));
put(join(home, '.codex', 'sessions', '2026', '11', '01', 'rollout-2026-11-01T01-00-00-s1.jsonl'), fixture('codex-s1.jsonl'));
put(join(home, '.codex', 'archived_sessions', 'rollout-2026-11-01T03-00-00-s1.jsonl'), fixture('codex-s1-resume.jsonl'));
put(join(home, '.codex', 'sessions', '2026', '11', '01', 'rollout-2026-11-01T04-00-00-s3.jsonl'), fixture('codex-s3-fork.jsonl'));
const s2Path = join(home, '.codex', 'sessions', '2026', '10', '30', 'rollout-2026-10-30T05-00-00-s2.jsonl.zst');
put(s2Path, ZSTD ? zlib.zstdCompressSync(Buffer.from(fixture('codex-s2.jsonl'))) : Buffer.from('placeholder'));
put(join(home, '.gemini', 'tmp', 'abc', 'chats', 'session-1.json'), fixture('gemini-session-1.json'));
put(join(home, '.gemini', 'tmp', 'abc', 'chats', 'session-2.jsonl'), fixture('gemini-session-2.jsonl'));
put(join(home, '.gemini', 'tmp', 'abc', 'notes.json'), '{"not":"a chat"}'); // 不在 chats/ 下：不应被当成日志
put(join(home, '.qwen', 'projects', '-demo', 'chats', 'chat-1.jsonl'), fixture('qwen-chat-1.jsonl'));
put(join(home, '.qwen', 'projects', '-demo', 'chats', 'chat-2.jsonl'), fixture('qwen-chat-2-branch.jsonl'));
put(join(home, '.local', 'share', 'opencode', 'storage', 'message', 'ses_1', 'msg_0.json'), fixture('opencode-msg_0.json'));
put(join(home, '.local', 'share', 'opencode', 'storage', 'message', 'ses_1', 'msg_1.json'), fixture('opencode-msg_1.json'));

const cacheFile = join(root, 'cache', 'usage-cache.json');
const reporter = (opts = {}) => createUsageReporter({
  home: dshHome, userHome: home, env: {}, cacheFile, memoryTtlMs: 0, now: () => NOW, ...opts,
});
const byTool = (report, range = 'all') => new Map(report.ranges[range].byTool.map((row) => [row.tool, row]));
const byModel = (report, range = 'all') => new Map(report.ranges[range].byModel.map((row) => [row.model, row]));

// 期望值（与 fixtures 对应；推导见各段注释）
const CLAUDE = 1400 + 2150 + 25;          // msg_A 最终写入 1400；msg_B 两个文件只计一次 2150；子代理 msg_D 25
const CODEX_S1 = 1050 + 1600 + 1600;      // = s1 最终累计 4000 + 250（恢复副本里重复的两条只计一次）
const CODEX_FORK = 110;                   // fork 文件回放的 s1 历史不重复计，只算它自己的一次调用
const CODEX_S2 = 440;                     // .jsonl.zst
const CODEX = CODEX_S1 + CODEX_FORK + (ZSTD ? CODEX_S2 : 0);
const GEMINI = 1150 + 220 + 330;          // gm1 在两个文件里只计一次
const QWEN = 570 + 110;                   // q1 被 /branch 复制，只计一次
const OPENCODE = 500;                     // 旧版消息文件；user 消息无 token
const DSH = 15;
const TOTAL = DSH + CLAUDE + CODEX + GEMINI + QWEN + OPENCODE;

console.log(`\n[1] 解析 / 去重 / 聚合（zstd ${ZSTD ? '可用' : '不可用'}，node:sqlite ${SQLITE ? '可用' : '不可用'}）`);
const first = await reporter().report({ snapshot: SNAPSHOT });
const tools = byTool(first);
eq(first.totals.totalTokens, TOTAL, '全部工具合计 totalTokens');
eq(tools.get('claude')?.totalTokens, CLAUDE, 'Claude Code：流式写入取最终值、跨文件同 message.id 只计一次、<synthetic>/坏行/零用量跳过');
eq(tools.get('claude')?.calls, 3, 'Claude Code 调用数 = 3');
eq(first.views.claude?.totals.sessions, 1, 'Claude Code 子代理记录归到同一会话');
eq(tools.get('codex')?.totalTokens, CODEX, `Codex CLI：恢复副本 + fork 回放去重${ZSTD ? '，.jsonl.zst 已解压' : '（.zst 跳过）'}`);
eq(tools.get('codex')?.calls, ZSTD ? 5 : 4, 'Codex CLI 调用数');
eq(tools.get('gemini')?.totalTokens, GEMINI, 'Gemini CLI：.json + .jsonl，同 id 只计一次');
eq(tools.get('qwen')?.totalTokens, QWEN, 'Qwen Code：/branch 复制的 uuid 只计一次');
eq(tools.get('opencode')?.totalTokens, OPENCODE, 'OpenCode 旧版消息文件');
eq(tools.get('dsh')?.totalTokens, DSH, 'DSH 自己的会话照常统计');
eq(first.ranges.all.byTool.reduce((sum, row) => sum + row.totalTokens, 0), TOTAL, 'byTool 之和 = 合计');
check(first.sources.sessions.duplicates >= 6, `跨文件重复记录被识别（${first.sources.sessions.duplicates} 条）`);

const gm1 = byModel(first).get('gemini-4-neon');
eq(first.views.gemini?.totals.cacheReadTokens, 400, 'Gemini：tokens.input 含缓存，cached 拆到缓存读');
eq(first.views.gemini?.totals.reasoningTokens, 50, 'Gemini：thoughts 记为推理');
eq(first.views.gemini?.totals.outputTokens, 150 + 20 + 30, 'Gemini：thoughts 按输出计入（candidates 不含 thoughts）');
eq(first.views.qwen?.totals.inputTokens, 400 + 100, 'Qwen：promptTokenCount 含缓存，已扣除');
eq(first.views.codex?.totals.inputTokens, 800 + 500 + 1500 + 100 + (ZSTD ? 400 : 0), 'Codex：input_tokens 含缓存命中，已扣除');
eq(first.views.codex?.totals.reasoningTokens, 10 + 20, 'Codex：reasoning_output_tokens 单列（已含在 output 里）');
eq(first.views.opencode?.totals.cacheWriteTokens, 50, 'OpenCode：cache.write 计入缓存写');

console.log('\n[2] 价格自动跟随快照（AA）');
const models = byModel(first);
const opus = models.get('claude-opus-5-5-20261015');
eq(opus?.priceSource, 'aa', '带日期后缀的 claude-opus-5-5-20261015 匹配到 AA 的 claude-opus-5-5');
close(opus?.estimatedCostUsd, 0.0104, 'Opus 费用 = 100×4 + 1000×4（缓存写按输入价）+ 300×20，每百万');
eq(models.get('claude-sonnet-5')?.estimatedCostUsd, null, '快照里没有的 claude-sonnet-5：费用 null（界面显示「无价格」）');
eq(models.get('claude-sonnet-5')?.priceSource, null, '没有价格时 priceSource = null，不猜价');
eq(models.get('qwen4-max')?.estimatedCostUsd, null, 'qwen4-max 不在快照：无价格');
close(gm1?.estimatedCostUsd, 0.0022, 'Gemini 费用 = 输入 1 / 缓存 0.25 / 输出 5（thoughts 按输出价）');
const astra = models.get('gpt-6.2-astra');
check(astra && astra.tools[0] === 'codex' && astra.tools.includes('dsh'), 'gpt-6.2-astra 同时来自 Codex 和 DSH：tools 按用量排序');
close(first.views.codex?.ranges.all.byModel.find((m) => m.model === 'gpt-6.2-astra')?.estimatedCostUsd, 0.0064, 'Codex 视图里 gpt-6.2-astra 的费用（缓存命中按 cacheHit 价）', 1e-4);
close(first.views.opencode?.totals.estimatedCostUsd, 0.0008, 'OpenCode 费用（reasoning 按输出价）', 1e-4);

console.log('\n[2b] 概览 / 每日活跃需要的数据：缓存节省、小时桶、日历');
close(first.views.gemini?.totals.cacheSavingsUsd, 400 * (1 - 0.25) / 1e6, 'Gemini 缓存节省 = 缓存读 ×（输入价 − 缓存命中价）', 1e-4);
eq(models.get('claude-sonnet-5')?.cacheSavingsUsd, null, '无价格的模型没有缓存节省（null，不猜）');
check(typeof first.totals.cacheSavingsUsd === 'number' && first.totals.cacheSavingsUsd > 0, '合计缓存节省是正数');
eq(first.byHour.length, 168, 'byHour：近 7 天 168 个小时桶');
const d7StartMs = Date.parse('2026-10-26T00:00:00.000Z') - 8 * 3_600_000;
eq(first.byHour[0].t, d7StartMs, 'byHour 从近 7 天第一天的 0 点（Asia/Shanghai）开始');
check(first.byHour.every((b, i) => b.t === d7StartMs + i * 3_600_000), 'byHour 连续、每小时一个');
eq(first.byHour.reduce((sum, b) => sum + b.totalTokens, 0), first.ranges.d7.metrics.totalTokens, 'byHour 之和 = 近 7 天合计');
eq(first.byHour.reduce((sum, b) => sum + b.calls, 0), first.ranges.d7.metrics.calls, 'byHour 调用数之和 = 近 7 天调用数');
check(first.byHour.every((b) => Object.values(b.tools).reduce((x, y) => x + y, 0) === b.totalTokens), 'byHour 每小时按工具拆分之和 = 该小时合计');
eq(first.views.codex?.byHour.reduce((sum, b) => sum + b.totalTokens, 0), first.views.codex?.ranges.d7.metrics.totalTokens, 'Codex 视图的 byHour 之和 = Codex 近 7 天');
eq(first.calendar.reduce((sum, d) => sum + d.tokens, 0), first.totals.totalTokens, 'calendar 之和 = 全部历史合计');
eq(first.calendar.reduce((sum, d) => sum + d.calls, 0), first.totals.calls, 'calendar 消息数之和 = 全部调用数');
check(first.calendar.every((d, i) => i === 0 || first.calendar[i - 1].day < d.day), 'calendar 按日期升序、不重复');
check(first.calendar.every((d) => d.tokens > 0 || d.calls > 0), 'calendar 只列有用量的日子');
if (ZSTD) {
  eq(models.get('gpt-6.1-sol')?.estimatedCostUsd, null, '新模型 gpt-6.1-sol 还没进快照：无价格');
  const newer = { ...SNAPSHOT, fetchedAt: '2026-11-02T00:00:00.000Z', aa: { models: [...SNAPSHOT.aa.models, aaRow('gpt-6-1-sol', 'GPT-6.1 Sol', 2, 8, 0.2)] } };
  const repriced = await reporter().report({ snapshot: newer });
  close(byModel(repriced).get('gpt-6.1-sol')?.estimatedCostUsd, (400 * 2 + 40 * 8) / 1e6, '快照加入 gpt-6.1-sol 后自动有价，不用改插件', 1e-4);
  eq(repriced.sources.sessions.reparsed, 0, '换快照只重新匹配价格，不重新解析日志');
}

console.log('\n[3] 报告形状');
check(['today', 'd7', 'd30', 'all'].every((r) => Array.isArray(first.ranges[r].byTool)), 'ranges.*.byTool 存在');
check(first.ranges.all.byModel.every((m) => Array.isArray(m.tools) && m.tools.length > 0), 'byModel 每行带来源工具 tools');
check(first.byDay.every((d) => d.tools && typeof d.tools === 'object'), 'byDay 每天带按工具的 tokens');
eq(first.byDay.find((d) => d.day === '2026-10-30')?.tools.claude, 2150, 'byDay[2026-10-30].tools.claude = msg_B');
check(Object.keys(first.views).sort().join() === ['claude', 'codex', 'dsh', 'gemini', 'opencode', 'qwen'].sort().join(), 'views 覆盖所有有用量的工具');
check(Object.values(first.views).every((v) => v.totals && v.ranges && v.ranges.all && Array.isArray(v.byDay)), 'views.* 与根报告同形状（totals / ranges / byDay）');
const srcTools = new Map(first.sources.tools.map((t) => [t.id, t]));
check(['dsh', 'claude', 'codex', 'gemini', 'qwen', 'opencode'].every((id) => srcTools.get(id)?.detected === true), 'sources.tools：六个工具都检测到');
eq(srcTools.get('gemini')?.files, 2, 'Gemini 只认 chats/session-*.json(l)，旁边的 notes.json 不算');
eq(first.warnings.length, ZSTD ? 0 : 1, `正常数据无 warning（缺 zstd 时只有 Codex 跳过一条）${first.warnings.length ? '：' + first.warnings.join(' | ') : ''}`);
eq(first.ranges.today.byTool.find((t) => t.tool === 'claude')?.totalTokens, 1400 + 25, '今日范围只含今天的 Claude 调用');

console.log('\n[4] 增量缓存');
const warm = await reporter().report({ snapshot: SNAPSHOT });
eq(warm.sources.sessions.reparsed, 0, '第二次读取不重新解析任何文件');
eq(warm.totals.totalTokens, TOTAL, '缓存命中时合计不变');
appendFileSync(claudeMain, JSON.stringify({
  type: 'assistant', sessionId: 'aaaa-1111', timestamp: '2026-11-01T07:00:00.000Z',
  message: { id: 'msg_E', role: 'assistant', model: 'claude-opus-5-5', usage: { input_tokens: 7, output_tokens: 3 } },
}) + '\n');
const appended = await reporter().report({ snapshot: SNAPSHOT });
eq(appended.sources.sessions.reparsed, 1, '追加写入只重新解析变化的那一个文件');
eq(appended.totals.totalTokens, TOTAL + 10, '新增调用计入，已有调用不重复');

console.log('\n[5] 坏文件 / 缺失工具 / 目录不可读');
put(join(home, '.gemini', 'tmp', 'abc', 'chats', 'session-bad.json'), '{"sessionId": "broken", "messages": [');
if (ZSTD) put(join(home, '.codex', 'sessions', '2026', '11', '02', 'rollout-bad.jsonl.zst'), Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 1, 2, 3]));
const bad = await reporter().report({ snapshot: SNAPSHOT });
eq(bad.totals.totalTokens, TOTAL + 10, '坏文件不影响任何工具的已有统计');
check(bad.warnings.includes('Gemini CLI：1 个日志文件解析失败，已跳过且不影响其它工具'), '坏 Gemini 文件 → 只给该工具的 warning');
if (ZSTD) check(bad.warnings.includes('Codex CLI：1 个日志文件解析失败，已跳过且不影响其它工具'), '坏 .zst → Codex 的 warning');
eq(bad.sources.tools.find((t) => t.id === 'gemini')?.failed, 1, 'sources.tools.gemini.failed = 1');

const lonelyHome = join(root, 'lonely');
put(join(lonelyHome, '.claude', 'projects', 'p', 's.jsonl'), fixture('claude-subagent.jsonl'));
mkdirSync(join(lonelyHome, '.dsh', 'sessions'), { recursive: true });
const lonely = await createUsageReporter({ home: join(lonelyHome, '.dsh'), userHome: lonelyHome, env: {}, cacheFile: join(root, 'lonely-cache.json'), memoryTtlMs: 0, now: () => NOW })
  .report({ snapshot: SNAPSHOT });
eq(lonely.totals.totalTokens, 2150 + 25, '只装了 Claude Code：照常统计');
eq(lonely.warnings.length, 0, '没装的工具不产生 warning（在 sources.tools 里标 detected=false）');
check(lonely.sources.tools.filter((t) => t.id !== 'claude' && t.id !== 'dsh').every((t) => t.detected === false && t.files === 0), '缺失工具 detected=false');
check(Object.keys(lonely.views).join() === 'claude', '缺失工具没有 views');

const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
if (!isRoot && process.platform !== 'win32') {
  const locked = join(home, '.qwen', 'projects');
  chmodSync(locked, 0o000);
  try {
    const denied = await reporter().report({ snapshot: SNAPSHOT });
    check(denied.warnings.some((w) => w.startsWith('Qwen Code 日志目录遍历失败（') && w.endsWith('），该工具用量可能不完整')), '目录不可读 → 该工具的遍历失败 warning');
    eq(byTool(denied).get('claude')?.totalTokens, CLAUDE + 10, '目录不可读不影响其它工具');
  } finally {
    chmodSync(locked, 0o755);
  }
}

const noHome = await createUsageReporter({ home: dshHome, cacheFile: join(root, 'nohome-cache.json'), memoryTtlMs: 0, now: () => NOW }).report({ snapshot: SNAPSHOT });
eq(noHome.totals.totalTokens, DSH, '库默认（不传 userHome）只统计 DSH，测试不会扫到真实主目录');

console.log('\n[6] 目录定位与环境变量覆盖');
const roots = resolveToolRoots({ userHome: '/h', env: { CODEX_HOME: '/x/codex', CLAUDE_CONFIG_DIR: '/c1,/c2', QWEN_HOME: '/q', XDG_DATA_HOME: '/xdg' } });
eq(roots.codex[0], '/x/codex/sessions', 'CODEX_HOME 覆盖 Codex 目录');
eq(roots.claude.join(), '/c1/projects,/c2/projects,/h/.claude/projects', 'CLAUDE_CONFIG_DIR（逗号分隔）+ 默认 ~/.claude');
eq(roots.qwen[0], '/q/projects', 'QWEN_HOME 覆盖 Qwen 目录');
eq(roots.opencode[0], '/xdg/opencode', 'XDG_DATA_HOME 覆盖 OpenCode 数据目录');
eq(resolveToolRoots({ userHome: '' }).claude.length, 0, 'userHome 为空不扫描任何外部工具');

console.log('\n[7] 解析器单元');
const claudeEvents = parseClaudeText(fixture('claude-main.jsonl'));
eq(claudeEvents.length, 2, 'Claude 单文件：msg_A（取最终写入）+ msg_B');
eq(claudeEvents.find((e) => e.k === 'claude:msg_A')?.o, 300, 'msg_A 输出取最终写入的 300');
const forkEvents = parseCodexText(fixture('codex-s3-fork.jsonl'));
const parentEvents = parseCodexText(fixture('codex-s1.jsonl'));
check(forkEvents.filter((e) => parentEvents.some((p) => p.k === e.k)).length === 2, 'fork 文件回放的两条与父会话同键');
eq(parentEvents.find((e) => e.t === Date.parse('2026-11-01T01:00:01.000Z'))?.m, 'gpt-6.2-astra', '首个 turn_context 之前的调用用本文件第一个模型归属');

console.log(`\n[8] OpenCode SQLite（${SQLITE ? '运行' : '当前运行时没有 node:sqlite，断言降级 warning'}）`);
const dbHome = join(root, 'dbhome');
const dataDir = join(dbHome, '.local', 'share', 'opencode');
mkdirSync(join(dbHome, '.dsh', 'sessions'), { recursive: true });
put(join(dataDir, 'storage', 'message', 'ses_1', 'msg_1.json'), fixture('opencode-msg_1.json')); // 有数据库时旧文件不读
const dbPath = join(dataDir, 'opencode.db');
const msg = (id, created, input, output) => JSON.stringify({ id, sessionID: 'ses_db', role: 'assistant', modelID: 'claude-sonnet-5-5', providerID: 'anthropic', time: { created }, tokens: { input, output, reasoning: 0, cache: { read: 0, write: 0 } } });
const dbReporter = () => createUsageReporter({ home: join(dbHome, '.dsh'), userHome: dbHome, env: {}, cacheFile: join(root, 'db-cache.json'), memoryTtlMs: 0, now: () => NOW });
if (SQLITE) {
  const db = new SQLITE.DatabaseSync(dbPath);
  db.exec('CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER, time_updated INTEGER, data TEXT)');
  const insert = db.prepare('INSERT INTO message (id, session_id, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?)');
  insert.run('m_old', 'ses_db', NOW - 5 * 86_400_000, NOW, msg('m_old', NOW - 5 * 86_400_000, 1000, 100));
  insert.run('m_recent', 'ses_db', NOW - 2 * 3_600_000, NOW, msg('m_recent', NOW - 2 * 3_600_000, 200, 0));
  insert.run('u_1', 'ses_db', NOW - 3_600_000, NOW, JSON.stringify({ id: 'u_1', role: 'user', time: { created: NOW - 3_600_000 } }));
  db.close();
  const dbFirst = await dbReporter().report({ snapshot: SNAPSHOT });
  eq(dbFirst.totals.totalTokens, 1100 + 200, '数据库：两条 assistant 消息，旧版消息文件被忽略');
  const db2 = new SQLITE.DatabaseSync(dbPath);
  db2.prepare('UPDATE message SET data = ? WHERE id = ?').run(msg('m_recent', NOW - 2 * 3_600_000, 200, 50), 'm_recent');
  db2.prepare('INSERT INTO message (id, session_id, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?)').run('m_new', 'ses_db', NOW - 600_000, NOW, msg('m_new', NOW - 600_000, 30, 3));
  db2.close();
  utimesSync(dbPath, new Date(), new Date(Date.now() + 5000));
  const dbSecond = await dbReporter().report({ snapshot: SNAPSHOT });
  eq(dbSecond.totals.totalTokens, 1100 + 250 + 33, '增量读：补写完的消息更新而不重复，新消息计入，旧消息沿用缓存');
  eq(dbSecond.totals.calls, 3, '数据库增量后调用数 = 3');
} else {
  writeFileSync(dbPath, 'SQLite format 3\u0000');
  const dbFirst = await dbReporter().report({ snapshot: SNAPSHOT });
  check(dbFirst.warnings.includes('当前运行时不支持 node:sqlite，已跳过 OpenCode 数据库（升级到 Node ≥ 22.13 可恢复）'), '没有 node:sqlite → 跳过 OpenCode 数据库并给 warning');
  eq(dbFirst.totals.totalTokens, 0, '数据库跳过时不回退去读旧版消息文件（避免口径混用）');
}

if (!ZSTD) {
  console.log('\n[9] 运行时缺 zstd');
  const r = await reporter({ cacheFile: join(root, 'nozstd-cache.json') }).report({ snapshot: SNAPSHOT });
  check(r.warnings.some((w) => /^当前 Node 运行时缺少 zstd 解压能力，已跳过 \d+ 个 Codex CLI 压缩日志/.test(w)), 'Codex .zst 跳过并给 warning');
}

rmSync(root, { recursive: true, force: true });
console.log(`\n断言 ${checks} 项，失败 ${failures} 项`);
if (failures) process.exit(1);
console.log('√ validate-usage-tools 全部通过');
