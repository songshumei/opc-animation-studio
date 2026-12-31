"""Every location the studio uses, in one place. Nothing else hard-codes directories.

<repo>/              this repository (code only): studio/, skills/ (agent skills + writing guides), styles/, library/ (public defaults: data)
  studio/            server/, web/, pipeline/ (this), render/ (Remotion), tools/
$STUDIO_WORKSPACE    your content, its own git repo: projects/<p>/episodes/<e>/, library/, media/  (default <repo>/workspace)
$STUDIO_LOCAL        this machine's data, never in git (default <repo>):
  .venv/  .env       Python environment, API keys
  cache/             rebuildable outputs (voice, clips, drafts, stills, image-gen files)
  exports/           finished videos
  var/               server state (database, logs, chat, undo)

STUDIO_WORKSPACE / STUDIO_LOCAL come from the environment or <repo>/local.env; relative paths are relative to <repo>.
"""
import os
import sys
import shutil
import subprocess
from pathlib import Path

WINDOWS = os.name == "nt"
if WINDOWS:   # a console or a pipe would otherwise use the old code page (cp1252 / GBK) and fail on Chinese text
    import sys
    for _s in (sys.stdout, sys.stderr):
        try:
            _s.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass

ROOT = Path(__file__).resolve().parents[2]


def _setting(key: str) -> str:
    if os.environ.get(key):
        return os.environ[key]
    f = ROOT / "local.env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            k, _, v = line.strip().partition("=")
            if k == key and not line.lstrip().startswith("#"):
                return v.strip().strip('"').strip("'")
    return ""


def _place(key: str, default: Path) -> Path:
    v = _setting(key)
    return (ROOT / v).resolve() if v else default


STUDIO = ROOT / "studio"
RENDER = STUDIO / "render"          # Remotion project
PUBLIC = RENDER / "public"          # staging area Remotion serves (fonts, sfx, chars, gen images, bgm)
PUBLIC_LIBRARY = ROOT / "library"   # public defaults a new workspace starts from (setup copies them)
SKILLS = ROOT / "skills"           # agent skills; their references/<lang>/ also feed the script engine
WS = _place("STUDIO_WORKSPACE", ROOT / "workspace")
PROJECTS = WS / "projects"
LIBRARY = WS / "library"
ASSETS = LIBRARY / "assets"  # global asset library: assets.json + <id>/<style>/*.png (see pipeline/assets.py)
MEDIA = WS / "media"
LOCAL = _place("STUDIO_LOCAL", ROOT)
CACHE = LOCAL / "cache"
EXPORTS = LOCAL / "exports"
VAR = LOCAL / "var"                 # server state: studio.db (users, sessions, jobs, op log), logs
ENV_FILE = LOCAL / ".env"
# Node: $STUDIO_NODE_BIN (set from local.env by the launcher), else wherever `node` is on PATH
# Linux: system libraries headless Chrome needs, if tools/chrome-libs.sh had to supply them
CHROME_LIBS = ROOT / ".tools" / "chrome-libs"
NODE_BIN = _setting("STUDIO_NODE_BIN") or str(Path(shutil.which("node") or "/usr/bin/node").parent)
# the node executable itself (an absolute path: on Windows a child's PATH is not used to find the program)
NODE = shutil.which("node", path=NODE_BIN) or shutil.which("node") or "node"
# things a Windows program needs in its environment to start at all (temp folder, system folder, …)
_WIN_KEEP = ("SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "TEMP", "TMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA",
             "PROGRAMDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "COMSPEC", "PATHEXT", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE")


def node_env(**extra) -> dict:
    """A small environment for Node / Remotion: node first on PATH, no API keys from ours."""
    if WINDOWS:
        env = {k: v for k, v in os.environ.items() if k.upper() in _WIN_KEEP}
        env["PATH"] = os.pathsep.join([NODE_BIN, os.environ.get("PATH", "")])
    else:
        env = {"PATH": os.pathsep.join([NODE_BIN, "/usr/bin", "/bin"]), "HOME": str(Path.home())}
        if CHROME_LIBS.is_dir():
            env["LD_LIBRARY_PATH"] = str(CHROME_LIBS)
    env.update({k: v for k, v in extra.items() if v is not None})
    return env


MAC = sys.platform == "darwin"


def total_memory_gb() -> float:
    """This machine's RAM in GB (0 if it can't be told)."""
    try:
        if WINDOWS:
            import ctypes

            class MS(ctypes.Structure):
                _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong), ("ullTotalPhys", ctypes.c_ulonglong),
                            ("ullAvailPhys", ctypes.c_ulonglong), ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                            ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong), ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]
            m = MS()
            m.dwLength = ctypes.sizeof(MS)
            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
            return m.ullTotalPhys / 2**30
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30
    except Exception:
        return 0.0


def render_plan(speed: str | None = None) -> dict:
    """How the renderer uses this machine. local.env:
      STUDIO_RENDER_SPEED = half (default: about half the cores, the computer stays usable) | full (all but one core)
      STUDIO_RENDER_GPU   = auto (default: on for Mac, off elsewhere) | on | off
    Each parallel frame is one more Chrome page (~0.5 GB), so RAM caps it too.
    speed (half / full), when given, is the choice made in the export dialog for this one render."""
    cores = os.cpu_count() or 2
    full = (speed or env("STUDIO_RENDER_SPEED", "half")).strip().lower() == "full"
    n = max(2, cores - 1) if full else max(2, cores // 2)
    mem = total_memory_gb()
    if mem:
        n = min(n, max(1, int((mem - 3) / 0.5)))
    n = max(1, min(n, cores))
    g = env("STUDIO_RENDER_GPU", "auto").strip().lower()
    gpu = MAC if g == "auto" else g in ("on", "1", "yes", "true")
    gl = os.environ.get("REMOTION_GL") or ("angle" if gpu else "swangle")
    # A shot is short (60-150 frames): with many frames at once it is drawn in a moment and then encoded on about one
    # core while the rest wait. So several shots render at once, each with about two frames at once (same pages in all;
    # measured 2026-12-31: 2 shots x 1 took 161 s where 1 shot x 2 took 181 s). What does not divide goes to the first
    # shots: 7 = 3 + 2 + 2, no core left over.
    shots = n if n <= 3 else n // 2
    per, extra = divmod(n, shots)
    return {"concurrency": n, "cores": cores, "mem_gb": round(mem), "full": full, "gl": gl, "shots": shots, "per_shot": per, "extra": extra}


def render_env(speed: str | None = None) -> dict:
    """The renderer's environment for render_plan()."""
    r = render_plan(speed)
    each = f"{r['per_shot']}–{r['per_shot'] + 1}" if r["extra"] else r["per_shot"]
    return {"RENDER_CONCURRENCY": str(r["per_shot"]), "RENDER_EXTRA": str(r["extra"]), "RENDER_PARALLEL": str(r["shots"]), "REMOTION_GL": r["gl"],
            "RENDER_PLAN": f"同时 {r['shots']} 个镜头 × 每个 {each} 路，共 {r['concurrency']} 路（{r['cores']} 核 {r['mem_gb']} GB，{'全速' if r['full'] else '留一半给别的程序'}）· "
                           f"{'GPU 画画面' if r['gl'] == 'angle' else 'CPU 画画面'}"}


def low_priority(cmd: list) -> tuple[list, dict]:
    """(cmd, subprocess kwargs) that run cmd at the lowest CPU priority, so it doesn't slow a running export."""
    if WINDOWS:
        return cmd, {"creationflags": subprocess.IDLE_PRIORITY_CLASS}
    return (["nice", "-n", "19", *cmd] if shutil.which("nice") else cmd), {}

import imageio_ffmpeg  # noqa: E402  (installed in .venv from studio/requirements.txt)

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def project_dir(p: str) -> Path:
    return PROJECTS / p


def episode_dir(p: str, e: str) -> Path:
    return PROJECTS / p / "episodes" / e


def episode_cache(p: str, e: str) -> Path:
    return CACHE / "projects" / p / e


def episode_export(p: str, e: str) -> Path:
    return EXPORTS / p / e


def parse_episode(path: str) -> tuple[str, str]:
    """'zhou/ep01', 'workspace/projects/zhou/episodes/ep01' or an absolute path -> ('zhou', 'ep01')."""
    parts = Path(path).resolve().parts if Path(path).exists() else Path(path).parts
    if "episodes" in parts:
        i = parts.index("episodes")
        return parts[i - 1], parts[i + 1]
    a, b = path.strip("/").split("/")[-2:]
    return a, b


def env(key: str, default: str | None = None) -> str | None:
    """Read a key from the environment, .env or local.env (values are never printed)."""
    import os
    if os.environ.get(key):
        return os.environ[key]
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            if line.strip().startswith(key + "="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    return _setting(key) or default   # local.env
