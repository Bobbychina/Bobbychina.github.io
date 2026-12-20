#!/usr/bin/env bash
set -euo pipefail
remote="$DEPLOY_USER@$DEPLOY_HOST"
archive="/tmp/portal-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT.tar.gz"
opts=(-i "$HOME/.ssh/deploy_key" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20)
mounted_html() {
  ssh "${opts[@]}" "$remote" 'bash -s' <<'REMOTE'
set -euo pipefail
service=bobbycn-agent-directory
if [[ "$(sudo docker inspect --format '{{.State.Running}}' "$service" 2>/dev/null || true)" == true ]]; then
  sudo docker inspect --format '{{range .Mounts}}{{println .Source}}{{end}}' "$service" |
    while IFS= read -r path; do
      case "$path" in
        /var/www/portal/*.html) stat -c '%d:%i' -- "$path" ;;
      esac
    done | sort
fi
REMOTE
}
scp "${opts[@]}" /tmp/portal.tar.gz "$remote:$archive"
before=$(mounted_html)
run_id="$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
rebind_if_changed() {
  local after
  after=$(mounted_html) || return 1
  if [[ -n "$before" && -n "$after" && "$before" != "$after" ]]; then
    ssh "${opts[@]}" "$remote" 'sudo docker restart bobbycn-agent-directory >/dev/null' || return 1
  fi
  before=$after
}
public_check() {
  ssh "${opts[@]}" "$remote" "python3 -I -B - '$1' ${2:-}" < tools/verify_public.py | tee -a "$GITHUB_STEP_SUMMARY"
}
rollback() {
  trap - ERR
  echo "::error::发布未通过，检查是否仍为本次事务"
  result=$(ssh "${opts[@]}" "$remote" "sudo python3 -I - rollback-failed '$GITHUB_SHA' '$run_id'" < tools/portal_release.py)
  previous=$(printf '%s\n' "$result" | sed -n 's/^RESTORED=//p')
  [[ "$previous" =~ ^[a-f0-9]{40}$ ]] || exit 1
  rebind_if_changed
  public_check "$previous" --restored
  echo "已回退并验证 $previous" >> "$GITHUB_STEP_SUMMARY"
  exit 1
}
trap rollback ERR
ssh "${opts[@]}" "$remote" "sudo python3 -I - deploy '$archive' '$GITHUB_SHA' --run '$run_id'" < tools/portal_release.py
ssh "${opts[@]}" "$remote" "rm -f -- '$archive'"
rebind_if_changed || rollback
public_check "$GITHUB_SHA" || rollback
python3 tools/verify_public.py "$GITHUB_SHA" --runner \
  --verified-commit "$GITHUB_SHA" | tee -a "$GITHUB_STEP_SUMMARY"
record_checks() {
  ssh "${opts[@]}" "$remote" "sudo python3 -I - record-checks '$GITHUB_SHA' '$run_id'" < tools/portal_release.py
}
# Only an ambiguous SSH disconnect can replay this idempotent acknowledgement.
if ! summary=$(record_checks || { [[ $? == 255 ]] && record_checks; }); then
  rollback
fi
printf '%s\n' "$summary" | tee -a "$GITHUB_STEP_SUMMARY"
trap - ERR
echo "源站及运行器检查完成 $GITHUB_SHA" >> "$GITHUB_STEP_SUMMARY"
