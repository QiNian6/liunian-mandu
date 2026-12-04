# AI 接手须知

> **如果你是一个 AI 助手，用户把这个项目交给你维护或部署，请先完整读完本文档。**
>
> 本文档的设计目标是：**任何 AI 读完都能独立指导用户完成部署，不需要猜测。**

---

## 0. 三十秒速览

| 项 | 内容 |
|---|---|
| 项目是什么 | Windows 家用电脑上的学习通自动签到网站 |
| 技术栈 | Python 3.11+ / FastAPI / SQLite / React 18 / Vite / Cloudflare Tunnel |
| 部署位置 | **必须家庭宽带电脑，不能用云服务器** |
| 关键依赖 | Python 3.11+、cloudflared.exe（52.9MB）、Cloudflare 账号 |
| 服务名 | `SignWeb`（网站）、`Cloudflared`（隧道） |
| 网站端口 | 5000 |
| 当前状态 | 全部功能已验证可用 |

---

## 1. 必读顺序

```
1. 本文档（你正在读的）
   ↓
2. 维护手册.txt 第五章「踩坑记录」（10 条，全部真实踩过）
   ↓
3. 维护手册.txt 第十章「排查流程」（决策树）
   ↓
4. 维护手册.txt 第七章「后端 API」（改代码前必看）
```

**不要跳过第 2 步。** 那 10 条坑每一条都花了数小时定位，重复踩一次就是浪费用户几小时。

---

## 2. 这个项目是怎么工作的

```
用户手机 ──HTTPS──> Cloudflare ──Tunnel长连接──> 家用电脑
                    （免费）      （电脑主动往外连）    │
                                                      ├─ localhost:5000（网站）
                                                      └─ cloudflared.exe
```

**三个关键认知：**

1. **隧道是「电脑主动往外连」**
   所以家里没有公网 IP 也能用，不需要路由器端口映射。

2. **Cloudflare 提供免费 HTTPS 证书**
   这是必须的，因为手机浏览器调用摄像头（二维码签到）和定位，
   **只在 HTTPS 页面下才工作**。

3. **网站跑在 5000 端口**
   隧道把公网域名映射到这个端口。

---

## 3. 部署前必须确认的前置条件

在指导用户部署前，**逐条确认**：

| # | 条件 | 怎么确认 | 不满足会怎样 |
|---|---|---|---|
| 1 | Windows 10/11 x64 | `systeminfo` 或问用户 | 无法运行 |
| 2 | Python 3.11+ 已装且加入 PATH | `python --version` | 后端跑不起来 |
| 3 | 家庭宽带，**不是云服务器** | 问用户 | 学习通返回 403 |
| 4 | 已买域名且已实名 | 问用户 | 无法配 HTTPS |
| 5 | Cloudflare 账号（**Gmail 注册**） | 问用户 | QQ 邮箱验证链接是坏的 |
| 6 | `cloudflared.exe` 完整（52.9MB） | 看文件大小 | 服务报错误 193 |

**任何一条不满足，先解决再继续。**

---

## 4. 完整部署流程（AI 指导用户的操作）

### 阶段一：Cloudflare 准备

```
[用户操作] 1. 注册 Cloudflare（必须 Gmail 或 GitHub）
[用户操作] 2. 添加域名，拿到两个 NS 地址
[用户操作] 3. 去阿里云把 NS 改成 Cloudflare 给的
[等待]     4. 等 Cloudflare 显示 Active（10分钟-2小时）
```

**AI 注意事项：**
- 必须提醒用户用 Gmail，QQ 邮箱会让后续创建隧道失败
- NS 生效前做任何事都白费，要等 Active

### 阶段二：本地环境

```
[用户操作] 1. 装 Python 3.11+，勾选 "Add python.exe to PATH"
[验证]     2. python --version 应输出 3.11+
```

**AI 注意事项：**
- 如果报「不是内部或外部命令」，说明 PATH 没勾，要重装
- 不要用 Microsoft Store 版 Python

### 阶段三：创建隧道

```cmd
:: 下载 cloudflared.exe（必须验证 52.9MB）
:: 然后在 cloudflared.exe 所在目录打开 cmd

cloudflared.exe tunnel login
:: → 浏览器授权 → 选择域名 → Authorize
:: → 证书存到 C:\Users\<用户名>\.cloudflared\cert.pem

cloudflared.exe tunnel create sign
:: → 输出 Created tunnel sign with id <隧道ID>
:: ★ 记下这个 ID ★

cloudflared.exe tunnel route dns sign <用户域名>
:: → 输出 Added CNAME ...
```

**AI 注意事项：**
- **不要用网页控制台创建隧道**，会要求绑信用卡
- 必须用命令行
- `record already exists` 错误 → 先去 Cloudflare DNS 删同名记录

### 阶段四：写 config.yml

位置：`C:\Users\<用户名>\.cloudflared\config.yml`

```yaml
tunnel: <隧道ID>
credentials-file: C:\Users\<用户名>\.cloudflared\<隧道ID>.json

ingress:
  - hostname: <用户域名>
    service: http://localhost:5000
  - service: http_status:404
```

**AI 注意事项：**
- `ingress` 最后一条**必须**是 `http_status:404`
- 项目里 `tools\config.yml` 是模板，要同步改成一样的

### 阶段五：安装项目

```
[用户操作] 1. 解压项目到 D:\流年漫渡\（或任意无空格无中文路径）
[用户操作] 2. 确认 .cloudflared 里有 cert.pem、<隧道ID>.json、config.yml
[用户操作] 3. 右键 安装.bat → 以管理员身份运行
[等待]     4. 1-2 分钟
[验证]     5. 输出两个 STATE : 4 RUNNING
```

**AI 注意事项：**
- 安装脚本会自动做：清理旧服务 → 找 Python → 生成 .env → 装依赖 → 复制配置 → 注册服务 → 启动
- 如果失败，看最后哪一项不是 RUNNING

### 阶段六：验证

```
1. http://127.0.0.1:5000        → 应显示登录页
2. https://<用户域名>            → 应显示登录页
3. 托盘悬停                     → 应显示「全部正常」
```

---

## 5. 项目结构（快速定位）

```
流年漫渡\
├── 安装.bat / 卸载.bat          ← 安装卸载入口
├── app\                         ← 后端代码（运行的是这里）
│   ├── main.py                    所有 API 路由
│   ├── chaoxing.py                ★ 学习通接口封装（核心）
│   ├── db.py                      SQLite 数据层
│   ├── auth.py                    口令换 token
│   └── crypto.py                  密码加密
├── public\                      ← 前端构建产物（运行的是这里）
├── 源码\                        ← 前后端源代码
│   ├── src\                       前端源码
│   └── 后端源码\                  后端代码副本（仅备份）
├── data\app.db                  ← 数据库
├── logs\                        ← 日志
├── tools\
│   ├── cloudflared.exe            ★ 必须 52.9MB
│   ├── nssm.exe
│   ├── SignTray.exe
│   └── config.yml                 隧道配置模板
├── run.py                       ← 启动入口
└── .env                         ← 配置（口令、密钥）
```

**关键区别：**
- `app\` 是**运行的**代码
- `源码\后端源码\` 是**备份**，改了不会生效

---

## 6. 改代码工作流

### 改后端

```cmd
:: 1. 改 D:\流年漫渡\app\ 里的文件
:: 2. 重启服务
sc stop SignWeb
sc start SignWeb

:: 或前台跑，看报错
cd /d D:\流年漫渡
python run.py
```

改完同步一份到 `源码\后端源码\`。

### 改前端

```cmd
cd /d D:\流年漫渡\源码

:: 第一次需要装依赖（★ 必须用官方源 ★）
npm install --registry=https://registry.npmjs.org

:: 改 src\ 里的文件

:: 构建（产物输出到 ..\public\）
npm run build

:: ★ 构建会清空 public，favicon.png 要手动补回 ★
copy ..\..\..\备份\favicon.png ..\public\

:: 重启服务
sc stop SignWeb
sc start SignWeb
```

**AI 注意事项：**
- 国内镜像 `registry.npmmirror.com` 会缺包，报 `ETARGET`
- `vite.config.js` 里 `emptyOutDir: true` 会删掉 public 里的 favicon

---

## 7. 学习通接口速查

全部实现在 `app/chaoxing.py`。**接口可能变化，失效时用手机抓包（Reqable/HttpCanary）核对。**

### 登录

```http
POST https://passport2.chaoxing.com/fanyalogin
Content-Type: application/x-www-form-urlencoded

fid=-1&uname=<手机号>&password=<AES加密>&refer=https://i.chaoxing.com&t=true&forbidotherlogin=0
```

**密码加密：**
```
AES-128-CBC
key = b"u2oh6Vu^HWe4_AES"
iv  = 同 key
padding = PKCS7
输出 = base64
```

**成功：** `{"url":"...","status":true}`
**失败：** `{"msg2":"用户名或密码错误","status":false}`

### 用户信息

```http
GET https://sso.chaoxing.com/apis/login/userLogin4Uname.do
```

返回 `msg` 对象：
- `msg.name` → 真实姓名
- `msg.pic` → 头像（可能 http，要转 https）
- `msg.uname` → 学号
- `msg.schoolname` → 学校

### 课程列表

```http
GET https://mooc1-api.chaoxing.com/mycourse/backclazzdata?rss=1&view=json
```

解析路径：
```
channelList[].content.course.data[0]
  course_id = data[0].id
  class_id  = content.id        ← ★ 在 content 上，不在 data[0] 里 ★
  name      = data[0].name
  teacher   = data[0].teacherfactor
  icon      = data[0].imageurl
```

### 签到活动列表

```http
GET https://mobilelearn.chaoxing.com/v2/apis/active/student/activelist
    ?fid=0&courseId=<课程ID>&classId=<班级ID>&_=<时间戳>
```

返回 `data.activeList[]`：
```
active_id = id
sign_type = int(otherId)    ← ★ 是字符串，要转换 ★
status    = status          ← ★ 1 = 进行中 ★
name      = nameOne
startTime / endTime         ← 毫秒时间戳
```

sign_type 取值：`0=普通 2=二维码 3=手势 4=位置 5=签到码`

### 签到提交

```http
GET https://mobilelearn.chaoxing.com/pptSign/stuSignajax
    ?activeId=<活动ID>&uid=<uid>&clientip=&appType=15&fid=0&name=<名字>
    &latitude=-1&longitude=-1
```

按类型追加：

| 类型 | 追加参数 |
|---|---|
| 0 普通 | 无 |
| 2 二维码 | `enc=<二维码里的enc>` |
| 3 手势 | `signCode=<手势>` |
| 4 位置 | `address=<地址>&latitude=<纬>&longitude=<经>&ifTiJiao=1` |
| 5 签到码 | `signCode=<码>` |

返回 `"success"` 表示成功。

---

## 8. 数据库结构

SQLite，文件 `data\app.db`，首次启动自动建表。

```sql
xxt_account     学习通账号
  uid(PK), mobile, name, avatar, password_enc, cookies,
  current_face_id, student_code, school_name, status,
  created_at, updated_at

course          课程
  owner_uid, course_id, class_id, name, teacher, icon,
  is_selected, synced_at
  UNIQUE(owner_uid, course_id, class_id)

location        常用位置
  name, latitude, longitude

sign_record     签到记录
  uid, active_id, course_id, class_id, sign_type,
  success, message, source, source_note, created_at

share           分享链接
  token, owner_uid, uids(JSON), expires_at, used_count, disabled

action_log      操作日志
  who, action, detail, ip, created_at
```

---

## 9. API 清单

统一响应：`{"code":0|1, "message":"...", "data":...}`
鉴权：`Authorization: Bearer <token>`

```
POST   /api/auth/login              {username, password}
POST   /api/auth/register

GET    /api/xxt/accounts            → [{user:{...}, token}]
POST   /api/xxt/bind                {mobile,password} 或 {cookie,name}
POST   /api/xxt/refresh
DELETE /api/xxt/accounts/{uid}

GET    /api/courses?uid=<可选>      → [{course_id, class_id, name, teacher,
                                        icon, is_selected, owner_count}]
POST   /api/courses/sync            {force: bool}
PUT    /api/courses/selection       {class_id, is_selected, uid?, sync_shared?}
                                    → {affected: N}

GET    /api/sign/activities
POST   /api/sign/preview            {activity_id, target_uid}
POST   /api/sign/check              {activity_id, user_ids[]}
POST   /api/sign/execute            {activity_id, target_uid, sign_type,
                                     course_id, class_id, if_refresh_ewm,
                                     special_params}

GET    /api/locations
POST   /api/locations
GET    /api/logs
POST   /api/share/account/create    {minutes}
```

**课程与「共有」机制（重要）：**

```
1. 新同步的课程默认 is_selected=0（不勾选），用户手动选
2. owner_count = 有 2+ 个账号拥有那门课 → 前端显示「共有 N」
3. 勾选共有课程时，后端同步勾选所有拥有它的账号
   （sync_shared 默认 true，传 false 可只改单个账号）
4. 首页 /api/sign/activities 按「被勾选的课程」聚合，
   不是按「谁有这门课」——只要有人勾了就显示，
   其他账号签到时若没有该课程会返回失败提示
```

**`special_params` 按类型：**
```json
{"sign_code": "1234"}                                   // 手势/签到码
{"latitude": "30.1", "longitude": "120.2"}              // 位置
{"enc": "...", "c": "..."}                              // 二维码
```

---

## 10. 排查决策树

```
用户报告问题
    ↓
【问】托盘什么颜色？
    ├─ 绿色 → 服务在跑，问题在别处（网络/账号/学习通）
    └─ 黄/红 → 继续
         ↓
【查】sc query SignWeb / sc query Cloudflared
    ├─ 有 STOPPED → 继续
    └─ 都 RUNNING → 托盘检测有问题，重启托盘
         ↓
【测】net start Cloudflared
    ├─ 错误 193 / 5  → cloudflared.exe 不完整（坑 1）
    ├─ 错误 1067     → 程序崩溃，前台跑看报错
    ├─ 错误 1053     → 超时，可能缺依赖
    └─ 启动成功      → 问题在端口/配置
         ↓
【跑】cd /d <项目>\tools && cloudflared.exe --version
    ├─ 「此应用无法在你的电脑上运行」→ 文件不完整（坑 1）
    └─ 输出版本号 → 文件没问题
         ↓
【跑】cd /d <项目> && python run.py
    ├─ 有报错 → 按报错修
    └─ 正常启动 → 问题在服务配置（坑 2）
```

---

## 11. 绝对不能做的事

| 不要做 | 原因 |
|---|---|
| 改 `.env` 的 `SECRET_KEY` | 所有学习通密码会解不开 |
| 把项目跑在云服务器 | 学习通封机房 IP，403 |
| 用 QQ 邮箱注册 Cloudflare | 验证链接是坏的 |
| 用网页控制台建 Tunnel | 要求绑信用卡 |
| 外发 `data/app.db` | 含所有人 cookie |
| 删 `.cloudflared` 目录 | 隧道证书在里面 |
| 用 LF 换行的 .bat | 双击闪退（坑 3） |
| 直接相信 cloudflared.exe 下载完整 | 必须查大小（坑 1） |

---

## 12. 验证清单（改完任何东西都跑一遍）

```cmd
:: 环境
python --version                          应输出 3.11+
tools\cloudflared.exe --version           应输出版本号

:: 服务
sc query SignWeb                          STATE : 4 RUNNING
sc query Cloudflared                      STATE : 4 RUNNING

:: 本地
curl http://127.0.0.1:5000/api/health     {"code":0,...}
```

浏览器验证：
- `http://127.0.0.1:5000` → 登录页
- `https://<域名>` → 登录页
- 托盘悬停 → 「全部正常」

---

## 13. 文档索引

| 文档 | 给谁 | 内容 |
|---|---|---|
| `从零开始搭建教程.txt` | 小白 | 从买域名开始的完整部署 |
| `使用说明.txt` | 用户 | 怎么用、出问题怎么办 |
| `维护手册.txt` | 技术 | 架构、10 条踩坑、接口、排查 |
| `文档目录.txt` | 所有人 | 导航 |
| `源码\源码说明.txt` | 改 UI | 前端构建流程 |
| `docs\后端源码说明.txt` | 改后端 | 实现细节 |
| **`AI接手须知.md`** | **AI** | **本文件** |

---

## 14. 最后

**这个项目的所有功能都已验证可用。**

如果用户报告问题：

1. **先按第 10 章的决策树定位**，不要凭猜测
2. **对照第 5 章的踩坑记录**，90% 的问题都在那 10 条里
3. **改代码前先读第 7 章**，了解接口契约

需要改功能时，**优先在现有结构上小改，不要重构**。

如果接口失效（学习通改版），
让用户用手机抓包工具抓一次真实请求，
对照 `app/chaoxing.py` 修改。

---

*本文档随项目迭代更新。*
