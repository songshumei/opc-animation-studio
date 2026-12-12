#!/usr/bin/env bash
# 并行开发：给每个 agent（或每件事）开一个独立的代码工作区，互不覆盖。
#   worktree.sh new <名字>    建 git worktree + 分支 wt/<名字> + 自己的测试端口（8737 起，跳过 8699）
#   worktree.sh list          列出工作区、分支领先 main 几个提交、端口、测试服务器在不在跑
#   worktree.sh rm <名字>     停掉它的测试服务器，删掉工作区（分支保留，合并后再手动删）
#
# 工作区放在 animation-studio 旁边的 wt/<名字>/（可用 STUDIO_WORKTREES 改）。它和主目录共用：
#   内容 workspace/、本机数据 local/（.venv、缓存、数据库）、node_modules、render/public/chars
# 不共用：代码、web/dist（在工作区里自己 build-web）、服务器端口、pid 文件和日志（STUDIO_INSTANCE）。
# 在工作区里照常用 studio/tools/start.sh / stop.sh / build-web.sh，只影响它自己的测试服务器。
# 合并：在主目录 git merge wt/<名字>，检查通过后再 build-web + 重启正式服务器（8686）。
set -euo pipefail
source "$(dirname "$0")/env.sh"
MAIN="$(git -C "$ROOT" worktree list --porcelain | sed -n '1s/^worktree //p')"   # the main checkout, even when run from a worktree
WTS="${STUDIO_WORKTREES:-$(dirname "$MAIN")/wt}"
FIRST_PORT=8737; SKIP_PORTS=" 8686 8699 "

die() { echo "$*" >&2; exit 1; }
LINKS=(studio/render/node_modules studio/render/public/chars studio/web/node_modules)
changes() { git -C "$1" status --porcelain -- . "${LINKS[@]/#/:!}"; }   # uncommitted work, not counting our links
port_of() { sed -n 's/^STUDIO_PORT=//p' "$1/local.env" 2>/dev/null | head -1; }
in_use() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null || (exec 3<>"/dev/tcp/$STUDIO_HOST/$1") 2>/dev/null; }

new() {
  local name="$1" dir port used=" "
  [[ "$name" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] || die "名字只能用字母、数字、- _ .：$name"
  dir="$WTS/$name"
  [ -e "$dir" ] && die "已经有了：$dir"
  for d in "$WTS"/*/; do [ -f "$d/local.env" ] && used+="$(port_of "$d") "; done
  port=$FIRST_PORT
  while [[ "$SKIP_PORTS$used" == *" $port "* ]] || in_use "$port"; do port=$((port + 1)); done
  mkdir -p "$WTS"
  if git -C "$MAIN" show-ref --verify --quiet "refs/heads/wt/$name"; then
    git -C "$MAIN" worktree add "$dir" "wt/$name"
  else
    git -C "$MAIN" worktree add -b "wt/$name" "$dir" main
  fi
  # machine settings: the main ones, with absolute data paths and this worktree's own port and instance
  {
    echo "# 工作区 $name 的本机设置（worktree.sh 生成，不进版本库）"
    grep -vE '^(STUDIO_PORT|STUDIO_INSTANCE|STUDIO_WORKSPACE|STUDIO_LOCAL)=' "$MAIN/local.env" 2>/dev/null || true
    echo "STUDIO_WORKSPACE=$WS"
    echo "STUDIO_LOCAL=$LOCAL"
    echo "STUDIO_PORT=$port"
    echo "STUDIO_INSTANCE=wt-$name"
  } > "$dir/local.env"
  # shared, installed or generated, not in git
  for p in "${LINKS[@]:0:2}"; do
    [ -e "$MAIN/$p" ] && [ ! -e "$dir/$p" ] && ln -s "$MAIN/$p" "$dir/$p"
  done
  [ -e "$dir/studio/web/node_modules" ] || ln -s ../render/node_modules "$dir/studio/web/node_modules"
  echo
  echo "工作区：$dir"
  echo "分支：  wt/$name（从 main $(git -C "$MAIN" rev-parse --short main) 开出）"
  echo "测试：  cd $dir && studio/tools/build-web.sh && studio/tools/start.sh   → 端口 $port"
}

list() {
  local any=
  for d in "$WTS"/*/; do
    [ -f "$d/local.env" ] || continue
    any=1
    local name port br ahead dirty state pidf pid
    name="$(basename "$d")"; port="$(port_of "$d")"
    br="$(git -C "$d" branch --show-current)"
    ahead="$(git -C "$d" rev-list --count main..HEAD 2>/dev/null || echo ?)"
    dirty="$(changes "$d" | wc -l | tr -d ' ')"
    pidf="$LOCAL/var/server-wt-$name.pid"; state="停"
    if [ -f "$pidf" ]; then pid="$(cat "$pidf")"; kill -0 "$pid" 2>/dev/null && state="运行中（进程 $pid）"; fi
    printf '%-20s %-22s 领先main %-3s 未提交 %-3s 端口 %-5s %s\n' "$name" "$br" "$ahead" "$dirty" "$port" "$state"
  done
  [ -n "$any" ] || echo "（没有工作区）"
}

rm_wt() {
  local name="$1" dir="$WTS/$1"
  [ -d "$dir" ] || die "没有这个工作区：$dir"
  [ -z "$(changes "$dir")" ] || die "$name 里还有没提交的改动，先提交或丢弃"
  (cd "$dir" && env -u STUDIO_WORKSPACE -u STUDIO_LOCAL -u STUDIO_PORT -u STUDIO_INSTANCE studio/tools/stop.sh) || true   # its own local.env, not ours
  git -C "$MAIN" worktree remove "$dir" --force   # --force: our untracked local.env and symlinks
  echo "已删除工作区 $name；分支 wt/$name 还在（合并后：git branch -d wt/$name）"
}

case "${1:-}" in
  new)  [ -n "${2:-}" ] || die "用法：worktree.sh new <名字>"; new "$2" ;;
  list|ls) list ;;
  rm)   [ -n "${2:-}" ] || die "用法：worktree.sh rm <名字>"; rm_wt "$2" ;;
  *)    sed -n '2,11s/^# \{0,1\}//p' "$0"; exit 1 ;;
esac
