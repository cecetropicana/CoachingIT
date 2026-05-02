/**
 * CoachingIt Autonomous Platform Monitor
 *
 * Runs continuously, checks all API endpoints every 30s,
 * auto-restarts the API server on repeated failures,
 * and writes a live status file + append-only event log.
 */

import { execSync, spawn } from "child_process";
import { appendFileSync, writeFileSync, existsSync, readFileSync } from "fs";
import { randomUUID } from "crypto";

// ─── Config ──────────────────────────────────────────────────────────────────

const API_BASE         = "http://localhost:8080/api";
const MASTER_SECRET    = process.env["MASTER_SECRET"] ?? "";
const LICENSE_KEY      = "dev-license";
const CLIENT_ID        = `monitor-${randomUUID().slice(0, 8)}`;
const WORKSPACE        = "/home/runner/workspace";

const FAST_INTERVAL_MS = 30_000;   // core checks every 30s
const AI_EVERY_N       = 5;        // AI checks every 5th cycle (~2.5 min)
const MAX_RESTARTS_1H  = 3;        // circuit breaker: max 3 API restarts per hour
const RESTART_WAIT_MS  = 25_000;   // wait up to 25s after restart for server to come up

const STATUS_FILE      = "/tmp/coachingit-status.json";
const EVENT_LOG        = "/tmp/coachingit-events.log";

// ─── State ────────────────────────────────────────────────────────────────────

interface Event {
  at: string;
  type: "check_pass" | "check_fail" | "restart_attempt" | "restart_success" | "restart_failed" | "circuit_open" | "cycle_summary";
  msg: string;
}

interface Status {
  startedAt: string;
  lastCycleAt: string;
  cycleCount: number;
  consecutiveApiFailures: number;
  restartsThisHour: { at: string }[];
  lastPassedChecks: string[];
  lastFailedChecks: string[];
  healthy: boolean;
}

const state: Status = {
  startedAt: new Date().toISOString(),
  lastCycleAt: "",
  cycleCount: 0,
  consecutiveApiFailures: 0,
  restartsThisHour: [],
  lastPassedChecks: [],
  lastFailedChecks: [],
  healthy: true,
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function now() { return new Date().toISOString(); }

function ts() {
  const d = new Date();
  return `${d.getHours().toString().padStart(2,"0")}:${d.getMinutes().toString().padStart(2,"0")}:${d.getSeconds().toString().padStart(2,"0")}`;
}

function logEvent(type: Event["type"], msg: string) {
  const line = `${now()} [${type.toUpperCase()}] ${msg}\n`;
  try { appendFileSync(EVENT_LOG, line); } catch {}
}

function saveStatus() {
  try { writeFileSync(STATUS_FILE, JSON.stringify(state, null, 2)); } catch {}
}

function sleep(ms: number) { return new Promise<void>(r => setTimeout(r, ms)); }

async function fetchJSON<T>(url: string, init?: RequestInit): Promise<{ res: Response; body: T }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(12_000), ...init });
  const text = await res.text();
  let body: T;
  try { body = JSON.parse(text) as T; }
  catch { body = text as unknown as T; }
  return { res, body };
}

// ─── Individual checks ───────────────────────────────────────────────────────

type CheckFn = () => Promise<{ ok: boolean; detail: string }>;

const CORE_CHECKS: { name: string; fn: CheckFn }[] = [
  {
    name: "API /health → status ok",
    fn: async () => {
      const { res, body } = await fetchJSON<{ status?: string; db?: string }>(`${API_BASE}/health`);
      if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
      if (body.status !== "ok") return { ok: false, detail: `status=${body.status}` };
      return { ok: true, detail: `db=${body.db}` };
    },
  },
  {
    name: "API /branding → valid key returns coach",
    fn: async () => {
      const { res, body } = await fetchJSON<{ coach_name?: string }>(`${API_BASE}/branding?license_key=${LICENSE_KEY}`);
      if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
      if (!body.coach_name) return { ok: false, detail: "No coach_name" };
      return { ok: true, detail: `coach=${body.coach_name}` };
    },
  },
  {
    name: "API /branding → no key returns 400",
    fn: async () => {
      const { res } = await fetchJSON(`${API_BASE}/branding`);
      return { ok: res.status === 400, detail: `HTTP ${res.status}` };
    },
  },
  {
    name: "API /history → no auth returns 401",
    fn: async () => {
      const { res } = await fetchJSON(`${API_BASE}/history?client_id=x&agent=intake`);
      return { ok: res.status === 401, detail: `HTTP ${res.status}` };
    },
  },
  {
    name: "API /history → dev-license returns array",
    fn: async () => {
      const { res, body } = await fetchJSON<{ messages?: unknown[] }>(
        `${API_BASE}/history?client_id=${CLIENT_ID}&agent=intake`,
        { headers: { "x-license-key": LICENSE_KEY } }
      );
      if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
      if (!Array.isArray(body.messages)) return { ok: false, detail: "messages not array" };
      return { ok: true, detail: `${body.messages.length} msgs` };
    },
  },
  {
    name: "API /chat → no auth returns 401",
    fn: async () => {
      const { res } = await fetchJSON(`${API_BASE}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client_id: CLIENT_ID, message: "hi", agent: "session" }),
      });
      return { ok: res.status === 401, detail: `HTTP ${res.status}` };
    },
  },
  {
    name: "API /admin/licenses → no secret returns 403",
    fn: async () => {
      const { res } = await fetchJSON(`${API_BASE}/admin/licenses`);
      return { ok: res.status === 403, detail: `HTTP ${res.status}` };
    },
  },
];

// AI calls can take 20-40s depending on NVIDIA Nemotron load
const AI_TIMEOUT_MS = 45_000;

async function fetchAI<T>(path: string, body: object): Promise<{ res: Response; body: T }> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-license-key": LICENSE_KEY },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
  });
  const text = await res.text();
  let parsed: T;
  try { parsed = JSON.parse(text) as T; }
  catch { parsed = text as unknown as T; }
  return { res, body: parsed };
}

function isCleanText(reply: string): boolean {
  const hasJson = /\{[\s\S]*"[^"]+"\s*:/.test(reply);
  const hasFence = reply.includes("```");
  const hasHeaders = /^#{1,4}\s/m.test(reply);
  return !hasJson && !hasFence && !hasHeaders;
}

// ── All 4 AverNova coaching agents ──────────────────────────────────────────
const AI_CHECKS: { name: string; fn: CheckFn }[] = [
  {
    name: "Agent [intake] → clean conversational text",
    fn: async () => {
      const { res, body } = await fetchAI<{ reply?: string; error?: string }>("/chat", {
        client_id: CLIENT_ID, message: "I want to become a more confident leader", agent: "intake",
      });
      if (!res.ok) return { ok: false, detail: body.error ?? `HTTP ${res.status}` };
      if (!body.reply) return { ok: false, detail: "No reply" };
      if (!isCleanText(body.reply)) return { ok: false, detail: `Dirty output: ${body.reply.slice(0, 60)}` };
      return { ok: true, detail: `${body.reply.length} chars, clean` };
    },
  },
  {
    name: "Agent [session] → focused session response",
    fn: async () => {
      const { res, body } = await fetchAI<{ reply?: string; error?: string }>("/chat", {
        client_id: CLIENT_ID, message: "My energy is good and I want to work on my communication", agent: "session",
      });
      if (!res.ok) return { ok: false, detail: body.error ?? `HTTP ${res.status}` };
      if (!body.reply || body.reply.length < 10) return { ok: false, detail: "Empty reply" };
      if (!isCleanText(body.reply)) return { ok: false, detail: "Contains markdown" };
      return { ok: true, detail: `${body.reply.length} chars` };
    },
  },
  {
    name: "Agent [journal] → analysis + valid 0-100 scores",
    fn: async () => {
      const { res, body } = await fetchAI<{
        analysis?: string;
        scores?: { clarity?: number; momentum?: number; alignment?: number };
        error?: string;
      }>("/journal", {
        client_id: CLIENT_ID,
        entry_text: "I struggled with focus today but got key things done. Feeling proud of small wins.",
      });
      if (!res.ok) return { ok: false, detail: body.error ?? `HTTP ${res.status}` };
      if (!body.analysis) return { ok: false, detail: "No analysis field" };
      if (!body.scores) return { ok: false, detail: "No scores field" };
      const { clarity = -1, momentum = -1, alignment = -1 } = body.scores;
      const valid = [clarity, momentum, alignment].every(s => s >= 0 && s <= 100);
      if (!valid) return { ok: false, detail: `Invalid scores: ${JSON.stringify(body.scores)}` };
      return { ok: true, detail: `clarity=${clarity} momentum=${momentum} alignment=${alignment}` };
    },
  },
  {
    name: "Agent [accountability] → plain-text next action",
    fn: async () => {
      const { res, body } = await fetchAI<{ reply?: string; error?: string }>("/chat", {
        client_id: CLIENT_ID,
        message: "I have been working on delegating better. Some progress, still defaulting to doing things myself.",
        agent: "accountability",
      });
      if (!res.ok) return { ok: false, detail: body.error ?? `HTTP ${res.status}` };
      if (!body.reply || body.reply.length < 10) return { ok: false, detail: "Empty reply" };
      if (!isCleanText(body.reply)) return { ok: false, detail: "Contains markdown/JSON" };
      return { ok: true, detail: `${body.reply.length} chars, clean` };
    },
  },
];

const ADMIN_CHECKS: { name: string; fn: CheckFn }[] = [
  {
    name: "Admin /licenses → master secret returns array",
    fn: async () => {
      const { res, body } = await fetchJSON<unknown[]>(`${API_BASE}/admin/licenses`, {
        headers: { "x-admin-secret": MASTER_SECRET },
      });
      if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
      if (!Array.isArray(body)) return { ok: false, detail: "Not an array" };
      return { ok: true, detail: `${body.length} licenses` };
    },
  },
  {
    name: "Admin /clients → dev-license returns array",
    fn: async () => {
      const { res, body } = await fetchJSON<unknown[]>(
        `${API_BASE}/admin/clients?license_key=${LICENSE_KEY}`,
        { headers: { "x-admin-secret": MASTER_SECRET } }
      );
      if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
      if (!Array.isArray(body)) return { ok: false, detail: "Not an array" };
      return { ok: true, detail: `${body.length} clients` };
    },
  },
];

// ─── Self-healing API server restart ─────────────────────────────────────────

async function restartApiServer(): Promise<boolean> {
  logEvent("restart_attempt", "Killing port 8080 and respawning API server");
  console.log(`\n  \x1b[33m⟳  Attempting API server restart...\x1b[0m`);

  try {
    const pid = execSync("lsof -ti:8080 2>/dev/null || true").toString().trim();
    if (pid) {
      console.log(`  \x1b[2m  killing PID ${pid}\x1b[0m`);
      try { execSync(`kill -9 ${pid}`); } catch {}
      await sleep(2000);
    }
  } catch {}

  const child = spawn(
    "pnpm",
    ["--filter", "@workspace/api-server", "run", "dev"],
    { cwd: WORKSPACE, detached: true, stdio: "ignore" }
  );
  child.unref();

  // Poll until healthy (max RESTART_WAIT_MS)
  const deadline = Date.now() + RESTART_WAIT_MS;
  while (Date.now() < deadline) {
    await sleep(2000);
    try {
      const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        console.log(`  \x1b[32m✓  API server back online\x1b[0m\n`);
        logEvent("restart_success", "API server recovered");
        return true;
      }
    } catch {}
    process.stdout.write(".");
  }

  console.log(`\n  \x1b[31m✗  API server did not recover within ${RESTART_WAIT_MS / 1000}s\x1b[0m\n`);
  logEvent("restart_failed", `Did not recover within ${RESTART_WAIT_MS / 1000}s`);
  return false;
}

function restartsInLastHour(): number {
  const oneHourAgo = Date.now() - 3_600_000;
  state.restartsThisHour = state.restartsThisHour.filter(r => new Date(r.at).getTime() > oneHourAgo);
  return state.restartsThisHour.length;
}

// ─── One monitoring cycle ─────────────────────────────────────────────────────

async function runCycle(includeAI: boolean) {
  state.cycleCount++;
  state.lastCycleAt = now();

  const checks = [
    ...CORE_CHECKS,
    ...(includeAI ? AI_CHECKS : []),
    ...(MASTER_SECRET && includeAI ? ADMIN_CHECKS : []),
  ];

  const label = includeAI ? "full" : "core";
  console.log(`\n\x1b[1m [${ts()}]  Cycle #${state.cycleCount} (${label})\x1b[0m`);

  let cycleFailed = 0;
  let apiDown = false;
  const passed: string[] = [];
  const failed: string[] = [];

  for (const { name, fn } of checks) {
    const t0 = Date.now();
    try {
      const { ok, detail } = await fn();
      const ms = Date.now() - t0;
      if (ok) {
        console.log(`  \x1b[32m✓\x1b[0m  ${name.padEnd(52)} \x1b[2m${detail}  (${ms}ms)\x1b[0m`);
        passed.push(name);
      } else {
        console.log(`  \x1b[31m✗\x1b[0m  ${name.padEnd(52)} \x1b[31m${detail}\x1b[0m \x1b[2m(${ms}ms)\x1b[0m`);
        failed.push(`${name}: ${detail}`);
        cycleFailed++;
        logEvent("check_fail", `${name}: ${detail}`);
        if (name.startsWith("API /health")) apiDown = true;
      }
    } catch (e) {
      const ms = Date.now() - t0;
      const msg = (e as Error).message ?? String(e);
      console.log(`  \x1b[31m✗\x1b[0m  ${name.padEnd(52)} \x1b[31m${msg}\x1b[0m \x1b[2m(${ms}ms)\x1b[0m`);
      failed.push(`${name}: ${msg}`);
      cycleFailed++;
      logEvent("check_fail", `${name}: ${msg}`);
      if (name.startsWith("API /health") || name.startsWith("API /branding")) apiDown = true;
    }
  }

  state.lastPassedChecks = passed;
  state.lastFailedChecks = failed;
  state.healthy = cycleFailed === 0;

  // Summary line
  const total = checks.length;
  const color = cycleFailed === 0 ? "\x1b[32m" : "\x1b[31m";
  console.log(`\n  ${color}\x1b[1m${total - cycleFailed}/${total} passed\x1b[0m`);
  logEvent("cycle_summary", `${total - cycleFailed}/${total} passed, cycle=${state.cycleCount}`);

  // ── Self-healing ──────────────────────────────────────────────────────────
  if (cycleFailed > 0) {
    state.consecutiveApiFailures++;
    const shouldRestart = state.consecutiveApiFailures >= 2; // 2 consecutive failures triggers restart

    if (shouldRestart) {
      const restartsThisHour = restartsInLastHour();
      if (restartsThisHour >= MAX_RESTARTS_1H) {
        const msg = `Circuit breaker open: ${restartsThisHour} restarts in the last hour. Manual intervention may be needed.`;
        console.log(`\n  \x1b[33m⚠  ${msg}\x1b[0m`);
        logEvent("circuit_open", msg);
      } else {
        const recovered = await restartApiServer();
        state.restartsThisHour.push({ at: now() });
        if (recovered) {
          state.consecutiveApiFailures = 0;
        }
      }
    } else {
      console.log(`  \x1b[2m  (${state.consecutiveApiFailures} consecutive failure(s) — will restart on 2nd)\x1b[0m`);
    }
  } else {
    state.consecutiveApiFailures = 0;
  }

  saveStatus();
}

// ─── Boot banner ──────────────────────────────────────────────────────────────

function printBanner() {
  console.clear();
  console.log("\x1b[1m\x1b[36m");
  console.log("  ╔══════════════════════════════════════════════════╗");
  console.log("  ║     CoachingIt  ·  Autonomous Platform Monitor   ║");
  console.log("  ╚══════════════════════════════════════════════════╝");
  console.log("\x1b[0m");
  console.log(`  API:       ${API_BASE}`);
  console.log(`  Started:   ${new Date().toLocaleString()}`);
  console.log(`  Interval:  ${FAST_INTERVAL_MS / 1000}s core / AI every ${AI_EVERY_N * FAST_INTERVAL_MS / 1000}s`);
  console.log(`  Restarts:  max ${MAX_RESTARTS_1H}/hour (circuit breaker)`);
  console.log(`  Status:    ${STATUS_FILE}`);
  console.log(`  Events:    ${EVENT_LOG}`);
  if (!MASTER_SECRET) console.log(`  \x1b[33m⚠  MASTER_SECRET not set — admin checks skipped\x1b[0m`);
  console.log();
}

// ─── Main loop ────────────────────────────────────────────────────────────────

async function main() {
  printBanner();
  logEvent("check_pass", `Monitor started — interval=${FAST_INTERVAL_MS / 1000}s`);

  // Graceful shutdown
  process.on("SIGTERM", () => {
    logEvent("check_pass", "Monitor stopped (SIGTERM)");
    saveStatus();
    process.exit(0);
  });
  process.on("SIGINT", () => {
    logEvent("check_pass", "Monitor stopped (SIGINT)");
    saveStatus();
    process.exit(0);
  });

  let cycleNum = 0;
  while (true) {
    const includeAI = cycleNum % AI_EVERY_N === 0;
    await runCycle(includeAI);
    cycleNum++;
    await sleep(FAST_INTERVAL_MS);
  }
}

main().catch(e => {
  console.error("\x1b[31m FATAL:", e, "\x1b[0m");
  logEvent("restart_failed", `Monitor crashed: ${e}`);
  process.exit(1);
});
