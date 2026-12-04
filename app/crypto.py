"""密码可逆加密（Fernet），key 从环境变量读，DB 里只存密文"""
from __future__ import annotations

import os
import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

_RAW = os.environ.get("SECRET_KEY", "change-me-please")


def _fernet() -> Fernet:
    # 把任意长度的 SECRET_KEY 派生为合法的 32 字节 urlsafe base64 key
    digest = hashlib.sha256(_RAW.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt(plain: str) -> str:
    if not plain:
        return ""
    return _fernet().encrypt(plain.encode()).decode()


def decrypt(cipher: str) -> str:
    if not cipher:
        return ""
    try:
        return _fernet().decrypt(cipher.encode()).decode()
    except (InvalidToken, Exception):
        return ""
