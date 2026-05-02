import { randomUUID } from "crypto";
import { createHmac } from "crypto";

export interface CoachConfig {
  license_key: string;
  coach_name: string;
  niche: string;
  tier: string;
  brand_voice: string;
  methodology: string;
  active: boolean;
  created_at?: string;
  app_name?: string | null;
  brand_color?: string | null;
  logo_url?: string | null;
}

export interface Session {
  id: string;
  license_key: string;
  client_id: string;
  patterns: string[];
  scores: { clarity: number; momentum: number; alignment: number };
  session_count: number;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface MemStore {
  licenses: Record<string, CoachConfig>;
  sessions: Record<string, Session>;
  messages: Record<string, ChatMessage[]>;
  journalEntries: Record<string, Array<{ entry_text: string; created_at: string }>>;
}

export const memStore: MemStore = {
  licenses: {},
  sessions: {},
  messages: {},
  journalEntries: {},
};

export function generateLicenseKey(name: string): string {
  const secret = process.env["MASTER_SECRET"] || "dev-secret";
  return createHmac("sha256", secret)
    .update(`${name}-${Date.now()}`)
    .digest("hex")
    .slice(0, 32);
}

export function isUsingDb(): boolean {
  return !!process.env["DATABASE_URL"];
}
