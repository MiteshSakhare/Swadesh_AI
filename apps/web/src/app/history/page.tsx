"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AudioLines, Loader2, Mic, Clock, FileText, AlertCircle, ChevronDown, ChevronUp, Copy, Check } from "lucide-react";

const API_BASE = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:3000";

interface Recording {
  id: string;
  sessionId: string;
  title: string;
  status: string;
  totalChunks: number;
  ackedChunks: number;
  durationMs: number | null;
  createdAt: string;
  completedAt: string | null;
  transcript: {
    fullText: string;
    segments: Array<{ id: number; start: number; end: number; text: string; confidence: number }>;
    language: string;
    modelUsed: string;
    processingMs: number;
  } | null;
}

function formatDuration(ms: number | null): string {
  if (!ms) return "—";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString();
}

export default function HistoryPage() {
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/recordings`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json() as Recording[];
      setRecordings(data);
    } catch (e) {
      setError("Failed to load recordings. Is the server running?");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleCopy(sessionId: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(sessionId);
    setTimeout(() => setCopied(null), 2000);
  }

  const statusColors: Record<string, string> = {
    recording: "text-red-400 bg-red-900/30",
    processing: "text-indigo-400 bg-indigo-900/30",
    completed: "text-emerald-400 bg-emerald-900/30",
    failed: "text-red-400 bg-red-900/30",
  };

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100">
      <header className="border-b border-gray-800 bg-gray-900/60 backdrop-blur sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center">
              <AudioLines className="w-4 h-4 text-white" />
            </div>
            <span className="font-semibold">VoiceScribe</span>
          </div>
          <nav className="flex gap-1 ml-4">
            <Link href="/recorder" className="text-sm px-3 py-1.5 rounded-lg text-gray-400 hover:text-gray-200 hover:bg-gray-800 transition-colors flex items-center gap-1.5">
              <Mic className="w-3.5 h-3.5" /> Record
            </Link>
            <Link href="/history" className="text-sm px-3 py-1.5 rounded-lg text-gray-200 bg-gray-800 transition-colors flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" /> History
            </Link>
          </nav>
          <button onClick={load} className="ml-auto text-xs text-gray-500 hover:text-gray-300 transition-colors">
            Refresh
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold text-gray-100 mb-6">Recordings</h1>

        {loading && (
          <div className="flex items-center justify-center py-16 text-gray-500 gap-3">
            <Loader2 className="w-5 h-5 animate-spin" />
            Loading recordings…
          </div>
        )}

        {error && (
          <div className="flex items-center gap-3 text-red-300 bg-red-950/50 border border-red-900 rounded-xl p-4">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            {error}
          </div>
        )}

        {!loading && !error && recordings.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-gray-500 gap-4">
            <Mic className="w-12 h-12 text-gray-700" />
            <p className="text-lg">No recordings yet</p>
            <Link href="/recorder" className="text-sm text-indigo-400 hover:text-indigo-300 transition-colors">
              Start your first recording →
            </Link>
          </div>
        )}

        <div className="space-y-3">
          {recordings.map((rec) => (
            <div key={rec.sessionId} className="rounded-xl bg-gray-900 border border-gray-800 overflow-hidden">
              <button
                onClick={() => toggleExpand(rec.sessionId)}
                className="w-full flex items-center gap-4 p-4 hover:bg-gray-800/50 transition-colors text-left"
              >
                <div className="w-10 h-10 rounded-lg bg-indigo-900/40 border border-indigo-800/50 flex items-center justify-center flex-shrink-0">
                  <AudioLines className="w-5 h-5 text-indigo-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-200 truncate">{rec.title}</p>
                  <div className="flex items-center gap-3 mt-1">
                    <span className="text-xs text-gray-500 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDate(rec.createdAt)}
                    </span>
                    <span className="text-xs text-gray-600">·</span>
                    <span className="text-xs text-gray-500">{formatDuration(rec.durationMs)}</span>
                    <span className="text-xs text-gray-600">·</span>
                    <span className="text-xs text-gray-500">{rec.ackedChunks} chunks</span>
                  </div>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full capitalize ${statusColors[rec.status] ?? "text-gray-400 bg-gray-800"}`}>
                  {rec.status}
                </span>
                {expanded.has(rec.sessionId) ? (
                  <ChevronUp className="w-4 h-4 text-gray-500 flex-shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-gray-500 flex-shrink-0" />
                )}
              </button>

              {expanded.has(rec.sessionId) && (
                <div className="border-t border-gray-800 p-4">
                  {rec.status === "processing" && (
                    <div className="flex items-center gap-2 text-indigo-300 text-sm">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Transcribing…
                    </div>
                  )}
                  {rec.transcript ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex gap-3 text-xs text-gray-500">
                          <span>{rec.transcript.language.toUpperCase()}</span>
                          <span>·</span>
                          <span>{rec.transcript.modelUsed}</span>
                          <span>·</span>
                          <span>{(rec.transcript.processingMs / 1000).toFixed(1)}s processing</span>
                          <span>·</span>
                          <span>{rec.transcript.fullText.split(/\s+/).filter(Boolean).length} words</span>
                        </div>
                        <button
                          onClick={() => handleCopy(rec.sessionId, rec.transcript!.fullText)}
                          className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-400 transition-colors"
                        >
                          {copied === rec.sessionId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          Copy
                        </button>
                      </div>
                      <p className="text-sm text-gray-200 leading-relaxed whitespace-pre-wrap bg-gray-800/40 rounded-lg p-3">
                        {rec.transcript.fullText || <span className="italic text-gray-500">No speech detected</span>}
                      </p>
                    </div>
                  ) : rec.status === "completed" ? (
                    <p className="text-sm text-gray-500 italic">No transcript available</p>
                  ) : null}
                </div>
              )}
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
