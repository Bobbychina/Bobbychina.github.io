#!/usr/bin/env bash
# 与 portal_release.py 放在同一目录。无参数只列快照，latest 或时间戳恢复指定包。
set -euo pipefail
tool="$(cd -- "$(dirname -- "$0")" && pwd)/portal_release.py"
if [ "${1:-}" = recover ]; then
  result=$(sudo python3 -I "$tool" recover)
  printf '%s\n' "$result"
  if [ "$result" = 'No interrupted release' ]; then exit 0; fi
else
  sudo python3 -I "$tool" rollback "$@"
fi
if [ "$#" -gt 0 ] && sudo docker container inspect bobbycn-agent-directory >/dev/null 2>&1; then
  sudo docker restart bobbycn-agent-directory >/dev/null
fi
