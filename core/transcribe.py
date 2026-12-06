"""
core/transcribe.py — Din voce în text pentru jurnal (dictare)
==============================================================
Calea de rezervă pentru dictarea din pagina Jurnal. În Chrome și în Safari
textul vine direct din browser (Web Speech API). Chromium de pe Pi n-are
cheile Google pentru recunoaștere, așa că acolo browserul înregistrează un
WAV și îl trimite aici.

Motoare, în ordine:
  1. Gemini (REST, același transport ca ai_core) — pune punctuație și
     diacritice, înțelege comenzile rostite („virgulă", „rând nou").
     `thinkingBudget=0`: transcrierea nu are nevoie de gândire.
  2. Google Speech gratuit, prin `speech_recognition` (ca logger_specialist)
     — doar pentru WAV/FLAC, fără punctuație. Rezervă dacă Gemini pică.

Din terminal:
    python -m core.transcribe inregistrare.wav
    python -m core.transcribe nota.mp3 --engine gemini
    python -m core.transcribe test.wav --engine google --json

Pe Pi, un WAV de test:  arecord -f S16_LE -r 16000 -c 1 -d 6 test.wav
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import logging
import os
import sys
import time
from typing import Optional

logger = logging.getLogger(__name__)

# Gemini primește audio inline până la ~20MB pe cerere (base64 inclus).
MAX_AUDIO_BYTES = 14 * 1024 * 1024

_EXT_MIME = {
    ".wav": "audio/wav", ".mp3": "audio/mp3", ".flac": "audio/flac",
    ".ogg": "audio/ogg", ".oga": "audio/ogg", ".aac": "audio/aac",
    ".m4a": "audio/aac", ".aiff": "audio/aiff", ".aif": "audio/aiff",
    ".webm": "audio/webm",
}

_PROMPT = (
    "Transcrie exact ce se spune în înregistrare. Limba: {lang}.\n"
    "- Scrie doar textul rostit, fără comentarii, ghilimele sau etichete.\n"
    "- Diacritice corecte și punctuație firească.\n"
    "- Comenzile rostite devin semne: „virgulă” → ,  „punct” → .  "
    "„semnul întrebării” → ?  „semnul exclamării” → !  „două puncte” → :  "
    "„rând nou” → linie nouă  „paragraf nou” → rând liber.\n"
    "- Dacă nu se aude nicio vorbire, răspunde cu un șir gol."
)


class TranscribeError(RuntimeError):
    """Eroare cu mesaj de arătat utilizatorului."""


def guess_mime(filename: str = "", fallback: str = "audio/wav") -> str:
    ext = os.path.splitext(filename or "")[1].lower()
    return _EXT_MIME.get(ext, fallback)


def _clean_mime(mime: str) -> str:
    # „audio/webm;codecs=opus” → „audio/webm”; „audio/x-wav” → „audio/wav”
    m = (mime or "audio/wav").split(";")[0].strip().lower()
    return {"audio/x-wav": "audio/wav", "audio/wave": "audio/wav",
            "audio/mpeg": "audio/mp3", "audio/x-flac": "audio/flac",
            "audio/mp4": "audio/aac", "audio/x-m4a": "audio/aac"}.get(m, m)


# ─────────────────────────────────────────────────────────────
# Motoare
# ─────────────────────────────────────────────────────────────

def _gemini(audio: bytes, mime: str, lang: str) -> str:
    from config import GEMINI_API_KEY, GEMINI_MODEL_DEFAULT
    if not GEMINI_API_KEY:
        raise TranscribeError("Lipsește GEMINI_API_KEY.")
    import ai_core

    payload = {
        "contents": [{"parts": [
            {"text": _PROMPT.format(lang=lang)},
            {"inline_data": {"mime_type": mime,
                             "data": base64.b64encode(audio).decode("ascii")}},
        ]}],
        "generationConfig": ai_core._gen_config(
            temperature=0.0, max_tokens=2048, thinking=False),
    }
    resp = ai_core._post(ai_core._url(GEMINI_MODEL_DEFAULT), payload, (5, 60))
    if resp is None:
        raise TranscribeError("Gemini n-a răspuns (vezi logul).")
    try:
        return ai_core._extract_text(resp.json()).strip()
    finally:
        resp.close()


def _google(audio: bytes, mime: str, lang: str) -> str:
    if mime not in ("audio/wav", "audio/flac", "audio/aiff"):
        raise TranscribeError(f"Google Speech vrea WAV/FLAC, nu {mime}.")
    import speech_recognition as sr

    r = sr.Recognizer()
    with sr.AudioFile(io.BytesIO(audio)) as src:
        data = r.record(src)
    try:
        return r.recognize_google(data, language=lang).strip()
    except sr.UnknownValueError:
        return ""
    except sr.RequestError as e:
        raise TranscribeError(f"Google Speech: {e}") from e


ENGINES = {"gemini": _gemini, "google": _google}


def transcribe(audio: bytes, mime: str = "audio/wav", lang: str = "ro-RO",
               engine: str = "auto") -> dict:
    """Întoarce {"text", "engine", "ms"}. Aruncă TranscribeError."""
    if not audio:
        raise TranscribeError("Înregistrarea e goală.")
    if len(audio) > MAX_AUDIO_BYTES:
        raise TranscribeError("Înregistrarea e prea lungă — încearcă bucăți mai scurte.")
    mime = _clean_mime(mime)
    order = ["gemini", "google"] if engine == "auto" else [engine]

    errors = []
    t0 = time.monotonic()
    for name in order:
        fn = ENGINES.get(name)
        if fn is None:
            raise TranscribeError(f"Motor necunoscut: {name}")
        try:
            text = fn(audio, mime, lang)
            return {"text": text, "engine": name,
                    "ms": int((time.monotonic() - t0) * 1000)}
        except TranscribeError as e:
            errors.append(f"{name}: {e}")
        except Exception as e:  # rețea, fișier stricat, modul lipsă
            logger.exception("transcriere %s", name)
            errors.append(f"{name}: {type(e).__name__}: {e}")
    raise TranscribeError("Nu am putut transcrie. " + " · ".join(errors))


# ─────────────────────────────────────────────────────────────
# CLI
# ─────────────────────────────────────────────────────────────

def main(argv: Optional[list] = None) -> int:
    p = argparse.ArgumentParser(prog="python -m core.transcribe",
                                description="Transcrie un fișier audio (ro-RO).")
    p.add_argument("file", help="WAV, MP3, FLAC, OGG, M4A…")
    p.add_argument("--engine", choices=["auto", *ENGINES], default="auto")
    p.add_argument("--lang", default="ro-RO")
    p.add_argument("--mime", help="suprascrie tipul ghicit din extensie")
    p.add_argument("--json", action="store_true", help="ieșire JSON")
    a = p.parse_args(argv)

    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8")
        except Exception:
            pass
    with open(a.file, "rb") as f:
        audio = f.read()
    try:
        res = transcribe(audio, a.mime or guess_mime(a.file), a.lang, a.engine)
    except TranscribeError as e:
        print(f"Eroare: {e}", file=sys.stderr)
        return 1
    if a.json:
        print(json.dumps(res, ensure_ascii=False))
    else:
        print(res["text"] or "(nu s-a auzit nimic)")
        print(f"— {res['engine']}, {res['ms']} ms", file=sys.stderr)
    return 0


if __name__ == "__main__":
    logging.basicConfig(level=logging.WARNING)
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    sys.exit(main())
