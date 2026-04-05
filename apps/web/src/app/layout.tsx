import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VoiceScribe — Reliable Recording & Transcription",
  description: "Record audio with durable OPFS chunking and AI-powered Whisper transcription",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body 
        className="font-sans antialiased bg-gray-950 text-gray-100"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
