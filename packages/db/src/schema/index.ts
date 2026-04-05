import { pgTable, text, integer, timestamp, jsonb, boolean, index } from "drizzle-orm/pg-core";

export const recordings = pgTable(
  "recordings",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull().unique(),
    title: text("title").notNull().default("Untitled Recording"),
    status: text("status").notNull().default("recording"), // recording | processing | completed | failed
    totalChunks: integer("total_chunks").notNull().default(0),
    ackedChunks: integer("acked_chunks").notNull().default(0),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    completedAt: timestamp("completed_at"),
  },
  (table) => [index("recordings_session_id_idx").on(table.sessionId)]
);

export const chunks = pgTable(
  "chunks",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => recordings.sessionId, { onDelete: "cascade" }),
    chunkIndex: integer("chunk_index").notNull(),
    bucketPath: text("bucket_path").notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    mimeType: text("mime_type").notNull().default("audio/webm"),
    ackedAt: timestamp("acked_at").notNull().defaultNow(),
    uploadedAt: timestamp("uploaded_at").notNull().defaultNow(),
  },
  (table) => [
    index("chunks_session_id_idx").on(table.sessionId),
    index("chunks_session_chunk_idx").on(table.sessionId, table.chunkIndex),
  ]
);

export const transcripts = pgTable(
  "transcripts",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => recordings.sessionId, { onDelete: "cascade" })
      .unique(),
    fullText: text("full_text").notNull().default(""),
    segments: jsonb("segments")
      .$type<
        Array<{
          id: number;
          start: number;
          end: number;
          text: string;
          confidence: number;
        }>
      >()
      .notNull()
      .default([]),
    language: text("language").notNull().default("en"),
    modelUsed: text("model_used").notNull().default("base"),
    processingMs: integer("processing_ms"),
    isStreaming: boolean("is_streaming").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("transcripts_session_id_idx").on(table.sessionId)]
);

export type Recording = typeof recordings.$inferSelect;
export type NewRecording = typeof recordings.$inferInsert;
export type Chunk = typeof chunks.$inferSelect;
export type NewChunk = typeof chunks.$inferInsert;
export type Transcript = typeof transcripts.$inferSelect;
export type NewTranscript = typeof transcripts.$inferInsert;
