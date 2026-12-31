# Svenska med Sofia — Swedish YKI coach

A Swedish YKI teaching application with browser AI, instant guided practice, and an optional local Ollama backend. The avatar, exercises, timers, audio controls, and progress dashboard run in the browser. No paid API or key is required.

## Use Sofia on GitHub Pages (no installation)

Open https://bounabyazid.github.io/swedish-yki-coach/#ai. Guided practice is ready immediately. To try the experimental model, select **Browser AI**, choose **Qwen3 0.6B** (recommended, about 618 MB) or **Qwen2.5 0.5B** (smaller, about 512 MB), then **Start browser AI**. Transformers.js downloads the selected quantized ONNX model and runs it in a WebAssembly worker on your device. The model choice is saved locally, switching models releases the previous worker, and only the selected model is loaded. The smaller model may produce less reliable Swedish. Allow time for the first download and initialization; the browser can cache model files. No API key, Python server or localhost bridge is required. Use a recent desktop browser with adequate memory and internet access to the CDN and Hugging Face model files. Swedish replies from this small model may be inaccurate; use a larger local model for more advanced coaching. Guided practice provides built-in exercises, answer checks and scripted conversation without loading an AI model; it does not offer generative corrections. Listening and timed exercises use existing original YKI-style content; no official YKI score is provided.

## Optional local Ollama setup (Windows, macOS, Linux)

1. Install [Ollama](https://ollama.com/download) and Python 3.10+.
2. Open a terminal. Download the recommended multilingual model:
   ```sh
   ollama pull qwen3:14b
   ```
   The 14B model is recommended for advanced Swedish; memory and speed depend on your hardware. If needed, use `qwen3:8b` instead:
   ```sh
   ollama pull qwen3:8b
   ```
3. Make sure Ollama is running. On systems where it does not start automatically, run `ollama serve` in a separate terminal.
4. In the extracted project directory, start the secure local Python bridge:
   ```sh
   python backend/server.py
   ```
   On Windows you can use `py backend/server.py` or double-click `start_windows.bat` (starts locally installed Ollama if needed, uses qwen3:8b if it is already installed and the default is absent, and opens Sofia’s local AI tutor automatically). On macOS/Linux use `python3 backend/server.py` if needed. If you downloaded the 8B model, run:
   ```sh
   python backend/server.py --model qwen3:8b
   ```
5. Open **http://127.0.0.1:8000/#ai**. Sofia automatically checks the local model on the first visit; press **Connect / check model** to retry after installing or restarting Ollama. Keep the terminal open while studying. The guide and progress on your GitHub Pages origin are separate from the local origin. Start from Basic A1–A2 and adjust the target as your skills grow.

## What makes the tutor an agent

- **Contextual coaching:** a system prompt constrains Sofia's role as a Swedish YKI tutor. The backend supplies your target level, skill, mode, recent conversation, completed practice and focus areas.
- **Dynamic lessons:** ask for a new speaking, reading, listening or writing task, or a timed YKI-style rehearsal. Model-generated tasks remain separate from practice answer keys.
- **Personal feedback:** enter your answer, or transcribe a speaking response, and receive strengths, specific corrections, explanations and a next step. A guided practice exercise can send its prompt and your answer to the live tutor.
- **Learning memory:** focus areas returned by the model are saved locally and supplied to future requests; this is lightweight client-side memory, not model training.
- **Interactive 3D teacher:** Sofia loads a rigged, full-body 3D human avatar in the coach panel with blinking, idle head movement, facial moods and a Wave gesture. The original portrait remains a fallback when WebGL or the model is unavailable. Switch back to the portrait at any time.
- **Voice classroom:** choose Start conversation or Start YKI speaking rehearsal in the AI tutor. Sofia asks a spoken Swedish question, listens when she has finished speaking, transcribes your response, generates the next turn with the selected coaching engine and repeats until you stop. The exchange is turn-based (not simultaneous, interruption-capable full duplex). The microphone is never activated before you start a session. An original YKI-style rehearsal is not an official exam.
- **Offline guided curriculum:** 36 original exercises across nine units and three difficulty bands, vocabulary, informal placement reading check, timers and self-review remain available even without a model.

The Qwen model is not a certified Swedish teacher. In particular, advanced grammar and stylistic assessments may contain errors. An LLM transcript review cannot judge pronunciation. Generated tasks and practice results are not official YKI questions or grades.

## 3D teacher and Swedish lip-sync

The avatar loads automatically when the coach panel becomes visible (approximately 35 MB and an Internet connection for the pinned 3D assets; data-saver mode keeps it opt-in). The avatar is the reusable CC0 MakeHuman example, not an exact 3D reconstruction of Sofia's previous portrait. Click **Hear greeting** to test a bundled Swedish greeting, or **Test live voice** to synthesize a fresh Swedish phrase. Click **Show portrait** or **Show 3D teacher** to switch modes; **Wave** tests the gestures.

**No Swedish voice installed?** Sofia now automatically uses the Swedish Piper neural voice in a browser Web Worker when the browser has no Swedish system voice (or device speech fails). The first spoken request may download roughly 100 MB of static model/runtime assets; keep the tab open while the progress indicator advances. The Swedish `sv_SE-nst-medium` model is cached in browser storage when supported. Text-to-speech inference runs on the device, not through a remote TTS API, and generated WAV audio drives HeadAudio's mouth shapes. This fallback requires a compatible modern browser with WebAssembly and Web Workers and an Internet connection for the initial download. The browser voice's speaking speed is adjusted at playback. If Sofia appears to speak but you cannot hear her, open **Audio troubleshooting** in the coach sidebar. Choose **Standard audio player** before playing a phrase, or select **Replay direct audio** after a generated clip. This uses the browser's regular media player instead of Web Audio and has its own volume control; lip movement in this mode is approximate. You can also open the bundled greeting WAV directly. The listening exercise now displays download and playback status; let the first download finish before clicking again.

When a Swedish system voice is installed, Sofia uses that voice without downloading the model. The device speech API does not expose its audio waveform, so its mouth motion is approximate. Alternatively, for local Python-based neural speech (and an option independent of the browser download), install the optional on-device Piper voice:

```sh
python -m pip install "piper-tts>=1.9,<2"
python -m piper_tts.download_voices --data-dir voices sv_SE-nst-medium
python backend/server.py --piper-model voices/sv_SE-nst-medium.onnx
```

On Windows use `py` in place of `python` if needed. Keep both the downloaded ONNX model and its matching ONNX JSON configuration in the voices directory. The server also auto-detects this model in that directory. The **AI tutor → Connect / check model** control displays which voice engine is available. If Piper is installed and loaded, the authenticated local bridge synthesizes the Swedish reply as WAV, plays it in Web Audio, and routes the same PCM audio to HeadAudio for audio-driven viseme (mouth-shape) detection. HeadAudio's supplied classifier was trained on English, so Swedish phoneme accuracy is approximate and should not be used for accent assessment. If Python Piper is not configured, Swedish device speech or the browser neural fallback remains available. The optional GitHub Pages bridge command below works with `--piper-model` as well. If the hosted browser blocks local-network requests use the local app.

Speech recognition requires a supported browser, microphone permission and optionally its speech service. Chrome or Edge are recommended. The session stops or pauses if playback, recognition or AI generation fails. Language level comes from the current AI tutor target selection and the local learning memory. No real-time pronunciation scoring is claimed.

### Open-source dependencies and assets

- [TalkingHead](https://github.com/met4citizen/TalkingHead), MIT, Mika Suominen, pinned commit `7dfb8c08d76ade04d399c9f93347d606cfa426f1`; 3D pose, expressions, blinking and animation. [License](https://github.com/met4citizen/TalkingHead/blob/7dfb8c08d76ade04d399c9f93347d606cfa426f1/LICENSE).
- The TalkingHead `mpfb.glb` example avatar was created with Blender/MPFB and is listed by its author as CC0 in the upstream [README](https://github.com/met4citizen/TalkingHead/blob/7dfb8c08d76ade04d399c9f93347d606cfa426f1/README.md).
- [HeadAudio](https://github.com/met4citizen/HeadAudio), MIT, Mika Suominen, pinned commit `fda35c9b21197001787ddebdc877e0cd05ffc52e`; audio-driven visemes. [License](https://github.com/met4citizen/HeadAudio/blob/fda35c9b21197001787ddebdc877e0cd05ffc52e/LICENSE).
- [Three.js](https://github.com/mrdoob/three.js), MIT, version 0.186.0, WebGL rendering.
- [Piper TTS Web](https://github.com/Mintplex-Labs/piper-tts-web), MIT, pinned version `1.0.3`; local browser inference using ONNX Runtime Web and Piper phonemization WASM. The runtime and model are downloaded only for the neural fallback.
- Optional [Piper](https://github.com/OHF-Voice/piper1-gpl), installed separately by the learner; [Swedish NST medium voice](https://huggingface.co/rhasspy/piper-voices/tree/main/sv/sv_SE/nst/medium) trained by KBLab, dataset listed as CC0. No paid API or cloud TTS service is required for Piper.

The remote static modules and avatar are loaded from their pinned URLs; learner text and audio are not sent to these static asset hosts.

## GitHub Pages (bounabyazid)

The project is stored at https://github.com/bounabyazid/swedish-yki-coach. The frontend is served from `main` → `/docs` at https://bounabyazid.github.io/swedish-yki-coach/ after GitHub Pages finishes deploying the latest commit.

GitHub Pages is static hosting; it **does not execute Python or Ollama**. Browser AI and guided practice run without a backend, while the optional local mode supports larger models. Select Local Ollama only if you have started the bridge.

Optional: use the GitHub-hosted frontend with the local bridge:
```sh
python backend/server.py --github-origin https://bounabyazid.github.io
```
Copy the temporary bridge token printed in the terminal into the GitHub site's **AI tutor → Local Ollama → Connection settings → Bridge token**. Use **http://127.0.0.1:8000** as the backend address, then connect. Modern browsers may require local-network permission or block such connections; if this happens use the local site instead. The bridge listens only on loopback, allows the exact trusted GitHub Pages origin, requires a fresh session token for it, and does not expose Ollama directly. Never publish your token, change the bind address to 0.0.0.0, or expose the bridge via a public tunnel. A token expires when the bridge stops.

## Project structure
```
backend/
  coach.py          Prompt construction, structured output, Ollama request
  server.py         Loopback-only local HTTP and JSON API
  speech.py         Optional local Piper WAV synthesis
docs/
  index.html        Browser interface
  app.js            Guided curriculum, timers, vocabulary, progress
  ai.js             LLM coaching, conversation history, learning focus, connection
  lessons.js        Original YKI-style exercises
  style.css         Responsive layout
  avatar.js         3D avatar, lip-sync and hands-free turn-taking
  avatar.css        Virtual teacher layout and session controls
  browser-voice-worker.js  On-device Swedish neural voice fallback
  sofia.png         Tutor portrait fallback
  sofia-hello.wav   Bundled greeting
  .nojekyll
tests/
  test_coach.py     Unit and local HTTP fixture tests (not live inference)
  test_speech.py    Validation, synthesis fixture and local endpoint checks
  test_voice_session.js   Node voice-turn state fixture
  test_browser_voice.js   Node browser neural fallback fixture
start_windows.bat
README.md
```
The frontend greeting uses the name Yazid in app.js, and the introductory model in lessons.js. Edit these if you prefer a generic public website.

## Test
```sh
python -m unittest discover -s tests -v
node tests/test_voice_session.js  # optional, requires Node.js
node tests/test_browser_voice.js
node tests/test_direct_audio.js
node tests/test_connection.js
```
After starting the local server, check `http://127.0.0.1:8000/api/health`. It distinguishes whether Ollama is reachable and the requested model is installed. Real generation is only available after the local model is running; integration tests use a fixture server.

## Privacy and data
The Python bridge sends learner requests only to the loopback Ollama API. It does not expose provider keys, use cloud LLM APIs, or upload recordings. Browser-native speech recognition may use its own remote service. Practice and AI memory persist in local browser storage per site origin; clear them in the AI tutor or browser settings. Session tokens are kept in runtime memory, not stored in the repository. The local browser and GitHub-hosted browser origin have separate learner records.

Official test resources: https://www.oph.fi/en/education-and-qualifications/yki-test
