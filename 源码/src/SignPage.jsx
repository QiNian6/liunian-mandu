/** 签到详情页（全屏）：对齐原版的大操作区 */

import { useEffect, useState } from 'react'
import { api } from './api'
import {
  Button, SoftCard, Field, Input,
  IconBack, IconQr, IconKey, IconGesture, IconPin, IconCheck,
} from './ui.jsx'

const TYPE_META = {
  0: { name: '普通签到', Icon: IconCheck, tone: 'from-sky-400/85 to-blue-500/85' },
  2: { name: '二维码签到', Icon: IconQr, tone: 'from-violet-400/85 to-purple-500/85' },
  3: { name: '手势签到', Icon: IconGesture, tone: 'from-amber-400/85 to-orange-500/85' },
  4: { name: '位置签到', Icon: IconPin, tone: 'from-emerald-400/85 to-teal-500/85' },
  5: { name: '签到码签到', Icon: IconKey, tone: 'from-rose-400/85 to-pink-500/85' },
}
const typeMeta = (t) => TYPE_META[t] || TYPE_META[0]

function countdown(endTs, now) {
  const left = Math.max(0, endTs * 1000 - now)
  const m = Math.floor(left / 60000)
  const s = Math.floor((left % 60000) / 1000)
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function SignPage({ activity, accounts, shareToken, shareMode, onBack, toast, onDone }) {
  const [detail, setDetail] = useState(null)
  const [loadingDetail, setLoadingDetail] = useState(true)
  const [code, setCode] = useState('')
  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [desc, setDesc] = useState('')
  const [locations, setLocations] = useState([])
  const [picked, setPicked] = useState([])
  const [progress, setProgress] = useState({})
  const [running, setRunning] = useState(false)
  const [now, setNow] = useState(Date.now())

  const signType = detail?.sign_type ?? activity.sign_type
  const needLocation = !!detail?.if_need_location
  const needCode = signType === 3 || signType === 5
  const meta = typeMeta(signType)

  // 默认全选
  useEffect(() => {
    setPicked(accounts.map((a) => String(a.uid)))
  }, [accounts])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const d = shareMode
          ? await fetch(`/api/share/account/preview?token=${encodeURIComponent(shareToken)}&activity_id=${activity.active_id}`).then((r) => r.json()).then((j) => { if (j.code !== 0) throw new Error(j.message); return j.data })
          : await api.preview(activity.active_id, accounts[0]?.uid ?? 0)
        if (alive) setDetail(d)
      } catch {
        if (alive) setDetail(null)
      } finally {
        if (alive) setLoadingDetail(false)
      }
    })()
    api.locations().then(setLocations).catch(() => {})
    return () => { alive = false }
  }, [activity.active_id, accounts, shareMode, shareToken])

  const useMyLocation = () => {
    if (!navigator.geolocation) return toast('当前浏览器不支持定位', 'error')
    toast('正在获取位置…')
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLat(String(p.coords.latitude))
        setLng(String(p.coords.longitude))
        setDesc('当前位置')
        toast('已获取当前位置', 'success')
      },
      () => toast('定位失败，请手动填写', 'error'),
      { enableHighAccuracy: true, timeout: 15000 }
    )
  }

  const toggle = (uid) =>
    setPicked((s) => (s.includes(uid) ? s.filter((x) => x !== uid) : [...s, uid]))

  const targets = accounts.filter((a) => picked.includes(String(a.uid)))

  const doSign = async () => {
    if (needCode && !code.trim()) return toast('请填写签到码或手势', 'error')
    if (needLocation && (!lat || !lng)) return toast('请先选择签到位置', 'error')

    // 分享模式：只签分享者名下的账号，走 share 接口
    if (shareMode) {
      setRunning(true)
      setProgress({ share: { state: 'doing' } })
      try {
        const sp = {}
        if (needCode) sp.sign_code = code.trim()
        if (needLocation) {
          sp.latitude = lat
          sp.longitude = lng
          sp.description = desc || '当前位置'
        }
        const resp = await fetch('/api/share/account/sign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: shareToken,
            activity_id: activity.active_id,
            course_id: activity.course_id,
            class_id: activity.class_id,
            sign_type: signType,
            if_refresh_ewm: activity.if_refresh_ewm || 0,
            special_params: sp,
          }),
        }).then((r) => r.json())
        if (resp.code !== 0) throw new Error(resp.message)
        const ok = resp.data.success
        setProgress({ share: { state: ok ? 'ok' : 'fail', msg: resp.data.message } })
        toast(ok ? '签到成功' : resp.data.message || '签到失败', ok ? 'success' : 'error')
      } catch (e) {
        setProgress({ share: { state: 'fail', msg: e.message } })
        toast(e.message, 'error')
      } finally {
        setRunning(false)
        onDone?.()
      }
      return
    }

    if (!targets.length) return toast('没有勾选账号', 'error')

    setRunning(true)
    const init = {}
    targets.forEach((a) => (init[a.uid] = { state: 'wait' }))
    setProgress(init)

    for (const acc of targets) {
      setProgress((p) => ({ ...p, [acc.uid]: { state: 'doing' } }))
      try {
        const sp = {}
        if (needCode) sp.sign_code = code.trim()
        if (needLocation) {
          sp.latitude = lat
          sp.longitude = lng
          sp.description = desc || '当前位置'
        }
        const r = await api.execute({
          activity_id: activity.active_id,
          target_uid: String(acc.uid),
          sign_type: signType,
          course_id: activity.course_id,
          class_id: activity.class_id,
          if_refresh_ewm: activity.if_refresh_ewm || 0,
          special_params: sp,
        })
        setProgress((p) => ({
          ...p,
          [acc.uid]: { state: r.success ? 'ok' : 'fail', msg: r.message },
        }))
      } catch (e) {
        setProgress((p) => ({ ...p, [acc.uid]: { state: 'fail', msg: e.message } }))
      }
      await new Promise((r) => setTimeout(r, 1200))
    }

    setRunning(false)
    onDone?.()
  }

  const live = now < (detail?.end_time || activity.end_time) * 1000

  return (
    <div className="relative z-10 flex h-full flex-col">
      {/* 顶部栏 */}
      <div className="glass-bar sticky top-0 z-20 px-5 pb-3.5" style={{ paddingTop: 'calc(14px + var(--sat))' }}>
        <div className="mx-auto flex max-w-[480px] items-center">
          <button
            onClick={() => !running && onBack()}
            className="btn-ghost mr-3 flex h-9 w-9 items-center justify-center text-slate-600"
          >
            <IconBack size={18} />
          </button>
          <h2 className="flex-1 truncate text-[17px] font-bold text-slate-800">{shareMode ? '帮 TA 签到' : '签到'}</h2>
          {live && (
            <span className="rounded-lg bg-emerald-500/12 px-2.5 py-1 text-[12px] font-bold tabular-nums text-emerald-600">
              {countdown(detail?.end_time || activity.end_time, now)}
            </span>
          )}
        </div>
      </div>

      <div className="scroll-area flex-1 px-5 pb-[calc(110px+var(--sab))] pt-4">
        <div className="mx-auto max-w-[480px] space-y-3">
          {/* 活动信息大卡 */}
          <SoftCard className="p-5">
            <div className="mb-4 flex items-center gap-3.5">
              <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-md ${meta.tone}`}>
                <meta.Icon size={22} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[17px] font-bold text-slate-800">
                  {detail?.activity_name || activity.activity_name}
                </div>
                <div className="mt-1 flex items-center gap-2 text-[12px] text-slate-400">
                  <span className="rounded bg-white/70 px-1.5 py-0.5 font-semibold text-indigo-600">
                    {meta.name}
                  </span>
                  <span className="truncate">{activity.course_name}</span>
                </div>
              </div>
            </div>

            {detail?.location_text && (
              <div className="rounded-xl bg-white/50 p-3 text-[12px] leading-relaxed text-slate-500">
                <div className="mb-1 font-semibold text-slate-600">老师指定位置</div>
                {detail.location_text}
                {detail.location_range ? ` · 范围 ${detail.location_range} 米` : ''}
              </div>
            )}
          </SoftCard>

          {/* 签到码 / 手势输入 */}
          {needCode && (
            <SoftCard className="p-5">
              <Field
                label={signType === 3 ? '手势' : '签到码'}
                hint={signType === 3 ? '按老师说的手势顺序填写' : '老师口播的数字，通常是 4 位'}
              >
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder={signType === 3 ? '请输入手势' : '请输入签到码'}
                  inputMode={signType === 5 ? 'numeric' : 'text'}
                  className="text-center text-[20px] font-bold tracking-[0.3em]"
                />
              </Field>
            </SoftCard>
          )}

          {/* 位置选择 */}
          {needLocation && (
            <SoftCard className="space-y-3 p-5">
              <div className="text-[13px] font-semibold text-slate-600">签到位置</div>
              <div className="flex gap-2">
                <Input value={lat} onChange={(e) => setLat(e.target.value)} placeholder="纬度" className="flex-1 text-center" />
                <Input value={lng} onChange={(e) => setLng(e.target.value)} placeholder="经度" className="flex-1 text-center" />
              </div>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={useMyLocation}>用当前位置</Button>
                {locations.length > 0 && (
                  <select
                    onChange={(e) => {
                      const l = locations.find((x) => String(x.id) === e.target.value)
                      if (l) { setLat(l.latitude); setLng(l.longitude); setDesc(l.name) }
                    }}
                    className="glass-input flex-1 px-3 py-3.5 text-[14px] text-slate-700"
                    defaultValue=""
                  >
                    <option value="">常用位置…</option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>{l.name}</option>
                    ))}
                  </select>
                )}
              </div>
              {desc && <div className="text-[11.5px] text-slate-400">当前位置：{desc}</div>}
            </SoftCard>
          )}

          {/* 二维码提示 */}
          {signType === 2 && (
            <SoftCard className="flex items-start gap-3 p-5">
              <IconQr size={20} className="mt-0.5 shrink-0 text-violet-500" />
              <div className="text-[12.5px] leading-relaxed text-slate-500">
                二维码签到需要扫描老师屏幕上的二维码。
                <br />
                如果本页面无法扫码，请在手机上打开学习通 App 手动签到。
              </div>
            </SoftCard>
          )}

          {/* 签到账号选择（分享模式不显示，因为账号是分享者的） */}
          {!shareMode && (
          <SoftCard className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-[13px] font-semibold text-slate-600">
                签到账号
                <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                  {picked.length}/{accounts.length}
                </span>
              </div>
              <button
                onClick={() =>
                  setPicked(picked.length === accounts.length ? [] : accounts.map((a) => String(a.uid)))
                }
                className="text-[12px] font-semibold text-indigo-500"
              >
                {picked.length === accounts.length ? '全不选' : '全选'}
              </button>
            </div>
            <div className="space-y-2">
              {accounts.map((a) => {
                const on = picked.includes(String(a.uid))
                const p = progress[a.uid] || {}
                return (
                  <div
                    key={a.uid}
                    onClick={() => !running && toggle(String(a.uid))}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 transition-all ${
                      on ? 'border-indigo-300/70 bg-indigo-500/8' : 'border-white/60 bg-white/30'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white ${
                        on ? 'bg-indigo-500' : 'border-2 border-slate-300'
                      }`}
                    >
                      {on && <IconCheck size={12} />}
                    </span>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/70">
                      {a.avatar ? (
                        <img src={a.avatar} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <span className="text-[13px] font-bold text-slate-400">{a.name?.[0] || '?'}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-semibold text-slate-700">{a.name}</div>
                      <div className="text-[11px] text-slate-400">{a.mobile || ''}</div>
                    </div>
                    {p.state && (
                      <span className={
                        p.state === 'ok' ? 'shrink-0 text-[12px] font-bold text-emerald-600'
                        : p.state === 'fail' ? 'shrink-0 max-w-[120px] truncate text-[12px] font-bold text-rose-500'
                        : 'shrink-0 text-[12px] text-slate-400'
                      }>
                        {p.state === 'ok' ? '✓ 成功'
                         : p.state === 'fail' ? `✗ ${p.msg || '失败'}`
                         : p.state === 'doing' ? '签到中…' : '等待'}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          </SoftCard>
          )}
        </div>
      </div>

      {/* 分享模式的进度提示 */}
      {shareMode && progress.share && (
        <div className="px-5 pb-2">
          <div className="mx-auto max-w-[480px]">
            <div className={`rounded-xl px-3 py-2.5 text-center text-[13px] font-semibold ${
              progress.share.state === 'ok' ? 'bg-emerald-500/12 text-emerald-600'
              : progress.share.state === 'fail' ? 'bg-rose-500/12 text-rose-500'
              : 'bg-slate-500/8 text-slate-500'
            }`}>
              {progress.share.state === 'ok' ? '✓ 签到成功'
               : progress.share.state === 'fail' ? `✗ ${progress.share.msg || '签到失败'}`
               : '正在签到…'}
            </div>
          </div>
        </div>
      )}

      {/* 底部固定按钮 */}
      <div className="fixed inset-x-0 bottom-0 z-30">
        <div className="mx-auto max-w-[480px] px-5" style={{ paddingBottom: 'calc(16px + var(--sab))' }}>
          <div className="rounded-2xl bg-white/60 p-3 shadow-[0_-4px_24px_rgba(31,38,135,0.12)] backdrop-blur-xl">
            <Button onClick={doSign} loading={running} disabled={running || loadingDetail || !live}>
              {!live ? '活动已结束' : running ? '正在签到…' : shareMode ? '帮他签' : `签到 ${targets.length} 个账号`}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
