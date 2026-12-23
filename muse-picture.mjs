import { assetDir } from './projects.mjs'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
export function savePicture(root, raw) {
  if (!raw.length || raw.length > 6 * 1024 * 1024) throw Error('图片大小异常')
  const tag = raw.subarray(0, 12).toString('hex')
  const ext = tag.startsWith('89504e470d0a1a0a')
    ? 'png'
    : tag.startsWith('ffd8ff')
      ? 'jpg'
      : /^47494638(37|39)61/.test(tag)
        ? 'gif'
        : /^52494646........57454250/.test(tag)
          ? 'webp'
          : null
  if (!ext) throw Error('不支持的图片格式')
  const name = 'muse-' + randomUUID() + '.' + ext
  fs.writeFileSync(assetDir(root, 'Attachments') + '/' + name, raw, {
    flag: 'wx',
    mode: 0o600,
  })
  return '![Muse AI 图片](LZ12/Attachments/' + name + ')'
}
