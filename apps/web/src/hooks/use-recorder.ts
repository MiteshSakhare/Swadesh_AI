"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const API_BASE = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:3000";
const CHUNK_INTERVAL_MS = 5_000; // 5-second chunks

export type RecorderStatus =
  | "idle"
  | "requesting"
  | "recording"
  | "paused"
  | "stopping"
  | "processing"
  | "completed"
  | "error";

export interface ChunkStatus {
  chunkIndex: number;
  status: "pending" | "uploading" | "uploaded" | "failed";
  retries: number;
}

export interface RecorderState {
  status: RecorderStatus;
  sessionId: string | null;
  elapsedMs: number;
  chunks: ChunkStatus[];
  error: string | null;
  audioLevel: number;
  transcript: TranscriptResult | null;
  isPollingTranscript: boolean;
}

export interface TranscriptSegment {
  id: number;
  start: number;
  end: number;
  text: string;
  confidence: number;
}

export interface TranscriptResult {
  fullText: string;
  segments: TranscriptSegment[];
  language: string;
  modelUsed: string;
  processingMs: number;
}

interface UseRecorderReturn extends RecorderState {
  start: (title?: string) => Promise<void>;
  stop: () => Promise<void>;
  pause: () => void;
  resume: () => void;
  reset: () => void;
  analyserNode: AnalyserNode | null;
}

export function useRecorder(): UseRecorderReturn {
  const [state, setState] = useState<RecorderState>({
    status: "idle",
    sessionId: null,
    elapsedMs: 0,
    chunks: [],
    error: null,
    audioLevel: 0,
    transcript: null,
    isPollingTranscript: false,
  });

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const chunkIndexRef = useRef(0);
  const startTimeRef = useRef<number>(0);
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const opfsRootRef = useRef<FileSystemDirectoryHandle | null>(null);

  // ── OPFS helpers ────────────────────────────────────────────────────────────
  async function getOpfsRoot(): Promise<FileSystemDirectoryHandle> {
    if (!opfsRootRef.current) {
      opfsRootRef.current = await navigator.storage.getDirectory();
    }
    return opfsRootRef.current;
  }

  async function saveChunkToOpfs(sessionId: string, chunkIndex: number, blob: Blob): Promise<void> {
    try {
      const root = await getOpfsRoot();
      const sessionDir = await root.getDirectoryHandle(sessionId, { create: true });
      const fileHandle = await sessionDir.getFileHandle(`chunk-${chunkIndex}.webm`, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
    } catch (err) {
      console.error("OPFS write failed:", err);
    }
  }

  async function readChunkFromOpfs(sessionId: string, chunkIndex: number): Promise<Blob | null> {
    try {
      const root = await getOpfsRoot();
      const sessionDir = await root.getDirectoryHandle(sessionId);
      const fileHandle = await sessionDir.getFileHandle(`chunk-${chunkIndex}.webm`);
      return await fileHandle.getFile();
    } catch {
      return null;
    }
  }

  async function clearOpfsSession(sessionId: string): Promise<void> {
    try {
      const root = await getOpfsRoot();
      await root.removeEntry(sessionId, { recursive: true });
    } catch {
      // ignore
    }
  }

  // ── Upload a single chunk (with retry + OPFS fallback) ───────────────────
  const uploadChunk = useCallback(
    async (sessionId: string, chunkIndex: number, blob: Blob, retries = 3): Promise<boolean> => {
      // Persist to OPFS first (durable buffer)
      await saveChunkToOpfs(sessionId, chunkIndex, blob);

      setState((prev) => ({
        ...prev,
        chunks: prev.chunks.map((c) =>
          c.chunkIndex === chunkIndex ? { ...c, status: "uploading" } : c
        ),
      }));

      for (let attempt = 0; attempt < retries; attempt++) {
        try {
          const form = new FormData();
          form.append("file", blob, `chunk-${chunkIndex}.webm`);
          form.append("sessionId", sessionId);
          form.append("chunkIndex", String(chunkIndex));

          const res = await fetch(`${API_BASE}/api/chunks/upload`, {
            method: "POST",
            body: form,
            signal: AbortSignal.timeout(30_000),
          });

          if (res.ok) {
            setState((prev) => ({
              ...prev,
              chunks: prev.chunks.map((c) =>
                c.chunkIndex === chunkIndex ? { ...c, status: "uploaded" } : c
              ),
            }));
            return true;
          }
        } catch (err) {
          console.warn(`Chunk ${chunkIndex} upload attempt ${attempt + 1} failed:`, err);
          if (attempt < retries - 1) {
            await new Promise((r) => setTimeout(r, 1_000 * (attempt + 1)));
          }
        }
      }

      setState((prev) => ({
        ...prev,
        chunks: prev.chunks.map((c) =>
          c.chunkIndex === chunkIndex
            ? { ...c, status: "failed", retries: c.retries + 1 }
            : c
        ),
      }));
      return false;
    },
    []
  );

  // ── Reconcile: re-upload any failed chunks from OPFS ─────────────────────
  const reconcile = useCallback(
    async (sessionId: string) => {
      try {
        const res = await fetch(`${API_BASE}/api/reconcile/${sessionId}`);
        if (!res.ok) return;
        const data = await res.json() as { missing: number[] };
        if (data.missing.length === 0) return;

        console.log(`Reconciling ${data.missing.length} missing chunks from OPFS…`);
        const missingChunks: Array<{ chunkIndex: number; data: string }> = [];

        for (const idx of data.missing) {
          const blob = await readChunkFromOpfs(sessionId, idx);
          if (blob) {
            const b64 = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => {
                const dataUrl = reader.result as string;
                resolve(dataUrl.split(",")[1]);
              };
              reader.readAsDataURL(blob);
            });
            missingChunks.push({ chunkIndex: idx, data: b64 });
          }
        }

        if (missingChunks.length > 0) {
          await fetch(`${API_BASE}/api/reconcile`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId, missingChunks }),
          });
        }
      } catch (err) {
        console.error("Reconciliation failed:", err);
      }
    },
    []
  );

  // ── Audio level animation ─────────────────────────────────────────────────
  const startAudioLevelTracking = useCallback((stream: MediaStream) => {
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.8;
    const source = ctx.createMediaStreamSource(stream);
    source.connect(analyser);
    audioCtxRef.current = ctx;
    analyserRef.current = analyser;

    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteFrequencyData(dataArray);
      const avg = dataArray.reduce((sum, v) => sum + v, 0) / dataArray.length;
      setState((prev) => ({ ...prev, audioLevel: avg / 255 }));
      animFrameRef.current = requestAnimationFrame(tick);
    };
    animFrameRef.current = requestAnimationFrame(tick);
  }, []);

  const cleanupAudio = useCallback(async () => {
    // 1. Stop animation frame immediately
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    animFrameRef.current = null;

    // 2. Stop stream tracks
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;

    // 3. Close AudioContext safely
    const ctx = audioCtxRef.current;
    if (ctx) {
      audioCtxRef.current = null; // Clear ref BEFORE closing to prevent races
      if (ctx.state !== "closed") {
        try {
          await ctx.close().catch(() => {});
        } catch (e) {
          console.warn("AudioContext close failed (already closed?):", e);
        }
      }
    }
    analyserRef.current = null;
  }, []);

  // ── Start recording ──────────────────────────────────────────────────────
  const start = useCallback(
    async (title?: string) => {
      setState((prev) => ({ ...prev, status: "requesting", error: null }));

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            sampleRate: 44100,
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
          },
        });
      } catch (err) {
        setState((prev) => ({
          ...prev,
          status: "error",
          error: "Microphone access denied. Please allow microphone and try again.",
        }));
        return;
      }

      // Start session on server
      let sessionId: string;
      try {
        const res = await fetch(`${API_BASE}/api/recordings/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: title ?? `Recording ${new Date().toLocaleTimeString()}` }),
        });
        const data = await res.json() as { sessionId: string };
        sessionId = data.sessionId;
      } catch (err) {
        stream.getTracks().forEach((t) => t.stop());
        setState((prev) => ({
          ...prev,
          status: "error",
          error: "Failed to create recording session. Is the server running?",
        }));
        return;
      }

      sessionIdRef.current = sessionId;
      streamRef.current = stream;
      chunkIndexRef.current = 0;
      startTimeRef.current = Date.now();

      startAudioLevelTracking(stream);

      // Detect best supported MIME type
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg"].find((m) =>
        MediaRecorder.isTypeSupported(m)
      ) ?? "";

      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = async (e) => {
        if (e.data.size === 0) return;
        const idx = chunkIndexRef.current++;
        setState((prev) => ({
          ...prev,
          chunks: [...prev.chunks, { chunkIndex: idx, status: "pending", retries: 0 }],
        }));
        await uploadChunk(sessionId, idx, e.data);
      };

      recorder.onerror = (e) => {
        console.error("MediaRecorder error:", e);
        setState((prev) => ({
          ...prev,
          status: "error",
          error: "Recording failed unexpectedly.",
        }));
      };

      recorder.start(CHUNK_INTERVAL_MS);

      // Elapsed timer
      elapsedTimerRef.current = setInterval(() => {
        setState((prev) => ({ ...prev, elapsedMs: Date.now() - startTimeRef.current }));
      }, 250);

      setState((prev) => ({ ...prev, status: "recording", sessionId, chunks: [] }));
    },
    [startAudioLevelTracking, uploadChunk]
  );

  // ── Stop recording ────────────────────────────────────────────────────────
  const stop = useCallback(async () => {
    const recorder = mediaRecorderRef.current;
    const sessionId = sessionIdRef.current;
    if (!recorder || !sessionId) return;

    setState((prev) => ({ ...prev, status: "stopping" }));

    if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
    const durationMs = Date.now() - startTimeRef.current;

    // Request final chunk
    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      recorder.stop();
    });

    await cleanupAudio();

    // Reconcile before stopping
    await reconcile(sessionId);

    // Notify server to start transcription
    await fetch(`${API_BASE}/api/recordings/${sessionId}/stop`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ durationMs }),
    });

    setState((prev) => ({
      ...prev,
      status: "processing",
      audioLevel: 0,
      isPollingTranscript: true,
    }));

    // Poll for transcript
    pollingTimerRef.current = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/api/recordings/${sessionId}/transcript`);
        const data = await res.json() as {
          status: string;
          transcript: {
            fullText: string;
            segments: TranscriptSegment[];
            language: string;
            modelUsed: string;
            processingMs: number;
          } | null;
        };

        if (data.status === "completed" && data.transcript) {
          clearInterval(pollingTimerRef.current!);
          setState((prev) => ({
            ...prev,
            status: "completed",
            isPollingTranscript: false,
            transcript: {
              fullText: data.transcript!.fullText,
              segments: data.transcript!.segments,
              language: data.transcript!.language,
              modelUsed: data.transcript!.modelUsed,
              processingMs: data.transcript!.processingMs,
            },
          }));
          // Clean up OPFS after successful transcription
          await clearOpfsSession(sessionId);
        } else if (data.status === "failed") {
          clearInterval(pollingTimerRef.current!);
          setState((prev) => ({
            ...prev,
            status: "error",
            isPollingTranscript: false,
            error: "Transcription failed. Check that the Python transcriber is running.",
          }));
        }
      } catch {
        // keep polling
      }
    }, 2_000);
  }, [reconcile]);

  // ── Pause / resume ────────────────────────────────────────────────────────
  const pause = useCallback(() => {
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.pause();
      setState((prev) => ({ ...prev, status: "paused" }));
    }
  }, []);

  const resume = useCallback(() => {
    if (mediaRecorderRef.current?.state === "paused") {
      mediaRecorderRef.current.resume();
      setState((prev) => ({ ...prev, status: "recording" }));
    }
  }, []);

  // ── Reset ─────────────────────────────────────────────────────────────────
  const reset = useCallback(() => {
    if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
    if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
    
    mediaRecorderRef.current?.stop();
    cleanupAudio();
    sessionIdRef.current = null;
    chunkIndexRef.current = 0;
    setState({
      status: "idle",
      sessionId: null,
      elapsedMs: 0,
      chunks: [],
      error: null,
      audioLevel: 0,
      transcript: null,
      isPollingTranscript: false,
    });
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
      if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, []);

  return {
    ...state,
    start,
    stop,
    pause,
    resume,
    reset,
    analyserNode: analyserRef.current,
  };
}

// ── Format helpers ──────────────────────────────────────────────────────────
export function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
