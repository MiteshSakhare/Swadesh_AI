"""
Transcription service using faster-whisper (CTranslate2 backend).
Significantly faster than openai-whisper with same accuracy.

Usage:
  pip install -r requirements.txt
  uvicorn main:app --reload --port 8000
"""

import io
import os
import time
import tempfile
import logging
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, UploadFile, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
import uvicorn

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ── Model config ─────────────────────────────────────────────────────────────
MODEL_SIZE = os.getenv("WHISPER_MODEL", "base")  # tiny | base | small | medium | large-v3
DEVICE = os.getenv("WHISPER_DEVICE", "cpu")      # cpu | cuda
COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")  # int8 | float16 | float32
CORS_ORIGIN = os.getenv("CORS_ORIGIN", "http://localhost:3001")

# Lazy-load model on first request to avoid cold-start penalty at import time
_model = None

def get_model():
    global _model
    if _model is None:
        try:
            from faster_whisper import WhisperModel
            logger.info(f"Loading faster-whisper model '{MODEL_SIZE}' on {DEVICE} ({COMPUTE_TYPE})…")
            _model = WhisperModel(MODEL_SIZE, device=DEVICE, compute_type=COMPUTE_TYPE)
            logger.info("✅ Model loaded successfully")
        except ImportError:
            logger.warning("faster-whisper not installed, falling back to openai-whisper")
            _model = _load_openai_whisper()
    return _model


def _load_openai_whisper():
    """Fallback to openai-whisper if faster-whisper is not available."""
    import whisper  # type: ignore

    class OpenAIWhisperWrapper:
        def __init__(self):
            logger.info(f"Loading openai-whisper model '{MODEL_SIZE}'…")
            self.model = whisper.load_model(MODEL_SIZE)

        def transcribe(self, audio_path: str, **kwargs):
            result = self.model.transcribe(audio_path, **kwargs)
            segments = []
            for i, seg in enumerate(result.get("segments", [])):
                segments.append(
                    type(
                        "Segment",
                        (),
                        {
                            "id": i,
                            "start": seg["start"],
                            "end": seg["end"],
                            "text": seg["text"].strip(),
                            "avg_logprob": seg.get("avg_logprob", 0.0),
                        },
                    )()
                )
            info = type("Info", (), {"language": result.get("language", "en")})()
            return iter(segments), info

    return OpenAIWhisperWrapper()


# ── App setup ─────────────────────────────────────────────────────────────────
app = FastAPI(
    title="Transcription Service",
    description="Audio transcription using Whisper (faster-whisper backend)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[CORS_ORIGIN, "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Schemas ───────────────────────────────────────────────────────────────────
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


# ── Routes ────────────────────────────────────────────────────────────────────
@app.get("/health", response_model=HealthResponse)
async def health():
    return {
        "status": "ok",
        "model": MODEL_SIZE,
        "device": DEVICE,
        "compute_type": COMPUTE_TYPE,
        "model_loaded": _model is not None,
    }


@app.post("/transcribe", response_model=TranscriptResponse)
async def transcribe(
    file: UploadFile = File(..., description="Audio file (webm, mp4, wav, mp3, ogg)"),
    session_id: Optional[str] = Form(None),
    language: Optional[str] = Form(None),
    task: str = Form("transcribe"),  # transcribe | translate
    beam_size: int = Form(5),
):
    """
    Transcribe an audio file using Whisper.
    Accepts any format FFmpeg can decode: webm, mp4, wav, mp3, ogg, flac, etc.
    """
    start_time = time.monotonic()

    # Validate content type loosely
    content_type = file.content_type or ""
    allowed_types = {
        "audio/", "video/webm", "video/mp4", "application/octet-stream"
    }
    if not any(content_type.startswith(t) for t in allowed_types):
        if content_type and not content_type.startswith("video"):
            logger.warning(f"Unusual content type: {content_type}, proceeding anyway")

    # Save upload to a named temp file (FFmpeg needs a real path)
    suffix = _guess_suffix(file.filename, content_type)
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp_path = tmp.name
        content = await file.read()
        tmp.write(content)

    try:
        model = get_model()
        logger.info(
            f"Transcribing {len(content)/1024:.1f} KB ({suffix}) "
            f"session={session_id or 'none'}"
        )

        transcribe_kwargs: dict = {
            "beam_size": beam_size,
            "task": task,
            "vad_filter": True,        # skip silence
            "vad_parameters": {"min_silence_duration_ms": 500},
        }
        if language:
            transcribe_kwargs["language"] = language

        segments_iter, info = model.transcribe(tmp_path, **transcribe_kwargs)

        segments: list[TranscriptSegment] = []
        full_text_parts: list[str] = []

        for seg in segments_iter:
            text = seg.text.strip()
            if not text:
                continue
            # avg_logprob → confidence (0-1 scale; logprob is ≤ 0)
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

        logger.info(
            f"✅ Transcribed {len(segments)} segments in {processing_ms}ms "
            f"language={info.language}"
        )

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
        logger.error(f"Transcription failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Transcription failed: {str(e)}")
    finally:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass


@app.post("/transcribe/bytes", response_model=TranscriptResponse)
async def transcribe_bytes(
    file: UploadFile = File(...),
    session_id: Optional[str] = Form(None),
    language: Optional[str] = Form(None),
):
    """Alias for /transcribe — accepts raw binary audio bytes."""
    return await transcribe(file=file, session_id=session_id, language=language)


# ── Helpers ───────────────────────────────────────────────────────────────────
def _guess_suffix(filename: Optional[str], content_type: str) -> str:
    if filename:
        ext = Path(filename).suffix
        if ext:
            return ext
    type_map = {
        "audio/webm": ".webm",
        "video/webm": ".webm",
        "audio/mp4": ".mp4",
        "video/mp4": ".mp4",
        "audio/mpeg": ".mp3",
        "audio/wav": ".wav",
        "audio/ogg": ".ogg",
        "audio/flac": ".flac",
    }
    return type_map.get(content_type, ".webm")


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
