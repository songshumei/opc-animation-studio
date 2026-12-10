#!/usr/bin/env bash
# Stop the studio server (studio.py stop；Windows：stop-studio.bat)
source "$(dirname "$0")/env.sh"; exec "$PY" "$STUDIO/tools/studio.py" stop "$@"
