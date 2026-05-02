import { useState, useRef, useEffect, useCallback } from "react";
import { useRoute } from "wouter";
import { storage } from "@/lib/storage";
import { useSendChat, useGetHistory, getGetHistoryQueryKey } from "@workspace/api-client-react";
import { BottomNav } from "@/components/BottomNav";
import { TypingIndicator } from "@/components/TypingIndicator";
import { motion } from "framer-motion";
import { Send } from "lucide-react";

type Agent = "intake" | "session" | "accountability";

function sanitizeAiText(raw: string): string {
  let text = raw;
  text = text.replace(/```[\s\S]*?```/g, "");
  text = text.replace(/^#{1,6}\s.*/gm, "");
  text = text.replace(/\*\*([^*]+)\*\*/g, "$1");
  const lines = text.split("\n").filter((line) => {
    const t = line.trim();
    if (!t) return true;
    if (t.startsWith("{") || t === "}") return false;
    if (t.startsWith("[") || t === "]") return false;
    if (/^"[^"]+"\s*:/.test(t)) return false;
    if (/^(###|##|#)\s/.test(t)) return false;
    return true;
  });
  const result = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return result || raw.trim();
}

interface Message {
  role: "user" | "ai";
  text: string;
}

const AGENT_CONFIG: Record<Agent, { title: string; sub: string }> = {
  intake: {
    title: "Intake Assessment",
    sub: "A warm, focused assessment to surface where you are.",
  },
  session: {
    title: "Daily Session",
    sub: "One focused session. One meaningful shift.",
  },
  accountability: {
    title: "Accountability",
    sub: "Progress synthesis. What's next.",
  },
};

function getOpeningMessage(agent: Agent, name: string, niche: string): string {
  if (agent === "intake")
    return `Hi ${name}! I'm here to do a brief intake so I understand where you are in your ${niche} journey. What's feeling most alive for you right now — what are you working toward?`;
  if (agent === "session")
    return `Welcome back, ${name}. How are you showing up today — where's your energy?`;
  return `Let's take stock, ${name}. What have you been working on, and where do you feel momentum?`;
}

export default function Session() {
  const [, params] = useRoute("/session/:agent");
  const agent = (params?.agent ?? "session") as Agent;
  const config = AGENT_CONFIG[agent] ?? AGENT_CONFIG.session;

  const client = storage.getClient();
  const licenseKey = storage.getLicense() ?? "dev-license";
  const firstName = client?.name?.split(" ")[0] ?? "there";
  const niche = storage.getCoach()?.niche ?? client?.niche ?? "general";

  const [messages, setMessages] = useState<Message[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [input, setInput] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const sendChat = useSendChat({
    request: { headers: { "x-license-key": licenseKey } },
  });

  const historyParams = { client_id: client?.clientId ?? "", agent: agent as "intake" | "session" | "accountability" };
  const historyQuery = useGetHistory(
    historyParams,
    {
      request: { headers: { "x-license-key": licenseKey } },
      query: { enabled: !!client?.clientId, queryKey: getGetHistoryQueryKey(historyParams) },
    }
  );

  useEffect(() => {
    if (!historyLoaded && (historyQuery.isSuccess || historyQuery.isError)) {
      setHistoryLoaded(true);
      const prior = historyQuery.isSuccess
        ? historyQuery.data.messages.map((m) => ({
            role: m.role as "user" | "ai",
            text: m.role === "ai" ? sanitizeAiText(m.text) : m.text,
          }))
        : [];
      if (prior.length > 0) {
        setMessages(prior);
      } else {
        setMessages([{ role: "ai", text: getOpeningMessage(agent, firstName, niche) }]);
      }
    }
  }, [historyQuery.isSuccess, historyQuery.isError, historyQuery.data, historyLoaded, agent, firstName, niche]);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, sendChat.isPending, historyQuery.isLoading, scrollToBottom]);

  const handleSend = useCallback(() => {
    const text = input.trim();
    if (!text || sendChat.isPending) return;
    if (!client?.clientId) return;

    setInput("");
    setMessages(prev => [...prev, { role: "user", text }]);

    sendChat.mutate(
      {
        data: {
          client_id: client.clientId,
          message: text,
          agent,
        },
      },
      {
        onSuccess: (result) => {
          setMessages(prev => [...prev, { role: "ai", text: sanitizeAiText(result.reply) }]);
          const progress = storage.getProgress();
          progress[agent] = Math.min((progress[agent] ?? 0) + 15, 100);
          storage.setProgress(progress);
        },
        onError: () => {
          setMessages(prev => [
            ...prev,
            { role: "ai", text: "Something went wrong. Please try again." },
          ]);
        },
      }
    );
  }, [input, sendChat, client, agent]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
    const el = e.currentTarget;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  };

  return (
    <div
      className="flex flex-col h-screen max-w-[430px] mx-auto"
      style={{ background: "var(--ci-bg)" }}
    >
      <div className="px-6 pt-12 pb-4 flex-shrink-0">
        <h1
          className="text-[26px] mb-1"
          style={{ fontFamily: "var(--app-font-serif)", color: "var(--ci-ink)" }}
        >
          {config.title}
        </h1>
        <p
          className="text-[13px] leading-relaxed"
          style={{ color: "var(--ci-ink-dim)", fontFamily: "var(--app-font-sans)" }}
        >
          {config.sub}
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 flex flex-col gap-3 pb-4">
        {messages.map((msg, i) => (
          <motion.div
            key={i}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div
              data-testid={`bubble-${msg.role}-${i}`}
              className="max-w-[82%] px-4 py-3 rounded-2xl text-[14px] leading-relaxed"
              style={
                msg.role === "ai"
                  ? {
                      background: "var(--ci-surface)",
                      border: "1px solid var(--ci-border)",
                      borderBottomLeftRadius: "4px",
                      color: "var(--ci-ink)",
                      boxShadow: "var(--shadow)",
                      whiteSpace: "pre-wrap",
                    }
                  : {
                      background: "var(--ci-ink)",
                      color: "white",
                      borderBottomRightRadius: "4px",
                    }
              }
            >
              {msg.text}
            </div>
          </motion.div>
        ))}

        {(historyQuery.isLoading || sendChat.isPending) && (
          <div className="flex justify-start">
            <TypingIndicator />
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div
        className="flex-shrink-0 flex gap-2.5 px-4 py-3 border-t"
        style={{
          background: "var(--ci-bg)",
          borderColor: "var(--ci-border)",
          paddingBottom: "calc(80px + 12px)",
        }}
      >
        <textarea
          ref={inputRef}
          data-testid="input-chat"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Write your message..."
          rows={1}
          className="flex-1 rounded-3xl px-4 py-3 text-[14px] outline-none resize-none overflow-y-hidden transition-all"
          style={{
            background: "var(--ci-surface)",
            border: "1px solid var(--ci-border)",
            color: "var(--ci-ink)",
            fontFamily: "var(--app-font-sans)",
            minHeight: "46px",
            maxHeight: "120px",
          }}
          onFocus={e => (e.currentTarget.style.borderColor = "var(--ci-gold)")}
          onBlur={e => (e.currentTarget.style.borderColor = "var(--ci-border)")}
        />
        <button
          data-testid="button-send"
          onClick={handleSend}
          disabled={sendChat.isPending || !input.trim()}
          className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 transition-all duration-200 self-end"
          style={{
            background: sendChat.isPending || !input.trim() ? "rgba(26,22,18,0.3)" : "var(--ci-ink)",
            color: "white",
            cursor: sendChat.isPending || !input.trim() ? "not-allowed" : "pointer",
          }}
        >
          <Send size={16} />
        </button>
      </div>

      <BottomNav />
    </div>
  );
}
