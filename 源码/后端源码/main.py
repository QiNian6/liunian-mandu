"""
每日签到 —— FastAPI 后端
接口路径 / 请求体 / 响应体严格对齐前端打包产物
统一响应: {"code": 0|1, "message": "...", "data": ...}
"""
from __future__ import annotations

import asyncio
import os
import re
import secrets
import time
from typing import Any

from fastapi import Depends, FastAPI, Header, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

import httpx

from . import auth, crypto, db
from .chaoxing import ChaoxingClient, ChaoxingError

PUBLIC_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "public")

app = FastAPI(title="每日签到", docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ------------------------------------------------------------------ 工具
def ok(data: Any = None, message: str = "ok") -> dict:
    return {"code": 0, "message": message, "data": data}


def fail(message: str, code: int = 1) -> dict:
    return {"code": code, "message": message, "data": None}


def client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else ""


async def current_user(authorization: str | None = Header(default=None)) -> str:
    """从 Authorization: Bearer <token> 解出用户名，失败返回空串"""
    if not authorization:
        return ""
    token = authorization[7:].strip() if authorization.lower().startswith("bearer ") else authorization
    return auth.verify_token(token) or ""


def require_user(user: str = Depends(current_user)) -> str:
    return user


def unauthorized() -> JSONResponse:
    return JSONResponse(status_code=401, content=fail("unauthorized"))


# ---------------------------------------------------------------- 活动缓存
# 首页活动列表缓存：key = 用户，value = (写入时间, 数据)
_activities_cache: dict[str, tuple[float, list]] = {}
ACTIVITIES_TTL = 60  # 秒


def token_key(user: str) -> str:
    return str(user or "")


def get_cached_activities(user: str) -> list | None:
    item = _activities_cache.get(token_key(user))
    if not item:
        return None
    ts, data = item
    if time.time() - ts > ACTIVITIES_TTL:
        _activities_cache.pop(token_key(user), None)
        return None
    return data


def invalidate_activities_cache():
    _activities_cache.clear()


# ================================================================== 认证
@app.post("/api/auth/login")
async def api_login(request: Request):
    """
    body: {username, password}
    password 即共享口令。username 是昵称。
    返回 {token, user:{uid,name}}
    """
    try:
        body = await request.json()
    except Exception:
        return fail("请求格式错误")
    username = str(body.get("username") or "").strip()
    password = str(body.get("password") or "").strip()

    if not username:
        return fail("请输入昵称")
    if not auth.check_passphrase(password):
        return fail("口令不正确")

    token = auth.issue_token(username)
    db.log_action(username, "login", "", client_ip(request))
    return ok({"token": token, "user": {"uid": 0, "name": username}}, "登录成功")


@app.post("/api/auth/register")
async def api_register(request: Request):
    """口令模式下注册等同登录"""
    return await api_login(request)


# ================================================================== 学习通账号
@app.post("/api/xxt/bind")
async def api_bind(request: Request, user: str = Depends(require_user)):
    """
    body: {mobile, password, cookie?}
      - 传 mobile+password：服务器直接登录（需要服务器 IP 未被学习通拦截）
      - 传 cookie：跳过登录，直接用手机端导出的 cookie（服务器 IP 被拦时的备用）

    返回 {user:{uid,name,mobile,avatar,current_face_id}}
    """
    if not user:
        return unauthorized()
    try:
        body = await request.json()
    except Exception:
        return fail("请求格式错误")

    mobile = str(body.get("mobile") or "").strip()
    password = str(body.get("password") or "")
    cookie_input = str(body.get("cookie") or "").strip()
    note = str(body.get("name") or "").strip()

    # ---------------- 路线 A：cookie 模式 ----------------
    if cookie_input:
        cookie = cookie_input.replace("\n", " ").replace("\r", " ")
        if cookie.lower().startswith("cookie:"):
            cookie = cookie[7:].strip()
        uid = None
        for part in cookie.split(";"):
            k, _, v = part.strip().partition("=")
            if k.strip() == "_uid" and v.strip():
                uid = v.strip()
                break
        if not uid:
            m = re.search(r"_uid=(\d+)", cookie)
            uid = m.group(1) if m else None
        if not uid:
            return fail("Cookie 里没找到 _uid，请确认已在浏览器登录学习通后再复制")

        cx = ChaoxingClient(cookie)
        cx.uid = uid
        info: dict = {}
        try:
            info = await cx.fetch_userinfo()
        except Exception:
            info = {}
        finally:
            await cx.aclose()

        name = note or info.get("name") or info.get("nick") or uid
        db.upsert_account(uid=uid, mobile=info.get("phone") or "",
                          name=name, avatar=info.get("avatar") or "",
                          password_enc="", cookies=cookie,
                          student_code=info.get("studentcode") or "",
                          school_name=info.get("schoolname") or "")
        db.log_action(user, "xxt_bind_cookie", f"{uid} {name}", client_ip(request))
        return ok({
            "token": auth.issue_token(user),
            "user": {"uid": int(uid) if uid.isdigit() else uid,
                     "current_face_id": "", "name": name,
                     "mobile": info.get("phone") or "",
                     "avatar": info.get("avatar") or ""},
        }, "绑定成功")

    # ---------------- 路线 B：手机号 + 密码 ----------------
    if not mobile or not password:
        return fail("请填写手机号和密码")

    cx = ChaoxingClient()
    try:
        info = await cx.login(mobile, password)
        cookies = cx.dump_cookies()
    except ChaoxingError as e:
        await cx.aclose()
        db.log_action(user, "xxt_bind_fail", f"{mobile}: {e}", client_ip(request))
        msg = str(e)
        if "403" in msg or "黑名单" in msg:
            msg = "服务器 IP 被学习通拦截，请改用 Cookie 绑定"
        return fail(msg)
    except httpx.TooManyRedirects:
        await cx.aclose()
        return fail("学习通登录跳转异常，服务器 IP 可能被拦截，请改用 Cookie 绑定")
    except httpx.TimeoutException:
        await cx.aclose()
        return fail("连接学习通超时，请稍后重试")
    except Exception as e:
        await cx.aclose()
        return fail(f"绑定失败：{type(e).__name__}: {e}")

    await cx.aclose()
    uid = str(info["uid"])
    name = note or info.get("name") or mobile
    db.upsert_account(
        uid=uid, mobile=mobile, name=name,
        avatar=info.get("avatar") or "",
        password_enc=crypto.encrypt(password),
        cookies=cookies,
        student_code=info.get("studentcode") or "",
        school_name=info.get("schoolname") or "",
    )
    db.log_action(user, "xxt_bind", f"{uid} {name}", client_ip(request))
    return ok({
        "token": auth.issue_token(user),
        "user": {"uid": int(uid) if uid.isdigit() else uid,
                 "current_face_id": "", "name": name,
                 "mobile": mobile, "avatar": info.get("avatar") or ""},
    }, "绑定成功")


@app.get("/api/xxt/accounts")
async def api_accounts(user: str = Depends(require_user)):
    if not user:
        return unauthorized()
    accounts = db.list_accounts()
    # 前端期望 [{user:{...}, token:"..."}]
    return ok([{"user": a, "token": auth.issue_token(user)} for a in accounts])


@app.post("/api/xxt/refresh")
async def api_refresh_accounts(request: Request, user: str = Depends(require_user)):
    """重新拉取所有账号的昵称/头像，修复历史数据"""
    if not user:
        return unauthorized()
    fixed = 0
    for acc in db.list_accounts():
        uid = str(acc["uid"])
        row = db.get_account(uid)
        if not row:
            continue
        cx = ChaoxingClient(row["cookies"])
        cx.uid = uid
        try:
            info = await cx.fetch_userinfo()
            new_cookies = cx.dump_cookies()
            if info.get("name"):
                db.upsert_account(
                    uid=uid,
                    mobile=info.get("phone") or row["mobile"],
                    name=info["name"],
                    avatar=info.get("avatar") or "",
                    password_enc=row["password_enc"],
                    cookies=new_cookies,
                    student_code=info.get("studentcode") or "",
                    school_name=info.get("schoolname") or "",
                )
                fixed += 1
        except Exception:
            pass
        finally:
            await cx.aclose()
        await asyncio.sleep(0.5)
    db.log_action(user, "xxt_refresh", f"fixed={fixed}", client_ip(request))
    return ok({"fixed": fixed}, f"已更新 {fixed} 个账号")


@app.delete("/api/xxt/accounts/{uid}")
async def api_unbind(uid: str, request: Request, user: str = Depends(require_user)):
    if not user:
        return unauthorized()
    db.delete_account(uid)
    db.log_action(user, "xxt_unbind", uid, client_ip(request))
    return ok(None, "已解绑")


# ================================================================== 课程
@app.get("/api/courses")
async def api_courses(uid: str = "", user: str = Depends(require_user)):
    """
    uid 指定：返回该账号的课程
    uid 为空：所有账号课程合并（按 class_id 去重）

    每门课都带 owner_count（几个账号拥有），
    前端据此排序和显示「共有」标记。
    """
    if not user:
        return unauthorized()

    counts = db.class_owner_counts()

    if uid:
        rows = db.list_courses(str(uid))
        for r in rows:
            r["owner_count"] = counts.get(r["class_id"], 1)
        return ok(list(rows))

    merged: dict[int, dict] = {}
    for acc in db.list_accounts():
        for co in db.list_courses(str(acc["uid"])):
            merged.setdefault(co["class_id"], co)
    out = list(merged.values())
    for r in out:
        r["owner_count"] = counts.get(r["class_id"], 1)
    return ok(out)


@app.post("/api/courses/sync")
async def api_courses_sync(request: Request, user: str = Depends(require_user)):
    if not user:
        return unauthorized()

    # force=true 时清空旧课程缓存，强制全量重新拉取
    force = False
    try:
        body = await request.json()
        force = bool(body.get("force"))
    except Exception:
        pass

    updated = 0
    errors: list[str] = []
    for acc in db.list_accounts():
        uid = str(acc["uid"])
        if force:
            db.reset_courses(uid)
        row = db.get_account(uid)
        if not row:
            continue
        cx = ChaoxingClient(row["cookies"])
        cx.uid = uid
        pw = crypto.decrypt(row["password_enc"])
        try:
            courses = await cx.fetch_courses()
            if not courses and pw:
                # cookie 失效，用密码重新登录
                await cx.login(row["mobile"], pw)
                db.set_account_cookies(uid, cx.dump_cookies())
                courses = await cx.fetch_courses()
            if courses:
                db.save_courses(uid, courses)
                updated += len(courses)
            else:
                errors.append(f"{acc['name']}: 未取到课程")
        except ChaoxingError as e:
            db.mark_account_bad(uid)
            errors.append(f"{acc['name']}: {e}")
        except Exception as e:
            errors.append(f"{acc['name']}: {e}")
        finally:
            await cx.aclose()
        await asyncio.sleep(0.8)

    db.log_action(user, "courses_sync", f"updated={updated} errors={errors}", client_ip(request))
    if updated == 0 and errors:
        return fail("同步失败：" + "；".join(errors[:3]))
    return ok({"updated": updated, "errors": errors}, "同步成功")


@app.put("/api/courses/selection")
async def api_course_selection(request: Request, user: str = Depends(require_user)):
    """
    body: {class_id, is_selected, uid?, sync_shared?}

    规则（对齐「共有课程」概念）：
      - 若这门课有 ≥2 个账号拥有（共有）→ 勾选时同步所有拥有它的账号
      - 若只有 1 个账号拥有 → 只改这 1 个账号
      - sync_shared=false 可强制只改 uid 指定的账号
    """
    if not user:
        return unauthorized()
    try:
        body = await request.json()
    except Exception:
        return fail("请求格式错误")
    class_id = int(body.get("class_id") or 0)
    sel = bool(body.get("is_selected"))
    uid = str(body.get("uid") or "")
    sync_shared = body.get("sync_shared", True)
    if not class_id:
        return fail("缺少 class_id")

    # 找出拥有这门课的所有账号
    owners = db.class_owners().get(class_id, [])

    if len(owners) >= 2 and sync_shared:
        # 共有课程：全部同步
        for o in owners:
            db.toggle_course(o, class_id, sel)
    elif uid:
        db.toggle_course(uid, class_id, sel)
    else:
        for o in owners:
            db.toggle_course(o, class_id, sel)

    invalidate_activities_cache()

    msg = f"已{'勾选' if sel else '取消'}（同步 {len(owners)} 个账号）" if len(owners) >= 2 else "已保存"
    return ok({"affected": len(owners) if (len(owners) >= 2 and sync_shared) else 1}, msg)


# ================================================================== 签到活动
@app.get("/api/sign/activities")
async def api_activities(refresh: int = 0, user: str = Depends(require_user)):
    """
    返回按课程聚合的活动列表:
    [{course_id, class_id, course_name, has_more, activities:[...]}]

    带 60 秒缓存；refresh=1 强制刷新
    """
    if not user:
        return unauthorized()

    # 命中缓存直接返回（首页秒开）
    if not refresh:
        cached = get_cached_activities(user)
        if cached is not None:
            return ok(cached)

    accounts = db.list_accounts()
    if not accounts:
        return ok([])

    now_ts = int(time.time())

    # ★ 按「被勾选的课程」聚合，而不是按「谁有这门课」★★
    # 只要有任一账号勾选了某门课，它就会出现在首页，
    # 即使其他账号没有这门课（签到时再提示失败）
    picked: dict[tuple[int, int], dict] = {}
    for acc in accounts:
        uid = str(acc["uid"])
        for co in db.selected_courses(uid):
            picked.setdefault((co["course_id"], co["class_id"]), co)

    if not picked:
        return ok([])

    tasks_spec: list[tuple[str, int, int, dict]] = []  # (uid, cid, klid, course_row)
    for (cid, klid), co in picked.items():
        # 优先用「拥有这门课」的账号去查
        owners = [str(a["uid"]) for a in accounts if any(
            c["class_id"] == klid for c in db.list_courses(str(a["uid"]))
        )]
        probe_uid = owners[0] if owners else str(accounts[0]["uid"])
        tasks_spec.append((probe_uid, cid, klid, co))

    # 复用客户端：每个账号一个 AsyncClient
    clients: dict[str, ChaoxingClient] = {}
    for acc in accounts:
        uid = str(acc["uid"])
        row = db.get_account(uid)
        if row:
            cx = ChaoxingClient(row["cookies"])
            cx.uid = uid
            clients[uid] = cx

    # ★ 全并发（最多 16 个同时）★
    sem = asyncio.Semaphore(16)

    async def probe(uid: str, cid: int, klid: int, co: dict):
        cx = clients.get(uid)
        if not cx:
            return (uid, cid, klid, co, [])
        async with sem:
            try:
                acts = await cx.fetch_activities(cid, klid)
            except Exception:
                acts = []
        return (uid, cid, klid, co, acts)

    try:
        results = await asyncio.gather(
            *[probe(*spec) for spec in tasks_spec],
            return_exceptions=True,
        )
    finally:
        for cx in clients.values():
            try:
                await cx.aclose()
            except Exception:
                pass

    # 按 (course_id, class_id) 聚合，合并多账号查到的活动
    groups: dict[tuple[int, int], dict] = {}
    seen_map: dict[tuple[int, int], set] = {}

    for item in results:
        if isinstance(item, Exception):
            continue
        uid, cid, klid, co, acts = item
        # ★ 即使没有活动也保留，让用户看到自己勾了哪些课 ★
        key = (cid, klid)
        if key not in groups:
            groups[key] = {
                "course_id": cid,
                "class_id": klid,
                "course_name": co["name"],
                "course_teacher": co.get("teacher", ""),
                "course_icon": co.get("icon", ""),
                "has_more": False,
                "activities": [],
            }
            seen_map[key] = set()
        for a in acts:
            if a["active_id"] in seen_map[key]:
                continue
            seen_map[key].add(a["active_id"])
            if not a["end_time"]:
                a["end_time"] = now_ts + 3600
            if not a["start_time"]:
                a["start_time"] = now_ts
            groups[key]["activities"].append(a)

    # 排序 + 截断
    for key, g in groups.items():
        g["activities"].sort(key=lambda x: -x["start_time"])
        g["has_more"] = len(g["activities"]) > 20
        g["activities"] = g["activities"][:20]

    out = list(groups.values())
    # 写入缓存（5 分钟）
    _activities_cache[token_key(user)] = (time.time(), out)
    return ok(out)


@app.post("/api/sign/preview")
async def api_sign_preview(request: Request, user: str = Depends(require_user)):
    """
    body: {activity_id, target_uid}
    返回活动要求: {activity_name, course_name, sign_type, if_photo,
                   if_need_location, if_need_face, location_text,
                   location_range, location_latitude, location_longitude}
    """
    if not user:
        return unauthorized()
    try:
        body = await request.json()
    except Exception:
        return fail("请求格式错误")
    active_id = int(body.get("activity_id") or 0)
    target_uid = str(body.get("target_uid") or "")
    if not active_id:
        return fail("缺少 activity_id")

    row = db.get_account(target_uid) if target_uid else None
    if not row:
        accounts = db.list_accounts()
        if not accounts:
            return fail("请先绑定课程账号")
        row = db.get_account(str(accounts[0]["uid"]))
    if not row:
        return fail("请先绑定课程账号")

    cx = ChaoxingClient(row["cookies"])
    cx.uid = row["uid"]
    try:
        info = await cx.activity_detail(active_id)
    except Exception:
        info = {}
    finally:
        await cx.aclose()

    sign_type = int(info.get("otherId") or info.get("sign_type") or 0)
    return ok({
        "activity_id": active_id,
        "activity_name": info.get("name") or info.get("activity_name") or "",
        "course_name": info.get("courseName") or "",
        "end_time": int(info.get("endTime") or 0) or int(time.time()) + 3600,
        "sign_type": sign_type,
        "if_photo": bool(info.get("ifPhoto") or info.get("if_photo") or 0),
        "if_need_location": bool(
            info.get("ifOpenAddress") or info.get("if_need_location") or sign_type == 4
        ),
        "if_need_face": False,
        "if_refresh_ewm": int(info.get("ifRefreshEwm") or 0),
        "location_text": info.get("locationText") or "",
        "location_range": info.get("locationRange") or "",
        "location_latitude": info.get("locationLatitude") or "",
        "location_longitude": info.get("locationLongitude") or "",
        "requires": {
            "photo": bool(info.get("ifPhoto") or 0),
            "face": "no",
            "location": bool(info.get("ifOpenAddress") or sign_type == 4),
            "core_type": "location" if sign_type == 4 else "",
        },
    })


@app.post("/api/sign/check")
async def api_sign_check(request: Request, user: str = Depends(require_user)):
    """body: {activity_id, user_ids:[uid,...]} → {items:[{user_id, signed, message}]}"""
    if not user:
        return unauthorized()
    try:
        body = await request.json()
    except Exception:
        return fail("请求格式错误")
    active_id = int(body.get("activity_id") or 0)
    uids = [str(x) for x in (body.get("user_ids") or [])]
    class_id = int(body.get("class_id") or 0)
    if not active_id:
        return fail("缺少 activity_id")

    items = []
    for uid in uids:
        row = db.get_account(uid)
        if not row:
            items.append({"user_id": uid, "signed": False, "message": "账号不存在"})
            continue
        # 没这门课的账号提前标记
        if class_id and not any(c["class_id"] == class_id for c in db.list_courses(uid)):
            acc_name = row.get("name") or row.get("mobile") or uid
            items.append({"user_id": uid, "signed": False,
                          "message": f"{acc_name} 没有这门课程"})
            continue
        if active_id in db.signed_active_ids(uid, [active_id]):
            items.append({"user_id": uid, "signed": True, "message": "已签到"})
            continue
        cx = ChaoxingClient(row["cookies"])
        cx.uid = uid
        try:
            signed = await cx.is_signed(active_id)
        except Exception:
            signed = False
        finally:
            await cx.aclose()
        items.append({"user_id": uid, "signed": signed,
                      "message": "已签到" if signed else ""})
        await asyncio.sleep(0.4)
    return ok({"items": items})


@app.post("/api/sign/execute")
async def api_sign_execute(request: Request, user: str = Depends(require_user)):
    """
    body: {activity_id, target_uid, sign_type, course_id, class_id,
           if_refresh_ewm, special_params:{sign_code|latitude|longitude|
           description|current_face_id|enc|c}}
    返回 {success, already_signed, message}
    """
    if not user:
        return unauthorized()
    try:
        body = await request.json()
    except Exception:
        return fail("请求格式错误")

    active_id = int(body.get("activity_id") or 0)
    uid = str(body.get("target_uid") or "")
    sign_type = int(body.get("sign_type") or 0)
    course_id = int(body.get("course_id") or 0)
    class_id = int(body.get("class_id") or 0)
    if_refresh = int(body.get("if_refresh_ewm") or 0)
    sp = body.get("special_params") or {}
    sp["if_refresh_ewm"] = if_refresh

    if not active_id or not uid:
        return fail("参数缺失")

    row = db.get_account(uid)
    if not row:
        return fail("账号不存在，请重新绑定")

    # ★ 检查这个账号是否真的拥有这门课 ★
    # 首页按「勾选课程」聚合，可能有些账号并没有这门课
    if class_id:
        owns = any(c["class_id"] == class_id for c in db.list_courses(uid))
        if not owns:
            acc_name = row.get("name") or row.get("mobile") or uid
            msg = f"{acc_name} 没有这门课程，签到失败"
            db.add_record(uid, active_id, course_id, class_id, sign_type,
                          False, msg, "self")
            return ok({"success": False, "already_signed": False, "message": msg})

    # 已签跳过
    if active_id in db.signed_active_ids(uid, [active_id]):
        return ok({"success": True, "already_signed": True, "message": "已签到"})

    cx = ChaoxingClient(row["cookies"])
    cx.uid = uid
    pw = crypto.decrypt(row["password_enc"])

    async def _do_sign() -> dict:
        return await cx.sign(active_id, sign_type, course_id, class_id, sp)

    try:
        result = await _do_sign()
        # 登录态失效 → 重登一次再签
        if not result["success"]:
            low = result["message"].lower()
            if any(k in low for k in ("未登录", "登录", "unauthorized", "401", "过期")):
                if pw:
                    try:
                        await cx.login(row["mobile"], pw)
                        db.set_account_cookies(uid, cx.dump_cookies())
                        result = await _do_sign()
                    except ChaoxingError as e:
                        db.mark_account_bad(uid)
                        result = {"success": False, "already_signed": False,
                                  "message": f"账号登录失效：{e}"}
    except Exception as e:
        result = {"success": False, "already_signed": False, "message": f"签到异常：{e}"}
    finally:
        await cx.aclose()

    db.add_record(uid, active_id, course_id, class_id, sign_type,
                  bool(result.get("success")), result.get("message", ""), "self")
    db.log_action(user, "sign", f"uid={uid} active={active_id} ok={result.get('success')}",
                  client_ip(request))
    invalidate_activities_cache()
    return ok(result)


# ================================================================== 整号分享
@app.post("/api/share/account/create")
async def api_share_create(request: Request, user: str = Depends(require_user)):
    """body: {minutes, uids?(可选，不传=全部账号)}"""
    if not user:
        return unauthorized()
    try:
        body = await request.json()
    except Exception:
        body = {}
    minutes = int(body.get("minutes") or 30)
    minutes = max(5, min(minutes, 24 * 60))

    uids = body.get("uids")
    if not uids:
        uids = [str(a["uid"]) for a in db.list_accounts()]
    if not uids:
        return fail("还没有绑定任何课程账号")

    token = secrets.token_urlsafe(24)
    info = db.create_share(token, user, [str(u) for u in uids], "整号分享", minutes)
    db.log_action(user, "share_create", f"token={token[:8]}… uids={len(uids)}",
                  client_ip(request))
    return ok(info)


@app.get("/api/share/info")
async def api_share_info(token: str = ""):
    sh = db.get_share(token)
    if not sh:
        return fail("分享链接无效或已过期")
    if sh["disabled"]:
        return fail("该分享已被停用")
    if sh["expires_at"] < int(time.time()):
        return fail("分享链接无效或已过期")
    owner = db.get_account(sh["owner_uid"]) if sh["owner_uid"] else None
    return ok({
        "token": token,
        "owner_name": (owner or {}).get("name") or "好友",
        "expires_at": sh["expires_at"],
        "account_count": len(sh["uids"]),
    })


@app.get("/api/share/account/activities")
async def api_share_activities(token: str = ""):
    """分享落地页：返回被分享账号的课程与活动"""
    sh = db.get_share(token)
    if not sh or sh["expires_at"] < int(time.time()) or sh["disabled"]:
        return fail("分享链接无效或已过期")

    groups: dict[tuple[int, int], dict] = {}
    courses_meta: dict[tuple[int, int], dict] = {}
    for uid in sh["uids"]:
        for co in db.selected_courses(uid):
            courses_meta.setdefault((co["course_id"], co["class_id"]), co)

    now_ts = int(time.time())
    for (cid, klid), co in list(courses_meta.items())[:40]:
        for uid in sh["uids"]:
            row = db.get_account(uid)
            if not row:
                continue
            cx = ChaoxingClient(row["cookies"])
            cx.uid = uid
            try:
                acts = await cx.fetch_activities(cid, klid)
            except Exception:
                acts = []
            finally:
                await cx.aclose()
            if acts:
                key = (cid, klid)
                groups.setdefault(key, {
                    "course_id": cid, "class_id": klid, "course_name": co["name"],
                    "course_teacher": co.get("teacher", ""),
                    "course_icon": co.get("icon", ""),
                    "has_more": False, "activities": [],
                })
                seen = {a["active_id"] for a in groups[key]["activities"]}
                for a in acts:
                    if a["active_id"] in seen:
                        continue
                    a["end_time"] = a["end_time"] or now_ts + 3600
                    a["start_time"] = a["start_time"] or now_ts
                    # ★ 分享页只返回「进行中 且 未签到」的活动（对齐原版）★
                    if a["end_time"] <= now_ts:
                        continue
                    if a.get("record_source_name"):
                        continue
                    seen.add(a["active_id"])
                    groups[key]["activities"].append(a)
                break
            await asyncio.sleep(0.4)

    owner = db.get_account(sh["owner_uid"]) if sh["owner_uid"] else None
    return ok({
        "target_name": (owner or {}).get("name") or "好友",
        "courses": list(groups.values()),
    })


@app.get("/api/share/account/preview")
async def api_share_preview(token: str = "", activity_id: int = 0):
    sh = db.get_share(token)
    if not sh or sh["expires_at"] < int(time.time()) or sh["disabled"]:
        return fail("分享链接无效或已过期")
    uid = sh["uids"][0] if sh["uids"] else ""
    row = db.get_account(uid)
    if not row:
        return fail("账号不存在")
    cx = ChaoxingClient(row["cookies"])
    cx.uid = uid
    try:
        info = await cx.activity_detail(activity_id)
    except Exception:
        info = {}
    finally:
        await cx.aclose()
    sign_type = int(info.get("otherId") or info.get("sign_type") or 0)
    return ok({
        "activity_id": activity_id,
        "activity_name": info.get("name") or "",
        "sign_type": sign_type,
        "if_photo": bool(info.get("ifPhoto") or 0),
        "if_need_location": bool(info.get("ifOpenAddress") or sign_type == 4),
        "if_need_face": False,
        "if_refresh_ewm": int(info.get("ifRefreshEwm") or 0),
        "location_text": info.get("locationText") or "",
        "location_range": info.get("locationRange") or "",
        "location_latitude": info.get("locationLatitude") or "",
        "location_longitude": info.get("locationLongitude") or "",
        "target_name": row["name"],
        "account_status": {"has_face_bound": bool(row["current_face_id"])},
        "signed": False,
        "message": "",
        "requires": {
            "photo": bool(info.get("ifPhoto") or 0),
            "face": "no",
            "location": bool(info.get("ifOpenAddress") or sign_type == 4),
            "core_type": "",
        },
    })


@app.post("/api/share/account/sign")
async def api_share_sign(request: Request):
    """分享链接签到：不带鉴权，靠 token"""
    try:
        body = await request.json()
    except Exception:
        return fail("请求格式错误")
    token = str(body.get("token") or "")
    sh = db.get_share(token)
    if not sh or sh["expires_at"] < int(time.time()) or sh["disabled"]:
        return fail("分享链接无效或已过期")

    active_id = int(body.get("activity_id") or 0)
    course_id = int(body.get("course_id") or 0)
    class_id = int(body.get("class_id") or 0)
    sign_type = int(body.get("sign_type") or 0)
    if_refresh = int(body.get("if_refresh_ewm") or 0)
    sp = body.get("special_params") or {}
    sp["if_refresh_ewm"] = if_refresh
    if not active_id:
        return fail("缺少 activity_id")

    results = []
    for uid in sh["uids"]:
        row = db.get_account(uid)
        if not row:
            results.append({"uid": uid, "success": False, "message": "账号不存在"})
            continue
        cx = ChaoxingClient(row["cookies"])
        cx.uid = uid
        try:
            r = await cx.sign(active_id, sign_type, course_id, class_id, sp)
        except Exception as e:
            r = {"success": False, "already_signed": False, "message": f"异常：{e}"}
        finally:
            await cx.aclose()
        db.add_record(uid, active_id, course_id, class_id, sign_type,
                      bool(r.get("success")), r.get("message", ""), "share", token[:8])
        results.append({"uid": uid, **r})
        await asyncio.sleep(1.2)

    db.touch_share(token)
    any_ok = any(r.get("success") for r in results)
    return ok({
        "success": any_ok,
        "already_signed": False,
        "message": results[0]["message"] if results else "",
        "items": results,
    })


# ================================================================== 常用位置
@app.get("/api/locations")
async def api_locations(user: str = Depends(require_user)):
    if not user:
        return unauthorized()
    return ok(db.list_locations())


@app.post("/api/locations")
async def api_location_add(request: Request, user: str = Depends(require_user)):
    if not user:
        return unauthorized()
    try:
        body = await request.json()
    except Exception:
        return fail("请求格式错误")
    name = str(body.get("name") or "").strip()
    lat = str(body.get("latitude") or "").strip()
    lng = str(body.get("longitude") or "").strip()
    if not name or not lat or not lng:
        return fail("请填写位置名称和坐标")
    lid = db.add_location(name, lat, lng)
    return ok({"id": lid}, "已保存")


@app.delete("/api/locations/{lid}")
async def api_location_del(lid: int, user: str = Depends(require_user)):
    if not user:
        return unauthorized()
    db.delete_location(lid)
    return ok(None, "已删除")


# ================================================================== 日志
@app.get("/api/logs")
async def api_logs(user: str = Depends(require_user), limit: int = 200):
    if not user:
        return unauthorized()
    records = db.recent_records(min(limit, 500))
    logs = db.recent_logs(min(limit, 500))
    return ok({"records": records, "logs": logs})


@app.get("/api/admin/logs")
async def api_admin_logs(user: str = Depends(require_user), limit: int = 200):
    if not user:
        return unauthorized()
    return ok(db.recent_logs(min(limit, 500)))


# ================================================================== 健康检查
@app.get("/api/health")
async def api_health():
    return ok({"service": "chaoxing-sign", "time": int(time.time())})


# ================================================================== 静态资源（放最后）
APP_DIR = PUBLIC_DIR

if os.path.isdir(APP_DIR):
    app.mount("/assets", StaticFiles(directory=os.path.join(APP_DIR, "assets")), name="assets")

    @app.get("/")
    async def index():
        return FileResponse(os.path.join(APP_DIR, "index.html"))

    @app.get("/download/{filename}")
    async def download(filename: str):
        safe = os.path.basename(filename)
        path = os.path.join(APP_DIR, safe)
        if os.path.isfile(path):
            return FileResponse(path, filename=safe)
        return JSONResponse(status_code=404, content=fail("not found"))

    @app.get("/favicon.png")
    async def favicon():
        p = os.path.join(PUBLIC_DIR, "favicon.png")
        if os.path.exists(p):
            return FileResponse(p)
        return JSONResponse(status_code=404, content=fail("not found"))
