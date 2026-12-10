#!/usr/bin/env bash
# Animation Studio 一键安装（Linux、macOS；Windows 在 WSL 里运行）：
#
#   curl -fsSL https://raw.githubusercontent.com/songshumei/opc-animation-studio/main/studio/tools/install.sh | bash
#
# 装到 ~/animation-studio（想换地方：CSS_DIR=/别的/路径）。不需要管理员密码，不改系统：
# 电脑上已有合适版本的 Python（3.11+）、Node（20+）、git 就直接用；缺的或太旧的才自动装，只装在这个文件夹里。再运行一次 = 更新到最新版，你的内容（workspace/）不动。
set -euo pipefail

REPO="${CSS_REPO:-songshumei/opc-animation-studio}"
BRANCH="${CSS_BRANCH:-main}"
GIT_URL="${CSS_GIT_URL:-https://github.com/$REPO.git}"
DIR="${CSS_DIR:-$HOME/animation-studio}"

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
py_ok()  { command -v python3 >/dev/null 2>&1 && python3 -c 'import sys, venv, ensurepip; sys.exit(0 if sys.version_info >= (3, 11) else 1)' >/dev/null 2>&1; }
node_ok() { command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1 && node -e 'process.exit(+process.versions.node.split(".")[0] >= 20 ? 0 : 1)' >/dev/null 2>&1; }
git_ok() { command -v git >/dev/null 2>&1 && git --version >/dev/null 2>&1; }
TOOLBIN="$DIR/.tools/pixi-home/bin"   # where missing tools go
export PATH="$TOOLBIN:$PATH"           # (also picked up by studio/tools/env.sh)
NEED=()
say "1/4 检查这台电脑上已有的软件"
if py_ok;   then echo "  ✓ Python $(python3 -c 'import platform; print(platform.python_version())')（用你已经装的）"; else echo "  · Python：没有或低于 3.11 → 自动安装 3.12"; NEED+=("python=3.12"); fi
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
  for pkg in "${NEED[@]}"; do
    echo "  安装 $pkg …"
    "$PIXI" global install --quiet "$pkg" >/dev/null || die "安装 $pkg 失败"
  done
  hash -r
  py_ok && node_ok && git_ok || die "自动安装后检查还是不通过，请把上面的输出发给我们"
fi

# 2. the code: a git clone, so running this again updates it
if [ -d "$DIR/.git" ]; then
  say "2/4 更新代码"
  git -C "$DIR" pull --ff-only || die "更新失败：$DIR 里的程序文件被改动过？"
else
  [ -e "$DIR" ] && [ -n "$(ls -A "$DIR" 2>/dev/null | grep -v '^\.tools$')" ] && die "$DIR 已经存在而且不是空的。换个地方：CSS_DIR=/别的/路径"
  say "2/4 下载 Animation Studio → $DIR"
  git clone --depth 1 -b "$BRANCH" "$GIT_URL" "$TMP/src"
  mkdir -p "$DIR"; cp -a "$TMP/src/." "$DIR/"
fi
cd "$DIR"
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
