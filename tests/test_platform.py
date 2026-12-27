import os, tempfile, unittest, sys, io, zipfile, json
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"server"))
D=tempfile.TemporaryDirectory()
os.environ["MAGMA_DATA"]=D.name
os.environ["MAGMA_ORIGIN"]="http://testserver"
os.environ["MAGMA_REGISTRATION"]="open"
os.environ["MAGMA_SELF_PUBLISH"]="yes"
os.environ.pop("OPENAI_API_KEY",None)
from fastapi.testclient import TestClient
from app import app
from core import db,DATA
import scanner
def makezip(files):
    out=io.BytesIO()
    with zipfile.ZipFile(out,"w") as z:
        for name,value in files.items(): z.writestr(name,value)
    return out.getvalue()
class PlatformTest(unittest.TestCase):
    def setUp(self):
        from secrets import token_hex
        self.client=TestClient(app)
        self.client.headers["Origin"]="http://testserver"
        n="tester_"+token_hex(5)
        self.assertEqual(self.client.post("/api/register",json={"name":n,"password":"test-only-password-17"}).status_code,200)
        # Registration is rate limited; remove counters between tests.
        import app as a
        a.attempts.clear()
        g=self.client.post("/api/games",json={"title":"Testgame","description":"An independent test game","release_date":"2027-01-01"})
        self.assertEqual(g.status_code,200,g.text)
        self.gid=g.json()["id"]
    def create(self,filename,version="1.0",data=b"abc"):
        r=self.client.post("/api/games/"+self.gid+"/releases",json={"filename":filename,"version":version,"platform":"windows"})
        self.assertEqual(r.status_code,200,r.text);rid=r.json()["id"]
        u=self.client.put("/api/releases/"+rid+"/upload",content=data)
        self.assertEqual(u.status_code,200,u.text)
        return rid
    def test_release_gate_and_catalog(self):
        rid=self.create("Game.zip",data=makezip({"assets/readme.txt":b"hello"}))
        self.assertEqual(self.client.get("/api/download/"+rid).status_code,404)
        self.assertEqual(self.client.post("/api/releases/"+rid+"/publish").status_code,409)
        # Stub scanner only: exercises release-state and integrity logic, not antivirus detection.
        with patch("scanner.scan_tree",return_value=[]): self.assertTrue(scanner.process_once())
        row=self.client.get("/api/studio").json()[0]["releases"][0]
        self.assertEqual(row["state"],"ready")
        self.assertEqual(self.client.post("/api/releases/"+rid+"/publish").status_code,200)
        self.assertEqual(self.client.get("/api/download/"+rid).status_code,200)
        self.assertEqual(self.client.get("/api/artifact/"+rid).json()["sha256"],row["sha"])
        self.assertEqual(self.client.post("/api/library/"+self.gid).status_code,200)
        self.assertEqual(len(self.client.get("/api/library").json()),1)
        self.assertEqual(self.client.post("/api/releases/"+rid+"/revoke").status_code,200)
        self.assertEqual(self.client.get("/api/download/"+rid).status_code,404)
    def test_unsafe_zip_path_report(self):
        rid=self.create("Game.zip",data=makezip({"../escape.exe":b"evil"}))
        self.assertTrue(scanner.process_once())
        r=self.client.get("/api/studio").json()[0]["releases"][0]
        self.assertEqual(r["state"],"blocked");self.assertIn("../escape.exe",r["findings"][0]["file"])
        self.assertEqual(self.client.post("/api/releases/"+rid+"/publish").status_code,409)
    def test_missing_scanner_fails_closed(self):
        rid=self.create("Game.zip",data=makezip({"game.txt":b"sample"}))
        with patch("scanner.shutil.which",return_value=None): self.assertTrue(scanner.process_once())
        r=self.client.get("/api/studio").json()[0]["releases"][0]
        self.assertEqual(r["state"],"blocked");self.assertIn("ClamAV",r["findings"][0]["reason"])
    def test_update_is_scanned_again(self):
        data=makezip({"game.txt":b"sample"})
        first=self.create("Game.zip",version="1.0",data=data)
        with patch("scanner.scan_tree",return_value=[]): self.assertTrue(scanner.process_once())
        self.assertEqual(self.client.post("/api/releases/"+first+"/publish").status_code,200)
        second=self.create("Game.zip",version="1.1",data=data)
        findings=[{"file":"Game.zip / game.txt","reason":"TEST_SIGNATURE"}]
        with patch("scanner.scan_tree",return_value=findings): self.assertTrue(scanner.process_once())
        self.assertEqual(self.client.post("/api/releases/"+second+"/publish").status_code,409)
        self.assertEqual(self.client.get("/api/download/"+first).status_code,200)
        self.assertEqual(self.client.get("/api/download/"+second).status_code,404)
        rr=[r for r in self.client.get("/api/studio").json()[0]["releases"] if r["id"]==second][0]
        self.assertEqual(rr["findings"],findings)
    def test_unauthorized_and_csrf(self):
        rid=self.create("Game.zip",data=makezip({"game.txt":b"sample"}))
        other=TestClient(app);other.headers["Origin"]="http://testserver"
        self.assertEqual(other.post("/api/releases/"+rid+"/publish").status_code,401)
        self.assertEqual(self.client.post("/api/releases/"+rid+"/publish",headers={"Origin":"http://evil.test"}).status_code,403)
        # Consume queued file so other tests remain independent.
        with patch("scanner.scan_tree",return_value=[]): self.assertTrue(scanner.process_once())
if __name__=="__main__": unittest.main()
