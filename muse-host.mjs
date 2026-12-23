import { savePicture } from './muse-picture.mjs'
import { gadget } from './muse.mjs'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
const send = (data) => console.log(JSON.stringify(data))
const input = createInterface({ input: process.stdin })
input.once('line', async (line) => {
  try {
    const { text, native, image } = JSON.parse(line)
    const id = native || randomUUID()
    send({ type: 'ready', native: id })
    const result = await gadget(
      { session_id: id, message: text, wait: 300, image },
      325000,
    )
    const parts = [result.reply].filter(Boolean)
    let missed = result.picture_error
    for (const encoded of result.pictures || []) {
      try {
        parts.push(savePicture(process.cwd(), Buffer.from(encoded, 'base64')))
      } catch {
        missed = true
      }
    }
    if (missed)
      parts.push('Muse AI 返回了图片，但未能保存，请在 Muse App 中查看。')
    if (result.media_unavailable)
      parts.push('暂时无法检查 Muse AI 附件，请在 Muse App 中查看。')
    if (parts.length)
      send({ type: 'assistant', id: randomUUID(), text: parts.join('\n\n') })
    if (!result.ok || !parts.length || result.partial)
      throw Error(
        result.partial
          ? 'Muse AI 回复未完成，请在 Muse App 查看。'
          : '未收到完整回复，请检查 Muse App 和设备连接。消息可能已送达。',
      )
    send({ type: 'done' })
  } catch (e) {
    send({ type: 'done', error: e.message })
  } finally {
    input.close()
  }
})
