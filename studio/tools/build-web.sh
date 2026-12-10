#!/usr/bin/env bash
# Build the web page (studio/web → studio/web/dist). Run after changing studio/web/src. (studio.py build-web)
source "$(dirname "$0")/env.sh"; exec "$PY" "$STUDIO/tools/studio.py" build-web "$@"
