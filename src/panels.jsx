import { translateUI, language } from './i18n.mjs'
import React, { useEffect, useState, useRef } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Folder,
  File,
  FolderPlus,
  ChevronRight,
  ArrowUp,
  Plus,
  X,
  Check,
  Copy,
} from 'lucide-react'
export async function api(action, data = {}) {
  const r = await fetch('/api/' + action, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-LZ12': '1',
      'X-LZ12-Language': language,
    },
    body: JSON.stringify(data),
  })
  if (r.status === 401) location.reload()
  const json = await r.json()
  if (!r.ok) throw Error(json.error || translateUI('请求失败'))
  return json
}
export const socket = (route) => new WebSocket('ws://' + location.host + route)
let aliases = {}
export const setAliases = (a) => {
  aliases = a || {}
}
export const name = (p) => aliases[p] || p?.split('/').pop() || ''
export const parent = (p) => p.split('/').slice(0, -1).join('/')
export function Icon({ icon: I, title, active, ...props }) {
  return (
    <button
      type="button"
      className={'icon ' + (active ? 'active' : '')}
      title={title}
      aria-label={title}
      {...props}
    >
      <I size={17} />
    </button>
  )
}
export async function copy(text) {
  if (navigator.clipboard) return navigator.clipboard.writeText(text)
  const el = document.createElement('textarea')
  document.body.append(el)
  el.value = text
  el.select()
  document.execCommand('copy')
  el.remove()
}
export function CopyBtn({ text }) {
  const [ok, set] = useState(false)
  return (
    <Icon
      icon={ok ? Check : Copy}
      title={translateUI('复制')}
      onClick={async () => {
        await copy(text)
        set(true)
        setTimeout(() => set(false), 1200)
      }}
    />
  )
}
export function FolderPicker({ home, choose }) {
  const [data, set] = useState({ path: home, entries: [] }),
    [err, error] = useState(''),
    [input, type] = useState(home),
    [newDir, create] = useState('')
  function open(path) {
    error('')
    api('folders', { path })
      .then((r) => {
        set(r)
        type(r.path)
        create('')
      })
      .catch((e) => error(e.message))
  }
  useEffect(() => open(home), [home])
  async function add() {
    try {
      const r = await api('add', { path: input, name: newDir })
      choose(r.path)
    } catch (e) {
      error(e.message)
    }
  }
  return (
    <>
      <h3>{translateUI('打开项目')}</h3>
      <div className="inline">
        <Icon
          icon={ArrowUp}
          disabled={data.path === home}
          title={translateUI('上一级')}
          onClick={() => open(parent(data.path))}
        />
        <input
          value={input}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && open(input)}
        />
      </div>
      <div className="browse">
        {data.entries.map((x) => (
          <button key={x.name} onClick={() => open(data.path + '/' + x.name)}>
            <Folder />
            {x.name}
            <ChevronRight className="end" />
          </button>
        ))}
        {!data.entries.length && <p>{translateUI('此处没有子文件夹')}</p>}
      </div>
      {newDir !== null && (
        <input
          placeholder={translateUI('新建文件夹名称（可选）')}
          value={newDir}
          onChange={(e) => create(e.target.value)}
        />
      )}
      {err && <p className="error">{err}</p>}
      <div className="foot">
        <small>{translateUI('本地主机')}</small>
        <button className="primary" onClick={add}>
          {newDir ? translateUI('创建并打开') : translateUI('打开文件夹')}
        </button>
      </div>
    </>
  )
}
export function Files({ path, diff, attach, edit }) {
  const [file, pick] = useState(''),
    [res, set] = useState({}),
    [rev, refresh] = useState(0)
  useEffect(() => {
    let live = true
    set({})
    api(diff ? 'diff' : 'files', { path, file })
      .then((v) => live && set(v))
      .catch((e) => live && set({ error: e.message }))
    return () => {
      live = false
    }
  }, [path, file, diff, rev])
  return (
    <div className="fileview">
      <div className="bar">
        {!diff && (
          <Icon
            title={translateUI('上一级')}
            icon={ArrowLeft}
            disabled={!file}
            onClick={() => pick(parent(file))}
          />
        )}
        <span className="clip">
          {diff ? translateUI('工作区更改') : file || name(path)}
        </span>
        <div className="end" />
        {res.text != null && (
          <>
            <CopyBtn text={res.text} />
            <Icon
              title={translateUI('引用文件')}
              icon={Plus}
              onClick={() => attach(file)}
            />
          </>
        )}
        <Icon
          title={translateUI('刷新')}
          icon={RotateCw}
          onClick={() => refresh(rev + 1)}
        />
      </div>
      <div className="scroll">
        {res.error && <p>{res.error}</p>}
        {res.entries?.map((x) => (
          <button
            key={x.name}
            onClick={() => pick([file, x.name].filter(Boolean).join('/'))}
          >
            {x.dir ? <Folder /> : <File />}
            {x.name}
          </button>
        ))}
        {res.entries?.length === 0 && <p>{translateUI('文件夹为空')}</p>}
        {res.text != null && (
          <>
            <button onClick={() => edit(path + '/' + file)}>
              {translateUI('在文件管理器编辑')}
            </button>
            <pre>{res.text}</pre>
          </>
        )}
        {res.status != null && (
          <>
            <pre>{res.status}</pre>
            <pre>
              {res.diff.split('\n').map((l, i) => (
                <div
                  key={i}
                  className={
                    l.startsWith('+') ? 'ins' : l.startsWith('-') ? 'del' : ''
                  }
                >
                  {l}
                </div>
              ))}
            </pre>
          </>
        )}
      </div>
    </div>
  )
}
export function Shell({ path, login, refresh, mode, visible = true }) {
  const terminal = useRef(null)
  const [size, font] = useState(14)
  useEffect(() => {
    if (visible && mode) terminal.current?.focus()
  }, [visible])
  const el = useRef(null),
    [rev, set] = useState(0),
    [closed, close] = useState(false),
    [link, url] = useState('')
  useEffect(() => {
    close(false)
    url('')
    const ws = socket(
        mode
          ? '/ssh?mode=' + mode
          : '/terminal?path=' + encodeURIComponent(path),
      ),
      term = new Terminal({
        fontFamily: 'Menlo, monospace',
        fontSize: mode ? size : 13,
        scrollback: 10000,
        lineHeight: 1.3,
        cursorBlink: true,
        theme: { background: '#17181a', foreground: '#eee' },
      }),
      fit = new FitAddon()
    ws.binaryType = 'arraybuffer'
    const send = (x) => ws.readyState === 1 && ws.send(JSON.stringify(x))
    terminal.current = term
    term.attachCustomKeyEventHandler((e) => {
      if (
        e.type === 'keydown' &&
        e.key === 'c' &&
        (e.metaKey || (e.ctrlKey && e.shiftKey)) &&
        term.hasSelection()
      ) {
        e.preventDefault()
        copy(term.getSelection())
        return false
      }
      return true
    })
    term.loadAddon(fit)
    term.open(el.current)
    const resize = () => {
      if (el.current?.clientWidth) {
        fit.fit()
        send({ cols: term.cols, rows: term.rows })
      }
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el.current)
    const element = el.current
    element.addEventListener('fontchange', resize)
    term.onData((data) => send({ data }))
    ws.onopen = () => {
      resize()
      term.focus()
      if (login)
        send({
          data:
            login === 'agy'
              ? 'agy login --no-browser\r'
              : 'claude auth login\r',
        })
    }
    let output = ''
    ws.onmessage = (e) => {
      term.write(new Uint8Array(e.data))
      if (login) {
        output = (output + new TextDecoder().decode(e.data)).slice(-20000)
        const v = output
          .replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '')
          .match(
            /https:\/\/(?:accounts\.google\.com|antigravity\.google|claude\.ai|platform\.claude\.com|console\.anthropic\.com)\/[^\s\x1b]+/,
          )
        if (v) url(v[0])
      }
    }
    ws.onclose = () => {
      close(true)
      term.writeln(translateUI('\r\n[会话已断开，可重新连接]'))
    }
    return () => {
      observer.disconnect()
      element.removeEventListener('fontchange', resize)
      ws.onmessage = null
      ws.onopen = null
      terminal.current = null
      term.dispose()
      ws.onclose = null
      ws.close()
    }
  }, [path, rev, login, mode])
  useEffect(() => {
    if (mode && terminal.current) {
      terminal.current.options.fontSize = size
      window.dispatchEvent(new Event('resize'))
      el.current?.dispatchEvent(new Event('fontchange'))
    }
  }, [size])
  return (
    <div className="term">
      <div className="bar">
        <span>
          {closed
            ? translateUI('已断开')
            : mode
              ? mode === 'openssh'
                ? 'OpenSSH · 127.0.0.1:22'
                : translateUI('主机终端 · ~')
              : name(path)}
        </span>
        {mode && (
          <>
            <div className="end" />
            <button
              title={translateUI('减小字号')}
              onClick={() => font(Math.max(10, size - 1))}
            >
              −
            </button>
            {size}
            <button
              title={translateUI('增大字号')}
              onClick={() => font(Math.min(28, size + 1))}
            >
              ＋
            </button>
            <button
              onClick={() => {
                terminal.current.clear()
                terminal.current.focus()
              }}
            >
              {translateUI('清屏')}
            </button>
          </>
        )}
        {login && (
          <>
            {link && (
              <a href={link} target="_blank" rel="noreferrer">
                {translateUI('打开登录页')}
              </a>
            )}
            <button onClick={refresh}>{translateUI('检查登录状态')}</button>
          </>
        )}
        <Icon
          icon={RotateCw}
          title={translateUI('重开终端')}
          onClick={() => {
            if (
              !mode ||
              closed ||
              confirm(translateUI('断开当前终端并重新连接？'))
            )
              set(rev + 1)
          }}
        />
      </div>
      <div
        className="xwrap"
        ref={el}
        onPointerDown={() => terminal.current?.focus()}
      />
      {mode && (
        <div className="touchkeys">
          {[
            ['Esc', '\x1b'],
            ['Tab', '\t'],
            ['Ctrl C', '\x03'],
            ['↑', '\x1b[A'],
            ['↓', '\x1b[B'],
            ['←', '\x1b[D'],
            ['→', '\x1b[C'],
          ].map(([label, key]) => (
            <button
              key={label}
              onClick={() => {
                terminal.current.input(key)
                terminal.current.focus()
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
export function Browser({ path, destination }) {
  const [mode, setMode] = useState(''),
    [busy, setBusy] = useState(false)
  const currentMode = useRef('')
  currentMode.current = mode
  const manual = mode === 'manual'
  const drag = useRef(false),
    lastMove = useRef(0),
    opened = useRef()
  const [url, set] = useState(''),
    [err, error] = useState(''),
    [rev, reload] = useState(0),
    [ready, show] = useState(false)
  const [tabs, setTabs] = useState([]),
    [index, pickTab] = useState(0),
    [zoom, setZoom] = useState(1)
  const img = useRef(),
    field = useRef(),
    ws = useRef(),
    keyboard = useRef()
  const send = (obj) => {
    if (ws.current?.readyState === 1)
      ws.current.send(JSON.stringify({ mode: currentMode.current, ...obj }))
  }
  const xy = (e) => {
    const b = img.current.getBoundingClientRect()
    return {
      x: ((e.clientX - b.left) * img.current.naturalWidth) / b.width,
      y: ((e.clientY - b.top) * img.current.naturalHeight) / b.height,
    }
  }
  useEffect(() => {
    const w = (ws.current = socket('/browser?path=' + encodeURIComponent(path)))
    let src
    setTabs([])
    set('')
    setMode('')
    setBusy(false)
    show(false)
    error('')
    w.onmessage = (e) => {
      if (typeof e.data === 'string') {
        const a = JSON.parse(e.data)
        if (a.switching !== undefined) setBusy(a.switching)
        if (a.switching || a.mode) {
          show(false)
          setTabs([])
          set('')
          drag.current = false
        }
        if (a.mode) setMode(a.mode)
        if (a.tabs) {
          setTabs(a.tabs)
          pickTab(a.index)
        }
        if (a.error) error(a.error)
        if (a.url && document.activeElement !== field.current)
          set(a.url === 'about:blank' ? '' : a.url)
      } else {
        if (src) URL.revokeObjectURL(src)
        img.current.src = src = URL.createObjectURL(e.data)
        show(true)
      }
    }
    w.onclose = () => {
      show(false)
      setMode('')
      setBusy(false)
      error((old) => old || translateUI('浏览器已断开'))
    }
    function wheel(e) {
      e.preventDefault()
      send({ type: 'wheel', ...xy(e), dx: e.deltaX, dy: e.deltaY })
    }
    const target = img.current
    target.addEventListener('wheel', wheel, { passive: false })
    return () => {
      w.onmessage = w.onclose = null
      w.close()
      target.removeEventListener('wheel', wheel)
      if (src) URL.revokeObjectURL(src)
    }
  }, [rev, path])
  useEffect(() => {
    if (!ready) return
    let timer
    const ob = new ResizeObserver(([r]) => {
      const { width, height } = r.contentRect
      clearTimeout(timer)
      if (width && height)
        timer = setTimeout(
          () =>
            send({
              type: 'resize',
              width: width / zoom,
              height: height / zoom,
            }),
          75,
        )
    })
    ob.observe(img.current.parentElement)
    return () => {
      clearTimeout(timer)
      ob.disconnect()
    }
  }, [ready, zoom])
  useEffect(() => {
    if (ready && destination && opened.current !== destination) {
      opened.current = destination
      send({ type: 'goto', url: destination.url })
    }
  }, [destination, ready])
  return (
    <div className="web">
      <div className="chromeModes">
        <div role="group" aria-label={translateUI('浏览器控制')}>
          {[
            ['manual', translateUI('人工')],
            ['ai', translateUI('AI 控制')],
          ].map(([id, label]) => (
            <button
              key={id}
              disabled={!mode || busy}
              aria-pressed={mode === id}
              onClick={() => {
                if (mode === id) return
                if (
                  id === 'ai' &&
                  !window.confirm(
                    translateUI(
                      '允许 AI 查看和操作该项目的 Chrome，包括已登录的网站？请先关闭敏感页面。',
                    ),
                  )
                )
                  return
                setBusy(true)
                error('')
                send({ type: 'mode', mode: id })
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <span>
          {busy
            ? translateUI('切换中…')
            : !mode
              ? 'Google Chrome'
              : manual
                ? translateUI('AI 已暂停')
                : translateUI('AI 可读取和操作网页')}
        </span>
        {manual && (
          <select
            aria-label={translateUI('桌面缩放')}
            value={zoom}
            onChange={(e) => setZoom(+e.target.value)}
          >
            {[0.5, 0.67, 0.8, 1, 1.25, 1.5].map((z) => (
              <option key={z} value={z}>
                {Math.round(z * 100)}%
              </option>
            ))}
          </select>
        )}
      </div>
      {!manual && tabs.length > 1 && (
        <div className="tabstrip">
          {tabs.map((v, i) => (
            <div key={i} className={index === i ? 'selected' : ''}>
              <button onClick={() => send({ type: 'switchTab', index: i })}>
                {v.split('/')[2] || translateUI('新标签页')}
              </button>
              <button onClick={() => send({ type: 'closeTab', index: i })}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      {!manual && (
        <form
          className="bar"
          onSubmit={(e) => {
            e.preventDefault()
            field.current.blur()
            error('')
            send({ type: 'goto', url })
          }}
        >
          {[
            ['back', ArrowLeft, translateUI('后退')],
            ['forward', ArrowRight, translateUI('前进')],
            ['reload', RotateCw, translateUI('刷新')],
          ].map(([type, icon, title]) => (
            <Icon
              key={type}
              icon={icon}
              title={title}
              onClick={() => send({ type })}
            />
          ))}
          <input
            ref={field}
            placeholder={translateUI('输入网址')}
            value={url}
            onFocus={(e) => e.target.select()}
            onChange={(e) => set(e.target.value)}
          />
          <button>{translateUI('访问')}</button>
          <button
            type="button"
            title={translateUI('新标签页')}
            aria-label={translateUI('新标签页')}
            onClick={() => send({ type: 'newTab' })}
          >
            ＋
          </button>
          <select
            title={translateUI('网页缩放')}
            value={zoom}
            onChange={(e) => setZoom(+e.target.value)}
          >
            {[0.5, 0.67, 0.8, 1, 1.25, 1.5].map((z) => (
              <option key={z} value={z}>
                {Math.round(z * 100)}%
              </option>
            ))}
          </select>
        </form>
      )}
      {err && (
        <button onClick={() => reload(rev + 1)}>
          {err.slice(0, 80)} · {translateUI('重开')}
        </button>
      )}
      <div className="screen">
        {(!ready || busy) && !err && (
          <p>
            {busy
              ? translateUI('正在切换 Chrome 控制模式…')
              : translateUI('正在启动 Google Chrome…')}
          </p>
        )}
        <img
          ref={img}
          draggable={false}
          style={{
            visibility: ready && !busy ? 'visible' : 'hidden',
            touchAction: manual ? 'none' : undefined,
          }}
          onPointerDown={(e) => {
            if (!manual || e.button !== 0) return
            e.preventDefault()
            keyboard.current.focus({ preventScroll: true })
            drag.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
            send({ type: 'down', ...xy(e) })
          }}
          onPointerMove={(e) => {
            if (!manual || Date.now() - lastMove.current < 60) return
            lastMove.current = Date.now()
            send({ type: 'move', ...xy(e) })
          }}
          onLostPointerCapture={(e) => {
            if (drag.current) {
              drag.current = false
              send({ type: 'up', ...xy(e) })
            }
          }}
          onPointerUp={(e) => {
            if (drag.current) {
              drag.current = false
              send({ type: 'up', ...xy(e) })
            }
          }}
          onClick={(e) => {
            keyboard.current.focus({ preventScroll: true })
            if (!manual) send({ type: 'click', ...xy(e) })
          }}
        />
        <textarea
          ref={keyboard}
          aria-label={translateUI('网页键盘')}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.nativeEvent.isComposing) return
            if ((e.ctrlKey || e.metaKey) && e.key === 'a') {
              e.preventDefault()
              send({ type: 'key', key: 'Control+a' })
            }
            if (e.key === 'Escape' && e.shiftKey) return e.target.blur()
            if (
              [
                'Backspace',
                'Tab',
                'Enter',
                'Escape',
                'Home',
                'End',
                'Delete',
                'PageDown',
                'PageUp',
                'ArrowDown',
                'ArrowLeft',
                'ArrowRight',
                'ArrowUp',
              ].includes(e.key)
            ) {
              e.preventDefault()
              send({ type: 'key', key: (e.shiftKey ? 'Shift+' : '') + e.key })
            }
          }}
          onInput={(e) => {
            if (!e.nativeEvent.isComposing && e.target.value) {
              send({ type: 'text', text: e.target.value })
              e.target.value = ''
            }
          }}
          onCompositionEnd={(e) => {
            if (e.target.value) {
              send({ type: 'text', text: e.target.value })
              e.target.value = ''
            }
          }}
        />
      </div>
      <small>
        {manual
          ? translateUI('直接操作 Chrome · 登录状态按项目保存')
          : translateUI('点击网页直接输入 · Shift + Esc 退出控制')}
      </small>
    </div>
  )
}
