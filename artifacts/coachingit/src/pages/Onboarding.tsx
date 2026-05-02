import { useState } from "react";
import { useLocation } from "wouter";
import { v4 as uuidv4 } from "uuid";
import { storage } from "@/lib/storage";
import { useSendChat } from "@workspace/api-client-react";
import { motion } from "framer-motion";

const NICHES = [
  { value: "career", label: "Career" },
  { value: "life", label: "Life" },
  { value: "business", label: "Business" },
  { value: "health", label: "Health" },
  { value: "relationships", label: "Relationships" },
];

type Step = "form" | "loading";

const LOADING_STEPS = [
  "Validating license",
  "Connecting to AI engine",
  "Initializing your space",
  "Ready",
];

export default function Onboarding() {
  const [, setLocation] = useLocation();
  const [step, setStep] = useState<Step>("form");
  const [licenseKey, setLicenseKey] = useState("");
  const [clientId, setClientId] = useState(() => uuidv4());
  const [clientName, setClientName] = useState("");
  const [niche, setNiche] = useState("career");
  const [error, setError] = useState("");
  const [loadingStep, setLoadingStep] = useState(0);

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
    setStep("loading");

    try {
      for (let i = 0; i < LOADING_STEPS.length - 1; i++) {
        setLoadingStep(i);
        await new Promise(r => setTimeout(r, 600));
      }

      await new Promise<void>((resolve, reject) => {
        sendChat.mutate(
          {
            data: {
              client_id: clientId,
              message: `Hi, I'm ${name}, ready to start.`,
              agent: "intake",
            },
          },
          {
            onSuccess: () => {
              storage.setLicense(key);
              storage.setClient({ name, clientId, niche });
              storage.setCoach({
                coach_name: "Your Coach",
                niche,
                brand_voice: "warm and direct",
                methodology: "Core Coaching",
                tier: "growth",
              });
              storage.setScores({ clarity: 50, momentum: 50, alignment: 50 });
              setLoadingStep(LOADING_STEPS.length - 1);
              resolve();
            },
            onError: (err) => {
              reject(err);
            },
          }
        );
      });

      setLocation("/home");
    } catch (err) {
      setStep("form");
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg || "Could not connect. Check your license key.");
    }
  }

  if (step === "loading") {
    return (
      <div
        className="flex flex-col items-center justify-center h-screen max-w-[430px] mx-auto gap-10"
        style={{ background: "var(--ci-ink)" }}
      >
        <div className="text-center">
          <div
            className="text-4xl mb-1"
            style={{ fontFamily: "var(--app-font-serif)", color: "white" }}
          >
            Coaching<span style={{ color: "var(--ci-gold)" }}>It</span>
          </div>
          <div
            className="text-xs tracking-[0.25em] uppercase mt-1"
            style={{ fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.3)" }}
          >
            AI Coaching Engine
          </div>
        </div>

        <div className="flex flex-col gap-4 w-64">
          {LOADING_STEPS.map((label, i) => (
            <div key={i} className="flex items-center gap-3 transition-all duration-400">
              <div
                className="w-2 h-2 rounded-full flex-shrink-0 transition-all duration-400"
                style={{
                  background:
                    i < loadingStep
                      ? "var(--ci-green)"
                      : i === loadingStep
                      ? "var(--ci-gold)"
                      : "rgba(255,255,255,0.15)",
                }}
              />
              <span
                className="text-sm transition-all duration-400"
                style={{
                  color:
                    i < loadingStep
                      ? "rgba(255,255,255,0.4)"
                      : i === loadingStep
                      ? "white"
                      : "rgba(255,255,255,0.25)",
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
    <motion.div
      className="flex flex-col justify-between h-screen max-w-[430px] mx-auto overflow-y-auto"
      style={{ background: "var(--ci-ink)", color: "white" }}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
    >
      <div className="flex flex-col gap-6 px-7 pt-12 pb-8 flex-1">
        <div>
          <div
            className="text-[10px] tracking-[0.3em] uppercase mb-3"
            style={{ fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.4)" }}
          >
            Averecíon Corp
          </div>
          <h1
            className="text-[38px] leading-[1.1] mb-3"
            style={{ fontFamily: "var(--app-font-serif)" }}
          >
            Your private<br />
            <em style={{ color: "var(--ci-gold)", fontStyle: "italic" }}>coaching space</em>
          </h1>
          <p
            className="text-[14px] leading-relaxed"
            style={{ color: "rgba(255,255,255,0.6)" }}
          >
            Powered by NVIDIA Nemotron. Enter your coach's license key to begin.
          </p>
        </div>

        <form onSubmit={e => void handleSubmit(e)} className="flex flex-col gap-4">
          <div>
            <div
              className="text-[9px] tracking-[0.2em] uppercase mb-1.5"
              style={{ fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.4)" }}
            >
              License Key
            </div>
            <input
              data-testid="input-license-key"
              type="text"
              value={licenseKey}
              onChange={e => setLicenseKey(e.target.value)}
              placeholder="dev-license"
              className="w-full rounded-[10px] px-4 py-3 text-[15px] outline-none transition-all"
              style={{
                background: "rgba(255,255,255,0.07)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "white",
                fontFamily: "var(--app-font-sans)",
              }}
              onFocus={e => (e.currentTarget.style.borderColor = "rgba(196,147,63,0.6)")}
              onBlur={e => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.12)")}
            />
            <p
              className="mt-1 text-[10px]"
              style={{ color: "rgba(255,255,255,0.25)", fontFamily: "var(--app-font-mono)" }}
            >
              Use "dev-license" to try the demo
            </p>
          </div>

          <div>
            <div
              className="text-[9px] tracking-[0.2em] uppercase mb-1.5"
              style={{ fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.4)" }}
            >
              Client ID
            </div>
            <input
              data-testid="input-client-id"
              type="text"
              value={clientId}
              onChange={e => setClientId(e.target.value)}
              placeholder="your-unique-client-id"
              className="w-full rounded-[10px] px-4 py-3 text-[13px] outline-none transition-all"
              style={{
                background: "rgba(255,255,255,0.07)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "white",
                fontFamily: "var(--app-font-mono)",
              }}
              onFocus={e => (e.currentTarget.style.borderColor = "rgba(196,147,63,0.6)")}
              onBlur={e => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.12)")}
            />
            <p
              className="mt-1 text-[10px]"
              style={{ color: "rgba(255,255,255,0.25)", fontFamily: "var(--app-font-mono)" }}
            >
              Auto-generated — change if you already have an ID
            </p>
          </div>

          <div>
            <div
              className="text-[9px] tracking-[0.2em] uppercase mb-1.5"
              style={{ fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.4)" }}
            >
              Your Name
            </div>
            <input
              data-testid="input-client-name"
              type="text"
              value={clientName}
              onChange={e => setClientName(e.target.value)}
              placeholder="First name"
              className="w-full rounded-[10px] px-4 py-3 text-[15px] outline-none transition-all"
              style={{
                background: "rgba(255,255,255,0.07)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "white",
                fontFamily: "var(--app-font-sans)",
              }}
              onFocus={e => (e.currentTarget.style.borderColor = "rgba(196,147,63,0.6)")}
              onBlur={e => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.12)")}
            />
          </div>

          <div>
            <div
              className="text-[9px] tracking-[0.2em] uppercase mb-1.5"
              style={{ fontFamily: "var(--app-font-mono)", color: "rgba(255,255,255,0.4)" }}
            >
              Coaching Focus
            </div>
            <select
              data-testid="select-niche"
              value={niche}
              onChange={e => setNiche(e.target.value)}
              className="w-full rounded-[10px] px-4 py-3 text-[15px] outline-none transition-all"
              style={{
                background: "rgba(255,255,255,0.07)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "white",
                fontFamily: "var(--app-font-sans)",
              }}
            >
              {NICHES.map(n => (
                <option key={n.value} value={n.value} style={{ background: "var(--ci-ink)" }}>
                  {n.label}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <p
              className="text-sm px-3 py-2 rounded-lg"
              style={{
                color: "var(--ci-rose)",
                background: "rgba(181,83,74,0.15)",
                fontFamily: "var(--app-font-sans)",
              }}
            >
              {error}
            </p>
          )}

          <button
            data-testid="button-submit-onboarding"
            type="submit"
            disabled={sendChat.isPending}
            className="w-full py-4 rounded-[12px] font-semibold text-[15px] transition-all duration-200 mt-1"
            style={{
              background: sendChat.isPending ? "rgba(196,147,63,0.5)" : "var(--ci-gold)",
              color: "var(--ci-ink)",
              fontFamily: "var(--app-font-sans)",
              letterSpacing: "0.3px",
              cursor: sendChat.isPending ? "not-allowed" : "pointer",
            }}
          >
            {sendChat.isPending ? "Connecting..." : "Begin Session"}
          </button>
        </form>
      </div>

      <div
        className="px-7 py-5 border-t text-center text-[9px] tracking-widest uppercase"
        style={{
          borderColor: "rgba(255,255,255,0.08)",
          color: "rgba(255,255,255,0.2)",
          fontFamily: "var(--app-font-mono)",
        }}
      >
        Powered by NVIDIA Nemotron &middot; Averecíon Corp
      </div>
    </motion.div>
  );
}
