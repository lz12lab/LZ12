import os, sys
sys.path.insert(0, '/opt/lz12-muse')
from musegadget import config
from musegadget.pair import pair, PairOutcome

os.umask(0o077)
token = sys.stdin.readline(128).strip()
os.environ[config.SDK_TOKEN_ENV] = token
if not token or not config.sdk_token():
    sys.exit(2)
result = pair(on_open=lambda w: print(w.ble_name, flush=True), timeout_s=600)
if result.outcome != PairOutcome.PAIRED:
    sys.exit(3 if result.outcome == PairOutcome.INVALID_SDK_TOKEN else 4)
(config.state_dir()/config.SDK_TOKEN_FILE).write_text(token)
