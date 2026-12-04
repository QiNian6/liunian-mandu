import { useEffect, useState } from 'react'
import { auth } from './api'
import Login from './Login.jsx'
import Home from './Home.jsx'
import Accounts from './Accounts.jsx'
import Courses from './Courses.jsx'
import Logs from './Logs.jsx'
import Share from './Share.jsx'
import SignPage from './SignPage.jsx'
import { useToast } from './ui.jsx'

/** 极简 hash 路由：#/  #/accounts  #/courses  #/logs  #/share/<token> */
function useHashRoute() {
  const [hash, setHash] = useState(() => location.hash.replace(/^#\/?/, ''))
  useEffect(() => {
    const onChange = () => setHash(location.hash.replace(/^#\/?/, ''))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return hash
}

export default function App() {
  const [toast, toastNode] = useToast()
  const [logged, setLogged] = useState(auth.isLogged)
  const route = useHashRoute()
  // 当前打开的签到活动（内存态，不走路由）
  const [signCtx, setSignCtx] = useState(null)

  const go = (path) => {
    setSignCtx(null)
    location.hash = `#/${path}`
  }

  const logout = () => {
    auth.clear()
    setLogged(false)
    setSignCtx(null)
    go('')
  }

  const openSign = (activity, accounts) => setSignCtx({ activity, accounts })

  // 分享页不需要登录
  const shareMatch = route.match(/^share\/(.+)$/)
  if (shareMatch) {
    return (
      <>
        <Share token={shareMatch[1]} toast={toast} />
        {toastNode}
      </>
    )
  }

  if (!logged) {
    return (
      <>
        <Login onDone={() => setLogged(true)} toast={toast} />
        {toastNode}
      </>
    )
  }

  // 签到页优先
  if (signCtx) {
    return (
      <>
        <SignPage
          activity={signCtx.activity}
          accounts={signCtx.accounts}
          onBack={() => setSignCtx(null)}
          toast={toast}
          onDone={() => {}}
        />
        {toastNode}
      </>
    )
  }

  let page
  if (route.startsWith('accounts')) {
    page = <Accounts onBack={() => go('')} onLogout={logout} toast={toast} />
  } else if (route.startsWith('courses')) {
    page = <Courses onBack={() => go('')} toast={toast} />
  } else if (route.startsWith('logs')) {
    page = <Logs onBack={() => go('')} toast={toast} />
  } else {
    page = <Home onGoto={go} onOpenSign={openSign} toast={toast} />
  }

  return (
    <>
      {page}
      {toastNode}
    </>
  )
}
