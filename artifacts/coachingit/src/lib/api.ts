const getBase = () => {
  const base = import.meta.env.BASE_URL as string;
  return base.endsWith("/") ? base : base + "/";
};

export interface ChatResult {
  reply: string;
  session_id: string;
  agent: string;
}

export interface JournalResult {
  analysis: string;
  patterns: string[];
  scores: { clarity: number; momentum: number; alignment: number };
}

export async function sendChat(
  licenseKey: string,
  clientId: string,
  message: string,
  agent: "intake" | "session" | "journal" | "accountability" = "session"
): Promise<ChatResult> {
  const res = await fetch(`${getBase()}api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-license-key": licenseKey,
    },
    body: JSON.stringify({ client_id: clientId, message, agent }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Unknown error" }));
    throw new Error((err as { error: string }).error || "Chat failed");
  }
  return res.json() as Promise<ChatResult>;
}

export async function analyzeJournal(
  licenseKey: string,
  clientId: string,
  entryText: string
): Promise<JournalResult> {
  const res = await fetch(`${getBase()}api/journal`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-license-key": licenseKey,
    },
    body: JSON.stringify({ client_id: clientId, entry_text: entryText }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Unknown error" }));
    throw new Error((err as { error: string }).error || "Journal failed");
  }
  return res.json() as Promise<JournalResult>;
}
