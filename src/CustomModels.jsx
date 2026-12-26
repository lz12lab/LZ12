import { translateUI } from './i18n.mjs'
import { useState } from 'react'

const blank = { id: '', name: '', vision: false }
const empty = { label: '', baseURL: '', apiKey: '', models: [blank] }
const wide = { width: '100%' }

export default function CustomModels({ providers, installed, post, changed }) {
  const [form, setForm] = useState(null),
    [loading, setLoading] = useState(false)
  async function manage(op, model) {
    const result = await post('customModels', { op, model })
    if (result && op !== 'models') changed(result)
    return result
  }
  const set = (patch) => setForm((f) => (f ? { ...f, ...patch } : f))
  const setModel = (i, patch) =>
    set({
      models: form.models.map((m, j) => (i === j ? { ...m, ...patch } : m)),
    })
  async function load() {
    setLoading(true)
    const result = await manage('models', form)
    setLoading(false)
    if (!result) return
    setForm((f) => {
      if (!f) return f
      const kept = f.models.filter((m) => m.id.trim())
      const added = result.found
        .filter((id) => !kept.some((m) => m.id === id))
        .map((id) => ({ ...blank, id }))
      return { ...f, models: [...kept, ...added].slice(0, 50) }
    })
  }
  const field = (key, title, hint, type = 'text') => (
    <label style={{ display: 'block', marginTop: 8 }}>
      <small>{title}</small>
      <input
        required={key !== 'apiKey' || !form.id}
        style={wide}
        type={type}
        autoComplete={type === 'password' ? 'new-password' : 'off'}
        placeholder={hint}
        value={form[key]}
        onChange={(e) => set({ [key]: e.target.value })}
      />
    </label>
  )
  return (
    <>
      <div className="inline">
        {translateUI('自定义模型（OpenAI 兼容）')}
        <div className="end" />
        <button onClick={() => setForm(form ? null : empty)}>
          {form ? translateUI('取消') : translateUI('添加')}
        </button>
      </div>
      {!installed && <small>{translateUI('服务器未安装 OpenCode')}</small>}
      {providers.map((p) => (
        <div className="auth" key={p.id}>
          <div>
            {p.label}
            <br />
            <small>
              {(p.saved || p.models)
                .map((m) => m.name || m.id)
                .join(translateUI('、'))}
              {p.models.length > (p.saved || p.models).length &&
                translateUI('，另有自动获取：') +
                  (p.models.length - p.saved.length)}{' '}
              · {p.baseURL}
            </small>
          </div>
          <button
            className="end"
            onClick={() => setForm({ ...p, models: p.saved || p.models, apiKey: '' })}
          >
            {translateUI('编辑')}
          </button>
          <button
            onClick={() =>
              window.confirm(translateUI('删除服务商？') + ' ' + p.label) && manage('remove', p)
            }
          >
            {translateUI('删除')}
          </button>
        </div>
      ))}
      {form && (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (await manage('save', form)) setForm(null)
          }}
        >
          {field('label', translateUI('服务商名称'), translateUI('例如 DeepSeek'))}
          {field('baseURL', translateUI('接口地址'), translateUI('例如 https://api.deepseek.com'))}
          {field(
            'apiKey',
            'API Key',
            form.id
              ? translateUI('留空表示不修改')
              : translateUI('只保存在服务器上'),
            'password',
          )}
          <div className="inline" style={{ marginTop: 10 }}>
            <small>{translateUI('模型')}</small>
            <div className="end" />
            <button type="button" disabled={loading} onClick={load}>
              {loading ? translateUI('获取中…') : translateUI('从接口获取')}
            </button>
            <button
              type="button"
              onClick={() => set({ models: [...form.models, blank] })}
            >
              {translateUI('手动添加')}
            </button>
          </div>
          {form.models.map((m, i) => (
            <div className="inline" key={i} style={{ marginTop: 6 }}>
              <input
                aria-label={translateUI('模型名')}
                style={{ flex: 1, minWidth: 0 }}
                placeholder={translateUI('模型名')}
                value={m.id}
                onChange={(e) => setModel(i, { id: e.target.value })}
              />
              <input
                aria-label={translateUI('显示名称')}
                style={{ flex: 1, minWidth: 0 }}
                placeholder={translateUI('显示名称（可选）')}
                value={m.name}
                onChange={(e) => setModel(i, { name: e.target.value })}
              />
              <label style={{ whiteSpace: 'nowrap' }}>
                <input
                  type="checkbox"
                  checked={m.vision}
                  onChange={(e) => setModel(i, { vision: e.target.checked })}
                />
                {translateUI('图片')}
              </label>
              <button
                type="button"
                aria-label={translateUI('移除模型')}
                onClick={() =>
                  set({ models: form.models.filter((_, j) => j !== i) })
                }
              >
                ×
              </button>
            </div>
          ))}
          <button className="primary" style={{ marginTop: 10 }}>
            {translateUI('保存')}
          </button>
        </form>
      )}
    </>
  )
}
