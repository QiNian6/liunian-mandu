"""口令认证：一个共享口令换 JWT，前端只认 Authorization: Bearer <token>"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time

SECRET = os.environ.get("SECRET_KEY", "change-me-please")
PASSPHRASE = os.environ.get("SHARED_PASSPHRASE", "wo men 666")
TOKEN_TTL = int(os.environ.get("TOKEN_TTL_SECONDS", str(30 * 24 * 3600)))  # 30 天


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _sign(payload: str) -> str:
    return _b64(hmac.new(SECRET.encode(), payload.encode(), hashlib.sha256).digest())


def issue_token(username: str) -> str:
    body = _b64(json.dumps({
        "sub": username,
        "exp": int(time.time()) + TOKEN_TTL,
        "iat": int(time.time()),
    }, ensure_ascii=False).encode())
    return f"{body}.{_sign(body)}"


def verify_token(token: str) -> str | None:
    """校验通过返回用户名，否则 None"""
    if not token or "." not in token:
        return None
    body, sig = token.rsplit(".", 1)
    if not hmac.compare_digest(_sign(body), sig):
        return None
    try:
        data = json.loads(_unb64(body))
    except Exception:
        return None
    if int(data.get("exp", 0)) < time.time():
        return None
    return str(data.get("sub") or "") or None


def check_passphrase(p: str) -> bool:
    return hmac.compare_digest((p or "").strip(), PASSPHRASE)
