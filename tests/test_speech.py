import base64, io, json, os, subprocess, sys, time, unittest, urllib.error, urllib.request, wave
from pathlib import Path
from unittest.mock import Mock
import socket

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"backend"))
from speech import LocalSpeech
from coach import request_messages

class SpeechTests(unittest.TestCase):
    def test_voice_turn_prompt_is_system_instruction(self):
        messages=request_messages({"message":"Jag bor i Finland.", "voice_turn":True, "mode":"mock","level":1})
        self.assertIn("LIVE SPOKEN SESSION",messages[0]["content"])
        self.assertIn("original YKI-style",messages[0]["content"])
        self.assertNotIn("LIVE SPOKEN SESSION",request_messages({"message":"Hej!"})[0]["content"])

    def test_disabled_and_invalid_speech(self):
        speech=LocalSpeech()
        self.assertFalse(speech.ready)
        for payload in ({},{"text":" "},{"text":"x"*3501},{"text":"Hej","rate":True},{"text":"Hej","rate":0.2},{"text":"Hej","rate":float("inf")}):
            with self.assertRaises(ValueError): speech.synthesize(payload)
        with self.assertRaises(RuntimeError): speech.synthesize({"text":"Hej"})

    def test_synthesis_fixture(self):
        speech=LocalSpeech()
        speech.voice=Mock()
        speech.config=Mock(return_value="configured")
        def fake_wav(text, wav, syn_config):
            self.assertEqual(text,"Hej!")
            self.assertEqual(syn_config,"configured")
            wav.setnchannels(1);wav.setsampwidth(2);wav.setframerate(22050)
            wav.writeframes(b"\x00\x00"*2205)
        speech.voice.synthesize_wav.side_effect=fake_wav
        result=speech.synthesize({"text":"Hej!", "rate":0.8})
        speech.config.assert_called_once_with(length_scale=1.25)
        self.assertEqual(result["format"],"wav")
        with wave.open(io.BytesIO(base64.b64decode(result["audio"])),"rb") as wav:
            self.assertEqual(wav.getframerate(),22050)
            self.assertEqual(wav.getnframes(),2205)

    def test_http_endpoint_disabled_and_origin_restriction(self):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1",0));port=sock.getsockname()[1]
        env=os.environ.copy();env["SOFIA_PIPER_MODEL"]=""
        proc=subprocess.Popen([sys.executable,str(ROOT/"backend"/"server.py"),"--port",str(port)],cwd=ROOT,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        url=f"http://127.0.0.1:{port}/api/speech"
        try:
            for _ in range(50):
                try:
                    with urllib.request.urlopen(f"http://127.0.0.1:{port}/",timeout=.3): break
                except (OSError,urllib.error.URLError):time.sleep(.1)
            else:self.fail("Local test server did not start")
            def status(payload,origin=None):
                headers={"Content-Type":"application/json"}
                if origin:headers["Origin"]=origin
                req=urllib.request.Request(url,data=json.dumps(payload).encode(),headers=headers)
                try:
                    with urllib.request.urlopen(req,timeout=3) as r:return r.status
                except urllib.error.HTTPError as e:return e.code
            self.assertEqual(status({"text":""}),400)
            self.assertEqual(status({"text":"Hej!"}),503)
            self.assertEqual(status({"text":"Hej!"},"https://example.com"),403)
        finally:
            proc.terminate();proc.wait(timeout=5)

if __name__=="__main__": unittest.main()
