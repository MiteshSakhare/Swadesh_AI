# Transcription Service

FastAPI service using [faster-whisper](https://github.com/SYSTRAN/faster-whisper) — a CTranslate2-backed reimplementation of OpenAI Whisper that is **4× faster** with the same accuracy.

## Setup

```bash
cd apps/transcriber
pip install -r requirements.txt
```

> **Note:** On first run the model weights (~150 MB for `base`) are downloaded from Hugging Face and cached at `~/.cache/huggingface/`.

## Run

```bash
uvicorn main:app --reload --port 8000
```

Or from the repo root:
```bash
npm run dev:transcriber
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `WHISPER_MODEL` | `base` | Model size: `tiny` \| `base` \| `small` \| `medium` \| `large-v3` |
| `WHISPER_DEVICE` | `cpu` | `cpu` or `cuda` |
| `WHISPER_COMPUTE_TYPE` | `int8` | `int8` (fastest CPU), `float16` (GPU), `float32` |
| `CORS_ORIGIN` | `http://localhost:3001` | Frontend origin |

## Model Size Guide

| Model | VRAM | Speed | WER |
|-------|------|-------|-----|
| `tiny` | ~1 GB | ~32× real-time | ~15% |
| `base` | ~1 GB | ~16× real-time | ~9% |
| `small` | ~2 GB | ~6× real-time | ~6% |
| `medium` | ~5 GB | ~2× real-time | ~5% |
| `large-v3` | ~10 GB | ~1× real-time | ~4% |

## API

### `POST /transcribe`

Accepts `multipart/form-data`:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `file` | File | ✅ | Audio file (webm, mp4, wav, mp3, ogg, flac) |
| `session_id` | string | - | Recording session ID |
| `language` | string | - | Force language (e.g., `en`, `hi`). Auto-detects if omitted |
| `task` | string | - | `transcribe` (default) or `translate` (to English) |
| `beam_size` | int | - | Beam search size (default 5) |

### `GET /health`

Returns model status and configuration.
