import { useLocation } from "wouter";
import { storage } from "@/lib/storage";
import { BottomNav } from "@/components/BottomNav";
import { motion } from "framer-motion";
import { useEffect } from "react";
import { applyCoachBranding } from "@/App";

const AGENTS = [
  {
    id: "intake",
    label: "Intake Assessment",
    sub: "Your starting point. Surfacing what's true.",
    color: "var(--ci-gold)",
    bg: "var(--ci-gold-light)",
    path: "/session/intake",
  },
  {
    id: "session",
    label: "Daily Session",
    sub: "One focused session. One shift.",
    color: "var(--ci-green)",
    bg: "var(--ci-green-light)",
    path: "/session/session",
  },
  {
    id: "journal",
    label: "Journal",
    sub: "Write. Reflect. Discover patterns.",
    color: "var(--ci-blue)",
    bg: "var(--ci-blue-light)",
    path: "/journal",
  },
  {
    id: "accountability",
    label: "Accountability",
    sub: "What's working. What's next.",
    color: "var(--ci-rose)",
    bg: "var(--ci-rose-light)",
    path: "/session/accountability",
  },
];

const getGreeting = () => {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
};

export default function Home() {
  const [, setLocation] = useLocation();
  const client = storage.getClient();
  const coach = storage.getCoach();
  const scores = storage.getScores();
  const progress = storage.getProgress();

  useEffect(() => {
    applyCoachBranding();
  }, []);

  const firstName = client?.name?.split(" ")[0] ?? "there";
  const niche = coach?.niche ?? client?.niche ?? "life";
  const appName = coach?.app_name || null;

  return (
    <div
      className="flex flex-col min-h-screen max-w-[430px] mx-auto pb-24 screen-enter"
      style={{ background: "var(--ci-bg)" }}
    >
      {/* Header */}
      <div className="px-6 pt-12 pb-5">
        {appName && (
          <div
            className="text-[11px] tracking-[0.25em] uppercase mb-1"
            style={{ fontFamily: "var(--app-font-mono)", color: "var(--ci-gold)" }}
          >
            {appName}
          </div>
        )}
        <div
          className="text-[11px] tracking-[0.25em] uppercase mb-1"
          style={{ fontFamily: "var(--app-font-mono)", color: "var(--ci-ink-dim)" }}
        >
          {niche} coaching
        </div>
        <h1
          className="text-3xl leading-tight"
          style={{ fontFamily: "var(--app-font-serif)", color: "var(--ci-ink)" }}
        >
          {getGreeting()},<br />
          {firstName}
        </h1>
      </div>

      {/* Score Strip */}
      <motion.div
        className="mx-6 mb-6 rounded-2xl p-5 flex"
        style={{
          background: "var(--ci-surface)",
          boxShadow: "var(--shadow)",
        }}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
      >
        {(["clarity", "momentum", "alignment"] as const).map((key, i) => (
          <div
            key={key}
            className="flex-1 text-center relative"
          >
            {i > 0 && (
              <div
                className="absolute left-0 top-[20%] h-[60%] w-px"
                style={{ background: "var(--ci-border)" }}
              />
            )}
            <div
              className="text-[32px] leading-none mb-1"
              style={{ fontFamily: "var(--app-font-serif)", color: "var(--ci-ink)" }}
              data-testid={`score-${key}`}
            >
              {scores[key]}
            </div>
            <div
              className="text-[8px] tracking-[0.2em] uppercase"
              style={{ fontFamily: "var(--app-font-mono)", color: "var(--ci-ink-dim)" }}
            >
              {key}
            </div>
          </div>
        ))}
      </motion.div>

      {/* Section title */}
      <div
        className="px-6 mb-3 text-[9px] tracking-[0.3em] uppercase"
        style={{ fontFamily: "var(--app-font-mono)", color: "var(--ci-ink-dim)" }}
      >
        Your Agents
      </div>

      {/* Agent Cards */}
      <div className="px-6 flex flex-col gap-3">
        {AGENTS.map((agent, i) => {
          const prog = progress[agent.id] ?? 0;
          return (
            <motion.div
              key={agent.id}
              data-testid={`card-agent-${agent.id}`}
              onClick={() => setLocation(agent.path)}
              className="rounded-2xl p-5 cursor-pointer border border-transparent transition-all duration-200"
              style={{
                background: "var(--ci-surface)",
                boxShadow: "var(--shadow)",
              }}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08 + i * 0.05 }}
              whileHover={{ scale: 1.01, borderColor: "var(--ci-border)" }}
              whileTap={{ scale: 0.98 }}
            >
              <div className="flex items-center gap-3 mb-2">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ background: agent.bg }}
                >
                  <div
                    className="w-2 h-2 rounded-full"
                    style={{ background: agent.color }}
                  />
                </div>
                <div>
                  <div
                    className="font-semibold text-[15px]"
                    style={{ color: "var(--ci-ink)", fontFamily: "var(--app-font-sans)" }}
                  >
                    {agent.label}
                  </div>
                </div>
              </div>
              <div
                className="text-[13px] leading-relaxed mb-3"
                style={{ color: "var(--ci-ink-dim)", fontFamily: "var(--app-font-sans)" }}
              >
                {agent.sub}
              </div>
              <div
                className="h-1 rounded-full overflow-hidden"
                style={{ background: "var(--ci-surface2)" }}
              >
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{ width: `${prog}%`, background: agent.color }}
                />
              </div>
            </motion.div>
          );
        })}
      </div>

      <BottomNav />
    </div>
  );
}
