# Svenska med Sofia — local AI YKI agent

A real LLM-based Swedish YKI teaching application powered by Ollama on your computer. The Python backend constructs context-aware prompts and validates structured model responses. The avatar, exercises, timers, audio controls, and progress dashboard run in a browser. No OpenAI API key, paid API, or Python package installation is required.

## Quick start (Windows, macOS, Linux)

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
   On Windows you can use `py backend/server.py` or double-click `start_windows.bat`. On macOS/Linux use `python3 backend/server.py` if needed. If you downloaded the 8B model, run:
   ```sh
   python backend/server.py --model qwen3:8b
   ```
5. Open **http://127.0.0.1:8000/**, select **AI tutor**, press **Connect / check model**, and send your first question. Start from Basic A1–A2 and adjust the target as your skills grow.

## What makes the tutor an agent

- **Contextual coaching:** a system prompt constrains Sofia's role as a Swedish YKI tutor. The backend supplies your target level, skill, mode, recent conversation, completed practice and focus areas.
- **Dynamic lessons:** ask for a new speaking, reading, listening or writing task, or a timed YKI-style rehearsal. Model-generated tasks remain separate from practice answer keys.
- **Personal feedback:** enter your answer, or transcribe a speaking response, and receive strengths, specific corrections, explanations and a next step. A guided practice exercise can send its prompt and your answer to the live tutor.
- **Learning memory:** focus areas returned by the model are saved locally and supplied to future requests; this is lightweight client-side memory, not model training.
- **Voice and avatar:** Sofia has a portrait, a speaking indicator and Swedish browser text-to-speech. Recording and dictation depend on device/browser support. Dictation may use the browser provider's speech service.
- **Offline guided curriculum:** 36 original exercises across nine units and three difficulty bands, vocabulary, informal placement reading check, timers and self-review remain available even without a model.

The Qwen model is not a certified Swedish teacher. In particular, advanced grammar and stylistic assessments may contain errors. An LLM transcript review cannot judge pronunciation. Generated tasks and practice results are not official YKI questions or grades.

## GitHub Pages (bounabyazid)

1. Create a repository at https://github.com/new, owner `bounabyazid`, name `swedish-yki-coach`.
2. Extract the ZIP and upload/commit the project files, preserving the `docs/`, `backend/`, and `tests/` folders.
3. In repository **Settings → Pages**, choose **Deploy from a branch**, select `main` and **/docs**, and save.
4. The expected frontend URL is `https://bounabyazid.github.io/swedish-yki-coach/` after GitHub has deployed it.

GitHub Pages is static hosting; it **does not execute Python or Ollama**. The most reliable workflow is to run the backend locally and open the local address in the browser; this also keeps the responses on your own machine.

Optional: use the GitHub-hosted frontend with the local bridge:
```sh
python backend/server.py --github-origin https://bounabyazid.github.io
```
Copy the temporary bridge token printed in the terminal into the GitHub site's **AI tutor → Connection settings → Bridge token**. Use **http://127.0.0.1:8000** as the backend address, then connect. Modern browsers may require local-network permission or block such connections; if this happens use the local site instead. The bridge listens only on loopback, allows the exact trusted GitHub Pages origin, requires a fresh session token for it, and does not expose Ollama directly. Never publish your token, change the bind address to 0.0.0.0, or expose the bridge via a public tunnel. A token expires when the bridge stops.

## Project structure
```
backend/
  coach.py          Prompt construction, structured output, Ollama request
  server.py         Loopback-only local HTTP and JSON API
docs/
  index.html        Browser interface
  app.js            Guided curriculum, timers, vocabulary, progress
  ai.js             LLM coaching, conversation history, learning focus, connection
  lessons.js        Original YKI-style exercises
  style.css         Responsive layout
  sofia.png         Tutor portrait
  .nojekyll
tests/
  test_coach.py     Unit and local HTTP fixture tests (not live inference)
start_windows.bat
README.md
```
The frontend greeting uses the name Yazid in app.js, and the introductory model in lessons.js. Edit these if you prefer a generic public website.

## Test
```sh
python -m unittest discover -s tests -v
```
After starting the local server, check `http://127.0.0.1:8000/api/health`. It distinguishes whether Ollama is reachable and the requested model is installed. Real generation is only available after the local model is running; integration tests use a fixture server.

## Privacy and data
The Python bridge sends learner requests only to the loopback Ollama API. It does not expose provider keys, use cloud LLM APIs, or upload recordings. Browser-native speech recognition may use its own remote service. Practice and AI memory persist in local browser storage per site origin; clear them in the AI tutor or browser settings. Session tokens are kept in runtime memory, not stored in the repository. The local browser and GitHub-hosted browser origin have separate learner records.

Official test resources: https://www.oph.fi/en/education-and-qualifications/yki-test
