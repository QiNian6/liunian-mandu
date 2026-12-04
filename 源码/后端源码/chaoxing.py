"""
学习通（超星）接口封装层
--------------------------------
只依赖 httpx + pycryptodome，全部为 async。
接口路径来自前端抓包 + 学习通公开接口，若某天失效优先看这里。
"""
from __future__ import annotations

import base64
import hashlib
import json
import re
import time
from typing import Any

import httpx
from Crypto.Cipher import AES
from Crypto.Util.Padding import pad

UA = (
    "Mozilla/5.0 (Linux; Android 12; MI 11) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
)

PASSPORT = "https://passport2.chaoxing.com"
MOBILE = "https://mobilelearn.chaoxing.com"
MOOC1 = "https://mooc1-api.chaoxing.com"

# 学习通登录密码使用的 AES key（前端硬编码）
LOGIN_AES_KEY = b"u2oh6Vu^HWe4_AES"


class ChaoxingError(Exception):
    """学习通业务错误，message 直接给用户看"""


def aes_encrypt(text: str, key: bytes = LOGIN_AES_KEY) -> str:
    """学习通登录密码加密：AES-128-CBC, key 即 IV"""
    cipher = AES.new(key, AES.MODE_CBC, key)
    raw = pad(text.encode("utf-8"), AES.block_size)
    return base64.b64encode(cipher.encrypt(raw)).decode()


def md5(text: str) -> str:
    return hashlib.md5(text.encode("utf-8")).hexdigest()


class ChaoxingClient:
    """一个实例 = 一个学习通账号的会话"""

    def __init__(self, cookies: str = "", timeout: float = 20.0):
        self.client = httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=False,
            max_redirects=3,
            headers={
                "User-Agent": UA,
                "Accept": "application/json, text/plain, */*",
                "Accept-Language": "zh-CN,zh;q=0.9",
            },
        )
        self.uid: str | None = None
        self.name: str = ""
        self.mobile: str = ""
        self.avatar: str = ""
        if cookies:
            self.load_cookies(cookies)

    # ---------------------------------------------------------------- cookie
    def load_cookies(self, cookie_str: str) -> None:
        for part in cookie_str.split(";"):
            part = part.strip()
            if not part or "=" not in part:
                continue
            k, _, v = part.partition("=")
            self.client.cookies.set(k.strip(), v.strip())

    def dump_cookies(self) -> str:
        return "; ".join(f"{c.name}={c.value}" for c in self.client.cookies.jar)

    async def aclose(self) -> None:
        await self.client.aclose()

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        await self.aclose()

    # ---------------------------------------------------------------- 登录
    async def login(self, mobile: str, password: str) -> dict:
        """
        手机号 + 明文密码登录，成功后 self.uid / name / mobile / avatar 就绪。
        失败抛 ChaoxingError，message 可直接展示。
        """
        self.mobile = mobile
        enc_pwd = aes_encrypt(password)

        # 第一步：passport 登录
        resp = await self.client.post(
            f"{PASSPORT}/fanyalogin",
            data={
                "fid": "-1",
                "uname": mobile,
                "password": enc_pwd,
                "refer": "https://i.chaoxing.com",
                "t": "true",
                "forbidotherlogin": "0",
                "validate": "",
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        try:
            j = resp.json()
        except Exception:
            raise ChaoxingError("学习通登录接口返回异常，请稍后重试")

        if not j.get("status"):
            msg = j.get("msg2") or j.get("mes") or j.get("message") or "账号或密码错误"
            raise ChaoxingError(str(msg))

        # 第二步：从 cookie / body 里拿 _uid
        uid = self._extract_uid(resp)

        # 第三步：拿用户信息（同时补齐 uid）
        info: dict = {}
        if j.get("_uid"):
            info["uid"] = j["_uid"]
        if j.get("name"):
            info["name"] = j["name"]
        if not info.get("uid"):
            try:
                info = {**await self.fetch_userinfo(), **info}
            except Exception:
                pass

        uid = uid or info.get("uid")
        if not uid:
            raise ChaoxingError(
                "登录成功但没拿到账号ID，可能是学习通改了接口，"
                "请把你的学习通版本号告诉管理员"
            )

        self.uid = str(uid)
        self.name = info.get("name") or info.get("nick") or mobile
        self.avatar = info.get("avatar") or ""
        self.mobile = info.get("phone") or mobile

        return self.to_user()

    def _extract_uid(self, resp: httpx.Response) -> str | None:
        # set-cookie 里的 _uid
        for c in resp.cookies.jar:
            if c.name == "_uid" and c.value:
                return c.value
        # 内容里的 _uid
        m = re.search(r"_uid[=:\"'\s]+(\d+)", resp.text or "")
        if m:
            return m.group(1)
        return None

    async def fetch_userinfo(self) -> dict:
        """获取用户信息（昵称 / 头像 / 学号 / 学校），失败返回空 dict"""
        try:
            resp = await self.client.get(
                "https://sso.chaoxing.com/apis/login/userLogin4Uname.do"
            )
            j = resp.json()
        except Exception:
            return {}

        msg = j.get("msg") or {}
        if not msg:
            return {}

        # 头像 URL 可能是 http，转 https 避免混合内容
        pic = msg.get("pic") or ""
        if pic.startswith("http://"):
            pic = "https://" + pic[7:]

        return {
            "uid": msg.get("uid") or msg.get("puid"),
            "name": msg.get("name") or msg.get("nick") or "",
            "avatar": pic,
            "phone": msg.get("phone") or "",
            "studentcode": msg.get("uname") or "",
            "schoolname": msg.get("schoolname") or "",
        }

    def to_user(self) -> dict:
        return {
            "uid": int(self.uid) if str(self.uid).isdigit() else self.uid,
            "name": self.name or self.mobile,
            "mobile": self.mobile,
            "avatar": self.avatar,
        }

    # ---------------------------------------------------------------- 课程
    async def fetch_courses(self) -> list[dict]:
        """
        拉取当前账号的课程列表（mooc1-api 接口）。
        返回 [{course_id, class_id, name, teacher, icon}]
        """
        resp = await self.client.get(
            f"{MOOC1}/mycourse/backclazzdata",
            params={"rss": "1", "view": "json"},
        )
        try:
            j = resp.json()
        except Exception:
            raise ChaoxingError("获取课程失败：学习通返回异常，请重新绑定账号")

        if j.get("result") != 1:
            msg = j.get("msg") or j.get("errorMsg") or "请重新登录"
            raise ChaoxingError(f"获取课程失败：{msg}")

        courses: dict[str, dict] = {}
        for item in (j.get("channelList") or []):
            content = item.get("content") or {}
            if content.get("cataName") and content.get("cataName") != "课程":
                pass
            course_obj = content.get("course") or {}
            data_list = course_obj.get("data") or []
            if not data_list:
                continue
            d = data_list[0]
            cid = d.get("courseId") or d.get("id")
            # classId 在 content.id 里，不在 data[0]
            klid = d.get("classId") or content.get("id")
            if not cid or not klid:
                continue
            key = f"{cid}-{klid}"
            if key in courses:
                continue
            courses[key] = {
                "course_id": int(cid),
                "class_id": int(klid),
                "name": d.get("name") or content.get("name") or "未命名课程",
                "teacher": d.get("teacherfactor") or "",
                "icon": d.get("imageurl") or "",
            }
        return list(courses.values())

    # ---------------------------------------------------------------- 签到活动
    async def fetch_activities(self, course_id: int, class_id: int) -> list[dict]:
        """
        拉某门课的签到活动列表。
        接口: mobilelearn.chaoxing.com/v2/apis/active/student/activelist
        """
        resp = await self.client.get(
            f"{MOBILE}/v2/apis/active/student/activelist",
            params={
                "fid": "0",
                "courseId": course_id,
                "classId": class_id,
                "_": int(time.time() * 1000),
            },
        )
        try:
            j = resp.json()
        except Exception:
            raise ChaoxingError("获取签到活动失败：学习通返回异常，请求可能过于频繁")

        data = j.get("data")
        if data is None:
            raise ChaoxingError("获取签到活动失败：请求过于频繁，请稍后再试")

        out = []
        now_ms = int(time.time() * 1000)
        for a in (data.get("activeList") or []):
            other = a.get("otherId")
            if other is None:
                continue
            try:
                other = int(other)
            except Exception:
                continue
            # 只保留签到类活动 otherId 0-5
            if other < 0 or other > 5:
                continue

            start_ms = int(a.get("startTime") or 0)
            end_ms = int(a.get("endTime") or 0)
            if not end_ms:
                # 学习通默认签到有效期 2 小时
                end_ms = start_ms + 2 * 3600 * 1000

            out.append({
                "active_id": int(a.get("id")),
                "activity_name": a.get("nameOne") or a.get("name") or "签到",
                "sign_type": other,
                "if_photo": 1 if a.get("ifPhoto") or a.get("ifphoto") else 0,
                "if_refresh_ewm": int(a.get("ifRefreshEwm") or 0),
                "start_time": start_ms // 1000,
                "end_time": end_ms // 1000,
                "status": int(a.get("status") or 0),
                "record_source_name": a.get("recordSourceName") or "",
            })
        return out

    async def activity_detail(self, active_id: int) -> dict:
        """拉活动详情，用于 preview：签名类型/位置要求等"""
        resp = await self.client.get(
            f"{MOBILE}/v2/apis/active/getPPTActiveInfo",
            params={"activeId": active_id},
        )
        try:
            return resp.json().get("data") or {}
        except Exception:
            return {}

    # ---------------------------------------------------------------- 签到活动

    # ---------------------------------------------------------------- 签到
    async def get_sign_params(self, active_id: int) -> dict:
        """拿到签到所需的 enc 等参数"""
        resp = await self.client.post(
            f"{MOBILE}/activity/signInGetEnc",
            params={"activePrimaryId": active_id},
        )
        try:
            j = resp.json()
        except Exception:
            return {}
        design = j.get("data") or j
        params: dict[str, Any] = {}
        if design.get("enc"):
            params["enc"] = design["enc"]
        if design.get("c"):
            params["c"] = design["c"]
        return params

    async def is_signed(self, active_id: int) -> bool:
        """查该账号是否已签"""
        try:
            resp = await self.client.get(
                f"{MOBILE}/activity/api/getSignStatus",
                params={"activeId": active_id, "uid": self.uid},
            )
            j = resp.json()
            return bool((j.get("data") or {}).get("signed"))
        except Exception:
            return False

    async def sign(self, active_id: int, sign_type: int,
                   course_id: int, class_id: int,
                   special_params: dict | None = None) -> dict:
        """
        执行签到。返回 {success, already_signed, message}
        sign_type: 0 普通/拍照 / 2 二维码 / 3 手势 / 4 位置 / 5 签到码
        """
        sp = special_params or {}
        name = sp.get("name") or self.name or self.mobile or ""
        url = f"{MOBILE}/pptSign/stuSignajax"

        params: dict[str, Any] = {
            "activeId": active_id,
            "uid": self.uid,
            "clientip": "",
            "appType": "15",
            "fid": sp.get("fid", "0"),
            "name": name,
        }

        if sign_type == 4:
            # 位置签到
            params.update({
                "address": sp.get("description") or "当前位置",
                "latitude": sp.get("latitude", "-1"),
                "longitude": sp.get("longitude", "-1"),
                "ifTiJiao": "1",
            })
        elif sign_type == 2:
            # 二维码签到
            params.update({
                "enc": sp.get("enc", ""),
                "latitude": "-1",
                "longitude": "-1",
            })
        elif sign_type in (3, 5):
            # 手势 / 签到码
            code = sp.get("sign_code", "")
            params.update({
                "signCode": code,
                "latitude": "-1",
                "longitude": "-1",
            })
        else:
            # 普通签到
            params.update({"latitude": "-1", "longitude": "-1"})

        try:
            resp = await self.client.get(url, params=params)
        except Exception as e:
            return {"success": False, "already_signed": False,
                    "message": f"网络异常：{e}"}

        raw = (resp.text or "").strip()
        lowered = raw.lower()

        if lowered.startswith("success") or raw == "success":
            return {"success": True, "already_signed": False, "message": "签到成功"}
        if "已签到" in raw or "already" in lowered or "重复" in raw:
            return {"success": True, "already_signed": True, "message": "已签到"}

        return {"success": False, "already_signed": False,
                "message": raw[:120] or "签到失败"}

    @staticmethod
    def _extract_msg(raw: str) -> str:
        try:
            j = json.loads(raw)
            return j.get("msg") or j.get("message") or j.get("errorMsg") or ""
        except Exception:
            pass
        m = re.search(r'"msg"\s*:\s*"([^"]+)"', raw)
        if m:
            return m.group(1)
        m = re.search(r">(签到[^<]{0,40})<", raw)
        return m.group(1) if m else ""
