#!/usr/bin/env bash
# Download the sound library (about 80 MB, all CC0) from each recording's original source into <workspace>/library/sound/audio.
# The sources, authors and licenses are listed in <workspace>/library/sound/sources.toml.
source "$(dirname "$0")/env.sh"; exec "$PY" "$STUDIO/tools/studio.py" fetch-sound "$@"
