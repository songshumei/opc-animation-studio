"""Accounts and sessions. Single user today, but every change records who made it (team-ready).

  python3 -m server.auth set-password <name> [--role admin]   # create a user or reset a password (prompts)
"""
import getpass
import hashlib
import hmac
import secrets
import sys
import time

from . import db

ITER = 240_000
SESSION_DAYS = 30


def hash_pw(pw: str) -> str:
    salt = secrets.token_hex(16)
    h = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), ITER).hex()
    return f"pbkdf2${ITER}${salt}${h}"


def check_pw(pw: str, stored: str) -> bool:
    try:
        _, it, salt, h = stored.split("$")
        return hmac.compare_digest(hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), int(it)).hex(), h)
    except ValueError:
        return False


_fails: dict[str, list[float]] = {}


def login(name: str, pw: str, ip: str) -> str | None:
    """Returns a session token. Throttles repeated failures per IP."""
    now = time.time()
    recent = [t for t in _fails.get(ip, []) if now - t < 300]
    if len(recent) >= 8:
        return None
    u = db.one("SELECT * FROM users WHERE name=?", name)
    if not u or not check_pw(pw, u["pw_hash"]):
        _fails[ip] = recent + [now]
        return None
    _fails.pop(ip, None)
    tok = secrets.token_urlsafe(32)
    db.run("INSERT INTO sessions(token, user, created, seen) VALUES (?,?,?,?)", tok, name, now, now)
    return tok


LOCAL_USER = {"name": "local", "display": "本机", "role": "admin"}


def user_for(token: str | None):
    from .config import NO_LOGIN
    if NO_LOGIN:
        return dict(LOCAL_USER)
    if not token:
        return None
    s = db.one("SELECT * FROM sessions WHERE token=?", token)
    if not s or time.time() - s["seen"] > SESSION_DAYS * 86400:
        return None
    db.run("UPDATE sessions SET seen=? WHERE token=?", time.time(), token)
    return db.one("SELECT name, display, role FROM users WHERE name=?", s["user"])


def logout(token: str):
    db.run("DELETE FROM sessions WHERE token=?", token)


def set_password(name: str, pw: str, role: str | None = None, display: str | None = None):
    if db.one("SELECT 1 FROM users WHERE name=?", name):
        db.run("UPDATE users SET pw_hash=? WHERE name=?", hash_pw(pw), name)
        if role:
            db.run("UPDATE users SET role=? WHERE name=?", role, name)
        db.run("DELETE FROM sessions WHERE user=?", name)
    else:
        db.run("INSERT INTO users(name, display, role, pw_hash, created) VALUES (?,?,?,?,?)",
               name, display or name, role or "editor", hash_pw(pw), time.time())


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "set-password":
        name = sys.argv[2]
        role = sys.argv[sys.argv.index("--role") + 1] if "--role" in sys.argv else None
        pw = getpass.getpass(f"{name} 的新密码：")
        if len(pw) < 8 or pw != getpass.getpass("再输一次："):
            sys.exit("✘ 两次不一致，或少于 8 位")
        set_password(name, pw, role)
        print(f"✔ 已设置 {name} 的密码")
    else:
        print(__doc__)
