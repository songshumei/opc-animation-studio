#!/usr/bin/env python3
"""Refuse to publish private things. Run it by hand, or as a git pre-commit hook (see the end of this note):

  python3 studio/tools/check_public.py            # every tracked file
  python3 studio/tools/check_public.py --staged   # what is about to be committed (the hook)

Always checked: API keys, key=value secrets, absolute home paths, big files.
Your own private words (server address, user name, e-mail …) go in a patterns file that is never committed:
$STUDIO_LOCAL/private-patterns.txt (see local.env), one regular expression per line, # for comments.

As a pre-commit hook: put this in .git/hooks/pre-commit (and chmod +x):
  #!/usr/bin/env bash
  exec python3 "$(git rev-parse --show-toplevel)/studio/tools/check_public.py" --staged
"""
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
ROOT = Path(__file__).resolve().parents[2]

GENERIC = [
    (r"sk-[A-Za-z0-9_-]{20,}", "API key"),
    (r"(?m)^[A-Z][A-Z0-9_]*_(API_KEY|TOKEN|SECRET)=\S{8,}", "secret in key=value"),
    (r"/(home|Users)/(?!(me|user|username|you|yourname|runner)/)[a-z][a-z0-9_-]+/", "absolute home path"),
    (r"-----BEGIN [A-Z ]*PRIVATE KEY-----", "private key"),
]
BIG = 20 * 1024 * 1024
BINARY = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".ttf", ".otf", ".woff", ".woff2", ".mp3", ".mp4", ".wav", ".ogg", ".ico"}


def private_patterns() -> list[tuple[str, str]]:
    try:
        from paths import LOCAL
    except Exception:  # noqa: BLE001  (paths needs the venv; fall back to the default place)
        LOCAL = ROOT
    f = LOCAL / "private-patterns.txt"
    if not f.exists():
        return []
    return [(l.strip(), "private (private-patterns.txt)") for l in f.read_text(encoding="utf-8").splitlines()
            if l.strip() and not l.strip().startswith("#")]


def files(staged: bool) -> list[str]:
    cmd = ["git", "diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"] if staged else ["git", "ls-files", "-z"]
    out = subprocess.run(cmd, cwd=ROOT, capture_output=True, check=True).stdout.decode()
    return [f for f in out.split("\0") if f]


def content(f: str, staged: bool) -> bytes:
    if staged:
        return subprocess.run(["git", "show", f":{f}"], cwd=ROOT, capture_output=True).stdout
    p = ROOT / f
    return p.read_bytes() if p.is_file() and not p.is_symlink() else b""


def main():
    staged = "--staged" in sys.argv
    rules = [(re.compile(p), why) for p, why in GENERIC] + [(re.compile(p, re.I), why) for p, why in private_patterns()]
    bad = []
    for f in files(staged):
        data = content(f, staged)
        if len(data) > BIG:
            bad.append(f"{f}  文件太大（{len(data) // 1024 // 1024} MB）")
            continue
        for rx, why in rules:
            if rx.search(f):
                bad.append(f"{f}  路径里有 {why}")
        if Path(f).suffix.lower() in BINARY:
            continue
        text = data.decode("utf-8", "replace")
        for n, line in enumerate(text.splitlines(), 1):
            for rx, why in rules:
                if rx.search(line):
                    bad.append(f"{f}:{n}  {why}")
    if bad:
        print("✗ 有不能公开的内容，没有提交：")
        for b in bad[:50]:
            print("  " + b)
        sys.exit(1)
    print(f"✓ 检查通过（{'待提交' if staged else '全部'}文件）")


if __name__ == "__main__":
    main()
