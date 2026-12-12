#!/usr/bin/env python3
"""动画工作室的启动器：安装、启动、停止，Linux / macOS / Windows 一样用（只用 Python 自带的库）。

  python studio/tools/studio.py setup [--check]   安装：Python 包、Node 包、本机配置、工作区（带示例项目）、网页
  python studio/tools/studio.py start             在后台启动（地址、端口在 local.env）
  python studio/tools/studio.py stop              停止
  python studio/tools/studio.py restart
  python studio/tools/studio.py status
  python studio/tools/studio.py open              在浏览器里打开
  python studio/tools/studio.py build-web         改了 studio/web/src 后在本机重新构建网页（安装时是下载构建好的）
  python studio/tools/studio.py set-password <名字> [--role admin|editor|viewer]
  python studio/tools/studio.py fetch-sound       下载音效库（约 80 MB，CC0）

Linux / macOS 的 studio/tools/*.sh 和 Windows 的 *.bat 都只是调用这里。
"""
from __future__ import annotations

import gzip
import re
import zipfile
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STUDIO = ROOT / "studio"
WINDOWS = os.name == "nt"
NEED_PY = (3, 10)
NEED_NODE = 20


def say(*a):
    print(*a, flush=True)


def die(msg, code=1):
    say("✗ " + msg)
    sys.exit(code)


# ---------------------------------------------------------------- settings (local.env, same rules as pipeline/paths.py)
def local_env() -> dict:
    out = {}
    f = ROOT / "local.env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            k, _, v = line.strip().partition("=")
            if k and v and not line.lstrip().startswith("#"):
                out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def setting(key, default=""):
    return os.environ.get(key) or local_env().get(key) or default


def place(key, default: Path) -> Path:
    v = setting(key)
    return (ROOT / v).resolve() if v else default


WS = place("STUDIO_WORKSPACE", ROOT / "workspace")
LOCAL = place("STUDIO_LOCAL", ROOT)
VENV = LOCAL / ".venv"
VPY = VENV / ("Scripts/python.exe" if WINDOWS else "bin/python")
# STUDIO_INSTANCE: a second server on the same machine data (e.g. an agent's test server in a worktree, see
# tools/worktree.sh) keeps its own pid file and log, so its stop never touches the main server
_INST = re.sub(r"[^A-Za-z0-9_.-]", "-", setting("STUDIO_INSTANCE"))
PIDFILE = LOCAL / "var" / (f"server-{_INST}.pid" if _INST else "server.pid")
LOG = LOCAL / "var" / "logs" / (f"server-{_INST}.log" if _INST else "server.log")


def tool_path() -> str:
    """PATH with the tools install.sh / install.ps1 had to add (only the ones this machine lacked) in front."""
    extra = [setting("STUDIO_NODE_BIN"), str(ROOT / ".tools" / "pixi-home" / "bin")]
    return os.pathsep.join([p for p in extra if p and Path(p).is_dir()] + [os.environ.get("PATH", "")])


def env(**more) -> dict:
    e = dict(os.environ, PATH=tool_path(), PYTHONUTF8="1", PYTHONIOENCODING="utf-8")
    e.update(more)
    return e


def which(name):
    return shutil.which(name, path=tool_path())


def run(cmd, **kw):
    kw.setdefault("env", env())
    return subprocess.run([str(c) for c in cmd], **kw)


# ---------------------------------------------------------------- checks
def py_ok(exe) -> str | None:
    try:
        r = subprocess.run([exe, "-c", "import sys, venv, ensurepip, platform; print(platform.python_version()) if sys.version_info >= %r else sys.exit(1)" % (NEED_PY,)],
                           capture_output=True, text=True, timeout=60)
        return r.stdout.strip() if r.returncode == 0 else None
    except (OSError, subprocess.SubprocessError):
        return None


def node_ok():
    node = which("node")
    if not node:
        return None
    try:
        v = subprocess.run([node, "-v"], capture_output=True, text=True, timeout=60).stdout.strip()
        return v if v and int(v.lstrip("v").split(".")[0]) >= NEED_NODE and which("npm") else None
    except (OSError, subprocess.SubprocessError, ValueError):
        return None


def base_python():
    """A Python ≥ 3.10 to make the venv with: this one if new enough, else python3 / python / py on PATH."""
    if sys.version_info >= NEED_PY:
        return sys.executable
    for n in ("python3", "python", "py"):
        p = which(n)
        if p and py_ok(p):
            return p
    return None


def check() -> bool:
    ok = True
    p = base_python()
    if p:
        say(f"✓ Python {py_ok(p)}")
    else:
        say(f"✗ 需要 Python {NEED_PY[0]}.{NEED_PY[1]} 或更新版本"); ok = False
    v = node_ok()
    if v:
        say(f"✓ Node {v}")
    else:
        say(f"✗ 需要 Node.js {NEED_NODE} 或更新版本（不在 PATH 里的话，在 local.env 写 STUDIO_NODE_BIN）"); ok = False
    if which("git"):
        say("✓ git")
    else:
        say("✗ 需要 git（版本管理用）"); ok = False
    return ok


# ---------------------------------------------------------------- setup
def link_dir(link: Path, target: Path):
    """studio/web/node_modules → studio/render/node_modules (a junction on Windows: needs no admin rights)."""
    if link.is_dir():   # a working link (or a real folder)
        return
    if os.path.lexists(link):   # a dangling link / junction, or the small text file a checkout without symlinks leaves
        try:
            os.rmdir(link)       # a junction: removes the link only
        except OSError:
            link.unlink()
    if WINDOWS:
        import _winapi
        _winapi.CreateJunction(str(target.resolve()), str(link))
    else:
        link.symlink_to(os.path.relpath(target, link.parent))


# Slow or blocked connections to the official servers (common in mainland China): wait longer, retry, and then try a
# mirror once. A mirror the user set (PIP_INDEX_URL / npm config) is left alone.
PIP_MIRROR = "https://pypi.tuna.tsinghua.edu.cn/simple"
NPM_MIRROR = "https://registry.npmmirror.com"


def pip_install(what: list):
    cmd = [VPY, "-m", "pip", "install", "-q", "--no-cache-dir", "--retries", "8", "--timeout", "60", *what]
    if run(cmd).returncode == 0:
        return
    if os.environ.get("PIP_INDEX_URL"):
        die("Python 包下载失败（用的是你设的 PIP_INDEX_URL），网络好些时再运行一次安装")
    say(f"官方 Python 包服务器连不上或太慢，换国内镜像再试：{PIP_MIRROR}")
    if run(cmd + ["-i", PIP_MIRROR]).returncode:
        die("Python 包下载失败。网络好些时再运行一次安装（已经下载的不会重下）")


NPM_STAMP = STUDIO / "render" / "node_modules" / ".studio-npm"   # which lock file (and whether with the build tools) is installed


def npm_ci(dev=False):
    """The render / web packages. dev: also the tools that build the web page (only needed when it can't be downloaded)."""
    lock = hashlib.sha1((STUDIO / "render" / "package-lock.json").read_bytes()).hexdigest()
    have = NPM_STAMP.read_text(encoding="utf-8").split() if NPM_STAMP.exists() else []
    if have[:1] == [lock] and (not dev or "dev" in have):
        say("已经是最新，不用重新下载")
        return
    tmp = LOCAL / "cache" / "npm-download"   # npm's download cache: deleted afterwards, nothing left in your home folder
    cmd = [which("npm"), "ci", "--no-audit", "--no-fund", "--fetch-retries", "5", "--fetch-timeout", "120000", "--cache", tmp]
    if not dev:
        cmd.append("--omit=dev")
    try:
        _npm_ci(cmd)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    NPM_STAMP.write_text(lock + (" dev" if dev else ""), encoding="utf-8")


def _npm_ci(cmd):
    if run(cmd, cwd=STUDIO / "render").returncode == 0:
        return
    if os.environ.get("NPM_CONFIG_REGISTRY") or os.environ.get("npm_config_registry"):
        die("Node 包下载失败（用的是你设的 npm 镜像），网络好些时再运行一次安装")
    say(f"官方 npm 服务器连不上或太慢，换国内镜像再试：{NPM_MIRROR}")
    if run(cmd + ["--registry", NPM_MIRROR], cwd=STUDIO / "render").returncode:
        die("Node 包下载失败。网络好些时再运行一次安装")


def setup(args):
    os.chdir(ROOT)
    if not (ROOT / "local.env").exists():
        shutil.copy(ROOT / "local.env.example", ROOT / "local.env")
    if not check():
        die("先装好上面缺的，再运行一次")
    if "--check" in args:
        say("环境没问题"); return

    say("== 程序用的 Python 组件（fastapi、numpy 等，约 100 MB；不是重新下载 Python）")
    if not VPY.exists():
        run([base_python(), "-m", "venv", VENV], check=True)
    pip_install(["--upgrade", "pip"])
    pip_install(["-r", STUDIO / "requirements.txt"])

    say("== 渲染用的 Node 组件（Remotion，第一次约 300 MB）")
    npm_ci()
    link_dir(STUDIO / "web" / "node_modules", STUDIO / "render" / "node_modules")

    # Remotion's webpack cache: ~300 MB that only saves ~10 s per render
    shutil.rmtree(STUDIO / "render" / "node_modules" / ".cache", ignore_errors=True)

    say("== 渲染用的 Chrome")
    if sys.platform.startswith("linux"):
        r = run(["bash", STUDIO / "tools" / "chrome-libs.sh"])
    else:
        r = run([which("node"), "node_modules/@remotion/cli/remotion-cli.js", "browser", "ensure"], cwd=STUDIO / "render")
    if r.returncode:
        say("（不影响写剧本和预览；之后再运行一次安装就会补上）")

    say("== 本机配置")
    if not (LOCAL / ".env").exists():
        shutil.copy(ROOT / ".env.example", LOCAL / ".env")
        say("已生成 .env：要用 AI 润色 / 生图时，在里面填 key")
    for d in ("var/logs", "cache", "exports"):
        (LOCAL / d).mkdir(parents=True, exist_ok=True)

    say("== 工作区")
    if not (WS / "projects").is_dir():
        # first install: your content lives in the workspace (its own git repo), starting from the public library and the demo
        (WS / "projects").mkdir(parents=True)
        if not (WS / "library").exists():
            shutil.copytree(ROOT / "library", WS / "library")
        if (ROOT / "demo").is_dir():
            shutil.copytree(ROOT / "demo", WS / "projects", dirs_exist_ok=True)
            note_demos({d.name for d in (ROOT / "demo").iterdir() if d.is_dir()})
        git = which("git")
        run([git, "init", "-q"], cwd=WS, check=True)
        run([git, "add", "-A"], cwd=WS, check=True)
        run([git, "-c", "user.name=studio", "-c", "user.email=studio@localhost", "-c", "core.autocrlf=false",
             "commit", "-qm", "工作区初始版本"], cwd=WS, check=True)
        say(f"已建工作区 {WS}")
    else:
        say("工作区已经存在，不动")
        add_new_demos()

    say("== 网页")
    ensure_web()
    say("装好了。启动：" + ("双击桌面快捷方式或 studio\\tools\\start-studio.bat" if WINDOWS else "studio/tools/start.sh"))


DEMOS_SEEN = LOCAL / "var" / "demos.json"   # example projects this install has already been given


def note_demos(names):
    DEMOS_SEEN.parent.mkdir(parents=True, exist_ok=True)
    DEMOS_SEEN.write_text(json.dumps(sorted(names), ensure_ascii=False), encoding="utf-8")


def add_new_demos():
    """Example projects added in a later version (e.g. the English one) go into an existing workspace once.
    One the user deleted is not put back. Installs from before this list existed started with demo-zhou."""
    src, dst = ROOT / "demo", WS / "projects"
    if not src.is_dir() or not dst.is_dir():
        return
    seen = set(json.loads(DEMOS_SEEN.read_text(encoding="utf-8"))) if DEMOS_SEEN.exists() else {"demo-zhou"}
    new = []
    for d in sorted(x for x in src.iterdir() if x.is_dir() and x.name not in seen):
        if not (dst / d.name).exists():
            shutil.copytree(d, dst / d.name)
            new.append(d.name)
        seen.add(d.name)
    note_demos(seen)
    if new:
        say("加了新的示例项目：" + "、".join(new) + "（在「版本」里提交就会存进工作区）")


# ---------------------------------------------------------------- web
# Everything the web build reads. Its git object ids name the build: GitHub builds each version once
# (.github/workflows/web-build.yml) and installs download it instead of fetching ~140 MB of build tools.
WEB_INPUTS = ["studio/web", "studio/render/src", "studio/i18n", "studio/render/package.json", "studio/render/package-lock.json"]
WEB_RELEASE = "web-builds"


def web_key(args=None):
    """The name of the web build for this code, or None if it has local changes (or git can't tell)."""
    git = which("git")
    key = None
    if git:
        r = run([git, "rev-parse", *[f"HEAD:{p}" for p in WEB_INPUTS]], cwd=ROOT, capture_output=True, text=True)
        d = run([git, "status", "--porcelain", "--untracked-files=no", "--", *WEB_INPUTS], cwd=ROOT, capture_output=True, text=True)
        if r.returncode == 0 and d.returncode == 0 and not d.stdout.strip():
            key = hashlib.sha1(r.stdout.encode()).hexdigest()[:16]
    if args is not None:   # (the web-key command, for the GitHub workflow)
        print(key or "")
    return key


def github_repo():
    """owner/name of the GitHub repository this install came from."""
    if os.environ.get("CSS_REPO"):
        return os.environ["CSS_REPO"]
    git = which("git")
    u = run([git, "remote", "get-url", "origin"], cwd=ROOT, capture_output=True, text=True).stdout.strip() if git else ""
    m = re.search(r"github\.com[:/]([^/]+/[^/]+?)(\.git)?/?$", u)
    return m.group(1) if m else "songshumei/opc-animation-studio"


WEB_DIST = STUDIO / "web" / "dist"
WEB_STAMP = WEB_DIST / ".key"


def ensure_web():
    """The web page for this code: already there, else downloaded ready-built, else built here."""
    key = web_key()
    if key and WEB_STAMP.exists() and WEB_STAMP.read_text(encoding="utf-8").strip() == key and (WEB_DIST / "index.html").exists():
        say("网页已经是最新")
        return
    if key and download_web(key):
        return
    say("在本机构建网页" + ("（这个版本的网页还没在 GitHub 上构建好，或者下载不了）" if key else "（网页的代码改动过）"))
    npm_ci(dev=True)
    build_web([])
    # the build tools were only needed for this: take them away again
    tmp = LOCAL / "cache" / "npm-download"
    if run([which("npm"), "prune", "--omit=dev", "--no-audit", "--no-fund", "--cache", tmp], cwd=STUDIO / "render").returncode == 0:
        lock = hashlib.sha1((STUDIO / "render" / "package-lock.json").read_bytes()).hexdigest()
        NPM_STAMP.write_text(lock, encoding="utf-8")
    shutil.rmtree(tmp, ignore_errors=True)


def download_web(key) -> bool:
    url = f"https://github.com/{github_repo()}/releases/download/{WEB_RELEASE}/web-{key}.zip"
    tmp = LOCAL / "cache" / f"web-{key}.zip"
    tmp.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=60) as r, open(tmp, "wb") as f:
                shutil.copyfileobj(r, f)
            with zipfile.ZipFile(tmp) as z:
                if "index.html" not in z.namelist():
                    raise ValueError("not a web build")
                keep_old_assets()
                shutil.rmtree(WEB_DIST, ignore_errors=True)
                z.extractall(WEB_DIST)
            break
        except Exception as e:  # noqa: BLE001 - any failure: build it here instead
            if getattr(e, "code", None) == 404 or attempt == 2:
                tmp.unlink(missing_ok=True)
                return False
    tmp.unlink(missing_ok=True)
    finish_web()
    WEB_STAMP.write_text(key, encoding="utf-8")
    say("网页：下载了构建好的版本")
    return True


def keep_old_assets():
    """Keep the old chunk files: a page opened before this build still loads its lazy parts (资产、编辑器、播放器) from them."""
    old = STUDIO / "web" / ".old-assets"
    old.mkdir(exist_ok=True)
    if (WEB_DIST / "assets").is_dir():
        for f in (WEB_DIST / "assets").iterdir():
            if f.is_file() and not (old / f.name).exists():
                shutil.copy2(f, old / f.name)
    for f in old.iterdir():
        if time.time() - f.stat().st_mtime > 3 * 86400:
            f.unlink()


def finish_web():
    """Pre-compress (the server sends .gz without spending CPU per request) and put the old chunks back."""
    old = STUDIO / "web" / ".old-assets"
    for f in WEB_DIST.rglob("*"):
        if f.is_file() and f.suffix in (".js", ".css", ".html", ".svg", ".ttf", ".json") and f.stat().st_size > 1024:
            with open(f, "rb") as a, gzip.open(f.with_name(f.name + ".gz"), "wb", compresslevel=9) as b:
                shutil.copyfileobj(a, b)
    if old.is_dir():
        for f in old.iterdir():
            if not (WEB_DIST / "assets" / f.name).exists():
                shutil.copy2(f, WEB_DIST / "assets" / f.name)


def build_web(args):
    """Build the web page here (after changing studio/web/src; needs the build tools: npm ci with dev packages)."""
    web = STUDIO / "web"
    if not (STUDIO / "render" / "node_modules" / "vite").is_dir():
        npm_ci(dev=True)
    keep_old_assets()
    r = run([which("node"), "node_modules/vite/bin/vite.js", "build"], cwd=web, capture_output=True, text=True,
            encoding="utf-8", errors="replace", env=env(VITE_CONFIG_NATIVE_IGNORE_WARNING="true"))
    for line in (r.stdout + r.stderr).splitlines():
        if "built in" in line or "rror" in line:
            say(line)
    if r.returncode:
        die("网页构建失败")
    if "--plain" in args:   # (the GitHub workflow zips the plain build; installs compress it themselves)
        return
    finish_web()
    key = web_key()
    if key:
        WEB_STAMP.write_text(key, encoding="utf-8")
    else:
        WEB_STAMP.unlink(missing_ok=True)


# ---------------------------------------------------------------- server
def host_port():
    return setting("STUDIO_HOST", "127.0.0.1"), setting("STUDIO_PORT", "8686")


def url():
    h, p = host_port()
    return f"http://{'127.0.0.1' if h in ('0.0.0.0', '::') else h}:{p}"


def alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if WINDOWS:
        import ctypes
        k = ctypes.windll.kernel32
        h = k.OpenProcess(0x1000, False, pid)   # PROCESS_QUERY_LIMITED_INFORMATION
        if not h:
            return False
        code = ctypes.c_ulong()
        k.GetExitCodeProcess(h, ctypes.byref(code))
        k.CloseHandle(h)
        return code.value == 259   # STILL_ACTIVE
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


def read_pid() -> int:
    try:
        return int(PIDFILE.read_text(encoding="utf-8").strip())
    except (OSError, ValueError):
        return 0


def answering(timeout=1.0) -> bool:
    try:
        urllib.request.urlopen(url() + "/", timeout=timeout)
        return True
    except urllib.error.HTTPError:
        return True   # 401 / 404: something answers
    except (OSError, ValueError):
        return False


def stop(args, quiet=False):
    pid = read_pid()
    if pid and alive(pid):
        if WINDOWS:   # the whole tree: the server and any render it started
            subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True)
        else:
            import signal
            os.kill(pid, signal.SIGTERM)
        for i in range(150):   # a page left open keeps a connection: give it 15 s to let go, then force it
            if not alive(pid):
                break
            if i == 149 and not WINDOWS:
                os.kill(pid, signal.SIGKILL)
                time.sleep(0.5)
            time.sleep(0.1)
        quiet or say("已停止")
    else:
        quiet or say("没有在运行")
    PIDFILE.unlink(missing_ok=True)


def start(args):
    if not VPY.exists():
        die("还没安装：先运行一次安装命令（见 README「安装」）")
    stop([], quiet=True)
    add_new_demos()
    if not (STUDIO / "web" / "dist" / "index.html").exists():
        ensure_web()
    LOG.parent.mkdir(parents=True, exist_ok=True)
    h, p = host_port()
    if answering(0.5):
        die(f"端口 {p} 已经被别的程序占用了：在 local.env 里把 STUDIO_PORT 改成别的数字（比如 8687）")
    cmd = [str(VPY), "-m", "uvicorn", "server.app:app", "--host", h, "--port", p, "--proxy-headers"]
    kw = {}
    if WINDOWS:   # no console window, keeps running after this window closes
        kw["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS | subprocess.CREATE_NO_WINDOW
    else:
        kw["start_new_session"] = True
    with open(LOG, "ab") as log:
        proc = subprocess.Popen(cmd, cwd=STUDIO, env=env(), stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, **kw)
    PIDFILE.write_text(str(proc.pid), encoding="utf-8")
    for _ in range(120):   # up to a minute: the first start on a slow machine imports a lot
        if proc.poll() is not None:
            break
        if answering():
            say(f"已启动：{url()}  （日志 {LOG}）")
            return
        time.sleep(0.5)
    say("启动失败，看日志：")
    say("\n".join(LOG.read_text(encoding="utf-8", errors="replace").splitlines()[-20:]))
    sys.exit(1)


def status(args):
    pid = read_pid()
    if pid and alive(pid):
        say(f"在运行：{url()}  （进程 {pid}）")
    else:
        say("没有在运行"); sys.exit(1)


def open_browser(args):
    import webbrowser
    webbrowser.open(url())


def set_password(args):
    sys.exit(run([VPY, "-m", "server.auth", "set-password", *args], cwd=STUDIO).returncode)


def fetch_sound(args):
    for a in ("fetch", "catalog"):
        r = run([VPY, STUDIO / "pipeline" / "sound_library.py", a], cwd=ROOT)
        if r.returncode:
            sys.exit(r.returncode)


CMDS = {"setup": setup, "start": start, "stop": stop, "restart": start, "status": status, "open": open_browser,
        "build-web": build_web, "web-key": web_key, "set-password": set_password, "fetch-sound": fetch_sound}

if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")   # Chinese messages in any console / log
    if len(sys.argv) < 2 or sys.argv[1] not in CMDS:
        print(__doc__)
        sys.exit(2)
    CMDS[sys.argv[1]](sys.argv[2:])
