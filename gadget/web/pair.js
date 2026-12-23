const local = (en, zh) => (document.documentElement.lang === 'zh' ? zh : en)
const el = (id) => document.getElementById(id)
const parentOrigin = 'http://' + location.hostname + ':3002'
const embedded = parent !== window
let mode = '',
  sending = false,
  reading = false,
  previous = ''
if (embedded) {
  document.documentElement.className = 'embedded'
  if (['#dark', '#light'].includes(location.hash))
    document.documentElement.style.colorScheme = location.hash.slice(1)
  new ResizeObserver(() =>
    parent.postMessage(
      { type: 'museSize', height: document.querySelector('main').offsetHeight },
      parentOrigin,
    ),
  ).observe(document.querySelector('main'))
}
const messages = {
  pair: local('Starting Bluetooth pairing\u2026', '正在启动蓝牙配对…'),
  waiting: local('Waiting for phone confirmation', '等待手机确认'),
  stopping: local('Restoring Bluetooth\u2026', '正在恢复蓝牙状态…'),
  failed: local(
    'Check Bluetooth and network access on the server.',
    '配对服务操作失败，请检查服务器蓝牙和网络。',
  ),
  check: local('Unpair and try again.', '绑定状态异常，请解除配对后重试。'),
  invalid: local(
    'Invalid token. Generate a new one.',
    '令牌无效，请重新获取。',
  ),
  expired: local('Pairing expired. Try again.', '配对未完成或已超时，请重试。'),
  cancelled: local('Pairing cancelled', '配对已取消'),
  removed: local('Local pairing removed', '已解除本地绑定'),
  unpair: local('Unpairing\u2026', '正在解除配对…'),
  reset: local('Resetting device\u2026', '正在重置设备…'),
}
function resetConfirm() {
  mode = ''
  el('word').value = ''
  el('confirm').hidden = true
  el('options').hidden = false
}
async function poll() {
  if (reading || sending) return
  reading = true
  try {
    const r = await fetch('/status', { cache: 'no-store' })
    if (!r.ok) throw Error()
    const s = await r.json()
    if (sending) return
    const key = String(s.paired) + '/' + s.connected
    if (key !== previous) {
      resetConfirm()
      if (embedded) parent.postMessage({ type: 'museChanged' }, parentOrigin)
      previous = key
    }
    el('status').textContent =
      messages[s.phase] ||
      (s.connected
        ? local('Connected to Muse AI', '已连接 Muse AI')
        : s.paired
          ? local('Paired, waiting for Muse', '已配对，等待 Muse 上线')
          : s.paired === false
            ? local('Not paired', '尚未配对')
            : local('Waiting for Muse service\u2026', '正在等待 Muse 服务…'))
    el('setup').hidden = s.busy || s.paired !== false
    el('pending').hidden = !['pair', 'waiting'].includes(s.phase)
    el('phone').hidden = s.phase !== 'waiting'
    el('device').textContent = s.device || ''
    el('time').textContent =
      Math.floor(s.seconds / 60) + ':' + String(s.seconds % 60).padStart(2, '0')
    el('manage').hidden = s.busy || !s.paired
  } catch {
    el('status').textContent = local(
      'Connection lost. Retrying\u2026',
      '连接中断，正在重试…',
    )
  } finally {
    reading = false
  }
}
async function submit(body) {
  if (sending) return
  sending = true
  el('error').textContent = ''
  document.querySelectorAll('button').forEach((b) => (b.disabled = true))
  try {
    const r = await fetch('/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Muse': '1' },
      body: JSON.stringify(body),
    })
    if (!r.ok) throw Error()
    resetConfirm()
  } catch {
    el('error').textContent = local(
      'Could not complete the request. Check the current status.',
      '请求未完成，请检查当前状态。',
    )
  } finally {
    sending = false
    document.querySelectorAll('button').forEach((b) => (b.disabled = false))
    poll()
  }
}
el('start').onclick = () => {
  const token = el('token').value.trim()
  if (!/^mgst_[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(token)) {
    el('error').textContent = local(
      'Paste the complete Muse SDK token.',
      '请粘贴完整的 Muse SDK 令牌。',
    )
    return
  }
  el('token').value = ''
  submit({ op: 'pair', token })
}
el('token').onkeydown = (e) => {
  if (e.key === 'Enter') el('start').click()
}
el('cancel').onclick = () => submit({ op: 'cancel' })
for (const op of ['unpair', 'reset'])
  el(op).onclick = () => {
    mode = op
    el('options').hidden = true
    el('confirm').hidden = false
    el('prompt').textContent =
      local('Type ', '请输入 ') +
      op.toUpperCase() +
      local(' to confirm ', ' 确认') +
      el(op).textContent
    el('remove').disabled = true
    el('word').focus()
  }
el('word').oninput = () =>
  (el('remove').disabled = el('word').value !== mode.toUpperCase())
el('remove').onclick = () => submit({ op: mode, confirm: el('word').value })
el('back').onclick = resetConfirm
poll()
setInterval(poll, 1200)
