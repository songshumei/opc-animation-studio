#!/usr/bin/env bash
# Animation Studio 一键安装（Linux、macOS；Windows 在 WSL 里运行）：
#
#   curl -fsSL https://raw.githubusercontent.com/songshumei/opc-animation-studio/main/studio/tools/install.sh | bash
#
# 开始时问两件事（直接回车 = 默认）：装在哪个文件夹下（默认当前文件夹，在里面建 opc-animation-studio）、你的作品 workspace 放哪
# （默认安装文件夹里）。已经装过的，回车就是更新原来那份。不问：CSS_DIR=…（和 CSS_WORKSPACE=…）。不需要管理员密码，不改系统：
# 电脑上已有合适版本的 Python（3.10+）、Node（20+）、git 就直接用；缺的或太旧的才自动装，只装在这个文件夹里。再运行一次 = 更新到最新版，你的内容（workspace/）不动。
set -euo pipefail

REPO="${CSS_REPO:-songshumei/opc-animation-studio}"
BRANCH="${CSS_BRANCH:-main}"
GIT_URL="${CSS_GIT_URL:-https://github.com/$REPO.git}"
NAME=opc-animation-studio

# ---- where to install, where your work goes: asked once at the start (Enter = the default), then no more questions ----
# (curl … | bash: stdin is the script, so the answers are read from the terminal)
is_install() { [ -n "$1" ] && [ -f "$1/studio/tools/install.sh" ]; }
full_path() {
  local p="${1#"${1%%[![:space:]]*}"}"; p="${p%"${p##*[![:space:]]}"}"; p="${p%\"}"; p="${p#\"}"; p="${p%\'}"; p="${p#\'}"
  case "$p" in "~") p="$HOME" ;; "~/"*) p="$HOME/${p#\~/}" ;; esac
  case "$p" in /*) ;; *) p="$PWD/$p" ;; esac
  mkdir -p "$p" 2>/dev/null && p="$(cd "$p" && pwd)"
  printf '%s' "${p%/}"
}
under() { local p; p="$(full_path "$1")"; if is_install "$p" || [ "$(basename "$p")" = "$NAME" ]; then printf '%s' "$p"; else printf '%s' "$p/$NAME"; fi; }
ask() {  # ask PROMPT -> the answer (empty = Enter)
  local a=""; printf '%s' "$1" >/dev/tty; IFS= read -r a </dev/tty || true; printf '%s' "$a"
}
HERE="$PWD"
case "$HERE" in /|/usr*|/bin*|/sbin*|/etc*|/System*|/Applications*) HERE="$HOME" ;; esac
ASK=""; [ -z "${CSS_DIR:-}" ] && [ -z "${CI:-}" ] && [ -z "${CSS_YES:-}" ] && (: </dev/tty) 2>/dev/null && ASK=1
FOUND=""
for d in "$HERE" "$HERE/$NAME" "$HOME/$NAME" "$HOME/animation-studio"; do is_install "$d" && { FOUND="$d"; break; }; done
if [ -n "${CSS_DIR:-}" ]; then DIR="$CSS_DIR"
elif [ -n "$FOUND" ]; then
  DIR="$FOUND"
  if [ -n "$ASK" ]; then
    printf '\n已经装在：%s\n' "$FOUND" >/dev/tty
    a="$(ask "直接回车 = 更新这一份；要另外装一份，输入放在哪个文件夹下：")"; [ -n "$a" ] && DIR="$(under "$a")"
  fi
else
  DIR="$HERE/$NAME"
  if [ -n "$ASK" ]; then
    printf '\n① 装在哪个文件夹下？会在里面建 %s\n' "$NAME" >/dev/tty
    a="$(ask "   直接回车 = $HERE：")"; [ -n "$a" ] && DIR="$(under "$a")"
  fi
fi
WS="${CSS_WORKSPACE:+$(full_path "$CSS_WORKSPACE")}"
if [ -n "$ASK" ] && [ -z "$WS" ] && [ ! -f "$DIR/local.env" ]; then
  printf '\n② 你的作品（项目、素材，叫 workspace）放在哪里？\n' >/dev/tty
  a="$(ask "   直接回车 = $DIR/workspace：")"; [ -n "$a" ] && WS="$(full_path "$a")"
fi
[ -n "$ASK" ] && printf '\n好的，装到 %s%s。下面不用再操作，等它装完。\n' "$DIR" "${WS:+，作品放在 $WS}" >/dev/tty

say() { printf '\n\033[1;34m== %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }
fetch() {  # fetch URL -> stdout
  if command -v curl >/dev/null 2>&1; then curl -fsSL --retry 3 "$1"
  elif command -v wget >/dev/null 2>&1; then wget -qO- "$1"
  else die "需要 curl 或 wget 才能下载"; fi
}

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)               PLAT=x86_64-unknown-linux-musl ;;
  Linux-aarch64|Linux-arm64)  PLAT=aarch64-unknown-linux-musl ;;
  Darwin-arm64)               PLAT=aarch64-apple-darwin ;;
  Darwin-x86_64)              PLAT=x86_64-apple-darwin ;;
  MINGW*|MSYS*|CYGWIN*) die "Windows 请用 PowerShell 安装（见 README「安装」：studio/tools/install.ps1）" ;;
  *) die "暂不支持 $(uname -s) $(uname -m)" ;;
esac

# 1. check what this machine already has; only what is missing or too old gets installed (inside the project folder)
py_ok()  { command -v python3 >/dev/null 2>&1 && python3 -c 'import sys, venv, ensurepip; sys.exit(0 if sys.version_info >= (3, 10) else 1)' >/dev/null 2>&1; }
why_python() {  # a python3 that is there but not usable: say why (too old / without venv or ensurepip)
  command -v python3 >/dev/null 2>&1 || return 0
  python3 -c 'import sys, importlib.util as u
m = [n for n in ("venv", "ensurepip") if not u.find_spec(n)]
v = "%d.%d.%d" % sys.version_info[:3]
if sys.version_info < (3, 10): print("    找到 %s：版本 %s，低于 3.10，不能用" % (sys.executable, v))
elif m: print("    找到 %s：%s，但缺少 %s（Debian / Ubuntu 要另装 python3-venv），不能用" % (sys.executable, v, "、".join(m)))' 2>/dev/null || true
}
node_ok() { command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1 && node -e 'process.exit(+process.versions.node.split(".")[0] >= 20 ? 0 : 1)' >/dev/null 2>&1; }
git_ok() { command -v git >/dev/null 2>&1 && git --version >/dev/null 2>&1; }
TOOLBIN="$DIR/.tools/pixi-home/bin"   # where missing tools go
export PATH="$TOOLBIN:$PATH"           # (also picked up by studio/tools/env.sh)
NEED=()
say "1/4 检查这台电脑上已有的软件"
# a python3 on this computer (not one this script installed before) on a first install: use it, or install 3.12 into
# the install folder? Enter = use it. Without asking: CSS_PYTHON=local or CSS_PYTHON=install.
PYPICK="${CSS_PYTHON:-}"
if py_ok && [ "$(command -v python3)" != "$TOOLBIN/python3" ] && [ ! -d "$DIR/.venv" ] && [ -z "$PYPICK" ] && [ -n "$ASK" ]; then
  printf '\n  电脑上有 Python %s（%s）\n' "$(python3 -c 'import platform; print(platform.python_version())')" "$(command -v python3)" >/dev/tty
  a="$(ask "  直接回车 = 用它；输入 2 = 另装一个 Python 3.12，只放在安装文件夹里，不影响电脑上原来的：")"
  [ "$a" = 2 ] && PYPICK=install
fi
if [ "$PYPICK" = install ] && [ "$(command -v python3)" != "$TOOLBIN/python3" ]; then
  echo "  · Python：按你的选择，另装 3.12 到安装文件夹里"; NEED+=("python=3.12")
elif py_ok; then echo "  ✓ Python $(python3 -c 'import platform; print(platform.python_version())')（用电脑上的）"
else echo "  · Python：没有能用的（要 3.10 或更新）→ 自动安装 3.12，只装在安装文件夹里"; why_python; NEED+=("python=3.12"); fi
if node_ok; then echo "  ✓ Node $(node -v)（用你已经装的）"; else echo "  · Node.js：没有或低于 20 → 自动安装 22"; NEED+=("nodejs=22"); fi
if git_ok;  then echo "  ✓ $(git --version)（用你已经装的）"; else echo "  · git：没有 → 自动安装"; NEED+=("git"); fi

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
if [ ${#NEED[@]} -gt 0 ]; then
  # pixi: a single-file installer (conda-forge packages, no admin rights); everything stays in $DIR/.tools
  export PIXI_HOME="$DIR/.tools/pixi-home"
  PIXI="$DIR/.tools/pixi"
  if [ ! -x "$PIXI" ]; then
    mkdir -p "$DIR/.tools"
    fetch "https://github.com/prefix-dev/pixi/releases/latest/download/pixi-$PLAT.tar.gz" | tar -xz -C "$DIR/.tools"
  fi
  # its download cache goes inside the install folder and is deleted afterwards (nothing left in your home folder)
  export PIXI_CACHE_DIR="$DIR/.tools/cache" RATTLER_CACHE_DIR="$DIR/.tools/cache"
  for pkg in "${NEED[@]}"; do
    echo "  安装 $pkg …"
    "$PIXI" global install --quiet "$pkg" >/dev/null || die "安装 $pkg 失败"
  done
  rm -rf "$DIR/.tools/cache"
  hash -r
  py_ok && node_ok && git_ok || die "自动安装后检查还是不通过，请把上面的输出发给我们"
fi

# 2. the code: a git clone, so running this again updates it
if [ -d "$DIR/.git" ]; then
  say "2/4 更新代码"
  # in two steps, so that a network fault is not blamed on changed files
  git -C "$DIR" fetch origin || die "连不上 GitHub（网络，或者 git 设置的代理没有打开）。程序文件没有动过，好了再运行一次更新"
  git -C "$DIR" merge --ff-only '@{u}' || die "更新失败：$DIR 里的程序文件被改动过？"
else
  [ -e "$DIR" ] && [ -n "$(ls -A "$DIR" 2>/dev/null | grep -v '^\.tools$')" ] && die "$DIR 已经存在而且不是空的。再运行一次安装，换一个文件夹"
  say "2/4 下载 Animation Studio → $DIR"
  git clone --depth 1 -b "$BRANCH" "$GIT_URL" "$TMP/src"
  mkdir -p "$DIR"; cp -a "$TMP/src/." "$DIR/"
fi
cd "$DIR"
# a workspace somewhere else: written to local.env before setup reads it (an existing local.env is never changed)
if [ -n "$WS" ] && [ "$WS" != "$DIR/workspace" ] && [ ! -f local.env ]; then
  { cat local.env.example; printf '\n# 安装时选的作品位置\nSTUDIO_WORKSPACE=%s\n' "$WS"; } > local.env
fi
# 3. packages, config, workspace with the demo, web page
say "3/4 安装程序包、建工作区（第一次要下载几百 MB，请稍等）"
studio/tools/setup.sh
[ -n "${CSS_NO_SOUND:-}" ] || [ -d workspace/library/sound/audio ] || studio/tools/fetch-sound.sh || echo "（音效库没下载完，可以稍后运行 studio/tools/fetch-sound.sh）"

# 4. start and open the browser
say "4/4 启动"
studio/tools/start.sh
source studio/tools/env.sh   # STUDIO_HOST / STUDIO_PORT (environment, else local.env)
URL="http://${STUDIO_HOST:-127.0.0.1}:${STUDIO_PORT:-8686}"
if command -v open >/dev/null 2>&1 && [ "$(uname -s)" = Darwin ]; then open "$URL"
elif command -v xdg-open >/dev/null 2>&1 && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then xdg-open "$URL" >/dev/null 2>&1 || true
fi
cat <<EOF

✓ 装好了，已经启动：$URL
  以后启动：$DIR/studio/tools/start.sh
  停止：    $DIR/studio/tools/stop.sh
  更新：    再运行一次安装命令
EOF
