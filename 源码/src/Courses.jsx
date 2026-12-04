/** 课程勾选：按账号分别管理，共有课程优先排序 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from './api'
import { Button, Card, SoftCard, IconBack, IconRefresh, IconBook, IconCheck } from './ui.jsx'

export default function Courses({ onBack, toast }) {
  const [list, setList] = useState([])          // 当前账号的课程
  const [allCourses, setAllCourses] = useState([]) // 全账号合并（算共有的）
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [q, setQ] = useState('')
  const [accounts, setAccounts] = useState([])
  const [curUid, setCurUid] = useState('')

  // 拉账号列表
  useEffect(() => {
    ;(async () => {
      try {
        const acc = await api.accounts()
        setAccounts(acc || [])
        if (acc?.length) setCurUid(String(acc[0].uid))
      } catch (e) {
        toast(e.message, 'error')
      }
    })()
  }, [toast])

  // 拉当前账号课程 + 全量课程（用于算共有）
  const load = useCallback(async () => {
    if (!curUid) return
    try {
      const [mine, all] = await Promise.all([api.courses(curUid), api.courses()])
      setList(mine || [])
      setAllCourses(all || [])
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [toast, curUid])

  useEffect(() => {
    load()
  }, [load])

  const sync = async (force = false) => {
    setSyncing(true)
    try {
      const r = await api.syncCourses(force)
      toast(r?.updated ? `已同步 ${r.updated} 门课程` : '同步完成', 'success')
      if (r?.errors?.length) toast(r.errors[0], 'error')
      await load()
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setSyncing(false)
    }
  }

  // 切换单门课：共有课程由后端同步所有账号
  const toggle = async (c) => {
    const next = !c.is_selected
    const shared = (c.owner_count || 1) > 1
    setList((l) => l.map((x) => (x.class_id === c.class_id ? { ...x, is_selected: next } : x)))
    try {
      const r = await api.selectCourse(c.class_id, next, '')
      if (shared && r?.affected > 1) {
        toast(`已${next ? '勾选' : '取消'}，同步了 ${r.affected} 个账号`, 'success')
      }
    } catch (e) {
      toast(e.message, 'error')
      load()
    }
  }

  // 全选 / 全不选
  const toggleAll = async () => {
    const allOn = list.every((c) => c.is_selected)
    const next = !allOn
    setList((l) => l.map((x) => ({ ...x, is_selected: next })))
    try {
      await Promise.all(list.map((c) => api.selectCourse(c.class_id, next, '')))
      toast(next ? '已全选' : '已全部取消', 'success')
    } catch (e) {
      toast(e.message, 'error')
      load()
    }
  }

  // 直接读后端返回的 owner_count（class_id 被几个账号拥有）

  // 过滤 + 排序：共有课程（多账号都有）优先
  const filtered = useMemo(() => {
    const k = q.trim().toLowerCase()
    let arr = list
    if (k) {
      arr = list.filter((c) =>
        [c.name, c.teacher, String(c.course_id), String(c.class_id)].some((v) =>
          String(v || '').toLowerCase().includes(k)
        )
      )
    }
    // 排序：共有（≥2 个账号拥有）的在前，然后按名字
    return [...arr].sort((a, b) => {
      const sa = a.owner_count || 1
      const sb = b.owner_count || 1
      if (sa !== sb) return sb - sa
      return String(a.name).localeCompare(String(b.name), 'zh')
    })
  }, [list, q])

  const selectedCount = list.filter((c) => c.is_selected).length
  const allSelected = list.length > 0 && list.every((c) => c.is_selected)

  return (
    <div className="relative z-10 flex h-full flex-col">
      {/* 顶栏 */}
      <div className="glass-bar sticky top-0 z-20 px-5 pb-3.5" style={{ paddingTop: 'calc(14px + var(--sat))' }}>
        <div className="mx-auto flex max-w-[480px] items-center">
          <button onClick={onBack} className="btn-ghost mr-3 flex h-9 w-9 items-center justify-center text-slate-600">
            <IconBack size={18} />
          </button>
          <h2 className="flex-1 text-[17px] font-bold text-slate-800">我的课程</h2>
          <button
            onClick={() => sync(false)}
            className="btn-ghost mr-2 flex h-9 w-9 items-center justify-center text-indigo-500"
            title="刷新课程"
          >
            <IconRefresh size={18} className={syncing ? 'spin' : ''} />
          </button>
          <button
            onClick={() => sync(true)}
            className="btn-ghost flex h-9 items-center gap-1 px-2.5 text-[12px] font-semibold text-rose-500"
            title="清空缓存重新拉取"
          >
            重拉
          </button>
        </div>
      </div>

      <div className="scroll-area flex-1 px-5 pb-[calc(40px+var(--sab))] pt-4">
        <div className="mx-auto max-w-[480px] space-y-3">
          {/* 账号切换 */}
          {accounts.length > 1 && (
            <div className="space-y-2">
              <div className="px-1 text-[11.5px] font-semibold text-slate-500">选择账号</div>
              <div className="flex flex-wrap gap-2">
                {accounts.map((a, ai) => {
                  const on = String(a.uid) === curUid
                  return (
                    <button
                      key={a.uid}
                      style={{ animationDelay: `${180 + ai * 8}ms` }}
                      onClick={() => {
                        setLoading(true)
                        setCurUid(String(a.uid))
                      }}
                      className={`item-in flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12.5px] font-semibold transition-all ${
                        on ? 'bg-indigo-500 text-white shadow-sm' : 'bg-white/55 text-slate-600'
                      }`}
                    >
                      {a.avatar ? (
                        <img src={a.avatar} alt="" className="h-5 w-5 rounded-full object-cover" />
                      ) : null}
                      {a.name || a.mobile || a.uid}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* 统计 + 全选 */}
          <div className="flex items-center justify-between px-1">
            <div className="text-[12px] text-slate-500">
              已选 <span className="font-semibold text-indigo-600">{selectedCount}</span> / {list.length}
              <span className="ml-2 text-slate-400">勾选后才会出现在首页</span>
            </div>
            {list.length > 0 && (
              <button
                onClick={toggleAll}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-bold transition-colors ${
                  allSelected ? 'bg-rose-500/12 text-rose-500' : 'bg-indigo-500/12 text-indigo-600'
                }`}
              >
                {allSelected ? '全不选' : '全选'}
              </button>
            )}
          </div>

          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索课程名 / 老师 / 课程ID"
            className="glass-input w-full px-4 py-3 text-[14px] text-slate-800 placeholder:text-slate-400"
          />

          {loading && (
            <div className="space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-[72px] animate-pulse rounded-2xl bg-white/40" />
              ))}
            </div>
          )}

          {!loading && filtered.length === 0 && (
            <Card className="flex flex-col items-center px-6 py-14 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/60 text-slate-300">
                <IconBook size={26} />
              </div>
              <div className="text-[15px] font-semibold text-slate-600">
                {list.length === 0 ? '还没有课程' : '没有匹配的课程'}
              </div>
              <div className="mt-1.5 text-[12px] text-slate-400">
                {list.length === 0 ? '点右上角刷新从学习通同步' : '换个关键词试试'}
              </div>
              {list.length === 0 && (
                <Button className="mt-5 max-w-[180px]" onClick={() => sync(false)} loading={syncing}>
                  同步课程
                </Button>
              )}
            </Card>
          )}

          {!loading && (
          <div className="container-in space-y-2.5">
          {filtered.map((c, ci) => {
            const shared = (c.owner_count || 1) > 1
            return (
              <SoftCard
                key={c.class_id}
                style={{ animationDelay: `${ci * 8}ms` }}
                onClick={() => toggle(c)}
                className={`item-in flex cursor-pointer items-center gap-3.5 p-4 transition-all active:scale-[0.985] ${
                  c.is_selected ? 'ring-1 ring-indigo-300/70' : ''
                }`}
              >
                <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/70 text-slate-400">
                  {c.icon ? (
                    <img src={c.icon} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <IconBook size={20} />
                  )}
                  {c.is_selected && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-indigo-500 text-white ring-2 ring-white">
                      <IconCheck size={9} />
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className={`truncate text-[14.5px] font-bold ${c.is_selected ? 'text-indigo-700' : 'text-slate-700'}`}>
                    {c.name}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span className="truncate text-[12px] text-slate-400">{c.teacher || '未知老师'}</span>
                    {shared && (
                      <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600">
                        共有 {c.owner_count}
                      </span>
                    )}
                  </div>
                </div>
              </SoftCard>
            )
          })}
          </div>
          )}
        </div>
      </div>
    </div>
  )
}
