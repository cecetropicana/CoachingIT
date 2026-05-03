import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";

const getBase = () => {
  const base = import.meta.env.BASE_URL as string;
  return base.endsWith("/") ? base : base + "/";
};

interface LicenseWithStats {
  license_key: string;
  coach_name: string;
  niche: string;
  tier: string;
  brand_voice: string;
  methodology: string;
  active: boolean;
  created_at: string;
  session_count: number;
  last_active: string | null;
}

interface GovernanceStats {
  connected: boolean;
  agentId: string | null;
  isReady: boolean;
  reliabilityScore: number;
  totalDecisions: number;
  isAutonomous: boolean;
  message: string;
  lastAlignmentScore: number | null;
}

interface ClientWithStats {
  client_id: string;
  session_count: number;
  last_active: string | null;
  journal_count: number;
  clarity: number;
  momentum: number;
  alignment: number;
}

const TIER_COLORS: Record<string, string> = {
  starter: "rgba(255,255,255,0.4)",
  growth: "var(--ci-gold)",
  pro: "var(--ci-green)",
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function shortId(id: string): string {
  return id.length > 16 ? id.slice(0, 8) + "…" + id.slice(-4) : id;
}

function ScoreBar({ value, color }: { value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <div style={{ width: 60, height: 4, background: "rgba(255,255,255,0.08)", borderRadius: 2, overflow: "hidden" }}>
        <div style={{ width: `${value}%`, height: "100%", background: color, borderRadius: 2, transition: "width 0.4s" }} />
      </div>
      <span style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", fontFamily: "var(--app-font-mono)", width: 22 }}>{value}</span>
    </div>
  );
}

export default function Admin() {
  const [secret, setSecret] = useState("");
  const [authed, setAuthed] = useState(false);
  const [authError, setAuthError] = useState("");
  const [licenses, setLicenses] = useState<LicenseWithStats[]>([]);
  const [loading, setLoading] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSuccess, setCreateSuccess] = useState("");
  const [form, setForm] = useState({ name: "", niche: "general", tier: "starter", brand_voice: "", methodology: "" });
  const [creating, setCreating] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedLicense, setSelectedLicense] = useState<LicenseWithStats | null>(null);
  const [clients, setClients] = useState<ClientWithStats[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [govStats, setGovStats] = useState<GovernanceStats | null>(null);
  const govPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchGovernance = useCallback(async (adminSecret: string) => {
    try {
      const res = await fetch(`${getBase()}api/admin/governance`, {
        headers: { "x-admin-secret": adminSecret },
      });
      if (res.ok) {
        const data = await res.json() as GovernanceStats;
        setGovStats(data);
      }
    } catch {
      // non-fatal
    }
  }, []);

  const fetchLicenses = useCallback(async (adminSecret: string) => {
    setLoading(true);
    try {
      const res = await fetch(`${getBase()}api/admin/licenses`, {
        headers: { "x-admin-secret": adminSecret },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Forbidden" })) as { error: string };
        setAuthError(err.error || "Access denied");
        setAuthed(false);
        return;
      }
      const data = await res.json() as LicenseWithStats[];
      setLicenses(data);
      setAuthed(true);
      setAuthError("");
    } catch {
      setAuthError("Could not reach server");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchClients = useCallback(async (licenseKey: string, adminSecret: string) => {
    setClientsLoading(true);
    try {
      const res = await fetch(
        `${getBase()}api/admin/clients?license_key=${encodeURIComponent(licenseKey)}`,
        { headers: { "x-admin-secret": adminSecret } }
      );
      if (res.ok) {
        const data = await res.json() as ClientWithStats[];
        setClients(data);
      }
    } finally {
      setClientsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedLicense) {
      void fetchClients(selectedLicense.license_key, secret);
    }
  }, [selectedLicense, secret, fetchClients]);

  // Poll governance stats every 30 s while authenticated
  useEffect(() => {
    if (!authed) {
      if (govPollRef.current) clearInterval(govPollRef.current);
      return;
    }
    void fetchGovernance(secret);
    govPollRef.current = setInterval(() => { void fetchGovernance(secret); }, 30_000);
    return () => {
      if (govPollRef.current) clearInterval(govPollRef.current);
    };
  }, [authed, secret, fetchGovernance]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    await fetchLicenses(secret);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) { setCreateError("Coach name is required"); return; }
    setCreating(true);
    setCreateError("");
    setCreateSuccess("");
    try {
      const res = await fetch(`${getBase()}api/admin/license`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, admin_secret: secret }),
      });
      const data = await res.json() as { license_key?: string; error?: string };
      if (!res.ok) { setCreateError(data.error || "Failed to create license"); return; }
      setCreateSuccess(`License created: ${data.license_key ?? ""}`);
      setForm({ name: "", niche: "general", tier: "starter", brand_voice: "", methodology: "" });
      await fetchLicenses(secret);
    } catch {
      setCreateError("Request failed");
    } finally {
      setCreating(false);
    }
  }

  function copyKey(key: string) {
    void navigator.clipboard.writeText(key);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  const inputStyle: React.CSSProperties = {
    background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)",
    color: "white", fontFamily: "var(--app-font-sans)", borderRadius: 10,
    padding: "10px 14px", fontSize: 14, outline: "none", width: "100%",
  };
  const labelStyle: React.CSSProperties = {
    fontSize: 9, letterSpacing: "0.2em", textTransform: "uppercase",
    color: "rgba(255,255,255,0.4)", fontFamily: "var(--app-font-mono)", marginBottom: 4, display: "block",
  };

  if (!authed) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen" style={{ background: "var(--ci-ink)", color: "white" }}>
        <motion.div
          className="w-full max-w-sm px-8 py-10 rounded-2xl"
          style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}
        >
          <div className="mb-8 text-center">
            <div style={{ fontFamily: "var(--app-font-serif)", fontSize: 28 }}>
              Coaching<span style={{ color: "var(--ci-gold)" }}>It</span>
            </div>
            <div style={{ fontFamily: "var(--app-font-mono)", fontSize: 9, letterSpacing: "0.3em", color: "rgba(255,255,255,0.3)", marginTop: 4 }}>
              ADMIN DASHBOARD
            </div>
          </div>
          <form onSubmit={(e) => void handleLogin(e)} className="flex flex-col gap-4">
            <div>
              <label style={labelStyle}>Admin Password</label>
              <input data-testid="admin-password-input" type="password" value={secret}
                onChange={(e) => setSecret(e.target.value)} placeholder="Enter master secret"
                style={inputStyle} autoFocus />
            </div>
            {authError && <p style={{ color: "var(--ci-rose)", fontSize: 13, fontFamily: "var(--app-font-sans)" }}>{authError}</p>}
            <button data-testid="admin-login-button" type="submit" disabled={loading}
              style={{ background: loading ? "rgba(196,147,63,0.5)" : "var(--ci-gold)", color: "var(--ci-ink)", fontFamily: "var(--app-font-sans)", fontWeight: 600, fontSize: 15, border: "none", borderRadius: 12, padding: "12px 0", cursor: loading ? "not-allowed" : "pointer", width: "100%" }}>
              {loading ? "Checking..." : "Sign In"}
            </button>
          </form>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: "var(--ci-ink)", color: "white", fontFamily: "var(--app-font-sans)" }}>
      <div className="max-w-5xl mx-auto px-6 py-10">
        {/* Header */}
        <div className="flex items-center justify-between mb-10">
          <div>
            <div style={{ fontFamily: "var(--app-font-serif)", fontSize: 28 }}>
              Coaching<span style={{ color: "var(--ci-gold)" }}>It</span>{" "}
              <span style={{ fontSize: 18, color: "rgba(255,255,255,0.5)" }}>Admin</span>
            </div>
            <div style={{ fontFamily: "var(--app-font-mono)", fontSize: 9, letterSpacing: "0.25em", color: "rgba(255,255,255,0.3)", marginTop: 2 }}>
              COACH LICENSE MANAGEMENT
            </div>
          </div>
          <button onClick={() => { setAuthed(false); setSecret(""); setSelectedLicense(null); }}
            style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.5)", borderRadius: 8, padding: "6px 14px", fontSize: 12, cursor: "pointer", fontFamily: "var(--app-font-mono)", letterSpacing: "0.1em" }}>
            Sign Out
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Create License form */}
          <div className="lg:col-span-1">
            <div className="rounded-2xl p-6" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <h2 style={{ fontSize: 11, letterSpacing: "0.2em", textTransform: "uppercase", fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.5)", marginBottom: 16 }}>
                Create License
              </h2>
              <form onSubmit={(e) => void handleCreate(e)} className="flex flex-col gap-4">
                <div>
                  <label style={labelStyle}>Coach Name *</label>
                  <input data-testid="admin-coach-name" type="text" value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="e.g. Sarah Johnson" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Niche</label>
                  <select data-testid="admin-niche" value={form.niche}
                    onChange={(e) => setForm((f) => ({ ...f, niche: e.target.value }))}
                    style={{ ...inputStyle, appearance: "none" }}>
                    {["general", "career", "life", "business", "health", "relationships"].map((n) => (
                      <option key={n} value={n} style={{ background: "#1a1612" }}>{n}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Tier</label>
                  <select data-testid="admin-tier" value={form.tier}
                    onChange={(e) => setForm((f) => ({ ...f, tier: e.target.value }))}
                    style={{ ...inputStyle, appearance: "none" }}>
                    {["starter", "growth", "pro"].map((t) => (
                      <option key={t} value={t} style={{ background: "#1a1612" }}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Brand Voice</label>
                  <input data-testid="admin-brand-voice" type="text" value={form.brand_voice}
                    onChange={(e) => setForm((f) => ({ ...f, brand_voice: e.target.value }))}
                    placeholder="e.g. warm and direct" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Methodology</label>
                  <input data-testid="admin-methodology" type="text" value={form.methodology}
                    onChange={(e) => setForm((f) => ({ ...f, methodology: e.target.value }))}
                    placeholder="e.g. ICF Core Competencies" style={inputStyle} />
                </div>
                {createError && <p style={{ color: "var(--ci-rose)", fontSize: 13 }}>{createError}</p>}
                {createSuccess && (
                  <div style={{ background: "rgba(58,125,94,0.15)", border: "1px solid rgba(58,125,94,0.3)", borderRadius: 8, padding: "10px 12px", fontSize: 12, color: "var(--ci-green)", fontFamily: "var(--app-font-mono)", wordBreak: "break-all" }}>
                    {createSuccess}
                  </div>
                )}
                <button data-testid="admin-create-button" type="submit" disabled={creating}
                  style={{ background: creating ? "rgba(196,147,63,0.5)" : "var(--ci-gold)", color: "var(--ci-ink)", fontWeight: 600, fontSize: 14, border: "none", borderRadius: 10, padding: "11px 0", cursor: creating ? "not-allowed" : "pointer", width: "100%" }}>
                  {creating ? "Creating..." : "Create License"}
                </button>
              </form>
            </div>

            {/* White-label explainer */}
            <div className="rounded-2xl p-5 mt-4" style={{ background: "rgba(196,147,63,0.07)", border: "1px solid rgba(196,147,63,0.15)" }}>
              <div style={{ fontSize: 9, letterSpacing: "0.2em", textTransform: "uppercase", fontFamily: "var(--app-font-mono)", color: "var(--ci-gold)", marginBottom: 10 }}>
                White-Label Guide
              </div>
              <div className="flex flex-col gap-3">
                {[
                  { step: "1", text: "Create a license with coach name, niche & brand voice" },
                  { step: "2", text: "Share the license key with each client" },
                  { step: "3", text: "Client sees your name on their landing screen" },
                  { step: "4", text: "AI agents speak in your brand voice & methodology" },
                ].map(({ step, text }) => (
                  <div key={step} className="flex gap-3 items-start">
                    <div style={{ width: 18, height: 18, borderRadius: "50%", background: "rgba(196,147,63,0.2)", border: "1px solid rgba(196,147,63,0.4)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 9, color: "var(--ci-gold)", fontFamily: "var(--app-font-mono)", flexShrink: 0, marginTop: 1 }}>
                      {step}
                    </div>
                    <span style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", lineHeight: 1.5 }}>{text}</span>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid rgba(196,147,63,0.12)", fontSize: 10, color: "rgba(255,255,255,0.25)", fontFamily: "var(--app-font-mono)" }}>
                "Powered by AverNova" stays in footer — like Shopify powers your store.
              </div>
            </div>

            {/* Governance status panel */}
            <div className="rounded-2xl p-5 mt-0"
              style={{ background: "rgba(58,125,94,0.07)", border: `1px solid ${govStats?.connected ? "rgba(58,125,94,0.3)" : "rgba(255,255,255,0.08)"}`, transition: "border-color 0.4s" }}>
              <div className="flex items-center justify-between mb-3">
                <div style={{ fontSize: 9, letterSpacing: "0.2em", textTransform: "uppercase", fontFamily: "var(--app-font-mono)", color: govStats?.connected ? "var(--ci-green)" : "rgba(255,255,255,0.3)" }}>
                  Averecion Governance
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div style={{ width: 7, height: 7, borderRadius: "50%", background: govStats?.connected ? "var(--ci-green)" : "rgba(255,255,255,0.2)", boxShadow: govStats?.connected ? "0 0 6px var(--ci-green)" : "none", transition: "all 0.4s" }} />
                  <span style={{ fontSize: 9, fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.35)", letterSpacing: "0.1em" }}>
                    {govStats === null ? "LOADING" : govStats.connected ? "CONNECTED" : "OFFLINE"}
                  </span>
                </div>
              </div>
              {govStats ? (
                <div className="flex flex-col gap-2">
                  {[
                    { label: "Agent ID",    value: govStats.agentId ? govStats.agentId.slice(0, 12) + "…" : "—",  color: "rgba(255,255,255,0.6)" },
                    { label: "Decisions",   value: String(govStats.totalDecisions),                                 color: "var(--ci-gold)" },
                    { label: "Reliability", value: govStats.reliabilityScore + "%",                                 color: "rgba(255,255,255,0.6)" },
                    ...(govStats.lastAlignmentScore != null
                      ? [{ label: "Alignment", value: String(govStats.lastAlignmentScore), color: "var(--ci-blue)" }]
                      : []),
                    { label: "Mode",        value: govStats.isAutonomous ? "AUTONOMOUS" : "SUPERVISED",            color: govStats.isAutonomous ? "var(--ci-green)" : "rgba(255,255,255,0.35)" },
                  ].map(({ label, value, color }) => (
                    <div key={label} className="flex justify-between items-center">
                      <span style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", fontFamily: "var(--app-font-mono)" }}>{label}</span>
                      <span style={{ fontSize: 10, color, fontFamily: "var(--app-font-mono)", fontWeight: 600 }}>{value}</span>
                    </div>
                  ))}
                  {govStats.message && (
                    <div style={{ marginTop: 6, paddingTop: 8, borderTop: "1px solid rgba(255,255,255,0.06)", fontSize: 10, color: "rgba(255,255,255,0.25)", fontFamily: "var(--app-font-mono)", lineHeight: 1.5 }}>
                      {govStats.message}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.25)", fontFamily: "var(--app-font-mono)" }}>Loading governance status…</div>
              )}
            </div>
          </div>

          {/* Licenses + clients panel */}
          <div className="lg:col-span-2 flex flex-col gap-4">
            {/* License list */}
            <div className="rounded-2xl p-6" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <div className="flex items-center justify-between mb-5">
                <h2 style={{ fontSize: 11, letterSpacing: "0.2em", textTransform: "uppercase", fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.5)" }}>
                  Active Licenses ({licenses.length})
                </h2>
                <button onClick={() => void fetchLicenses(secret)}
                  style={{ background: "transparent", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.4)", borderRadius: 6, padding: "4px 10px", fontSize: 11, cursor: "pointer", fontFamily: "var(--app-font-mono)", letterSpacing: "0.08em" }}>
                  Refresh
                </button>
              </div>

              {loading ? (
                <div style={{ color: "rgba(255,255,255,0.3)", fontSize: 14, padding: "20px 0" }}>Loading...</div>
              ) : licenses.length === 0 ? (
                <div style={{ color: "rgba(255,255,255,0.25)", fontSize: 14, padding: "20px 0" }}>No licenses yet. Create your first one.</div>
              ) : (
                <div className="flex flex-col gap-2">
                  {licenses.map((lic) => {
                    const isSelected = selectedLicense?.license_key === lic.license_key;
                    return (
                      <div key={lic.license_key} data-testid="license-row">
                        <button
                          onClick={() => setSelectedLicense(isSelected ? null : lic)}
                          className="w-full rounded-xl p-4 text-left transition-all duration-150"
                          style={{
                            background: isSelected ? "rgba(196,147,63,0.1)" : "rgba(255,255,255,0.03)",
                            border: isSelected ? "1px solid rgba(196,147,63,0.3)" : "1px solid rgba(255,255,255,0.07)",
                            cursor: "pointer",
                          }}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1 flex-wrap">
                                <span style={{ fontWeight: 600, fontSize: 15 }}>{lic.coach_name}</span>
                                <span style={{ fontSize: 9, letterSpacing: "0.15em", textTransform: "uppercase", color: TIER_COLORS[lic.tier] ?? "rgba(255,255,255,0.3)", fontFamily: "var(--app-font-mono)", background: "rgba(255,255,255,0.06)", padding: "2px 6px", borderRadius: 4 }}>
                                  {lic.tier}
                                </span>
                                <span style={{ fontSize: 9, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.3)", fontFamily: "var(--app-font-mono)" }}>
                                  {lic.niche}
                                </span>
                              </div>
                              <div className="flex items-center gap-2" style={{ fontFamily: "var(--app-font-mono)", fontSize: 11, color: "rgba(255,255,255,0.3)" }}>
                                <span className="truncate max-w-[180px]">{lic.license_key}</span>
                                <span
                                  onClick={(e) => { e.stopPropagation(); copyKey(lic.license_key); }}
                                  style={{ cursor: "pointer", color: copiedKey === lic.license_key ? "var(--ci-green)" : "rgba(255,255,255,0.3)", fontSize: 11 }}
                                >
                                  {copiedKey === lic.license_key ? "Copied!" : "Copy"}
                                </span>
                              </div>
                            </div>
                            <div className="text-right flex-shrink-0">
                              <div style={{ fontSize: 18, fontWeight: 700, color: "var(--ci-gold)" }}>{lic.session_count}</div>
                              <div style={{ fontSize: 9, color: "rgba(255,255,255,0.3)", fontFamily: "var(--app-font-mono)", letterSpacing: "0.1em" }}>SESSIONS</div>
                            </div>
                          </div>
                          <div className="flex gap-4 mt-2" style={{ fontSize: 10, color: "rgba(255,255,255,0.22)", fontFamily: "var(--app-font-mono)" }}>
                            <span>Created {fmtDate(lic.created_at)}</span>
                            {lic.last_active && <span>Last active {fmtDate(lic.last_active)}</span>}
                            <span style={{ marginLeft: "auto", color: isSelected ? "var(--ci-gold)" : "rgba(255,255,255,0.2)" }}>
                              {isSelected ? "▲ Hide clients" : "▼ View clients"}
                            </span>
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Client drill-down */}
            <AnimatePresence>
              {selectedLicense && (
                <motion.div
                  key={selectedLicense.license_key}
                  className="rounded-2xl p-6"
                  style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(196,147,63,0.2)" }}
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <div className="flex items-center justify-between mb-5">
                    <div>
                      <h2 style={{ fontSize: 11, letterSpacing: "0.2em", textTransform: "uppercase", fontFamily: "var(--app-font-mono)", color: "var(--ci-gold)" }}>
                        {selectedLicense.coach_name} — Clients
                      </h2>
                      <div style={{ fontSize: 10, color: "rgba(255,255,255,0.25)", fontFamily: "var(--app-font-mono)", marginTop: 2 }}>
                        Brand voice: {selectedLicense.brand_voice || "—"} · Methodology: {selectedLicense.methodology || "—"}
                      </div>
                    </div>
                    <button onClick={() => void fetchClients(selectedLicense.license_key, secret)}
                      style={{ background: "transparent", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.4)", borderRadius: 6, padding: "4px 10px", fontSize: 11, cursor: "pointer", fontFamily: "var(--app-font-mono)" }}>
                      Refresh
                    </button>
                  </div>

                  {clientsLoading ? (
                    <div style={{ color: "rgba(255,255,255,0.3)", fontSize: 14 }}>Loading clients...</div>
                  ) : clients.length === 0 ? (
                    <div style={{ color: "rgba(255,255,255,0.25)", fontSize: 14 }}>
                      No clients have onboarded yet. Share the license key: <span style={{ fontFamily: "var(--app-font-mono)", color: "var(--ci-gold)" }}>{selectedLicense.license_key}</span>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {/* Header row */}
                      <div className="grid gap-4 px-3 pb-2" style={{ gridTemplateColumns: "1fr 60px 60px 120px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                        {["Client", "Sessions", "Journals", "Scores"].map((h) => (
                          <div key={h} style={{ fontSize: 9, letterSpacing: "0.15em", textTransform: "uppercase", color: "rgba(255,255,255,0.3)", fontFamily: "var(--app-font-mono)" }}>{h}</div>
                        ))}
                      </div>
                      {clients.map((c) => (
                        <div
                          key={c.client_id}
                          data-testid="client-row"
                          className="grid gap-4 px-3 py-3 rounded-xl items-center"
                          style={{ gridTemplateColumns: "1fr 60px 60px 120px", background: "rgba(255,255,255,0.02)" }}
                        >
                          <div>
                            <div style={{ fontFamily: "var(--app-font-mono)", fontSize: 12, color: "rgba(255,255,255,0.7)" }}>{shortId(c.client_id)}</div>
                            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.25)", fontFamily: "var(--app-font-mono)", marginTop: 2 }}>
                              {c.last_active ? `Active ${fmtDate(c.last_active)}` : "Not yet active"}
                            </div>
                          </div>
                          <div style={{ fontSize: 20, fontWeight: 700, color: "var(--ci-gold)", fontFamily: "var(--app-font-sans)" }}>{c.session_count}</div>
                          <div style={{ fontSize: 20, fontWeight: 700, color: "var(--ci-blue)", fontFamily: "var(--app-font-sans)" }}>{c.journal_count}</div>
                          <div className="flex flex-col gap-1">
                            <ScoreBar value={c.clarity} color="var(--ci-gold)" />
                            <ScoreBar value={c.momentum} color="var(--ci-green)" />
                            <ScoreBar value={c.alignment} color="var(--ci-blue)" />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
