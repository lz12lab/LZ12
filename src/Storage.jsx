import { translateUI, language } from './i18n.mjs'
import React, { useState as use, useEffect, useRef } from 'react'
import {
  Folder,
  FileText,
  Upload,
  Download,
  Trash2,
  FolderPlus,
  FilePlus2,
  RotateCw,
  ChevronRight,
  ChevronLeft,
  Copy,
  Scissors,
  Clipboard,
  Pencil,
  Save,
  Undo2,
  X,
  Eye,
  Home,
  CornerDownLeft,
} from 'lucide-react'
import { api, Icon, parent, name } from './panels'
import {
  useDriveUploads,
  addDriveUploads,
  cancelDriveUpload,
  retryDriveUpload,
} from './uploads.js'
const act = (data) => api('storage', data)
const size = (n) =>
  n < 1024
    ? n + ' B'
    : n < 1048576
      ? (n / 1024).toFixed(1) + ' KB'
      : (n / 1048576).toFixed(1) + ' MB'
export default function Storage({
  home,
  cwd,
  initial,
  close,
  attach,
  projects,
  choose,
}) {
  const [path, cd] = use(initial ? parent(initial) : cwd || home),
    [rows, set] = use([]),
    [error, warn] = use(''),
    [hidden, hide] = use(false),
    [bin, trash] = use(false),
    [rev, reload] = use(0),
    [q, filter] = use(''),
    [item, select] = use(null),
    [clip, cut] = use(null),
    [form, ask] = use(null),
    [value, type] = use(''),
    [editor, edit] = use(null),
    [text, write] = use(''),
    [busy, wait] = use(''),
    [sort, order] = use('name')
  const [checked, mark] = use([])
  const upload = useRef(),
    dirty = editor && editor.text !== text
  const refresh = () => reload((x) => x + 1)
  const ok = () =>
    !busy && (!dirty || confirm(translateUI('放弃未保存的修改？')))
  function go(p, t = false) {
    if (!ok()) return
    edit(null)
    cd(p)
    trash(t)
    filter('')
    ask(null)
    select(null)
    warn('')
  }
  function exit() {
    if (!ok()) return
    if (editor) {
      edit(null)
      warn('')
      refresh()
    } else close()
  }
  useEffect(() => {
    let live = true
    set([])
    mark([])
    select(null)
    act({ op: bin ? 'trash' : 'list', path, hidden })
      .then((r) => {
        if (live) set(r.entries)
      })
      .catch((e) => live && warn(e.message))
    return () => (live = false)
  }, [path, hidden, bin, rev])
  useEffect(() => {
    if (initial) open(initial)
  }, [])
  useEffect(() => {
    const key = (e) => {
      e.stopPropagation()
      if (e.key === 'Escape') {
        if (form) ask(null)
        else exit()
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault()
        if (dirty && !busy) save()
      }
    }
    const unload = (e) => {
      if (dirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('beforeunload', unload)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('beforeunload', unload)
    }
  })
  async function run(fn) {
    if (busy) return
    wait(translateUI('处理中…'))
    warn('')
    try {
      await fn()
    } catch (e) {
      warn(
        e.message.includes('EEXIST')
          ? translateUI('同名文件已存在')
          : e.message,
      )
    } finally {
      wait('')
    }
  }
  function open(p) {
    run(async () => {
      const r = await act({ op: 'read', path: p })
      edit({ ...r, path: p })
      write(r.text)
    })
  }
  function save() {
    run(async () => {
      const r = await act({
        op: 'save',
        path: editor.path,
        version: editor.version,
        text,
      })
      edit({ ...editor, ...r, text })
      refresh()
    })
  }
  const uploads = useDriveUploads()
  useEffect(() => {
    if (uploads.finished) refresh()
  }, [uploads.finished])
  function prompt(op, v = '') {
    ask(op)
    type(v)
  }
  function submit(e) {
    e.preventDefault()
    run(async () => {
      const target =
        form === 'move' || form === 'delete'
          ? item
          : form === 'paste'
            ? clip
            : null
      const r = await act({
        op: form === 'paste' ? clip.op : form,
        path: target?.path || path,
        version: target?.version,
        dest: path,
        name: value,
      })
      if (form === 'paste') cut(null)
      ask(null)
      refresh()
      if (form === 'new') {
        const a = await act({ op: 'read', path: path + '/' + value })
        edit({ ...a, path: path + '/' + value })
        write(a.text)
      }
    })
  }
  const shown = rows
    .filter((r) => (r.name || r.src).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (sort === 'name' ? 0 : b[sort] - a[sort]))
  const selected = shown.filter((r) => checked.includes(r.id))
  const all = shown.length > 0 && selected.length === shown.length
  function purge(items, empty = false) {
    if (!items.length || busy) return
    const detail =
      items
        .slice(0, 5)
        .map((v) => v.src)
        .join('\n') + (items.length > 5 ? '\n…' : '')
    if (
      !window.confirm(
        (empty
          ? translateUI('清空整个回收站，包括筛选外的项目')
          : translateUI('永久删除所选项目')) +
          translateUI('？共 ') +
          items.length +
          translateUI(' 项。\n\n') +
          detail +
          translateUI('\n\n文件夹内的所有内容也会被删除，无法恢复。'),
      )
    )
      return
    run(async () => {
      try {
        await act({ op: 'purge', ids: items.map((v) => v.id), confirm: true })
        if (empty) filter('')
      } finally {
        refresh()
      }
    })
  }
  return (
    <div className="veil" onMouseDown={exit}>
      <section
        className="drive"
        onMouseDown={(e) => e.stopPropagation()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          if (!editor && !bin) send(Array.from(e.dataTransfer.files))
        }}
      >
        <div className="driveTop">
          <b>{translateUI('文件管理器')}</b>
          <small>{translateUI('个人目录')}</small>
          <div className="end" />
          {busy}
          <Icon
            title={translateUI('关闭文件管理器')}
            icon={X}
            onClick={() => {
              if (ok()) close()
            }}
          />
        </div>
        <div className="driveBody">
          <div className="places">
            <button onClick={() => go(home)}>
              <Home />
              {translateUI('个人目录')}
            </button>
            {projects.map((p) => (
              <button
                key={p}
                title={p}
                className={!bin && p === path ? 'selected' : ''}
                onClick={() => go(p)}
              >
                <Folder />
                {name(p)}
              </button>
            ))}
            <button
              className={bin ? 'selected' : ''}
              onClick={() => go(path, true)}
            >
              <Trash2 />
              {translateUI('回收站')}
            </button>
          </div>
          <section>
            {editor ? (
              <>
                <div className="driveTop">
                  <Icon
                    title={translateUI('返回目录')}
                    icon={ChevronLeft}
                    onClick={exit}
                  />
                  <span className="clip">
                    {editor.path}
                    {dirty ? ' •' : ''}
                  </span>
                  <div className="end" />
                  <button
                    className="primary"
                    disabled={!dirty || !!busy}
                    onClick={save}
                  >
                    <Save />
                    {translateUI('保存')}
                  </button>
                </div>
                <textarea
                  aria-label={translateUI('文件编辑器')}
                  spellCheck={false}
                  autoFocus
                  value={text}
                  onChange={(e) => write(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Tab') {
                      e.preventDefault()
                      e.target.setRangeText(
                        '  ',
                        e.target.selectionStart,
                        e.target.selectionEnd,
                        'end',
                      )
                      write(e.target.value)
                    }
                  }}
                />
                <small>
                  UTF-8 · {text.split('\n').length}
                  {translateUI('行 · ⌘ S 保存')}
                </small>
              </>
            ) : (
              <>
                <div className="driveTop">
                  <Icon
                    icon={ChevronLeft}
                    disabled={!bin && path === home}
                    title={translateUI('上一级')}
                    onClick={() => go(bin ? path : parent(path))}
                  />
                  <div className="crumb">
                    {bin
                      ? translateUI('回收站')
                      : path
                          .slice(home.length)
                          .split('/')
                          .map((f, i, a) => (
                            <button
                              key={i}
                              onClick={() =>
                                go(home + a.slice(0, i + 1).join('/'))
                              }
                            >
                              {i > 0 && <ChevronRight />}
                              {f || '~'}
                            </button>
                          ))}
                  </div>
                  <div className="end" />
                  <Icon
                    icon={RotateCw}
                    title={translateUI('刷新')}
                    onClick={refresh}
                  />
                  <input
                    placeholder={translateUI('筛选名称')}
                    value={q}
                    onChange={(e) => {
                      mark([])
                      filter(e.target.value)
                    }}
                  />
                </div>
                {!!uploads.items.length && (
                  <div className="driveUploads">
                    {uploads.items.map(({ file, path: to, item, job }) => {
                      const percent = file.size
                        ? Math.floor(((job?.sent || 0) / file.size) * 100)
                        : 0
                      return (
                        <div key={to + '/' + file.name} title={to}>
                          <span className="clip">{file.name}</span>
                          <small
                            className={job?.status === 'error' ? 'failed' : ''}
                          >
                            {!job
                              ? translateUI('排队中')
                              : job.status === 'error'
                                ? job.error || translateUI('上传失败')
                                : job.status === 'waiting'
                                  ? translateUI('等待网络') +
                                    ' ' +
                                    percent +
                                    '%'
                                  : job.status === 'saving'
                                    ? translateUI('正在保存')
                                    : percent + '%'}
                          </small>
                          {job?.status === 'error' && (
                            <button onClick={() => retryDriveUpload(item)}>
                              {translateUI('重试')}
                            </button>
                          )}
                          <Icon
                            icon={X}
                            title={translateUI('取消上传')}
                            onClick={() => cancelDriveUpload(item)}
                          />
                          <i style={{ width: percent + '%' }} />
                        </div>
                      )
                    })}
                  </div>
                )}
                {!bin && (
                  <div className="driveTop actions">
                    <button onClick={() => prompt('new')}>
                      <FilePlus2 />
                      {translateUI('新建文件')}
                    </button>
                    <button onClick={() => prompt('folder')}>
                      <FolderPlus />
                      {translateUI('新建文件夹')}
                    </button>
                    <input
                      hidden
                      type="file"
                      multiple
                      ref={upload}
                      onChange={(e) => {
                        addDriveUploads(Array.from(e.target.files), path)
                        e.target.value = ''
                      }}
                    />
                    <button onClick={() => upload.current.click()}>
                      <Upload />
                      {translateUI('上传')}
                    </button>
                    <Icon
                      icon={Eye}
                      active={hidden}
                      title={translateUI('显示隐藏文件')}
                      onClick={() => hide(!hidden)}
                    />
                    <div className="end" />
                    {clip && (
                      <button onClick={() => prompt('paste', clip.name)}>
                        <Clipboard />
                        {translateUI('粘贴')}
                      </button>
                    )}
                    <Icon
                      icon={Copy}
                      disabled={!item}
                      title={translateUI('复制')}
                      onClick={() => cut({ ...item, op: 'copy' })}
                    />
                    <Icon
                      icon={Scissors}
                      disabled={!item}
                      title={translateUI('剪切')}
                      onClick={() => cut({ ...item, op: 'move' })}
                    />
                    <Icon
                      icon={Pencil}
                      disabled={!item}
                      title={translateUI('重命名')}
                      onClick={() => prompt('move', item.name)}
                    />
                    <Icon
                      icon={Trash2}
                      title={translateUI('移至回收站')}
                      disabled={!item}
                      onClick={() => prompt('delete')}
                    />
                  </div>
                )}
                {form && (
                  <form className="driveTop" onSubmit={submit}>
                    {form === 'delete' ? (
                      <span>
                        {translateUI('将「')}
                        {item?.name}
                        {translateUI('」移至回收站？')}
                      </span>
                    ) : (
                      <input
                        required
                        autoFocus
                        placeholder={translateUI('输入名称')}
                        value={value}
                        onChange={(e) => type(e.target.value)}
                      />
                    )}
                    <button type="button" onClick={() => ask(null)}>
                      {translateUI('取消')}
                    </button>
                    <button className="primary" disabled={!!busy}>
                      {translateUI('确认')}
                    </button>
                  </form>
                )}
                {bin && (
                  <div className="driveTop trashBar">
                    <label>
                      <input
                        type="checkbox"
                        checked={all}
                        disabled={!shown.length || !!busy}
                        onChange={() => mark(all ? [] : shown.map((v) => v.id))}
                      />
                      {q ? translateUI('全选筛选结果') : translateUI('全选')}
                    </label>
                    <small>
                      {translateUI('已选')}
                      {selected.length}
                      {translateUI('项')}
                    </small>
                    <div className="end" />
                    <button
                      disabled={!selected.length || !!busy}
                      onClick={() => purge(selected)}
                    >
                      <Trash2 />
                      {translateUI('永久删除')}
                    </button>
                    <button
                      disabled={!rows.length || !!busy}
                      onClick={() => purge(rows, true)}
                    >
                      {translateUI('清空回收站')}
                    </button>
                  </div>
                )}
                <div className="listing">
                  {!bin && (
                    <div className="fileline">
                      <button onClick={() => order('name')}>
                        {translateUI('名称')}
                      </button>
                      <button onClick={() => order('mtime')}>
                        {translateUI('修改时间')}
                      </button>
                      <button onClick={() => order('size')}>
                        {translateUI('大小')}
                      </button>
                    </div>
                  )}
                  {shown.map((r) =>
                    bin ? (
                      <div
                        className={
                          'inline trashItem ' +
                          (checked.includes(r.id) ? 'selected' : '')
                        }
                        key={r.id}
                      >
                        <label>
                          <input
                            type="checkbox"
                            checked={checked.includes(r.id)}
                            disabled={!!busy}
                            onChange={(e) =>
                              mark(
                                e.target.checked
                                  ? [...checked, r.id]
                                  : checked.filter((id) => id !== r.id),
                              )
                            }
                          />
                          <span className="clip" title={r.src}>
                            {r.src}
                          </span>
                        </label>
                        <small>
                          {new Date(r.time).toLocaleString(
                            document.documentElement.lang,
                          )}
                        </small>
                        <button
                          disabled={!!busy}
                          className="purgeOne"
                          onClick={() => purge([r])}
                        >
                          {translateUI('永久删除此项')}
                        </button>
                        <button
                          className="end"
                          onClick={() =>
                            run(async () => {
                              const v = await act({ op: 'restore', id: r.id })
                              go(v.path)
                            })
                          }
                        >
                          <Undo2 />
                          {translateUI('恢复')}
                        </button>
                      </div>
                    ) : (
                      <div
                        key={r.name}
                        className={
                          'fileline ' +
                          (item?.name === r.name ? 'selected' : '')
                        }
                        onClick={() => {
                          if (!form) select({ ...r, path: path + '/' + r.name })
                        }}
                        onDoubleClick={() => {
                          if (!form)
                            r.dir
                              ? go(path + '/' + r.name)
                              : open(path + '/' + r.name)
                        }}
                      >
                        <button className="clip" title={r.name}>
                          {r.dir ? <Folder color="#68a9ef" /> : <FileText />}
                          {r.name}
                        </button>
                        <small>
                          {new Date(r.mtime).toLocaleString(
                            document.documentElement.lang,
                            {
                              hour12: false,
                            },
                          )}
                        </small>
                        <small>{r.dir ? '—' : size(r.size)}</small>
                        {!r.dir && (
                          <a
                            href={
                              '/download?path=' +
                              encodeURIComponent(path + '/' + r.name)
                            }
                            title={translateUI('下载')}
                          >
                            <Download />
                          </a>
                        )}
                      </div>
                    ),
                  )}
                  {!shown.length && (
                    <p>
                      {q
                        ? translateUI('没有匹配项')
                        : bin
                          ? translateUI('回收站为空')
                          : translateUI('暂无文件')}
                    </p>
                  )}
                </div>
                <div className="driveTop">
                  <small>
                    {shown.length}
                    {translateUI('项')}
                  </small>
                  <div className="end" />
                  {item && (
                    <>
                      <button onClick={() => attach(item.path)}>
                        {translateUI('引用到聊天')}
                      </button>
                      <button
                        onClick={() =>
                          item.dir ? go(item.path) : open(item.path)
                        }
                      >
                        {item.dir ? translateUI('打开') : translateUI('编辑')}
                      </button>
                    </>
                  )}
                  {!bin && path !== home && (
                    <button onClick={() => choose(path)}>
                      <CornerDownLeft />
                      {translateUI('作为项目打开')}
                    </button>
                  )}
                </div>
              </>
            )}
            {error && <div className="problem">{error}</div>}
          </section>
        </div>
      </section>
    </div>
  )
}
