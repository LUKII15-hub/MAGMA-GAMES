import os, sqlite3, hashlib, secrets, time, json, re
from pathlib import Path
DATA=Path(os.environ.get("MAGMA_DATA","./data")).resolve()
PLATFORM_MAX_UPLOAD=100_000_000_000
SCAN_MAX_FILE=512*1024*1024
# Never accept a file larger than the current scanner can fully assess.
MAX_UPLOAD=min(PLATFORM_MAX_UPLOAD, SCAN_MAX_FILE, max(1,int(os.environ.get("MAGMA_MAX_UPLOAD",str(SCAN_MAX_FILE)))))
EXTS={".exe",".msi",".zip",".apk",".ipa",".deb",".rpm",".appimage",".dmg",".pkg"}
def db():
    DATA.mkdir(parents=True,exist_ok=True)
    c=sqlite3.connect(DATA/"magma.db", timeout=30)
    c.row_factory=sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    c.execute("PRAGMA journal_mode=WAL")
    return c
def init():
    for x in ("incoming","published","images"): (DATA/x).mkdir(parents=True,exist_ok=True)
    with db() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, password TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0, blocked INTEGER NOT NULL DEFAULT 0, block_reason TEXT, blocked_at INTEGER, must_change_password INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, uid TEXT REFERENCES users(id), expires INTEGER);
        CREATE TABLE IF NOT EXISTS blocked_sessions(token TEXT PRIMARY KEY, uid TEXT REFERENCES users(id), expires INTEGER);
        CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, owner TEXT REFERENCES users(id), title TEXT, description TEXT, release_date TEXT, created INTEGER, logo TEXT, banner TEXT, blocked INTEGER NOT NULL DEFAULT 0, block_reason TEXT, deleted INTEGER NOT NULL DEFAULT 0, price_cents INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS releases(id TEXT PRIMARY KEY, game TEXT REFERENCES games(id), version TEXT, platform TEXT, filename TEXT, source TEXT, target TEXT, entry TEXT, state TEXT, findings TEXT, sha TEXT, size INTEGER, created INTEGER, published_at INTEGER, ai_summary TEXT, UNIQUE(game,version,platform));
        CREATE TABLE IF NOT EXISTS library(uid TEXT REFERENCES users(id), game TEXT REFERENCES games(id), PRIMARY KEY(uid,game));
        CREATE TABLE IF NOT EXISTS wishlist(uid TEXT REFERENCES users(id), game TEXT REFERENCES games(id), PRIMARY KEY(uid,game));
        """)
        # Serialize schema migrations when web and worker start concurrently.
        c.execute("BEGIN IMMEDIATE")
        user_cols={r["name"] for r in c.execute("PRAGMA table_info(users)")}
        for column, definition in (("blocked","INTEGER NOT NULL DEFAULT 0"),("block_reason","TEXT"),("blocked_at","INTEGER"),("must_change_password","INTEGER NOT NULL DEFAULT 0")):
            if column not in user_cols:
                c.execute(f"ALTER TABLE users ADD COLUMN {column} {definition}")
        game_cols={r["name"] for r in c.execute("PRAGMA table_info(games)")}
        for column, definition in (("blocked","INTEGER NOT NULL DEFAULT 0"),("block_reason","TEXT"),("deleted","INTEGER NOT NULL DEFAULT 0"),("price_cents","INTEGER NOT NULL DEFAULT 0")):
            if column not in game_cols:
                c.execute(f"ALTER TABLE games ADD COLUMN {column} {definition}")
        if not any(r["name"]=="ai_summary" for r in c.execute("PRAGMA table_info(releases)")):
            c.execute("ALTER TABLE releases ADD COLUMN ai_summary TEXT")
def uid(): return secrets.token_hex(16)
def now(): return int(time.time())
def password_hash(password):
    salt=secrets.token_hex(16)
    return salt+":"+hashlib.pbkdf2_hmac("sha256",password.encode(),bytes.fromhex(salt),600000).hex()
def password_ok(password, stored):
    try:
        salt,h=stored.split(":")
        return secrets.compare_digest(h,hashlib.pbkdf2_hmac("sha256",password.encode(),bytes.fromhex(salt),600000).hex())
    except ValueError: return False
def hashfile(path):
    h=hashlib.sha256()
    with Path(path).open("rb") as f:
        for chunk in iter(lambda:f.read(1024*1024),b""): h.update(chunk)
    return h.hexdigest()
def valid_filename(s):
    return isinstance(s,str) and len(s)<=160 and bool(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._ -]*",s)) and not s.endswith(("."," ")) and Path(s).suffix.lower() in EXTS
def rowdict(r): return dict(r) if r else None
def public_release(r):
    return dict(id=r["id"],game=r["game"],version=r["version"],platform=r["platform"],filename=r["filename"],sha256=r["sha"],size=r["size"],published_at=r["published_at"])
