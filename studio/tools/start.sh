#!/usr/bin/env bash
# Start the studio server in the background. Listens on $STUDIO_HOST:$STUDIO_PORT (default 127.0.0.1:8686).
#   地址和端口在 local.env 里改（STUDIO_HOST / STUDIO_PORT）；默认只有本机能访问。实际做事的是 studio.py（Windows：start-studio.bat）
source "$(dirname "$0")/env.sh"; exec "$PY" "$STUDIO/tools/studio.py" start "$@"
