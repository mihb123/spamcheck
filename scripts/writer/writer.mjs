#!/usr/bin/env node
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(realpathSync(fileURLToPath(import.meta.url))), "../..");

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
const CLAUDE = env.WRITER_CLAUDE || "claude";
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
  const res = await fetch(`${SITE}/api/v1/writer${path}`, {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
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

function runClaude(args, prompt, extraEnv = {}) {
  return new Promise((done) => {
    const allowed = ["Skill", "WebSearch", "WebFetch", "Read", "Write", "Edit", "Glob", "Grep", "Bash(spamcheck-writer:*)", "Bash(date:*)"];
    const full = [...args, "-p", prompt, "--allowedTools", allowed.join(","), "--permission-mode", "acceptEdits"];
    if (env.WRITER_MODEL) full.push("--model", env.WRITER_MODEL);
    log(`claude ${args.join(" ")}`);
    const child = spawn(CLAUDE, full, { cwd: WORK, env: { ...env, ...extraEnv }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => {
      appendFileSync(join(LOGS, `${vnDay()}.log`), `--- claude exit ${code} ---\n${out}\n`);
      done({ code, out });
    });
    child.on("error", (err) => done({ code: -1, out: err.message }));
  });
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
    const r = await runClaude(["--session-id", sessionId], prompt, { WRITER_DAY: day, WRITER_SESSION_ID: sessionId });
    const s = await api("GET", `/sessions/${day}`).catch(() => null);
    if (r.code !== 0 || !s?.topics?.length) {
      await api("PUT", `/sessions/${day}`, { status: "failed" }).catch(() => {});
      await notify(`⚠️ Agent viết bài ${day} không đề xuất được chủ đề (exit ${r.code}). Xem log ${esc(join(LOGS, `${day}.log`))}`);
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
    const r = await runClaude(["--session-id", randomUUID()], prompt, { WRITER_DAY: day });
    const verdict = r.out.trim().split("\n").filter((l) => /^\s*(PUBLISH|HOLD:)/.test(l)).pop()?.trim() ?? "";
    if (r.code !== 0 || !verdict.startsWith("PUBLISH")) {
      const why = verdict.startsWith("HOLD:") ? verdict.slice(5).trim() : `agent soát lỗi không xong (exit ${r.code})`;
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
    const resume = sessionId ? ["--resume", sessionId] : ["--session-id", randomUUID()];
    let prompt;
    if (job.kind === "revise") {
      const comments = job.payload.comments
        .map((c, i) => `${i + 1}. ${c.quote ? `Đoạn: "${c.quote}"\n   Ý kiến: ` : "Chung: "}${c.body}`)
        .join("\n");
      prompt = `Admin vừa review bài #${a.id} (bản ${a.revision}) và gửi các comment:\n${comments}\n\nDùng skill spamcheck-writer, làm BƯỚC 3 (sửa bài): lấy bản hiện tại bằng spamcheck-writer article ${a.id}, sửa theo từng comment, ghi file .md có article_id: ${a.id} và note tóm tắt đã sửa gì, rồi chạy spamcheck-writer submit <file> --job ${job.id}.`;
    } else {
      prompt = `Admin muốn bản tiếng Anh của bài #${a.id}. Dùng skill spamcheck-writer, làm BƯỚC 4 (dịch): lấy bài bằng spamcheck-writer article ${a.id}, viết bản en tự nhiên cho người đọc quốc tế (giữ nguồn), frontmatter locale: en và parent_id: ${a.id}, rồi chạy spamcheck-writer submit <file> --job ${job.id}.`;
    }
    const r = await runClaude(resume, prompt, { WRITER_DAY: a.session_day ?? vnDay(), WRITER_JOB_ID: String(job.id) });
    const after = await api("GET", `/jobs/${job.id}`);
    if (after.status === "done") await notify(`✅ Agent đã ${job.kind === "revise" ? "sửa" : "dịch"} bài: <a href="${adminLink(a.id)}">${esc(a.title)}</a>`);
    else {
      await api("PATCH", `/jobs/${job.id}`, { status: "failed", error: `claude exit ${r.code}: ${r.out.slice(-500)}` });
      await notify(`⚠️ Agent không xử lý được job #${job.id} cho bài <a href="${adminLink(a.id)}">${esc(a.title)}</a>`);
    }
  },

  async improve(day = vnDay()) {
    const fb = await api("GET", `/feedback?day=${day}`);
    if (!fb.comments.length && !fb.admin_edits.length && !fb.decisions.length) return log(`improve: ${day} không có phản hồi, bỏ qua`);
    const file = join(WORK, `feedback-${day}.json`);
    writeFileSync(file, JSON.stringify(fb, null, 2));
    const prompt = `Đọc phản hồi của admin ngày ${day} trong ${file} (comment, chỗ admin tự sửa: so before_* với bản sau, bài được duyệt/từ chối). Rút ra quy tắc viết bài tổng quát (không ghi chi tiết riêng của một bài) và cập nhật ${join(SKILL_DIR, "SKILL.md")} mục "Bài học từ admin": thêm quy tắc mới, gộp/sửa quy tắc trùng hoặc mâu thuẫn, giữ cả file ngắn gọn. Không sửa file khác. Cuối cùng in đúng 3–5 gạch đầu dòng tóm tắt thay đổi.`;
    const r = await runClaude(["--session-id", randomUUID(), "--add-dir", SKILL_DIR], prompt);
    const root = await git(["-C", SKILL_DIR, "rev-parse", "--show-toplevel"]);
    const changed = await git(["-C", SKILL_DIR, "status", "--porcelain", "--", "."]);
    if (!changed.trim()) return notify(`📚 Skill viết bài ${day}: không có thay đổi.`);
    await git(["-C", SKILL_DIR, "add", "--", "."]);
    await git(["-C", root.trim(), "commit", "-q", "-m", `spamcheck-writer: tự cải thiện skill từ phản hồi ${day}`, "--", SKILL_DIR]);
    const stat = await git(["-C", root.trim(), "show", "--stat", "--format=%h", "HEAD"]);
    const summary = r.out.trim().split("\n").filter((l) => /^\s*[-•*]/.test(l)).slice(-5).join("\n");
    await notify(`📚 Đã cập nhật skill viết bài từ phản hồi ${day}\n${esc(summary)}\n<code>${esc(stat.trim().split("\n")[0])}</code>`);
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
  const r = await runClaude([fresh ? "--session-id" : "--resume", sessionId], prompt, { WRITER_DAY: day, WRITER_SESSION_ID: sessionId });
  const after = await api("GET", `/sessions/${day}`);
  if (after.article_id) return notify(`✅ Bài nháp đã sẵn sàng: <a href="${adminLink(after.article_id)}">mở trong admin</a>`);
  await api("PUT", `/sessions/${day}`, { status: "failed" }).catch(() => {});
  await notify(`⚠️ Agent chưa gửi được bài ${day} (exit ${r.code}).${retry ? ` Gửi lại: ${esc(retry)}` : ""}`);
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
