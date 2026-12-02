#!/usr/bin/env node
/**
 * Failure drills for the AI service split (plan phase 7). Starts its own Docker Compose
 * project, breaks things on purpose and checks Ask AI and quiz generation keep working:
 *
 *   1. normal            everything up
 *   2. service stopped   docker compose stop ai-service
 *   3. service hung      docker compose pause ai-service (accepts connections, never answers)
 *   4. Ollama off        ai-service recreated with OLLAMA_URL empty
 *   5. all models off    ai-service recreated with OLLAMA_URL and OPENAI_API_KEY empty
 *
 * The project is separate from your own `loopi` stack (other name, ports and volumes) and is
 * removed at the end unless KEEP=1. Needs Docker running and the backend's .env (AI_SERVICE_KEY).
 *
 *   node scripts/ai-service/failure-drills.mjs
 *   PROJECT=loopi-drill BACKEND_PORT=5070 KEEP=1 node scripts/ai-service/failure-drills.mjs
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PROJECT = process.env.PROJECT || "loopi-drill";
// Not 5060/5061: fetch refuses those (SIP) as "bad ports".
const BACKEND_PORT = process.env.BACKEND_PORT || "5070";
const POSTGRES_PORT = process.env.POSTGRES_PORT || "5435";
const API = `http://localhost:${BACKEND_PORT}/api/v1`;
const KEEP = process.env.KEEP === "1";
const EMAIL = "alex.demo@loopi.com";
const PASSWORD = "Demo1234!";

/** AI_SERVICE_KEY etc. from the backend's .env, so compose can interpolate them. */
const dotenv = Object.fromEntries(
  readFileSync(join(ROOT, ".env"), "utf8")
    .split(/\r?\n/)
    .map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter(Boolean)
    .map(([, key, value]) => [key, value.replace(/^"|"$/g, "")]),
);
const baseEnv = {
  ...process.env,
  ...dotenv,
  BACKEND_HOST_PORT: BACKEND_PORT,
  POSTGRES_HOST_PORT: POSTGRES_PORT,
  // A drill must not page real people: no hourly task alerts from this copy.
  GROUP_TASK_ALERTS_ENABLED: "false",
};

const compose = (args, env = {}) =>
  execFileSync("docker", ["compose", "-p", PROJECT, ...args], {
    cwd: ROOT,
    env: { ...baseEnv, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "utf8",
  });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (...args) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...args);

const waitFor = async (label, test, { timeoutMs = 300_000, everyMs = 3_000 } = {}) => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await test().catch(() => false)) return;
    await sleep(everyMs);
  }
  throw new Error(`timed out waiting for ${label}`);
};

const sql = (query) => compose(["exec", "-T", "postgres", "psql", "-U", "postgres", "-d", "loopi_study", "-tAc", query]).trim();
const serviceHealth = () =>
  JSON.parse(compose(["exec", "-T", "backend", "node", "-e", "fetch('http://ai-service:5100/health').then(r=>r.text()).then(console.log)"]));

let token = null;
const api = async (path, { method = "GET", body } = {}) => {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, json: await response.json().catch(() => null) };
};

/** One streamed Ask AI answer: which provider answered, how long it took, HTTP status. */
const ask = async (question) => {
  const conversation = await api("/assistant/conversations", { method: "POST", body: {} });
  const started = Date.now();
  const response = await fetch(`${API}/assistant/conversations/${conversation.json.data.id}/messages/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ content: question }),
  });
  const text = await response.text();
  const events = [...text.matchAll(/event: (\w+)\ndata: (.*)/g)].map(([, name, data]) => ({ name, data: JSON.parse(data) }));
  const providers = events.filter((e) => e.name === "provider").map((e) => e.data.provider);
  const done = events.find((e) => e.name === "done");
  await api(`/assistant/conversations/${conversation.json.data.id}`, { method: "DELETE" });
  return {
    status: response.status,
    ok: Boolean(done),
    provider: providers.at(-1) ?? (done ? "none (not found)" : null),
    seconds: Math.round((Date.now() - started) / 100) / 10,
    error: events.find((e) => e.name === "error")?.data?.message ?? null,
  };
};

/**
 * A quiz from a fresh copy of the note: quizzes avoid questions an earlier quiz of the same
 * document already asked, so reusing one short note would run out of questions by itself.
 */
let quizCount = 0;
const quiz = async () => {
  quizCount += 1;
  const note = await api("/content", { method: "POST", body: { type: "note", title: `OOP drill quiz ${quizCount}`, content: NOTE } });
  const noteId = note.json?.data?.id;
  const started = Date.now();
  const { status, json } = await api(`/ai/documents/${noteId}/generate-quiz`, {
    method: "POST",
    body: { difficulty: "hard", numberOfQuestions: 5, forceRegenerate: true },
  });
  const data = json?.data ?? {};
  return {
    status,
    questions: data.questions?.length ?? 0,
    model: data.model ?? "?",
    seconds: Math.round((Date.now() - started) / 100) / 10,
    error: status >= 400 ? json?.message : null,
  };
};
const quizDetail = (made) =>
  `HTTP ${made.status}, ${made.questions} questions, model ${made.model}, ${made.seconds}s${made.error ? `, "${made.error}"` : ""}`;
const CIRCUIT_COOLDOWN_MS = 31_000;

const NOTE = [
  "Lớp (Class): khuôn mẫu mô tả thuộc tính và hành vi chung của một nhóm đối tượng cùng loại.",
  "Đối tượng (Object): một thể hiện cụ thể của lớp, có trạng thái riêng và được tạo ra khi chương trình chạy.",
  "Tính đóng gói (Encapsulation): che giấu dữ liệu bên trong đối tượng và chỉ cho phép truy cập qua các phương thức công khai.",
  "Tính kế thừa (Inheritance): cho phép lớp con dùng lại thuộc tính và phương thức của lớp cha, đồng thời bổ sung hoặc ghi đè hành vi.",
  "Tính đa hình (Polymorphism): khả năng cùng một lời gọi phương thức cho ra hành vi khác nhau tùy theo kiểu thực tế của đối tượng.",
  "Đóng gói giúp bảo vệ dữ liệu vì đoạn mã bên ngoài không thể gán trực tiếp một giá trị sai cho thuộc tính. Nếu thuộc tính số dư để public, bất kỳ đoạn mã nào cũng có thể đặt số dư âm; khi để private và chỉ cho thay đổi qua phương thức nạp tiền hoặc rút tiền, lớp có thể kiểm tra số tiền trước khi cập nhật.",
  "Bốn tính chất của OOP:",
  "- Tính đóng gói",
  "- Tính kế thừa",
  "- Tính đa hình",
  "- Tính trừu tượng",
].join("\n");
const QUESTION = "Đóng gói giúp bảo vệ dữ liệu như thế nào?";

const results = [];
const record = (scenario, check, pass, detail) => {
  results.push({ scenario, check, pass, detail });
  log(`${pass ? "PASS" : "FAIL"} ${scenario} · ${check} · ${detail}`);
};

const recreateService = (env = {}) => {
  compose(["up", "-d", "--wait", "--force-recreate", "--no-deps", "ai-service"], env);
};

const docker = (args) => execFileSync("docker", args, { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });

/**
 * Copies the e5 model from another project's cache volume (your own `loopi` stack by default),
 * so the drill does not download ~120 MB again. Skipped when that volume does not exist.
 */
const seedModelCache = () => {
  const from = process.env.HF_CACHE_FROM || "loopi_hf-cache";
  const to = `${PROJECT}_hf-cache`;
  const volumes = docker(["volume", "ls", "--format", "{{.Name}}"]).split(/\s+/);
  if (!volumes.includes(from)) return log(`No ${from} volume: the model will be downloaded`);
  docker(["volume", "create", "--label", `com.docker.compose.project=${PROJECT}`, "--label", "com.docker.compose.volume=hf-cache", to]);
  docker(["run", "--rm", "-v", `${from}:/from:ro`, "-v", `${to}:/to`, "node:22-bookworm-slim", "sh", "-c", "cp -a /from/. /to/ && chown -R 1000:1000 /to"]);
  log(`Model cache copied from ${from}`);
};

try {
  seedModelCache();
  log(`Starting project "${PROJECT}" (backend on ${BACKEND_PORT})...`);
  compose(["up", "-d", "--build", "--wait"]);
  log("Seeding demo data...");
  compose(["exec", "-T", "backend", "node", "src/seeders/demoDataSeeder.js"]);
  await waitFor("embedding model", async () => serviceHealth().embedding.status === "ready", { timeoutMs: 900_000 });

  const login = await api("/auth/login", { method: "POST", body: { email: EMAIL, password: PASSWORD } });
  token = login.json?.data?.accessToken;
  if (!token) throw new Error(`login failed (${login.status})`);
  const note = await api("/content", { method: "POST", body: { type: "note", title: "OOP drill note", content: NOTE } });
  const noteId = note.json?.data?.id;
  if (!noteId) throw new Error(`could not create the note (${note.status})`);
  log("Waiting for the note to be indexed with embeddings...");
  await waitFor("note indexed", async () =>
    sql(`SELECT COUNT(*) FROM learning_app.document_chunks WHERE content_id='${noteId}' AND embedding IS NOT NULL`) !== "0",
  );

  // 1. Normal
  let answer = await ask(QUESTION);
  record("1 normal", "Ask AI answers with a model", answer.ok && ["ollama", "openai"].includes(answer.provider), `${answer.provider}, ${answer.seconds}s`);
  let made = await quiz();
  record("1 normal", "quiz is generated", made.status === 201 || made.status === 200 ? made.questions > 0 : false, quizDetail(made));

  // 2. Service stopped
  compose(["stop", "ai-service"]);
  answer = await ask(QUESTION);
  record("2 service stopped", "Ask AI still answers (passages, no model)", answer.ok && answer.status === 200, `${answer.provider}, ${answer.seconds}s`);
  made = await quiz();
  record("2 service stopped", "quiz still generated from code", made.questions > 0 && made.status < 500, quizDetail(made));
  compose(["start", "ai-service"]);
  await waitFor("ai-service back", async () => serviceHealth().embedding.status === "ready");
  // Scenario 2 opened the circuit; let it close so scenario 3 really waits on a hung service.
  await sleep(CIRCUIT_COOLDOWN_MS);

  // 3. Service hung: the first answer waits out the timeouts, then the circuit opens.
  compose(["pause", "ai-service"]);
  const hung = [];
  for (let i = 0; i < 3; i += 1) hung.push(await ask(QUESTION));
  record("3 service hung", "every answer still arrives", hung.every((a) => a.ok), hung.map((a) => `${a.provider} ${a.seconds}s`).join(", "));
  record("3 service hung", "after the circuit opens, answers come fast (< 5 s)", hung.at(-1).seconds < 5, `last answer ${hung.at(-1).seconds}s`);
  compose(["unpause", "ai-service"]);
  // Let the 30 s circuit cooldown pass so the next scenario starts clean.
  await sleep(CIRCUIT_COOLDOWN_MS);

  // 4. Ollama off
  recreateService({ OLLAMA_URL_DOCKER: "" });
  await waitFor("ai-service ready", async () => serviceHealth().embedding.status === "ready");
  answer = await ask(QUESTION);
  record("4 Ollama off", "Ask AI answered by OpenAI", answer.ok && answer.provider === "openai", `${answer.provider}, ${answer.seconds}s`);
  made = await quiz();
  record("4 Ollama off", "quiz still generated", made.questions > 0, quizDetail(made));

  // 5. Both models off
  recreateService({ OLLAMA_URL_DOCKER: "", OPENAI_API_KEY: "" });
  await waitFor("ai-service ready", async () => serviceHealth().embedding.status === "ready");
  answer = await ask(QUESTION);
  record("5 all models off", "Ask AI falls back to passages, no 500", answer.ok && answer.provider === "extractive", `${answer.provider}, ${answer.seconds}s`);
  made = await quiz();
  record("5 all models off", "quiz from code only, no 500", made.questions > 0 && made.status < 500, quizDetail(made));

  recreateService();
} catch (error) {
  record("setup", "drill ran to the end", false, `${error.stderr?.toString().trim() || error.message}${error.cause ? ` (${error.cause.code ?? ""} ${error.cause.message ?? error.cause})` : ""}`);
} finally {
  if (!KEEP) {
    log(`Removing project "${PROJECT}"...`);
    try {
      compose(["down", "-v"]);
    } catch {
      /* already gone */
    }
  }
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
console.log("\n| Scenario | Check | Result | Detail |\n|---|---|---|---|");
for (const r of results) console.log(`| ${r.scenario} | ${r.check} | ${r.pass ? "PASS" : "FAIL"} | ${r.detail} |`);
process.exit(failed.length ? 1 : 0);
