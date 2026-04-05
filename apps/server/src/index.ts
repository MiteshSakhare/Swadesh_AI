import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { serve } from "@hono/node-server";
import { eq, and, sql } from "drizzle-orm";
import { existsSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import FormData from "form-data";
import fetch from "node-fetch";
import { serverEnv } from "@repo/env/server";
import { getDb, recordings, chunks, transcripts } from "@repo/db";

// ── Init ──────────────────────────────────────────────────────────────────────
const db = getDb(serverEnv.DATABASE_URL);
const BUCKET = resolve(serverEnv.BUCKET_PATH);
if (!existsSync(BUCKET)) mkdirSync(BUCKET, { recursive: true });

const app = new Hono();

app.use("*", logger());
app.use(
  "*",
  cors({
    origin: [serverEnv.CORS_ORIGIN, "http://localhost:3001"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    exposeHeaders: ["Content-Length"],
    credentials: true,
  })
);

// ── Health ────────────────────────────────────────────────────────────────────
app.get("/health", (c) => c.json({ status: "ok", timestamp: new Date().toISOString() }));

// ── Recordings: start ─────────────────────────────────────────────────────────
app.post("/api/recordings/start", async (c) => {
  const body = (await c.req.json<{ title?: string }>().catch(() => ({}))) as { title?: string };
  const sessionId = randomUUID();
  const recordingId = randomUUID();

  await db.insert(recordings).values({
    id: recordingId,
    sessionId,
    title: body.title ?? `Recording ${new Date().toLocaleString()}`,
    status: "recording",
  });

  // Create session bucket folder
  const sessionPath = join(BUCKET, sessionId);
  mkdirSync(sessionPath, { recursive: true });

  return c.json({ sessionId, recordingId });
});

// ── Chunks: upload ────────────────────────────────────────────────────────────
app.post("/api/chunks/upload", async (c) => {
  const formData = await c.req.formData();
  const file = formData.get("file") as File | null;
  const sessionId = formData.get("sessionId") as string | null;
  const chunkIndexStr = formData.get("chunkIndex") as string | null;

  if (!file || !sessionId || chunkIndexStr === null) {
    return c.json({ error: "Missing file, sessionId, or chunkIndex" }, 400);
  }

  const chunkIndex = parseInt(chunkIndexStr, 10);
  if (isNaN(chunkIndex)) {
    return c.json({ error: "Invalid chunkIndex" }, 400);
  }

  // Verify session exists
  const [recording] = await db
    .select()
    .from(recordings)
    .where(eq(recordings.sessionId, sessionId))
    .limit(1);

  if (!recording) {
    return c.json({ error: "Session not found" }, 404);
  }

  // Write chunk to bucket
  const sessionPath = join(BUCKET, sessionId);
  if (!existsSync(sessionPath)) mkdirSync(sessionPath, { recursive: true });

  const chunkFilename = `chunk-${String(chunkIndex).padStart(6, "0")}.webm`;
  const bucketPath = join(sessionPath, chunkFilename);
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  writeFileSync(bucketPath, buffer);

  const chunkId = randomUUID();
  const relativePath = `${sessionId}/${chunkFilename}`;

  // Upsert chunk ack in DB
  await db
    .insert(chunks)
    .values({
      id: chunkId,
      sessionId,
      chunkIndex,
      bucketPath: relativePath,
      sizeBytes: buffer.length,
      mimeType: file.type || "audio/webm",
    })
    .onConflictDoNothing();

  // Update acked chunk count
  await db
    .update(recordings)
    .set({
      ackedChunks: sql`${recordings.ackedChunks} + 1`,
      totalChunks: sql`GREATEST(${recordings.totalChunks}, ${chunkIndex + 1})`,
    })
    .where(eq(recordings.sessionId, sessionId));

  return c.json({ success: true, chunkId, chunkIndex, bucketPath: relativePath });
});

// ── Recordings: stop + transcribe ─────────────────────────────────────────────
app.post("/api/recordings/:sessionId/stop", async (c) => {
  const { sessionId } = c.req.param();
  const body = (await c.req.json<{ durationMs?: number }>().catch(() => ({}))) as { durationMs?: number };

  const [recording] = await db
    .select()
    .from(recordings)
    .where(eq(recordings.sessionId, sessionId))
    .limit(1);

  if (!recording) return c.json({ error: "Session not found" }, 404);

  await db
    .update(recordings)
    .set({ status: "processing", completedAt: new Date(), durationMs: body.durationMs })
    .where(eq(recordings.sessionId, sessionId));

  // Kick off async transcription (don't await — respond immediately)
  transcribeSession(sessionId).catch(async (err) => {
    console.error(`Transcription failed for ${sessionId}:`, err);
    try {
      await db
        .update(recordings)
        .set({ status: "failed" })
        .where(eq(recordings.sessionId, sessionId));
    } catch (dbErr) {
      console.error(`Failed to update status to failed for ${sessionId}:`, dbErr);
    }
  });

  return c.json({ success: true, sessionId, status: "processing" });
});

// ── Recordings: get transcript ────────────────────────────────────────────────
app.get("/api/recordings/:sessionId/transcript", async (c) => {
  const { sessionId } = c.req.param();

  const [recording] = await db
    .select()
    .from(recordings)
    .where(eq(recordings.sessionId, sessionId))
    .limit(1);

  if (!recording) return c.json({ error: "Session not found" }, 404);

  const [transcript] = await db
    .select()
    .from(transcripts)
    .where(eq(transcripts.sessionId, sessionId))
    .limit(1);

  return c.json({
    sessionId,
    status: recording.status,
    recording,
    transcript: transcript ?? null,
  });
});

// ── Recordings: list all ──────────────────────────────────────────────────────
app.get("/api/recordings", async (c) => {
  const allRecordings = await db
    .select()
    .from(recordings)
    .orderBy(sql`${recordings.createdAt} DESC`)
    .limit(50);

  const sessionIds = allRecordings.map((r) => r.sessionId);
  const allTranscripts =
    sessionIds.length > 0
      ? await db
          .select()
          .from(transcripts)
          .where(sql`${transcripts.sessionId} = ANY(${sessionIds})`)
      : [];

  const transcriptMap = new Map(allTranscripts.map((t) => [t.sessionId, t]));

  return c.json(
    allRecordings.map((r) => ({
      ...r,
      transcript: transcriptMap.get(r.sessionId) ?? null,
    }))
  );
});

// ── Reconciliation ─────────────────────────────────────────────────────────────
app.post("/api/reconcile", async (c) => {
  const body = await c
    .req.json<{ sessionId: string; missingChunks: Array<{ chunkIndex: number; data: string }> }>()
    .catch(() => ({ sessionId: "", missingChunks: [] }));

  if (!body.sessionId) return c.json({ error: "sessionId required" }, 400);

  const reUploaded: number[] = [];

  for (const missing of body.missingChunks) {
    const sessionPath = join(BUCKET, body.sessionId);
    if (!existsSync(sessionPath)) mkdirSync(sessionPath, { recursive: true });

    const chunkFilename = `chunk-${String(missing.chunkIndex).padStart(6, "0")}.webm`;
    const bucketPath = join(sessionPath, chunkFilename);

    // Re-write from base64 data
    const buffer = Buffer.from(missing.data, "base64");
    writeFileSync(bucketPath, buffer);

    // Upsert ack
    await db
      .insert(chunks)
      .values({
        id: randomUUID(),
        sessionId: body.sessionId,
        chunkIndex: missing.chunkIndex,
        bucketPath: `${body.sessionId}/${chunkFilename}`,
        sizeBytes: buffer.length,
      })
      .onConflictDoNothing();

    reUploaded.push(missing.chunkIndex);
  }

  return c.json({ success: true, reUploaded });
});

// ── Check which chunks are missing from bucket ────────────────────────────────
app.get("/api/reconcile/:sessionId", async (c) => {
  const { sessionId } = c.req.param();

  const ackedChunks = await db
    .select()
    .from(chunks)
    .where(eq(chunks.sessionId, sessionId));

  const missing: number[] = [];
  for (const chunk of ackedChunks) {
    const bucketPath = join(BUCKET, chunk.bucketPath);
    if (!existsSync(bucketPath)) {
      missing.push(chunk.chunkIndex);
    }
  }

  return c.json({ sessionId, totalAcked: ackedChunks.length, missing });
});

// ── Transcriber status ────────────────────────────────────────────────────────
app.get("/api/transcriber/health", async (c) => {
  try {
    const res = await fetch(`${serverEnv.TRANSCRIBER_URL}/health`, { signal: AbortSignal.timeout(3000) });
    const data = await res.json();
    return c.json({ available: true, ...data as object });
  } catch {
    return c.json({ available: false, error: "Transcriber service unreachable" });
  }
});

// ── Internal: transcribe a session ───────────────────────────────────────────
async function transcribeSession(sessionId: string) {
  // Collect all chunk paths in order
  const sessionPath = join(BUCKET, sessionId);
  if (!existsSync(sessionPath)) {
    throw new Error(`Session bucket path not found: ${sessionPath}`);
  }

  const chunkFiles = readdirSync(sessionPath)
    .filter((f) => f.endsWith(".webm"))
    .sort();

  if (chunkFiles.length === 0) {
    throw new Error("No chunks found for session");
  }

  // Concatenate chunks into a single buffer
  const buffers = chunkFiles.map((f) => readFileSync(join(sessionPath, f)));
  const combined = Buffer.concat(buffers);

  // Send to Python transcription service
  const form = new FormData();
  form.append("file", combined, {
    filename: `${sessionId}.webm`,
    contentType: "audio/webm",
  });
  form.append("session_id", sessionId);
  form.append("language", "en");

  const startTime = Date.now();
  console.log(`📡 Sending transcription request for ${sessionId} to ${serverEnv.TRANSCRIBER_URL}...`);
  
  const res = await fetch(`${serverEnv.TRANSCRIBER_URL}/transcribe`, {
    method: "POST",
    body: form as any, 
    headers: form.getHeaders(),
    signal: AbortSignal.timeout(600_000), // 10 min timeout for cold start/slow CPU
  });

  if (!res.ok) {
    const errorText = await res.text();
    console.error(`❌ Transcriber error (${res.status}): ${errorText}`);
    
    // If it's a 503 (loading model), don't fail yet - let the next poll try again
    if (res.status === 503) {
      console.log(`⏳ Transcriber is still loading model, will retry on next poll.`);
      return; 
    }
    
    throw new Error(`Transcriber returned ${res.status}: ${errorText}`);
  }

  const data = await res.json() as {
    full_text: string;
    segments: Array<{ id: number; start: number; end: number; text: string; confidence: number }>;
    language: string;
    model_used: string;
    processing_ms: number;
  };

  // Save transcript to DB
  await db
    .insert(transcripts)
    .values({
      id: randomUUID(),
      sessionId,
      fullText: data.full_text,
      segments: data.segments,
      language: data.language,
      modelUsed: data.model_used,
      processingMs: data.processing_ms,
    })
    .onConflictDoNothing();

  // Mark recording as completed
  await db
    .update(recordings)
    .set({ status: "completed" })
    .where(eq(recordings.sessionId, sessionId));

  console.log(
    `✅ Transcription complete for ${sessionId}: ${data.full_text.length} chars in ${Date.now() - startTime}ms`
  );
}

// ── Start server ──────────────────────────────────────────────────────────────
const port = serverEnv.PORT;
console.log(`🚀 Server running at http://localhost:${port}`);
console.log(`🗄️  Database: ${serverEnv.DATABASE_URL.replace(/:[^@]+@/, ":****@")}`);
console.log(`🪣  Bucket: ${BUCKET}`);
console.log(`🤖 Transcriber: ${serverEnv.TRANSCRIBER_URL}`);

serve({ fetch: app.fetch, port });
