/** 分享落地页：对齐原版结构（按课程分组 → 选择活动 → 进详情页） */

import { useEffect, useMemo, useState } from 'react'
import { Card, IconQr, IconKey, IconGesture, IconPin, IconCheck, IconClock, IconChevron } from './ui.jsx'
import SignPage from './SignPage.jsx'

const TYPE_META = {
  0: { name: '普通签到', Icon: IconCheck },
  2: { name: '二维码签到', Icon: IconQr },
  3: { name: '手势签到', Icon: IconGesture },
  4: { name: '位置签到', Icon: IconPin },
  5: { name: '签到码签到', Icon: IconKey },
}
const typeMeta = (t) => TYPE_META[t] || TYPE_META[0]

/** 剩余时间文案：原版风格「xx 分钟截止」 */
function remaining(endTs) {
  const left = endTs * 1000 - Date.now()
  if (left <= 0) return '已结束'
  const m = Math.floor(left / 60000)
  if (m >= 60) return `${Math.floor(m / 60)} 小时后截止`
  return `${m} 分钟截止`
}

export default function Share({ token, toast }) {
  const [info, setInfo] = useState(null)
  const [courses, setCourses] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [picked, setPicked] = useState(null)

  useEffect(() => {
    ;(async () => {
      try {
        const [i, a] = await Promise.all([
          fetch(`/api/share/info?token=${encodeURIComponent(token)}`).then((r) => r.json()),
          fetch(`/api/share/account/activities?token=${encodeURIComponent(token)}`).then((r) => r.json()),
        ])
        if (i.code !== 0) throw new Error(i.message)
        if (a.code !== 0) throw new Error(a.message)
        setInfo(i.data)
        setCourses(a.data.courses || [])
      } catch (e) {
        setErr(e.message)
      } finally {
        setLoading(false)
      }
    })()
  }, [token])

  // ★ 对齐原版：只保留「未结束 且 未签到」的活动，去掉空课程 ★
  const groups = useMemo(() => {
    return courses
      .map((c) => ({
        ...c,
        activities: (c.activities || []).filter(
          (a) => Date.now() < a.end_time * 1000 && !a.record_source_name
        ),
      }))
      .filter((c) => c.activities.length > 0)
  }, [courses])

  // 进入签到详情页
  if (picked) {
    return (
      <SignPage
        activity={picked}
        accounts={[]}
        shareToken={token}
        shareMode
        onBack={() => setPicked(null)}
        toast={toast}
        onDone={() => setPicked(null)}
      />
    )
  }

  // 加载中
  if (loading) {
    return (
      <div className="grid min-h-full place-items-center px-5">
        <div className="flex flex-col items-center gap-3">
          <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-indigo-200 border-t-indigo-500" />
          <div className="text-[12px] text-slate-400">加载中…</div>
        </div>
      </div>
    )
  }

  // 加载失败
  if (err) {
    return (
      <div className="grid min-h-full place-items-center px-5">
        <Card className="w-full max-w-[420px] px-6 py-12 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-300">
            <IconClock size={26} />
          </div>
          <div className="text-[15px] font-bold text-slate-700">链接无效</div>
          <div className="mt-2 text-[12px] leading-relaxed text-slate-400">{err}</div>
        </Card>
      </div>
    )
  }

  // 活动列表
  return (
    <div className="relative z-10 flex h-full flex-col">
      {/* 顶栏 */}
      <div
        className="glass-bar sticky top-0 z-20 px-5 pb-3"
        style={{ paddingTop: 'calc(14px + var(--sb))' }}
      >
        <div className="mx-auto flex max-w-[480px] items-center">
          <h2 className="text-[17px] font-bold text-slate-800">活动列表</h2>
          <span className="ml-2 text-[12px] text-slate-400">
            {info?.owner_name || 'TA'} 的互助链接
          </span>
        </div>
      </div>

      <div className="scroll-area flex-1 px-5 pb-[calc(40px+var(--sab))] pt-4">
        <div className="mx-auto max-w-[480px] space-y-4">
          {/* 提示区 */}
          <div className="px-1">
            <h3 className="text-[14px] font-bold text-slate-800">选择进行中的活动</h3>
            <p className="mt-1 text-[11.5px] text-slate-400">选中后进入签到详情页</p>
          </div>

          {/* 空态 */}
          {groups.length === 0 && (
            <Card className="flex flex-col items-center px-6 py-14 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/60 text-slate-300">
                <IconClock size={30} />
              </div>
              <div className="text-[14px] font-bold text-slate-600">当前没有可处理的活动</div>
              <div className="mt-1.5 text-[11.5px] text-slate-400">
                等老师开了签到再刷新试试
              </div>
            </Card>
          )}

          {/* 按课程分组 */}
          {groups.map((c) => (
            <div key={`${c.course_id}-${c.class_id}`} className="space-y-2">
              <div className="px-1 text-[11.5px] font-bold text-slate-400">{c.course_name}</div>

              <Card className="space-y-2 p-3">
                {c.activities.map((a) => {
                  const meta = typeMeta(a.sign_type)
                  const Icon = meta.Icon
                  return (
                    <button
                      key={a.active_id}
                      onClick={() => setPicked({ ...a, course_name: c.course_name })}
                      className="flex w-full items-center gap-3 rounded-2xl border border-white/70 bg-white/45 p-3 text-left transition-all active:scale-[0.985] active:bg-indigo-500/8"
                    >
                      {/* 类型图标 */}
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-500">
                        <Icon size={18} />
                      </div>

                      {/* 文案 */}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14px] font-bold text-slate-800">
                          {a.activity_name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-slate-500/8 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                            {meta.name}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {remaining(a.end_time)}
                          </span>
                        </div>
                      </div>

                      <IconChevron size={16} className="shrink-0 text-slate-300" />
                    </button>
                  )
                })}
              </Card>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
