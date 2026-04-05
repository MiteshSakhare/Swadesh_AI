#!/usr/bin/env bash
set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${1:-3000}"
SKIP_DB="${SKIP_DB:-false}"
ONLY_DB="${ONLY_DB:-false}"

echo -e "${CYAN}
╔═════════════════════════════════════════════════════════════╗
║                                                             ║
║   Transcription Application - Local Development             ║
║                                                             ║
╚═════════════════════════════════════════════════════════════╝
${NC}"

# Load environment
echo -e "${YELLOW}[Setup] Loading environment variables...${NC}"
export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/recording_transcription"
export TRANSCRIBER_URL="http://localhost:8000"
export PORT="$PORT"
export BUCKET_PATH="./bucket"
export CORS_ORIGIN="http://localhost:3001"
export NODE_ENV="development"
export NEXT_PUBLIC_API_URL="http://localhost:3000"
export WHISPER_MODEL="base"
export WHISPER_DEVICE="cpu"
export WHISPER_COMPUTE_TYPE="int8"
echo -e "${GREEN}  ✓ Environment loaded${NC}"

# ═════════════════════════════════════════════════════════════
# CLEANUP: Kill any existing processes on our ports
# ═════════════════════════════════════════════════════════════
echo -e "\n${YELLOW}[Setup] Cleaning up old processes...${NC}"

cleanup_port() {
    local port=$1
    local pid=$(lsof -ti :$port 2>/dev/null || echo "")
    if [ -n "$pid" ]; then
        echo -e "  Killing process on port $port (PID: $pid)..."
        kill -9 $pid 2>/dev/null || true
    fi
}

for port in 3000 3001 8000 9000; do
    cleanup_port $port
done

sleep 1
echo -e "${GREEN}  ✓ Ports cleaned${NC}"

# ═════════════════════════════════════════════════════════════
# DATABASE
# ═════════════════════════════════════════════════════════════
echo -e "\n${CYAN}[1/4] DATABASE - Starting PostgreSQL...${NC}"

if [ "$SKIP_DB" = "true" ]; then
    echo -e "${YELLOW}  ⊘ Skipped (--skip-db flag)${NC}"
else
    cd "$PROJECT_ROOT/packages/db"
    
    if docker-compose ps 2>/dev/null | grep -q "db-postgres-1.*Up"; then
        echo -e "${GREEN}  ✓ Already running${NC}"
    else
        echo -e "${YELLOW}  Starting container...${NC}"
        docker-compose down 2>/dev/null || true
        docker-compose up -d
        sleep 3
        echo -e "${GREEN}  ✓ PostgreSQL started on port 5432${NC}"
    fi
    cd "$PROJECT_ROOT"
fi

if [ "$ONLY_DB" = "true" ]; then
    echo -e "\n${GREEN}Database only mode. Services ready.${NC}"
    exit 0
fi

# ═════════════════════════════════════════════════════════════
# TRANSCRIBER
# ═════════════════════════════════════════════════════════════
echo -e "\n${CYAN}[2/4] TRANSCRIBER - Starting Python FastAPI...${NC}"

cd "$PROJECT_ROOT/apps/transcriber"
python main.py > /tmp/transcriber.log 2>&1 &
TRANSCRIBER_PID=$!
echo -e "${YELLOW}  Starting FastAPI on port 8000 (PID: $TRANSCRIBER_PID)...${NC}"

sleep 2

# Test transcriber
TRANSCRIBER_OK=0
for i in {1..5}; do
    if curl -s http://localhost:8000/health > /dev/null 2>&1; then
        echo -e "${GREEN}  ✓ FastAPI responding on port 8000${NC}"
        TRANSCRIBER_OK=1
        break
    fi
    sleep 1
done

if [ $TRANSCRIBER_OK -eq 0 ]; then
    echo -e "${YELLOW}  ⚠ Transcriber not responding (may still be loading model)${NC}"
fi

# ═════════════════════════════════════════════════════════════
# API SERVER
# ═════════════════════════════════════════════════════════════
echo -e "\n${CYAN}[3/4] API SERVER - Starting Hono...${NC}"

cd "$PROJECT_ROOT/apps/server"
npm run dev > /tmp/server.log 2>&1 &
SERVER_PID=$!
echo -e "${YELLOW}  Starting Bun on port $PORT (PID: $SERVER_PID)...${NC}"

sleep 2

# Test server
SERVER_OK=0
for i in {1..3}; do
    if curl -s http://localhost:$PORT/health > /dev/null 2>&1; then
        echo -e "${GREEN}  ✓ Hono responding on port $PORT${NC}"
        SERVER_OK=1
        break
    fi
    sleep 1
done

if [ $SERVER_OK -eq 0 ]; then
    echo -e "${YELLOW}  ⚠ Server not responding (check logs)${NC}"
    tail -n 10 /tmp/server.log
fi

# ═════════════════════════════════════════════════════════════
# WEB APP
# ═════════════════════════════════════════════════════════════
echo -e "\n${CYAN}[4/4] WEB APP - Starting Next.js...${NC}"

cd "$PROJECT_ROOT/apps/web"
npm run dev > /tmp/web.log 2>&1 &
WEB_PID=$!
echo -e "${YELLOW}  Starting Next.js on port 3001 (PID: $WEB_PID)...${NC}"

sleep 3
echo -e "${GREEN}  ✓ Next.js started on port 3001${NC}"

# ═════════════════════════════════════════════════════════════
# ALL RUNNING
# ═════════════════════════════════════════════════════════════
echo -e "${GREEN}
╔═════════════════════════════════════════════════════════════╗
║              ALL SERVICES RUNNING ✓                        ║
╚═════════════════════════════════════════════════════════════╝

Access the application:
  Web App:       http://localhost:3001
  API Server:    http://localhost:$PORT
  Transcriber:   http://localhost:8000
  Database:      postgresql://localhost:5432

Running PIDs:
  Transcriber:   $TRANSCRIBER_PID
  Server:        $SERVER_PID
  Web:           $WEB_PID

To stop services:     pkill -f 'python main.py|npm run dev|bun'
To view logs:         tail -f /tmp/transcriber.log /tmp/server.log /tmp/web.log
To restart:           .$0

${NC}"

# Trap to cleanup on exit
trap "echo -e '\n${YELLOW}Shutting down...${NC}'; kill $TRANSCRIBER_PID $SERVER_PID $WEB_PID 2>/dev/null; exit 0" EXIT

# Keep script running
wait
