#!/usr/bin/env node
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import http from "node:http";
import { BlockList, isIP } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const SELF = realpathSync(fileURLToPath(import.meta.url));
const REPO = resolve(dirname(SELF), "../..");

function loadEnv(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    process.env[m[1]] = v;
  }
}
loadEnv(join(REPO, ".env"));

const env = process.env;
const SITE = (env.WRITER_SITE_URL || "https://spamcheck.mihb.site").replace(/\/+$/, "");
const TOKEN = env.WRITER_TOKEN || "";
const PORT = Number(env.WRITER_PORT || 7691);
const HOME = env.WRITER_HOME || join(homedir(), ".local/share/spamcheck-writer");
const WORK = join(HOME, "work");
const LOGS = join(HOME, "logs");
const STATE = join(HOME, "state.json");
const SESSIONS = join(HOME, "sessions.json");
const CLAUDE = env.WRITER_CLAUDE || "claude";
const CLAUDE_MODEL = env.WRITER_MODEL || "claude-sonnet-5-5";
const AGY = env.WRITER_AGY || "agy";
const AGY_MODEL = env.WRITER_FALLBACK_MODEL || "gemini-4-hydrogen-high";
const ENGINE_TIMEOUT = 25 * 60e3;
const SKILL_DIR = env.WRITER_SKILL_DIR || join(homedir(), "dotfile/agents/skills/spamcheck-writer");
const TG = env.TELEGRAM_BOT_TOKEN || "";
const TG_CHAT = env.TELEGRAM_CHAT_ID || "";

for (const d of [WORK, LOGS]) mkdirSync(d, { recursive: true });

const vnDay = (ms = Date.now()) => new Date(ms + 7 * 3600e3).toISOString().slice(0, 10);
const log = (msg) => {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.error(line);
  appendFileSync(join(LOGS, `${vnDay()}.log`), `${line}\n`);
};
const state = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {});
const saveState = (patch) => writeFileSync(STATE, JSON.stringify({ ...state(), ...patch }, null, 2));
const die = (msg) => {
  console.error(`spamcheck-writer: ${msg}`);
  process.exit(1);
};

async function api(method, path, body) {
  if (!TOKEN) die("thiếu WRITER_TOKEN trong .env");
  const tries = method === "GET" || path.startsWith("/sessions/") ? 4 : 1;
  const send = () =>
    fetch(`${SITE}/api/v1/writer${path}`, {
      method,
      headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
  let res;
  for (let i = 1; !res; i++) {
    try {
      res = await send();
    } catch (err) {
      if (i >= tries) throw err;
      await new Promise((r) => setTimeout(r, i * 3000));
    }
  }
  if (res.status === 204) return null;
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${json?.error?.code ?? ""} ${json?.error?.message ?? ""}`.trim());
  return json?.data;
}

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function telegram(method, body) {
  if (!TG || !TG_CHAT) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${TG}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(method === "getUpdates" ? 70000 : 15000),
    });
    const json = await res.json();
    if (!json.ok) log(`telegram ${method}: ${json.description}`);
    return json.ok ? json.result : null;
  } catch (err) {
    log(`telegram ${method}: ${err.message}`);
    return null;
  }
}

const notify = (html, extra = {}) => telegram("sendMessage", { chat_id: TG_CHAT, text: html, parse_mode: "HTML", disable_web_page_preview: true, ...extra });
const adminLink = (id) => `${SITE}/admin?tab=articles&id=${id}`;

function exec(bin, args, extraEnv = {}) {
  return new Promise((done) => {
    const child = spawn(bin, args, { cwd: WORK, env: { ...env, ...extraEnv }, stdio: ["ignore", "pipe", "pipe"], detached: true });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const kill = (signal) => {
      try {
        process.kill(-child.pid, signal);
      } catch {}
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill("SIGTERM");
      setTimeout(() => kill("SIGKILL"), 10000).unref();
    }, ENGINE_TIMEOUT);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (code) => {
      clearTimeout(timer);
      done({ code, stdout, stderr, timedOut });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      done({ code: -1, stdout, stderr: err.message, timedOut });
    });
  });
}

const skillHint = `Skill nằm ở ${join(SKILL_DIR, "SKILL.md")}, đọc trực tiếp file này trước khi làm.`;
const logRun = (name, code, out) => appendFileSync(join(LOGS, `${vnDay()}.log`), `--- ${name} exit ${code} ---\n${out}\n`);

async function runClaude(args, prompt, extraEnv, dirs) {
  const allowed = ["Skill", "WebSearch", "WebFetch", "Read", "Write", "Edit", "Glob", "Grep", "Bash(spamcheck-writer:*)", "Bash(date:*)"];
  const text = `${prompt}\n\n${skillHint} Đọc trang web bằng WebFetch; phiên không có tool WebFetch thì dùng agent web-fetch.`;
  const full = [...args, "-p", text, "--model", CLAUDE_MODEL, "--strict-mcp-config", "--allowedTools", allowed.join(","), "--permission-mode", "acceptEdits"];
  for (const d of dirs) full.push("--add-dir", d);
  log(`claude ${CLAUDE_MODEL} ${args.join(" ")}`);
  const r = await exec(CLAUDE, full, extraEnv);
  const out = `${r.stdout}${r.stderr}`;
  logRun("claude", r.code, out);
  return { code: r.code, out, timedOut: r.timedOut };
}

async function runAgy(conversation, prompt, extraEnv, dirs) {
  mkdirSync(join(WORK, ".agents"), { recursive: true });
  writeFileSync(join(WORK, ".agents/mcp_config.json"), JSON.stringify({ mcpServers: { writer: { command: process.execPath, args: [SELF, "mcp"] } } }, null, 2));
  const settings = { toolPermission: "request-review", permissions: { allow: ["mcp(writer/*)"], deny: ["command(*)"] } };
  const text = `${prompt}

Cách làm việc trong phiên này:
- ${skillHint}
- Không có shell. Mỗi lệnh \`spamcheck-writer X Y\` trong skill là một lần gọi tool MCP spamcheck_writer (server writer) với args ["X", "Y"]. WebFetch là tool MCP fetch_url (server writer), WebSearch là search_web.
- Chỉ ghi file trong ${[WORK, ...dirs].join(", ")}.
- Không tạo implementation_plan hay artifact, không hỏi lại; làm tới khi xong rồi trả lời trực tiếp.`;
  const full = ["-p", text, "--model", AGY_MODEL, "--mode", "accept-edits", "--sandbox", "--settings", JSON.stringify(settings), "--output-format", "json"];
  for (const d of dirs) full.push("--add-dir", d);
  if (conversation) full.push("--conversation", conversation);
  log(`agy ${AGY_MODEL}${conversation ? ` --conversation ${conversation}` : ""}`);
  const r = await exec(AGY, full, extraEnv);
  let json = null;
  try {
    json = JSON.parse(r.stdout.slice(r.stdout.indexOf("{")));
  } catch {}
  const out = json ? json.response || json.error || r.stderr : `${r.stdout}${r.stderr}`;
  const code = r.code === 0 && json?.status !== "SUCCESS" ? 1 : r.code;
  logRun("agy", code, json?.denied_actions ? `${out}\nbị từ chối: ${JSON.stringify(json.denied_actions)}` : out);
  return { code, out, timedOut: r.timedOut, conversation: json?.conversation_id };
}

const agentSessions = () => (existsSync(SESSIONS) ? JSON.parse(readFileSync(SESSIONS, "utf8")) : {});
const saveAgentSession = (id, value) => {
  const { [id]: _, ...rest } = agentSessions();
  writeFileSync(SESSIONS, JSON.stringify(Object.fromEntries([...Object.entries(rest).slice(-59), [id, value]]), null, 2));
};

function failReason(r) {
  if (r.timedOut) return `quá ${ENGINE_TIMEOUT / 60e3} phút`;
  if (r.code === 0) return "chạy xong nhưng không ra kết quả";
  return r.out.trim().split("\n").pop().slice(0, 200) || `exit ${r.code}`;
}

async function runAgent({ session, fresh = false, prompt, handoff = "", extraEnv = {}, dirs = [], done }) {
  const ok = done ?? ((r) => r.code === 0);
  const known = agentSessions()[session] ?? (fresh ? {} : { engine: "claude", id: session });
  const restart = fresh ? prompt : `Đây là phiên mới, không có ngữ cảnh trước đó. ${handoff}\n\n${prompt}`;

  let r;
  if (known.engine === "claude") {
    r = await runClaude(["--resume", known.id], prompt, extraEnv, dirs);
    if (/No conversation found/.test(r.out)) known.engine = null;
  }
  let claudeId = known.id;
  if (known.engine !== "claude") {
    claudeId = fresh && !known.id ? session : randomUUID();
    r = await runClaude(["--session-id", claudeId], restart, extraEnv, dirs);
  }
  if (await ok(r)) {
    saveAgentSession(session, { engine: "claude", id: claudeId });
    return { ...r, ok: true };
  }

  const claudeReason = failReason(r);
  log(`claude lỗi: ${claudeReason}; chuyển sang agy ${AGY_MODEL}`);
  await notify(`↪️ Claude lỗi (${esc(claudeReason)}), chuyển sang ${esc(AGY_MODEL)}.`);
  const resume = known.engine === "agy" ? known.id : null;
  r = await runAgy(resume, resume ? prompt : restart, extraEnv, dirs);
  if (await ok(r)) {
    saveAgentSession(session, { engine: "agy", id: r.conversation });
    return { ...r, ok: true };
  }
  return { ...r, ok: false, reason: `claude: ${claudeReason}; agy: ${failReason(r)}` };
}

const PRIVATE_NETS = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16]]) PRIVATE_NETS.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10]]) PRIVATE_NETS.addSubnet(net, bits, "ipv6");

async function assertPublic(url) {
  if (!/^https?:$/.test(url.protocol)) throw new Error("chỉ đọc được link http(s)");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true });
  if (addresses.some((a) => PRIVATE_NETS.check(a.address, a.family === 6 ? "ipv6" : "ipv4"))) throw new Error("không đọc địa chỉ nội bộ");
}

const MAX_PAGE_CHARS = 40_000;
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

async function readPage(link) {
  let url = new URL(link);
  let res;
  for (let hop = 0; ; hop++) {
    await assertPublic(url);
    res = await fetch(url, { redirect: "manual", headers: { "user-agent": "Mozilla/5.0 (compatible; spamcheck-writer/1.0)", accept: "text/html,application/json,text/plain" }, signal: AbortSignal.timeout(30000) });
    const next = res.status >= 300 && res.status < 400 && res.headers.get("location");
    if (!next) break;
    if (hop >= 5) throw new Error("chuyển hướng quá nhiều lần");
    url = new URL(next, url);
  }
  const type = res.headers.get("content-type") ?? "";
  if (!/text|json|xml/.test(type)) throw new Error(`HTTP ${res.status}, không phải trang văn bản (${type})`);
  let text = await res.text();
  if (/html/.test(type)) {
    const title = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? "";
    text = text
      .replace(/<(script|style|noscript|svg|head|nav|footer|iframe)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<img\b[^>]*?\bsrc=["']([^"']+)["'][^>]*>/gi, " [ảnh: $1] ")
      .replace(/<a\b[^>]*?\bhref=["'](https?:[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, "$2 ($1) ")
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ");
    text = `${title}\n\n${text}`
      .replace(/&#(x?)([0-9a-f]+);/gi, (m, hex, n) => {
        const code = parseInt(n, hex ? 16 : 10);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
      })
      .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
      .replace(/[ \t\r]+/g, " ")
      .replace(/ ?\n[\n ]*/g, "\n");
  }
  return `HTTP ${res.status} ${url}\n${text.slice(0, MAX_PAGE_CHARS)}${text.length > MAX_PAGE_CHARS ? "\n[đã cắt bớt]" : ""}`;
}

const MCP_COMMANDS = ["context", "propose", "submit", "image", "article", "feedback"];
const MCP_TOOLS = [
  {
    name: "spamcheck_writer",
    description: `Chạy CLI spamcheck-writer. args là mảng tham số, phần tử đầu là một trong: ${MCP_COMMANDS.join(", ")}. Ví dụ ["submit", "bai.md", "--job", "3"].`,
    inputSchema: { type: "object", properties: { args: { type: "array", items: { type: "string" }, minItems: 1 } }, required: ["args"] },
  },
  {
    name: "fetch_url",
    description: "Đọc nội dung văn bản của một trang web hoặc API JSON công khai.",
    inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
  },
];

async function callMcpTool(name, input) {
  if (name === "fetch_url") return { text: await readPage(String(input.url)) };
  if (name !== "spamcheck_writer") throw new Error(`không có tool ${name}`);
  const list = (Array.isArray(input.args) ? input.args : []).map(String);
  if (!MCP_COMMANDS.includes(list[0])) throw new Error(`lệnh phải là một trong: ${MCP_COMMANDS.join(", ")}`);
  const r = await exec(process.execPath, [SELF, ...list]);
  return { text: `${r.stdout}${r.stderr}`.trim(), isError: r.code !== 0 };
}

const IMAGE_LICENSES = ["CC0", "Public domain", "CC BY", "CC BY-SA", "CC BY-ND", "Pexels", "Unsplash", "Pixabay", "Freepik", "StockSnap", "Burst", "Kaboompics"];
const MAX_IMAGE_BYTES = 1_500_000;

function flags(args) {
  const out = {};
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith("--")) continue;
    const key = args[i].slice(2);
    out[key] = args[i + 1] && !args[i + 1].startsWith("--") ? args[++i] : true;
  }
  return out;
}

function parseFrontmatter(raw) {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) die("file .md phải có frontmatter --- ... ---");
  const meta = { sources: [] };
  let inSources = false;
  for (const line of m[1].split("\n")) {
    if (/^sources:\s*$/.test(line)) {
      inSources = true;
      continue;
    }
    const src = line.match(/^\s+-\s+(.+?)\s*\|\s*(https?:\/\/\S+)\s*$/);
    if (inSources && src) {
      meta.sources.push({ title: src[1], url: src[2] });
      continue;
    }
    const kv = line.match(/^([a-z_]+):\s*(.*)$/);
    if (kv) {
      inSources = false;
      meta[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
    }
  }
  return { meta, body: m[2].trim() };
}

const verdictOf = (out) => out.trim().split("\n").map((l) => l.replace(/[*`]/g, "").trim()).filter((l) => /^(PUBLISH$|HOLD:)/.test(l)).pop() ?? "";

const mcpSend = (msg) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...msg })}\n`);

const cmds = {
  async context() {
    console.log(JSON.stringify(await api("GET", "/context"), null, 2));
  },

  async propose(file) {
    if (!file) die("dùng: spamcheck-writer propose <topics.json>");
    const topics = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(topics) || topics.length < 1 || topics.length > 5) die("topics.json phải là mảng 1–5 chủ đề");
    const day = env.WRITER_DAY || state().day || vnDay();
    const sessionId = env.WRITER_SESSION_ID || state().session_id;
    const used = topics.map((t) => t.topic_id).filter(Number.isInteger);
    await api("PUT", `/sessions/${day}`, { session_id: sessionId, topics, status: "proposed", used_topic_ids: used });
    const lines = topics.map((t, i) => `<b>${i + 1}. ${esc(t.title)}</b>${t.angle ? `\n${esc(t.angle)}` : ""}${t.why ? `\n<i>${esc(t.why)}</i>` : ""}`);
    const sent = await notify(`📝 Chủ đề bài viết ${day}\n\n${lines.join("\n\n")}\n\nBấm số để chọn, hoặc nhắn chủ đề khác để agent viết. 10h chưa có lựa chọn thì agent tự chọn; 15h bài chưa được duyệt/comment thì agent soát lỗi rồi tự đăng.`, {
      reply_markup: { inline_keyboard: [topics.map((_, i) => ({ text: String(i + 1), callback_data: `pick:${day}:${i + 1}` }))] },
    });
    console.log(sent ? "đã gửi Telegram" : "đã lưu đề xuất (Telegram chưa cấu hình)");
  },

  async submit(file, ...rest) {
    if (!file) die("dùng: spamcheck-writer submit <bai.md> [--job <id>]");
    const { meta, body } = parseFrontmatter(readFileSync(file, "utf8"));
    const jobIdx = rest.indexOf("--job");
    const jobId = jobIdx >= 0 ? Number(rest[jobIdx + 1]) : Number(meta.job_id || env.WRITER_JOB_ID || 0) || undefined;
    const payload = {
      title: meta.title,
      description: meta.description ?? "",
      content_md: body,
      sources: meta.sources,
      topic: meta.topic,
      note: meta.note,
      locale: meta.locale === "en" ? "en" : "vi",
      session_day: meta.session_day || env.WRITER_DAY || state().day,
      ...(meta.category ? { category: meta.category } : {}),
      ...(meta.cover_image_id ? { cover_image_id: Number(meta.cover_image_id) } : {}),
      ...(meta.parent_id ? { parent_id: Number(meta.parent_id) } : {}),
      ...(jobId ? { job_id: jobId } : {}),
    };
    const article = meta.article_id
      ? await api("PUT", `/articles/${Number(meta.article_id)}`, payload)
      : await api("POST", "/articles", payload);
    console.log(JSON.stringify({ id: article.id, slug: article.slug, category: article.category_slug, revision: article.revision, status: article.status, admin: adminLink(article.id) }));
  },

  async image(...args) {
    const f = flags(args);
    if (!f.url || !f.source || !f.license || !f["license-url"] || !f.alt) {
      die(`dùng: spamcheck-writer image --url <link ảnh trực tiếp> --source <trang chứa ảnh> --license <${IMAGE_LICENSES.join("|")}> --license-url <trang ghi giấy phép> --author "<tác giả>" --alt "<mô tả ảnh>"`);
    }
    if (!IMAGE_LICENSES.includes(f.license)) die(`chỉ nhận ảnh có giấy phép dùng lại: ${IMAGE_LICENSES.join(", ")}. Ảnh báo chí/không rõ giấy phép thì bỏ, tìm ảnh khác`);
    const res = await fetch(f.url, { headers: { "user-agent": "spamcheck-writer/1.0 (+https://spamcheck.mihb.site)" }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) die(`tải ảnh lỗi HTTP ${res.status}`);
    const type = res.headers.get("content-type") ?? "";
    if (!/^image\/(jpeg|png|webp)/.test(type)) die(`không phải ảnh JPEG/PNG/WebP (${type})`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_IMAGE_BYTES) die(`ảnh ${Math.round(buf.byteLength / 1024)} KB > 1500 KB: dùng bản thumbnail (Wikimedia: link /thumb/…/1200px-…, Pexels/Unsplash: ?w=1200)`);
    const dir = join(WORK, "images");
    mkdirSync(dir, { recursive: true });
    const local = join(dir, `${Date.now()}.${type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg"}`);
    writeFileSync(local, buf);
    const img = await api("POST", "/images", {
      data_base64: buf.toString("base64"),
      alt: String(f.alt),
      source_url: String(f.source),
      image_url: String(f.url),
      license: String(f.license),
      license_url: String(f["license-url"]),
      author: f.author === true || !f.author ? "" : String(f.author),
    });
    console.log(JSON.stringify({ id: img.id, markdown: img.markdown, cover_frontmatter: `cover_image_id: ${img.id}`, file: local }));
  },

  async article(id) {
    console.log(JSON.stringify(await api("GET", `/articles/${Number(id)}`), null, 2));
  },

  async jobs() {
    console.log(JSON.stringify(await api("GET", "/jobs?status=pending"), null, 2));
  },

  async feedback(day) {
    console.log(JSON.stringify(await api("GET", `/feedback?day=${day || vnDay()}`), null, 2));
  },

  async daily() {
    const day = vnDay();
    const existing = await api("GET", `/sessions/${day}`).catch(() => null);
    if (existing?.topics?.length && existing.status !== "failed") return log(`daily: phiên ${day} đã có (${existing.status}), bỏ qua`);
    const sessionId = randomUUID();
    saveState({ day, session_id: sessionId });
    await api("PUT", `/sessions/${day}`, { session_id: sessionId, topics: [], status: "proposed" });
    const prompt = `Dùng skill spamcheck-writer, làm BƯỚC 1 (đề xuất 3 chủ đề) cho ngày ${day}. Kết thúc bằng lệnh spamcheck-writer propose.`;
    const r = await runAgent({
      session: sessionId,
      fresh: true,
      prompt,
      extraEnv: { WRITER_DAY: day, WRITER_SESSION_ID: sessionId },
      done: async () => Boolean((await api("GET", `/sessions/${day}`)).topics?.length),
    });
    if (!r.ok) {
      await api("PUT", `/sessions/${day}`, { status: "failed" }).catch(() => {});
      await notify(`⚠️ Agent viết bài ${day} không đề xuất được chủ đề (${esc(r.reason)}). Xem log ${esc(join(LOGS, `${day}.log`))}`);
    }
  },

  async pick(n, day = vnDay()) {
    const choice = Number(n);
    const s = await api("GET", `/sessions/${day}`);
    if (!Number.isInteger(choice) || choice < 1 || choice > s.topics.length) throw new Error(`chủ đề ${n} không hợp lệ`);
    if (s.status !== "proposed") return log(`pick: phiên ${day} đang ${s.status}, bỏ qua`);
    await api("PUT", `/sessions/${day}`, { chosen: choice, status: "writing" });
    const topic = s.topics[choice - 1];
    await write(day, s.session_id, `Admin chọn chủ đề số ${choice}: "${topic.title}".`, topic.title, `spamcheck-writer pick ${choice} ${day}`);
  },

  async suggest(day, title) {
    const s = await api("GET", `/sessions/${day}`).catch(() => null);
    if (s && s.status !== "proposed" && s.status !== "failed") return "taken";
    if (s?.status === "proposed" && !s.topics?.length) return "busy";
    const fresh = !s?.topics?.length;
    const sessionId = fresh ? randomUUID() : s.session_id;
    if (fresh) saveState({ day, session_id: sessionId });
    const topics = [...(s?.topics ?? []), { title, why: "Admin gợi ý qua Telegram" }];
    await api("PUT", `/sessions/${day}`, { session_id: sessionId, topics, chosen: topics.length, status: "writing" });
    const intro = fresh ? "Đây là phiên mới: chạy spamcheck-writer context trước để tránh trùng bài cũ. " : "";
    await write(day, sessionId, `${intro}Admin gợi ý chủ đề: "${title}". Giữ ý admin, tự đặt góc viết và từ khoá.`, title, "", fresh);
    return "ok";
  },

  async autopick() {
    const day = vnDay();
    const s = await api("GET", `/sessions/${day}`).catch(() => null);
    if (s?.article_id || s?.status === "writing" || s?.status === "done") return log(`autopick: phiên ${day} đang ${s.status}, bỏ qua`);
    const { queued_topics: queued } = await api("GET", "/context");
    const sessionId = s?.topics?.length ? s.session_id : randomUUID();
    const fresh = !s?.topics?.length;
    if (fresh) saveState({ day, session_id: sessionId });
    if (queued.length) {
      const t = queued[0];
      log(`autopick: viết chủ đề admin gợi ý #${t.id}`);
      const topics = [...(s?.topics ?? []), { title: t.title, angle: t.note, why: "Admin gợi ý trong /admin", topic_id: t.id }];
      await api("PUT", `/sessions/${day}`, { session_id: sessionId, topics, chosen: topics.length, status: "writing", used_topic_ids: [t.id] });
      const note = t.note ? ` Ghi chú của admin: "${t.note}".` : "";
      return write(day, sessionId, `${fresh ? "Đây là phiên mới: chạy spamcheck-writer context trước để tránh trùng bài cũ. " : ""}Admin gợi ý chủ đề: "${t.title}".${note}`, t.title, "", fresh);
    }
    log("autopick: chưa ai chọn hay gợi ý, agent tự chọn");
    await api("PUT", `/sessions/${day}`, { session_id: sessionId, ...(fresh ? { topics: [] } : {}), status: "writing" });
    const intro = fresh
      ? "Sáng nay chưa có đề xuất chủ đề và admin không chọn/gợi ý gì. Làm nhanh BƯỚC 1 (spamcheck-writer context + tìm tin 7 ngày) nhưng không chạy propose: tự chọn 1 chủ đề tốt nhất."
      : "Đã 10h, admin không chọn và không gợi ý chủ đề nào. Xem lại các chủ đề đã đề xuất trong phiên này và tin mới trong sáng nay, tự chọn 1 chủ đề người đọc đang tìm nhiều nhất và chưa trùng bài cũ (có thể là chủ đề mới nếu có tin nóng hơn).";
    await write(day, sessionId, `${intro} Ghi lý do chọn vào note của bài.`, "chủ đề agent tự chọn", "spamcheck-writer autopick", fresh);
  },

  async autopublish(day = vnDay()) {
    const s = await api("GET", `/sessions/${day}`).catch(() => null);
    if (!s?.article_id) return log(`autopublish: ${day} chưa có bài, bỏ qua`);
    const d = await api("GET", `/articles/${s.article_id}`);
    const a = d.article;
    const touched = d.comments.length > 0 || d.revisions.some((r) => r.author === "admin") || d.jobs.some((j) => j.status === "pending" || j.status === "running");
    if (a.status !== "review" || touched) return log(`autopublish: bài #${a.id} đang ${a.status}${touched ? ", admin đã xử lý" : ""}, bỏ qua`);
    log(`autopublish: soát lỗi bài #${a.id}`);
    const prompt = `Bạn là agent soát lỗi độc lập, không phải người viết. Bài #${a.id} (bản ${a.revision}) đến 15h chưa được admin duyệt hay comment. Dùng skill spamcheck-writer, làm BƯỚC 5 (soát lỗi trước khi tự đăng) cho bài #${a.id}: lấy bài bằng spamcheck-writer article ${a.id}, kiểm theo danh sách trong skill, sửa ngay các lỗi, nếu có sửa thì ghi file .md có article_id: ${a.id} và note liệt kê lỗi đã sửa rồi chạy spamcheck-writer submit <file>. Không tự đăng bài. Dòng cuối cùng của câu trả lời phải là đúng "PUBLISH" nếu bài đủ tốt để đăng, hoặc "HOLD: <lý do>" nếu còn lỗi nghiêm trọng không tự sửa được.`;
    const r = await runAgent({ session: randomUUID(), fresh: true, prompt, extraEnv: { WRITER_DAY: day }, done: (x) => x.code === 0 && verdictOf(x.out) !== "" });
    const verdict = r.ok ? verdictOf(r.out) : "";
    if (verdict !== "PUBLISH") {
      const why = r.ok ? verdict.slice(5).trim() : `agent soát lỗi không xong (${r.reason})`;
      log(`autopublish: giữ bài #${a.id}: ${why}`);
      return notify(`⏸ Chưa tự đăng bài <a href="${adminLink(a.id)}">${esc(a.title)}</a>: ${esc(why)}`);
    }
    try {
      const pub = await api("POST", `/articles/${a.id}/publish`);
      log(`autopublish: đã đăng bài #${a.id} bản ${pub.revision}`);
      await notify(`🤖 Agent đã soát lỗi và tự đăng: <a href="${SITE}/bai-viet/${pub.slug}">${esc(pub.title)}</a>\nSửa lại trong admin: <a href="${adminLink(a.id)}">mở bài</a>`);
    } catch (err) {
      log(`autopublish: không đăng bài #${a.id}: ${err.message}`);
      await notify(`⏸ Không tự đăng bài <a href="${adminLink(a.id)}">${esc(a.title)}</a>: ${esc(err.message)}`);
    }
  },

  async job(id) {
    const job = await api("GET", `/jobs/${Number(id)}`);
    if (job.status !== "pending") return log(`job ${id} đang ${job.status}, bỏ qua`);
    await api("PATCH", `/jobs/${job.id}`, { status: "running" });
    const a = job.article;
    let sessionId = null;
    if (a.session_day) sessionId = (await api("GET", `/sessions/${a.session_day}`).catch(() => null))?.session_id ?? null;
    let prompt;
    if (job.kind === "revise") {
      const comments = job.payload.comments
        .map((c, i) => `${i + 1}. ${c.quote ? `Đoạn: "${c.quote}"\n   Ý kiến: ` : "Chung: "}${c.body}`)
        .join("\n");
      prompt = `Admin vừa review bài #${a.id} (bản ${a.revision}) và gửi các comment:\n${comments}\n\nDùng skill spamcheck-writer, làm BƯỚC 3 (sửa bài): lấy bản hiện tại bằng spamcheck-writer article ${a.id}, sửa theo từng comment, ghi file .md có article_id: ${a.id} và note tóm tắt đã sửa gì, rồi chạy spamcheck-writer submit <file> --job ${job.id}.`;
    } else {
      prompt = `Admin muốn bản tiếng Anh của bài #${a.id}. Dùng skill spamcheck-writer, làm BƯỚC 4 (dịch): lấy bài bằng spamcheck-writer article ${a.id}, viết bản en tự nhiên cho người đọc quốc tế (giữ nguồn), frontmatter locale: en và parent_id: ${a.id}, rồi chạy spamcheck-writer submit <file> --job ${job.id}.`;
    }
    const r = await runAgent({
      session: sessionId ?? randomUUID(),
      fresh: !sessionId,
      prompt,
      extraEnv: { WRITER_DAY: a.session_day ?? vnDay(), WRITER_JOB_ID: String(job.id) },
      done: async () => (await api("GET", `/jobs/${job.id}`)).status === "done",
    });
    if (r.ok) await notify(`✅ Agent đã ${job.kind === "revise" ? "sửa" : "dịch"} bài: <a href="${adminLink(a.id)}">${esc(a.title)}</a>`);
    else {
      await api("PATCH", `/jobs/${job.id}`, { status: "failed", error: r.reason.slice(0, 500) });
      await notify(`⚠️ Agent không xử lý được job #${job.id} cho bài <a href="${adminLink(a.id)}">${esc(a.title)}</a>`);
    }
  },

  async improve(day = vnDay()) {
    const fb = await api("GET", `/feedback?day=${day}`);
    if (!fb.comments.length && !fb.admin_edits.length && !fb.decisions.length) return log(`improve: ${day} không có phản hồi, bỏ qua`);
    const file = join(WORK, `feedback-${day}.json`);
    writeFileSync(file, JSON.stringify(fb, null, 2));
    const prompt = `Đọc phản hồi của admin ngày ${day} trong ${file} (comment, chỗ admin tự sửa: so before_* với bản sau, bài được duyệt/từ chối). Rút ra quy tắc viết bài tổng quát (không ghi chi tiết riêng của một bài) và cập nhật ${join(SKILL_DIR, "SKILL.md")} mục "Bài học từ admin": thêm quy tắc mới, gộp/sửa quy tắc trùng hoặc mâu thuẫn, giữ cả file ngắn gọn. Không sửa file khác. Cuối cùng in đúng 3–5 gạch đầu dòng tóm tắt thay đổi.`;
    const r = await runAgent({ session: randomUUID(), fresh: true, prompt, dirs: [SKILL_DIR] });
    if (!r.ok) return notify(`⚠️ Chưa cập nhật được skill viết bài từ phản hồi ${day} (${esc(r.reason)}).`);
    const root = await git(["-C", SKILL_DIR, "rev-parse", "--show-toplevel"]);
    const changed = await git(["-C", SKILL_DIR, "status", "--porcelain", "--", "."]);
    if (!changed.trim()) return notify(`📚 Skill viết bài ${day}: không có thay đổi.`);
    await git(["-C", SKILL_DIR, "add", "--", "."]);
    await git(["-C", root.trim(), "commit", "-q", "-m", `spamcheck-writer: tự cải thiện skill từ phản hồi ${day}`, "--", SKILL_DIR]);
    const stat = await git(["-C", root.trim(), "show", "--stat", "--format=%h", "HEAD"]);
    const summary = r.out.trim().split("\n").filter((l) => /^\s*[-•*]/.test(l)).slice(-5).join("\n");
    await notify(`📚 Đã cập nhật skill viết bài từ phản hồi ${day}\n${esc(summary)}\n<code>${esc(stat.trim().split("\n")[0])}</code>`);
  },

  async mcp() {
    for await (const line of createInterface({ input: process.stdin })) {
      if (!line.trim()) continue;
      const { id, method, params } = JSON.parse(line);
      if (id === undefined) continue;
      if (method === "initialize") mcpSend({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "spamcheck-writer", version: "1.0.0" } } });
      else if (method === "ping") mcpSend({ id, result: {} });
      else if (method === "tools/list") mcpSend({ id, result: { tools: MCP_TOOLS } });
      else if (method === "tools/call") {
        callMcpTool(params.name, params.arguments ?? {})
          .catch((err) => ({ text: err.cause?.message ?? err.message, isError: true }))
          .then(({ text, isError = false }) => mcpSend({ id, result: { content: [{ type: "text", text }], isError } }));
      } else mcpSend({ id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  },

  async server() {
    if (!TOKEN) die("thiếu WRITER_TOKEN trong .env");
    let chain = Promise.resolve();
    const queued = new Set();
    const enqueue = (label, fn) => {
      if (queued.has(label)) return;
      queued.add(label);
      chain = chain.then(fn).catch((err) => log(`${label}: ${err.message}`)).finally(() => queued.delete(label));
    };
    const drain = async () => {
      try {
        for (const j of await api("GET", "/jobs?status=pending")) enqueue(`job:${j.id}`, () => cmds.job(j.id));
      } catch (err) {
        log(`drain: ${err.message}`);
      }
    };
    http
      .createServer((req, res) => {
        if (req.method === "GET" && req.url === "/healthz") return res.end("ok");
        if (req.method !== "POST" || req.url !== "/jobs") return res.writeHead(404).end();
        if ((req.headers.authorization ?? "") !== `Bearer ${TOKEN}`) return res.writeHead(401).end();
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          const id = Number(JSON.parse(body || "{}").id);
          if (!Number.isInteger(id) || id <= 0) return res.writeHead(400).end();
          log(`nhận job ${id}`);
          enqueue(`job:${id}`, () => cmds.job(id));
          res.writeHead(202).end();
        });
      })
      .listen(PORT, "127.0.0.1", () => log(`server :${PORT}, site ${SITE}`));
    await drain();
    setInterval(drain, 10 * 60e3);
    if (!TG || !TG_CHAT) return log("Telegram chưa cấu hình, không nghe nút chọn chủ đề");
    let offset = state().tg_offset ?? 0;
    for (;;) {
      const updates = await telegram("getUpdates", { offset, timeout: 50, allowed_updates: ["callback_query", "message"] });
      if (!updates) {
        await new Promise((r) => setTimeout(r, 5000));
        continue;
      }
      for (const u of updates) {
        offset = u.update_id + 1;
        saveState({ tg_offset: offset });
        const msg = u.message;
        if (msg?.text && String(msg.chat?.id) === String(TG_CHAT)) {
          const text = msg.text.trim();
          if (/^[1-5]$/.test(text)) enqueue(`pick:${vnDay()}`, () => cmds.pick(text, vnDay()));
          else if (text.length >= 5 && !text.startsWith("/")) {
            const day = vnDay();
            enqueue(`pick:${day}`, async () => {
              const r = await cmds.suggest(day, text.slice(0, 200));
              if (r === "taken") await notify("Hôm nay agent đã có chủ đề. Thêm chủ đề cho ngày sau trong /admin → Bài viết → Chủ đề.");
              if (r === "busy") await notify("Agent đang đề xuất chủ đề, đợi tin nhắn chủ đề rồi nhắn lại.");
            });
          }
          continue;
        }
        const q = u.callback_query;
        const m = q?.data?.match(/^pick:(\d{4}-\d{2}-\d{2}):(\d)$/);
        if (!m || String(q.message?.chat?.id) !== String(TG_CHAT)) continue;
        await telegram("answerCallbackQuery", { callback_query_id: q.id, text: `Đã chọn chủ đề ${m[2]}` });
        enqueue(`pick:${m[1]}`, () => cmds.pick(m[2], m[1]));
      }
    }
  },
};

async function write(day, sessionId, intro, label, retry, fresh = false) {
  await notify(`✍️ Đang viết: <b>${esc(label)}</b>`);
  const prompt = `${intro} Dùng skill spamcheck-writer, làm BƯỚC 2 (viết bài) rồi gửi bằng spamcheck-writer submit.`;
  const { topics } = await api("GET", `/sessions/${day}`);
  let articleId = null;
  const r = await runAgent({
    session: sessionId,
    fresh,
    prompt,
    handoff: `Chạy spamcheck-writer context trước để tránh trùng bài cũ. Các chủ đề đã có trong ngày ${day}: ${JSON.stringify(topics)}`,
    extraEnv: { WRITER_DAY: day, WRITER_SESSION_ID: sessionId },
    done: async () => Boolean((articleId = (await api("GET", `/sessions/${day}`)).article_id)),
  });
  if (r.ok) return notify(`✅ Bài nháp đã sẵn sàng: <a href="${adminLink(articleId)}">mở trong admin</a>`);
  await api("PUT", `/sessions/${day}`, { status: "failed" }).catch(() => {});
  await notify(`⚠️ Agent chưa gửi được bài ${day} (${esc(r.reason)}).${retry ? ` Gửi lại: ${esc(retry)}` : ""}`);
}

function git(args) {
  return new Promise((done, fail) => {
    const child = spawn("git", args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => (code === 0 ? done(out) : fail(new Error(`git ${args.join(" ")}: ${out}`))));
  });
}

const [cmd, ...args] = process.argv.slice(2);
if (!cmds[cmd]) {
  console.error("spamcheck-writer <context|propose|image|submit|article|jobs|feedback|daily|pick|suggest|autopick|autopublish|job|improve|server>");
  process.exit(1);
}
await cmds[cmd](...args).catch((err) => die(err.message));
