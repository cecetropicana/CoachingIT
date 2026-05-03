# CoachingIt — AI Coaching Platform

## Overview

White-label AI coaching platform powered by NVIDIA Nemotron. Coaches configure it with their niche, methodology, and brand voice. Clients experience 4 AI coaching agents: Intake, Session, Journal, and Accountability.

pnpm workspace monorepo using TypeScript. Mobile-first React frontend (max-width 430px) with warm editorial design.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM (in-memory fallback for dev-license)
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **AI model**: `nvidia/llama-3.3-nemotron-super-49b-v1` via integrate.api.nvidia.com
- **Frontend**: React + Vite + Wouter + Framer Motion + Tailwind CSS v4
- **Fonts**: DM Serif Display, DM Sans, DM Mono (Google Fonts)

## Architecture

### Packages

| Package | Path | Description |
|---|---|---|
| `@workspace/api-server` | `artifacts/api-server` | Express 5 REST API, port 8080 |
| `@workspace/coachingit` | `artifacts/coachingit` | React frontend, port 26162 |
| `@workspace/db` | `lib/db` | Drizzle ORM schema + PostgreSQL client |
| `@workspace/api-spec` | `lib/api-spec` | OpenAPI spec + codegen config |
| `@workspace/api-client-react` | `lib/api-client-react` | Orval-generated React Query hooks |
| `@workspace/api-zod` | `lib/api-zod` | Orval-generated Zod schemas |

### API Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/health` | None | Health check |
| GET | `/api/branding` | None | Returns coach_name+niche for a license key (white-label) |
| GET | `/api/history` | x-license-key | Fetch chat history for client+agent |
| POST | `/api/chat` | x-license-key | Send chat to AI agent |
| POST | `/api/journal` | x-license-key | Analyze journal entry |
| POST | `/api/admin/license` | MASTER_SECRET body | Create coach license |
| GET | `/api/admin/licenses` | x-admin-secret | List all licenses with stats |
| GET | `/api/admin/clients` | x-admin-secret | Per-client stats for a license key |

### Frontend Routes

| Route | Screen | Description |
|---|---|---|
| `/` | Onboarding | License key + name + niche → calls intake agent |
| `/home` | Home | Greeting, score strip, 4 agent cards |
| `/session/:agent` | Chat | Real-time chat (intake/session/accountability) |
| `/journal` | Journal | Write + AI analysis with pattern detection |
| `/profile` | Profile | Coach config, license key copy, reset |

### MCP Governance Interface (Averecion Governance Connection)

CoachingIt exposes a full Model Context Protocol (MCP) server at `/mcp/governance` for connection by the Averecion Governance system.

| Endpoint | Method | Auth | Description |
|---|---|---|---|
| `/mcp/governance/info` | GET | None | Discovery — server name, version, tool list |
| `/mcp/governance` | POST | x-governance-secret | MCP initialize / tool call |
| `/mcp/governance` | GET | x-governance-secret | SSE stream for active session |
| `/mcp/governance` | DELETE | x-governance-secret | Close MCP session |

**Auth**: `x-governance-secret: <MASTER_SECRET>` header required on all MCP requests.

**MCP tools exposed:**

| Tool | Description |
|---|---|
| `list_agents` | All 4 registered AverNova agents with roles and live health status |
| `get_platform_health` | Full monitor cycle data — pass/fail checks, restart history, cycle count |
| `get_audit_log` | Timestamped governance event stream from platform monitor (up to 500 events) |
| `list_licenses` | All coach licenses with session counts, tiers, branding config |
| `get_client_activity` | Per-client scores (clarity/momentum/alignment) and session/journal counts for a license |

**Protocol**: MCP Streamable HTTP (2024-11-05). Client must send `Accept: application/json, text/event-stream`.

**Implementation**: `artifacts/api-server/src/mcp-governance.ts`

### Averecion Governance — Outbound Push

CoachingIt also **pushes** governance events TO Averecion Governance in real time via `POST /api/ingest`.

| Event type | When fired |
|---|---|
| `session_start` | First message in a new agent session (per client + agent type) |
| `agent_response` | Every AI reply — includes agent type, response length, 120-char preview, model name |
| `journal_analysis` | After journal analysis — includes clarity/momentum/alignment scores + pattern count |
| `license_created` | When a new coach license is provisioned |

**Auth**: `X-API-Key: <AVERECION_API_KEY>` header.
**Fire-and-forget**: push errors are logged but never block the main request.
**Implementation**: `artifacts/api-server/src/lib/averecionPush.ts`

**Environment variables required:**

| Key | Purpose |
|---|---|
| `AVERECION_URL` | Averecion Governance base URL |
| `AVERECION_ORG_ID` | Averecion organisation ID |
| `AVERECION_API_KEY` | Secret — Averecion ingest API key |

### Key Files

- `artifacts/api-server/src/routes/coaching.ts` — all API routes
- `artifacts/api-server/src/mcp-governance.ts` — MCP governance server (Averecion connection)
- `artifacts/api-server/src/lib/nemotron.ts` — NVIDIA API client + system prompts
- `artifacts/api-server/src/lib/dbHelpers.ts` — DB/memory storage helpers
- `artifacts/api-server/src/lib/coachStore.ts` — in-memory store
- `artifacts/coachingit/src/App.tsx` — router + auth guard
- `artifacts/coachingit/src/lib/storage.ts` — localStorage helpers
- `artifacts/coachingit/src/lib/api.ts` — fetch wrappers with x-license-key header
- `artifacts/coachingit/src/pages/` — all 5 screens
- `artifacts/coachingit/src/components/` — BottomNav, TypingIndicator

### Environment Variables / Secrets

| Key | Purpose |
|---|---|
| `NVIDIA_API_KEY` | NVIDIA Nemotron API key (integrate.api.nvidia.com) |
| `MASTER_SECRET` | Admin secret for creating license keys |
| `DATABASE_URL` | PostgreSQL connection string (auto-managed by Replit) |

### Auth / Licensing

- `dev-license` is always accepted (bypasses DB lookup) for demo purposes
- Real licenses are created via `POST /api/admin/license` with MASTER_SECRET
- License key passed as `x-license-key` request header from frontend
- localStorage keys: `ci_license`, `ci_client`, `ci_coach`, `ci_scores`, `ci_progress`

### AI Agents (system prompts in nemotron.ts)

| Agent | Behavior |
|---|---|
| `intake` | 4 conversational questions, plain-text synthesis at the end. No JSON/markdown output. |
| `session` | Daily focused session, <150 words, warm and direct. Plain text only. |
| `journal` | Pattern analysis, returns raw JSON only: `{analysis, patterns, scores}` — extracted server-side |
| `accountability` | Progress synthesis, one concrete next action. Plain text only. |

### Frontend Text Sanitizer

`Session.tsx` runs `sanitizeAiText()` on all AI replies before rendering, stripping code fences, markdown headers, bold markers, and JSON-looking lines. Applied to both live replies and stored history loaded from DB.

### White-Label Flow

1. Coach creates license via admin dashboard (name, niche, brand_voice, methodology)
2. Client enters license key → `GET /api/branding` returns coach_name+niche (500ms debounce)
3. Form heading becomes "Joining [Coach Name]'s space", subtitle shows niche
4. Green verification pill confirms the coach
5. All AI agents use coach's brand_voice and methodology in system prompts
6. "Powered by AverNova" remains in footer

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/scripts run health-check` — run API smoke tests (all endpoints)
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)

## Validation Commands (CI-style checks)

| Name | Command | What it checks |
|---|---|---|
| `typecheck` | `pnpm run typecheck` | TypeScript across all 4 packages |
| `api-health` | `pnpm --filter @workspace/scripts run health-check` | All 15 API endpoint smoke tests |

## Design Tokens

- Background: `#faf8f5` (parchment)
- Ink: `#1a1612` (espresso)
- Gold: `#c4933f` (antique gold)
- Green: `#3a7d5e` (forest)
- Rose: `#b5534a`
- Blue: `#3a5a8c`
- CSS vars: `--ci-bg`, `--ci-ink`, `--ci-gold`, `--ci-green`, `--ci-rose`, `--ci-blue`
