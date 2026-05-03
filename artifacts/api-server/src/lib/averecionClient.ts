/**
 * Averecion Governance SDK Client
 *
 * Implements the AverecionClient interface exactly as documented:
 *
 *   const averecion = new AverecionClient({ baseUrl, organizationId, apiKey });
 *   const status   = await averecion.verifyConnection();
 *   await averecion.registerAgent({ name, description, capabilities });
 *   const decision = await averecion.checkGovernance(agentName, action, context);
 *   if (decision.approved) { await averecion.reportOutcome(agentName, action, true); }
 *
 * Agent ID + heartbeat token are persisted to the DB (platform_settings table)
 * so restarts reconnect to the existing Averecion agent instead of creating
 * a duplicate record on every deploy.
 *
 * All methods are safe to call even when Averecion is unreachable —
 * errors are swallowed and governance defaults to approved so the
 * coaching experience is never interrupted.
 */

import { getPlatformSetting, setPlatformSetting } from "./dbHelpers.js";

const SDK_VERSION = "2.0.0";
const TIMEOUT_MS  = 5_000;
const REG_TIMEOUT = 10_000;
const AGENT_ID_KEY     = "averecion_agent_id";
const HEARTBEAT_KEY    = "averecion_heartbeat_token";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ConnectionStatus {
  connected: boolean;
  status?: string;
  timestamp?: string;
}

export interface GovernanceDecision {
  /** true when action may proceed (approved or supervised-requires-approval) */
  approved: boolean;
  /** raw status from Averecion: "approved" | "requires_approval" | "denied" | "skipped" | "error" */
  status: string;
  reason?: string;
  alignmentScore?: number;
  approvalId?: string;
  runId?: string;
}

export interface GovernanceStats {
  connected: boolean;
  agentId: string | null;
  isReady: boolean;
  reliabilityScore: number;
  totalDecisions: number;
  isAutonomous: boolean;
  message: string;
  lastAlignmentScore: number | null;
}

interface RegisteredAgent {
  id: string;
  name: string;
  status: string;
  heartbeatToken: string | null;
}

interface AverecionClientOptions {
  baseUrl: string;
  organizationId: string;
  apiKey: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function withTimeout(ms: number): AbortSignal {
  return AbortSignal.timeout(ms);
}

// ── Client ────────────────────────────────────────────────────────────────────

export class AverecionClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly orgId: string;
  private readonly endpoint: string;

  private _agentId: string | null = null;
  private _heartbeatToken: string | null = null;
  private _heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private _ready = false;

  // Stats cached from last reportOutcome response
  private _stats: GovernanceStats = {
    connected: false,
    agentId: null,
    isReady: false,
    reliabilityScore: 0,
    totalDecisions: 0,
    isAutonomous: false,
    message: "",
    lastAlignmentScore: null,
  };

  constructor(opts: AverecionClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.apiKey  = opts.apiKey;
    this.orgId   = opts.organizationId;
    // Public URL Averecion will use to call back into CoachingIt
    this.endpoint = process.env["REPLIT_DEV_DOMAIN"]
      ? `https://${process.env["REPLIT_DEV_DOMAIN"]}/api-server/api`
      : "https://coachingit.avernovaplatform.com/api";
  }

  private stdHeaders(extra: Record<string, string> = {}): Record<string, string> {
    return {
      "Content-Type": "application/json",
      "X-API-Key": this.apiKey,
      "X-SDK-Version": SDK_VERSION,
      ...extra,
    };
  }

  // ── verifyConnection ────────────────────────────────────────────────────────

  async verifyConnection(): Promise<ConnectionStatus> {
    try {
      const res = await fetch(`${this.baseUrl}/api/health`, {
        headers: this.stdHeaders(),
        signal: withTimeout(TIMEOUT_MS),
      });
      const body = await res.json() as { status?: string; timestamp?: string };
      return {
        connected: res.ok && body.status === "healthy",
        status: body.status,
        timestamp: body.timestamp,
      };
    } catch {
      return { connected: false };
    }
  }

  // ── registerAgent ───────────────────────────────────────────────────────────

  async registerAgent(opts: {
    name: string;
    description: string;
    capabilities: string[];
  }): Promise<RegisteredAgent | null> {
    try {
      const res = await fetch(`${this.baseUrl}/api/agents`, {
        method: "POST",
        headers: this.stdHeaders(),
        body: JSON.stringify({
          name: opts.name,
          description: opts.description,
          capabilities: opts.capabilities,
          endpoint: this.endpoint,
          ...(this.orgId ? { orgId: this.orgId } : {}),
        }),
        signal: withTimeout(REG_TIMEOUT),
      });
      const body = await res.json() as {
        id?: string;
        name?: string;
        status?: string;
        heartbeatToken?: string;
        error?: unknown;
      };
      if (!res.ok || !body.id) {
        console.warn("[averecion] registerAgent failed:", JSON.stringify(body));
        return null;
      }
      return {
        id: body.id,
        name: body.name ?? opts.name,
        status: body.status ?? "unknown",
        heartbeatToken: body.heartbeatToken ?? null,
      };
    } catch (err) {
      console.warn("[averecion] registerAgent error:", err instanceof Error ? err.message : String(err));
      return null;
    }
  }

  // ── checkGovernance ─────────────────────────────────────────────────────────

  async checkGovernance(
    _agentName: string,
    action: string,
    context: Record<string, unknown> = {}
  ): Promise<GovernanceDecision> {
    if (!this._agentId) return { approved: true, status: "skipped" };
    try {
      const res = await fetch(`${this.baseUrl}/api/governance/check`, {
        method: "POST",
        headers: this.stdHeaders(),
        body: JSON.stringify({ agentId: this._agentId, action, context }),
        signal: withTimeout(TIMEOUT_MS),
      });
      const body = await res.json() as {
        status?: string;
        reason?: string;
        alignmentScore?: number;
        approvalId?: string;
        runId?: string;
      };
      const status = body.status ?? "unknown";

      // In supervised mode "requires_approval" → proceed but log
      // "denied" → block
      const approved = status === "approved" || status === "requires_approval";
      if (status === "denied") {
        console.warn(`[averecion] governance DENIED: action=${action} reason=${body.reason ?? ""}`);
      } else if (status === "requires_approval") {
        console.info(`[averecion] supervised — proceeding: action=${action} approvalId=${body.approvalId ?? ""}`);
      }

      // Cache latest alignment score for stats
      if (body.alignmentScore != null) {
        this._stats.lastAlignmentScore = body.alignmentScore;
      }

      return {
        approved,
        status,
        reason: body.reason,
        alignmentScore: body.alignmentScore,
        approvalId: body.approvalId,
        runId: body.runId,
      };
    } catch {
      // Never block on governance errors
      return { approved: true, status: "error" };
    }
  }

  // ── reportOutcome ───────────────────────────────────────────────────────────

  async reportOutcome(
    _agentName: string,
    action: string,
    success: boolean,
    ctx?: { runId?: string; approvalId?: string }
  ): Promise<void> {
    if (!this._agentId) return;
    try {
      const res = await fetch(`${this.baseUrl}/api/governance/outcome`, {
        method: "POST",
        headers: this.stdHeaders(),
        body: JSON.stringify({
          agentId: this._agentId,
          action,
          outcome: success ? "completed" : "failed",
          success,
          ...(ctx?.runId      ? { runId: ctx.runId }           : {}),
          ...(ctx?.approvalId ? { approvalId: ctx.approvalId } : {}),
        }),
        signal: withTimeout(TIMEOUT_MS),
      });
      if (res.ok) {
        const body = await res.json() as {
          reliabilityScore?: number;
          totalDecisions?: number;
          isAutonomous?: boolean;
          message?: string;
        };
        // Cache outcome stats for the admin panel
        this._stats.reliabilityScore  = body.reliabilityScore  ?? this._stats.reliabilityScore;
        this._stats.totalDecisions     = body.totalDecisions    ?? this._stats.totalDecisions;
        this._stats.isAutonomous       = body.isAutonomous      ?? this._stats.isAutonomous;
        this._stats.message            = body.message           ?? this._stats.message;
      }
    } catch {
      // fire-and-forget
    }
  }

  // ── heartbeat ───────────────────────────────────────────────────────────────

  private async sendHeartbeat(): Promise<void> {
    if (!this._agentId || !this._heartbeatToken) return;
    try {
      await fetch(`${this.baseUrl}/api/agents/${this._agentId}/heartbeat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-agent-token": this._heartbeatToken,
        },
        body: JSON.stringify({ status: "online" }),
        signal: withTimeout(TIMEOUT_MS),
      });
    } catch {
      // ignore
    }
  }

  // ── initialize (call once at startup) ──────────────────────────────────────

  async initialize(): Promise<void> {
    const conn = await this.verifyConnection();
    if (!conn.connected) {
      console.warn("[averecion] Governance unavailable — operating without governance checks");
      return;
    }
    console.info("[averecion] Connected to Averecion Governance");
    this._stats.connected = true;

    // ── Task 1: try to reconnect using persisted agent ID ──────────────────
    const persistedId    = await getPlatformSetting(AGENT_ID_KEY);
    const persistedToken = await getPlatformSetting(HEARTBEAT_KEY);

    if (persistedId) {
      this._agentId        = persistedId;
      this._heartbeatToken = persistedToken;
      this._ready          = true;
      this._stats.agentId  = persistedId;
      this._stats.isReady  = true;
      console.info(`[averecion] Reconnected to existing agent — id=${persistedId}`);
      this._heartbeatTimer = setInterval(() => { void this.sendHeartbeat(); }, 60_000);
      return;
    }

    // No persisted ID — register fresh
    const agent = await this.registerAgent({
      name: "CoachingIt",
      description: "AverNova AI coaching platform — 4 agents: Intake, Session, Journal, Accountability",
      capabilities: ["read", "write", "execute"],
    });

    if (agent) {
      this._agentId        = agent.id;
      this._heartbeatToken = agent.heartbeatToken;
      this._ready          = true;
      this._stats.agentId  = agent.id;
      this._stats.isReady  = true;
      console.info(`[averecion] Agent registered — id=${agent.id} status=${agent.status}`);

      // Persist so future restarts reconnect instead of re-registering
      await setPlatformSetting(AGENT_ID_KEY, agent.id);
      if (agent.heartbeatToken) {
        await setPlatformSetting(HEARTBEAT_KEY, agent.heartbeatToken);
      }

      // Heartbeat every 60 s
      this._heartbeatTimer = setInterval(() => { void this.sendHeartbeat(); }, 60_000);
    }
  }

  // ── Public accessors ───────────────────────────────────────────────────────

  get isReady(): boolean                { return this._ready; }
  get registeredAgentId(): string | null { return this._agentId; }
  get stats(): GovernanceStats          { return { ...this._stats }; }
}

// ── Singleton — shared across the whole API server process ───────────────────

export const averecion = new AverecionClient({
  baseUrl:        process.env["AVERECION_URL"]    ?? "",
  organizationId: process.env["AVERECION_ORG_ID"] ?? "",
  apiKey:         process.env["AVERECION_API_KEY"] ?? "",
});
