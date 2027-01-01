# browser-station

**English** · [简体中文](docs/README.zh-CN.md) · [日本語](docs/README.ja.md)

**browser-station** lets you run Chrome and Firefox on your own NAS or server and control them from a web browser. Start a live stream on your laptop, close the workspace, then sign in from another device to pick up where you left off.

Each workspace tab runs a separate browser in its own Docker container. You can keep different accounts signed in, put idle browsers to sleep and restore saved sessions after a restart.

- Choose H.264 to save bandwidth or MJPEG for low-latency interaction on a fast LAN.
- Record one desktop while you work in another, then download the recording as an MP4.
- Share a live view of one tab with a time-limited link. Viewers can see the screen without controlling the browser.

## Video demo

[![Chrome running in the browser-station workspace](docs/example-preview.jpg)](docs/example.mp4?raw=true)

[▶ Open the demo video](docs/example.mp4?raw=true) · 2:08 · MP4 · 17.4 MiB

## Quick start

Install Docker Engine and Docker Compose v2. The manager needs the Docker socket at `/var/run/docker.sock`. No host installation of Node.js is required. The first pull requires internet access.

1. For a new installation, copy `.env.example` to `.env`. Keep any existing configuration.
2. Set a private `ADMIN_PASSWORD` before starting. The fallback credentials are `jardel` / `mjardel`. Quote values containing `$` or `#` with single quotes.
3. Run the following command in the project directory.

```sh
docker compose up -d
```

By default, `docker-compose.yaml` pulls `jardelcheung/browser-station:latest` from Docker Hub on startup. For local source changes, use the development configuration below. It builds `browser-station:local` for both the manager and browser workers. Keep both Compose files together. With Kiri, use `./scripts/kiri-up.sh dev` for a local build.

```sh
docker compose -f docker-compose.dev.yaml up -d --build
```

Open [the workspace](http://127.0.0.1:3210) or use your NAS hostname or LAN IP on port 3210. Sign in, select a browser and version, and click **+**. Use the remote browser's address bar. New desktops open in the background when another is in use.

**Access and permissions.** The manager runs as root with a Docker socket that grants control over the host. Use a single manager on a trusted network. Compose publishes the workspace on 3210 and the viewer on 3211 on all interfaces. Keep the management port off the public internet. For local access only, replace the station service's port mappings and run `docker compose up -d`.

```yaml
ports:
  - "127.0.0.1:3210:3210"
  - "127.0.0.1:3211:3211"
```

For remote administration, forward the port with `ssh -N -L 3210:127.0.0.1:3210 user@nas`. An HTTPS proxy must preserve the external Host including its port, overwrite X-Forwarded-Proto with https and support WebSocket upgrades. Provide HTTPS for the viewer separately.

## Resource limits

Edit `.env` at the project root. Rebuild after code changes. For configuration changes alone, run `docker compose up -d --force-recreate`. Recreating the service interrupts live streams and recordings and discards temporary tabs.

```dotenv
MAX_BROWSER_TABS=8
BROWSER_MEMORY_LIMIT=2g
BROWSER_CPU_LIMIT=2
BROWSER_SHM_SIZE=512m
MEMORY_SLEEP_THRESHOLD=85
AUTO_SLEEP_MINUTES=0
```

| Variable | Behavior |
|---|---|
| MAX_BROWSER_TABS | Positive integer. Counts workspace tabs, including sleeping ones. Lowering it preserves saved tabs and leaves excess desktops asleep. New tabs require a free slot. |
| BROWSER_MEMORY_LIMIT | Per-worker memory cap including the browser, desktop and encoders. Sizes such as `2048m` and `2g` use binary units. |
| BROWSER_CPU_LIMIT | CPU quota per worker in logical CPUs. Fractions such as `1.5` are allowed. Choose a value within the Docker host's capacity. |
| BROWSER_SHM_SIZE | Per-worker /dev/shm ceiling. Allocated on demand and limited to the memory cap. |
| MEMORY_SLEEP_THRESHOLD | Host memory usage percentage from 0 to 100. Set to 0 to disable pressure-based sleep. |
| AUTO_SLEEP_MINUTES | Minutes without a workspace heartbeat before persistent tabs sleep. Set to 0 to disable timed sleep. |

The status bar updates about every five seconds. CPU and memory cover the Docker Linux host, which is the Linux VM on Kiri. Memory used is MemTotal minus MemAvailable. If metrics are unavailable, only the tab count appears and pressure-based sleep is skipped.

About once a minute, if usage reaches the threshold, the manager sleeps at most one persistent tab. It picks the least recently viewed tab that has been in the background for at least five minutes. It skips active previews, recordings, valid shares and temporary tabs. Timed sleep runs independently and may affect multiple tabs. To keep unattended live streams playing, set both sleep options to 0. Click a sleeping tab to wake it.

Limits apply to each worker individually and do not reserve capacity. Leave headroom for the OS and manager. A worker hitting its cap may be killed even before a pressure check runs.

## Desktops and persistence

The manager and workers use the same image on a private project network. Workers run as node without socket access or published ports. Chromium-based workers use SYS_ADMIN for the browser sandbox. Each desktop runs Xvfb at 1440 × 900, Openbox and loopback-only x11vnc. If the x11vnc greeting times out, the worker switches to loopback-only TigerVNC on the same display. This fallback can use extra bandwidth because it sends framebuffer updates at up to one frame per second. noVNC sends input. Authenticated HTTP streams carry video and audio. Workers can access the host network's services. Use older pinned builds only for trusted test pages.

AMD64 and ARM64 builds target Google Chrome stable, Chromium, Firefox release and Firefox ESR. AMD64 additionally offers pinned Chrome for Testing and Firefox builds. The image follows the Docker host architecture. 32-bit ARM is unsupported.

| Startup mode | On creation | After a service restart |
|---|---|---|
| Auto start (default) | Opens immediately | Restores unless explicitly asleep |
| Manual start | Opens immediately | Keeps the tab asleep until clicked |
| Temporary | Uses a disposable profile | Discarded. Also eligible for cleanup after about 30 minutes disconnected |

- Set a title or use the default label. A blank group profile gets a unique name. Custom names accept 1–32 ASCII letters, digits, underscores or hyphens. Only one tab may own a profile, even while sleeping.
- Right-click to hide, sleep, wake, restart or toggle auto start. Hiding stops preview traffic while the desktop runs. Sleep stops the container. Wake remounts its data. The delete dialog shows the profile name. Copy it for reuse. Only explicitly selecting permanent deletion removes its volume. Recordings are managed separately.
- Administrator sessions last 12 hours. All logins share the Docker workspace. Reloading restores the selection and visibility. Signing out leaves browsers running. Restarting the manager requires a new login. The `unless-stopped` policy allows recovery when Docker starts. Up to two desktops restore concurrently before sign-in.
- The manager saves titles, profiles, visibility, quality, stream mode and email settings in `/data/tabs.json` on `station_data`. System browsers follow installed versions. A missing pinned build marks that tab as failed while others continue. Native session restore cannot guarantee website sign-ins, private tabs, unsaved forms, playback position or autoplay.
- Before upgrading from a version without a tab manifest, note existing profiles, versions and URLs. Add each named profile once with the same browser and version. Old anonymous sessions cannot be migrated. Keep the Compose project name. Stop the service and back up both `station_data` and the separate browser profile volumes. They contain sensitive data. Avoid `docker compose down -v` and pruning detached volumes.

## Workspace controls

Choose English (default), Japanese or Simplified Chinese on the login page or workspace. Choose purple, pink, dark or high contrast. Preferences stay in the client browser. Language changes leave remote web content alone. In high contrast, a circle indicates running, a diamond indicates trouble and two bars indicate sleep. Green, red and yellow reflect desktop health, not individual web scripts.

Use **Bookmarks +** to create, edit or delete shared bookmarks saved in `station_data`. A bookmark opens a browser if necessary. Pop-ups and native controls appear within the desktop. Host file transfer is unavailable. Hover over toolbar icons for labels.

### Video and recording

H.264 uses fragmented MP4 and 64 kbps AAC for lower bandwidth. MJPEG sends individual images for responsive interaction on fast networks. MJPEG is available while muted. Turning on sound temporarily switches the preview to a single H.264/AAC stream so video and audio share one playback clock. Muting restores your selected mode. Use the speaker after switching tabs. Switching preview modes or quality keeps the browser, recording and sharing sessions running.

| Quality | Resolution | H.264 fps / video ceiling | MJPEG fps |
|---|---|---|---|
| Data saver | 768 × 480 | 10 / 420 kbps | 12 |
| Balanced | 1152 × 720 | 16 / 1100 kbps | 20 |
| High | 1440 × 900 | 24 / 2600 kbps | 30 |

Click the recording dot or use the tab menu. The timer and red indicator show active recording. The whole desktop, including pop-ups, typed text and available desktop audio, is captured even when the preview is muted. Hiding, switching, refreshing or signing out does not stop a Docker recording. The browser container captures the desktop using a dedicated high-quality encoder. The manager saves and merges the recording on the server, independently of the viewing device.

Click the square to stop. Open **Recordings** and download the MP4 after merging. Sleep, deletion and restart stop recording and attempt finalization. The server remuxes 120-second MKV segments without re-encoding under `/data/recordings`. Leave extra space for the final file. Completed segments are removed after merging. Finished videos remain until deleted. After a crash, complete segments may survive.

### Temporary sharing

Right-click a running tab, choose **Share link**, set 1–1440 minutes (default 10), create and copy the link. Copying again does not extend it. Each tab has one valid link and up to four separately encoded concurrent viewers. Replacement, revocation, expiry, sleep, deletion or restart ends access.

Anyone holding the full link can watch the desktop, including pop-ups and subsequent navigation, without signing in. Viewers have no sound, input, recording or admin controls. Avoid displaying sensitive information.

The viewer uses the workspace scheme and hostname on port 3211. Open the workspace by its LAN address to share across devices. Override with `SHARE_ORIGIN=https://watch.example.com` for an external domain or remapped port. Disable proxy buffering and preserve Authorization on the viewer proxy.

### Notifications and time

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM`. Use STARTTLS on 587 or `SMTP_SECURE=true` on 465. An email-shaped username can supply the sender. Right-click **Email alerts** to save a recipient, or clear it to unsubscribe. The manager checks every 15 seconds for stalled browsers, broken desktop connections and missing workspace heartbeats over two minutes. Two consecutive failures trigger one alert per incident, at least five minutes apart. Delivery requires a running manager and SMTP connectivity. Alerts use the language selected when saved.

Set `STATION_TZ` to an IANA zone (default Asia/Shanghai). Hover over the time zone to see estimated clock drift. Differences over five seconds after network allowance trigger a warning. Correct the host or Kiri VM clock directly.

## Operations and development

- `docker compose logs -f station` follows logs. `docker compose down` stops the project. `docker compose exec station node scripts/smoke.js` creates real workers to check browser startup, VNC and H.264/AAC streaming.
- If Amazon ECR Public is unreachable, use `NODE_IMAGE=docker.io/library/node:22-bookworm-slim docker compose -f docker-compose.dev.yaml up -d --build`. Refresh browser build layers with `CHROME_REFRESH=$(date +%Y%m%d) FIREFOX_REFRESH=$(date +%Y%m%d) docker compose -f docker-compose.dev.yaml up -d --build`.
- Kiri users can run `"$HOME/.kiri/bin/docker" compose up -d`. For a missing docker-credential-desktop helper, `./scripts/kiri-up.sh` uses a temporary Docker configuration with the Kiri socket and osxkeychain. It leaves global settings untouched and does not inherit private registry or proxy configuration. On Apple Silicon, unset `DOCKER_DEFAULT_PLATFORM` if previously forced to AMD64. Check with `docker compose exec station uname -m` (expected aarch64).
- Local development requires Node.js 22+ and optionally Python 3 for email. Run `npm ci`, `npm run browsers` and `npm start`. Local Chrome can skip browser installation. This mode uses Puppeteer screenshots. Full desktop, resource controls and recording require Docker. Run `npm test` for offline tests.

## Project layout

Run commands from the repository root. The server entry point is `src/server.js`. The browser loads translations from `public/js/i18n.js` using the language order English, Japanese, Simplified Chinese.

```text
src/
  browser/        docker/         media/
  notifications/  web/            workspace/
  server.js
public/
  css/            js/
  index.html      login.html      viewer.html
scripts/
  install.js      kiri-up.sh      smoke.js
tests/
docs/
```
