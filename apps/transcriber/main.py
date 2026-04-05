import os
import time
import tempfile
import logging
import uvicorn
import static_ffmpeg
import threading
from pathlib import Path
from typing import Optional, List

# Initialize static-ffmpeg to provide binaries if missing
static_ffmpeg.add_paths()

from fastapi import FastAPI, File, UploadFile, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

# ── Logging Setup ─────────────────────────────────────────────────────────────
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("transcriber")

# ── Config ────────────────────────────────────────────────────────────────────
MODEL_SIZE = os.getenv("WHISPER_MODEL", "base")
DEVICE = os.getenv("WHISPER_DEVICE", "cpu")
COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")

app = FastAPI(title="VoiceScribe Transcriber")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Model state ───────────────────────────────────────────────────────────────
_model = None
_model_error = None
_loading = False

def _bg_load_model():
    """Background thread for model loading to avoid blocking event loop."""
    global _model, _model_error, _loading
    _loading = True
    try:
        from faster_whisper import WhisperModel
        logger.info(f"💾 Loading Whisper model '{MODEL_SIZE}' on {DEVICE} ({COMPUTE_TYPE})…")
        _model = WhisperModel(MODEL_SIZE, device=DEVICE, compute_type=COMPUTE_TYPE)
        logger.info("✅ Model loaded successfully")
    except Exception as e:
        logger.error(f"❌ Failed to load model: {e}")
        _model_error = str(e)
    finally:
        _loading = False

@app.on_event("startup")
async def startup_event():
    # Start background loading
    thread = threading.Thread(target=_bg_load_model)
    thread.daemon = True
    thread.start()

# ── Types ─────────────────────────────────────────────────────────────────────
class TranscriptSegment(BaseModel):
    id: int
    start: float
    end: float
    text: str
    confidence: float

class TranscriptResponse(BaseModel):
    success: bool
    session_id: Optional[str]
    full_text: str
    segments: list[TranscriptSegment]
    language: str
    model_used: str
    processing_ms: int
    audio_duration_s: Optional[float]


class HealthResponse(BaseModel):
    status: str
    model: str
    device: str
    compute_type: str
    model_loaded: bool
    loading: bool
    error: Optional[str]


# ── Routes ────────────────────────────────────────────────────────────────────
@app.get("/health", response_model=HealthResponse)
async def health():
    return {
        "status": "ok" if _model else ("loading" if _loading else "error"),
        "model": MODEL_SIZE,
        "device": DEVICE,
        "compute_type": COMPUTE_TYPE,
        "model_loaded": _model is not None,
        "loading": _loading,
        "error": _model_error
    }


@app.post("/transcribe", response_model=TranscriptResponse)
async def transcribe(
    file: UploadFile = File(..., description="Audio file"),
    session_id: Optional[str] = Form(None),
    language: Optional[str] = Form("en"),
    task: str = Form("transcribe"),
    beam_size: int = Form(10),
):
    """Transcribe audio if model is ready, else return error."""
    start_time = time.monotonic()

    if _loading:
        raise HTTPException(
            status_code=503, 
            detail="Transcription engine is still initializing (downloading model). Please wait."
        )
    
    if _model_error:
         raise HTTPException(
            status_code=500, 
            detail=f"Transcription engine failed to start: {_model_error}"
        )

    if _model is None:
        # Unexpected state, try to trigger load again
        thread = threading.Thread(target=_bg_load_model)
        thread.daemon = True
        thread.start()
        raise HTTPException(status_code=503, detail="Initializing model...")

    # Validate file content
    content = await file.read()
    if not content:
         raise HTTPException(status_code=400, detail="Empty file provide")
    
    # Save to temp file
    ext = Path(file.filename or "audio.webm").suffix or ".webm"
    with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
        tmp_path = tmp.name
        tmp.write(content)
        tmp.flush()

    try:
        logger.info(f"🎤 Transcription request: sess={session_id}, size={len(content)/1024:.1f}KB")
        
        transcribe_kwargs = {
            "beam_size": beam_size,
            "task": task,
            "vad_filter": True,
            "vad_parameters": {"min_silence_duration_ms": 500},
        }
        if language:
            transcribe_kwargs["language"] = language

        # Run transcription
        segments_iter, info = _model.transcribe(tmp_path, **transcribe_kwargs)

        segments: list[TranscriptSegment] = []
        full_text_parts: list[str] = []

        for seg in segments_iter:
            text = seg.text.strip()
            if not text: continue
            confidence = min(1.0, max(0.0, 1.0 + getattr(seg, "avg_logprob", -0.5)))
            segments.append(
                TranscriptSegment(
                    id=len(segments),
                    start=round(seg.start, 3),
                    end=round(seg.end, 3),
                    text=text,
                    confidence=round(confidence, 4),
                )
            )
            full_text_parts.append(text)

        full_text = " ".join(full_text_parts)
        processing_ms = int((time.monotonic() - start_time) * 1000)
        audio_duration = segments[-1].end if segments else None

        logger.info(f"✅ Completed in {processing_ms}ms")

        return TranscriptResponse(
            success=True,
            session_id=session_id,
            full_text=full_text,
            segments=segments,
            language=info.language,
            model_used=MODEL_SIZE,
            processing_ms=processing_ms,
            audio_duration_s=audio_duration,
        )

    except Exception as e:
        logger.error(f"❌ Unexpected Transcription Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        os.unlink(tmp_path)

@app.post("/transcribe/bytes", response_model=TranscriptResponse)
async def transcribe_bytes(
    file: UploadFile = File(...),
    session_id: Optional[str] = Form(None),
    language: Optional[str] = Form("en"),
):
    return await transcribe(file=file, session_id=session_id, language=language)

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
