# AGENTS.md

## Project Overview

This is a **Reliable Recording & Transcription Pipeline** built as a Turborepo monorepo.

### Architecture

```
Browser (Next.js)
  │
  ├─ MediaRecorder API (audio capture)
  ├─ OPFS (Origin Private File System) ← durable client-side buffer
  ├─ Chunk Upload → Hono Server (port 3000)
  │     ├─ Local bucket (filesystem)
  │     └─ DB ack (PostgreSQL via Drizzle)
  └─ Polling for transcript
        ↑
        └─ Hono Server → Python Transcriber (port 8000)
                              └─ faster-whisper (Whisper model)
```

### Apps

| App | Port | Tech | Purpose |
|-----|------|------|---------|
| `web` | 3001 | Next.js 15 + React 19 | Frontend recorder + transcript UI |
| `server` | 3000 | Hono + Bun | REST API, chunk storage, orchestration |
| `transcriber` | 8000 | FastAPI + Python | Whisper audio transcription |

### Packages

| Package | Purpose |
|---------|---------|
| `@repo/db` | Drizzle ORM schema + PostgreSQL client |
| `@repo/env` | Type-safe environment variable parsing |
| `@repo/ui` | Shared shadcn-style React components |
| `@repo/config` | Shared TypeScript configuration |

## Key Design Decisions

### OPFS-First Reliability
Every chunk is written to OPFS **before** any network call. If the upload fails, the chunk survives tab closes and can be re-uploaded via the reconciliation endpoint.

### Reconciliation Flow
1. `GET /api/reconcile/:sessionId` — server tells client which acked chunks are missing from bucket
2. `POST /api/reconcile` — client re-uploads missing chunks from OPFS

### Async Transcription
`POST /api/recordings/:sessionId/stop` immediately returns `{ status: "processing" }`.
Transcription runs async server-side; client polls `GET /api/recordings/:sessionId/transcript`.

## Development Commands

```bash
# Start everything
npm run dev

# Individual services
npm run dev:web        # Next.js on :3001
npm run dev:server     # Hono on :3000
npm run dev:transcriber # Python/uvicorn on :8000

# Database
npm run db:push       # Apply schema
npm run db:studio     # Drizzle Studio UI

# Load test
k6 run load-test.js
```

## Environment Setup

```bash
# Server (apps/server/.env)
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/recording_transcription
TRANSCRIBER_URL=http://localhost:8000
BUCKET_PATH=./bucket

# Web (apps/web/.env.local)
NEXT_PUBLIC_API_URL=http://localhost:3000
```

## Agent Notes

- **TypeScript**: strict mode, ESM modules, no `any`
- **Linting**: `npm exec -- ultracite fix` before committing
- **React**: function components only, hooks at top level, no class components
- **Server**: Hono routes in `apps/server/src/index.ts` — add new routes there
- **Schema**: changes go in `packages/db/src/schema/index.ts`, then `npm run db:push`
- **Python**: all transcription logic in `apps/transcriber/main.py`
