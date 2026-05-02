/**
 * AverNova Governance MCP Server
 *
 * Exposes CoachingIt governance data via the Model Context Protocol (MCP).
 * Mount at /mcp/governance — requires x-governance-secret header.
 *
 * Tools exposed:
 *   list_agents          — all 4 registered coaching agents + health
 *   get_platform_health  — live monitor status (cycle summaries, restarts)
 *   get_audit_log        — timestamped governance event stream
 *   list_licenses        — all coach licenses with session/client counts
 *   get_client_activity  — per-client scores and session data for a license
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Router } from "express";
import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import { z } from "zod";
import { listLicensesWithStats, listClientsByLicense } from "./lib/dbHelpers.js";

const MASTER_SECRET = process.env["MASTER_SECRET"];
const SERVER_VERSION = "1.0.0";

// ── Registered AverNova agents ────────────────────────────────────────────────

const REGISTERED_AGENTS = [
  {
    id: "intake",
    name: "Intake Agent",
    role: "Onboarding & Assessment",
    description:
      "Asks 4 conversational questions to understand the client. Synthesises findings in plain text. Never outputs JSON or markdown.",
    output_type: "conversational_text",
    endpoint: "POST /api/chat { agent: 'intake' }",
  },
  {
    id: "session",
    name: "Session Agent",
    role: "Daily Coaching Session",
    description:
      "Guides one focused daily session — checks energy and intent, offers a relevant practice. Max 150 words, plain text only.",
    output_type: "conversational_text",
    endpoint: "POST /api/chat { agent: 'session' }",
  },
  {
    id: "journal",
    name: "Journal Agent",
    role: "Behavioural Pattern Analyst",
    description:
      "Reads journal entries and surfaces patterns. Returns structured JSON with analysis, patterns array, and clarity/momentum/alignment scores (0–100).",
    output_type: "structured_json",
    endpoint: "POST /api/journal",
  },
  {
    id: "accountability",
    name: "Accountability Agent",
    role: "Progress Synthesiser",
    description:
      "Reviews the client journey, surfaces what is working, stalling, and next. One concrete next action. Plain text, no platitudes.",
    output_type: "conversational_text",
    endpoint: "POST /api/chat { agent: 'accountability' }",
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function readMonitorStatus(): Record<string, unknown> {
  try {
    return JSON.parse(readFileSync("/tmp/coachingit-status.json", "utf8")) as Record<string, unknown>;
  } catch {
    return {
      error: "Monitor status unavailable — ensure platform-monitor workflow is running",
      timestamp: new Date().toISOString(),
    };
  }
}

function readAuditLog(limit: number): string[] {
  try {
    const raw = readFileSync("/tmp/coachingit-events.log", "utf8");
    const lines = raw.trim().split("\n").filter(Boolean);
    return lines.slice(-Math.min(limit, 500));
  } catch {
    return ["[ERROR] Audit log unavailable — ensure platform-monitor workflow is running"];
  }
}

// ── Governance MCP server factory ─────────────────────────────────────────────

function createGovernanceServer(): McpServer {
  const server = new McpServer({
    name: "coachingit-governance",
    version: SERVER_VERSION,
  });

  // ── Tool: list_agents ──────────────────────────────────────────────────────
  server.tool(
    "list_agents",
    "List all registered AverNova coaching agents, their roles, descriptions, and current health status",
    {},
    async () => {
      const status = readMonitorStatus();
      const failed = (status["lastFailedChecks"] as string[] | undefined) ?? [];

      const agents = REGISTERED_AGENTS.map((agent) => ({
        ...agent,
        health: failed.some((f) => f.toLowerCase().includes(`[${agent.id}]`)) ? "degraded" : "healthy",
      }));

      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify(
            {
              agents,
              total: agents.length,
              healthy: agents.filter((a) => a.health === "healthy").length,
              degraded: agents.filter((a) => a.health === "degraded").length,
              platform_healthy: status["healthy"] ?? null,
              queried_at: new Date().toISOString(),
            },
            null, 2
          ),
        }],
      };
    }
  );

  // ── Tool: get_platform_health ──────────────────────────────────────────────
  server.tool(
    "get_platform_health",
    "Get the latest platform health status — check results, consecutive failures, restart history, and cycle count",
    {},
    async () => {
      const status = readMonitorStatus();
      return {
        content: [{ type: "text" as const, text: JSON.stringify(status, null, 2) }],
      };
    }
  );

  // ── Tool: get_audit_log ────────────────────────────────────────────────────
  server.tool(
    "get_audit_log",
    "Retrieve recent governance audit events from the platform monitor. Events include check pass/fail, restart attempts, and cycle summaries.",
    {
      limit: z
        .number()
        .min(1)
        .max(500)
        .default(100)
        .describe("How many of the most recent events to return (max 500)"),
    },
    async ({ limit }) => {
      const n = limit ?? 100;
      const events = readAuditLog(n);
      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify(
            { events, count: events.length, requested: n, queried_at: new Date().toISOString() },
            null, 2
          ),
        }],
      };
    }
  );

  // ── Tool: list_licenses ────────────────────────────────────────────────────
  server.tool(
    "list_licenses",
    "List all coach licenses with session counts, last activity timestamp, tier, niche, and white-label branding config",
    {},
    async () => {
      const licenses = await listLicensesWithStats();
      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify(
            {
              licenses,
              total: licenses.length,
              active: licenses.filter((l) => l.active).length,
              inactive: licenses.filter((l) => !l.active).length,
              queried_at: new Date().toISOString(),
            },
            null, 2
          ),
        }],
      };
    }
  );

  // ── Tool: get_client_activity ──────────────────────────────────────────────
  server.tool(
    "get_client_activity",
    "Get per-client activity for a specific coach license — session counts, journal counts, and clarity/momentum/alignment scores",
    {
      license_key: z.string().describe("The coach license key to query clients for"),
    },
    async ({ license_key }) => {
      const clients = await listClientsByLicense(license_key);
      const avgScore = (key: "clarity" | "momentum" | "alignment") =>
        clients.length ? Math.round(clients.reduce((s, c) => s + c[key], 0) / clients.length) : 0;

      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify(
            {
              license_key,
              clients,
              summary: {
                total_clients: clients.length,
                avg_clarity: avgScore("clarity"),
                avg_momentum: avgScore("momentum"),
                avg_alignment: avgScore("alignment"),
              },
              queried_at: new Date().toISOString(),
            },
            null, 2
          ),
        }],
      };
    }
  );

  return server;
}

// ── Session map ───────────────────────────────────────────────────────────────

const transports = new Map<string, StreamableHTTPServerTransport>();

// ── Express router ────────────────────────────────────────────────────────────

export function createMcpGovernanceRouter(): Router {
  const router = Router();

  // ── Discovery endpoint (no auth required) ──────────────────────────────────
  router.get("/info", (_req, res) => {
    res.json({
      name: "CoachingIt Governance MCP Server",
      version: SERVER_VERSION,
      protocol: "MCP / Streamable HTTP",
      vendor: "AverNova",
      description: "Governance interface for the CoachingIt AI coaching platform",
      tools: REGISTERED_AGENTS.map((a) => a.id).concat([
        "get_platform_health",
        "get_audit_log",
        "list_licenses",
        "get_client_activity",
      ]),
      connect: "POST /mcp/governance  (requires x-governance-secret header)",
      agents: REGISTERED_AGENTS.length,
      timestamp: new Date().toISOString(),
    });
  });

  // ── Auth middleware ────────────────────────────────────────────────────────
  router.use((req, res, next) => {
    if (!MASTER_SECRET) {
      res.status(503).json({ error: "MASTER_SECRET not configured — governance MCP unavailable" });
      return;
    }
    const provided = req.headers["x-governance-secret"] as string | undefined;
    if (provided !== MASTER_SECRET) {
      res.status(403).json({ error: "Invalid x-governance-secret" });
      return;
    }
    next();
  });

  // ── POST: initialise session or handle tool call ───────────────────────────
  router.post("/", async (req, res) => {
    const existingId = req.headers["mcp-session-id"] as string | undefined;
    if (existingId && transports.has(existingId)) {
      await transports.get(existingId)!.handleRequest(req, res, req.body);
      return;
    }
    // New session
    const sessionId = randomUUID();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => sessionId });
    transport.onclose = () => { transports.delete(sessionId); };
    const server = createGovernanceServer();
    await server.connect(transport);
    transports.set(sessionId, transport);
    await transport.handleRequest(req, res, req.body);
  });

  // ── GET: SSE stream ────────────────────────────────────────────────────────
  router.get("/", async (req, res) => {
    const sessionId = req.headers["mcp-session-id"] as string | undefined;
    const transport = sessionId ? transports.get(sessionId) : undefined;
    if (!transport) { res.status(404).json({ error: "MCP session not found" }); return; }
    await transport.handleRequest(req, res);
  });

  // ── DELETE: close session ──────────────────────────────────────────────────
  router.delete("/", async (req, res) => {
    const sessionId = req.headers["mcp-session-id"] as string | undefined;
    const transport = sessionId ? transports.get(sessionId) : undefined;
    if (transport) { await transport.close(); transports.delete(sessionId!); }
    res.status(200).json({ message: "Governance session closed", timestamp: new Date().toISOString() });
  });

  return router;
}
