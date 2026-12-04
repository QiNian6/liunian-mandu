"""SQLite 存储层：账号 / 课程 / 活动 / 签到记录 / 日志 / 分享 / 位置"""
from __future__ import annotations

import json
import os
import sqlite3
import time
from contextlib import contextmanager

DB_PATH = os.environ.get("DB_PATH", "data/app.db")

SCHEMA = """
PRAGMA journal_mode=WAL;

-- 学习通账号（共享池）
CREATE TABLE IF NOT EXISTS xxt_account (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    uid           TEXT    NOT NULL UNIQUE,
    mobile        TEXT    NOT NULL,
    name          TEXT    NOT NULL DEFAULT '',
    avatar        TEXT    NOT NULL DEFAULT '',
    password_enc  TEXT    NOT NULL DEFAULT '',
    cookies       TEXT    NOT NULL DEFAULT '',
    current_face_id TEXT  NOT NULL DEFAULT '',
    student_code  TEXT    NOT NULL DEFAULT '',  -- 学号
    school_name   TEXT    NOT NULL DEFAULT '',  -- 学校
    status        INTEGER NOT NULL DEFAULT 1,   -- 1 正常 0 凭据失效
    created_at    INTEGER NOT NULL,
    updated_at    INTEGER NOT NULL
);

-- 课程（按账号维度保存勾选）
CREATE TABLE IF NOT EXISTS course (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_uid     TEXT    NOT NULL,
    course_id     INTEGER NOT NULL,
    class_id      INTEGER NOT NULL,
    name          TEXT    NOT NULL DEFAULT '',
    teacher       TEXT    NOT NULL DEFAULT '',
    icon          TEXT    NOT NULL DEFAULT '',
    is_selected   INTEGER NOT NULL DEFAULT 1,
    synced_at     INTEGER NOT NULL,
    UNIQUE(owner_uid, course_id, class_id)
);
CREATE INDEX IF NOT EXISTS idx_course_owner ON course(owner_uid);

-- 常用位置
CREATE TABLE IF NOT EXISTS location (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT    NOT NULL,
    latitude   TEXT    NOT NULL,
    longitude  TEXT    NOT NULL,
    created_at INTEGER NOT NULL
);

-- 签到记录
CREATE TABLE IF NOT EXISTS sign_record (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    uid         TEXT    NOT NULL,
    active_id   INTEGER NOT NULL,
    course_id   INTEGER NOT NULL DEFAULT 0,
    class_id    INTEGER NOT NULL DEFAULT 0,
    sign_type   INTEGER NOT NULL DEFAULT 0,
    success     INTEGER NOT NULL DEFAULT 0,
    message     TEXT    NOT NULL DEFAULT '',
    source      TEXT    NOT NULL DEFAULT 'self',   -- self / share
    source_note TEXT    NOT NULL DEFAULT '',
    created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_record_time ON sign_record(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_record_active ON sign_record(uid, active_id);

-- 整号分享
CREATE TABLE IF NOT EXISTS share (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    token        TEXT    NOT NULL UNIQUE,
    owner_uid    TEXT    NOT NULL,
    uids         TEXT    NOT NULL,      -- JSON 数组，被分享出去的学习通 uid 列表
    note         TEXT    NOT NULL DEFAULT '',
    expires_at   INTEGER NOT NULL,
    used_count   INTEGER NOT NULL DEFAULT 0,
    disabled     INTEGER NOT NULL DEFAULT 0,
    created_at   INTEGER NOT NULL
);

-- 操作日志
CREATE TABLE IF NOT EXISTS action_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    who        TEXT    NOT NULL DEFAULT '',
    action     TEXT    NOT NULL DEFAULT '',
    detail     TEXT    NOT NULL DEFAULT '',
    ip         TEXT    NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_action_time ON action_log(created_at DESC);
"""


@contextmanager
def conn():
    os.makedirs(os.path.dirname(DB_PATH) or ".", exist_ok=True)
    c = sqlite3.connect(DB_PATH, timeout=15)
    c.row_factory = sqlite3.Row
    try:
        yield c
        c.commit()
    finally:
        c.close()


def init_db() -> None:
    os.makedirs(os.path.dirname(DB_PATH) or ".", exist_ok=True)
    with conn() as c:
        c.executescript(SCHEMA)
        # 轻量迁移：给老库补列
        cols = {r[1] for r in c.execute("PRAGMA table_info(xxt_account)")}
        if "student_code" not in cols:
            c.execute("ALTER TABLE xxt_account ADD COLUMN student_code TEXT NOT NULL DEFAULT ''")
        if "school_name" not in cols:
            c.execute("ALTER TABLE xxt_account ADD COLUMN school_name TEXT NOT NULL DEFAULT ''")


def now() -> int:
    return int(time.time())


# ------------------------------------------------------------------ 账号
def upsert_account(uid: str, mobile: str, name: str, avatar: str,
                   password_enc: str, cookies: str,
                   student_code: str = "", school_name: str = "") -> None:
    t = now()
    with conn() as c:
        row = c.execute("SELECT id FROM xxt_account WHERE uid=?", (uid,)).fetchone()
        if row:
            c.execute(
                """UPDATE xxt_account SET mobile=?, name=?, avatar=?, password_enc=?,
                   cookies=?, student_code=COALESCE(NULLIF(?,''),student_code),
                   school_name=COALESCE(NULLIF(?,''),school_name),
                   status=1, updated_at=? WHERE uid=?""",
                (mobile, name, avatar, password_enc, cookies,
                 student_code, school_name, t, uid),
            )
        else:
            c.execute(
                """INSERT INTO xxt_account(uid,mobile,name,avatar,password_enc,cookies,
                   current_face_id,student_code,school_name,status,created_at,updated_at)
                   VALUES(?,?,?,?,?,?, '',?,?,1,?,?)""",
                (uid, mobile, name, avatar, password_enc, cookies,
                 student_code, school_name, t, t),
            )


def list_accounts() -> list[dict]:
    with conn() as c:
        rows = c.execute(
            "SELECT * FROM xxt_account WHERE status=1 ORDER BY id"
        ).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d.pop("password_enc", None)
        d.pop("cookies", None)
        nm = d["name"] or ""
        mob = d["mobile"] or ""
        # 名字等于手机号（或纯数字/空）时，视为未取到真实昵称
        if not nm or nm == mob or nm.isdigit():
            nm = _mask(mob) if mob else "未命名"
        out.append({
            "uid": int(d["uid"]) if str(d["uid"]).isdigit() else d["uid"],
            "name": nm,
            "mobile": _mask(d["mobile"]),
            "avatar": d["avatar"] or "",
            "studentcode": d.get("student_code", "") if isinstance(d, dict) else "",
            "school": d.get("school_name", "") if isinstance(d, dict) else "",
            "currentFaceId": d["current_face_id"],
            "current_face_id": d["current_face_id"],
            "status": d["status"],
        })
    return out


def get_account(uid: str) -> dict | None:
    with conn() as c:
        r = c.execute("SELECT * FROM xxt_account WHERE uid=?", (uid,)).fetchone()
    return dict(r) if r else None


def set_account_cookies(uid: str, cookies: str) -> None:
    with conn() as c:
        c.execute(
            "UPDATE xxt_account SET cookies=?, status=1, updated_at=? WHERE uid=?",
            (cookies, now(), uid),
        )


def mark_account_bad(uid: str) -> None:
    with conn() as c:
        c.execute("UPDATE xxt_account SET status=0 WHERE uid=?", (uid,))


def delete_account(uid: str) -> None:
    with conn() as c:
        c.execute("DELETE FROM xxt_account WHERE uid=?", (uid,))
        c.execute("DELETE FROM course WHERE owner_uid=?", (uid,))

def _mask(mobile: str) -> str:
    if not mobile or len(mobile) < 7:
        return mobile or ""
    return mobile[:3] + "****" + mobile[-4:]


# ------------------------------------------------------------------ 课程
def save_courses(owner_uid: str, courses: list[dict]) -> None:
    t = now()
    with conn() as c:
        old = {
            (r["course_id"], r["class_id"]): r["is_selected"]
            for r in c.execute(
                "SELECT course_id,class_id,is_selected FROM course WHERE owner_uid=?",
                (owner_uid,),
            ).fetchall()
        }
        for co in courses:
            key = (co["course_id"], co["class_id"])
            sel = old.get(key, 0)   # 新课程默认不勾选，由用户手动选
            c.execute(
                """INSERT INTO course(owner_uid,course_id,class_id,name,teacher,icon,
                   is_selected,synced_at) VALUES(?,?,?,?,?,?,?,?)
                   ON CONFLICT(owner_uid,course_id,class_id) DO UPDATE SET
                   name=excluded.name,
                   teacher=CASE WHEN excluded.teacher != '' THEN excluded.teacher ELSE course.teacher END,
                   icon=CASE WHEN excluded.icon != '' THEN excluded.icon ELSE course.icon END,
                   synced_at=excluded.synced_at""",
                (owner_uid, co["course_id"], co["class_id"], co["name"],
                 co.get("teacher", ""), co.get("icon", ""), sel, t),
            )


def list_courses(owner_uid: str) -> list[dict]:
    with conn() as c:
        rows = c.execute(
            "SELECT * FROM course WHERE owner_uid=? ORDER BY id", (owner_uid,)
        ).fetchall()
    return [
        {
            "course_id": r["course_id"],
            "class_id": r["class_id"],
            "name": r["name"],
            "teacher": r["teacher"],
            "icon": r["icon"],
            "is_selected": bool(r["is_selected"]),
        }
        for r in rows
    ]


def class_owner_counts() -> dict[int, int]:
    """统计每个 class_id 被几个账号拥有（用于「共有」标记和排序）"""
    with conn() as c:
        rows = c.execute(
            "SELECT class_id, COUNT(DISTINCT owner_uid) AS n FROM course GROUP BY class_id"
        ).fetchall()
    return {r["class_id"]: r["n"] for r in rows}


def class_owners() -> dict[int, list[str]]:
    """每个 class_id 被哪些账号拥有"""
    with conn() as c:
        rows = c.execute(
            "SELECT class_id, owner_uid, name FROM course ORDER BY class_id"
        ).fetchall()
    out: dict[int, list[str]] = {}
    for r in rows:
        out.setdefault(r["class_id"], []).append(r["owner_uid"])
    return out


def selected_courses(owner_uid: str) -> list[dict]:
    return [x for x in list_courses(owner_uid) if x["is_selected"]]


def reset_courses(owner_uid: str) -> int:
    """删除某账号的全部课程缓存，用于强制重新同步"""
    with conn() as c:
        cur = c.execute("DELETE FROM course WHERE owner_uid=?", (owner_uid,))
        return cur.rowcount or 0


def toggle_course(owner_uid: str, class_id: int, is_selected: bool) -> None:
    with conn() as c:
        c.execute(
            "UPDATE course SET is_selected=? WHERE owner_uid=? AND class_id=?",
            (1 if is_selected else 0, owner_uid, class_id),
        )


# ------------------------------------------------------------------ 位置
def list_locations() -> list[dict]:
    with conn() as c:
        rows = c.execute("SELECT * FROM location ORDER BY id DESC").fetchall()
    return [
        {"id": r["id"], "name": r["name"],
         "latitude": r["latitude"], "longitude": r["longitude"]}
        for r in rows
    ]


def add_location(name: str, lat: str, lng: str) -> int:
    with conn() as c:
        cur = c.execute(
            "INSERT INTO location(name,latitude,longitude,created_at) VALUES(?,?,?,?)",
            (name, lat, lng, now()),
        )
        return cur.lastrowid or 0


def delete_location(lid: int) -> None:
    with conn() as c:
        c.execute("DELETE FROM location WHERE id=?", (lid,))


# ------------------------------------------------------------------ 签到记录
def add_record(uid: str, active_id: int, course_id: int, class_id: int,
               sign_type: int, success: bool, message: str,
               source: str = "self", source_note: str = "") -> None:
    with conn() as c:
        c.execute(
            """INSERT INTO sign_record(uid,active_id,course_id,class_id,sign_type,
               success,message,source,source_note,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)""",
            (uid, active_id, course_id, class_id, sign_type,
             1 if success else 0, message, source, source_note, now()),
        )


def recent_records(limit: int = 200) -> list[dict]:
    with conn() as c:
        rows = c.execute(
            "SELECT * FROM sign_record ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
    return [
        {
            "id": r["id"], "uid": r["uid"], "active_id": r["active_id"],
            "sign_type": r["sign_type"], "success": bool(r["success"]),
            "message": r["message"], "source": r["source"],
            "created_at": r["created_at"],
        }
        for r in rows
    ]


def signed_active_ids(uid: str, active_ids: list[int]) -> set[int]:
    if not active_ids:
        return set()
    ph = ",".join("?" * len(active_ids))
    with conn() as c:
        rows = c.execute(
            f"SELECT DISTINCT active_id FROM sign_record "
            f"WHERE uid=? AND success=1 AND active_id IN ({ph})",
            [uid, *active_ids],
        ).fetchall()
    return {r["active_id"] for r in rows}


# ------------------------------------------------------------------ 分享
def create_share(token: str, owner_uid: str, uids: list[str],
                 note: str, minutes: int) -> dict:
    t = now()
    exp = t + minutes * 60
    with conn() as c:
        c.execute(
            """INSERT INTO share(token,owner_uid,uids,note,expires_at,used_count,
               disabled,created_at) VALUES(?,?,?,?,?,0,0,?)""",
            (token, owner_uid, json.dumps(uids, ensure_ascii=False), note, exp, t),
        )
    return {"token": token, "expires_at": exp, "expires_in": minutes * 60}


def get_share(token: str) -> dict | None:
    with conn() as c:
        r = c.execute("SELECT * FROM share WHERE token=?", (token,)).fetchone()
    if not r:
        return None
    d = dict(r)
    try:
        d["uids"] = json.loads(d["uids"])
    except Exception:
        d["uids"] = []
    return d


def touch_share(token: str) -> None:
    with conn() as c:
        c.execute("UPDATE share SET used_count=used_count+1 WHERE token=?", (token,))


# ------------------------------------------------------------------ 日志
def log_action(who: str, action: str, detail: str = "", ip: str = "") -> None:
    with conn() as c:
        c.execute(
            "INSERT INTO action_log(who,action,detail,ip,created_at) VALUES(?,?,?,?,?)",
            (who, action, detail, ip, now()),
        )


def recent_logs(limit: int = 200) -> list[dict]:
    with conn() as c:
        rows = c.execute(
            "SELECT * FROM action_log ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
    return [dict(r) for r in rows]
