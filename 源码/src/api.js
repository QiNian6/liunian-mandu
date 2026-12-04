/** 极简 API 封装，对齐后端 /api 契约 */

const TOKEN_KEY = 'sign_token'
const NAME_KEY = 'sign_name'

export const auth = {
  get token() {
    return localStorage.getItem(TOKEN_KEY) || ''
  },
  get name() {
    return localStorage.getItem(NAME_KEY) || ''
  },
  set(token, name) {
    localStorage.setItem(TOKEN_KEY, token)
    localStorage.setItem(NAME_KEY, name)
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(NAME_KEY)
  },
  get isLogged() {
    return !!localStorage.getItem(TOKEN_KEY)
  },
}

async function request(path, { method = 'GET', body, form } = {}) {
  const headers = {}
  if (auth.token) headers.Authorization = `Bearer ${auth.token}`

  let payload
  if (form) {
    payload = form
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  const res = await fetch(`/api${path}`, { method, headers, body: payload })

  let json
  try {
    json = await res.json()
  } catch {
    throw new Error(`服务异常 (${res.status})`)
  }

  if (res.status === 401) {
    auth.clear()
    throw new Error('登录已失效，请重新进入')
  }

  if (json.code !== 0) {
    throw new Error(json.message || '操作失败')
  }
  return json.data
}

export const api = {
  login: (name, pass) => request('/auth/login', { method: 'POST', body: { username: name, password: pass } }),

  accounts: async () => {
    const list = await request('/xxt/accounts')
    // 后端返回 [{user:{...}, token}]，前端只关心 user
    return (list || []).map((x) => (x && x.user ? x.user : x))
  },
  bind: (mobile, password, cookie, name) =>
    request('/xxt/bind', { method: 'POST', body: { mobile, password, cookie, name } }),
  unbind: (uid) => request(`/xxt/accounts/${uid}`, { method: 'DELETE' }),
  refreshAccounts: () => request('/xxt/refresh', { method: 'POST' }),

  courses: (uid = '') => request(`/courses${uid ? `?uid=${encodeURIComponent(uid)}` : ''}`),
  syncCourses: (force = false) => request('/courses/sync', { method: 'POST', body: { force } }),
  selectCourse: (classId, isSelected, uid = '') =>
    request('/courses/selection', { method: 'PUT', body: { class_id: classId, is_selected: isSelected, uid } }),

  activities: (refresh = false) => request(`/sign/activities${refresh ? '?refresh=1' : ''}`),
  preview: (activityId, targetUid) =>
    request('/sign/preview', { method: 'POST', body: { activity_id: activityId, target_uid: String(targetUid) } }),
  execute: (payload) => request('/sign/execute', { method: 'POST', body: payload }),

  locations: () => request('/locations'),

  logs: () => request('/logs'),

  createShare: (minutes) => request('/share/account/create', { method: 'POST', body: { minutes } }),
}
