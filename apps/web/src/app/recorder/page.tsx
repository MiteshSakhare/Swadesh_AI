"use client";

import { useState, useRef } from "react";
import { Mic, MicOff, Square, Pause, Play, RotateCcw, Copy, Check, Loader2, AlertCircle, AudioLines, CheckCircle2, Clock, Layers } from "lucide-react";
import { useRecorder, formatDuration, type TranscriptSegment } from "../../hooks/use-recorder";
import { LiveWaveform } from "../../components/ui/live-waveform";

export default function RecorderPage() {
  const recorder = useRecorder();
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<"transcript" | "segments" | "chunks">("transcript");
  const titleRef = useRef<HTMLInputElement>(null);

  const isRecording = recorder.status === "recording";
  const isPaused = recorder.status === "paused";
  const isProcessing = recorder.status === "processing" || recorder.status === "stopping";
  const isDone = recorder.status === "completed";
  const isIdle = recorder.status === "idle" || recorder.status === "requesting";
  const isError = recorder.status === "error";

  const uploadedCount = recorder.chunks.filter((c) => c.status === "uploaded").length;
  const failedCount = recorder.chunks.filter((c) => c.status === "failed").length;
  const totalChunks = recorder.chunks.length;

  async function handleStart() {
    const title = titleRef.current?.value || undefined;
    await recorder.start(title);
  }

  async function handleCopy() {
    if (!recorder.transcript?.fullText) return;
    await navigator.clipboard.writeText(recorder.transcript.fullText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function formatTime(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function getConfidenceColor(conf: number): string {
    if (conf >= 0.8) return "text-emerald-400";
    if (conf >= 0.6) return "text-amber-400";
    return "text-red-400";
  }

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100">
      {/* Header */}
      <header className="border-b border-gray-800 bg-gray-900/60 backdrop-blur sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center">
              <AudioLines className="w-4 h-4 text-white" />
            </div>
            <span className="font-semibold text-gray-100 tracking-tight">VoiceScribe</span>
          </div>
          <div className="flex-1" />
          <StatusBadge status={recorder.status} />
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8 space-y-6">

        {/* Recorder card */}
        <div className="rounded-2xl bg-gray-900 border border-gray-800 overflow-hidden">
          {/* Waveform area */}
          <div className="px-6 pt-6 pb-4">
            <div className="rounded-xl bg-gray-950/60 border border-gray-800 p-4 flex flex-col gap-3">
              <LiveWaveform
                analyserNode={recorder.analyserNode}
                isActive={isRecording}
                height={72}
                barCount={52}
                color="#6366f1"
              />
              {/* Timer */}
              <div className="flex items-center justify-between text-sm">
                <span className="font-mono text-2xl font-semibold text-gray-100 tabular-nums">
                  {formatDuration(recorder.elapsedMs)}
                </span>
                {totalChunks > 0 && (
                  <div className="flex items-center gap-2 text-gray-500 text-xs">
                    <Layers className="w-3.5 h-3.5" />
                    <span>
                      {uploadedCount}/{totalChunks} chunks
                      {failedCount > 0 && (
                        <span className="text-red-400 ml-1">({failedCount} failed)</span>
                      )}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Title input */}
          {isIdle && (
            <div className="px-6 pb-4">
              <input
                ref={titleRef}
                type="text"
                placeholder="Recording title (optional)"
                className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-sm text-gray-100 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              />
            </div>
          )}

          {/* Error */}
          {isError && recorder.error && (
            <div className="mx-6 mb-4 rounded-lg bg-red-950/50 border border-red-900 px-4 py-3 flex gap-2 text-sm text-red-300">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>{recorder.error}</span>
            </div>
          )}

          {/* Processing */}
          {isProcessing && (
            <div className="mx-6 mb-4 rounded-lg bg-indigo-950/40 border border-indigo-900/60 px-4 py-3 flex items-center gap-3 text-sm text-indigo-300">
              <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />
              <div>
                <p className="font-medium">Transcribing audio…</p>
                <p className="text-xs text-indigo-400/70 mt-0.5">
                  Whisper is processing your recording. This may take a moment.
                </p>
              </div>
            </div>
          )}

          {/* Controls */}
          <div className="px-6 pb-6 flex items-center gap-3">
            {isIdle && (
              <button
                onClick={handleStart}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium transition-colors"
              >
                <Mic className="w-5 h-5" />
                Start Recording
              </button>
            )}

            {(isRecording || isPaused) && (
              <>
                <button
                  onClick={isPaused ? recorder.resume : recorder.pause}
                  className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium transition-colors"
                >
                  {isPaused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
                  {isPaused ? "Resume" : "Pause"}
                </button>
                <button
                  onClick={recorder.stop}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-medium transition-colors"
                >
                  <Square className="w-5 h-5 fill-current" />
                  Stop & Transcribe
                </button>
              </>
            )}

            {(isDone || isError) && (
              <button
                onClick={recorder.reset}
                className="flex items-center gap-2 px-4 py-3 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-300 font-medium transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                New Recording
              </button>
            )}

            {recorder.status === "requesting" && (
              <div className="flex-1 flex items-center justify-center gap-2 text-gray-400 text-sm py-3">
                <Loader2 className="w-4 h-4 animate-spin" />
                Requesting microphone…
              </div>
            )}
          </div>
        </div>

        {/* Chunk pipeline visualizer */}
        {totalChunks > 0 && (
          <div className="rounded-xl bg-gray-900 border border-gray-800 p-4">
            <div className="flex items-center gap-2 mb-3">
              <Layers className="w-4 h-4 text-gray-400" />
              <span className="text-sm font-medium text-gray-300">OPFS → Bucket Pipeline</span>
              <span className="ml-auto text-xs text-gray-500">
                {uploadedCount}/{totalChunks} acked
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {recorder.chunks.map((chunk) => (
                <div
                  key={chunk.chunkIndex}
                  title={`Chunk ${chunk.chunkIndex}: ${chunk.status}`}
                  className={`w-7 h-7 rounded-md text-xs font-mono flex items-center justify-center transition-all ${
                    chunk.status === "uploaded"
                      ? "bg-emerald-900/60 text-emerald-400 border border-emerald-800"
                      : chunk.status === "uploading"
                      ? "bg-indigo-900/60 text-indigo-400 border border-indigo-800 animate-pulse"
                      : chunk.status === "failed"
                      ? "bg-red-900/60 text-red-400 border border-red-800"
                      : "bg-gray-800 text-gray-500 border border-gray-700"
                  }`}
                >
                  {chunk.chunkIndex}
                </div>
              ))}
            </div>
            <div className="flex gap-4 mt-3 text-xs text-gray-500">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-gray-700 inline-block" /> Pending
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-indigo-700 inline-block" /> Uploading
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-emerald-700 inline-block" /> Acked
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-red-700 inline-block" /> Failed
              </span>
            </div>
          </div>
        )}

        {/* Transcript card */}
        {(isDone || isProcessing) && (
          <div className="rounded-2xl bg-gray-900 border border-gray-800 overflow-hidden">
            {/* Tabs */}
            <div className="border-b border-gray-800 flex">
              {(["transcript", "segments", "chunks"] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-5 py-3 text-sm font-medium capitalize transition-colors ${
                    activeTab === tab
                      ? "text-indigo-400 border-b-2 border-indigo-500"
                      : "text-gray-500 hover:text-gray-300"
                  }`}
                >
                  {tab}
                </button>
              ))}

              {isDone && recorder.transcript && (
                <div className="ml-auto flex items-center px-4 gap-3">
                  <span className="text-xs text-gray-500">
                    {recorder.transcript.language.toUpperCase()} · {recorder.transcript.modelUsed} · {(recorder.transcript.processingMs / 1000).toFixed(1)}s
                  </span>
                  <button
                    onClick={handleCopy}
                    className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 transition-colors"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              )}
            </div>

            <div className="p-6">
              {isProcessing && (
                <div className="flex flex-col items-center justify-center py-12 gap-4 text-gray-500">
                  <div className="relative">
                    <div className="w-16 h-16 rounded-full border-2 border-indigo-800" />
                    <Loader2 className="w-8 h-8 animate-spin text-indigo-500 absolute inset-0 m-auto" />
                  </div>
                  <div className="text-center">
                    <p className="text-gray-300 font-medium">Processing transcript…</p>
                    <p className="text-sm mt-1">Whisper is analyzing {totalChunks} audio chunks</p>
                  </div>
                </div>
              )}

              {isDone && recorder.transcript && (
                <>
                  {activeTab === "transcript" && (
                    <div className="prose prose-invert prose-sm max-w-none">
                      {recorder.transcript.fullText ? (
                        <p className="text-gray-200 leading-relaxed whitespace-pre-wrap text-base">
                          {recorder.transcript.fullText}
                        </p>
                      ) : (
                        <p className="text-gray-500 italic">No speech detected in this recording.</p>
                      )}
                    </div>
                  )}

                  {activeTab === "segments" && (
                    <div className="space-y-2">
                      {recorder.transcript.segments.length === 0 ? (
                        <p className="text-gray-500 italic text-sm">No segments detected.</p>
                      ) : (
                        recorder.transcript.segments.map((seg: TranscriptSegment) => (
                          <div
                            key={seg.id}
                            className="flex gap-3 p-3 rounded-lg bg-gray-800/60 hover:bg-gray-800 transition-colors"
                          >
                            <div className="flex flex-col items-end gap-1 min-w-[80px]">
                              <span className="text-xs text-gray-500 font-mono">
                                {formatTime(seg.start)}
                              </span>
                              <span className="text-xs text-gray-600 font-mono">
                                {formatTime(seg.end)}
                              </span>
                            </div>
                            <div className="flex-1">
                              <p className="text-sm text-gray-200">{seg.text}</p>
                            </div>
                            <span
                              className={`text-xs font-mono mt-0.5 ${getConfidenceColor(seg.confidence)}`}
                            >
                              {Math.round(seg.confidence * 100)}%
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {activeTab === "chunks" && (
                    <div className="space-y-2">
                      {recorder.chunks.map((c) => (
                        <div
                          key={c.chunkIndex}
                          className="flex items-center gap-3 text-sm px-3 py-2 rounded-lg bg-gray-800/60"
                        >
                          <span className="text-gray-500 font-mono w-8">#{c.chunkIndex}</span>
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                              c.status === "uploaded"
                                ? "bg-emerald-900/60 text-emerald-400"
                                : c.status === "failed"
                                ? "bg-red-900/60 text-red-400"
                                : "bg-gray-700 text-gray-400"
                            }`}
                          >
                            {c.status}
                          </span>
                          {c.retries > 0 && (
                            <span className="text-xs text-amber-500">{c.retries} retries</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* Stats bar when done */}
        {isDone && recorder.transcript && (
          <div className="grid grid-cols-3 gap-3">
            <StatCard
              icon={<Clock className="w-4 h-4" />}
              label="Duration"
              value={formatDuration(recorder.elapsedMs)}
            />
            <StatCard
              icon={<Layers className="w-4 h-4" />}
              label="Chunks"
              value={`${uploadedCount}/${totalChunks}`}
            />
            <StatCard
              icon={<CheckCircle2 className="w-4 h-4" />}
              label="Words"
              value={String(recorder.transcript.fullText.split(/\s+/).filter(Boolean).length)}
            />
          </div>
        )}
      </main>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    idle: { label: "Idle", cls: "bg-gray-800 text-gray-400" },
    requesting: { label: "Requesting mic…", cls: "bg-gray-800 text-gray-400 animate-pulse" },
    recording: { label: "● Recording", cls: "bg-red-900/50 text-red-400" },
    paused: { label: "⏸ Paused", cls: "bg-amber-900/50 text-amber-400" },
    stopping: { label: "Stopping…", cls: "bg-gray-800 text-gray-400" },
    processing: { label: "Transcribing…", cls: "bg-indigo-900/50 text-indigo-400 animate-pulse" },
    completed: { label: "✓ Done", cls: "bg-emerald-900/50 text-emerald-400" },
    error: { label: "Error", cls: "bg-red-900/50 text-red-400" },
  };
  const { label, cls } = map[status] ?? { label: status, cls: "bg-gray-800 text-gray-400" };
  return (
    <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${cls}`}>{label}</span>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl bg-gray-900 border border-gray-800 p-4">
      <div className="flex items-center gap-2 text-gray-500 text-xs mb-2">
        {icon}
        {label}
      </div>
      <p className="text-xl font-semibold text-gray-100 tabular-nums">{value}</p>
    </div>
  );
}
