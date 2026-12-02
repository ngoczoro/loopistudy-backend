#!/usr/bin/env node
/**
 * Sums up several baseline.mjs runs per label into one table for the report.
 *
 *   node scripts/load/compare.mjs before-split after-split          # prints Markdown
 *   node scripts/load/compare.mjs before-split after-split --out services/ai-service/MEASUREMENTS.md
 *
 * Each label matches the files scripts/load/results/<label>-*.json (one per run).
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RESULTS = join(dirname(fileURLToPath(import.meta.url)), "results");
const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
const out = outIndex >= 0 ? args[outIndex + 1] : null;
const labels = args.filter((_, i) => outIndex < 0 || (i !== outIndex && i !== outIndex + 1));

if (labels.length === 0) {
  console.error("Usage: node scripts/load/compare.mjs <label> [label...] [--out file.md]");
  process.exit(1);
}

const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
const median = (values) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const sec = (ms) => (ms === null || ms === undefined ? "–" : `${(ms / 1000).toFixed(1)} s`);
const range = (values, format) =>
  values.length > 1 ? `${format(Math.min(...values))} – ${format(Math.max(...values))}` : values.length ? format(values[0]) : "–";

/** Per run: the numbers a reader cares about. */
const summarizeRun = (run) => {
  const answers = run.answers;
  const waits = answers.filter((a) => a.ok && a.firstTokenMs !== null).map((a) => a.firstTokenMs);
  const byProvider = (prefix) => answers.filter((a) => (a.provider || "").startsWith(prefix));
  const openaiWaits = byProvider("openai").map((a) => a.firstTokenMs).filter((v) => v !== null);
  return {
    users: answers.length,
    failed: answers.filter((a) => !a.ok).length,
    longestWait: waits.length ? Math.max(...waits) : null,
    medianWait: median(waits),
    ollama: byProvider("ollama").length,
    openai: byProvider("openai").length,
    extractive: byProvider("extractive").length,
    openaiWait: openaiWaits.length ? mean(openaiWaits) : null,
    lightP95Idle: run.light.idle.p95,
    lightP95Load: run.light.aiLoad.p95,
    lightMaxLoad: run.light.aiLoad.max,
    cold: Boolean(run.settings?.coldOllama),
  };
};

const files = readdirSync(RESULTS).filter((file) => file.endsWith(".json"));
const groups = labels.map((label) => {
  const runs = files
    .filter((file) => file.startsWith(`${label}-`))
    .map((file) => summarizeRun(JSON.parse(readFileSync(join(RESULTS, file), "utf8"))));
  return { label, runs };
});

const rows = [
  ["Runs", (g) => String(g.runs.length)],
  ["Ollama cold before each run", (g) => (g.runs.every((r) => r.cold) ? "yes" : g.runs.some((r) => r.cold) ? "some" : "no")],
  ["Answers failed", (g) => String(g.runs.reduce((n, r) => n + r.failed, 0))],
  ["**Longest wait for the first word** (mean)", (g) => `**${sec(mean(g.runs.map((r) => r.longestWait).filter((v) => v !== null)))}**`],
  ["Longest wait, range over runs", (g) => range(g.runs.map((r) => r.longestWait).filter((v) => v !== null), sec)],
  ["Median wait for the first word (mean)", (g) => sec(mean(g.runs.map((r) => r.medianWait).filter((v) => v !== null)))],
  ["Answered by Ollama / OpenAI / passages (total)", (g) => `${g.runs.reduce((n, r) => n + r.ollama, 0)} / ${g.runs.reduce((n, r) => n + r.openai, 0)} / ${g.runs.reduce((n, r) => n + r.extractive, 0)}`],
  ["Wait when moved to OpenAI (mean)", (g) => sec(mean(g.runs.map((r) => r.openaiWait).filter((v) => v !== null)))],
  ["GET /subjects p95, idle (mean)", (g) => `${Math.round(mean(g.runs.map((r) => r.lightP95Idle)))} ms`],
  ["GET /subjects p95, during Ask AI (mean)", (g) => `${Math.round(mean(g.runs.map((r) => r.lightP95Load)))} ms`],
  ["GET /subjects slowest, during Ask AI (worst run)", (g) => `${Math.max(...g.runs.map((r) => r.lightMaxLoad))} ms`],
];

const header = `| | ${groups.map((g) => g.label).join(" | ")} |\n|---|${groups.map(() => "---").join("|")}|`;
// A label with no runs shows dashes instead of NaN / -Infinity.
const cell = (value, group, name) => (group.runs.length || name === "Runs" ? value(group) : "–");
const table = [header, ...rows.map(([name, value]) => `| ${name} | ${groups.map((g) => cell(value, g, name)).join(" | ")} |`)].join("\n");
console.log(table);

if (out) {
  writeFileSync(out, `${table}\n`);
  console.log(`\nWritten to ${out}`);
}
