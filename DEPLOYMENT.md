# Deployment Commands

## Overview
This document contains commands for deploying the Transcription Application locally and in production environments.

## LOCAL DEVELOPMENT

### Quick Start (All Services)

```powershell
# Windows PowerShell
.\dev.ps1

# On first run, it will:
# 1. Clean up old processes
# 2. Start PostgreSQL database
# 3. Start Python transcription service (FastAPI)
# 4. Start Node.js API server (Bun/Hono)
# 5. Start Next.js web frontend
```

Then open: **http://localhost:3001**

### Manual Setup

```powershell
# Step 1: Load environment variables
. .\setup-env.ps1

# Step 2: Start database
cd packages/db
docker-compose up -d
# Wait for database to be healthy (3-5 seconds)

# Step 3: Start transcription service (Terminal 1)
cd apps/transcriber
python main.py
# Runs on http://localhost:8000

# Step 4: Start API server (Terminal 2)
cd apps/server
npm run dev
# Runs on http://localhost:3000

# Step 5: Start web app (Terminal 3)
cd apps/web
npm run dev
# Runs on http://localhost:3001
```

### Individual Service Commands

```powershell
# Database only
cd packages/db && docker-compose up -d

# Transcriber only
cd apps/transcriber && python main.py

# API Server only
$env:DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/recording_transcription"
cd apps/server && npm run dev

# Web App only
cd apps/web && npm run dev

# Build all (no watch mode)
npm run build

# Type check
npm run check-types
```

### Database Management

```powershell
# Initialize database
cd packages/db
docker-compose up -d          # Start container
npm run db:push               # Apply schema

# View database in UI
npm run db:studio             # Opens Drizzle Studio

# Check database status
docker ps | Select-String postgres

# Stop database
docker-compose down

# Reset database
docker-compose down -v        # -v removes volumes
docker-compose up -d
npm run db:push
```

## DOCKER DEPLOYMENT

### Build Docker Images

```bash
# Build all services
docker build -t transcription-web:latest ./apps/web
docker build -t transcription-server:latest ./apps/server
docker build -t transcription-transcriber:latest ./apps/transcriber
```

### Run with Docker Compose

Create `docker-compose.prod.yml`:

```yaml
version: '3.8'

services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: ${DB_USER:-postgres}
      POSTGRES_PASSWORD: ${DB_PASSWORD:-postgres}
      POSTGRES_DB: recording_transcription
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      timeout: 5s
      retries: 5

  transcriber:
    image: transcription-transcriber:latest
    ports:
      - "8000:8000"
    environment:
      WHISPER_MODEL: base
      WHISPER_DEVICE: cpu
      CORS_ORIGIN: ${CORS_ORIGIN:-*}
    depends_on:
      - postgres

  server:
    image: transcription-server:latest
    ports:
      - "3000:3000"
    environment:
      DATABASE_URL: postgresql://${DB_USER:-postgres}:${DB_PASSWORD:-postgres}@postgres:5432/recording_transcription
      TRANSCRIBER_URL: http://transcriber:8000
      CORS_ORIGIN: ${CORS_ORIGIN:-*}
      PORT: 3000
    depends_on:
      postgres:
        condition: service_healthy
      transcriber:
        condition: service_started

  web:
    image: transcription-web:latest
    ports:
      - "3001:3001"
    environment:
      NEXT_PUBLIC_API_URL: http://server:3000
    depends_on:
      - server

volumes:
  postgres_data:
```

Deploy:

```bash
docker-compose -f docker-compose.prod.yml up -d
```

## CLOUD DEPLOYMENT (AWS/Azure/GCP)

### Prerequisites
- Container registry (ECR, ACR, GCR)
- Kubernetes cluster or managed container service
- PostgreSQL service
- Environment variables configured

### Push Images to Registry

```bash
# AWS ECR
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin 123456789.dkr.ecr.us-east-1.amazonaws.com
docker tag transcription-web:latest 123456789.dkr.ecr.us-east-1.amazonaws.com/transcription-web:latest
docker push 123456789.dkr.ecr.us-east-1.amazonaws.com/transcription-web:latest

# Azure ACR
az acr login --name myregistry
docker tag transcription-web:latest myregistry.azurecr.io/transcription-web:latest
docker push myregistry.azurecr.io/transcription-web:latest

# Google GCR
gcloud auth configure-docker
docker tag transcription-web:latest gcr.io/my-project/transcription-web:latest
docker push gcr.io/my-project/transcription-web:latest
```

### Kubernetes Deployment

Create `k8s-deployment.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: transcription

---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: transcription-server
  namespace: transcription
spec:
  replicas: 2
  selector:
    matchLabels:
      app: transcription-server
  template:
    metadata:
      labels:
        app: transcription-server
    spec:
      containers:
      - name: server
        image: transcription-server:latest
        ports:
        - containerPort: 3000
        env:
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: db-credentials
              key: url
        - name: TRANSCRIBER_URL
          value: "http://transcription-transcriber:8000"
        resources:
          requests:
            memory: "256Mi"
            cpu: "250m"
          limits:
            memory: "512Mi"
            cpu: "500m"

---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: transcription-transcriber
  namespace: transcription
spec:
  replicas: 1
  selector:
    matchLabels:
      app: transcription-transcriber
  template:
    metadata:
      labels:
        app: transcription-transcriber
    spec:
      containers:
      - name: transcriber
        image: transcription-transcriber:latest
        ports:
        - containerPort: 8000
        env:
        - name: WHISPER_MODEL
          value: "base"
        resources:
          requests:
            memory: "2Gi"
            cpu: "1"
          limits:
            memory: "4Gi"
            cpu: "2"

---
apiVersion: v1
kind: Service
metadata:
  name: transcription-server
  namespace: transcription
spec:
  type: LoadBalancer
  selector:
    app: transcription-server
  ports:
  - name: http
    port: 80
    targetPort: 3000
```

Deploy to Kubernetes:

```bash
kubectl apply -f k8s-deployment.yaml
```

## ENVIRONMENT VARIABLES

### Development

```shell
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/recording_transcription
PORT=3000
BUCKET_PATH=./bucket
TRANSCRIBER_URL=http://localhost:8000
CORS_ORIGIN=http://localhost:3001
NODE_ENV=development
NEXT_PUBLIC_API_URL=http://localhost:3000
WHISPER_MODEL=base
WHISPER_DEVICE=cpu
WHISPER_COMPUTE_TYPE=int8
```

### Production

```shell
DATABASE_URL=postgresql://prod_user:secure_password@db.prod.com:5432/recording_transcription
PORT=3000
BUCKET_PATH=/data/buckets          # Use persistent volume
TRANSCRIBER_URL=http://transcriber:8000
CORS_ORIGIN=https://yourapp.com
NODE_ENV=production
NEXT_PUBLIC_API_URL=https://api.yourapp.com
WHISPER_MODEL=small                # Smaller model for lower memory
WHISPER_DEVICE=cuda                # Use GPU if available
WHISPER_COMPUTE_TYPE=float16
```

## HEALTH CHECKS & MONITORING

```bash
# Check all services
curl http://localhost:3000/health     # API Server
curl http://localhost:8000/health     # Transcriber
curl http://localhost:3001            # Web App

# Database
psql postgresql://postgres:postgres@localhost:5432/recording_transcription -c "SELECT COUNT(*) FROM recordings;"

# View logs
docker-compose logs -f transcriber
docker-compose logs -f server
docker-compose logs -f postgres
```

## COMMON ISSUES & FIXES

### Port Already in Use

```powershell
# Find and kill processes
$port = 3000
$proc = Get-NetTCPConnection -LocalPort $port -State Listen | Select-Object OwningProcess
Stop-Process -Id $proc.OwningProcess -Force
```

### Database Connection Failed

```bash
# Verify PostgreSQL is running
docker ps | grep postgres

# Check logs
docker-compose logs postgres

# Restart database
docker-compose restart postgres

# Wait for health
docker-compose up -d && docker-compose ps
```

### Transcriber Model Not Loading

```bash
# Check available space
df -h

# Pre-download model
WHISPER_MODEL=base python -c "from faster_whisper import WhisperModel; WhisperModel('base')"

# Check Hugging Face cache
ls ~/.cache/huggingface/
```

### Out of Memory

```bash
# Reduce model size
WHISPER_MODEL=tiny npm run dev:transcriber

# Or increase container memory
docker-compose down
# Edit docker-compose.yml: memory: 4G
docker-compose up -d
```

## TROUBLESHOOTING

### Services Not Starting

```powershell
# 1. Verify prerequisites
node --version        # Should be v20+
bun --version         # Should be v1.3+
python --version      # Should be v3.9+
docker --version      # Should be latest

# 2. Check ports
netstat -ano | Select-String "3000|3001|8000|5432"

# 3. Check environment variables
$env:DATABASE_URL
$env:NEXT_PUBLIC_API_URL

# 4. Run with verbose output
npm run dev -- --verbose
```

### Database Schema Issues

```bash
# Check tables
psql postgresql://postgres:postgres@localhost:5432/recording_transcription -c "\dt"

# Reset schema
npm run db:push --force

# Check migrations
npm run db:generate
```

## SUCCESS INDICATORS

✓ Web App loads at http://localhost:3001  
✓ Microphone permission request appears  
✓ Recording button works  
✓ Transcription displays after recording stops  
✓ All logs show no errors  

---

**For detailed troubleshooting, check logs of each service individually.**
