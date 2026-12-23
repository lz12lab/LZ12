import React, { useState, useEffect, useRef } from 'react'
import {
  UsersRound,
  Plus,
  X,
  ArrowRight,
  GitBranch,
  CornerDownRight,
} from 'lucide-react'
import { api, name } from './panels'
import './teams.css'

const providers = { codex: 'Codex', claude: 'Claude Code', agy: 'Antigravity' }
const person = (agent, role) => ({ agent, role, mode: 'read' })
const active = (r) => ['planning', 'working', 'reviewing'].includes(r?.phase)
const labels = {
  planning: '拆分任务',
  working: '并行执行',
  reviewing: '汇总结果',
  done: '已完成',
  partial: '部分完成',
  failed: '失败',
  paused: '已暂停',
  waiting: '等待中',
  running: '运行中',
  stopped: '已停止',
  interrupted: '已中断',
}
export default function Teams({ path, auth, zh, Approval }) {
  const t = (en, cn) => (zh ? cn : en),
    status = (s) => (zh ? labels[s] || s : s)
  const built = [
    [
      t('Research', '调研'),
      [
        person('codex', t('Lead', '组长')),
        person('agy', t('Investigator', '调研员')),
        person('codex', t('Fact checker', '核查员')),
      ],
    ],
    [
      t('Build & test', '开发与测试'),
      [
        person('claude', t('Lead', '组长')),
        person('codex', t('Engineer', '开发')),
        person('agy', t('Test engineer', '测试')),
      ],
    ],
    [
      t('Code review', '代码审查'),
      [
        person('agy', t('Lead', '组长')),
        person('claude', t('Security reviewer', '安全审查')),
        person('codex', t('Performance reviewer', '性能审查')),
      ],
    ],
  ]
  const [saved, templates] = useState(() =>
      JSON.parse(localStorage.getItem('team-presets') || '[]'),
    ),
    [members, set] = useState(built[0][1]),
    [goal, type] = useState(''),
    [data, show] = useState({ runs: [] }),
    [run, choose] = useState(''),
    [error, fail] = useState(''),
    [loading, wait] = useState(false),
    [preview, review] = useState(null),
    seq = useRef(0)
  const r = data.active,
    live = active(r),
    current = !!run && r?.id === run
  const models = (a) =>
    a === 'codex'
      ? auth.models
      : a === 'agy'
        ? auth.agyModels || []
        : ['default', 'sonnet', 'opus', 'haiku'].map((id) => ({
            id,
            label: id,
            levels: ['low', 'medium', 'high', 'xhigh', 'max'],
          }))
  const config = (m) => {
    const list = models(m.agent),
      v = list.find((x) => x.id === m.model) || list[0],
      levels = v?.levels || []
    return {
      ...m,
      model: v?.id,
      effort: levels.includes(m.effort)
        ? m.effort
        : levels.includes('medium')
          ? 'medium'
          : levels[0] || 'none',
    }
  }
  const roster = members.map(config)
  function change(i, fields) {
    set(roster.map((m, k) => (k === i ? { ...m, ...fields } : m)))
  }
  function save(s) {
    templates(s)
    localStorage.setItem('team-presets', JSON.stringify(s))
  }
  async function request(op, extra = {}) {
    const n = ++seq.current
    if (op !== 'list') {
      wait(true)
      fail('')
    }
    try {
      const result = await api('teams', { path, op, run, ...extra })
      if (n !== seq.current) return
      if (op === 'diff') review({ ...result, member: extra.member })
      else if (result.runs) {
        show(result)
        if (op === 'start' || (!run && active(result.active))) {
          choose(result.active.id)
          type('')
        }
        if (op === 'apply') review(null)
      }
    } catch (e) {
      fail(e.message)
    } finally {
      if (op !== 'list') wait(false)
    }
  }
  useEffect(() => {
    if (loading) return
    request('list')
    const id = setInterval(
      () => {
        if (!document.hidden) request('list')
      },
      live ? 1500 : 6500,
    )
    return () => clearInterval(id)
  }, [run, loading, live])
  const missing = roster.some((m) => !auth[m.agent] || !m.model)
  return (
    <div className="teams">
      <h3>
        <UsersRound />
        {t('Agent teams', '智能体团队')}
        <small>{name(path)}</small>
      </h3>
      <div className="tm-line">
        <select
          value={run}
          onChange={(e) => {
            choose(e.target.value)
            review(null)
            fail('')
          }}
        >
          <option value="">{t('New team', '新建团队')}</option>
          {data.runs.map((x) => (
            <option key={x.id} value={x.id}>
              {status(x.phase)} · {x.goal}
            </option>
          ))}
        </select>
        {run && !active(data.runs[0]) && (
          <button
            onClick={() => {
              choose('')
              review(null)
            }}
          >
            <Plus />
            {t('New team', '新建团队')}
          </button>
        )}
      </div>
      {!run && (
        <>
          <textarea
            maxLength={5000}
            value={goal}
            onChange={(e) => type(e.target.value)}
            placeholder={t(
              'What should the team accomplish?',
              '希望团队完成什么任务？',
            )}
          />
          <div className="tm-line">
            {[...built, ...saved].map(([s, v], i) => (
              <span className="tm-chip" key={i}>
                <button
                  onClick={() =>
                    set(data.base ? v : v.map((m) => ({ ...m, mode: 'read' })))
                  }
                >
                  {s}
                </button>
                {i >= built.length && (
                  <button
                    aria-label={t('Remove template', '删除模板')}
                    onClick={() =>
                      save(saved.filter((_, j) => j !== i - built.length))
                    }
                  >
                    <X />
                  </button>
                )}
              </span>
            ))}
            <button
              onClick={() => {
                const s = prompt(t('Template name', '模板名称'))?.trim()
                if (s) save([...saved, [s, roster]])
              }}
            >
              {t('Save template', '保存模板')}
            </button>
          </div>
          {roster.map((m, i) => {
            const list = models(m.agent),
              levels = list.find((x) => x.id === m.model)?.levels || []
            return (
              <div key={i} className="tm-person">
                <b>
                  {i ? <CornerDownRight /> : <UsersRound />}
                  {i || t('Lead', '组长')}
                </b>
                <input
                  aria-label={t('Role', '角色')}
                  value={m.role}
                  maxLength={100}
                  onChange={(e) => change(i, { role: e.target.value })}
                />
                <select
                  aria-label={t('Provider', '服务商')}
                  value={m.agent}
                  onChange={(e) =>
                    change(i, {
                      agent: e.target.value,
                      model: null,
                      effort: null,
                    })
                  }
                >
                  {Object.entries(providers).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                      {auth[k] ? '' : ' · ' + t('Sign in', '未登录')}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t('Model', '模型')}
                  value={m.model || ''}
                  onChange={(e) => change(i, { model: e.target.value })}
                >
                  {list.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label || x.id}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t('Effort', '推理强度')}
                  value={m.effort}
                  onChange={(e) => change(i, { effort: e.target.value })}
                >
                  {(levels.length ? levels : ['none']).map((x) => (
                    <option key={x} value={x}>
                      {x === 'none' ? t('Auto', '自动') : x}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t('Access', '权限')}
                  disabled={!i || (!data.base && m.mode === 'read')}
                  value={m.mode}
                  onChange={(e) => change(i, { mode: e.target.value })}
                >
                  <option value="read">
                    {t('Read / plan', '只读 / 计划')}
                  </option>
                  <option value="default">{t('Workspace', '工作区')}</option>
                  <option value="full">{t('Full access', '完全访问')}</option>
                </select>
                {i > 0 && (
                  <button
                    disabled={members.length <= 2}
                    aria-label={t('Remove worker', '移除成员')}
                    onClick={() => set(roster.filter((_, k) => k !== i))}
                  >
                    <X />
                  </button>
                )}
              </div>
            )
          })}
          <button
            disabled={members.length >= 7}
            onClick={() =>
              set([...roster, person('codex', t('Reviewer', '审查员'))])
            }
          >
            <Plus />
            {t('Add worker', '添加成员')}
          </button>
          <p>
            <GitBranch />{' '}
            {data.base
              ? t(
                  'Workers start from committed HEAD in separate worktrees. Review patches before applying.',
                  '每位成员从最新提交创建独立工作树，不含未提交内容。审阅后手动应用。',
                )
              : t(
                  'Shared folder in read / plan mode. For writes, open a Git root with a commit.',
                  '共享目录，仅只读 / 计划模式。需要写入时请打开有提交的 Git 根目录。',
                )}
          </p>
          <p>
            {t(
              'Selected providers receive the goal and assigned tasks. Reports go to the lead. CLI permissions apply. Worktrees are not security sandboxes.',
              '所选服务商会收到目标和分工，报告会交给组长。权限由 CLI 实施，工作树不提供安全隔离。',
            )}
          </p>
          <div className="tm-line">
            {missing && (
              <small>
                {t(
                  'Sign in to selected providers in Settings.',
                  '请先在设置中登录所选服务商。',
                )}
              </small>
            )}
            <button
              className="tm-go"
              disabled={
                loading ||
                missing ||
                !goal.trim() ||
                roster.some(
                  (m) => !m.role.trim() || (!data.base && m.mode !== 'read'),
                )
              }
              onClick={() => {
                if (
                  !roster.some((m) => m.mode === 'full') ||
                  confirm(
                    t(
                      'Allow full system access for selected workers?',
                      '允许所选成员完全访问系统？',
                    ),
                  )
                )
                  request('start', { goal, members: roster })
              }}
            >
              {loading
                ? t('Starting…', '启动中…')
                : t('Start team', '启动团队')}{' '}
              <ArrowRight />
            </button>
          </div>
        </>
      )}
      {current && (
        <>
          <div className="tm-line">
            <strong>{status(r.phase)}</strong>{' '}
            {r.members.filter((m) => m.i && m.status === 'done').length}/
            {r.members.length - 1}
            {live && (
              <button onClick={() => request('cancel')}>
                {t('Stop team', '停止团队')}
              </button>
            )}
          </div>
          <pre>{r.goal}</pre>
          {r.members.map((m) => {
            const send = (op, extra) => request(op, { member: m.i, ...extra })
            return (
              <article key={m.i}>
                <div className="tm-line">
                  <b>
                    {m.i || t('Lead', '组长')} · {m.role}
                  </b>
                  <small>
                    {providers[m.agent]} · {m.model} · {m.mode}
                  </small>
                  <strong>{status(m.status)}</strong>
                  <small>{m.tokens ?? '—'} tokens</small>
                </div>
                {m.task && <p>{m.task}</p>}
                {m.request && (
                  <Approval
                    key={m.request.id}
                    chat={m}
                    post={(_, v) => send('approve', v)}
                  />
                )}
                {m.error && <pre role="alert">{m.error}</pre>}
                {m.output &&
                  (!m.i && r.phase === 'working' ? null : (
                    <pre>{m.output}</pre>
                  ))}
                {['running', 'paused'].includes(m.status) && (
                  <>
                    {m.activity && <small>{m.activity}</small>}
                    <div className="tm-line">
                      <button
                        onClick={() =>
                          send(m.status === 'paused' ? 'resume' : 'pause')
                        }
                      >
                        {m.status === 'paused'
                          ? t('Resume', '继续')
                          : t('Pause', '暂停')}
                      </button>
                      {!!m.i && (
                        <>
                          <button
                            onClick={() => {
                              const text = prompt(
                                t(
                                  'Steer Codex now or queue a follow-up for this worker',
                                  '实时引导 Codex 或为成员排队追加指令',
                                ),
                              )
                              if (text) send('note', { text })
                            }}
                          >
                            {t('Add instruction', '追加指令')}
                          </button>
                          <button onClick={() => send('stop')}>
                            {t('Stop', '停止')}
                          </button>
                        </>
                      )}
                    </div>
                    {m.next && (
                      <p>
                        {t('Queued', '已排队')} · {m.next}
                      </p>
                    )}
                  </>
                )}
                {!!m.i && r.base && (
                  <>
                    <small>{m.path}</small>
                    {!live &&
                      (m.applied ? (
                        <p>{t('Applied', '已应用')}</p>
                      ) : (
                        <button onClick={() => send('diff')}>
                          {t('Review changes', '审阅改动')}
                        </button>
                      ))}
                    {preview?.member === m.i && (
                      <>
                        <pre>{preview.diff || t('No changes', '没有改动')}</pre>
                        {preview.diff && (
                          <button
                            onClick={() => {
                              if (
                                confirm(
                                  t(
                                    'Apply this patch to your project?',
                                    '将这些改动应用到项目？',
                                  ),
                                )
                              )
                                send('apply', { digest: preview.digest })
                            }}
                          >
                            {t('Apply patch', '应用补丁')}
                          </button>
                        )}
                      </>
                    )}
                  </>
                )}
              </article>
            )
          })}
        </>
      )}
      {error && <pre role="alert">{error}</pre>}
    </div>
  )
}
