import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { v4 as uuidv4 } from "uuid";
import { storage } from "@/lib/storage";
import type { CoachConfig } from "@/lib/storage";
import { useSendChat } from "@workspace/api-client-react";
import { motion, AnimatePresence } from "framer-motion";
import { applyCoachBranding } from "@/App";

const getBase = () => {
  const base = import.meta.env.BASE_URL as string;
  return base.endsWith("/") ? base : base + "/";
};

const NICHES = [
  { value: "career", label: "Career" },
  { value: "life", label: "Life" },
  { value: "business", label: "Business" },
  { value: "health", label: "Health" },
  { value: "relationships", label: "Relationships" },
];

const BENEFITS = [
  { icon: "◆", text: "AI coaching available anytime, on your terms" },
  { icon: "◆", text: "Journals, sessions, and accountability in one space" },
  { icon: "◆", text: "Private, secure, and built around your growth" },
];

const LOADING_STEPS = [
  "Validating license",
  "Connecting to AI engine",
  "Initializing your space",
  "Ready",
];

type Phase = "hero" | "form" | "loading";

export default function Onboarding() {
  const [, setLocation] = useLocation();
  const [phase, setPhase] = useState<Phase>("hero");
  const [licenseKey, setLicenseKey] = useState("");
  const [clientId, setClientId] = useState(() => uuidv4());
  const [clientName, setClientName] = useState("");
  const [niche, setNiche] = useState("career");
  const [error, setError] = useState("");
  const [loadingStep, setLoadingStep] = useState(0);
  const [branding, setBranding] = useState<{ coach_name: string; niche: string } | null>(null);
  const brandingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const key = licenseKey.trim();
    setBranding(null);
    if (!key) return;
    if (brandingTimer.current) clearTimeout(brandingTimer.current);
    brandingTimer.current = setTimeout(() => {
      void fetch(`${getBase()}api/branding?license_key=${encodeURIComponent(key)}`)
        .then(r => r.ok ? r.json() as Promise<{ coach_name: string; niche: string }> : Promise.reject())
        .then(data => setBranding(data))
        .catch(() => setBranding(null));
    }, 500);
    return () => { if (brandingTimer.current) clearTimeout(brandingTimer.current); };
  }, [licenseKey]);

  const sendChat = useSendChat({
    request: { headers: { "x-license-key": licenseKey } },
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const key = licenseKey.trim();
    const name = clientName.trim();
    if (!key || !name || !clientId.trim()) {
      setError("Please fill in all fields.");
      return;
    }
    setError("");
    setPhase("loading");

    try {
      for (let i = 0; i < LOADING_STEPS.length - 1; i++) {
        setLoadingStep(i);
        await new Promise(r => setTimeout(r, 600));
      }

      const validateRes = await fetch("/api/validate-license", {
        headers: { "x-license-key": key },
      });
      if (!validateRes.ok) {
        throw new Error("Invalid license key. Please check and try again.");
      }
      const validateData = (await validateRes.json()) as {
        valid: boolean;
        coach: CoachConfig & { niche: string };
      };
      const coachData = validateData.coach;

      await new Promise<void>((resolve, reject) => {
        sendChat.mutate(
          { data: { client_id: clientId, message: `Hi, I'm ${name}, ready to start.`, agent: "intake" } },
          {
            onSuccess: () => {
              storage.setLicense(key);
              storage.setClient({ name, clientId, niche });
              storage.setCoach({
                coach_name: coachData.coach_name,
                niche: coachData.niche || niche,
                brand_voice: coachData.brand_voice || "warm and direct",
                methodology: coachData.methodology || "Core Coaching",
                tier: coachData.tier || "starter",
                app_name: coachData.app_name ?? null,
                brand_color: coachData.brand_color ?? null,
                logo_url: coachData.logo_url ?? null,
              });
              storage.setScores({ clarity: 50, momentum: 50, alignment: 50 });
              applyCoachBranding();
              setLoadingStep(LOADING_STEPS.length - 1);
              resolve();
            },
            onError: (err) => reject(err),
          }
        );
      });

      setLocation("/home");
    } catch (err) {
      setPhase("form");
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg || "Could not connect. Check your license key.");
    }
  }

  if (phase === "loading") {
    return (
      <div
        className="flex flex-col items-center justify-center h-screen w-full gap-10"
        style={{ background: "var(--ci-ink)" }}
      >
        <div className="text-center">
          <div className="text-[42px] leading-none mb-2" style={{ fontFamily: "var(--app-font-serif)", color: "white" }}>
            Coaching<span style={{ color: "var(--ci-gold)" }}>It</span>
          </div>
          <div className="text-[9px] tracking-[0.35em] uppercase" style={{ fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.3)" }}>
            AI Coaching Engine
          </div>
        </div>
        <div className="flex flex-col gap-4 w-64">
          {LOADING_STEPS.map((label, i) => (
            <div key={i} className="flex items-center gap-3">
              <div
                className="w-2 h-2 rounded-full flex-shrink-0 transition-all duration-500"
                style={{
                  background: i < loadingStep ? "var(--ci-green)" : i === loadingStep ? "var(--ci-gold)" : "rgba(255,255,255,0.12)",
                  boxShadow: i === loadingStep ? "0 0 8px rgba(196,147,63,0.6)" : "none",
                }}
              />
              <span
                className="text-sm transition-all duration-500"
                style={{
                  color: i < loadingStep ? "rgba(255,255,255,0.35)" : i === loadingStep ? "white" : "rgba(255,255,255,0.2)",
                  fontFamily: "var(--app-font-sans)",
                }}
              >
                {label}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen" style={{ background: "var(--ci-ink)" }}>

      {/* ── Desktop left context panel (hidden on mobile/tablet) ── */}
      <div
        className="hidden lg:flex flex-col justify-between flex-1 px-16 py-14 relative overflow-hidden"
        style={{ borderRight: "1px solid rgba(255,255,255,0.06)" }}
      >
        {/* Ambient glow */}
        <div className="absolute pointer-events-none" style={{ top: "-120px", left: "-120px", width: "500px", height: "500px", background: "radial-gradient(circle, rgba(196,147,63,0.1) 0%, transparent 65%)", borderRadius: "50%" }} />

        <div className="relative z-10">
          <div className="text-[11px] tracking-[0.35em] uppercase mb-16" style={{ fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.25)" }}>
            CoachingIt · by AverNova
          </div>

          <h2 className="text-[38px] leading-[1.1] mb-4" style={{ fontFamily: "var(--app-font-serif)", color: "white" }}>
            Your coach has<br />set this space<br />up for you.
          </h2>
          <p className="text-[15px] mb-12" style={{ color: "rgba(255,255,255,0.45)", fontFamily: "var(--app-font-sans)", lineHeight: 1.6 }}>
            This is your private AI-assisted coaching environment. Everything here is between you and your coach.
          </p>

          <div className="flex flex-col gap-5">
            {[
              { step: "01", title: "Get your license key", desc: "Your coach will send you a unique key — check your email or messages." },
              { step: "02", title: "Set up your space", desc: "Enter the key and a few details to personalise your coaching environment." },
              { step: "03", title: "Start your first session", desc: "Your AI coach is ready. Journals, check-ins, and accountability tools are all inside." },
            ].map(({ step, title, desc }) => (
              <div key={step} className="flex gap-4">
                <div className="text-[11px] pt-0.5 w-8 flex-shrink-0" style={{ fontFamily: "var(--app-font-mono)", color: "var(--ci-gold)", opacity: 0.7 }}>{step}</div>
                <div>
                  <div className="text-[14px] font-medium mb-0.5" style={{ color: "white", fontFamily: "var(--app-font-sans)" }}>{title}</div>
                  <div className="text-[13px]" style={{ color: "rgba(255,255,255,0.4)", fontFamily: "var(--app-font-sans)", lineHeight: 1.5 }}>{desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full mb-6" style={{ background: "rgba(118,185,0,0.1)", border: "1px solid rgba(118,185,0,0.2)" }}>
            <span className="text-[9px] tracking-[0.2em] uppercase" style={{ fontFamily: "var(--app-font-mono)", color: "rgba(118,185,0,0.7)" }}>Powered by NVIDIA Nemotron</span>
          </div>
          <p className="text-[10px] tracking-widest uppercase" style={{ fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.15)" }}>
            AverNova · Private Coaching Platform
          </p>
        </div>
      </div>

      {/* ── App column: full-width on mobile, 430px on desktop ── */}
      <div
        className="relative flex flex-col w-full lg:w-[430px] lg:flex-none h-screen overflow-hidden"
        style={{ background: "var(--ci-ink)" }}
      >
        {/* Ambient gold glow top-right */}
        <div
          className="absolute pointer-events-none"
          style={{
            top: "-80px",
            right: "-80px",
            width: "340px",
            height: "340px",
            background: "radial-gradient(circle, rgba(196,147,63,0.18) 0%, transparent 70%)",
            borderRadius: "50%",
          }}
        />
        {/* Subtle bottom glow */}
        <div
          className="absolute pointer-events-none"
          style={{
            bottom: "-60px",
            left: "-60px",
            width: "260px",
            height: "260px",
            background: "radial-gradient(circle, rgba(196,147,63,0.08) 0%, transparent 70%)",
            borderRadius: "50%",
          }}
        />

      <AnimatePresence mode="wait">
        {phase === "hero" ? (
          <motion.div
            key="hero"
            className="flex flex-col justify-between h-full px-7 pt-16 pb-10 relative z-10"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.35 }}
          >
            {/* Logo */}
            <div>
              <div className="text-[11px] tracking-[0.35em] uppercase mb-8" style={{ fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.3)" }}>
                CoachingIt · by AverNova
              </div>

              {/* Hero headline */}
              <h1
                className="text-[46px] leading-[1.05] mb-6"
                style={{ fontFamily: "var(--app-font-serif)", color: "white" }}
              >
                Your most{" "}
                <em style={{ color: "var(--ci-gold)", fontStyle: "italic" }}>focused</em>
                <br />coaching
                <br />experience yet.
              </h1>

              {/* Benefits */}
              <div className="flex flex-col gap-3 mb-10">
                {BENEFITS.map((b, i) => (
                  <motion.div
                    key={i}
                    className="flex items-start gap-3"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.15 + i * 0.1, duration: 0.3 }}
                  >
                    <span style={{ color: "var(--ci-gold)", fontSize: "8px", marginTop: "6px", flexShrink: 0 }}>{b.icon}</span>
                    <span className="text-[14px] leading-snug" style={{ color: "rgba(255,255,255,0.6)", fontFamily: "var(--app-font-sans)" }}>
                      {b.text}
                    </span>
                  </motion.div>
                ))}
              </div>

              {/* Divider line */}
              <div style={{ height: "1px", background: "rgba(255,255,255,0.08)", marginBottom: "28px" }} />

              {/* NVIDIA badge */}
              <div className="flex items-center gap-2 mb-10">
                <div
                  className="px-2.5 py-1 rounded-full text-[9px] tracking-[0.2em] uppercase"
                  style={{
                    background: "rgba(118,185,0,0.12)",
                    border: "1px solid rgba(118,185,0,0.25)",
                    color: "rgba(118,185,0,0.8)",
                    fontFamily: "var(--app-font-mono)",
                  }}
                >
                  Powered by NVIDIA Nemotron
                </div>
              </div>
            </div>

            {/* CTA */}
            <div className="flex flex-col gap-4">
              {/* How it works — visible on mobile only (desktop has the left panel) */}
              <motion.div
                className="lg:hidden rounded-2xl px-5 py-4 flex flex-col gap-3"
                style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.4, duration: 0.3 }}
              >
                <p className="text-[9px] tracking-[0.2em] uppercase mb-1" style={{ fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.3)" }}>How it works</p>
                {[
                  { n: "①", t: "Get a key from your coach" },
                  { n: "②", t: "Enter it here to set up your space" },
                  { n: "③", t: "Start your first AI coaching session" },
                ].map(({ n, t }) => (
                  <div key={n} className="flex items-start gap-3">
                    <span style={{ color: "var(--ci-gold)", fontSize: "13px", lineHeight: 1.4, flexShrink: 0 }}>{n}</span>
                    <span className="text-[13px]" style={{ color: "rgba(255,255,255,0.5)", fontFamily: "var(--app-font-sans)", lineHeight: 1.4 }}>{t}</span>
                  </div>
                ))}
              </motion.div>

              <motion.button
                data-testid="button-get-started"
                onClick={() => setPhase("form")}
                className="w-full py-4 rounded-[14px] font-semibold text-[16px] relative overflow-hidden"
                style={{
                  background: "var(--ci-gold)",
                  color: "var(--ci-ink)",
                  fontFamily: "var(--app-font-sans)",
                  letterSpacing: "0.2px",
                }}
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5, duration: 0.3 }}
              >
                Get Started →
              </motion.button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="form"
            className="flex flex-col justify-between h-full overflow-y-auto relative z-10"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <div className="px-7 pt-14 pb-8 flex flex-col gap-5 flex-1">
              {/* Back + heading */}
              <div>
                <button
                  onClick={() => setPhase("hero")}
                  className="flex items-center gap-1.5 mb-6 -ml-1"
                  style={{ color: "rgba(255,255,255,0.35)", fontFamily: "var(--app-font-mono)", fontSize: "11px" }}
                >
                  <span style={{ fontSize: "14px" }}>←</span> Back
                </button>
                <h2 className="text-[28px] leading-tight mb-1" style={{ fontFamily: "var(--app-font-serif)", color: "white" }}>
                  {branding ? `Joining ${branding.coach_name}'s space` : "Let's get you set up"}
                </h2>
                <p className="text-[13px]" style={{ color: "rgba(255,255,255,0.45)", fontFamily: "var(--app-font-sans)" }}>
                  {branding ? `${branding.niche.charAt(0).toUpperCase() + branding.niche.slice(1)} coaching · powered by AverNova` : "Enter your coach's license key and a few details."}
                </p>
              </div>

              <form onSubmit={e => void handleSubmit(e)} className="flex flex-col gap-4">
                <Field label="License Key" hint='Use "dev-license" to try the demo'>
                  <input
                    data-testid="input-license-key"
                    type="text"
                    value={licenseKey}
                    onChange={e => setLicenseKey(e.target.value)}
                    placeholder="your-license-key"
                    style={inputStyle}
                    onFocus={e => (e.currentTarget.style.borderColor = "rgba(196,147,63,0.55)")}
                    onBlur={e => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.1)")}
                  />
                  <AnimatePresence>
                    {branding && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2 }}
                        className="flex items-center gap-2 mt-2 px-3 py-1.5 rounded-lg"
                        style={{ background: "rgba(58,125,94,0.12)", border: "1px solid rgba(58,125,94,0.3)" }}
                      >
                        <span style={{ color: "var(--ci-green)", fontSize: 10 }}>✓</span>
                        <span style={{ fontFamily: "var(--app-font-mono)", fontSize: 11, color: "rgba(255,255,255,0.6)" }}>
                          Coach verified — <strong style={{ color: "white" }}>{branding.coach_name}</strong>
                        </span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </Field>

                <Field label="Your Name">
                  <input
                    data-testid="input-client-name"
                    type="text"
                    value={clientName}
                    onChange={e => setClientName(e.target.value)}
                    placeholder="First name"
                    style={inputStyle}
                    onFocus={e => (e.currentTarget.style.borderColor = "rgba(196,147,63,0.55)")}
                    onBlur={e => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.1)")}
                  />
                </Field>

                <Field label="Coaching Focus">
                  <select
                    data-testid="select-niche"
                    value={niche}
                    onChange={e => setNiche(e.target.value)}
                    style={{ ...inputStyle, cursor: "pointer" }}
                  >
                    {NICHES.map(n => (
                      <option key={n.value} value={n.value} style={{ background: "#1a1612" }}>{n.label}</option>
                    ))}
                  </select>
                </Field>

                <Field label="Client ID" hint="Auto-generated — edit if you have an existing ID">
                  <input
                    data-testid="input-client-id"
                    type="text"
                    value={clientId}
                    onChange={e => setClientId(e.target.value)}
                    placeholder="your-unique-id"
                    style={{ ...inputStyle, fontSize: "12px", fontFamily: "var(--app-font-mono)" }}
                    onFocus={e => (e.currentTarget.style.borderColor = "rgba(196,147,63,0.55)")}
                    onBlur={e => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.1)")}
                  />
                </Field>

                {error && (
                  <div
                    className="px-4 py-3 rounded-xl text-[13px]"
                    style={{ background: "rgba(181,83,74,0.15)", color: "#e87a72", fontFamily: "var(--app-font-sans)", border: "1px solid rgba(181,83,74,0.2)" }}
                  >
                    {error}
                  </div>
                )}

                <button
                  data-testid="button-submit-onboarding"
                  type="submit"
                  disabled={sendChat.isPending}
                  className="w-full py-4 rounded-[14px] font-semibold text-[15px] transition-all duration-200 mt-1"
                  style={{
                    background: sendChat.isPending ? "rgba(196,147,63,0.45)" : "var(--ci-gold)",
                    color: "var(--ci-ink)",
                    fontFamily: "var(--app-font-sans)",
                    cursor: sendChat.isPending ? "not-allowed" : "pointer",
                  }}
                >
                  {sendChat.isPending ? "Connecting..." : "Begin Session"}
                </button>
              </form>
            </div>

            <div
              className="px-7 py-5 border-t text-center text-[9px] tracking-widest uppercase"
              style={{ borderColor: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.18)", fontFamily: "var(--app-font-mono)" }}
            >
              Powered by NVIDIA Nemotron · AverNova
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <div
        className="text-[9px] tracking-[0.22em] uppercase mb-1.5"
        style={{ fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.35)" }}
      >
        {label}
      </div>
      {children}
      {hint && (
        <p className="mt-1 text-[10px]" style={{ color: "rgba(255,255,255,0.22)", fontFamily: "var(--app-font-mono)" }}>
          {hint}
        </p>
      )}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  borderRadius: "10px",
  padding: "12px 16px",
  fontSize: "15px",
  outline: "none",
  background: "rgba(255,255,255,0.06)",
  border: "1px solid rgba(255,255,255,0.1)",
  color: "white",
  fontFamily: "var(--app-font-sans)",
  transition: "border-color 0.15s",
  display: "block",
};
