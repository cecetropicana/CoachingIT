import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { getLicense, getOrCreateSession, getHistory, saveMessages, getPriorJournalEntries, saveJournalEntry, createLicense, listLicensesWithStats, listClientsByLicense } from "../lib/dbHelpers.js";
import { callNemotron, buildSystemPrompt, NVIDIA_MODEL } from "../lib/nemotron.js";
import { generateLicenseKey } from "../lib/coachStore.js";
import type { CoachConfig } from "../lib/coachStore.js";
import { pushAgentResponse, pushJournalAnalysis, pushSessionStart, pushLicenseCreated } from "../lib/averecionPush.js";
import { averecion } from "../lib/averecionClient.js";

declare global {
  namespace Express {
    interface Request {
      licenseKey?: string;
      coachConfig?: CoachConfig;
    }
  }
}

const router: IRouter = Router();

const MASTER_KEY = process.env["MASTER_SECRET"];
if (!MASTER_KEY) {
  throw new Error("MASTER_SECRET environment variable must be set.");
}
const USE_DB = !!process.env["DATABASE_URL"];
const ALLOW_DEV_LICENSE = process.env["NODE_ENV"] !== "production";

async function validateLicense(req: Request, res: Response, next: NextFunction): Promise<void> {
  const key = (req.headers["x-license-key"] as string) || req.body?.license_key;

  if (key === "dev-license" && ALLOW_DEV_LICENSE) {
    req.licenseKey = "dev-license";
    req.coachConfig = {
      license_key: "dev-license",
      coach_name: "Demo Coach",
      niche: "career",
      brand_voice: "warm and direct",
      methodology: "Core Coaching",
      tier: "growth",
      active: true,
      app_name: null,
      brand_color: null,
      logo_url: null,
    };
    return next();
  }

  if (!key) {
    res.status(401).json({ error: "License key required" });
    return;
  }

  try {
    const lic = await getLicense(key);
    if (!lic || !lic.active) {
      res.status(401).json({ error: "Invalid license" });
      return;
    }
    req.licenseKey = key;
    req.coachConfig = lic;
    next();
  } catch {
    res.status(500).json({ error: "Auth failed" });
  }
}

router.get("/healthz", (_req, res) => {
  res.redirect(301, "/api/health");
});

router.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    model: NVIDIA_MODEL,
    db: USE_DB ? "connected" : "memory",
    ts: new Date().toISOString(),
  });
});

router.get("/validate-license", validateLicense, (req, res) => {
  const cfg = req.coachConfig!;
  res.json({
    valid: true,
    coach: {
      coach_name: cfg.coach_name,
      niche: cfg.niche,
      brand_voice: cfg.brand_voice,
      methodology: cfg.methodology,
      tier: cfg.tier,
      app_name: cfg.app_name ?? null,
      brand_color: cfg.brand_color ?? null,
      logo_url: cfg.logo_url ?? null,
    },
  });
});

router.post("/admin/license", async (req, res) => {
  const { name, niche, tier, brand_voice, methodology, admin_secret, app_name, brand_color, logo_url } = req.body as Record<string, string>;
  if (admin_secret !== MASTER_KEY) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const key = generateLicenseKey(name || "coach");
  try {
    await createLicense(key, name, niche || "general", tier || "starter", brand_voice || "", methodology || "", app_name, brand_color, logo_url);
    pushLicenseCreated({ licenseKey: key, coachName: name, niche: niche || "general", tier: tier || "starter" });
    res.json({ license_key: key, coach_name: name, tier: tier || "starter" });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

router.get("/admin/licenses", async (req, res) => {
  const adminSecret = req.headers["x-admin-secret"] as string | undefined;
  if (adminSecret !== MASTER_KEY) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  try {
    const licenses = await listLicensesWithStats();
    res.json(licenses);
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

router.get("/branding", async (req, res) => {
  const { license_key } = req.query as { license_key?: string };
  if (!license_key) {
    res.status(400).json({ error: "license_key required" });
    return;
  }
  if (license_key === "dev-license" && ALLOW_DEV_LICENSE) {
    res.json({ coach_name: "Demo Coach", niche: "career" });
    return;
  }
  try {
    const lic = await getLicense(license_key);
    if (!lic || !lic.active) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json({ coach_name: lic.coach_name, niche: lic.niche });
  } catch {
    res.status(500).json({ error: "Lookup failed" });
  }
});

router.get("/admin/governance", async (req, res) => {
  const adminSecret = req.headers["x-admin-secret"] as string | undefined;
  if (adminSecret !== MASTER_KEY) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  res.json(averecion.stats);
});

router.get("/admin/clients", async (req, res) => {
  const adminSecret = req.headers["x-admin-secret"] as string | undefined;
  if (adminSecret !== MASTER_KEY) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const { license_key } = req.query as { license_key?: string };
  if (!license_key) {
    res.status(400).json({ error: "license_key required" });
    return;
  }
  try {
    const clients = await listClientsByLicense(license_key);
    res.json(clients);
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

router.get("/history", validateLicense, async (req, res) => {
  const { client_id, agent } = req.query as { client_id?: string; agent?: string };

  if (!client_id || !agent) {
    res.status(400).json({ error: "client_id and agent are required" });
    return;
  }

  try {
    const session = await getOrCreateSession(req.licenseKey!, client_id);
    const history = await getHistory(session.id, agent);
    const messages = history.map((m) => ({
      role: m.role === "assistant" ? "ai" : m.role,
      text: m.content,
    }));
    res.json({ messages });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

router.post("/chat", validateLicense, async (req, res) => {
  const { client_id, message, agent = "session" } = req.body as {
    client_id: string;
    message: string;
    agent?: string;
  };

  if (!client_id || !message) {
    res.status(400).json({ error: "client_id and message required" });
    return;
  }

  try {
    const session = await getOrCreateSession(req.licenseKey!, client_id);
    const history = await getHistory(session.id, agent);

    if (history.length === 0) {
      pushSessionStart({ licenseKey: req.licenseKey!, clientId: client_id, agentType: agent });
    }

    // ── Governance pre-check ────────────────────────────────────────────────
    const decision = await averecion.checkGovernance("CoachingIt", `agent_${agent}`, {
      licenseKey: req.licenseKey,
      clientId: client_id,
      agentType: agent,
      messageLength: message.length,
    });

    if (!decision.approved) {
      res.status(451).json({ error: "Action blocked by governance policy", reason: decision.reason });
      return;
    }

    const messages = [...history, { role: "user", content: message }];
    const systemPrompt = buildSystemPrompt(agent, req.coachConfig);
    const reply = await callNemotron(systemPrompt, messages);
    await saveMessages(session.id, agent, message, reply);

    // ── Governance outcome + ingest push ────────────────────────────────────
    void averecion.reportOutcome("CoachingIt", `agent_${agent}`, true, {
      runId: decision.runId,
      approvalId: decision.approvalId,
    });
    pushAgentResponse({
      licenseKey: req.licenseKey!,
      clientId: client_id,
      agentType: agent,
      responseLength: reply.length,
      responsePreview: reply.slice(0, 120),
      model: NVIDIA_MODEL,
    });

    res.json({
      reply,
      session_id: session.id,
      agent,
      ...(decision.alignmentScore != null ? { governance_score: decision.alignmentScore } : {}),
    });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

router.post("/journal", validateLicense, async (req, res) => {
  const { client_id, entry_text } = req.body as { client_id: string; entry_text: string };

  if (!client_id || !entry_text) {
    res.status(400).json({ error: "client_id and entry_text required" });
    return;
  }

  try {
    const session = await getOrCreateSession(req.licenseKey!, client_id);

    // ── Governance pre-check ──────────────────────────────────────────────────
    const journalDecision = await averecion.checkGovernance("CoachingIt", "journal_analysis", {
      licenseKey: req.licenseKey,
      clientId: client_id,
      entryLength: entry_text.length,
    });
    if (!journalDecision.approved) {
      res.status(451).json({ error: "Action blocked by governance policy", reason: journalDecision.reason });
      return;
    }

    const priorEntries = await getPriorJournalEntries(session.id);
    const priorContext =
      priorEntries.length > 0
        ? "\n\nPrior entries: " + priorEntries.join(" | ")
        : "";
    const systemPrompt = buildSystemPrompt("journal", req.coachConfig) + priorContext;
    const raw = await callNemotron(
      systemPrompt,
      [{ role: "user", content: `Journal entry: "${entry_text}"` }],
      { temperature: 0.4, max_tokens: 800 }
    );

    let parsed: {
      analysis: string;
      patterns: string[];
      scores: { clarity: number; momentum: number; alignment: number };
    } = {
      analysis: raw,
      patterns: [],
      scores: { clarity: 50, momentum: 50, alignment: 50 },
    };

    try {
      const m = raw.match(/\{[\s\S]*\}/);
      if (m) {
        const extracted = JSON.parse(m[0]) as Partial<typeof parsed>;
        parsed = { ...parsed, ...extracted };
      }
    } catch {
      // keep defaults
    }

    await saveJournalEntry(session.id, entry_text, parsed.analysis, parsed.patterns, parsed.scores);

    // ── Governance outcome ────────────────────────────────────────────────────
    void averecion.reportOutcome("CoachingIt", "journal_analysis", true, {
      runId: journalDecision.runId,
      approvalId: journalDecision.approvalId,
    });

    pushJournalAnalysis({
      licenseKey: req.licenseKey!,
      clientId: client_id,
      clarity: parsed.scores.clarity,
      momentum: parsed.scores.momentum,
      alignment: parsed.scores.alignment,
      patternCount: parsed.patterns.length,
      entryLength: entry_text.length,
    });

    res.json(parsed);
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

export default router;
