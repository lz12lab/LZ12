import { spawnSync } from 'node:child_process'
// Inspect the connected Unix socket, never a caller-supplied PID.
export function trustedPeer(socket, ancestor, exact = false) {
  if (process.platform !== 'linux') return false
  try {
    const result = spawnSync(
      '/usr/bin/python3',
      [
        '-I',
        '-c',
        `
import socket,struct,sys,os
s=socket.socket(fileno=3)
pid,uid,gid=struct.unpack('3i',s.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,12))
def parent(n):
 with open('/proc/%d/status'%n) as f:
  return int(next(l.split()[1] for l in f if l.startswith('PPid:')))
if sys.argv[1]=='exact':
 sys.exit(0 if pid==int(sys.argv[2]) else 1)
else:
 for _ in range(24):
  if pid<=1:break
  if pid==int(sys.argv[2]):sys.exit(0)
  pid=parent(pid)
sys.exit(1)
`,
        exact ? 'exact' : 'ancestor',
        String(ancestor),
      ],
      {
        stdio: ['ignore', 'ignore', 'ignore', socket._handle.fd],
        timeout: 2400,
      },
    )
    return result.status === 0
  } catch {
    return false
  }
}
