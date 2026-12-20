FROM debian:bookworm-slim AS builder

ARG DEBIAN_FRONTEND=noninteractive

RUN --mount=type=bind,source=external/vendor,target=/tmp/mysql \
    apt-get update && apt-get install -y --no-install-recommends \
        build-essential \
        libasio-dev \
        libsodium-dev \
        libcurl4-openssl-dev \
        /tmp/mysql/*.deb \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY . .
RUN gcc -O2 -o _nob nob.c && ./_nob


FROM debian:bookworm-slim AS runtime

ARG DEBIAN_FRONTEND=noninteractive

RUN --mount=type=bind,source=external/vendor,target=/tmp/mysql \
        apt-get update && apt-get install -y --no-install-recommends \
        libsodium23 \
        libcurl4 \
        /tmp/mysql/libmysqlcppconnx2_*.deb \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /app/bin/server ./server
COPY --from=builder /app/frontend/dist/draft-space/browser ./draft-space

RUN mkdir -p /app/data/workspaces && chown -R nobody /app/data

USER nobody
EXPOSE 8080
CMD ["./server"]
