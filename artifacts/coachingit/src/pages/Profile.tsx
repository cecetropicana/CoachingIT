import { useState } from "react";
import { useLocation } from "wouter";
import { storage } from "@/lib/storage";
import { BottomNav } from "@/components/BottomNav";
import { Copy, Check, LogOut } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect } from "react";
import { applyCoachBranding } from "@/App";

const TIER_COLORS: Record<string, { bg: string; text: string }> = {
  starter: { bg: "var(--ci-surface2)", text: "var(--ci-ink-dim)" },
  growth: { bg: "var(--ci-gold-light)", text: "#8a6020" },
  pro: { bg: "var(--ci-blue-light)", text: "#2a4a70" },
};

export default function Profile() {
  const [, setLocation] = useLocation();
  const [copied, setCopied] = useState(false);

  const client = storage.getClient();
  const coach = storage.getCoach();
  const licenseKey = storage.getLicense() ?? "";

  useEffect(() => {
    applyCoachBranding();
  }, []);

  const firstName = client?.name?.split(" ")[0] ?? "You";
  const tier = coach?.tier ?? "starter";
  const tierStyle = TIER_COLORS[tier] ?? TIER_COLORS.starter;
  const appName = coach?.app_name || null;
  const logoUrl = coach?.logo_url || null;

  const copyKey = async () => {
    await navigator.clipboard.writeText(licenseKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleReset = () => {
    if (window.confirm("Reset your session and return to onboarding?")) {
      storage.clear();
      setLocation("/");
    }
  };

  const settings: Array<{ label: string; value: string }> = [
    { label: "Coaching Niche", value: coach?.niche ?? client?.niche ?? "—" },
    { label: "Brand Voice", value: coach?.brand_voice ?? "—" },
    { label: "Methodology", value: coach?.methodology ?? "—" },
    { label: "Client ID", value: client?.clientId ? client.clientId.slice(0, 12) + "…" : "—" },
  ];

  return (
    <div
      className="flex flex-col min-h-screen max-w-[430px] mx-auto pb-24 screen-enter"
      style={{ background: "var(--ci-bg)" }}
    >
      {/* Profile header */}
      <div className="px-6 pt-12 pb-6 text-center">
        {appName && (
          <div
            className="text-[10px] tracking-[0.3em] uppercase mb-4"
            style={{ fontFamily: "var(--app-font-mono)", color: "var(--ci-gold)" }}
          >
            {appName}
          </div>
        )}
        <motion.div
          className="mx-auto mb-4 flex items-center justify-center overflow-hidden"
          style={{
            background: logoUrl ? "transparent" : "var(--ci-gold-light)",
            color: "var(--ci-gold)",
            fontFamily: "var(--app-font-serif)",
            width: "72px",
            height: "72px",
            borderRadius: logoUrl ? "12px" : "50%",
            fontSize: logoUrl ? undefined : "1.875rem",
          }}
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 200, damping: 20 }}
        >
          {logoUrl ? (
            <img src={logoUrl} alt={appName ?? "Coach logo"} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
          ) : (
            firstName.charAt(0).toUpperCase()
          )}
        </motion.div>

        <h1
          className="text-2xl mb-2"
          style={{ fontFamily: "var(--app-font-serif)", color: "var(--ci-ink)" }}
        >
          {client?.name ?? "Your Profile"}
        </h1>

        <span
          className="inline-block px-3 py-1 rounded-full text-[9px] tracking-widest uppercase"
          style={{
            background: tierStyle.bg,
            color: tierStyle.text,
            fontFamily: "var(--app-font-mono)",
          }}
          data-testid="badge-tier"
        >
          {tier} tier
        </span>
      </div>

      {/* License Key */}
      <div className="px-6 mb-6">
        <div
          className="text-[9px] tracking-[0.25em] uppercase mb-2"
          style={{ fontFamily: "var(--app-font-mono)", color: "var(--ci-ink-dim)" }}
        >
          License Key
        </div>
        <div
          className="flex items-center gap-3 rounded-xl px-4 py-3"
          style={{
            background: "var(--ci-surface)",
            border: "1px solid var(--ci-border)",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <span
            className="flex-1 text-[13px] truncate"
            style={{ fontFamily: "var(--app-font-mono)", color: "var(--ci-ink)" }}
            data-testid="text-license-key"
          >
            {licenseKey || "—"}
          </span>
          <button
            data-testid="button-copy-key"
            onClick={() => void copyKey()}
            className="flex-shrink-0 transition-all duration-200"
            style={{ color: copied ? "var(--ci-green)" : "var(--ci-ink-dim)" }}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
          </button>
        </div>
      </div>

      {/* Settings list */}
      <div className="px-6 mb-6">
        <div
          className="text-[9px] tracking-[0.25em] uppercase mb-3"
          style={{ fontFamily: "var(--app-font-mono)", color: "var(--ci-ink-dim)" }}
        >
          Coach Configuration
        </div>
        <div
          className="rounded-2xl overflow-hidden"
          style={{
            background: "var(--ci-surface)",
            boxShadow: "var(--shadow)",
          }}
        >
          {settings.map(({ label, value }, i) => (
            <div
              key={label}
              className="flex items-center justify-between px-5 py-4"
              style={{
                borderBottom: i < settings.length - 1 ? "1px solid var(--ci-border)" : "none",
              }}
            >
              <span
                className="text-[13px]"
                style={{ fontFamily: "var(--app-font-sans)", color: "var(--ci-ink-dim)" }}
              >
                {label}
              </span>
              <span
                className="text-[13px] font-medium text-right max-w-[55%] truncate"
                style={{
                  fontFamily: "var(--app-font-sans)",
                  color: "var(--ci-ink)",
                  textTransform: "capitalize",
                }}
              >
                {value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Reset button */}
      <div className="px-6">
        <button
          data-testid="button-reset"
          onClick={handleReset}
          className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl text-[14px] font-medium transition-all duration-200"
          style={{
            background: "var(--ci-rose-light)",
            color: "var(--ci-rose)",
            fontFamily: "var(--app-font-sans)",
          }}
        >
          <LogOut size={15} />
          Reset &amp; Start Over
        </button>
      </div>

      <BottomNav />
    </div>
  );
}
