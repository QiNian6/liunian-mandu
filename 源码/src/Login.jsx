/** 登录页：口令 + 昵称 */

import { useState } from 'react'
import { api, auth } from './api'
import { Button, Card, Field, Input, IconUser, IconKey } from './ui.jsx'

export default function Login({ onDone, toast }) {
  const [name, setName] = useState('')
  const [pass, setPass] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!name.trim()) return toast('请输入昵称', 'error')
    if (!pass.trim()) return toast('请输入口令', 'error')
    setLoading(true)
    try {
      const data = await api.login(name.trim(), pass.trim())
      auth.set(data.token, name.trim())
      toast('欢迎回来', 'success')
      onDone()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative z-10 flex h-full items-center justify-center px-6">
      <Card className="w-full max-w-[400px] p-8 rise">
        <div className="mb-9 text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-[22px] bg-gradient-to-br from-indigo-400/90 to-violet-500/90 shadow-lg shadow-indigo-500/30 backdrop-blur">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 11l3 3 8-8" />
              <path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" />
            </svg>
          </div>
          <h1 className="text-[24px] font-bold tracking-tight text-slate-800">流年漫渡</h1>
          <p className="mt-1.5 text-[13px] text-slate-500">输入口令即可进入</p>
        </div>

        <form onSubmit={submit} className="space-y-5">
          <Field label="昵称">
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                <IconUser size={18} />
              </span>
              <Input
                className="pl-11"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="你的昵称"
                autoComplete="off"
              />
            </div>
          </Field>

          <Field label="口令">
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                <IconKey size={18} />
              </span>
              <Input
                className="pl-11"
                type="password"
                value={pass}
                onChange={(e) => setPass(e.target.value)}
                placeholder="请输入口令"
                autoComplete="current-password"
              />
            </div>
          </Field>

          <Button type="submit" loading={loading} className="mt-2">
            进入
          </Button>
        </form>
      </Card>
    </div>
  )
}
