# Shared by the tools: where things are, and which Python / Node to use.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
STUDIO="$ROOT/studio"
# machine-specific settings live in $ROOT/local.env (not in git)
# (a variable already set in the environment wins, the same rule as pipeline/paths.py and studio.py)
if [ -f "$ROOT/local.env" ]; then
  while IFS= read -r _l || [ -n "$_l" ]; do
    _l="${_l%$'\r'}"; case "$_l" in ''|'#'*|[[:space:]]'#'*) continue ;; esac
    _k="${_l%%=*}"; _k="${_k//[[:space:]]/}"; _v="${_l#*=}"; _v="${_v#"${_v%%[![:space:]]*}"}"; _v="${_v%"${_v##*[![:space:]]}"}"
    _v="${_v#[\"\']}"; _v="${_v%[\"\']}"
    [ -n "$_k" ] && [ -z "${!_k+x}" ] && export "$_k=$_v"
  done < "$ROOT/local.env"; unset _l _k _v
fi
_abs() { case "$1" in /*) printf '%s' "$1" ;; *) (cd "$ROOT" && mkdir -p "$1" && cd "$1" && pwd) ;; esac; }
# your content (its own git repo) and this machine's data (.venv, .env, cache, exports, var); see local.env.example
WS="$(_abs "${STUDIO_WORKSPACE:-workspace}")"
LOCAL="$(_abs "${STUDIO_LOCAL:-.}")"
VENV="$LOCAL/.venv"
PY="$VENV/bin/python"; [ -x "$VENV/Scripts/python.exe" ] && PY="$VENV/Scripts/python.exe"   # (Windows: Git Bash, e.g. an AI coding assistant)
# Python / Node / git that install.sh had to install (only the ones missing or too old on this machine)
[ -d "$ROOT/.tools/pixi-home/bin" ] && export PATH="$ROOT/.tools/pixi-home/bin:$PATH"
[ -n "${STUDIO_NODE_BIN:-}" ] && export PATH="$STUDIO_NODE_BIN:$PATH"
export STUDIO_NODE_BIN="${STUDIO_NODE_BIN:-$(dirname "$(command -v node 2>/dev/null || echo /usr/bin/node)")}"
export PYTHONUTF8=1   # Python reads, writes and prints UTF-8 (Windows defaults to the local code page)
export STUDIO_HOST="${STUDIO_HOST:-127.0.0.1}"
export STUDIO_PORT="${STUDIO_PORT:-8686}"
_inst="${STUDIO_INSTANCE:-}"; _inst="${_inst//[^A-Za-z0-9_.-]/-}"; PIDFILE="$LOCAL/var/server${_inst:+-$_inst}.pid"
