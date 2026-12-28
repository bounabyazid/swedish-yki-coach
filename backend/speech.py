"""Optional on-device Swedish WAV synthesis. No network calls or shell commands."""
from __future__ import annotations
import base64
import io
import threading
import wave
from pathlib import Path

class LocalSpeech:
    def __init__(self, model: Path | None = None):
        self.voice = None
        self.config = None
        self.error = "Optional Swedish Piper voice not configured."
        self.lock = threading.Lock()
        if model is not None:
            try:
                from piper_tts import PiperVoice, SynthesisConfig
                if not model.is_file() or not Path(str(model)+".json").is_file():
                    raise FileNotFoundError("The ONNX voice and its JSON configuration are required.")
                self.voice = PiperVoice.load(str(model))
                self.config = SynthesisConfig
                self.error = ""
            except Exception:
                # Keep the application available; detailed model or local path info
                # is never returned to a cross-origin caller.
                self.error = "Piper voice unavailable. Install piper-tts and check the voice files."

    @property
    def ready(self):
        return self.voice is not None

    def synthesize(self, payload):
        text = payload.get("text")
        if not isinstance(text, str) or not text.strip() or len(text)>3500:
            raise ValueError("Speech text must contain 1–3500 characters.")
        rate = payload.get("rate", 1.0)
        if isinstance(rate, bool) or not isinstance(rate, (int,float)) or not 0.6 <= rate <= 1.4:
            raise ValueError("Speech rate must be between 0.6 and 1.4.")
        if not self.ready:
            raise RuntimeError(self.error)
        if not self.lock.acquire(blocking=False):
            raise RuntimeError("The Swedish voice is busy. Please wait.")
        try:
            buffer = io.BytesIO()
            with wave.open(buffer, "wb") as wav:
                self.voice.synthesize_wav(text.strip(), wav, syn_config=self.config(length_scale=1.0/rate))
            binary = buffer.getvalue()
            if len(binary) <= 44:
                raise RuntimeError("The voice did not generate audio.")
            return {"audio":base64.b64encode(binary).decode("ascii"), "format":"wav"}
        except Exception as exc:
            raise RuntimeError("Swedish speech synthesis failed.") from exc
        finally:
            self.lock.release()
