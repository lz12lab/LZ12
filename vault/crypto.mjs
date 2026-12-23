import { tr } from './locale.mjs'
import { argon2idAsync } from '@noble/hashes/argon2.js'
import { gcm } from '@noble/ciphers/aes.js'
const encoder = new TextEncoder()
const rand = (n) => crypto.getRandomValues(new Uint8Array(n))
const aad = encoder.encode('LZ12 vault v1')
function encode(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 16384)
    s += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(s)
}
function decode(s) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
}
export const uid = () =>
  Array.from(rand(16), (x) => x.toString(16).padStart(2, '0')).join('')
export function generate() {
  const alphabet =
    'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*-_+='
  let pw = ''
  while (pw.length < 24) {
    const i = rand(1)[0]
    if (i < 256 - (256 % alphabet.length)) pw += alphabet[i % alphabet.length]
  }
  return /[a-z]/.test(pw) &&
    /[A-Z]/.test(pw) &&
    /[0-9]/.test(pw) &&
    /[^a-z0-9]/i.test(pw)
    ? pw
    : generate()
}
export async function derive(password, salt = encode(rand(16))) {
  const s = decode(salt)
  if (s.length !== 16) throw Error(tr('无效的文件格式'))
  const input = encoder.encode(password)
  try {
    return {
      salt,
      key: await argon2idAsync(input, s, { m: 65536, t: 3, p: 1, dkLen: 32 }),
    }
  } finally {
    input.fill(0)
  }
}
export function encrypt(entries, material) {
  const iv = rand(12),
    bytes = encoder.encode(JSON.stringify(entries))
  try {
    return {
      v: 1,
      salt: material.salt,
      iv: encode(iv),
      data: encode(gcm(material.key, iv, aad).encrypt(bytes)),
    }
  } finally {
    bytes.fill(0)
  }
}
export async function decrypt(box, password) {
  if (
    box?.v !== 1 ||
    typeof box.salt !== 'string' ||
    decode(box.iv).length !== 12
  )
    throw Error(tr('无效的文件格式'))
  const material = await derive(password, box.salt)
  try {
    const bytes = gcm(material.key, decode(box.iv), aad).decrypt(
      decode(box.data),
    )
    try {
      const entries = JSON.parse(new TextDecoder().decode(bytes))
      if (
        !Array.isArray(entries) ||
        !entries.every(
          (e) =>
            typeof e.name === 'string' && typeof e.secret === 'string' && e.id,
        )
      )
        throw Error()
      return { material, entries }
    } finally {
      bytes.fill(0)
    }
  } catch {
    material.key.fill(0)
    throw Error(tr('主密码不正确或密文损坏'))
  }
}
