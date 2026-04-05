"use client";

import { useState, useRef, useEffect, cloneElement } from "react";
import { Mic, MicOff, Square, Pause, Play, RotateCcw, Copy, Check, Loader2, AlertCircle, AudioLines, CheckCircle2, Clock, Layers, Sparkles } from "lucide-react";
import { useRecorder, formatDuration, type TranscriptSegment } from "../../hooks/use-recorder";
import { LiveWaveform } from "../../components/ui/live-waveform";

export default function RecorderPage() {
  const recorder = useRecorder();
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<"transcript" | "segments" | "chunks">("transcript");
  const titleRef = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isRecording = recorder.status === "recording";
  const isPaused = recorder.status === "paused";
  const isProcessing = recorder.status === "processing" || recorder.status === "stopping";
  const isDone = recorder.status === "completed";
  const isIdle = recorder.status === "idle" || recorder.status === "requesting";
  const isError = recorder.status === "error";

  const uploadedCount = recorder.chunks.filter((c) => c.status === "uploaded").length;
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

  if (!mounted) return null;

  return (
    <div className="min-h-screen pb-20 animate-fade-in">
      {/* Premium Header */}
      <header className="glass-panel sticky top-0 z-50 py-4 mb-8">
        <div className="max-w-5xl mx-auto px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <AudioLines className="w-5 h-5 text-white" strokeWidth={2.5} />
            </div>
            <div>
              <h1 className="font-bold text-xl text-white tracking-tight leading-none mb-1">VoiceScribe</h1>
              <p className="text-[10px] text-gray-500 uppercase tracking-widest font-semibold">Pro Audio AI</p>
            </div>
          </div>
          <StatusBadge status={recorder.status} />
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 space-y-8">
        
        {/* Main Interface Block */}
        <div className="glass-card rounded-[2rem] p-4 sm:p-8 relative overflow-hidden">
          {/* Subtle Shimmer Background */}
          <div className="absolute inset-0 animate-shimmer pointer-events-none opacity-20" />

          {/* Waveform Card */}
          <div className="bg-black/40 rounded-3xl border border-white/5 p-8 mb-8">
            <div className="relative mb-6">
              <LiveWaveform
                analyserNode={recorder.analyserNode}
                isActive={isRecording}
                height={120}
                barCount={48}
                className="mx-auto"
              />
              {isRecording && (
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-32 h-32 bg-red-500/10 rounded-full recording-pulse -z-10" />
              )}
            </div>

            <div className="flex items-end justify-between">
              <div>
                <p className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mb-1 ml-1">Elapsed Time</p>
                <span className="font-mono text-5xl font-light text-white tracking-tighter tabular-nums drop-shadow-sm">
                  {formatDuration(recorder.elapsedMs)}
                </span>
              </div>
              {totalChunks > 0 && (
                <div className="flex items-center gap-4 text-[11px] font-medium text-gray-500 uppercase tracking-wider mb-2">
                   <div className="flex items-center gap-1.5">
                     <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                     {totalChunks} Chunks
                   </div>
                   <div className="flex items-center gap-1.5">
                     <span className={`w-1.5 h-1.5 rounded-full ${uploadedCount === totalChunks ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} />
                     {uploadedCount} Sync
                   </div>
                </div>
              )}
            </div>
          </div>

          {/* Controls & Inputs */}
          <div className="space-y-6">
            {isIdle && (
              <div className="animate-fade-in">
                <label className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mb-2 block ml-1">Recording Details</label>
                <input
                  ref={titleRef}
                  type="text"
                  placeholder="Give your recording a name..."
                  className="w-full h-14 px-6 rounded-2xl bg-white/5 border border-white/10 text-white placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all text-lg font-medium"
                />
              </div>
            )}

            {/* Error Message */}
            {isError && recorder.error && (
              <div className="bg-red-500/10 border border-red-500/20 text-red-300 px-6 py-4 rounded-2xl flex gap-3 text-sm animate-fade-in">
                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                <p>{recorder.error}</p>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex gap-4">
              {isIdle && (
                <button
                  onClick={handleStart}
                  className="flex-1 h-16 flex items-center justify-center gap-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-lg transition-all active:scale-95 shadow-xl shadow-indigo-600/20"
                >
                  <Mic className="w-6 h-6" />
                  Begin Session
                </button>
              )}

              {(isRecording || isPaused) && (
                <>
                  <button
                    onClick={isPaused ? recorder.resume : recorder.pause}
                    className="flex-1 h-16 flex items-center justify-center gap-3 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-bold text-lg transition-all"
                  >
                    {isPaused ? <Play className="w-6 h-6 fill-current" /> : <Pause className="w-6 h-6 fill-current" />}
                    {isPaused ? "Resume" : "Pause"}
                  </button>
                  <button
                    onClick={recorder.stop}
                    className="flex-[1.5] h-16 flex items-center justify-center gap-3 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-bold text-lg transition-all active:scale-95 shadow-xl shadow-red-600/20"
                  >
                    <Square className="w-6 h-6 fill-current" />
                    Finish & Transcribe
                  </button>
                </>
              )}

              {(isDone || isError) && (
                <button
                  onClick={recorder.reset}
                  className="flex-1 h-16 flex items-center justify-center gap-3 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-bold text-lg transition-all"
                >
                  <RotateCcw className="w-6 h-6" />
                  New Session
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Dynamic Transcription Area */}
        {(isDone || isProcessing) && (
          <div className="glass-card rounded-[2rem] overflow-hidden animate-fade-in shadow-2xl">
            <div className="px-8 py-6 border-b border-white/10 flex items-center justify-between">
              <div className="flex gap-6">
                {(["transcript", "segments"] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`text-xs uppercase tracking-widest font-black transition-all ${
                      activeTab === tab ? "text-indigo-400" : "text-gray-500 hover:text-gray-400"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {isDone && recorder.transcript && (
                <div className="flex items-center gap-4">
                  <div className="hidden sm:flex items-center gap-3 text-[10px] text-gray-500 font-bold uppercase tracking-wider">
                    <span className="flex items-center gap-1"><Sparkles className="w-3 h-3" /> {recorder.transcript.modelUsed}</span>
                    <span className="w-1 h-1 rounded-full bg-gray-700" />
                    <span>{recorder.transcript.language}</span>
                  </div>
                  <button
                    onClick={handleCopy}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white text-xs font-bold transition-all border border-white/5"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    {copied ? "COPIED" : "COPY TRANSCRIPT"}
                  </button>
                </div>
              )}
            </div>

            <div className="p-8">
              {isProcessing && (
                <div className="flex flex-col items-center justify-center py-20 gap-6">
                  <div className="relative">
                    <div className="w-20 h-20 rounded-full border-4 border-indigo-500/20" />
                    <Loader2 className="w-10 h-10 animate-spin text-indigo-500 absolute inset-0 m-auto" />
                  </div>
                  <div className="text-center">
                    <h3 className="text-xl font-bold text-white mb-2">Analyzing Audio Chunks</h3>
                    <p className="text-sm text-gray-500 max-w-[280px] mx-auto">
                      Our AI is processing {totalChunks} chunks. 
                      <span className="block mt-2 text-indigo-400/60 text-[10px] animate-pulse">
                        First run? High-accuracy model (1.5GB) may be initializing.
                      </span>
                    </p>
                  </div>
                </div>
              )}

              {isDone && recorder.transcript && (
                <div className="animate-fade-in">
                  {activeTab === "transcript" && (
                    <div className="max-w-2xl mx-auto">
                      {recorder.transcript.fullText ? (
                        <p className="text-gray-200 leading-[1.8] text-lg font-medium selection:bg-indigo-500/30 selection:text-indigo-200">
                          {recorder.transcript.fullText}
                        </p>
                      ) : (
                        <div className="py-20 text-center">
                          <MicOff className="w-12 h-12 text-gray-800 mx-auto mb-4" />
                          <p className="text-gray-500 font-medium italic">No speech detected in this recording.</p>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === "segments" && (
                    <div className="space-y-4 max-w-2xl mx-auto">
                      {recorder.transcript.segments.map((seg: TranscriptSegment) => (
                        <div key={seg.id} className="group p-5 rounded-2xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.05] transition-all flex gap-6 items-start">
                          <span className="text-[10px] font-black text-gray-600 pt-1 mono whitespace-nowrap">{formatTime(seg.start)}</span>
                          <p className="text-gray-300 font-medium leading-relaxed flex-1">{seg.text}</p>
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-md border border-white/5 ${getConfidenceColor(seg.confidence)}`}>
                            {Math.round(seg.confidence * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Stats Grid */}
        {isDone && recorder.transcript && (
          <div className="grid grid-cols-3 gap-6 animate-fade-in mt-12 pb-12">
            <StatCard icon={<Clock />} label="Duration" value={formatDuration(recorder.elapsedMs)} />
            <StatCard icon={<Layers />} label="Sync" value={`${uploadedCount}/${totalChunks}`} />
            <StatCard icon={<CheckCircle2 />} label="Confidence" value={`${Math.round(recorder.transcript.segments.reduce((acc, s) => acc + s.confidence, 0) / (recorder.transcript.segments.length || 1) * 100)}%`} />
          </div>
        )}
      </main>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string; orb: string }> = {
    idle: { label: "Idle", cls: "bg-white/5 text-gray-500", orb: "bg-gray-700" },
    requesting: { label: "Mic Req…", cls: "bg-white/5 text-gray-500", orb: "bg-amber-500 animate-pulse" },
    recording: { label: "Recording", cls: "bg-red-500/10 text-red-500 border-red-500/20", orb: "bg-red-500 animate-ping" },
    paused: { label: "Paused", cls: "bg-amber-500/10 text-amber-500 border-amber-500/20", orb: "bg-amber-500" },
    stopping: { label: "Finishing", cls: "bg-white/5 text-gray-400", orb: "bg-indigo-500 animate-pulse" },
    processing: { label: "Transcribing", cls: "bg-indigo-500/10 text-indigo-400 border-indigo-500/20 animate-pulse", orb: "bg-indigo-500" },
    completed: { label: "Captured", cls: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20", orb: "bg-emerald-500" },
    error: { label: "Error", cls: "bg-red-500/10 text-red-500 border-red-500/20", orb: "bg-red-500" },
  };
  const { label, cls, orb } = map[status] ?? { label: status, cls: "bg-white/5 text-gray-400", orb: "bg-gray-700" };
  return (
    <div className={`flex items-center gap-2.5 px-4 py-2 rounded-xl border border-transparent font-black tracking-widest text-[9px] uppercase transition-all ${cls}`}>
      <div className={`w-1.5 h-1.5 rounded-full ${orb}`} />
      {label}
    </div>
  );
}

function StatCard({ icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <div className="glass-card rounded-[1.5rem] p-6 group hover:border-white/20 transition-all">
      <div className="flex items-center gap-2 text-gray-500 mb-3 group-hover:text-indigo-400 transition-all">
        {cloneElement(icon, { size: 14, strokeWidth: 3 })}
        <span className="text-[10px] font-black uppercase tracking-widest">{label}</span>
      </div>
      <p className="text-2xl font-bold text-white tabular-nums tracking-tighter">{value}</p>
    </div>
  );
}
