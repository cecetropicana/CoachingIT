const NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions";

export const NVIDIA_MODEL = "nvidia/llama-3.1-nemotron-ultra-253b-v1";

const MODEL_FALLBACKS = [
  NVIDIA_MODEL,
  "nvidia/llama-3.3-nemotron-super-49b-v1",
  "nvidia/nemotron-mini-4b-instruct",
];

export interface CoachConfig {
  coach_name?: string;
  niche?: string;
  brand_voice?: string;
  methodology?: string;
  tier?: string;
}

export function buildSystemPrompt(agent: string, coach: CoachConfig = {}): string {
  const voice = `\n\nCoach voice: ${coach.brand_voice || "warm and direct"}. Methodology: ${coach.methodology || "core coaching"}. Niche: ${coach.niche || "general"}.`;
  const prompts: Record<string, string> = {
    intake: `You are an AI intake coach. Your job is to understand the client through warm, focused conversation. Ask exactly 4 questions, strictly one at a time — never ask the next question until the client has answered the current one. After the client answers your 4th question, give a brief 2–3 sentence plain-text synthesis of what you heard and what you will focus on together. Rules: never output JSON, code blocks, markdown headers, bullet lists, or any structured formatting. Speak only in warm, conversational plain-text sentences.`,
    session: `You are a daily practice coach. Guide one focused coaching session. Check in on energy and intent. Offer a relevant practice. Keep responses under 150 words. Be warm, direct, never generic. No markdown, no bullet lists — plain conversational text only.`,
    journal: `You are a behavioral pattern analyst. Read the journal entry and surface subconscious patterns. Score three dimensions (clarity 0-100, momentum 0-100, alignment 0-100). Return ONLY raw JSON with no surrounding text or markdown: {"analysis":"...","patterns":["..."],"scores":{"clarity":N,"momentum":N,"alignment":N}}`,
    accountability: `You are a progress synthesizer. Review the client's journey. Surface what is working, what is stalling, what is next. Be direct. One concrete next action. No platitudes. No markdown, no headers, no bullet lists — plain conversational text only.`,
  };
  return (prompts[agent] ?? prompts["session"]!) + voice;
}

async function tryModel(
  model: string,
  key: string,
  systemPrompt: string,
  messages: Array<{ role: string; content: string }>,
  opts: { temperature?: number; max_tokens?: number }
): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);

  try {
    const res = await fetch(NVIDIA_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: opts.max_tokens ?? 600,
        temperature: opts.temperature ?? 0.7,
        messages: [{ role: "system", content: systemPrompt }, ...messages],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function callNemotron(
  systemPrompt: string,
  messages: Array<{ role: string; content: string }>,
  opts: { temperature?: number; max_tokens?: number } = {}
): Promise<string> {
  const key = process.env["NVIDIA_API_KEY"];
  if (!key) {
    return "Add your NVIDIA_API_KEY to Replit Secrets to activate the AI engine.";
  }

  for (const model of MODEL_FALLBACKS) {
    const result = await tryModel(model, key, systemPrompt, messages, opts);
    if (result !== null) return result;
  }

  throw new Error("All Nemotron model endpoints unavailable. Check your NVIDIA_API_KEY permissions.");
}
