import { translateUI } from './i18n.mjs'
import React, { useState, useEffect } from 'react'
import {
  Hash,
  Plus,
  ChevronDown,
  ChevronRight,
  UsersRound,
  MoreHorizontal,
  Trash2,
  Archive,
  ArchiveRestore,
} from 'lucide-react'
import { api, name } from './panels'
import './teams.css'

export function useDirectory(enabled, selected, projects) {
  const [data, set] = useState({ rooms: [] }),
    [version, bump] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let disposed = false,
      timer
    const load = async () => {
      try {
        const res = await api('roomDirectory')
        if (!disposed) set(res)
      } catch {
        if (!disposed) set((old) => ({ ...old, error: true }))
      }
      if (!disposed) timer = setTimeout(load, 4000)
    }
    load()
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [enabled, selected, version, projects.join('\n')])
  return [data, () => bump((v) => v + 1)]
}
export default function Teams({
  data,
  selected,
  choose,
  expanded,
  expand,
  manage,
}) {
  const [menu, set] = useState('')
  const Arrow = expanded ? ChevronDown : ChevronRight
  return (
    <>
      <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
        <UsersRound />
        {translateUI('智能体团队')}
        <Arrow className="nav-arrow" />
      </button>
      {expanded && (
        <div className="team-nested" aria-label={translateUI('群聊房间')}>
          <button
            onClick={() => choose('new')}
            className={selected === 'new' ? 'selected' : ''}
          >
            <Plus />
            {translateUI('新建房间')}
          </button>
          {data.error && <small>{translateUI('无法读取房间列表')}</small>}
          {data.rooms
            .filter((x) => !x.archive)
            .map((x) => (
              <div key={x.id}>
                <div
                  className={
                    'room-nav ' + (selected === x.id ? 'selected' : '')
                  }
                >
                  <button
                    title={x.path}
                    onClick={() => {
                      set('')
                      choose(x.id, true, x.path)
                    }}
                  >
                    <Hash />
                    <span className="clip">{x.name}</span>
                    {x.status === 'running' && (
                      <i aria-label={translateUI('讨论中')} />
                    )}
                  </button>
                  <button
                    aria-label={x.name + translateUI(' 房间选项')}
                    onClick={() => set(menu === x.id ? '' : x.id)}
                  >
                    <MoreHorizontal />
                  </button>
                </div>
                {menu === x.id && (
                  <div className="room-actions">
                    <button
                      onClick={() => {
                        set('')
                        manage(x, 'archive')
                      }}
                    >
                      <Archive />
                      {translateUI('归档')}
                    </button>
                    <button
                      onClick={() => {
                        set('')
                        manage(x, 'delete')
                      }}
                    >
                      <Trash2 />
                      {translateUI('删除')}
                    </button>
                  </div>
                )}
              </div>
            ))}
        </div>
      )}
    </>
  )
}
export function ArchivedRooms({ data, query, manage }) {
  const list = data.rooms.filter(
    (x) => x.archive && x.name.toLowerCase().includes(query.toLowerCase()),
  )
  return list.length ? (
    <>
      <small>{translateUI('群聊房间')}</small>
      {list.map((x) => (
        <div key={x.id} className="chatResult">
          <button
            style={{ flex: 1, minWidth: 0 }}
            title={x.path}
            onClick={() => manage(x, 'restore')}
          >
            <Hash />
            <span className="clip">{x.name}</span>
            <small>{name(x.path)}</small>
            <ArchiveRestore />
            {translateUI('恢复')}
          </button>
          <button
            title={translateUI('删除房间')}
            onClick={() => manage(x, 'delete')}
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </>
  ) : null
}
