# Execute the production Bash driver with fake transports. No real deployment.
import os
import subprocess
from pathlib import Path
root=Path(__file__).resolve().parent.parent
step=(root/'tools/deploy-portal.sh').read_text(encoding='utf8')
mock="""set -euo pipefail
GITHUB_SHA=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
GITHUB_RUN_ID=45
GITHUB_RUN_ATTEMPT=2
DEPLOY_USER=mock
DEPLOY_HOST=mock
GITHUB_STEP_SUMMARY=/dev/null
ssh(){
 case "$*" in
  *rollback-failed*) echo "RESTORED=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"; echo rollback >&2 ;;
  *deploy*--run*) echo switched ;;
  *python3*bbbb*) echo restored ;;
  *python3*aaaa*) if [[ $bad == edge ]]; then return 1; fi; echo verified ;;
  *) : ;;
 esac
}
scp(){ :; }
python3(){ [[ $bad != runner ]]; }
"""
for bad in ['none','edge','runner']:
 r=subprocess.run([os.environ.get('BASH_EXE','bash')],input='bad='+bad+'\n'+mock+step,text=True,capture_output=True,cwd=root)
 if bad == 'none':
  assert r.returncode == 0 and 'rollback' not in r.stderr and 'verified' in r.stdout
 else:
  assert r.returncode != 0 and r.stderr.count('rollback') == 1 and 'restored' in r.stdout, bad
print('Release success and both rollback paths OK')
