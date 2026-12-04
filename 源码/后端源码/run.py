"""启动脚本：读取 .env 后跑 uvicorn"""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent

# 读取 .env；文件不存在时用默认值，不报错
env_file = ROOT / ".env"
if env_file.exists():
    for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, _, v = line.partition("=")
        v = v.strip().strip('"').strip("'")
        os.environ.setdefault(k.strip(), v)

# 兜底配置
os.environ.setdefault("SHARED_PASSPHRASE", "changeme")
os.environ.setdefault("SECRET_KEY", "chaoxing-sign-default-secret-change-me")
os.environ.setdefault("DB_PATH", "data/app.db")
os.environ.setdefault("TOKEN_TTL_SECONDS", "2592000")

os.chdir(ROOT)

if __name__ == "__main__":
    import uvicorn
    from app import db
    os.makedirs(os.path.dirname(os.environ.get("DB_PATH", "data/app.db")) or ".", exist_ok=True)
    db.init_db()
    port = int(os.environ.get("PORT", "5000"))
    uvicorn.run("app.main:app", host="0.0.0.0", port=port, reload=False, log_level="info")
