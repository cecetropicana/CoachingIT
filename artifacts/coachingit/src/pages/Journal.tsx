import { useState } from "react";
import { storage } from "@/lib/storage";
import { useAnalyzeJournal } from "@workspace/api-client-react";
import { BottomNav } from "@/components/BottomNav";
import { motion, AnimatePresence } from "framer-motion";
import { Sparkles } from "lucide-react";

interface Analysis {
  analysis: string;
  patterns: string[];
  scores: { clarity: number; momentum: number; alignment: number };
}

export default function Journal() {
  const [entryText, setEntryText] = useState("");
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  const [error, setError] = useState("");

  const licenseKey = storage.getLicense() ?? "dev-license";
  const client = storage.getClient();

  const analyzeJournal = useAnalyzeJournal({
    request: { headers: { "x-license-key": licenseKey } },
  });

  const handleAnalyze = () => {
    const text = entryText.trim();
    if (!text) {
      setError("Write something first.");
      return;
    }
    if (!client?.clientId) return;
    setError("");

    analyzeJournal.mutate(
      {
        data: {
          client_id: client.clientId,
          entry_text: text,
        },
      },
      {
        onSuccess: (result) => {
          setAnalyses(prev => [result as Analysis, ...prev]);
          setEntryText("");
          if ((result as Analysis).scores) {
            storage.setScores((result as Analysis).scores);
          }
        },
        onError: (err) => {
          setError(err instanceof Error ? err.message : "Analysis failed. Try again.");
        },
      }
    );
  };

  return (
    <div
      className="flex flex-col min-h-screen max-w-[430px] mx-auto pb-24 screen-enter"
      style={{ background: "var(--ci-bg)" }}
    >
      <div className="px-6 pt-12 pb-5">
        <div
          className="text-[11px] tracking-[0.25em] uppercase mb-1"
          style={{ fontFamily: "var(--app-font-mono)", color: "var(--ci-ink-dim)" }}
        >
          Reflective Practice
        </div>
        <h1
          className="text-[26px]"
          style={{ fontFamily: "var(--app-font-serif)", color: "var(--ci-ink)" }}
        >
          Journal
        </h1>
        <p
          className="text-[13px] mt-1 leading-relaxed"
          style={{ color: "var(--ci-ink-dim)", fontFamily: "var(--app-font-sans)" }}
        >
          Write freely. The AI will surface patterns.
        </p>
      </div>

      <div
        className="mx-6 mb-4 rounded-2xl p-5"
        style={{ background: "var(--ci-surface)", boxShadow: "var(--shadow)" }}
      >
        <textarea
          data-testid="textarea-journal"
          value={entryText}
          onChange={e => setEntryText(e.target.value)}
          placeholder="What's alive for you today? Write without editing yourself..."
          className="w-full bg-transparent border-none outline-none resize-none text-[17px] leading-relaxed"
          style={{
            minHeight: "160px",
            fontFamily: "var(--app-font-serif)",
            color: "var(--ci-ink)",
          }}
        />
        <div
          className="text-[10px] tracking-widest mt-2"
          style={{ fontFamily: "var(--app-font-mono)", color: "var(--ci-ink-faint)" }}
        >
          {entryText.trim().split(/\s+/).filter(Boolean).length} words
        </div>
      </div>

      <div className="px-6 mb-6 flex gap-3">
        <button
          data-testid="button-analyze"
          onClick={handleAnalyze}
          disabled={analyzeJournal.isPending || !entryText.trim()}
          className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-xl font-semibold text-[14px] transition-all duration-200"
          style={{
            background: analyzeJournal.isPending || !entryText.trim() ? "rgba(26,22,18,0.2)" : "var(--ci-ink)",
            color: analyzeJournal.isPending || !entryText.trim() ? "var(--ci-ink-dim)" : "white",
            fontFamily: "var(--app-font-sans)",
            cursor: analyzeJournal.isPending || !entryText.trim() ? "not-allowed" : "pointer",
          }}
        >
          <Sparkles size={16} />
          {analyzeJournal.isPending ? "Analyzing..." : "Analyze Entry"}
        </button>
      </div>

      {error && (
        <div
          className="mx-6 mb-4 px-4 py-3 rounded-xl text-[13px]"
          style={{
            background: "var(--ci-rose-light)",
            color: "var(--ci-rose)",
            fontFamily: "var(--app-font-sans)",
          }}
        >
          {error}
        </div>
      )}

      <AnimatePresence>
        {analyses.map((result, i) => (
          <motion.div
            key={i}
            className="mx-6 mb-4 rounded-2xl p-5"
            style={{
              background: "var(--ci-surface)",
              boxShadow: "var(--shadow)",
              borderLeft: "3px solid var(--ci-gold)",
            }}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
          >
            <div
              className="text-[8px] tracking-[0.3em] uppercase mb-2"
              style={{ fontFamily: "var(--app-font-mono)", color: "var(--ci-gold)" }}
            >
              AI Pattern Analysis
            </div>

            <p
              className="text-[14px] leading-relaxed mb-4"
              style={{ color: "var(--ci-ink)", fontFamily: "var(--app-font-sans)" }}
            >
              {result.analysis}
            </p>

            <div className="flex flex-wrap gap-2 mb-4">
              {[
                { key: "clarity", bg: "var(--ci-gold-light)", text: "#8a6020" },
                { key: "momentum", bg: "var(--ci-green-light)", text: "#2a5a40" },
                { key: "alignment", bg: "var(--ci-blue-light)", text: "#2a4a70" },
              ].map(({ key, bg, text }) => (
                <span
                  key={key}
                  className="px-3 py-1 rounded-full text-[10px] tracking-wide"
                  style={{
                    background: bg,
                    color: text,
                    fontFamily: "var(--app-font-mono)",
                  }}
                  data-testid={`score-pill-${key}`}
                >
                  {key.charAt(0).toUpperCase() + key.slice(1)}{" "}
                  {result.scores[key as keyof typeof result.scores]}
                </span>
              ))}
            </div>

            {result.patterns.length > 0 && (
              <div className="flex flex-col gap-1.5">
                {result.patterns.map((p, j) => (
                  <div
                    key={j}
                    className="flex items-start gap-2 text-[13px]"
                    style={{ color: "var(--ci-ink-dim)", fontFamily: "var(--app-font-sans)" }}
                  >
                    <span style={{ color: "var(--ci-gold)", fontSize: "8px", marginTop: "5px" }}>
                      ◆
                    </span>
                    {p}
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        ))}
      </AnimatePresence>

      <BottomNav />
    </div>
  );
}
