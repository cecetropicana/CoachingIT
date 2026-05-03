import { eq, and, asc, desc, sql, max } from "drizzle-orm";
import { memStore, type CoachConfig, type Session, type ChatMessage } from "./coachStore.js";
import { randomUUID } from "crypto";

export interface LicenseWithStats {
  license_key: string;
  coach_name: string;
  niche: string;
  tier: string;
  brand_voice: string;
  methodology: string;
  active: boolean;
  created_at: string;
  session_count: number;
  last_active: string | null;
  app_name: string | null;
  brand_color: string | null;
  logo_url: string | null;
}

const USE_DB = !!process.env["DATABASE_URL"];

type DrizzleDb = Awaited<ReturnType<typeof loadDb>>;
let _db: DrizzleDb | null = null;

async function loadDb() {
  const { db } = await import("@workspace/db");
  return db;
}

async function getDb() {
  if (!USE_DB) throw new Error("DB not available");
  if (!_db) _db = await loadDb();
  return _db;
}

type SchemaImport = typeof import("@workspace/db");
let _schema: SchemaImport | null = null;
async function getSchema() {
  if (!_schema) _schema = await import("@workspace/db");
  return _schema;
}

export async function getLicense(key: string): Promise<CoachConfig | null> {
  if (USE_DB) {
    const db = await getDb();
    const { coachLicensesTable } = await getSchema();
    const rows = await db
      .select()
      .from(coachLicensesTable)
      .where(eq(coachLicensesTable.licenseKey, key))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      license_key: row.licenseKey,
      coach_name: row.coachName,
      niche: row.niche,
      tier: row.tier,
      brand_voice: row.brandVoice,
      methodology: row.methodology,
      active: row.active,
      app_name: row.appName ?? null,
      brand_color: row.brandColor ?? null,
      logo_url: row.logoUrl ?? null,
    };
  }
  return memStore.licenses[key] ?? null;
}

export async function createLicense(
  key: string,
  name: string,
  niche: string,
  tier: string,
  brand_voice: string,
  methodology: string,
  app_name?: string,
  brand_color?: string,
  logo_url?: string
): Promise<void> {
  if (USE_DB) {
    const db = await getDb();
    const { coachLicensesTable } = await getSchema();
    await db.insert(coachLicensesTable).values({
      licenseKey: key,
      coachName: name,
      niche,
      tier,
      brandVoice: brand_voice,
      methodology,
      appName: app_name ?? null,
      brandColor: brand_color ?? null,
      logoUrl: logo_url ?? null,
    });
  } else {
    memStore.licenses[key] = {
      license_key: key,
      coach_name: name,
      niche,
      tier,
      brand_voice,
      methodology,
      active: true,
      created_at: new Date().toISOString(),
      app_name: app_name ?? null,
      brand_color: brand_color ?? null,
      logo_url: logo_url ?? null,
    };
  }
}

export async function getOrCreateSession(
  licenseKey: string,
  clientId: string
): Promise<Session> {
  if (USE_DB) {
    const db = await getDb();
    const { clientSessionsTable } = await getSchema();
    const existing = await db
      .select()
      .from(clientSessionsTable)
      .where(
        and(
          eq(clientSessionsTable.licenseKey, licenseKey),
          eq(clientSessionsTable.clientId, clientId)
        )
      )
      .limit(1);

    if (existing[0]) {
      const row = existing[0];
      return {
        id: row.id,
        license_key: row.licenseKey,
        client_id: row.clientId,
        patterns: (row.patterns as string[]) ?? [],
        scores: (row.scores as Session["scores"]) ?? { clarity: 50, momentum: 50, alignment: 50 },
        session_count: row.sessionCount,
      };
    }

    const created = await db
      .insert(clientSessionsTable)
      .values({ licenseKey, clientId })
      .returning();
    const row = created[0]!;
    return {
      id: row.id,
      license_key: row.licenseKey,
      client_id: row.clientId,
      patterns: [],
      scores: { clarity: 50, momentum: 50, alignment: 50 },
      session_count: 0,
    };
  }

  const k = `${licenseKey}:${clientId}`;
  if (!memStore.sessions[k]) {
    memStore.sessions[k] = {
      id: randomUUID(),
      license_key: licenseKey,
      client_id: clientId,
      patterns: [],
      scores: { clarity: 50, momentum: 50, alignment: 50 },
      session_count: 0,
    };
  }
  return memStore.sessions[k]!;
}

export async function getHistory(
  sessionId: string,
  agent: string,
  limit = 20
): Promise<ChatMessage[]> {
  if (USE_DB) {
    const db = await getDb();
    const { chatMessagesTable } = await getSchema();
    const rows = await db
      .select({ role: chatMessagesTable.role, content: chatMessagesTable.content })
      .from(chatMessagesTable)
      .where(
        and(
          eq(chatMessagesTable.sessionId, sessionId),
          eq(chatMessagesTable.agent, agent)
        )
      )
      .orderBy(asc(chatMessagesTable.createdAt))
      .limit(limit);
    return rows as ChatMessage[];
  }
  const k = `${sessionId}:${agent}`;
  return (memStore.messages[k] ?? []).slice(-limit);
}

export async function saveMessages(
  sessionId: string,
  agent: string,
  userMsg: string,
  assistantMsg: string
): Promise<void> {
  if (USE_DB) {
    const db = await getDb();
    const { chatMessagesTable, clientSessionsTable } = await getSchema();
    await db.insert(chatMessagesTable).values([
      { sessionId, agent, role: "user", content: userMsg },
      { sessionId, agent, role: "assistant", content: assistantMsg },
    ]);
    await db
      .update(clientSessionsTable)
      .set({
        sessionCount: sql`${clientSessionsTable.sessionCount} + 1`,
        lastActive: new Date(),
      })
      .where(eq(clientSessionsTable.id, sessionId));
  } else {
    const k = `${sessionId}:${agent}`;
    if (!memStore.messages[k]) memStore.messages[k] = [];
    memStore.messages[k]!.push(
      { role: "user", content: userMsg },
      { role: "assistant", content: assistantMsg }
    );
  }
}

export async function getPriorJournalEntries(
  sessionId: string,
  limit = 5
): Promise<string[]> {
  if (USE_DB) {
    const db = await getDb();
    const { journalEntriesTable } = await getSchema();
    const rows = await db
      .select({ entryText: journalEntriesTable.entryText })
      .from(journalEntriesTable)
      .where(eq(journalEntriesTable.sessionId, sessionId))
      .orderBy(desc(journalEntriesTable.createdAt))
      .limit(limit);
    return rows.map((r) => r.entryText.slice(0, 150));
  }
  const entries = memStore.journalEntries[sessionId] ?? [];
  return entries.slice(-limit).map((e) => e.entry_text.slice(0, 150));
}

export async function listLicensesWithStats(): Promise<LicenseWithStats[]> {
  if (USE_DB) {
    const db = await getDb();
    const { coachLicensesTable, clientSessionsTable } = await getSchema();
    const rows = await db
      .select({
        license_key: coachLicensesTable.licenseKey,
        coach_name: coachLicensesTable.coachName,
        niche: coachLicensesTable.niche,
        tier: coachLicensesTable.tier,
        brand_voice: coachLicensesTable.brandVoice,
        methodology: coachLicensesTable.methodology,
        active: coachLicensesTable.active,
        created_at: coachLicensesTable.createdAt,
        app_name: coachLicensesTable.appName,
        brand_color: coachLicensesTable.brandColor,
        logo_url: coachLicensesTable.logoUrl,
        session_count: sql<number>`coalesce(sum(${clientSessionsTable.sessionCount}), 0)`,
        last_active: max(clientSessionsTable.lastActive),
      })
      .from(coachLicensesTable)
      .leftJoin(clientSessionsTable, eq(coachLicensesTable.licenseKey, clientSessionsTable.licenseKey))
      .groupBy(
        coachLicensesTable.id,
        coachLicensesTable.licenseKey,
        coachLicensesTable.coachName,
        coachLicensesTable.niche,
        coachLicensesTable.tier,
        coachLicensesTable.brandVoice,
        coachLicensesTable.methodology,
        coachLicensesTable.active,
        coachLicensesTable.createdAt,
        coachLicensesTable.appName,
        coachLicensesTable.brandColor,
        coachLicensesTable.logoUrl,
      )
      .orderBy(desc(coachLicensesTable.createdAt));
    return rows.map((r) => ({
      license_key: r.license_key,
      coach_name: r.coach_name,
      niche: r.niche,
      tier: r.tier,
      brand_voice: r.brand_voice,
      methodology: r.methodology,
      active: r.active,
      created_at: r.created_at.toISOString(),
      session_count: Number(r.session_count),
      last_active: r.last_active ? (r.last_active as Date).toISOString() : null,
      app_name: r.app_name ?? null,
      brand_color: r.brand_color ?? null,
      logo_url: r.logo_url ?? null,
    }));
  }

  return Object.values(memStore.licenses).map((lic) => {
    const sessions = Object.values(memStore.sessions).filter(
      (s) => s.license_key === lic.license_key
    );
    const totalSessions = sessions.reduce((acc, s) => acc + (s.session_count ?? 0), 0);
    const lastActiveDates = sessions
      .map((s) => (s as Session & { last_active?: string }).last_active)
      .filter(Boolean) as string[];
    const lastActive = lastActiveDates.length > 0
      ? lastActiveDates.sort().at(-1) ?? null
      : null;
    return {
      license_key: lic.license_key,
      coach_name: lic.coach_name,
      niche: lic.niche,
      tier: lic.tier,
      brand_voice: lic.brand_voice,
      methodology: lic.methodology,
      active: lic.active,
      created_at: lic.created_at ?? new Date().toISOString(),
      session_count: totalSessions,
      last_active: lastActive,
      app_name: lic.app_name ?? null,
      brand_color: lic.brand_color ?? null,
      logo_url: lic.logo_url ?? null,
    };
  });
}

export interface ClientWithStats {
  client_id: string;
  session_count: number;
  last_active: string | null;
  journal_count: number;
  clarity: number;
  momentum: number;
  alignment: number;
}

export async function listClientsByLicense(licenseKey: string): Promise<ClientWithStats[]> {
  if (USE_DB) {
    const db = await getDb();
    const { clientSessionsTable, journalEntriesTable } = await getSchema();
    const rows = await db
      .select({
        client_id: clientSessionsTable.clientId,
        session_count: clientSessionsTable.sessionCount,
        last_active: clientSessionsTable.lastActive,
        scores: clientSessionsTable.scores,
        journal_count: sql<number>`cast(count(${journalEntriesTable.sessionId}) as int)`,
      })
      .from(clientSessionsTable)
      .leftJoin(journalEntriesTable, eq(clientSessionsTable.id, journalEntriesTable.sessionId))
      .where(eq(clientSessionsTable.licenseKey, licenseKey))
      .groupBy(
        clientSessionsTable.id,
        clientSessionsTable.clientId,
        clientSessionsTable.sessionCount,
        clientSessionsTable.lastActive,
        clientSessionsTable.scores
      )
      .orderBy(desc(clientSessionsTable.lastActive));

    return rows.map((r) => {
      const scores = (r.scores ?? {}) as { clarity?: number; momentum?: number; alignment?: number };
      return {
        client_id: r.client_id,
        session_count: r.session_count ?? 0,
        last_active: r.last_active ? (r.last_active as Date).toISOString() : null,
        journal_count: Number(r.journal_count),
        clarity: scores.clarity ?? 50,
        momentum: scores.momentum ?? 50,
        alignment: scores.alignment ?? 50,
      };
    });
  }

  const sessions = Object.values(memStore.sessions).filter(
    (s) => s.license_key === licenseKey
  );
  return sessions.map((s) => ({
    client_id: s.client_id,
    session_count: s.session_count ?? 0,
    last_active: null,
    journal_count: (memStore.journalEntries[s.id] ?? []).length,
    clarity: s.scores?.clarity ?? 50,
    momentum: s.scores?.momentum ?? 50,
    alignment: s.scores?.alignment ?? 50,
  }));
}

// ── Platform Settings (key-value store) — creates its own table on first use ─

const memSettings: Record<string, string> = {};
let _settingsTableReady = false;

async function ensureSettingsTable(): Promise<void> {
  if (_settingsTableReady) return;
  const db = await getDb();
  await db.execute(
    sql.raw(`
      CREATE TABLE IF NOT EXISTS platform_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `)
  );
  _settingsTableReady = true;
}

export async function getPlatformSetting(key: string): Promise<string | null> {
  if (!USE_DB) return memSettings[key] ?? null;
  try {
    await ensureSettingsTable();
    const db = await getDb();
    const rows = await db.execute(
      sql.raw(`SELECT value FROM platform_settings WHERE key = '${key.replace(/'/g, "''")}' LIMIT 1`)
    );
    const row = (rows as unknown as { rows: Array<{ value: string }> }).rows[0];
    return row?.value ?? null;
  } catch {
    return null;
  }
}

export async function setPlatformSetting(key: string, value: string): Promise<void> {
  if (!USE_DB) { memSettings[key] = value; return; }
  try {
    await ensureSettingsTable();
    const db = await getDb();
    const escapedKey = key.replace(/'/g, "''");
    const escapedVal = value.replace(/'/g, "''");
    await db.execute(
      sql.raw(`
        INSERT INTO platform_settings (key, value, updated_at)
        VALUES ('${escapedKey}', '${escapedVal}', NOW())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
      `)
    );
  } catch {
    // best-effort
  }
}

export async function saveJournalEntry(
  sessionId: string,
  entryText: string,
  analysis: string,
  patterns: string[],
  scores: Record<string, number>
): Promise<void> {
  if (USE_DB) {
    const db = await getDb();
    const { journalEntriesTable } = await getSchema();
    await db.insert(journalEntriesTable).values({
      sessionId,
      entryText,
      aiAnalysis: analysis,
      patternsFound: patterns,
      scoresDelta: scores,
    });
  } else {
    if (!memStore.journalEntries[sessionId]) memStore.journalEntries[sessionId] = [];
    memStore.journalEntries[sessionId]!.push({
      entry_text: entryText,
      created_at: new Date().toISOString(),
    });
  }
}
