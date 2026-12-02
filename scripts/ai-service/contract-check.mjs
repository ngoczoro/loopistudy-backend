#!/usr/bin/env node
/**
 * Checks a running AI service against its contract (services/ai-service/API.md): every
 * endpoint, its answer shape, the error format and the internal key. Uses the real models,
 * so it also works as a smoke test after a deploy.
 *
 *   AI_SERVICE_URL=http://localhost:5100 AI_SERVICE_KEY=... node scripts/ai-service/contract-check.mjs
 *
 * With Docker the service has no host port; run it inside the backend container:
 *   docker compose exec -T backend sh -c 'AI_SERVICE_URL=http://ai-service:5100 node --input-type=module -' \
 *     < scripts/ai-service/contract-check.mjs
 *
 * PROVIDERS=ollama,openai (default) picks which LLM providers to call; a provider the service
 * reports as not configured is checked for PROVIDER_NOT_CONFIGURED instead.
 */
const URL = (process.env.AI_SERVICE_URL || "").replace(/\/$/, "");
const KEY = process.env.AI_SERVICE_KEY || "";
const PROVIDERS = (process.env.PROVIDERS || "ollama,openai").split(",").map((p) => p.trim()).filter(Boolean);
if (!URL || !KEY) {
  console.error("Set AI_SERVICE_URL and AI_SERVICE_KEY.");
  process.exit(1);
}

const results = [];
const check = async (name, fn) => {
  const started = Date.now();
  try {
    const note = await fn();
    results.push({ ok: true, name, ms: Date.now() - started, note: note ?? "" });
  } catch (error) {
    results.push({ ok: false, name, ms: Date.now() - started, note: error.message });
  }
};
const expect = (condition, message) => {
  if (!condition) throw new Error(message);
};

const call = async (path, { method = "POST", body, key = KEY, headers = {} } = {}) => {
  const response = await fetch(`${URL}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(key ? { "x-internal-key": key } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const type = response.headers.get("content-type") || "";
  const json = type.includes("application/json") ? await response.json() : null;
  return { response, json };
};

const isErrorShape = (json, code) =>
  json && typeof json.error === "object" && json.error.code === code && typeof json.error.message === "string";

const SYSTEM = "Bạn chỉ trả lời bằng JSON.";
const USER = 'Trả về {"answer":"ok"}.';

let health = null;

await check("GET /health: open, 200, documented fields", async () => {
  const { response, json } = await call("/health", { method: "GET", key: "" });
  expect(response.status === 200, `status ${response.status}`);
  for (const field of ["status", "uptimeSec", "embedding", "ollama", "openai", "queue"]) {
    expect(field in json, `missing ${field}`);
  }
  expect(["ok", "degraded"].includes(json.status), `status "${json.status}"`);
  expect(["idle", "loading", "ready", "failed"].includes(json.embedding.status), `embedding.status "${json.embedding.status}"`);
  expect(["up", "down", "disabled"].includes(json.ollama.status), `ollama.status "${json.ollama.status}"`);
  for (const field of ["running", "waiting", "concurrency", "maxWaiting", "avgWaitMs"]) {
    expect(typeof json.queue[field] === "number", `queue.${field} not a number`);
  }
  health = json;
  return `status=${json.status}, embedding=${json.embedding.status}, ollama=${json.ollama.status}, openai=${json.openai.configured}`;
});

await check("x-request-id is echoed", async () => {
  const { response } = await call("/health", { method: "GET", key: "", headers: { "x-request-id": "contract-check-1" } });
  expect(response.headers.get("x-request-id") === "contract-check-1", "not echoed");
});

await check("GET /info: 401 without the key, a wrong key, 200 with it", async () => {
  const none = await call("/info", { method: "GET", key: "" });
  expect(none.response.status === 401 && isErrorShape(none.json, "UNAUTHORIZED"), `no key: ${none.response.status}`);
  const wrong = await call("/info", { method: "GET", key: "not-the-key" });
  expect(wrong.response.status === 401, `wrong key: ${wrong.response.status}`);
  const ok = await call("/info", { method: "GET" });
  expect(ok.response.status === 200, `with key: ${ok.response.status}`);
  expect(ok.json.embedding?.dimensions === 384 && ok.json.embedding?.maxTexts === 64, "embedding limits");
  expect(!JSON.stringify(ok.json).includes(KEY), "/info leaks the key");
});

await check("errors: 404 NOT_FOUND, 400 bad JSON, 413 over 5 MB", async () => {
  const missing = await call("/v1/nothing", { body: {} });
  expect(missing.response.status === 404 && isErrorShape(missing.json, "NOT_FOUND"), `404: ${missing.response.status}`);
  const broken = await call("/v1/embed", { body: "{not json" });
  expect(broken.response.status === 400 && isErrorShape(broken.json, "INVALID_REQUEST"), `400: ${broken.response.status}`);
  const big = await call("/v1/embed", { body: JSON.stringify({ texts: ["x".repeat(5 * 1024 * 1024 + 10)], mode: "query" }) });
  expect(big.response.status === 413 && isErrorShape(big.json, "PAYLOAD_TOO_LARGE"), `413: ${big.response.status}`);
});

await check("POST /v1/embed: vectors in order, 384 dims, unit length", async () => {
  if (health?.embedding.status !== "ready") {
    const { response, json } = await call("/v1/embed", { body: { texts: ["a"], mode: "query" } });
    expect(response.status === 503 && isErrorShape(json, "MODEL_NOT_READY"), `not ready: ${response.status}`);
    return "model not ready: MODEL_NOT_READY as documented";
  }
  const texts = ["Lớp là khuôn mẫu của đối tượng.", "Cloud computing stores data online."];
  const { response, json } = await call("/v1/embed", { body: { texts, mode: "passage" } });
  expect(response.status === 200, `status ${response.status}`);
  expect(json.dimensions === 384 && json.vectors.length === 2, "shape");
  for (const vector of json.vectors) {
    const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
    expect(vector.length === 384 && Math.abs(norm - 1) < 1e-3, `norm ${norm}`);
  }
  const bad = await call("/v1/embed", { body: { texts: Array(65).fill("a"), mode: "query" } });
  expect(bad.response.status === 400 && isErrorShape(bad.json, "INVALID_REQUEST"), "65 texts accepted");
  return `model=${json.model}`;
});

const providerConfigured = (provider) =>
  provider === "ollama" ? health?.ollama.status === "up" : Boolean(health?.openai.configured);

for (const provider of PROVIDERS) {
  if (!providerConfigured(provider)) {
    await check(`${provider}: off, so PROVIDER_NOT_CONFIGURED (or PROVIDER_ERROR when down)`, async () => {
      const { response, json } = await call("/v1/llm/json", { body: { provider, system: SYSTEM, user: USER } });
      const code = json?.error?.code;
      expect([503, 502].includes(response.status) && ["PROVIDER_NOT_CONFIGURED", "PROVIDER_ERROR"].includes(code), `${response.status} ${code}`);
      return code;
    });
    continue;
  }

  await check(`POST /v1/llm/json (${provider})`, async () => {
    const { response, json } = await call("/v1/llm/json", {
      body: { provider, system: SYSTEM, user: USER, maxTokens: 40, schema: { type: "object", properties: { answer: { type: "string" } }, required: ["answer"] } },
    });
    expect(response.status === 200, `status ${response.status} ${json?.error?.message ?? ""}`);
    expect(json.provider === provider && typeof json.model === "string" && typeof json.json === "object", "shape");
    expect(typeof json.durationMs === "number", "durationMs");
    return `model=${json.model}, ${json.durationMs}ms`;
  });

  await check(`POST /v1/llm/chat (${provider})`, async () => {
    const { response, json } = await call("/v1/llm/chat", {
      body: { provider, system: "Trả lời ngắn gọn.", user: "Nói 'xin chào'.", maxTokens: 20 },
      headers: { "x-priority": "chat" },
    });
    expect(response.status === 200, `status ${response.status} ${json?.error?.message ?? ""}`);
    expect(typeof json.content === "string" && json.content.length > 0, "empty content");
    return `"${json.content.slice(0, 30)}"`;
  });

  await check(`POST /v1/llm/chat/stream (${provider}): start → token… → done`, async () => {
    const response = await fetch(`${URL}/v1/llm/chat/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-key": KEY, "x-priority": "chat" },
      body: JSON.stringify({ provider, system: "Trả lời ngắn gọn.", user: "Đếm từ 1 đến 5.", maxTokens: 30 }),
    });
    expect(response.status === 200, `status ${response.status}`);
    expect((response.headers.get("content-type") || "").includes("text/event-stream"), "not SSE");
    expect(response.headers.get("x-accel-buffering") === "no", "missing X-Accel-Buffering: no");
    const text = await response.text();
    const events = [...text.matchAll(/^event: (.+)$/gm)].map((m) => m[1]);
    expect(events[0] === "start", `first event ${events[0]}`);
    expect(events.at(-1) === "done", `last event ${events.at(-1)}`);
    expect(events.slice(1, -1).every((e) => e === "token") && events.length >= 3, "middle events");
    return `${events.length - 2} tokens`;
  });
}

await check("POST /v1/llm/json: bad requests are 400 before any model call", async () => {
  for (const body of [
    { system: SYSTEM, user: USER },
    { provider: "gemini", system: SYSTEM, user: USER },
    { provider: "ollama", system: SYSTEM, user: USER, timeoutMs: 999_999 },
  ]) {
    const { response, json } = await call("/v1/llm/json", { body });
    expect(response.status === 400 && isErrorShape(json, "INVALID_REQUEST"), `${JSON.stringify(body).slice(0, 40)}: ${response.status}`);
  }
});

console.log(`AI service: ${URL}\n`);
for (const result of results) {
  console.log(`${result.ok ? "PASS" : "FAIL"}  ${result.name}  (${result.ms}ms)${result.note ? `\n      ${result.note}` : ""}`);
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
