// dsh-model-rank · usage-tools.js
// 本机其它 AI 编程工具的用量日志：目录定位 + 文件发现 + 逐工具解析（纯 Node 内置模块，只读，不上传）。
//
// 各工具的日志位置、token 字段含义与去重口径参考了开源项目 Tokdash
// （https://github.com/JingbiaoMei/Tokdash ，MIT License，Copyright (c) 2026 Jingbiao Mei）
// 的 docs/reference/SUPPORTED_CLIENTS.md 与解析器注释。本文件是独立实现，没有拷贝 Tokdash 的代码。
//
// 产出的事件与 usage.js 的 DSH 事件同一紧凑形状：
//   { t, sid, p, m, i, o, r, w, z, s, k? }
//   t=时间(ms) sid=会话 p=渠道 m=模型 i=未缓存输入 o=输出(含推理) r=缓存读 w=缓存写
//   z=推理输出(o 的子集，只展示不重复计入 total) s=来源工具 id k=跨文件去重键(可选)
// 跨文件去重由 usage.js 统一做：同 k 取 token 总量最大的一条，总量相同取时间最早的一条。
//
// 用户可见的提示句（warnings）全部在 usage.js 里拼，便于 client 的 HOST_TEXT 句式表与测试对齐。

'use strict';

import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

/** 支持的工具（顺序 = 扫描顺序 = 界面默认顺序）。label 是产品名，中英文界面相同。 */
export const TOOLS = Object.freeze([
  { id: 'dsh', label: 'DeepSeek Harness' },
  { id: 'claude', label: 'Claude Code' },
  { id: 'codex', label: 'Codex CLI' },
  { id: 'gemini', label: 'Gemini CLI' },
  { id: 'qwen', label: 'Qwen Code' },
  { id: 'opencode', label: 'OpenCode' },
]);

export const TOOL_IDS = TOOLS.map((tool) => tool.id);

export function toolLabel(id) {
  const hit = TOOLS.find((tool) => tool.id === id);
  return hit ? hit.label : String(id || '');
}

const MAX_DEPTH = 7;

function tok(value) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function timeOf(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string' || !value) return null;
  const n = Date.parse(value);
  return Number.isFinite(n) ? n : null;
}

function obj(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function* jsonLines(text) {
  for (const line of String(text || '').split('\n')) {
    const raw = line.trim();
    if (!raw) continue;
    let value;
    try {
      value = JSON.parse(raw);
    } catch {
      continue; // 半行 / 坏行：跳过，不影响同文件其它记录
    }
    if (obj(value)) yield value;
  }
}

function envValue(env, name) {
  const value = env && typeof env[name] === 'string' ? env[name].trim() : '';
  return value;
}

function uniq(list) {
  return [...new Set(list.filter(Boolean))];
}

// ---------------------------------------------------------------------------
// 目录定位（与各工具自己的环境变量覆盖保持一致）
// ---------------------------------------------------------------------------

/**
 * 各工具的日志根目录。userHome 为空时不扫描任何外部工具（库默认行为，测试安全）；
 * host 侧传入 os.homedir() 与 process.env。
 * @returns {{ claude:string[], codex:string[], gemini:string[], qwen:string[], opencode:string[] }}
 */
export function resolveToolRoots({ userHome = '', env = {} } = {}) {
  const home = typeof userHome === 'string' ? userHome.trim() : '';
  const empty = { claude: [], codex: [], gemini: [], qwen: [], opencode: [] };
  if (!home) return empty;
  const claudeBases = uniq([
    ...envValue(env, 'CLAUDE_CONFIG_DIR').split(',').map((s) => s.trim()),
    join(home, '.claude'),
  ]);
  const codexHome = envValue(env, 'CODEX_HOME') || join(home, '.codex');
  const qwenBase = envValue(env, 'QWEN_RUNTIME_DIR') || envValue(env, 'QWEN_HOME') || join(home, '.qwen');
  const xdgData = envValue(env, 'XDG_DATA_HOME') || join(home, '.local', 'share');
  return {
    claude: claudeBases.map((base) => join(base, 'projects')),
    codex: [join(codexHome, 'sessions'), join(codexHome, 'archived_sessions')],
    gemini: [join(home, '.gemini', 'tmp')],
    qwen: [join(qwenBase, 'projects'), join(qwenBase, 'tmp')],
    opencode: [join(xdgData, 'opencode')],
  };
}

// ---------------------------------------------------------------------------
// 文件发现
// ---------------------------------------------------------------------------

function isDir(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function statFile(path) {
  try {
    const st = statSync(path);
    return st.isFile() ? st : null;
  } catch {
    return null;
  }
}

/** 深度受限的目录遍历；单个子目录读不了只跳过该子树。根目录读不了抛错（由调用方记 warning）。 */
function walk(root, visit) {
  const stack = [{ dir: root, depth: 0 }];
  let first = true;
  while (stack.length) {
    const { dir, depth } = stack.pop();
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      if (first) throw err;
      continue;
    }
    first = false;
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < MAX_DEPTH) stack.push({ dir: path, depth: depth + 1 });
      } else if (entry.isFile()) {
        visit(path, entry.name, dir);
      }
    }
  }
}

const MATCHERS = {
  claude: (name) => name.endsWith('.jsonl'),
  codex: (name) => name.endsWith('.jsonl') || name.endsWith('.jsonl.zst'),
  gemini: (name, dir) => basename(dir) === 'chats' && /^session-.*\.jsonl?$/.test(name),
  qwen: (name, dir) => basename(dir) === 'chats' && name.endsWith('.jsonl'),
};

function fileRecord(tool, kind, path, st, extra = {}) {
  return { tool, kind, path, size: st.size, mtimeMs: Math.floor(st.mtimeMs), zstd: false, ...extra };
}

/**
 * 发现外部工具的日志单元（文件；OpenCode 新版是一个 SQLite 数据库）。
 * @returns {{ files:object[], status:Record<string,{ roots:string[], detected:boolean, errors:string[] }> }}
 */
export function discoverToolFiles(roots) {
  const files = [];
  const status = {};
  for (const tool of ['claude', 'codex', 'gemini', 'qwen', 'opencode']) {
    const list = roots && Array.isArray(roots[tool]) ? roots[tool] : [];
    const present = list.filter(isDir);
    const entry = { roots: present, detected: present.length > 0, errors: [] };
    status[tool] = entry;
    if (tool === 'opencode') {
      for (const dataDir of present) discoverOpencode(dataDir, files, entry);
      continue;
    }
    const match = MATCHERS[tool];
    for (const root of present) {
      try {
        walk(root, (path, name, dir) => {
          if (!match(name, dir)) return;
          const st = statFile(path);
          if (!st) return;
          files.push(fileRecord(tool, tool, path, st, { zstd: name.endsWith('.zst') }));
        });
      } catch (err) {
        entry.errors.push(String((err && err.message) || err));
      }
    }
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { files, status };
}

/**
 * OpenCode：新版只认 <data>/opencode.db（SQLite）；旧版是 storage/message/<session>/<msg>.json。
 * 两者同时存在时只读数据库（旧文件是同一批消息的副本，两边都读会重复计数）。
 */
function discoverOpencode(dataDir, files, entry) {
  const dbPath = join(dataDir, 'opencode.db');
  const db = statFile(dbPath);
  if (db) {
    const wal = statFile(`${dbPath}-wal`);
    files.push({
      tool: 'opencode',
      kind: 'opencode-db',
      path: dbPath,
      // WAL 模式下新写入先落在 -wal：指纹把两者合起来，任何一边变化都触发增量重读
      size: db.size + (wal ? wal.size : 0),
      mtimeMs: Math.floor(Math.max(db.mtimeMs, wal ? wal.mtimeMs : 0)),
      zstd: false,
    });
    return;
  }
  const messageDir = join(dataDir, 'storage', 'message');
  if (!isDir(messageDir)) return;
  try {
    walk(messageDir, (path, name) => {
      if (!name.endsWith('.json')) return;
      const st = statFile(path);
      if (st) files.push(fileRecord('opencode', 'opencode-msg', path, st));
    });
  } catch (err) {
    entry.errors.push(String((err && err.message) || err));
  }
}

// ---------------------------------------------------------------------------
// Claude Code：~/.claude/projects/**/*.jsonl（含 subagents/agent-*.jsonl）
// ---------------------------------------------------------------------------

function totalOf(ev) {
  return ev.i + ev.o + ev.r + ev.w;
}

/**
 * 同一条 assistant 消息会按流式内容块多次写入（同 message.id，usage 累计增长）：
 * 取总量最大的一次；总量相同但拆分不同 = 服务端重新归类了缓存，取后写的一次；完全相同取先写的。
 */
function claudeSupersedes(next, prev) {
  const a = totalOf(next);
  const b = totalOf(prev);
  if (a !== b) return a > b;
  return next.i !== prev.i || next.o !== prev.o || next.r !== prev.r || next.w !== prev.w;
}

export function parseClaudeText(text, fallbackSid = '') {
  const best = new Map();
  const loose = [];
  let sid = fallbackSid;
  for (const rec of jsonLines(text)) {
    if (typeof rec.sessionId === 'string' && rec.sessionId) sid = rec.sessionId;
    const msg = obj(rec.message);
    if (!msg) continue;
    const isAssistant = msg.role === 'assistant' || (msg.role == null && rec.type === 'assistant');
    if (!isAssistant) continue;
    const usage = obj(msg.usage);
    if (!usage) continue;
    const t = timeOf(rec.timestamp);
    if (t === null) continue;
    const model = typeof msg.model === 'string' ? msg.model : '';
    if (model === '<synthetic>') continue; // Claude Code 本地合成的占位消息，不是真实调用
    const ev = {
      t,
      sid,
      p: /^claude/i.test(model) ? 'anthropic' : 'claude-code',
      m: model,
      i: tok(usage.input_tokens),
      o: tok(usage.output_tokens),
      r: tok(usage.cache_read_input_tokens),
      w: tok(usage.cache_creation_input_tokens),
      z: 0,
      s: 'claude',
    };
    if (totalOf(ev) === 0) continue;
    const id = typeof msg.id === 'string' && msg.id ? msg.id : (typeof rec.uuid === 'string' ? rec.uuid : '');
    if (!id) {
      loose.push(ev);
      continue;
    }
    ev.k = `claude:${id}`;
    const prev = best.get(id);
    if (!prev || claudeSupersedes(ev, prev)) best.set(id, ev);
  }
  return [...best.values(), ...loose];
}

// ---------------------------------------------------------------------------
// Codex CLI：~/.codex/sessions/**/rollout-*.jsonl(.zst) + archived_sessions
// ---------------------------------------------------------------------------

const CODEX_COUNTERS = ['input_tokens', 'cached_input_tokens', 'cache_write_input_tokens', 'output_tokens', 'reasoning_output_tokens'];

function codexCounters(snapshot) {
  const out = {};
  for (const field of CODEX_COUNTERS) out[field] = tok(snapshot[field]);
  return out;
}

/**
 * token_count 事件的稳定身份：会话 id + 累计用量 + 本次用量。
 * 恢复（resume）或 fork 时 Codex 会把历史事件原样复制到新 rollout 文件、只改时间戳；
 * 用量状态不变 → 键相同 → 只计一次。缺 total_token_usage 的旧日志返回空（宁可多计也不误合并）。
 */
export function codexEventKey(sessionId, info) {
  const sid = String(sessionId || '').trim();
  const total = obj(info && info.total_token_usage);
  const last = obj(info && info.last_token_usage);
  if (!sid || !total || !last) return '';
  const canonical = JSON.stringify({ sid, total: codexCounters(total), last: codexCounters(last) });
  return `codex:${createHash('sha256').update(canonical).digest('hex').slice(0, 32)}`;
}

function codexForkParent(payload) {
  const ownId = String(payload.id || '');
  const source = obj(payload.source);
  const subagent = source && obj(source.subagent);
  const spawn = subagent && obj(subagent.thread_spawn);
  let parent = spawn && spawn.parent_thread_id ? String(spawn.parent_thread_id) : '';
  if (!parent) {
    for (const field of ['forked_from_id', 'parent_thread_id']) {
      const value = payload[field];
      if (value && String(value) !== ownId) {
        parent = String(value);
        break;
      }
    }
  }
  return { isFork: !!spawn || !!parent, parent };
}

export function parseCodexText(text, fallbackSid = '') {
  const byKey = new Map();
  const loose = [];
  let model = '';
  let firstModel = '';
  let provider = 'openai';
  let ownSid = '';
  let currentSid = '';
  let fork = { isFork: false, parent: '' };
  let sawTurnContext = false;

  for (const rec of jsonLines(text)) {
    const payload = obj(rec.payload) || {};
    if (rec.type === 'turn_context') {
      sawTurnContext = true;
      if (payload.model) {
        model = String(payload.model);
        if (!firstModel) firstModel = model;
      }
    } else if (!sawTurnContext && rec.type === 'event_msg' && payload.type === 'thread_settings_applied') {
      const settings = obj(payload.thread_settings) || {};
      if (settings.model) {
        model = String(settings.model);
        if (!firstModel) firstModel = model;
      }
      if (settings.model_provider_id) provider = String(settings.model_provider_id);
    } else if (rec.type === 'session_meta') {
      if (payload.id) {
        const sid = String(payload.id);
        if (!ownSid) {
          ownSid = sid;
          fork = codexForkParent(payload);
        }
        currentSid = sid;
      }
      if (payload.model_provider) provider = String(payload.model_provider);
    }

    if (rec.type !== 'event_msg' || payload.type !== 'token_count') continue;
    const t = timeOf(rec.timestamp);
    if (t === null) continue;
    const info = obj(payload.info);
    const last = info && obj(info.last_token_usage);
    if (!last) continue;

    // fork 文件开头会回放父会话的历史：把这段回放的键归到父会话名下，与父文件里的原始事件对上。
    let scope = currentSid;
    let replay = false;
    if (fork.isFork && ownSid && currentSid) {
      if (fork.parent) {
        if (currentSid === fork.parent) replay = true;
        else if (currentSid === ownSid && !sawTurnContext) scope = fork.parent;
      } else if (currentSid !== ownSid) {
        replay = true;
      }
    }
    const key = codexEventKey(scope, info);
    if (replay && !key) continue; // 回放段又没有稳定键：无法判重，跳过（它在父文件里已计过）

    const inputAll = tok(last.input_tokens);
    const cached = tok(last.cached_input_tokens);
    const ev = {
      t,
      sid: ownSid || currentSid || fallbackSid,
      p: provider,
      m: model,
      i: Math.max(0, inputAll - cached), // Codex 的 input_tokens 含缓存命中部分
      o: tok(last.output_tokens),         // output_tokens 已含推理输出
      r: cached,
      w: 0,                               // Codex 不单独记缓存写（写入部分已按输入计）
      z: tok(last.reasoning_output_tokens),
      s: 'codex',
    };
    if (totalOf(ev) === 0) continue;
    if (!key) {
      loose.push(ev);
      continue;
    }
    ev.k = key;
    const prev = byKey.get(key);
    if (!prev || ev.t < prev.t) byKey.set(key, ev);
  }

  const out = [...byKey.values(), ...loose];
  // 第一个模型信号之前的事件（fork 回放前缀 / 旧格式）用本文件第一次出现的模型归属，而不是猜默认模型
  for (const ev of out) if (!ev.m) ev.m = firstModel;
  return out;
}

// ---------------------------------------------------------------------------
// Gemini CLI：~/.gemini/tmp/<project>/chats/session-*.json / *.jsonl
// Qwen Code：~/.qwen/projects/<project>/chats/*.jsonl（旧版 ~/.qwen/tmp/...）
// 两者都是 Gemini API 口径：prompt 含缓存命中；thoughts 不含在 candidates/output 里，但按输出价计费。
// ---------------------------------------------------------------------------

function keepBest(map, key, ev) {
  const prev = map.get(key);
  if (!prev || totalOf(ev) > totalOf(prev)) map.set(key, ev);
}

export function parseGeminiText(text, isJsonl, fallbackSid = '') {
  let sid = fallbackSid;
  let messages = [];
  if (isJsonl) {
    for (const rec of jsonLines(text)) {
      if (typeof rec.sessionId === 'string' && rec.sessionId && !rec.type) sid = rec.sessionId;
      messages.push(rec);
    }
  } else {
    const doc = JSON.parse(String(text || '')); // 整个 JSON 坏了 → 抛错，由调用方计入解析失败
    if (obj(doc) && typeof doc.sessionId === 'string' && doc.sessionId) sid = doc.sessionId;
    messages = obj(doc) && Array.isArray(doc.messages) ? doc.messages : [];
  }
  const byId = new Map();
  const loose = [];
  for (const msg of messages) {
    if (!obj(msg) || msg.type !== 'gemini') continue;
    const tokens = obj(msg.tokens);
    if (!tokens) continue;
    const t = timeOf(msg.timestamp);
    if (t === null) continue;
    const input = tok(tokens.input);
    const cached = tok(tokens.cached);
    const thoughts = tok(tokens.thoughts);
    const ev = {
      t,
      sid,
      p: 'google',
      m: typeof msg.model === 'string' ? msg.model : '',
      i: Math.max(0, input - cached),
      o: tok(tokens.output) + thoughts,
      r: cached,
      w: 0,
      z: thoughts,
      s: 'gemini',
    };
    if (totalOf(ev) === 0) continue;
    if (msg.id) {
      ev.k = `gemini:${msg.id}`;
      keepBest(byId, ev.k, ev);
    } else {
      loose.push(ev);
    }
  }
  return [...byId.values(), ...loose];
}

export function parseQwenText(text, fallbackSid = '') {
  const byId = new Map();
  const loose = [];
  for (const rec of jsonLines(text)) {
    if (rec.type !== 'assistant') continue;
    const usage = obj(rec.usageMetadata);
    if (!usage) continue;
    const t = timeOf(rec.timestamp);
    if (t === null) continue;
    const prompt = tok(usage.promptTokenCount);
    const cached = tok(usage.cachedContentTokenCount);
    const thoughts = tok(usage.thoughtsTokenCount);
    const ev = {
      t,
      sid: typeof rec.sessionId === 'string' && rec.sessionId ? rec.sessionId : fallbackSid,
      p: 'qwen-code',
      m: typeof rec.model === 'string' ? rec.model.trim() : '',
      i: Math.max(0, prompt - cached),
      o: tok(usage.candidatesTokenCount) + thoughts,
      r: cached,
      w: 0,
      z: thoughts,
      s: 'qwen',
    };
    if (totalOf(ev) === 0) continue;
    // /branch 会把父会话记录（同 uuid）复制进新文件：uuid 是跨文件去重键
    if (rec.uuid) {
      ev.k = `qwen:${rec.uuid}`;
      keepBest(byId, ev.k, ev);
    } else {
      loose.push(ev);
    }
  }
  return [...byId.values(), ...loose];
}

// ---------------------------------------------------------------------------
// OpenCode：~/.local/share/opencode/opencode.db（SQLite），旧版 storage/message/**/*.json
// ---------------------------------------------------------------------------

/** 一条 OpenCode assistant 消息 → 事件；没有 token 的返回 null。reasoning 单列并按输出价计（与 OpenCode 自身计费一致）。 */
export function opencodeEvent(data, fallbackTime) {
  if (!obj(data)) return null;
  if (data.role && data.role !== 'assistant') return null;
  const tokens = obj(data.tokens);
  if (!tokens) return null;
  const cache = obj(tokens.cache) || {};
  const modelInfo = obj(data.model) || {};
  const time = obj(data.time) || {};
  const t = timeOf(time.created) ?? timeOf(fallbackTime);
  if (t === null) return null;
  const reasoning = tok(tokens.reasoning);
  const ev = {
    t,
    sid: typeof data.sessionID === 'string' ? data.sessionID : '',
    p: String(data.providerID || modelInfo.providerID || 'opencode'),
    m: String(data.modelID || modelInfo.id || ''),
    i: tok(tokens.input),
    o: tok(tokens.output) + reasoning,
    r: tok(cache.read),
    w: tok(cache.write),
    z: reasoning,
    s: 'opencode',
  };
  if (totalOf(ev) === 0) return null;
  if (data.id) ev.k = `opencode:${data.id}`;
  return ev;
}

export function parseOpencodeMessageText(text) {
  const ev = opencodeEvent(JSON.parse(String(text || '')), null);
  return ev ? [ev] : [];
}

let sqliteModule;
/** node:sqlite（Node ≥ 22.13 无需 flag；DSH 桌面版自带 Node 24）。不可用时返回 null。 */
export async function loadSqlite() {
  if (sqliteModule !== undefined) return sqliteModule;
  try {
    const mod = await import('node:sqlite');
    sqliteModule = mod && typeof mod.DatabaseSync === 'function' ? mod : null;
  } catch {
    sqliteModule = null;
  }
  return sqliteModule;
}

/**
 * 只读打开 OpenCode 数据库，取 time_created ≥ sinceMs 的 assistant 消息。
 * v2 库把消息放在 session_message；只有在它里面真的出现 assistant 行时才认它，避免迁移期两张表重复计。
 */
export async function readOpencodeDb(path, sinceMs = 0) {
  const sqlite = await loadSqlite();
  if (!sqlite) {
    const err = new Error('node:sqlite unavailable');
    err.code = 'NO_SQLITE';
    throw err;
  }
  const db = new sqlite.DatabaseSync(path, { readOnly: true });
  try {
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
    let table = 'message';
    if (tables.has('session_message')) {
      const hasAssistant = db.prepare("SELECT 1 AS x FROM session_message WHERE type = 'assistant' LIMIT 1").get();
      if (!tables.has('message') || hasAssistant) table = 'session_message';
    }
    if (!tables.has(table)) return [];
    const sql = table === 'session_message'
      ? "SELECT * FROM session_message WHERE type = 'assistant' AND time_created >= ?"
      : 'SELECT * FROM message WHERE time_created >= ?';
    const out = [];
    for (const row of db.prepare(sql).all(Math.max(0, Math.floor(sinceMs)))) {
      let data;
      try {
        data = JSON.parse(String(row.data || ''));
      } catch {
        continue;
      }
      if (obj(data) && !data.id && row.id) data.id = row.id;
      if (obj(data) && !data.sessionID && row.session_id) data.sessionID = row.session_id;
      const ev = opencodeEvent(data, Number(row.time_created));
      if (ev) out.push(ev);
    }
    return out;
  } finally {
    db.close();
  }
}

/** 会话 id 兜底：文件名去扩展名（Claude/Qwen 文件名本身就是会话 uuid）。 */
export function sidOfPath(path) {
  return basename(path).replace(/\.jsonl(\.zst)?$|\.json$/, '');
}
