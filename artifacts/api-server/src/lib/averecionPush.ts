/**
 * Averecion Governance — Outbound Push Client
 *
 * Sends governance events FROM CoachingIt TO the Averecion Governance
 * platform at POST /api/ingest.
 *
 * Fire-and-forget: errors are logged but never thrown so they cannot
 * break the main request path.
 *
 * Event types pushed:
 *   agent_response    — every AI agent reply (with sanitised preview)
 *   journal_analysis  — journal scores + pattern count
 *   session_start     — first message to a session agent
 *   license_created   — new coach license provisioned
 *   platform_health   — monitor cycle summary (called by monitor integration)
 */

const AVERECION_URL   = process.env["AVERECION_URL"];
const AVERECION_KEY   = process.env["AVERECION_API_KEY"];
const AVERECION_ORG   = process.env["AVERECION_ORG_ID"];

const AGENT_NAME      = "CoachingIt";
const PUSH_TIMEOUT_MS = 5_000;

export interface GovernanceEvent {
  type: string;
  licenseKey?: string;
  clientId?: string;
  agentType?: string;
  [key: string]: unknown;
}

let _disabled = false;

function isConfigured(): boolean {
  if (_disabled) return false;
  if (!AVERECION_URL || !AVERECION_KEY) {
    return false;
  }
  return true;
}

/**
 * Push a governance event to Averecion. Fire-and-forget.
 * Never throws — all errors are swallowed after logging.
 */
export function pushGovernanceEvent(event: GovernanceEvent): void {
  if (!isConfigured()) return;

  const payload = {
    agent: AGENT_NAME,
    ...(AVERECION_ORG ? { orgId: AVERECION_ORG } : {}),
    type: event.type,
    timestamp: new Date().toISOString(),
    source: "coachingit",
    data: event,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PUSH_TIMEOUT_MS);

  fetch(`${AVERECION_URL}/api/ingest`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": AVERECION_KEY!,
    },
    body: JSON.stringify(payload),
    signal: controller.signal,
  })
    .then(async (res) => {
      clearTimeout(timer);
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        console.warn(`[averecion] push failed ${res.status}: ${body}`);
      }
    })
    .catch((err: unknown) => {
      clearTimeout(timer);
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("aborted")) {
        console.warn("[averecion] push timeout", { ms: PUSH_TIMEOUT_MS, eventType: event.type });
      } else {
        console.warn("[averecion] push error", { eventType: event.type, error: msg });
      }
    });
}

// ── Typed convenience helpers ─────────────────────────────────────────────────

export function pushAgentResponse(opts: {
  licenseKey: string;
  clientId: string;
  agentType: string;
  responseLength: number;
  responsePreview: string;
  model: string;
}): void {
  pushGovernanceEvent({
    type: "agent_response",
    ...opts,
  });
}

export function pushJournalAnalysis(opts: {
  licenseKey: string;
  clientId: string;
  clarity: number;
  momentum: number;
  alignment: number;
  patternCount: number;
  entryLength: number;
}): void {
  pushGovernanceEvent({
    type: "journal_analysis",
    ...opts,
  });
}

export function pushSessionStart(opts: {
  licenseKey: string;
  clientId: string;
  agentType: string;
}): void {
  pushGovernanceEvent({
    type: "session_start",
    ...opts,
  });
}

export function pushLicenseCreated(opts: {
  licenseKey: string;
  coachName: string;
  niche: string;
  tier: string;
}): void {
  pushGovernanceEvent({
    type: "license_created",
    ...opts,
  });
}

export function pushPlatformHealth(opts: {
  cycleNumber: number;
  passed: number;
  total: number;
  consecutiveFailures: number;
  healthy: boolean;
}): void {
  pushGovernanceEvent({
    type: "platform_health",
    ...opts,
  });
}
