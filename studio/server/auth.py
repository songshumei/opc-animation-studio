"""Accounts and sessions. Single user today, but every change records who made it (team-ready).

  python3 -m server.auth set-password <name> [--role admin]   # create a user or reset a password (prompts)
"""
import getpass
import hashlib
import hmac
import ipaddress
import secrets
import sys
import time

from . import db

ITER = 240_000
SESSION_DAYS = 400   # who comes back within this time stays logged in (the cookie is renewed on each visit; 400 days is the most a browser keeps one)
TRIES, LOCK = 6, 900  # so many wrong passwords from one address, then it waits so many seconds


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
_NOBODY = hash_pw(secrets.token_hex(8))   # an unknown name takes as long as a wrong password


# Cloudflare's own addresses (https://www.cloudflare.com/ips/, 2026-12-31): only from these is the visitor's address believed
CLOUDFLARE = [ipaddress.ip_network(n) for n in (
    "173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22 141.101.64.0/18 108.162.192.0/18 190.93.240.0/20 "
    "188.114.96.0/20 197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13 104.24.0.0/14 172.64.0.0/13 131.0.72.0/22 "
    "2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32 2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32").split()]


def address(request) -> str:
    """Where a visitor really comes from, also with Cloudflare in front."""
    ip = request.client.host if request.client else "?"
    try:
        a = ipaddress.ip_address(ip)
        if any(a in n for n in CLOUDFLARE if n.version == a.version):
            return str(ipaddress.ip_address(request.headers.get("cf-connecting-ip", ip)))
    except ValueError:
        pass
    return ip


def _net(ip: str) -> str:
    """The address wrong passwords are counted for (IPv6: the whole /64, one customer has all of it)."""
    try:
        a = ipaddress.ip_address(ip)
        return str(ipaddress.ip_network(f"{ip}/64", strict=False)) if a.version == 6 else ip
    except ValueError:
        return ip


def locked(ip: str) -> int:
    """Minutes until this address may try again (0 = now)."""
    now, L = time.time(), _fails.get(_net(ip), [])
    recent = [t for t in L if now - t < LOCK]
    return int((recent[-TRIES] + LOCK - now) // 60) + 1 if len(recent) >= TRIES else 0


def login(name: str, pw: str, ip: str) -> str | None:
    """Returns a session token. Throttles repeated failures per IP."""
    now = time.time()
    if locked(ip):
        return None
    ip = _net(ip)
    u = db.one("SELECT * FROM users WHERE name=?", name)
    if not check_pw(pw, u["pw_hash"] if u else _NOBODY) or not u:
        for k in [k for k, v in list(_fails.items()) if now - v[-1] > LOCK]:
            _fails.pop(k, None)
        _fails[ip] = [t for t in _fails.get(ip, []) if now - t < LOCK] + [now]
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
        if len(pw) < 10 or pw != getpass.getpass("再输一次："):
            sys.exit("✘ 两次不一致，或少于 10 位")
        set_password(name, pw, role)
        print(f"✔ 已设置 {name} 的密码")
    else:
        print(__doc__)
