import { randomUUID } from "crypto";
import { DEV_LICENSE } from "./fixtures.js";

const API_BASE = "http://localhost:8080/api";
const adminGate = process.env.MASTER_SECRET;
const CLIENT_ID = `test-${randomUUID()}`;

function brandingUrl(license: string): string {
  const u = new URL(`${API_BASE}/branding`);
  u.searchParams.set("license_key", license);
  return u.toString();
}

function adminClientsUrl(license: string): string {
  const u = new URL(`${API_BASE}/admin/clients`);
  u.searchParams.set("license_key", license);
  return u.toString();
}

type CheckResult = { name: string; pass: boolean; ms: number; detail: string };
const results: CheckResult[] = [];
let failed = 0;

async function check(
  name: string,
  fn: () => Promise<{ ok: boolean; detail: string }>
): Promise<void> {
  const t0 = Date.now();
  try {
    const { ok, detail } = await fn();
    const ms = Date.now() - t0;
    results.push({ name, pass: ok, ms, detail });
    if (!ok) failed++;
    const icon = ok ? "✓" : "✗";
    const color = ok ? "\x1b[32m" : "\x1b[31m";
    console.log(`${color}${icon}\x1b[0m  ${name.padEnd(48)} ${ok ? "" : `→ ${detail}`} \x1b[2m(${ms}ms)\x1b[0m`);
  } catch (e) {
    const ms = Date.now() - t0;
    const detail = (e as Error).message ?? String(e);
    results.push({ name, pass: false, ms, detail });
    failed++;
    console.log(`\x1b[31m✗\x1b[0m  ${name.padEnd(48)} → ${detail} \x1b[2m(${ms}ms)\x1b[0m`);
  }
}

async function json<T>(res: Response): Promise<T> {
  const text = await res.text();
  try { return JSON.parse(text) as T; }
  catch { throw new Error(`Non-JSON body: ${text.slice(0, 200)}`); }
}

async function run() {
  console.log("\n\x1b[1m CoachingIt Platform Health Check\x1b[0m");
  console.log(" " + new Date().toLocaleString());
  console.log(" " + "─".repeat(60) + "\n");

  if (!adminGate) {
    console.error("\x1b[31m ERROR: adminGate env var not set. Admin tests will fail.\x1b[0m\n");
  }

  await check("GET /api/health → status ok", async () => {
    const res = await fetch(`${API_BASE}/health`);
    const body = await json<{ status?: string; model?: string; db?: string }>(res);
    if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
    if (body.status !== "ok") return { ok: false, detail: `status=${body.status}` };
    return { ok: true, detail: `model=${body.model} db=${body.db}` };
  });

  await check("GET /api/branding → dev-license returns coach name", async () => {
    const res = await fetch(brandingUrl(DEV_LICENSE));
    const body = await json<{ coach_name?: string; niche?: string; error?: string }>(res);
    if (!res.ok) return { ok: false, detail: body.error ?? `HTTP ${res.status}` };
    if (!body.coach_name) return { ok: false, detail: "Missing coach_name" };
    return { ok: true, detail: `coach="${body.coach_name}" niche=${body.niche}` };
  });

  await check("GET /api/branding → missing key returns 400", async () => {
    const res = await fetch(`${API_BASE}/branding`);
    return { ok: res.status === 400, detail: `HTTP ${res.status}` };
  });

  await check("GET /api/branding → invalid key returns 404", async () => {
    const res = await fetch(brandingUrl("invalid-xyz-999"));
    return { ok: res.status === 404, detail: `HTTP ${res.status}` };
  });

  await check("GET /api/history → missing key returns 401", async () => {
    const res = await fetch(`${API_BASE}/history?client_id=test&agent=intake`);
    return { ok: res.status === 401, detail: `HTTP ${res.status}` };
  });

  await check("GET /api/history → dev-license returns messages array", async () => {
    const res = await fetch(
      `${API_BASE}/history?client_id=${CLIENT_ID}&agent=intake`,
      { headers: { "x-license-key": DEV_LICENSE } }
    );
    const body = await json<{ messages?: unknown[]; error?: string }>(res);
    if (!res.ok) return { ok: false, detail: body.error ?? `HTTP ${res.status}` };
    if (!Array.isArray(body.messages)) return { ok: false, detail: "messages not an array" };
    return { ok: true, detail: `${body.messages.length} messages` };
  });

  await check("POST /api/chat → missing key returns 401", async () => {
    const res = await fetch(`${API_BASE}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: CLIENT_ID, message: "hello", agent: "session" }),
    });
    return { ok: res.status === 401, detail: `HTTP ${res.status}` };
  });

  await check("POST /api/chat → dev-license intake responds without JSON/markdown", async () => {
    const res = await fetch(`${API_BASE}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-license-key": DEV_LICENSE },
      body: JSON.stringify({ client_id: CLIENT_ID, message: "I want to grow as a leader", agent: "intake" }),
    });
    const body = await json<{ reply?: string; error?: string }>(res);
    if (!res.ok) return { ok: false, detail: body.error ?? `HTTP ${res.status}` };
    if (!body.reply) return { ok: false, detail: "No reply in response" };
    const hasJson = /\{[\s\S]*"[^"]+"\s*:/.test(body.reply);
    const hasMarkdownFence = body.reply.includes("```");
    const hasHeaders = /^#{1,4}\s/m.test(body.reply);
    if (hasJson) return { ok: false, detail: `Reply contains JSON: ${body.reply.slice(0, 80)}` };
    if (hasMarkdownFence) return { ok: false, detail: "Reply contains code fences" };
    if (hasHeaders) return { ok: false, detail: "Reply contains markdown headers" };
    return { ok: true, detail: `${body.reply.length} chars, clean text` };
  });

  await check("POST /api/chat → session agent responds", async () => {
    const res = await fetch(`${API_BASE}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-license-key": DEV_LICENSE },
      body: JSON.stringify({ client_id: CLIENT_ID, message: "My energy is good today", agent: "session" }),
    });
    const body = await json<{ reply?: string; error?: string }>(res);
    if (!res.ok) return { ok: false, detail: body.error ?? `HTTP ${res.status}` };
    if (!body.reply || body.reply.length < 10) return { ok: false, detail: "Empty or missing reply" };
    return { ok: true, detail: `${body.reply.length} chars` };
  });

  await check("POST /api/journal → returns analysis + scores", async () => {
    const res = await fetch(`${API_BASE}/journal`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-license-key": DEV_LICENSE },
      body: JSON.stringify({
        client_id: CLIENT_ID,
        entry_text: "Today I felt stuck on a decision. I kept second-guessing myself but eventually committed.",
      }),
    });
    const body = await json<{
      analysis?: string;
      patterns?: string[];
      scores?: { clarity?: number; momentum?: number; alignment?: number };
      error?: string;
    }>(res);
    if (!res.ok) return { ok: false, detail: body.error ?? `HTTP ${res.status}` };
    if (!body.analysis) return { ok: false, detail: "Missing analysis field" };
    if (!body.scores) return { ok: false, detail: "Missing scores field" };
    const { clarity = -1, momentum = -1, alignment = -1 } = body.scores;
    const scoresValid = [clarity, momentum, alignment].every((s) => s >= 0 && s <= 100);
    if (!scoresValid) return { ok: false, detail: `Invalid scores: ${JSON.stringify(body.scores)}` };
    return { ok: true, detail: `clarity=${clarity} momentum=${momentum} alignment=${alignment}` };
  });

  await check("GET /api/admin/licenses → no secret returns 403", async () => {
    const res = await fetch(`${API_BASE}/admin/licenses`);
    return { ok: res.status === 403, detail: `HTTP ${res.status}` };
  });

  if (adminGate) {
    await check("GET /api/admin/licenses → master secret returns array", async () => {
      const res = await fetch(`${API_BASE}/admin/licenses`, {
        headers: { "x-admin-secret": adminGate },
      });
      const body = await json<unknown[]>(res);
      if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
      if (!Array.isArray(body)) return { ok: false, detail: "Response not an array" };
      return { ok: true, detail: `${body.length} licenses` };
    });

    await check("POST /api/admin/license → creates license and returns key", async () => {
      const res = await fetch(`${API_BASE}/admin/license`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          admin_secret: adminGate,
          name: "Health Check Coach",
          niche: "career",
          tier: "starter",
          brand_voice: "warm",
          methodology: "test",
        }),
      });
      const body = await json<{ license_key?: string; error?: string }>(res);
      if (!res.ok) return { ok: false, detail: body.error ?? `HTTP ${res.status}` };
      if (!body.license_key) return { ok: false, detail: "No license_key in response" };
      return { ok: true, detail: `created (${body.license_key.length} chars)` };
    });

    await check("GET /api/admin/clients → missing key returns 400", async () => {
      const res = await fetch(`${API_BASE}/admin/clients`, {
        headers: { "x-admin-secret": adminGate },
      });
      return { ok: res.status === 400, detail: `HTTP ${res.status}` };
    });

    await check("GET /api/admin/clients → dev-license returns array", async () => {
      const res = await fetch(adminClientsUrl(DEV_LICENSE), {
        headers: { "x-admin-secret": adminGate },
      });
      const body = await json<unknown[]>(res);
      if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
      if (!Array.isArray(body)) return { ok: false, detail: "Response not an array" };
      return { ok: true, detail: `${body.length} clients` };
    });
  } else {
    console.log("  \x1b[2m⚠ Skipping admin tests — adminGate not set\x1b[0m");
  }

  console.log("\n " + "─".repeat(60));
  const total = results.length;
  const passed = total - failed;
  const color = failed === 0 ? "\x1b[32m" : "\x1b[31m";
  console.log(
    `\n ${color}\x1b[1m${passed}/${total} passed\x1b[0m${failed > 0 ? `  (${failed} failed)` : ""}\n`
  );

  if (failed > 0) {
    console.log(" Failed checks:");
    results.filter((r) => !r.pass).forEach((r) => {
      console.log(`   \x1b[31m• ${r.name}\x1b[0m`);
      console.log(`     ${r.detail}`);
    });
    console.log();
    process.exit(1);
  }
}

run().catch((e: unknown) => {
  console.error("\x1b[31m FATAL:", e, "\x1b[0m");
  process.exit(1);
});
