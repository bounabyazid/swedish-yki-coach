"""Loopback launcher and GitHub bridge authentication checks (no real Ollama needed)."""
import io, json, os, socket, subprocess, sys, time, unittest, urllib.error, urllib.request
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch, Mock
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"backend"))
from server import prepare_ollama

class StartupTests(unittest.TestCase):
    def test_select_installed_smaller_model_only_when_enabled(self):
        c=Mock()
        c.model="qwen3:14b"
        c.health.side_effect=[{"reachable":True,"ready":False,"installed":["qwen3:8b"]},{"reachable":True,"ready":True,"installed":["qwen3:8b"]}]
        with redirect_stdout(io.StringIO()):
            self.assertTrue(prepare_ollama(c,auto_model=True)["ready"])
        self.assertEqual(c.model,"qwen3:8b")
        c.model="other:latest"
        c.health.side_effect=None
        c.health.return_value={"reachable":True,"ready":False,"installed":["qwen3:8b"]}
        with redirect_stdout(io.StringIO()):
            self.assertFalse(prepare_ollama(c,auto_model=False)["ready"])
        self.assertEqual(c.model,"other:latest")
    def test_start_loopback_only(self):
        c=Mock()
        c.model="qwen3:14b"
        c.health.side_effect=[{"reachable":False,"ready":False,"installed":[]},{"reachable":True,"ready":True,"installed":["qwen3:14b"]}]
        with patch("server.shutil.which",return_value="/test/ollama"),patch("server.subprocess.Popen") as popen,patch("server.time.sleep"),redirect_stdout(io.StringIO()):
            self.assertTrue(prepare_ollama(c,auto_start=True)["ready"])
            self.assertEqual(popen.call_args.args[0],["/test/ollama","serve"])
            self.assertEqual(popen.call_args.kwargs["env"]["OLLAMA_HOST"],"127.0.0.1:11434")
    def test_github_token_and_same_origin(self):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1",0));port=sock.getsockname()[1]
        origin="https://bounabyazid.github.io"
        proc=subprocess.Popen([sys.executable,str(ROOT/"backend"/"server.py"),"--port",str(port),"--github-origin",origin],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
        base=f"http://127.0.0.1:{port}"
        try:
            token=None
            for _ in range(10):
                line=proc.stdout.readline()
                if "Session token" in line:
                    token=line.rsplit(": ",1)[-1].strip()
                    break
            self.assertTrue(token)
            def request(method="GET",headers=None):
                req=urllib.request.Request(base+"/api/health",headers=headers or {},method=method)
                try:
                    with urllib.request.urlopen(req,timeout=8) as r:return r.status,r.headers
                except urllib.error.HTTPError as e:return e.code,e.headers
            self.assertEqual(request()[0],200)
            self.assertEqual(request(headers={"Origin":origin})[0],401)
            self.assertEqual(request(headers={"Origin":origin,"Authorization":"Bearer wrong"})[0],401)
            status,h=request(headers={"Origin":origin,"Authorization":"Bearer "+token})
            self.assertEqual(status,200);self.assertEqual(h["Access-Control-Allow-Origin"],origin)
            status,h=request("OPTIONS",{"Origin":origin,"Access-Control-Request-Method":"GET","Access-Control-Request-Headers":"authorization","Access-Control-Request-Private-Network":"true"})
            self.assertEqual(status,204);self.assertEqual(h["Access-Control-Allow-Private-Network"],"true")
            self.assertEqual(request(headers={"Origin":"https://example.com","Authorization":"Bearer "+token})[0],403)
        finally:
            proc.terminate();proc.wait(timeout=5);proc.stdout.close()

if __name__=="__main__":unittest.main()
