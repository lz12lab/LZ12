import { Buffer } from 'node:buffer'
export function mask(text, entry) {
  if (!entry?.secret) return String(text)
  const variants = new Set()
  const add = (value) => {
    if (value) variants.add(value)
  }
  function encode(value) {
    const bytes = Buffer.from(value)
    add(value)
    add(JSON.stringify(value).slice(1, -1))
    const hex = bytes.toString('hex')
    add(hex)
    add(hex.toUpperCase())
    const pct = hex.replace(/../g, (x) => '%' + x)
    add(pct)
    add(pct.toUpperCase())
    const uri = encodeURIComponent(bytes.toString())
    add(uri)
    add(uri.replace(/%../g, (x) => x.toLowerCase()))
    add(new URLSearchParams({ v: bytes.toString() }).toString().slice(2))
    const b64 = bytes.toString('base64')
    for (const v of [b64, b64.replaceAll('+', '-').replaceAll('/', '_')]) {
      add(v)
      add(v.replace(/=+$/, ''))
      add(encodeURIComponent(v))
    }
  }
  for (const s of [
    entry.secret,
    entry.secret + '\n',
    entry.user ? entry.user + ':' + entry.secret : null,
  ])
    if (s) encode(s)
  const clean = String(text)
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/[\x00-\x08\x0b-\x1f\x7f\u200b-\u200d\ufeff]/g, '')
  let out = clean
  for (const key of [...variants].sort((a, b) => b.length - a.length))
    out = out.replaceAll(key, '[已隐藏]')
  return out
}
