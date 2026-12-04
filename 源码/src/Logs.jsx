/** 签到记录 */

import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { Card, IconBack, IconCheck, IconClock } from './ui.jsx'

function fmt(ts) {
  const d = new Date(ts * 1000)
  const p = (n) => String(n).padStart(2, '0')
  const today = new Date().toDateString() === d.toDateString()
  const time = `${p(d.getHours())}:${p(d.getMinutes())}`
  return today ? `今天 ${time}` : `${d.getMonth() + 1}/${d.getDate()} ${time}`
}

export default function Logs({ onBack, toast }) {
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const d = await api.logs()
      setRecords(d.records || [])
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="relative z-10 flex h-full flex-col">
      <div className="glass-bar sticky top-0 z-20 px-5 pb-3.5" style={{ paddingTop: 'calc(14px + var(--sat))' }}>
        <div className="mx-auto flex max-w-[480px] items-center">
          <button onClick={onBack} className="btn-ghost mr-3 flex h-9 w-9 items-center justify-center text-slate-600">
            <IconBack size={18} />
          </button>
          <h2 className="flex-1 text-[17px] font-bold text-slate-800">签到记录</h2>
        </div>
      </div>

      <div className="scroll-area flex-1 px-5 pb-[calc(40px+var(--sab))] pt-4">
        <div className="mx-auto max-w-[480px] space-y-2.5">
          {loading && <div className="h-20 animate-pulse rounded-2xl bg-white/40" />}

          {!loading && records.length === 0 && (
            <Card className="flex flex-col items-center px-6 py-14 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/60 text-slate-300">
                <IconClock size={26} />
              </div>
              <div className="text-[15px] font-semibold text-slate-600">还没有签到记录</div>
            </Card>
          )}

          {records.map((r) => (
            <div key={r.id} className="glass-soft flex items-center gap-3 p-3.5">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white ${
                  r.success ? 'bg-emerald-500/85' : 'bg-rose-400/85'
                }`}
              >
                <IconCheck size={16} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold text-slate-700">
                  {r.success ? '签到成功' : '签到失败'}
                  <span className="ml-1.5 text-[11px] font-normal text-slate-400">活动 {r.active_id}</span>
                </div>
                <div className="mt-0.5 truncate text-[11.5px] text-slate-400">
                  {r.success ? r.message || '已签到' : r.message}
                </div>
              </div>
              <div className="shrink-0 text-[11px] text-slate-400">{fmt(r.created_at)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
