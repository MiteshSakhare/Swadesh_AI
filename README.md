# 🎙️ VoiceScribe: Reliable Recording & Transcription Pipeline

A high-performance, resilient full-stack application for audio recording and AI-powered transcription. Built as a Turborepo monorepo using Next.js 15, Hono (Bun), and FastAPI (Whisper).

## 🚀 Quick Start

### Prerequisites
- **Node.js 20+** & **npm**
- **Python 3.10+** (for Whisper)
- **Docker** (for PostgreSQL)
- **Bun** (for the Hono API server)

### One-Command Setup & Start
Run the following in a **PowerShell** terminal:

```powershell
# 1. Install dependencies
npm install

# 2. Setup environment and start everything
.\dev.ps1
```

This script will:
- Spin up the **PostgreSQL** database via Docker.
- Open a new window for the **Whisper Transcriber** (Python).
- Start the **API Server** (Port 3000) and **Web App** (Port 3001) in your current window.

**URL**: [http://localhost:3001](http://localhost:3001)

---

## 🏗️ Architecture

- **Frontend**: Next.js 15 (React 19) with TailwindCSS 4. Uses **OPFS** (Origin Private File System) for durable client-side audio buffering.
- **Backend**: Hono server running on Bun. Orchestrates chunk uploads and database state.
- **AI Service**: FastAPI + `faster-whisper`. Provides near-real-time transcription.
- **Database**: PostgreSQL via Drizzle ORM.

---

## 📁 Project Structure

```text
project/
├── apps/
│   ├── web/           # Next.js Frontend (Port 3001)
│   ├── server/        # Hono API Server (Port 3000)
│   └── transcriber/   # Python Whisper Service (Port 8000)
├── packages/
│   ├── db/            # Database schema & Docker config
│   ├── env/           # Type-safe environment validation
│   └── config/        # Shared TS/Lint configurations
└── dev.ps1            # Unified dev entry point
```

---

## 🛠️ Reliability Features

- **OPFS-First**: Audio chunks are saved to the browser's persistent storage before uploading. If the network fails, it reconciles automatically.
- **Chunked Uploads**: 5-second chunks ensure data isn't lost during long recordings.
- **Auto-Healing**: The server tracks chunk integrity and requests missing pieces upon session completion.

---

## 🆘 Troubleshooting

### "Failed to create recording session"
Ensure the API server is running on port 3000. Check the `dev.ps1` output for any Bun/Hono errors.

### "Transcription Failed"
Check the separate **Transcriber** window. On first run, it will download the Whisper model (approx 150MB-1GB depending on configuration), which may take a few minutes.

### Database Errors
If you see connection errors, ensure Docker is running and run:
```bash
cd packages/db
docker-compose up -d
npm run db:push
```

---

## 📝 License
Built by VoiceScribe Team. MIT License.
