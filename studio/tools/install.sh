#!/usr/bin/env bash
# 一键安装：检查 Python / Node，装 Python 包和网页、渲染用的 Node 包，生成本机配置，建工作区（带示例项目），构建网页。
# （根目录的 install.sh 是给新用户的一句话安装，它会调用这个脚本。实际做事的是 studio.py setup。）
#   studio/tools/install.sh           安装
#   studio/tools/install.sh --check   只检查环境，不装任何东西
set -e
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source "$ROOT/studio/tools/env.sh"   # PATH with the tools the root install.sh had to add
for p in python3 python "$PY"; do
  if command -v "$p" >/dev/null 2>&1 && "$p" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)' 2>/dev/null; then
    exec "$p" "$STUDIO/tools/studio.py" setup "$@"
  fi
done
echo "✗ 需要 Python 3.11 或更新版本"; exit 1
