ARG RUNTIME=base
FROM python:3.11-slim AS base

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    git \
    && rm -rf /var/lib/apt/lists/*

COPY pyproject.toml README.md ./
RUN pip install --no-cache-dir -e .

FROM base AS minilm-onnx
RUN pip install --no-cache-dir onnxruntime==1.32.0 msgspec==0.23.0 blake3==1.0.11
ENV REPOMIND_MINILM_ONNX_DIR=/opt/repomind/minilm
ADD --checksum=sha256:6fd5d72fe4589f189f8ebc006442dbb529bb7ce38f8082112682524616046452 https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/1110a243fdf4706b3f48f1d95db1a4f5529b4d41/onnx/model.onnx /opt/repomind/minilm/model.onnx
ADD --checksum=sha256:be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037 https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/1110a243fdf4706b3f48f1d95db1a4f5529b4d41/tokenizer.json /opt/repomind/minilm/tokenizer.json

FROM ${RUNTIME} AS backend
COPY app ./app
COPY demo_repo /app/demo_repo
RUN git -C /app/demo_repo init -q -b main && \
    git -C /app/demo_repo add . && \
    GIT_AUTHOR_NAME='RepoMind Demo' GIT_AUTHOR_EMAIL='demo@repomind.invalid' \
    GIT_COMMITTER_NAME='RepoMind Demo' GIT_COMMITTER_EMAIL='demo@repomind.invalid' \
    GIT_AUTHOR_DATE='2026-01-01T00:00:00Z' GIT_COMMITTER_DATE='2026-01-01T00:00:00Z' \
    git -C /app/demo_repo commit -qm 'Add Atlas Notes demo snapshot'

RUN mkdir -p /app/data /app/artifacts

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
