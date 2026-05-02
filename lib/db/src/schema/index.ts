import { pgTable, text, serial, boolean, integer, jsonb, timestamp, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const coachLicensesTable = pgTable("coach_licenses", {
  id: serial("id").primaryKey(),
  licenseKey: text("license_key").notNull().unique(),
  coachName: text("coach_name").notNull(),
  niche: text("niche").notNull().default("general"),
  tier: text("tier").notNull().default("starter"),
  brandVoice: text("brand_voice").notNull().default(""),
  methodology: text("methodology").notNull().default(""),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  appName: text("app_name"),
  brandColor: text("brand_color"),
  logoUrl: text("logo_url"),
});

export const insertCoachLicenseSchema = createInsertSchema(coachLicensesTable).omit({ id: true, createdAt: true });
export type InsertCoachLicense = z.infer<typeof insertCoachLicenseSchema>;
export type CoachLicense = typeof coachLicensesTable.$inferSelect;

export const clientSessionsTable = pgTable("client_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  licenseKey: text("license_key").notNull(),
  clientId: text("client_id").notNull(),
  patterns: jsonb("patterns").notNull().default([]),
  scores: jsonb("scores").notNull().default({ clarity: 50, momentum: 50, alignment: 50 }),
  sessionCount: integer("session_count").notNull().default(0),
  lastActive: timestamp("last_active").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertClientSessionSchema = createInsertSchema(clientSessionsTable).omit({ createdAt: true, lastActive: true });
export type InsertClientSession = z.infer<typeof insertClientSessionSchema>;
export type ClientSession = typeof clientSessionsTable.$inferSelect;

export const chatMessagesTable = pgTable("chat_messages", {
  id: serial("id").primaryKey(),
  sessionId: uuid("session_id").notNull(),
  agent: text("agent").notNull(),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertChatMessageSchema = createInsertSchema(chatMessagesTable).omit({ id: true, createdAt: true });
export type InsertChatMessage = z.infer<typeof insertChatMessageSchema>;
export type ChatMessage = typeof chatMessagesTable.$inferSelect;

export const journalEntriesTable = pgTable("journal_entries", {
  id: serial("id").primaryKey(),
  sessionId: uuid("session_id").notNull(),
  entryText: text("entry_text").notNull(),
  aiAnalysis: text("ai_analysis").notNull().default(""),
  patternsFound: jsonb("patterns_found").notNull().default([]),
  scoresDelta: jsonb("scores_delta").notNull().default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertJournalEntrySchema = createInsertSchema(journalEntriesTable).omit({ id: true, createdAt: true });
export type InsertJournalEntry = z.infer<typeof insertJournalEntrySchema>;
export type JournalEntry = typeof journalEntriesTable.$inferSelect;
