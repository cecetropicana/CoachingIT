import { v4 as uuidv4 } from "uuid";

export interface ClientInfo {
  name: string;
  clientId: string;
  niche: string;
}

export interface CoachConfig {
  coach_name: string;
  niche: string;
  brand_voice: string;
  methodology: string;
  tier: string;
  app_name?: string | null;
  brand_color?: string | null;
  logo_url?: string | null;
}

export interface Scores {
  clarity: number;
  momentum: number;
  alignment: number;
}

const KEYS = {
  license: "ci_license",
  client: "ci_client",
  coach: "ci_coach",
  scores: "ci_scores",
  progress: "ci_progress",
};

export const storage = {
  getLicense: (): string | null => localStorage.getItem(KEYS.license),
  setLicense: (key: string) => localStorage.setItem(KEYS.license, key),

  getClient: (): ClientInfo | null => {
    const raw = localStorage.getItem(KEYS.client);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  },
  setClient: (c: ClientInfo) => localStorage.setItem(KEYS.client, JSON.stringify(c)),

  getCoach: (): CoachConfig | null => {
    const raw = localStorage.getItem(KEYS.coach);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  },
  setCoach: (c: CoachConfig) => localStorage.setItem(KEYS.coach, JSON.stringify(c)),

  getScores: (): Scores => {
    const raw = localStorage.getItem(KEYS.scores);
    if (!raw) return { clarity: 50, momentum: 50, alignment: 50 };
    try { return JSON.parse(raw); } catch { return { clarity: 50, momentum: 50, alignment: 50 }; }
  },
  setScores: (s: Scores) => localStorage.setItem(KEYS.scores, JSON.stringify(s)),

  getProgress: (): Record<string, number> => {
    const raw = localStorage.getItem(KEYS.progress);
    if (!raw) return {};
    try { return JSON.parse(raw); } catch { return {}; }
  },
  setProgress: (p: Record<string, number>) => localStorage.setItem(KEYS.progress, JSON.stringify(p)),

  ensureClientId: (): string => {
    const client = storage.getClient();
    if (client?.clientId) return client.clientId;
    return uuidv4();
  },

  clear: () => {
    Object.values(KEYS).forEach(k => localStorage.removeItem(k));
  },
};
