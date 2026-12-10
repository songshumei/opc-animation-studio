#!/usr/bin/env bash
# Create a user or change a password:  studio/tools/set-password.sh <name> [--role admin|editor|viewer]
source "$(dirname "$0")/env.sh"; exec "$PY" "$STUDIO/tools/studio.py" set-password "$@"
