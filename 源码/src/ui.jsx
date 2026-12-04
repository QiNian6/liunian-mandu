/** 通用 UI 组件：玻璃卡片 / 按钮 / 输入框 / 提示 / 弹层 / 图标 */

import { useEffect, useState } from 'react'

export function Card({ children, className = '', ...rest }) {
  return (
    <div className={`glass ${className}`} {...rest}>
      <div className="relative z-[1]">{children}</div>
    </div>
  )
}

export function SoftCard({ children, className = '', ...rest }) {
  return (
    <div className={`glass-soft ${className}`} {...rest}>
      {children}
    </div>
  )
}

export function Button({ children, className = '', variant = 'primary', loading, disabled, ...rest }) {
  const base =
    'relative w-full flex items-center justify-center gap-2 px-5 py-3.5 text-[15px] font-semibold tracking-wide'
  const cls = variant === 'primary' ? 'btn-primary' : 'btn-ghost text-slate-700'
  return (
    <button className={`${base} ${cls} ${className}`} disabled={disabled || loading} {...rest}>
      {loading && <Spinner size={16} />}
      {children}
    </button>
  )
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      {label && <div className="mb-2 ml-1 text-[13px] font-medium text-slate-600">{label}</div>}
      {children}
      {hint && <div className="mt-1.5 ml-1 text-[11px] text-slate-400">{hint}</div>}
    </label>
  )
}

export function Input({ className = '', ...rest }) {
  return (
    <input
      className={`glass-input w-full px-4 py-3.5 text-[15px] text-slate-800 placeholder:text-slate-400 ${className}`}
      {...rest}
    />
  )
}

export function Spinner({ size = 18, className = '' }) {
  return (
    <svg
      className={`spin ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

/** 顶部 Toast */
export function Toast({ toast }) {
  if (!toast) return null
  const tone =
    toast.type === 'error'
      ? 'bg-rose-500/90 text-white'
      : toast.type === 'success'
      ? 'bg-emerald-500/90 text-white'
      : 'bg-slate-800/85 text-white'

  return (
    <div className="pointer-events-none fixed inset-x-0 z-[100] flex justify-center px-4" style={{ top: 'calc(18px + var(--sat))' }}>
      <div className={`rise max-w-[92%] rounded-2xl px-5 py-3 text-sm font-medium shadow-xl backdrop-blur-xl ${tone}`}>
        {toast.text}
      </div>
    </div>
  )
}

/** 底部弹出面板 */
export function Sheet({ open, onClose, title, children }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center">
      <div className="absolute inset-0 bg-slate-900/25 backdrop-blur-[3px]" onClick={onClose} />
      <div
        className="rise relative w-full max-w-[480px] rounded-t-[28px] border border-white/70 bg-white/80 p-5 pb-[calc(20px+var(--sab))] shadow-[0_-10px_40px_rgba(31,38,135,0.18)] backdrop-blur-2xl"
        style={{ maxHeight: '82vh', overflowY: 'auto' }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[17px] font-bold text-slate-800">{title}</h3>
          <button onClick={onClose} className="rounded-full p-1.5 text-slate-400 hover:bg-white/70">
            <IconClose size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** 确认对话框 */
export function Confirm({ open, text, onOk, onCancel, okText = '确定', danger }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center px-6">
      <div className="absolute inset-0 bg-slate-900/25 backdrop-blur-[3px]" onClick={onCancel} />
      <div className="rise relative w-full max-w-[340px] rounded-3xl border border-white/70 bg-white/85 p-6 text-center shadow-2xl backdrop-blur-2xl">
        <div className="mb-5 text-[15px] leading-relaxed text-slate-700">{text}</div>
        <div className="flex gap-3">
          <button onClick={onCancel} className="btn-ghost flex-1 py-3 text-sm font-semibold text-slate-600">
            取消
          </button>
          <button
            onClick={onOk}
            className={`flex-1 rounded-2xl py-3 text-sm font-semibold text-white shadow-lg ${
              danger ? 'bg-rose-500/90' : 'bg-indigo-500/90'
            }`}
          >
            {okText}
          </button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ 极简图标（线性） */
const S = ({ size = 20, children, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    {children}
  </svg>
)

export const IconClose = (p) => (
  <S {...p}>
    <path d="M18 6 6 18M6 6l12 12" />
  </S>
)
export const IconBack = (p) => (
  <S {...p}>
    <path d="M15 18l-6-6 6-6" />
  </S>
)
export const IconPlus = (p) => (
  <S {...p}>
    <path d="M12 5v14M5 12h14" />
  </S>
)
export const IconRefresh = (p) => (
  <S {...p}>
    <path d="M21 12a9 9 0 1 1-2.6-6.4" />
    <path d="M21 3v6h-6" />
  </S>
)
export const IconUser = (p) => (
  <S {...p}>
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.5 20c1.2-3.6 4.2-5.4 7.5-5.4s6.3 1.8 7.5 5.4" />
  </S>
)
export const IconBook = (p) => (
  <S {...p}>
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v16.5H6.5A2.5 2.5 0 0 0 4 22z" />
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H19" />
  </S>
)
export const IconClock = (p) => (
  <S {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5V12l3.2 2" />
  </S>
)
export const IconPin = (p) => (
  <S {...p}>
    <path d="M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11z" />
    <circle cx="12" cy="10" r="2.6" />
  </S>
)
export const IconQr = (p) => (
  <S {...p}>
    <rect x="3.5" y="3.5" width="6" height="6" rx="1.6" />
    <rect x="14.5" y="3.5" width="6" height="6" rx="1.6" />
    <rect x="3.5" y="14.5" width="6" height="6" rx="1.6" />
    <path d="M14.5 14.5h2.5v2.5h-2.5zM20 14.5v6h-6" />
  </S>
)
export const IconKey = (p) => (
  <S {...p}>
    <circle cx="8" cy="15" r="4" />
    <path d="M11 12l8-8M17 4l3 3M14.5 6.5l3 3" />
  </S>
)
export const IconGesture = (p) => (
  <S {...p}>
    <path d="M7 11V6.5a1.8 1.8 0 0 1 3.6 0V11" />
    <path d="M10.6 11V5.2a1.8 1.8 0 0 1 3.6 0V11" />
    <path d="M14.2 11V7a1.8 1.8 0 0 1 3.6 0v7.4A6.6 6.6 0 0 1 11 21a6 6 0 0 1-5.6-3.8L4 14.6a1.7 1.7 0 0 1 2.8-1.8L8 14.6" />
  </S>
)
export const IconCheck = (p) => (
  <S {...p}>
    <path d="M4.5 12.5l5 5 10-11" />
  </S>
)
export const IconChevronDown = (p) => (
  <S {...p}>
    <path d="M6 9l6 6 6-6" />
  </S>
)
export const IconChevron = (p) => (
  <S {...p}>
    <path d="M9 6l6 6-6 6" />
  </S>
)
export const IconShare = (p) => (
  <S {...p}>
    <circle cx="17.5" cy="5.5" r="2.8" />
    <circle cx="5.5" cy="12" r="2.8" />
    <circle cx="17.5" cy="18.5" r="2.8" />
    <path d="M8 10.7l7-3.9M8 13.3l7 3.9" />
  </S>
)
export const IconLogout = (p) => (
  <S {...p}>
    <path d="M15 17l5-5-5-5" />
    <path d="M20 12H9" />
    <path d="M12 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h6" />
  </S>
)
export const IconSettings = (p) => (
  <S {...p}>
    <circle cx="12" cy="12" r="3.2" />
    <path d="M19.4 14.5a1.6 1.6 0 0 0 .3 1.8l.1.1a1.9 1.9 0 1 1-2.7 2.7l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5v.2a1.9 1.9 0 1 1-3.8 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a1.9 1.9 0 1 1-2.7-2.7l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H4a1.9 1.9 0 1 1 0-3.8h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a1.9 1.9 0 1 1 2.7-2.7l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V4a1.9 1.9 0 1 1 3.8 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a1.9 1.9 0 1 1 2.7 2.7l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1h.2a1.9 1.9 0 1 1 0 3.8h-.1a1.6 1.6 0 0 0-1.5 1z" />
  </S>
)
export const IconCamera = (p) => (
  <S {...p}>
    <path d="M4 8.5h2.6l1.4-2h8l1.4 2H20a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18v-8A1.5 1.5 0 0 1 4 8.5z" />
    <circle cx="12" cy="13.8" r="3.4" />
  </S>
)
export const IconTrash = (p) => (
  <S {...p}>
    <path d="M4 7h16M9.5 7V5.4A1.4 1.4 0 0 1 10.9 4h2.2a1.4 1.4 0 0 1 1.4 1.4V7" />
    <path d="M6.5 7l.9 12.1A1.9 1.9 0 0 0 9.3 21h5.4a1.9 1.9 0 0 0 1.9-1.9L17.5 7" />
  </S>
)

/** 轻量确认 hook */
export function useConfirm() {
  const [state, setState] = useState(null)
  const ask = (text, danger = false) =>
    new Promise((resolve) => setState({ text, danger, resolve }))
  const node = (
    <Confirm
      open={!!state}
      text={state?.text}
      danger={state?.danger}
      onCancel={() => {
        state?.resolve(false)
        setState(null)
      }}
      onOk={() => {
        state?.resolve(true)
        setState(null)
      }}
    />
  )
  return [ask, node]
}

/** 本地 toast hook */
export function useToast() {
  const [toast, setToast] = useState(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(t)
  }, [toast])
  const show = (text, type = 'info') => setToast({ text, type, key: Date.now() })
  return [show, <Toast key={toast?.key} toast={toast} />]
}
