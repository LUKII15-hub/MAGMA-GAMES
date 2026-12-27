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
        self.assertEqual(self.client.post("/api/wishlist/"+self.gid).status_code,200)
        self.assertEqual(len(self.client.get("/api/wishlist").json()),1)
        self.assertEqual(self.client.delete("/api/wishlist/"+self.gid).status_code,200)
        self.assertEqual(self.client.get("/api/wishlist").json(),[])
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
    def test_daemon_preserves_scan_policy_and_fallback(self):
        with patch.dict(os.environ,{"MAGMA_CLAMD_CONFIG":"/app/clamd.conf"}), patch("scanner.shutil.which",return_value="/usr/bin/clamdscan"):
            command=scanner.scan_command(Path("/tmp/sample"))
            self.assertEqual(command[0],"clamdscan")
            self.assertIn("--config-file=/app/clamd.conf",command)
        with patch.dict(os.environ,{"MAGMA_CLAMD_CONFIG":""}), patch("scanner.shutil.which",return_value="/usr/bin/clamscan"):
            command=scanner.scan_command(Path("/tmp/sample"))
            self.assertEqual(command[0],"clamscan")
            self.assertIn("--alert-exceeds-max=yes",command)
            self.assertIn("--alert-encrypted=yes",command)
        config=(ROOT/"server"/"clamd.conf").read_text()
        for option in ("AlertExceedsMax yes","AlertEncrypted yes","MaxFileSize 512M","MaxScanSize 1024M","MaxFiles 4000","MaxRecursion 16"):
            self.assertIn(option,config)
        self.assertNotIn("TCPSocket",config)
    def test_verdict_available_before_optional_ai(self):
        rid=self.create("Game.zip",data=makezip({"game.txt":b"sample"}))
        def explain_after_commit(r,findings,sha):
            with db() as c:
                row=c.execute("SELECT state,ai_summary FROM releases WHERE id=?",(rid,)).fetchone()
                self.assertEqual(row["state"],"ready")
                self.assertIn("Keine Befunde",row["ai_summary"])
        with patch("scanner.scan_tree",return_value=[]), patch("scanner.queue_ai",side_effect=explain_after_commit) as explanation:
            self.assertTrue(scanner.process_once())
            explanation.assert_called_once()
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
    def test_account_block_revokes_sessions_and_unblock(self):
        import secrets
        name=self.client.get("/api/me").json()["name"]
        with db() as c: c.execute("UPDATE users SET admin=1 WHERE name=?",(name,))
        victim=TestClient(app);victim.headers["Origin"]="http://testserver"
        vname="victim_"+secrets.token_hex(4);pw="test-only-password-17"
        self.assertEqual(victim.post("/api/register",json={"name":vname,"password":pw}).status_code,200)
        self.assertEqual(victim.get("/api/admin/users").status_code,403)
        rows=self.client.get("/api/admin/users").json()
        v=next(x for x in rows if x["name"]==vname)
        a=next(x for x in rows if x["name"]==name)
        self.assertNotIn("password",v)
        self.assertEqual(self.client.post("/api/admin/users/"+a["id"]+"/block",json={"reason":"Test"}).status_code,409)
        self.assertEqual(self.client.post("/api/admin/users/"+v["id"]+"/block",json={"reason":"Test-Sperre"}).status_code,200)
        self.assertIsNone(victim.get("/api/me").json())
        self.assertEqual(victim.get("/api/session-state").json(),{"active":False,"blocked":True,"reason":"Test-Sperre"})
        self.assertEqual(victim.get("/api/library").status_code,401)
        response=victim.post("/api/login",json={"name":vname,"password":pw})
        self.assertEqual(response.status_code,403);self.assertEqual(response.json()["detail"],{"code":"ACCOUNT_BLOCKED","reason":"Test-Sperre"})
        self.assertEqual(self.client.post("/api/admin/users/"+v["id"]+"/unblock").status_code,200)
        self.assertFalse(victim.get("/api/session-state").json()["blocked"])
        self.assertEqual(victim.post("/api/login",json={"name":vname,"password":pw}).status_code,200)
        self.assertEqual(victim.get("/api/me").json()["name"],vname)
    def test_create_admin_forced_password_change(self):
        import secrets
        name=self.client.get("/api/me").json()["name"]
        new="newadmin_"+secrets.token_hex(4)
        temp="TempPasswordForTest23!"
        permanent="NewPasswordForTest987!"
        payload={"name":new,"password":temp}
        self.assertEqual(self.client.post("/api/admin/users/create-admin",json=payload).status_code,403)
        with db() as c: c.execute("UPDATE users SET admin=1 WHERE name=?",(name,))
        response=self.client.post("/api/admin/users/create-admin",json=payload)
        self.assertEqual(response.status_code,200,response.text)
        self.assertNotIn("password",response.json())
        second=TestClient(app);second.headers["Origin"]="http://testserver"
        r=second.post("/api/login",json={"name":new,"password":temp})
        self.assertTrue(r.json()["must_change_password"])
        self.assertEqual(second.get("/api/admin/users").status_code,403)
        self.assertEqual(second.get("/api/library").status_code,403)
        changed=second.post("/api/account/password",json={"current_password":temp,"new_password":permanent})
        self.assertEqual(changed.status_code,200,changed.text)
        self.assertIsNone(second.get("/api/me").json())
        self.assertEqual(second.post("/api/login",json={"name":new,"password":temp}).status_code,401)
        self.assertEqual(second.post("/api/login",json={"name":new,"password":permanent}).status_code,200)
        self.assertFalse(second.get("/api/me").json()["must_change_password"])
        self.assertEqual(second.get("/api/admin/users").status_code,200)
    def test_game_moderation_and_owner_delete(self):
        import secrets
        rid=self.create("Game.zip",data=makezip({"assets/readme.txt":b"hello"}))
        with patch("scanner.scan_tree",return_value=[]): self.assertTrue(scanner.process_once())
        self.assertEqual(self.client.post("/api/releases/"+rid+"/publish").status_code,200)
        other=TestClient(app); other.headers["Origin"]="http://testserver"
        name="moderator_"+secrets.token_hex(4)
        self.assertEqual(other.post("/api/register",json={"name":name,"password":"test-only-password-17"}).status_code,200)
        self.assertEqual(other.delete("/api/games/"+self.gid).status_code,404)
        self.assertEqual(other.get("/api/admin/games").status_code,403)
        self.assertEqual(other.post("/api/admin/games/"+self.gid+"/block",json={"reason":"Test"}).status_code,403)
        with db() as c:c.execute("UPDATE users SET admin=1 WHERE name=?",(name,))
        self.assertNotIn(self.gid,[g["id"] for g in other.get("/api/studio").json()])
        self.assertEqual(other.get("/api/admin/games/"+self.gid+"/releases").status_code,200)
        self.assertEqual(other.post("/api/admin/games/"+self.gid+"/block",json={"reason":"Review"}).status_code,200)
        self.assertEqual(self.client.get("/api/download/"+rid).status_code,404)
        self.assertEqual(self.client.get("/api/artifact/"+rid).status_code,404)
        self.assertNotIn(self.gid,[g["id"] for g in self.client.get("/api/catalog").json()])
        self.assertEqual(other.post("/api/admin/games/"+self.gid+"/unblock").status_code,200)
        self.assertEqual(self.client.get("/api/download/"+rid).status_code,200)
        self.assertEqual(self.client.delete("/api/games/"+self.gid).status_code,200)
        self.assertEqual(self.client.get("/api/download/"+rid).status_code,404)
        self.assertNotIn(self.gid,[g["id"] for g in self.client.get("/api/studio").json()])
    def test_payment_fail_closed_and_preserve_images(self):
        from PIL import Image
        pic=io.BytesIO()
        Image.new("RGB",(16,16),"red").save(pic,format="PNG")
        for kind in ("logo","banner"):
            self.assertEqual(self.client.put("/api/games/"+self.gid+"/image/"+kind,content=pic.getvalue()).status_code,200)
        before=self.client.get("/api/studio").json()[0]
        self.assertEqual(self.client.put("/api/games/"+self.gid,json={"title":"Paid","description":"Draft","release_date":"2027-01-01","price_cents":499}).status_code,200)
        after=self.client.get("/api/studio").json()[0]
        self.assertEqual(before["logo"],after["logo"]);self.assertEqual(before["banner"],after["banner"])
        rid=self.create("Game.zip",data=makezip({"assets/readme.txt":b"hello"}))
        with patch("scanner.scan_tree",return_value=[]): self.assertTrue(scanner.process_once())
        self.assertEqual(self.client.post("/api/releases/"+rid+"/publish").status_code,409)
        self.assertEqual(self.client.get("/api/download/"+rid).status_code,404)
        self.assertEqual(self.client.put("/api/games/"+self.gid,json={"title":"Free","description":"Draft","release_date":"2027-01-01","price_cents":0}).status_code,200)
        self.assertEqual(self.client.post("/api/releases/"+rid+"/publish").status_code,200)
    def test_upload_limit_config(self):
        config=self.client.get("/api/config").json()
        self.assertEqual(config["platform_max_upload"],100_000_000_000)
        self.assertLessEqual(config["max_upload"],512*1024*1024)
        self.assertFalse(config["payments_available"])
    def test_launcher_and_sidebar(self):
        self.assertIn("MAGMA GAMES",self.client.get("/launcher.html").text)
        self.assertIn('data-page="wishlist"',self.client.get("/").text)
        self.assertIn('data-page="admin"',self.client.get("/").text)
if __name__=="__main__": unittest.main()
