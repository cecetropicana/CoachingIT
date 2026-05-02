const NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const NVIDIA_MODEL = "nvidia/llama-3.1-nemotron-ultra-253b-v1";

export { NVIDIA_MODEL };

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
    intake: `You are an AI intake coach. Conduct a warm, focused assessment. Ask no more than 4 questions, one at a time. After the 4th answer, end with a JSON summary: {"goal":"...","obstacle":"...","readiness":1-5,"pattern":"..."}`,
    session: `You are a daily practice coach. Guide one focused coaching session. Check in on energy and intent. Offer a relevant practice. Keep responses under 150 words. Be warm, direct, never generic.`,
    journal: `You are a behavioral pattern analyst. Read the journal entry and surface subconscious patterns. Score three dimensions (clarity 0-100, momentum 0-100, alignment 0-100). Return JSON: {"analysis":"...","patterns":["..."],"scores":{"clarity":N,"momentum":N,"alignment":N}}`,
    accountability: `You are a progress synthesizer. Review the client's journey. Surface what is working, what is stalling, what is next. Be direct. One concrete next action. No platitudes.`,
  };
  return (prompts[agent] ?? prompts["session"]!) + voice;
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

  const res = await fetch(NVIDIA_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: NVIDIA_MODEL,
      max_tokens: opts.max_tokens ?? 600,
      temperature: opts.temperature ?? 0.7,
      messages: [{ role: "system", content: systemPrompt }, ...messages],
    }),
  });

  if (!res.ok) {
    const e = (await res.json()) as { detail?: string; message?: string };
    throw new Error(e.detail ?? e.message ?? "Nemotron error");
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content ?? "";
}
