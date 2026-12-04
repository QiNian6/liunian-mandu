/** 账号管理：默认手机号+密码绑定，绑定失败时可切 Cookie 模式 */

import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import {
  Button, Card, SoftCard, Field, Input, useConfirm,
  IconBack, IconPlus, IconTrash, IconUser, IconLogout, IconKey, IconRefresh,
} from './ui.jsx'

export default function Accounts({ onBack, onLogout, toast }) {
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [mode, setMode] = useState('password') // password | cookie
  const [mobile, setMobile] = useState('')
  const [pwd, setPwd] = useState('')
  const [cookie, setCookie] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [askConfirm, confirmNode] = useConfirm()

  const load = useCallback(async () => {
    try {
      setList(await api.accounts())
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const bind = async (e) => {
    e.preventDefault()
    if (mode === 'password' && (!mobile.trim() || !pwd)) return toast('请填写手机号和密码', 'error')
    if (mode === 'cookie' && !cookie.trim()) return toast('请粘贴 Cookie', 'error')
    setBusy(true)
    try {
      if (mode === 'password') {
        await api.bind(mobile.trim(), pwd, '', note.trim())
      } else {
        await api.bind('', '', cookie.trim(), note.trim())
      }
      toast('绑定成功', 'success')
      setMobile('')
      setPwd('')
      setCookie('')
      setNote('')
      setAdding(false)
      load()
    } catch (err) {
      toast(err.message, 'error')
      // 密码模式失败时提示可以切 cookie
      if (mode === 'password' && /拦截|403|Cookie/i.test(err.message)) {
        setTimeout(() => setMode('cookie'), 600)
      }
    } finally {
      setBusy(false)
    }
  }

  const refresh = async () => {
    setRefreshing(true)
    try {
      const r = await api.refreshAccounts()
      toast(r?.fixed ? `已更新 ${r.fixed} 个账号` : '没有需要更新的账号', 'success')
      load()
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setRefreshing(false)
    }
  }

  const remove = async (uid, name) => {
    if (!(await askConfirm(`解绑「${name}」？该账号的课程勾选也会清除。`, true))) return
    try {
      await api.unbind(uid)
      toast('已解绑', 'success')
      load()
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  return (
    <div className="relative z-10 flex h-full flex-col">
      <div className="glass-bar sticky top-0 z-20 px-5 pb-3.5" style={{ paddingTop: 'calc(14px + var(--sat))' }}>
        <div className="mx-auto flex max-w-[480px] items-center">
          <button onClick={onBack} className="btn-ghost mr-3 flex h-9 w-9 items-center justify-center text-slate-600">
            <IconBack size={18} />
          </button>
          <h2 className="flex-1 text-[17px] font-bold text-slate-800">学习通账号</h2>
          <button onClick={refresh} className="btn-ghost mr-2 flex h-9 w-9 items-center justify-center text-indigo-500" title="刷新昵称头像">
            <IconRefresh size={18} className={refreshing ? 'spin' : ''} />
          </button>
          <button onClick={() => setAdding((v) => !v)} className="btn-ghost flex h-9 w-9 items-center justify-center text-indigo-500">
            <IconPlus size={18} />
          </button>
        </div>
      </div>

      <div className="scroll-area flex-1 px-5 pb-[calc(40px+var(--sab))] pt-4">
        <div className="mx-auto max-w-[480px] space-y-3">
          {adding && (
            <Card className="rise p-5">
              <div className="mb-4 text-[14px] font-bold text-slate-700">添加学习通账号</div>

              <form onSubmit={bind} className="space-y-3.5">
                {mode === 'password' && (
                  <>
                    <Field label="手机号">
                      <Input
                        value={mobile}
                        onChange={(e) => setMobile(e.target.value)}
                        placeholder="学习通登录手机号"
                        inputMode="numeric"
                      />
                    </Field>
                    <Field label="密码" hint="加密保存，仅用于登录学习通">
                      <Input
                        type="password"
                        value={pwd}
                        onChange={(e) => setPwd(e.target.value)}
                        placeholder="学习通密码"
                        autoComplete="new-password"
                      />
                    </Field>
                  </>
                )}

                {mode === 'cookie' && (
                  <>
                    <SoftCard className="p-3 text-[11.5px] leading-relaxed text-slate-500">
                      <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-indigo-600">
                        <IconKey size={13} /> 获取 Cookie
                      </div>
                      浏览器打开 <span className="font-mono text-indigo-500">i.chaoxing.com</span> 登录后，
                      打开开发者工具 Console，输入 <span className="font-mono">document.cookie</span> 复制结果。
                    </SoftCard>
                    <Field label="Cookie">
                      <textarea
                        value={cookie}
                        onChange={(e) => setCookie(e.target.value)}
                        placeholder="粘贴包含 _uid= 和 uf= 的整段内容"
                        rows={5}
                        className="glass-input w-full resize-none px-4 py-3 font-mono text-[12px] leading-relaxed text-slate-700 placeholder:text-slate-400"
                      />
                    </Field>
                  </>
                )}

                <Field label="备注名（可选）">
                  <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="比如：张三" />
                </Field>

                <Button type="submit" loading={busy}>
                  绑定
                </Button>

                <button
                  type="button"
                  onClick={() => setMode(mode === 'password' ? 'cookie' : 'password')}
                  className="w-full text-center text-[12px] font-medium text-indigo-500"
                >
                  {mode === 'password' ? '密码登录失败？改用 Cookie 绑定' : '返回手机号密码绑定'}
                </button>
              </form>
            </Card>
          )}

          {!loading && list.length === 0 && !adding && (
            <Card className="flex flex-col items-center px-6 py-14 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/60 text-slate-300">
                <IconUser size={26} />
              </div>
              <div className="text-[15px] font-semibold text-slate-600">还没有绑定账号</div>
              <div className="mt-1.5 text-[12px] text-slate-400">点右上角 + 添加</div>
            </Card>
          )}

          <div className="container-in space-y-3">
          {list.map((a, ai) => (
            <SoftCard
              key={a.uid}
              style={{ animationDelay: `${ai * 8}ms` }}
              className="item-in flex items-center gap-3.5 p-4"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/70 text-slate-400">
                {a.avatar ? (
                  <img src={a.avatar} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <IconUser size={20} />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14.5px] font-bold text-slate-800">{a.name}</div>
                <div className="mt-0.5 text-[12px] text-slate-400">{a.mobile || `uid ${a.uid}`}</div>
              </div>
              <button
                onClick={() => remove(a.uid, a.name)}
                className="rounded-xl p-2 text-slate-300 transition-colors hover:bg-rose-50 hover:text-rose-400"
              >
                <IconTrash size={17} />
              </button>
            </SoftCard>
          ))}
          </div>

          <button
            onClick={onLogout}
            className="btn-ghost mt-6 flex w-full items-center justify-center gap-2 py-3.5 text-[14px] font-semibold text-slate-500"
          >
            <IconLogout size={17} />
            退出登录
          </button>
        </div>
      </div>
      {confirmNode}
    </div>
  )
}
