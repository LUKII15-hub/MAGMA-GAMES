import getpass,sys
from core import *
init()
if len(sys.argv)!=2 or not __import__('re').fullmatch(r'[A-Za-z0-9_.-]{3,32}',sys.argv[1]): raise SystemExit("Aufruf: python admin.py BENUTZER")
p=getpass.getpass("Neues Passwort: ")
if len(p)<12 or p!=getpass.getpass("Wiederholen: "): raise SystemExit("Mindestens 12 Zeichen und identische Eingaben erforderlich.")
with db() as c:
    if c.execute("SELECT 1 FROM users WHERE name=?",(sys.argv[1],)).fetchone(): raise SystemExit("Name existiert bereits.")
    c.execute("INSERT INTO users(id,name,password,admin) VALUES(?,?,?,1)",(uid(),sys.argv[1],password_hash(p)))
print("Administrator erstellt.")
