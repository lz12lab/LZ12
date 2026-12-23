import configparser, fcntl, json, os, re, select, signal, subprocess as sp, sys, time
from pathlib import Path

def system(*args):
    return sp.run(['/usr/bin/systemctl', *args], stdin=sp.DEVNULL,
                  stdout=sp.PIPE, stderr=sp.DEVNULL, timeout=25)

def window(token):
    proc = sp.Popen(['/usr/bin/python3','-IB','/opt/lz12-muse/web/window.py'],
                    user='lz12-muse', group='lz12-muse', extra_groups=[], cwd='/',
                    env=dict(PATH='/usr/bin:/bin', LANG='C.UTF-8', MUSEGADGET_STATE_DIR='/var/lib/lz12-muse'),
                    stdin=sp.PIPE, stdout=sp.PIPE, stderr=sp.DEVNULL)
    try:
        proc.stdin.write(token.encode()+b'\n')
        proc.stdin.close()
        deadline = time.monotonic()+640
        while time.monotonic()<deadline:
            ready = select.select([0, proc.stdout], [], [], 1)[0]
            if 0 in ready:
                return 'cancelled'
            if proc.stdout in ready:
                line = proc.stdout.readline(128)
                if not line:
                    code = proc.wait(timeout=5)
                    return {0:'paired',3:'invalid',4:'expired'}.get(code,'failed')
                print('device '+line.decode().strip(), flush=True)
        return 'expired'
    finally:
        if proc.poll() is None:
            proc.send_signal(signal.SIGINT)
            try:
                proc.wait(timeout=6)
            except sp.TimeoutExpired:
                proc.kill()
                proc.wait()

def peripheral_mode():
    # Do not probe the phone's protected battery characteristic during SDK setup.
    cfg = configparser.ConfigParser(interpolation=None, strict=False, delimiters=('=',))
    cfg.optionxform = str
    cfg.read('/etc/bluetooth/main.conf')
    for section, key in [('General','ReverseServiceDiscovery'), ('GATT','Client')]:
        if not cfg.has_section(section):
            cfg.add_section(section)
        cfg.set(section, key, 'false')
    override.parent.mkdir(exist_ok=True)
    with temporary.open('w') as f:
        cfg.write(f, space_around_delimiters=False)
    override.write_text('[Service]\nBindReadOnlyPaths=/run/lz12-muse-blue.conf:/etc/bluetooth/main.conf\n')
    system('daemon-reload').check_returncode()

temporary = Path('/run/lz12-muse-blue.conf')
override = Path('/run/systemd/system/bluetooth.service.d/91-lz12-muse.conf')

def main():
    if not select.select([0],[],[],5)[0]:
        return 'failed'
    data = json.loads(sys.stdin.buffer.readline(512))
    op = data.get('op')
    if op in ('unpair','reset') and data.get('confirm')==op.upper():
        args = ['/usr/local/sbin/lz12-muse-unpair'] + (['--reset'] if op=='reset' else [])
        result = sp.run(args,input=(op.upper()+'\n').encode(),stdout=sp.DEVNULL,stderr=sp.DEVNULL)
        if result.returncode:
            system('start','lz12-muse')
            return 'failed'
        return 'removed'
    token = data.get('token','')
    if op!='pair' or not re.fullmatch(r'mgst_[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]',token):
        return 'invalid'
    lock = open('/run/lz12-muse-pair.lock','a')
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    paired = Path('/var/lib/lz12-muse/pairing.json')
    if paired.exists():
        return 'exists'
    masked = system('is-enabled','bluetooth').stdout.strip()==b'masked'
    inactive = system('is-active','--quiet','bluetooth').returncode!=0
    try:
        if masked:
            system('unmask','bluetooth').check_returncode()
        if inactive:
            peripheral_mode()
            system('start','bluetooth').check_returncode()
        state = window(token)
    finally:
        try:
            if inactive:
                system('stop','bluetooth').check_returncode()
        finally:
            try:
                if inactive:
                    override.unlink(missing_ok=True)
                    temporary.unlink(missing_ok=True)
                    system('daemon-reload').check_returncode()
            finally:
                if masked:
                    system('mask','bluetooth').check_returncode()
    if paired.exists():
        system('restart','lz12-muse').check_returncode()
        return 'paired' if state=='paired' else 'check'
    return state

try:
    result = main()
except Exception:
    result = 'failed'
print(result, flush=True)
