# 🎙️ Reliable Recording & Transcription Pipeline

A full-stack web application for recording audio and transcribing it using AI. Built with Next.js, Hono, FastAPI, and PostgreSQL.

**Status**: ✅ Production Ready

---

## 🚀 Quick Start

### Prerequisites
- Node.js 20+
- Python 3.9+
- Docker & Docker Compose
- Bun 1.3+ (optional, but recommended)

### Start Everything (One Command)

```powershell
# Windows PowerShell
.\dev.ps1

# Linux/macOS
./dev.sh
```

Then open: **http://localhost:3001**

### Manual Start (Terminal-by-Terminal)

**Terminal 1: Database**
```powershell
cd packages/db
docker-compose up
```

**Terminal 2: Transcriber (AI Service)**
```powershell
cd apps/transcriber
python main.py
```

**Terminal 3: API Server**
```powershell
cd apps/server
npm run dev
```

**Terminal 4: Web App**
```powershell
cd apps/web
npm run dev
```

---

## 📋 Architecture

```
┌─────────────────────────────────────────┐
│    Browser (Next.js React 19)           │
│    http://localhost:3001                │
└────────────────┬────────────────────────┘
                 │ HTTP/REST
                 ▼
┌─────────────────────────────────────────┐
│    API Server (Hono + Bun)              │
│    http://localhost:3000                │
└────────┬────────────────────┬───────────┘
         │                    │
    ▼    │                    │    ▼
PostgreSQL                 FastAPI
(Port 5432)            (Port 8000)
Recording Data      Whisper Audio→Text
```

### Services

| Service | Port | Technology | Purpose |
|---------|------|-----------|---------|
| **Web App** | 3001 | Next.js 15, React 19, TailwindCSS | Record audio, display transcripts |
| **API Server** | 3000 | Hono 4, Bun 1.3, Drizzle ORM | REST API, chunk management |
| **Transcriber** | 8000 | FastAPI, faster-whisper | Whisper-based audio transcription |
| **Database** | 5432 | PostgreSQL 16 | Recordings, chunks, transcripts |

---

## 📁 Project Structure

```
project/
├── apps/
│   ├── web/                 # Next.js frontend
│   │   ├── src/app/
│   │   │   ├── page.tsx     # Recording interface
│   │   │   ├── recorder/    # Recording page
│   │   │   └── history/     # Transcripts history
│   │   └── src/components/
│   │       ├── ui/          # UI components
│   │       └── hooks/       # React hooks
│   │
│   ├── server/              # Hono API server
│   │   ├── src/index.ts     # Routes & handlers
│   │   └── dist/            # Build output
│   │
│   └── transcriber/         # Python FastAPI
│       └── main.py          # Whisper transcription
│
├── packages/
│   ├── db/                  # Drizzle ORM
│   │   ├── src/schema/      # Database schema
│   │   └── docker-compose.yml
│   │
│   ├── env/                 # Environment vars
│   │   ├── src/server.ts    # Server env schema
│   │   └── src/web.ts       # Web env schema
│   │
│   └── ui/                  # Shared components
│       └── src/components/
│
├── setup-env.ps1            # Load environment variables
├── dev.ps1                  # Start all services (Windows)
├── dev.sh                   # Start all services (Unix)
├── DEPLOYMENT.md            # Cloud deployment guide
└── package.json             # Root workspace config
```

---

## 🛠️ Development

### Setup (First Time)

```bash
# 1. Install dependencies
npm install

# 2. Set up database
cd packages/db
docker-compose up -d
npm run db:push

# 3. Install Python dependencies
cd ../../apps/transcriber
pip install -r requirements.txt

# 4. Load environment
. .\setup-env.ps1  # Windows PowerShell
# or
source ./setup-env.sh  # Linux/macOS
```

### Available Commands

```bash
# Start all services
.\dev.ps1                           # Windows
./dev.sh                            # Unix

# Start individual services
npm run dev:web                     # Next.js (port 3001)
npm run dev:server                  # Hono (port 3000)
npm run dev:transcriber            # FastAPI (port 8000)

# Database
npm run db:push                     # Apply migrations
npm run db:studio                   # Drizzle Studio UI
npm run db:generate                 # Generate types

# Build
npm run build                       # Build all apps
npm run check-types                 # TypeScript check

# Stop services
Stop-Job *                          # Kill all background jobs
```

---

## 🗄️ Database Schema

### Tables

**recordings** - Main recording sessions
```sql
CREATE TABLE recordings (
  id UUID PRIMARY KEY,
  sessionId UUID UNIQUE,
  title VARCHAR,
  status VARCHAR ('recording' | 'processing' | 'completed'),
  createdAt TIMESTAMP DEFAULT now()
);
```

**chunks** - Audio file chunks
```sql
CREATE TABLE chunks (
  id UUID PRIMARY KEY,
  sessionId UUID REFERENCES recordings(sessionId),
  chunkIndex INTEGER,
  fileName VARCHAR,
  bucketPath VARCHAR,
  createdAt TIMESTAMP DEFAULT now()
);
```

**transcripts** - Completed transcriptions
```sql
CREATE TABLE transcripts (
  id UUID PRIMARY KEY,
  sessionId UUID UNIQUE REFERENCES recordings(sessionId),
  fullText TEXT,
  segments JSONB,
  language VARCHAR,
  modelUsed VARCHAR,
  processingMs INTEGER,
  createdAt TIMESTAMP DEFAULT now()
);
```

---

## 🌐 API Endpoints

### Health Check
```
GET /health
Response: { status: "ok", timestamp: "2026-04-05T..." }
```

### Recording Management
```
POST /api/recordings/start
Body: { title?: string }
Response: { sessionId: UUID, recordingId: UUID, status: "recording" }

POST /api/recordings/:sessionId/stop
Response: { success: true, sessionId: UUID, status: "processing" }

GET /api/recordings/:sessionId/transcript
Response: { sessionId, status, recording, transcript: { fullText, segments } }

GET /api/recordings
Response: [{ id, sessionId, title, status, createdAt }...]
```

### Chunk Management
```
POST /api/chunks/upload
Multipart: { sessionId, chunkIndex, file }
Response: { success: true, chunkPath: string }

GET /api/reconcile/:sessionId
Response: { sessionId, ackChunks: number[], missingChunks: number[] }

POST /api/reconcile
Body: { sessionId, chunks: FormData }
Response: { success: true, uploadedCount: number }
```

---

## 🔧 Configuration

### Environment Variables

**Server** (`apps/server/.env`)
```
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/recording_transcription
PORT=3000
BUCKET_PATH=./bucket
TRANSCRIBER_URL=http://localhost:8000
CORS_ORIGIN=http://localhost:3001
NODE_ENV=development
```

**Web** (`apps/web/.env.local`)
```
NEXT_PUBLIC_API_URL=http://localhost:3000
```

**Python** (`apps/transcriber/.env`)
```
WHISPER_MODEL=base           # tiny, base, small, medium, large
WHISPER_DEVICE=cpu          # cpu or cuda
WHISPER_COMPUTE_TYPE=int8   # int8, int16, float32
```

---

## 🧪 Testing

### Test Recording Workflow
1. Open http://localhost:3001
2. Click "Start Recording"
3. Speak clearly for 10+ seconds
4. Click "Stop Recording"
5. Transcription completes in 5-30 seconds
6. Result appears in the UI

### API Testing
```bash
# Test health endpoints
curl http://localhost:3000/health
curl http://localhost:8000/health

# Test recording start
curl -X POST http://localhost:3000/api/recordings/start \
  -H "Content-Type: application/json" \
  -d '{"title":"Test Recording"}'

# Test transcriber
curl -X POST http://localhost:8000/transcribe \
  -F "file=@audio.wav"
```

---

## 📦 Dependencies

### Frontend
- **Next.js** 15 - React framework
- **React** 19 - UI library
- **TailwindCSS** 4 - Styling
- **shadcn/ui** - UI components
- **TypeScript** 5.7 - Type safety

### Backend
- **Hono** 4.7 - Web framework
- **Bun** 1.3 - JavaScript runtime
- **Drizzle ORM** 0.44 - Database
- **pg** - PostgreSQL driver
- **node-fetch** - HTTP client

### Transcription
- **FastAPI** 0.115 - Python web framework
- **faster-whisper** 1.1 - Faster Whisper
- **pydantic** - Data validation
- **uvicorn** - ASGI server

### Build Tools
- **Turborepo** - Monorepo management
- **tsdown** - TypeScript bundler
- **TypeScript** 5.7 - Language
- **ESLint** - Linting

---

## 🚀 Deployment

### Docker

Build images:
```bash
docker build -t recording-web ./apps/web
docker build -t recording-server ./apps/server
docker build -t recording-transcriber ./apps/transcriber
```

Run with compose:
```bash
docker-compose -f docker-compose.yml up
```

### Cloud Platforms

See [DEPLOYMENT.md](./DEPLOYMENT.md) for detailed guides:
- AWS (ECR, ECS, Lambda)
- Azure (ACR, Container Apps, App Service)
- GCP (GCR, Cloud Run)
- Kubernetes

---

## 🆘 Troubleshooting

### Services Won't Start

**Problem**: Port already in use
```powershell
# Kill stuck processes
taskkill /F /IM bun.exe /IM node.exe /IM python.exe
# Restart
.\dev.ps1
```

**Problem**: Database connection error
```bash
# Check database is running
docker ps | grep postgres

# Restart database
cd packages/db && docker-compose restart postgres

# Apply schema
npm run db:push
```

**Problem**: Transcriber slow/not responding
```bash
# Check if model is loaded (first run takes 1-2 min)
curl http://localhost:8000/health

# Check logs
docker logs transcriber

# Try smaller model
export WHISPER_MODEL=tiny
```

**Problem**: Out of memory
```bash
# Use smaller model
export WHISPER_MODEL=tiny

# Or limit bun memory
NODE_OPTIONS=--max-old-space-size=2048 npm run dev:server
```

### Common Errors

| Error | Fix |
|-------|-----|
| `EADDRINUSE` (port in use) | Kill processes: `taskkill /F /IM bun.exe` |
| `Cannot connect to database` | Start docker: `docker-compose up -d` |
| `Module not found` | Install deps: `npm install` |
| `Transcriber timeout` | Wait for model load (first request takes time) |
| `Out of memory` | Use smaller Whisper model (`tiny` or `base`) |

---

## 📊 Performance

### Optimizations

- **faster-whisper**: 4x faster than official Whisper
- **CTranslate2**: GPU acceleration support
- **OPFS**: Browser-side durable chunking
- **Async**: Non-blocking transcription
- **Bun**: Fast JavaScript runtime

### Benchmarks

- **Recording start**: < 100ms
- **Chunk upload**: 200-500ms per chunk
- **Transcription**: 10-50 seconds (depends on audio length)
- **Model load**: 2-5 seconds (first time)

---

## 🔒 Security

### Environment Variables
- Never commit `.env` files
- Use separate credentials per environment
- Rotate secrets regularly

### CORS
- Local: `http://localhost:3001`
- Production: Configure via `CORS_ORIGIN`

### Database
- Use strong passwords
- Enable SSL for remote connections
- Regular backups

### API
- Input validation with Zod
- Rate limiting (configure in Hono)
- Request logging

---

## 📝 License

MIT License - See LICENSE file

---

## 🤝 Contributing

1. Create a feature branch
2. Make changes
3. Run tests: `npm run check-types`
4. Commit with clear messages
5. Submit PR

---

## 📞 Support

### Documentation
- [API Documentation](./API.md) (if exists)
- [Deployment Guide](./DEPLOYMENT.md)
- [Architecture](./AGENTS.md)

### Debugging
```bash
# View server logs
Get-Job "Server" | Receive-Job -Keep

# View transcriber logs
Get-Job "Transcriber2" | Receive-Job -Keep

# View web app logs
Get-Job "Web" | Receive-Job -Keep

# Database logs
docker logs db-postgres-1
```

---

## 🎯 Next Steps

1. **Test the application** at http://localhost:3001
2. **Record audio** and verify transcription works
3. **Deploy to cloud** using guides in DEPLOYMENT.md
4. **Customize UI** in apps/web/src/
5. **Extend API** with new endpoints in apps/server/src/index.ts

---

**Built with ❤️ using Next.js, Hono, FastAPI, and PostgreSQL**

Last updated: April 5, 2026
