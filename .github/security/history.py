"""Count high-confidence key markers on added text lines. Never print matches."""
import re, subprocess, sys
rules = re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{75,}|sb_secret_[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16}|sk_live_[A-Za-z0-9]{20,})\b')
args = ['git','log','--all','--root','--full-history','--diff-merges=first-parent','--format=','--no-ext-diff','--no-textconv','-p','-U0']
with subprocess.Popen(args,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL) as git:
    count = sum(1 for line in git.stdout if line.startswith(b'+') and rules.search(line))
if git.returncode:
    sys.exit('History unavailable')
print('Suspect additions:', count)
sys.exit(int(count>0))
