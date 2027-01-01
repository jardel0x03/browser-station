ARG NODE_IMAGE=public.ecr.aws/docker/library/node:22-bookworm-slim
FROM ${NODE_IMAGE}

RUN set -eu; case "$(dpkg --print-architecture)" in \
      arm64) packages="chromium chromium-sandbox firefox-esr" ;; \
      amd64) packages="" ;; \
      *) echo "Unsupported architecture"; exit 1 ;; \
    esac; apt-get update && apt-get install -y --no-install-recommends $packages \
    xvfb x11vnc openbox xdotool wmctrl x11-utils novnc dbus-x11 \
    ca-certificates xz-utils bzip2 unzip fonts-liberation fonts-noto-cjk fonts-noto-color-emoji \
    libasound2 libatk-bridge2.0-0 libatk1.0-0 libcairo2 libcups2 libdbus-1-3 \
    libdrm2 libgbm1 libglib2.0-0 libgtk-3-0 libnspr4 libnss3 libpango-1.0-0 \
    libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 \
    libxkbcommon0 libxrandr2 libxss1 libxt6 libxtst6 libdbus-glib-1-2 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/station
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src/browser/versions.js ./src/browser/
COPY scripts/install.js ./scripts/
RUN if [ "$(dpkg --print-architecture)" = arm64 ]; then \
      test -x /usr/bin/chromium && test -x /usr/bin/firefox-esr; \
    else npm run browsers && \
    find .browsers -name chrome_sandbox -exec chmod 4755 {} +; fi
# Refresh the official release independently of the pinned browser downloads.
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl ffmpeg pulseaudio pulseaudio-utils libpulse0 libpci3 libatomic1 \
    && rm -rf /var/lib/apt/lists/*
ARG FIREFOX_REFRESH=stable
RUN set -eu; echo "Firefox release layer: $FIREFOX_REFRESH"; \
    case "$(dpkg --print-architecture)" in arm64) os=linux64-aarch64 ;; amd64) os=linux64 ;; esac; \
    curl --proto '=https' --proto-redir '=https' -fsSL --retry 3 \
      "https://download.mozilla.org/?product=firefox-latest&os=$os&lang=zh-CN" -o /tmp/firefox.tar.xz; \
    tar -xJf /tmp/firefox.tar.xz -C /opt; rm /tmp/firefox.tar.xz; \
    /opt/firefox/firefox --version; grep -q '^Version=' /opt/firefox/application.ini
ENV STATION_FIREFOX_RELEASE=1 TZ=Asia/Shanghai
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends tzdata python3 \
    && rm -rf /var/lib/apt/lists/* \
    && ln -snf /usr/share/zoneinfo/Asia/Shanghai /etc/localtime && echo Asia/Shanghai > /etc/timezone
ARG CHROME_REFRESH=stable
RUN set -eu; echo "Chrome release layer: $CHROME_REFRESH"; \
    arch="$(dpkg --print-architecture)"; \
    curl --proto '=https' --proto-redir '=https' -fsSL --retry 3 \
      "https://dl.google.com/linux/direct/google-chrome-stable_current_${arch}.deb" -o /tmp/chrome.deb; \
    test "$(dpkg-deb -f /tmp/chrome.deb Architecture)" = "$arch"; \
    apt-get update; DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      /tmp/chrome.deb chromium chromium-sandbox firefox-esr; \
    rm -rf /tmp/chrome.deb /var/lib/apt/lists/*; \
    google-chrome-stable --version; ffmpeg -hide_banner -h encoder=libx264
ENV STATION_SYSTEM_BROWSERS=1
RUN apt-get update && apt-get install -y --no-install-recommends tigervnc-scraping-server \
    && command -v X0tigervnc && rm -rf /var/lib/apt/lists/*
COPY public ./public
RUN mkdir -p /home/node/profile && chown node:node /home/node/profile && test -f /usr/share/novnc/core/rfb.js
COPY src ./src
COPY scripts/smoke.js ./scripts/
ENV STATION_CONTAINER=1
USER node
EXPOSE 3210 3211
HEALTHCHECK --interval=30s --timeout=5s CMD ["node","-e","fetch('http://127.0.0.1:3210/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","src/server.js"]
