import { AsyncLocalStorage } from 'node:async_hooks'
import en from './src/en.json' with { type: 'json' }
const locales = new AsyncLocalStorage()
export function localized(req, fn) {
  return locales.run(req.headers['x-lz12-language'] === 'zh' ? 'zh' : 'en', fn)
}
export const translateUI = (key) =>
  locales.getStore() === 'zh' ? key : (en[key] ?? key)
