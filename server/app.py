import os, json, re, secrets, time, threading, shutil
from collections import defaultdict, deque
from datetime import date
from pathlib import Path
from fastapi import FastAPI, Request, HTTPException, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from PIL import Image, ImageOps
from io import BytesIO
from core import *
app=FastAPI(title="MAGMA GAMES",docs_url=None,redoc_url=None,openapi_url=None)
init()
PUBLIC_ORIGIN=os.environ.get("MAGMA_ORIGIN","http://127.0.0.1:8080").rstrip("/")
SECURE=PUBLIC_ORIGIN.startswith("https://")
attempts=defaultdict(deque)
lock=threading.Lock()
def rate(req, tag,limit,seconds):
    ip=req.client.host if req.client else "unknown"
    key=(tag,ip)
    with lock:
        q=attempts[key]; t=time.monotonic()
        while q and t-q[0]>seconds: q.popleft()
        if len(q)>=limit: raise HTTPException(429,"Zu viele Anfragen. Bitte warten.")
        q.append(t)
        if len(attempts)>10000:
            for k in list(attempts)[:1000]:
                if not attempts[k] or t-attempts[k][-1]>3600: attempts.pop(k,None)
@app.middleware("http")
async def protection(request,call_next):
    if request.method not in ("GET","HEAD","OPTIONS"):
        if request.headers.get("origin")!=PUBLIC_ORIGIN:
            return Response("Ungültiger Ursprung",status_code=403)
    response=await call_next(request)
    response.headers["X-Content-Type-Options"]="nosniff"
    response.headers["Referrer-Policy"]="no-referrer"
    response.headers["X-Frame-Options"]="DENY"
    response.headers["Content-Security-Policy"]="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    if SECURE: response.headers["Strict-Transport-Security"]="max-age=31536000"
    if request.url.path.startswith("/api"): response.headers["Cache-Control"]="no-store"
    return response
def user(req,required=True,allow_password_change=False):
    t=req.cookies.get("magma_session","")
    with db() as c:
        u=c.execute("SELECT u.* FROM users u JOIN sessions s ON s.uid=u.id WHERE s.token=? AND s.expires>? AND u.blocked=0",(hashlib.sha256(t.encode()).hexdigest(),now())).fetchone()
    if not u and required: raise HTTPException(401,"Bitte anmelden.")
    if u and u["must_change_password"] and not allow_password_change: raise HTTPException(403,"Bitte ändere zuerst dein temporäres Passwort.")
    return u
def own(c,gid,u):
    g=c.execute("SELECT * FROM games WHERE id=? AND deleted=0",(gid,)).fetchone()
    if not g or (g["owner"]!=u["id"] and not u["admin"]): raise HTTPException(404,"Spiel nicht gefunden")
    return g
class Login(BaseModel):
    name: str=Field(min_length=3,max_length=32)
    password: str=Field(min_length=10,max_length=128)
class SignIn(BaseModel):
    name: str=Field(min_length=3,max_length=32)
    password: str=Field(min_length=1,max_length=128)
class AdminCreate(BaseModel):
    name: str=Field(min_length=3,max_length=32)
    password: str=Field(min_length=12,max_length=128)
class PasswordChange(BaseModel):
    current_password: str=Field(min_length=1,max_length=128)
    new_password: str=Field(min_length=12,max_length=128)
class BlockRequest(BaseModel):
    reason: str=Field(default="",max_length=300)
class Game(BaseModel):
    title: str=Field(min_length=1,max_length=100)
    description: str=Field(max_length=4000)
    release_date: date
    price_cents: int=Field(default=0,ge=0,le=1_000_000)
class Release(BaseModel):
    version: str=Field(min_length=1,max_length=40)
    platform: str
    filename: str
    target: str="original"
    entry: str=Field(default="",max_length=200)
def login_cookie(r,u):
    token=secrets.token_urlsafe(32)
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        c.execute("DELETE FROM sessions WHERE expires<?",(now(),))
        c.execute("DELETE FROM blocked_sessions WHERE expires<?",(now(),))
        fresh=c.execute("SELECT blocked,block_reason,must_change_password FROM users WHERE id=?",(u["id"],)).fetchone()
        if not fresh or fresh["blocked"]:
            raise HTTPException(403,{"code":"ACCOUNT_BLOCKED","reason":fresh["block_reason"] if fresh and fresh["block_reason"] else "Durch die Administration gesperrt."})
        c.execute("INSERT INTO sessions VALUES(?,?,?)",(hashlib.sha256(token.encode()).hexdigest(),u["id"],now()+7*86400))
    r.set_cookie("magma_session",token,httponly=True,secure=SECURE,samesite="strict",max_age=7*86400,path="/")
    return {"name":u["name"],"admin":bool(u["admin"]),"must_change_password":bool(fresh["must_change_password"])}
@app.post("/api/register")
def register(v:Login,req:Request,response:Response):
    rate(req,"register",6,3600)
    if os.environ.get("MAGMA_REGISTRATION","closed")!="open": raise HTTPException(403,"Registrierung derzeit geschlossen. Betreiber kann sie aktivieren.")
    if not re.fullmatch(r"[A-Za-z0-9_.-]+",v.name): raise HTTPException(400,"Ungültiger Benutzername.")
    with db() as c:
        try: c.execute("INSERT INTO users(id,name,password,admin) VALUES(?,?,?,0)",(uid(),v.name,password_hash(v.password)))
        except sqlite3.IntegrityError: raise HTTPException(409,"Name bereits vergeben.")
        u=c.execute("SELECT * FROM users WHERE name=?",(v.name,)).fetchone()
    return login_cookie(response,u)
@app.post("/api/login")
def login(v:SignIn,req:Request,response:Response):
    rate(req,"login",12,300)
    with db() as c: u=c.execute("SELECT * FROM users WHERE name=? COLLATE NOCASE",(v.name,)).fetchone()
    if not u or not password_ok(v.password,u["password"]): raise HTTPException(401,"Anmeldung fehlgeschlagen.")
    return login_cookie(response,u)
@app.post("/api/logout")
def logout(req:Request,response:Response):
    t=req.cookies.get("magma_session","")
    with db() as c:
        hashed=hashlib.sha256(t.encode()).hexdigest()
        c.execute("DELETE FROM sessions WHERE token=?",(hashed,))
        c.execute("DELETE FROM blocked_sessions WHERE token=?",(hashed,))
    response.delete_cookie("magma_session",path="/")
    return {"ok":True}
@app.get("/api/me")
def me(req:Request):
    u=user(req,False,allow_password_change=True)
    return {"name":u["name"],"admin":bool(u["admin"]),"must_change_password":bool(u["must_change_password"])} if u else None
@app.get("/api/session-state")
def session_state(req:Request):
    t=req.cookies.get("magma_session","")
    if not t:return {"active":False,"blocked":False}
    hashed=hashlib.sha256(t.encode()).hexdigest()
    with db() as c:
        blocked=c.execute("SELECT u.block_reason FROM blocked_sessions s JOIN users u ON u.id=s.uid WHERE s.token=? AND s.expires>? AND u.blocked=1",(hashed,now())).fetchone()
        if blocked:return {"active":False,"blocked":True,"reason":blocked["block_reason"] or "Durch die Administration gesperrt."}
        active=c.execute("SELECT 1 FROM sessions s JOIN users u ON u.id=s.uid WHERE s.token=? AND s.expires>? AND u.blocked=0",(hashed,now())).fetchone()
        return {"active":bool(active),"blocked":False}
def require_admin(req):
    u=user(req)
    if not u["admin"]: raise HTTPException(403,"Nur Administratoren.")
    return u
@app.get("/api/admin/users")
def admin_users(req:Request):
    require_admin(req)
    with db() as c:
        return [dict(r) for r in c.execute("SELECT id,name,admin,blocked,block_reason,blocked_at,must_change_password FROM users ORDER BY name COLLATE NOCASE")]
@app.post("/api/admin/users/create-admin")
def create_admin(v:AdminCreate,req:Request):
    require_admin(req)
    rate(req,"create-admin",10,3600)
    if not re.fullmatch(r"[A-Za-z0-9_.-]+",v.name): raise HTTPException(400,"Ungültiger Benutzername.")
    with db() as c:
        try:
            c.execute("INSERT INTO users(id,name,password,admin,must_change_password) VALUES(?,?,?,1,1)",(uid(),v.name,password_hash(v.password)))
        except sqlite3.IntegrityError:
            raise HTTPException(409,"Name bereits vergeben.")
    return {"name":v.name,"must_change_password":True}
@app.post("/api/account/password")
def change_password(v:PasswordChange,req:Request,response:Response):
    u=user(req,allow_password_change=True)
    rate(req,"password-change",10,300)
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        row=c.execute("SELECT password,blocked FROM users WHERE id=?",(u["id"],)).fetchone()
        if not row or row["blocked"]: raise HTTPException(403,"Konto gesperrt.")
        if not password_ok(v.current_password,row["password"]): raise HTTPException(400,"Aktuelles Passwort ist falsch.")
        if v.current_password==v.new_password: raise HTTPException(400,"Das neue Passwort muss sich vom bisherigen unterscheiden.")
        c.execute("UPDATE users SET password=?,must_change_password=0 WHERE id=?",(password_hash(v.new_password),u["id"]))
        c.execute("DELETE FROM sessions WHERE uid=?",(u["id"],))
    response.delete_cookie("magma_session",path="/")
    return {"ok":True}
@app.post("/api/admin/users/{target_id}/block")
def block_user(target_id:str,v:BlockRequest,req:Request):
    admin=require_admin(req)
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        target=c.execute("SELECT id,admin FROM users WHERE id=?",(target_id,)).fetchone()
        if not target: raise HTTPException(404,"Konto nicht gefunden.")
        if target["id"]==admin["id"] or target["admin"]: raise HTTPException(409,"Administratorkonten sind vor Sperrungen geschützt.")
        c.execute("UPDATE users SET blocked=1,block_reason=?,blocked_at=? WHERE id=?",(v.reason.strip() or "Durch die Administration gesperrt.",now(),target_id))
        c.execute("DELETE FROM blocked_sessions WHERE expires<?",(now(),))
        c.execute("INSERT OR REPLACE INTO blocked_sessions(token,uid,expires) SELECT token,uid,expires FROM sessions WHERE uid=? AND expires>?",(target_id,now()))
        c.execute("DELETE FROM sessions WHERE uid=?",(target_id,))
    return {"ok":True}
@app.post("/api/admin/users/{target_id}/unblock")
def unblock_user(target_id:str,req:Request):
    require_admin(req)
    with db() as c:
        if c.execute("UPDATE users SET blocked=0,block_reason=NULL,blocked_at=NULL WHERE id=?",(target_id,)).rowcount!=1:
            raise HTTPException(404,"Konto nicht gefunden.")
        c.execute("DELETE FROM blocked_sessions WHERE uid=?",(target_id,))
    return {"ok":True}
def game_json(c,g):
    r=c.execute("SELECT * FROM releases WHERE game=? AND state='published' ORDER BY published_at DESC",(g["id"],)).fetchall()
    return {**{k:g[k] for k in ("id","title","description","release_date","logo","banner","price_cents")},"releases":[public_release(x) for x in r]}
@app.get("/api/catalog")
def catalog():
    with db() as c:
        rows=c.execute("SELECT * FROM games WHERE deleted=0 AND blocked=0 AND price_cents=0 AND EXISTS (SELECT 1 FROM releases WHERE game=games.id AND state='published') ORDER BY created DESC").fetchall()
        return [game_json(c,g) for g in rows]
@app.get("/api/library")
def library(req:Request):
    u=user(req)
    with db() as c:
        return [game_json(c,g) for g in c.execute("SELECT games.* FROM games JOIN library ON game=games.id WHERE uid=? AND games.deleted=0 AND games.blocked=0 AND games.price_cents=0",(u["id"],))]
@app.post("/api/library/{gid}")
def add_library(gid:str,req:Request):
    u=user(req)
    with db() as c:
        if not c.execute("SELECT 1 FROM releases r JOIN games g ON g.id=r.game WHERE r.game=? AND r.state='published' AND g.deleted=0 AND g.blocked=0 AND g.price_cents=0",(gid,)).fetchone(): raise HTTPException(404,"Nicht veröffentlicht")
        c.execute("INSERT OR IGNORE INTO library VALUES(?,?)",(u["id"],gid))
    return {"ok":True}
@app.delete("/api/library/{gid}")
def remove_library(gid:str,req:Request):
    u=user(req)
    with db() as c: c.execute("DELETE FROM library WHERE uid=? AND game=?",(u["id"],gid))
    return {"ok":True}
@app.get("/api/wishlist")
def wishlist(req:Request):
    u=user(req)
    with db() as c:
        return [game_json(c,g) for g in c.execute("SELECT games.* FROM games JOIN wishlist ON game=games.id WHERE uid=? AND games.deleted=0 AND games.blocked=0 AND games.price_cents=0",(u["id"],))]
@app.post("/api/wishlist/{gid}")
def add_wishlist(gid:str,req:Request):
    u=user(req)
    with db() as c:
        if not c.execute("SELECT 1 FROM releases r JOIN games g ON g.id=r.game WHERE r.game=? AND r.state='published' AND g.deleted=0 AND g.blocked=0 AND g.price_cents=0",(gid,)).fetchone(): raise HTTPException(404,"Nicht veröffentlicht")
        c.execute("INSERT OR IGNORE INTO wishlist VALUES(?,?)",(u["id"],gid))
    return {"ok":True}
@app.delete("/api/wishlist/{gid}")
def remove_wishlist(gid:str,req:Request):
    u=user(req)
    with db() as c: c.execute("DELETE FROM wishlist WHERE uid=? AND game=?",(u["id"],gid))
    return {"ok":True}
@app.get("/api/studio")
def studio(req:Request):
    u=user(req)
    with db() as c:
        games=c.execute("SELECT * FROM games WHERE deleted=0 AND owner=? ORDER BY created DESC",(u["id"],)).fetchall()
        return [{**dict(g),"releases":[{**dict(r),"findings":json.loads(r["findings"] or "[]")} for r in c.execute("SELECT * FROM releases WHERE game=? ORDER BY created DESC",(g["id"],))]} for g in games]
@app.post("/api/games")
def create_game(v:Game,req:Request):
    u=user(req); rate(req,"game",20,3600); gid=uid()
    with db() as c:
        c.execute("INSERT INTO games(id,owner,title,description,release_date,created,price_cents) VALUES(?,?,?,?,?,?,?)",(gid,u["id"],v.title,v.description,v.release_date.isoformat(),now(),v.price_cents))
    return {"id":gid}
@app.put("/api/games/{gid}")
def update_game(gid:str,v:Game,req:Request):
    u=user(req)
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        own(c,gid,u)
        if v.price_cents and c.execute("SELECT 1 FROM releases WHERE game=? AND state='published'",(gid,)).fetchone():
            raise HTTPException(409,"Ziehe veröffentlichte kostenlose Versionen zuerst zurück, bevor du einen Preis festlegst.")
        c.execute("UPDATE games SET title=?,description=?,release_date=?,price_cents=? WHERE id=?",(v.title,v.description,v.release_date.isoformat(),v.price_cents,gid))
    return {"ok":True}
@app.get("/api/config")
def config():
    return {"max_upload":MAX_UPLOAD,"platform_max_upload":PLATFORM_MAX_UPLOAD,"payments_available":False}
@app.get("/api/admin/games")
def admin_games(req:Request):
    require_admin(req)
    with db() as c:
        return [dict(r) for r in c.execute("""SELECT g.id,g.title,g.logo,g.banner,g.blocked,g.block_reason,g.price_cents,g.release_date,u.name AS owner_name,
            (SELECT COUNT(*) FROM releases r WHERE r.game=g.id AND r.state='published') AS published_count
            FROM games g JOIN users u ON g.owner=u.id WHERE g.deleted=0 ORDER BY g.created DESC""")]
@app.get("/api/admin/games/{gid}/releases")
def admin_game_releases(gid:str,req:Request):
    u=require_admin(req)
    with db() as c:
        g=own(c,gid,u)
        return {**dict(g),"releases":[{**dict(r),"findings":json.loads(r["findings"] or "[]")} for r in c.execute("SELECT * FROM releases WHERE game=? ORDER BY created DESC",(gid,))]}
@app.post("/api/admin/games/{gid}/block")
def block_game(gid:str,v:BlockRequest,req:Request):
    require_admin(req)
    reason=v.reason.strip()
    if not reason: raise HTTPException(400,"Bitte einen Sperrgrund angeben.")
    with db() as c:
        if c.execute("UPDATE games SET blocked=1,block_reason=? WHERE id=? AND deleted=0",(reason,gid)).rowcount!=1:
            raise HTTPException(404,"Spiel nicht gefunden.")
    return {"ok":True}
@app.post("/api/admin/games/{gid}/unblock")
def unblock_game(gid:str,req:Request):
    require_admin(req)
    with db() as c:
        if c.execute("UPDATE games SET blocked=0,block_reason=NULL WHERE id=? AND deleted=0",(gid,)).rowcount!=1:
            raise HTTPException(404,"Spiel nicht gefunden.")
    return {"ok":True}
@app.delete("/api/games/{gid}")
def delete_game(gid:str,req:Request):
    u=user(req)
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        own(c,gid,u)
        # Logical deletion cannot race an active scanner or upload; public access stops immediately.
        c.execute("UPDATE games SET deleted=1 WHERE id=?",(gid,))
        c.execute("DELETE FROM library WHERE game=?",(gid,))
        c.execute("DELETE FROM wishlist WHERE game=?",(gid,))
    return {"ok":True}
@app.put("/api/games/{gid}/image/{kind}")
async def upload_image(gid:str,kind:str,req:Request):
    u=user(req)
    if kind not in ("logo","banner"): raise HTTPException(400,"Ungültiger Bildtyp")
    with db() as c: own(c,gid,u)
    data=bytearray()
    async for b in req.stream():
        data.extend(b)
        if len(data)>8*1024*1024: raise HTTPException(413,"Bild zu groß")
    try:
        Image.MAX_IMAGE_PIXELS=16_000_000
        with Image.open(BytesIO(data),formats=["PNG","JPEG","WEBP"]) as im:
            if im.width*im.height>16_000_000: raise ValueError()
            im=ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((1800,1000) if kind=="banner" else (500,500))
            name=uid()+".jpg"; im.save(DATA/"images"/name,quality=88)
    except Exception: raise HTTPException(400,"Ungültiges Bild")
    with db() as c:
        c.execute(f"UPDATE games SET {kind}=? WHERE id=?",("/media/"+name,gid))
    return {"url":"/media/"+name}
@app.post("/api/games/{gid}/releases")
def release(gid:str,v:Release,req:Request):
    u=user(req)
    if not valid_filename(v.filename) or v.platform not in ("windows","macos","linux","android","ios","other"): raise HTTPException(400,"Ungültiger Dateiname oder Plattform")
    if v.target not in ("original","exe") or (v.target=="exe" and (Path(v.filename).suffix.lower()!=".zip" or v.platform!="windows" or not v.entry.lower().endswith(".exe"))): raise HTTPException(400,"EXE-Builder benötigt Windows-ZIP mit EXE-Startdatei.")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._+-]{0,39}",v.version): raise HTTPException(400,"Ungültige Version")
    rid=uid()
    with db() as c:
        own(c,gid,u)
        if c.execute("SELECT count(*) FROM releases r JOIN games g ON g.id=r.game WHERE g.owner=? AND g.deleted=0 AND r.state IN ('awaiting','uploading','queued','scanning')",(u["id"],)).fetchone()[0]>=5: raise HTTPException(429,"Zu viele offene Uploads")
        try: c.execute("INSERT INTO releases(id,game,version,platform,filename,source,target,entry,state,findings,sha,size,created,published_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)",(rid,gid,v.version,v.platform,v.filename,rid,v.target,v.entry,"awaiting","[]",None,0,now()))
        except sqlite3.IntegrityError: raise HTTPException(409,"Version und Plattform existieren bereits. Verwende eine neue Versionsnummer.")
    return {"id":rid}
@app.put("/api/releases/{rid}/upload")
async def upload(rid:str,req:Request):
    u=user(req)
    content_length=req.headers.get("content-length")
    if content_length:
        try: declared=int(content_length)
        except ValueError: raise HTTPException(400,"Ungültige Dateigröße")
        if declared>MAX_UPLOAD: raise HTTPException(413,"Datei überschreitet das aktuelle Scan- und Uploadlimit.")
        if declared>0 and shutil.disk_usage(DATA).free-declared<1024**3: raise HTTPException(507,"Nicht genügend freier Serverspeicher.")
    with db() as c:
        r=c.execute("SELECT * FROM releases WHERE id=?",(rid,)).fetchone()
        if not r: raise HTTPException(404,"Release nicht gefunden")
        own(c,r["game"],u)
        if c.execute("UPDATE releases SET state='uploading' WHERE id=? AND state='awaiting'",(rid,)).rowcount!=1: raise HTTPException(409,"Upload bereits vorhanden")
    p=DATA/"incoming"/(rid+".part"); total=0
    try:
        with p.open("xb") as f:
            async for chunk in req.stream():
                total+=len(chunk)
                if total>MAX_UPLOAD: raise HTTPException(413,"Datei zu groß")
                if shutil.disk_usage(DATA).free-len(chunk)<1024**3: raise HTTPException(507,"Nicht genügend freier Serverspeicher.")
                f.write(chunk)
        if total==0: raise HTTPException(400,"Datei leer")
        p.rename(DATA/"incoming"/rid)
        with db() as c: c.execute("UPDATE releases SET state='queued',size=? WHERE id=?",(total,rid))
    except BaseException:
        p.unlink(missing_ok=True)
        with db() as c: c.execute("UPDATE releases SET state='awaiting' WHERE id=? AND state='uploading'",(rid,))
        raise
    return {"state":"queued"}
@app.post("/api/releases/{rid}/publish")
def publish(rid:str,req:Request):
    u=user(req)
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        r=c.execute("SELECT * FROM releases WHERE id=?",(rid,)).fetchone()
        if not r: raise HTTPException(404,"Release nicht gefunden")
        g=own(c,r["game"],u)
        if g["blocked"]: raise HTTPException(403,"Spiel von der Administration gesperrt.")
        if g["price_cents"]: raise HTTPException(409,"Zahlungen sind noch nicht eingerichtet. Kostenpflichtige Spiele können nicht veröffentlicht werden.")
        if not u["admin"] and os.environ.get("MAGMA_SELF_PUBLISH","no")!="yes": raise HTTPException(403,"Bereit zur Freigabe durch einen Administrator.")
        if r["state"]!="ready" or not r["sha"] or not (DATA/"published"/rid).is_file(): raise HTTPException(409,"Keine bestandene Prüfung vorhanden")
        c.execute("UPDATE releases SET state='published',published_at=? WHERE id=? AND state='ready'",(now(),rid))
    return {"ok":True}
@app.post("/api/releases/{rid}/revoke")
def revoke(rid:str,req:Request):
    u=user(req)
    with db() as c:
        r=c.execute("SELECT * FROM releases WHERE id=?",(rid,)).fetchone()
        if not r: raise HTTPException(404,"Release nicht gefunden")
        own(c,r["game"],u)
        if c.execute("UPDATE releases SET state='revoked' WHERE id=? AND state IN ('published','ready')",(rid,)).rowcount!=1: raise HTTPException(409,"Nicht möglich")
    return {"ok":True}
@app.get("/api/artifact/{rid}")
def artifact(rid:str):
    with db() as c: r=c.execute("SELECT r.* FROM releases r JOIN games g ON g.id=r.game WHERE r.id=? AND r.state='published' AND g.deleted=0 AND g.blocked=0 AND g.price_cents=0",(rid,)).fetchone()
    if not r: raise HTTPException(404,"Nicht verfügbar")
    return public_release(r)
@app.get("/api/download/{rid}")
def download(rid:str):
    with db() as c: r=c.execute("SELECT r.* FROM releases r JOIN games g ON g.id=r.game WHERE r.id=? AND r.state='published' AND g.deleted=0 AND g.blocked=0 AND g.price_cents=0",(rid,)).fetchone()
    if not r or not (DATA/"published"/rid).is_file(): raise HTTPException(404,"Nicht verfügbar")
    return FileResponse(DATA/"published"/rid,media_type="application/octet-stream",filename=r["filename"],headers={"X-Artifact-SHA256":r["sha"]})
app.mount("/media",StaticFiles(directory=DATA/"images"),name="media")
app.mount("/",StaticFiles(directory=Path(__file__).parent/"static",html=True),name="web")
