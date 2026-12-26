import { translateUI } from './i18n.mjs'
// 自定义服务商的显示名称，随登录状态一起更新。
let names = {}
export function setCustomProviders(list = []) {
  names = Object.fromEntries(
    list.flatMap((p) => [p.id, ...p.aliases].map((id) => [id, p.label])),
  )
}
export const customName = (ref) =>
  names[String(ref || '').split('/')[0]] || translateUI('自定义模型')
export const modelName = (agent, ref) =>
  agent === 'custom' && ref?.includes('/')
    ? ref.slice(ref.indexOf('/') + 1)
    : ref
