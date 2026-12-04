/** 主页：课程卡片（点击展开签到场次）— 对齐原版两层结构 */

import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import {
  Button, Card, useConfirm,
  IconRefresh, IconClock, IconQr, IconKey, IconGesture, IconPin, IconBook,
  IconUser, IconShare, IconCheck, IconChevronDown,
} from './ui.jsx'

const TYPE_META = {
  0: { name: '普通签到', Icon: IconCheck, tone: 'from-sky-400/85 to-blue-500/85' },
  2: { name: '二维码', Icon: IconQr, tone: 'from-violet-400/85 to-purple-500/85' },
  3: { name: '手势签到', Icon: IconGesture, tone: 'from-amber-400/85 to-orange-500/85' },
  4: { name: '位置签到', Icon: IconPin, tone: 'from-emerald-400/85 to-teal-500/85' },
  5: { name: '签到码', Icon: IconKey, tone: 'from-rose-400/85 to-pink-500/85' },
}

const typeMeta = (t) => TYPE_META[t] || TYPE_META[0]

function countdown(endTs, now) {
  const left = Math.max(0, endTs * 1000 - now)
  const m = Math.floor(left / 60000)
  const s = Math.floor((left % 60000) / 1000)
  return `${m}:${String(s).padStart(2, '0')}`
}

function fmtTime(ts) {
  if (!ts) return ''
  const d = new Date(ts * 1000)
  const p = (n) => String(n).padStart(2, '0')
  const today = new Date().toDateString() === d.toDateString()
  const t = `${p(d.getHours())}:${p(d.getMinutes())}`
  return today ? `今天 ${t}` : `${d.getMonth() + 1}/${d.getDate()} ${t}`
}

export default function Home({ onGoto, onOpenSign, toast }) {
  const [accounts, setAccounts] = useState([])
  const [groups, setGroups] = useState([])
  const [loading, setLoading] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [selected, setSelected] = useState([])
  const [expanded, setExpanded] = useState({})
  const [active, setActive] = useState(null)
  const [, confirmNode] = useConfirm()

  const load = useCallback(async (silent, force = false) => {
    if (!silent) setLoading(true)
    try {
      const [acc, acts] = await Promise.all([api.accounts(), api.activities(force)])
      setAccounts(acc || [])
      setGroups(acts || [])
      // 首次加载默认展开第一个有进行中活动的课程
      setExpanded((prev) => {
        if (Object.keys(prev).length) return prev
        const withLive = (acts || []).find((g) =>
          (g.activities || []).some((a) => Date.now() < a.end_time * 1000)
        )
        if (!withLive) return prev
        return { [`${withLive.course_id}-${withLive.class_id}`]: true }
      })
    } catch (e) {
      if (!silent) toast(e.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (accounts.length && selected.length === 0) {
      setSelected(accounts.map((a) => String(a.uid)))
    }
  }, [accounts, selected.length])

  const toggle = (uid) =>
    setSelected((s) => (s.includes(uid) ? s.filter((x) => x !== uid) : [...s, uid]))

  const toggleCourse = (key) =>
    setExpanded((e) => ({ ...e, [key]: !e[key] }))

  const allChecked = accounts.length > 0 && selected.length === accounts.length

  // 每门课「进行中且未签」的数量
  const liveCount = (g) =>
    (g.activities || []).filter(
      (a) => now < a.end_time * 1000 && a.status === 1
    ).length

  return (
    <div className="relative z-10 flex h-full flex-col">
      {/* 顶部玻璃栏 */}
      <div className="glass-bar sticky top-0 z-20 px-5 pb-3.5" style={{ paddingTop: 'calc(14px + var(--sat))' }}>
        <div className="mx-auto flex max-w-[480px] items-center justify-between">
          <div className="min-w-0">
            <div className="text-[17px] font-bold tracking-tight text-slate-800">每日签到</div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button onClick={() => onGoto('accounts')} className="btn-ghost flex h-10 w-10 items-center justify-center text-slate-600">
              <IconUser size={19} />
            </button>
            <button onClick={() => onGoto('courses')} className="btn-ghost flex h-10 w-10 items-center justify-center text-slate-600">
              <IconBook size={19} />
            </button>
            <button onClick={() => load(false, true)} className="btn-ghost flex h-10 w-10 items-center justify-center text-indigo-500">
              <IconRefresh size={19} className={loading ? 'spin' : ''} />
            </button>
          </div>
        </div>
      </div>

      <div className="scroll-area flex-1 px-5 pb-[calc(120px+var(--sab))] pt-4">
        <div className="mx-auto max-w-[480px] space-y-3">
          {/* 账号选择 */}
          {accounts.length > 0 && (
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="text-[13px] font-semibold text-slate-600">
                  签到账号
                  <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                    {selected.length}/{accounts.length}
                  </span>
                </div>
                <button
                  onClick={() => setSelected(allChecked ? [] : accounts.map((a) => String(a.uid)))}
                  className="text-[12px] font-semibold text-indigo-500"
                >
                  {allChecked ? '全不选' : '全选'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {accounts.map((a, ai) => {
                  const on = selected.includes(String(a.uid))
                  return (
                    <button
                      key={a.uid}
                      style={{ animationDelay: `${180 + ai * 8}ms` }}
                      onClick={() => toggle(String(a.uid))}
                      className={`item-in flex items-center gap-2 rounded-2xl border px-3 py-2 text-[13px] font-medium transition-all ${
                        on
                          ? 'border-indigo-300/80 bg-indigo-500/12 text-indigo-700 shadow-sm'
                          : 'border-white/70 bg-white/40 text-slate-500'
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded-full text-white transition-all ${
                          on ? 'bg-indigo-500' : 'border border-slate-300 bg-transparent'
                        }`}
                      >
                        {on && <IconCheck size={10} />}
                      </span>
                      {a.name}
                    </button>
                  )
                })}
              </div>
            </Card>
          )}

          {/* 空态 */}
          {groups.length === 0 && !loading && (
            <Card className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/60 text-slate-300">
                <IconClock size={26} />
              </div>
              <div className="text-[15px] font-semibold text-slate-600">暂无签到活动</div>
              <div className="mt-1.5 text-[12px] text-slate-400">
                {accounts.length === 0 ? '先绑定学习通账号' : '点右上角刷新看看'}
              </div>
              {accounts.length === 0 && (
                <Button className="mt-5 max-w-[180px]" onClick={() => onGoto('accounts')}>
                  去绑定
                </Button>
              )}
            </Card>
          )}

          {/* 课程卡片列表 */}
          <div className="container-in space-y-3">
          {groups.map((g, gi) => {
            const key = `${g.course_id}-${g.class_id}`
            const open = !!expanded[key]
            const live = liveCount(g)
            const acts = (g.activities || []).slice().sort((a, b) => b.start_time - a.start_time)
            const latest = acts.length ? Math.max(...acts.map((a) => a.start_time)) : null

            return (
              <div
                key={key}
                style={{ animationDelay: `${gi * 8}ms` }}
                className="glass item-in overflow-hidden"
              >
                <div className="relative z-[1]">
                  {/* 课程头部 */}
                  <div
                    onClick={() => toggleCourse(key)}
                    className={`flex cursor-pointer items-center gap-3.5 p-4 transition-colors active:bg-white/40 ${
                      open ? 'bg-white/25' : ''
                    }`}
                  >
                    {/* 课程图标 + 红点 */}
                    <div className="relative shrink-0">
                      <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl bg-white/70 text-slate-300">
                        {g.course_icon ? (
                          <img src={g.course_icon} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <IconBook size={20} />
                        )}
                      </div>
                      {live > 0 && (
                        <span className="absolute -right-1.5 -top-1.5 z-10 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white shadow-sm">
                          {live}
                        </span>
                      )}
                    </div>

                    {/* 课程名 + 老师/时间 */}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[15px] font-bold leading-tight text-slate-800">
                        {g.course_name}
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="truncate text-[11.5px] text-slate-400">
                          {g.course_teacher || '未知老师'}
                        </span>
                        {acts.length === 0 ? (
                          <span className="shrink-0 rounded bg-slate-500/10 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                            暂无签到
                          </span>
                        ) : (
                          latest && !open && (
                            <span className="shrink-0 text-[10px] font-medium text-slate-400">
                              {fmtTime(latest)}
                            </span>
                          )
                        )}
                      </div>
                    </div>

                    <IconChevronDown
                      size={18}
                      className={`shrink-0 text-slate-300 transition-transform ${open ? 'rotate-180' : ''}`}
                    />
                  </div>

                  {/* 展开的活动列表 */}
                  {open && (
                    <div className="space-y-2 border-t border-white/50 px-4 pb-4 pt-3">
                      {acts.length === 0 && (
                        <div className="py-6 text-center text-[12px] text-slate-400">暂无签到活动</div>
                      )}
                      {acts.map((a) => {
                        const meta = typeMeta(a.sign_type)
                        const isLive = now < a.end_time * 1000 && a.status === 1
                        return (
                          <div
                            key={a.active_id}
                            onClick={() => isLive && onOpenSign({ ...a, course_name: g.course_name, course_id: g.course_id, class_id: g.class_id, course_icon: g.course_icon }, accounts.filter((x) => selected.includes(String(x.uid))))}
                            className={`flex items-center gap-3 rounded-2xl border p-3 transition-all ${
                              isLive
                                ? 'cursor-pointer border-purple-300/70 bg-purple-50/60 active:scale-[0.985]'
                                : 'border-white/50 bg-white/30 opacity-60'
                            }`}
                          >
                            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm ${meta.tone}`}>
                              <meta.Icon size={17} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[13.5px] font-semibold text-slate-800">
                                {a.activity_name}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px]">
                                <span className="rounded bg-white/80 px-1.5 py-0.5 font-medium text-indigo-600">
                                  {meta.name}
                                </span>
                                <span className="text-slate-400">{fmtTime(a.start_time)}</span>
                              </div>
                            </div>
                            <div className="shrink-0">
                              {isLive ? (
                                <span className="rounded-lg bg-purple-500/12 px-2 py-1 text-[11px] font-bold tabular-nums text-purple-600">
                                  进行中 {countdown(a.end_time, now)}
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400">已结束</span>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
          </div>
        </div>
      </div>

      {/* 底部整号分享 */}
      {accounts.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20">
          <div className="mx-auto max-w-[480px] px-5" style={{ paddingBottom: 'calc(16px + var(--sab))' }}>
            <ShareButton onCreate={api.createShare} toast={toast} />
          </div>
        </div>
      )}

      {confirmNode}
    </div>
  )
}

/** 底部整号分享按钮 */
function ShareButton({ onCreate, toast }) {
  const [busy, setBusy] = useState(false)

  const create = async () => {
    setBusy(true)
    try {
      const d = await onCreate(30)
      const url = `${location.origin}/#/share/${d.token}`
      try {
        await navigator.clipboard.writeText(url)
        toast('链接已复制，30 分钟内有效', 'success')
      } catch {
        toast('已生成链接', 'success')
      }
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pointer-events-auto flex gap-2">
      <button
        onClick={create}
        disabled={busy}
        className="btn-ghost flex flex-1 items-center justify-center gap-2 py-3.5 text-[14px] font-semibold text-slate-700"
      >
        <IconShare size={17} />
        {busy ? '生成中…' : '整号分享'}
      </button>
    </div>
  )
}
