import { createConnection } from 'node:net'
import { StringDecoder } from 'node:string_decoder'

export function gadget(request, ms = 2500) {
  return new Promise((resolve, reject) => {
    const socket = createConnection(
      process.env.LZ12_GADGET_SOCKET || '/run/lz12-muse/chat.sock',
    )
    const decoder = new StringDecoder('utf8')
    let buf = ''
    const timer = setTimeout(
      () =>
        socket.destroy(
          Error('Muse AI 响应超时，请检查 Muse App，避免重复发送。'),
        ),
      ms,
    )
    socket.on('connect', () => socket.write(JSON.stringify(request) + '\n'))
    socket.on('error', reject)
    socket.on('close', () => {
      clearTimeout(timer)
      reject(Error('Muse AI 连接已关闭'))
    })
    socket.on('data', (chunk) => {
      buf += decoder.write(chunk)
      if (buf.length > 12 * 1024 * 1024)
        return socket.destroy(Error('Muse AI 响应过大'))
      if (buf.includes('\n')) {
        try {
          resolve(JSON.parse(buf.split('\n', 1)[0]))
        } catch {
          reject(Error('Muse AI 响应格式错误'))
        }
        socket.destroy()
      }
    })
  })
}
export async function museStatus() {
  const r = await gadget({ op: 'muse_name' }).catch(() => null)
  return {
    muse: r?.ok === true,
    musePaired: r?.paired === true,
    museInstalled: !!r,
    museModels: [{ id: 'muse-ai', label: 'Muse AI', levels: ['none'] }],
  }
}
