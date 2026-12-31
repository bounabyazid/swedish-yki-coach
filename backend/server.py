"""Local web server + restricted AI proxy. Never exposes Ollama on the network."""
from __future__ import annotations
import argparse, hmac, json, os, secrets, threading, shutil, subprocess, time, webbrowser
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse
from coach import OllamaCoach
from speech import LocalSpeech

ROOT=Path(__file__).resolve().parents[1]

def prepare_ollama(coach, auto_start=False, auto_model=False):
    """Check loopback Ollama; optionally start the installed daemon, never download a model."""
    health=coach.health()
    if auto_start and not health["reachable"]:
        ollama=shutil.which("ollama")
        if not ollama and os.name=="nt":
            candidate=Path(os.environ.get("LOCALAPPDATA",""))/"Programs"/"Ollama"/"ollama.exe"
            if candidate.is_file(): ollama=str(candidate)
        if ollama:
            try:
                env={**os.environ,"OLLAMA_HOST":"127.0.0.1:11434"}
                subprocess.Popen([ollama,"serve"],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,env=env)
                print("Starting local Ollama...",flush=True)
                for _ in range(20):
                    time.sleep(.5)
                    health=coach.health()
                    if health["reachable"]: break
            except OSError as exc: print(f"Could not start Ollama: {exc}",flush=True)
        else: print("Ollama was not found. Install it from https://ollama.com/download and restart Sofia.",flush=True)
    if auto_model and health["reachable"] and not health["ready"] and "qwen3:8b" in health["installed"]:
        coach.model="qwen3:8b"
        health=coach.health()
    if health["ready"]:
        print(f"Ollama connected. Model: {coach.model}",flush=True)
    elif health["reachable"]:
        print(f"Model {coach.model} is not installed. Run 'ollama pull {coach.model}' in a terminal, or choose another installed model with --model. For a smaller option, run 'ollama pull qwen3:8b' and restart the Windows launcher.",flush=True)
    else:
        print("Ollama is not reachable yet. Start Ollama and click Connect / check model in Sofia.",flush=True)
    return health

def main():
    parser=argparse.ArgumentParser(description="Run Sofia with a local Ollama model.")
    parser.add_argument("--model", default=None, help="Ollama model (default: OLLAMA_MODEL or qwen3:14b).")
    parser.add_argument("--port",type=int,default=8000)
    parser.add_argument("--open-browser", action="store_true", help="Open the local AI tutor after starting the bridge.")
    parser.add_argument("--start-ollama", action="store_true", help="Start locally installed Ollama if it is not already running.")
    parser.add_argument("--auto-model", action="store_true", help="Use the installed qwen3:8b model when the default is missing.")
    parser.add_argument("--github-origin",default="",help="Optional exact origin, e.g. https://bounabyazid.github.io. Enables authenticated cross-origin AI calls from the GitHub Pages frontend.")
    parser.add_argument("--piper-model", default=os.environ.get("SOFIA_PIPER_MODEL", ""), help="Optional Swedish Piper ONNX model (with adjacent .onnx.json).")
    args=parser.parse_args()
    if args.github_origin and args.github_origin!="https://bounabyazid.github.io":
        parser.error("Use exactly https://bounabyazid.github.io for this personal GitHub Pages project; edit source for another owner.")
    coach=OllamaCoach(model=args.model or os.environ.get("OLLAMA_MODEL","qwen3:14b"))
    if args.start_ollama or args.auto_model: prepare_ollama(coach,args.start_ollama,args.auto_model and not args.model and not os.environ.get("OLLAMA_MODEL"))
    default_voice=ROOT/"voices"/"sv_SE-nst-medium.onnx"
    voice=LocalSpeech(Path(args.piper_model).expanduser() if args.piper_model else default_voice if default_voice.is_file() else None)
    github_token=secrets.token_urlsafe(32) if args.github_origin else ""
    local_origins={f"http://127.0.0.1:{args.port}",f"http://localhost:{args.port}"}
    # One active model request limits memory pressure on a local computer.
    gate=threading.BoundedSemaphore(1)
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self,*a,**kw): super().__init__(*a,directory=str(ROOT/"docs"),**kw)
        def end_headers(self):
            self.send_header("X-Content-Type-Options","nosniff")
            self.send_header("Referrer-Policy","no-referrer")
            if self.path.startswith("/api/"): self.send_header("Cache-Control","no-store")
            super().end_headers()
        def origin_allowed(self):
            origin=self.headers.get("Origin","")
            return origin in local_origins or (bool(args.github_origin) and origin==args.github_origin)
        def auth_allowed(self):
            origin=self.headers.get("Origin","")
            # Same-origin UI or local API clients; remote sites require the rotating token.
            if origin in local_origins or not origin: return True
            return bool(args.github_origin and origin==args.github_origin and hmac.compare_digest(self.headers.get("Authorization",""),"Bearer "+github_token))
        def emit(self,status,body):
            b=json.dumps(body,ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            origin=self.headers.get("Origin","")
            if origin and self.origin_allowed():
                self.send_header("Access-Control-Allow-Origin",origin)
                self.send_header("Vary","Origin")
            self.send_header("Content-Type","application/json; charset=utf-8");self.send_header("Content-Length",str(len(b)));self.end_headers();self.wfile.write(b)
        def host_allowed(self):
            return self.headers.get("Host","").lower() in {f"127.0.0.1:{args.port}",f"localhost:{args.port}"}
        def do_OPTIONS(self):
            if not self.host_allowed() or not self.origin_allowed() or urlparse(self.path).path not in ("/api/coach","/api/health","/api/speech"):
                self.emit(403,{"error":"Origin or host not permitted."}); return
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin",self.headers["Origin"])
            self.send_header("Access-Control-Allow-Methods","GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers","Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Private-Network","true")
            self.send_header("Vary","Origin")
            self.end_headers()
        def do_GET(self):
            if not self.host_allowed(): self.emit(403,{"error":"Host not permitted."});return
            if urlparse(self.path).path=="/api/health":
                if self.headers.get("Origin") and not self.origin_allowed(): self.emit(403,{"error":"Origin not permitted."});return
                if not self.auth_allowed(): self.emit(401,{"error":"Local bridge token required."});return
                self.emit(200,{**coach.health(),"voice_ready":voice.ready,"voice_engine":"piper" if voice.ready else "browser"});return
            if self.path.startswith("/api/"): self.emit(404,{"error":"Not found."});return
            super().do_GET()
        def do_POST(self):
            if not self.host_allowed() or not self.origin_allowed() and self.headers.get("Origin"):
                self.emit(403,{"error":"Origin or host not permitted."});return
            route=urlparse(self.path).path
            if route not in ("/api/coach","/api/speech"): self.emit(404,{"error":"Not found."});return
            if not self.auth_allowed(): self.emit(401,{"error":"Local bridge token required."});return
            if self.headers.get("Content-Type","").split(";")[0]!="application/json":
                self.emit(415,{"error":"Only JSON requests are accepted."});return
            try:
                n=int(self.headers.get("Content-Length","0"))
                if not 0<n<=64_000: self.emit(413,{"error":"Request too large."});return
                payload=json.loads(self.rfile.read(n))
                if not isinstance(payload,dict): raise ValueError("Invalid request.")
            except (ValueError,json.JSONDecodeError): self.emit(400,{"error":"Invalid JSON object."});return
            if route=="/api/speech":
                try: self.emit(200,voice.synthesize(payload))
                except ValueError as e: self.emit(400,{"error":str(e)})
                except RuntimeError as e: self.emit(503,{"error":str(e)})
                return
            if not gate.acquire(blocking=False): self.emit(429,{"error":"Sofia is already generating a response. Wait until it finishes."});return
            try:
                self.emit(200,coach.answer(payload))
            except ValueError as e: self.emit(400,{"error":str(e)})
            except RuntimeError as e: self.emit(503,{"error":str(e)})
            finally: gate.release()
        def log_message(self,fmt,*args_):
            # Logs method/path/status only, not learner text.
            super().log_message(fmt,*args_)
    try:
        srv=ThreadingHTTPServer(("127.0.0.1",args.port),Handler)
    except OSError as exc:
        print(f"Could not start the Sofia bridge on port {args.port}: {exc}. If Sofia is already running, open http://127.0.0.1:{args.port}/#ai. Otherwise stop the conflicting program or use --port.",flush=True)
        return
    print(f"\nSofia is ready at http://127.0.0.1:{args.port}/\nModel: {coach.model}",flush=True)
    print("Swedish speech: "+("local Piper ready" if voice.ready else voice.error+" Browser voice remains available."), flush=True)
    if github_token:
        print(f"Optional GitHub Pages bridge: {args.github_origin}\nSession token (enter in Sofia's connection settings, don't commit): {github_token}",flush=True)
    if args.open_browser:
        url=f"http://127.0.0.1:{args.port}/#ai"
        print(f"Opening Sofia at {url}. Keep this terminal open while using the AI tutor.",flush=True)
        threading.Thread(target=lambda: webbrowser.open(url), daemon=True).start()
    try: srv.serve_forever()
    except KeyboardInterrupt: pass
    finally: srv.server_close()
if __name__=="__main__": main()
