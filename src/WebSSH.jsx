import { translateUI } from './i18n.mjs'
import React, { useState, useEffect, useRef } from 'react'
import { Shell, Icon } from './panels'
import {
  Terminal,
  ArrowLeft,
  Plus,
  X,
  Maximize,
  Minimize,
  SquareArrowOutUpRight,
  KeyRound,
} from 'lucide-react'
export default function WebSSH({ visible, back }) {
  const [sessions, set] = useState([{ id: 1, mode: 'host' }]),
    [id, pick] = useState(1),
    serial = useRef(1),
    area = useRef(),
    [full, expand] = useState(false)
  function add(mode) {
    const n = ++serial.current
    set([...sessions, { id: n, mode }])
    pick(n)
  }
  function end(n) {
    if (!confirm(translateUI('关闭此终端连接？其中的前台任务可能会停止。')))
      return
    const rest = sessions.filter((s) => s.id !== n)
    set(rest)
    if (id === n) pick(rest.at(-1)?.id)
  }
  useEffect(() => {
    const change = () => expand(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])
  return (
    <section ref={area} className="ssh" hidden={!visible}>
      <div className="sshhead">
        <Icon
          icon={ArrowLeft}
          title={translateUI('返回聊天，保持终端连接')}
          onClick={() => {
            if (full) document.exitFullscreen()
            back()
          }}
        />
        <Terminal />
        <b>SSH</b>
        <span>{translateUI('本地主机')}</span>
        <div className="end" />
        <button onClick={() => add('host')}>
          <Plus />
          {translateUI('主机终端')}
        </button>
        <button
          title={translateUI('通过本机 22 端口登录，需要 SSH 密码')}
          onClick={() => add('openssh')}
        >
          <KeyRound />
          OpenSSH
        </button>
        <Icon
          title={translateUI('在新窗口打开 SSH')}
          icon={SquareArrowOutUpRight}
          onClick={() => window.open('/#ssh', '_blank', 'noopener')}
        />
        {document.fullscreenEnabled && (
          <Icon
            icon={full ? Minimize : Maximize}
            title={translateUI('切换全屏')}
            onClick={() =>
              full
                ? document.exitFullscreen()
                : area.current.requestFullscreen()
            }
          />
        )}
      </div>
      <div className="tabstrip">
        {sessions.map((s) => (
          <div key={s.id} className={id === s.id ? 'selected' : ''}>
            <button onClick={() => pick(s.id)}>
              {s.mode === 'host' ? translateUI('终端') : 'OpenSSH'} {s.id}
            </button>
            <Icon
              title={translateUI('断开连接')}
              icon={X}
              onClick={() => end(s.id)}
            />
          </div>
        ))}
      </div>
      {!sessions.length && (
        <button onClick={() => add('host')}>
          {translateUI('打开新的主机终端')}
        </button>
      )}
      {sessions.map((s) => (
        <div className="sshPane" key={s.id} hidden={id !== s.id}>
          <Shell mode={s.mode} visible={visible && id === s.id} />
        </div>
      ))}
    </section>
  )
}
