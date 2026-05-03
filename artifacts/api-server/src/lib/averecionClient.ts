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
 * All methods are safe to call even when Averecion is unreachable —
 * errors are swallowed and governance defaults to approved so the
 * coaching experience is never interrupted.
 */

const SDK_VERSION = "2.0.0";
const TIMEOUT_MS  = 5_000;
const REG_TIMEOUT = 10_000;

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
      await fetch(`${this.baseUrl}/api/governance/outcome`, {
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

    const agent = await this.registerAgent({
      name: "CoachingIt",
      description: "AverNova AI coaching platform — 4 agents: Intake, Session, Journal, Accountability",
      capabilities: ["read", "write", "execute"],
    });

    if (agent) {
      this._agentId       = agent.id;
      this._heartbeatToken = agent.heartbeatToken;
      this._ready         = true;
      console.info(`[averecion] Agent registered — id=${agent.id} status=${agent.status}`);

      // Heartbeat every 60 s
      this._heartbeatTimer = setInterval(() => { void this.sendHeartbeat(); }, 60_000);
    }
  }

  get isReady(): boolean          { return this._ready; }
  get registeredAgentId(): string | null { return this._agentId; }
}

// ── Singleton — shared across the whole API server process ───────────────────

export const averecion = new AverecionClient({
  baseUrl:        process.env["AVERECION_URL"]    ?? "",
  organizationId: process.env["AVERECION_ORG_ID"] ?? "",
  apiKey:         process.env["AVERECION_API_KEY"] ?? "",
});
