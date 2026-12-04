FROM python:3.11-slim
RUN pip install --no-cache-dir "pytest>=8,<9" "fastapi>=0.115,<1" "httpx>=0.27,<0.29" \
    "pydantic-settings>=2,<3" "sqlalchemy[asyncio]>=2,<3" "aiosqlite>=0.20,<1" "itsdangerous>=2,<3"
COPY run_archive.py /opt/repomind/run_archive.py
WORKDIR /workspace
