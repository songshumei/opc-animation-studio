#!/usr/bin/env bash
# Linux: the headless Chrome that renders videos needs a few system libraries (nss, nspr, expat).
# A fresh machine often lacks them. Without asking for an admin password, this puts the missing ones in
# .tools/chrome-libs (via pixi, conda-forge packages); the renderer adds that folder to LD_LIBRARY_PATH.
#   studio/tools/chrome-libs.sh   (install.sh runs it; safe to run again)
set -e
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source "$ROOT/studio/tools/env.sh"
[ "$(uname -s)" = Linux ] || exit 0
cd "$STUDIO/render"
npx --no-install remotion browser ensure >/dev/null
CHROME="$(find node_modules/.remotion/chrome-headless-shell -type f -name chrome-headless-shell 2>/dev/null | head -1)"
[ -x "$CHROME" ] || { echo "✗ 没找到渲染用的 Chrome（npx remotion browser ensure 失败？）"; exit 1; }
LIBS="$ROOT/.tools/chrome-libs"
missing() { LD_LIBRARY_PATH="$LIBS${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" ldd "$CHROME" | awk '/not found/ {print $1}'; }
M="$(missing)"
[ -z "$M" ] && { echo "✓ 渲染用的 Chrome 需要的系统库都有"; exit 0; }
echo "  Chrome 缺这些系统库：$(echo $M)"
echo "  → 自动安装到 .tools/chrome-libs（不改系统）"
PIXI="$ROOT/.tools/pixi"
if [ ! -x "$PIXI" ]; then
  case "$(uname -m)" in x86_64) PLAT=x86_64-unknown-linux-musl ;; aarch64|arm64) PLAT=aarch64-unknown-linux-musl ;;
    *) echo "✗ 不支持 $(uname -m)"; exit 1 ;; esac
  mkdir -p "$ROOT/.tools"
  curl -fsSL --retry 3 "https://github.com/prefix-dev/pixi/releases/latest/download/pixi-$PLAT.tar.gz" | tar -xz -C "$ROOT/.tools"
fi
ENVDIR="$ROOT/.tools/chrome-libs-env"
mkdir -p "$ENVDIR"
[ -f "$ENVDIR/pixi.toml" ] || "$PIXI" init -q "$ENVDIR" >/dev/null 2>&1
(cd "$ENVDIR" && "$PIXI" add -q nss nspr expat >/dev/null 2>&1) || { echo "✗ 下载 nss/nspr/expat 失败（网络？）"; exit 1; }
# link only these libraries (not the env's libgcc/libstdc++ etc., which could clash with the system's)
rm -rf "$LIBS"; mkdir -p "$LIBS"
for f in "$ENVDIR"/.pixi/envs/default/lib/lib{nss,nspr,plc,plds,smime,ssl,freebl,softokn,expat}*.so*; do
  [ -e "$f" ] && ln -sf "$f" "$LIBS/"
done
M="$(missing)"
if [ -n "$M" ]; then
  echo "✗ 还缺：$(echo $M)。用管理员权限装上它们（Ubuntu：sudo apt install libnss3 libexpat1 …）后就能出视频"; exit 1
fi
echo "✓ 已补齐，出视频时会自动用上"
