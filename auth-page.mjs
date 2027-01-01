// 登录页（A 样式：简洁卡片），跟随系统深浅色，语言跟随面板设置
export const loginPage = (nonce) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LZ12</title>
<style nonce="${nonce}">
:root{--bg:#f8f8f8;--card:#fff;--fg:#202020;--muted:#747474;--line:#00000018;--go:#202020;--gofg:#fff;--err:#c0392b}
@media(prefers-color-scheme:dark){:root{--bg:#191919;--card:#212121;--fg:#eee;--muted:#ababab;--line:#ffffff22;--go:#eee;--gofg:#191919;--err:#ff8f80}img{filter:invert(1)}}
*{box-sizing:border-box;margin:0;padding:0}
body{font:15px/1.6 system-ui,'Noto Sans CJK SC',sans-serif;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--fg)}
main{width:min(370px,100%);background:var(--card);border:1px solid var(--line);border-radius:20px;padding:36px 32px 28px;box-shadow:0 18px 50px #0000000f}
header{text-align:center;margin-bottom:24px}header img{width:54px;height:54px}h1{font-size:22px;margin-top:6px}header p{color:var(--muted);font-size:13px}
form{display:flex;flex-direction:column;gap:14px}
input:not([type=checkbox]){width:100%;height:46px;border:1px solid var(--line);border-radius:11px;padding:0 14px;background:transparent;color:inherit;font:inherit;font-size:16px;outline:none}
input:not([type=checkbox]):focus{border-color:var(--fg)}
button{height:46px;border:0;border-radius:11px;background:var(--go);color:var(--gofg);font:inherit;font-weight:600;cursor:pointer}button:disabled{opacity:.5}
label{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--muted)}label input{accent-color:#2f7d4f;width:15px;height:15px}
#error{color:var(--err);font-size:13px;text-align:center}#error:empty{display:none}
footer{text-align:center;margin-top:20px;font-size:12px;color:var(--muted)}code{font-family:ui-monospace,monospace}
</style></head><body><main>
<header><img src="/mark.svg" alt=""><h1>LZ12</h1><p data-t="sub"></p></header>
<form><input id="password" type="password" autocomplete="current-password" required autofocus>
<input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" hidden>
<div id="error" role="alert"></div>
<label><input id="remember" type="checkbox" checked><span data-t="keep"></span></label><button id="go" data-t="go"></button></form>
<footer><span data-t="forgot"></span> <code>~/.local/bin/lz12-passwd</code></footer></main>
<script nonce="${nonce}">
const en = localStorage.getItem('lz12.language') !== 'zh'
const T = en
  ? { sub: 'Enter your password', password: 'Password', code: '6-digit verification code', keep: 'Remember this device for 30 days', go: 'Sign in', forgot: 'Forgot it? Run in the host terminal:', wrong: 'Incorrect password', wrong2: 'Incorrect password or code', left: (n) => ', ' + n + ' tries left', locked: (m) => 'Too many attempts. Try again in ' + m + ' min', fail: 'Sign-in failed. Check the connection' }
  : { sub: '输入密码进入面板', password: '密码', code: '6 位动态验证码', keep: '记住这台设备 30 天', go: '登录', forgot: '忘记密码？在本机终端运行', wrong: '密码不对', wrong2: '密码或验证码不对', left: (n) => '，还可以再试 ' + n + ' 次', locked: (m) => '尝试次数过多，请 ' + m + ' 分钟后再试', fail: '登录失败，请检查网络' }
document.documentElement.lang = en ? 'en' : 'zh-CN'
const $ = (id) => document.getElementById(id)
for (const e of document.querySelectorAll('[data-t]')) e.textContent = T[e.dataset.t]
$('password').placeholder = T.password
$('code').placeholder = T.code
let two = false
fetch('/auth/state').then((r) => r.json()).then((s) => {
  if (s.authed) return location.reload()
  two = s.totp
  $('code').hidden = !two
  $('code').required = two
})
document.querySelector('form').onsubmit = async (e) => {
  e.preventDefault()
  $('go').disabled = true
  $('error').textContent = ''
  try {
    const r = await fetch('/auth/login', { method: 'POST', headers: { 'X-LZ12': '1' }, body: JSON.stringify({ password: $('password').value, code: $('code').value, remember: $('remember').checked }) })
    if (r.ok) return location.reload()
    const d = await r.json()
    $('error').textContent = d.error === 'locked' ? T.locked(d.minutes) : d.error === 'wrong' ? (two ? T.wrong2 : T.wrong) + T.left(d.left) : T.fail
    $('code').value = ''
  } catch {
    $('error').textContent = T.fail
  }
  $('go').disabled = false
}
</script></body></html>`
