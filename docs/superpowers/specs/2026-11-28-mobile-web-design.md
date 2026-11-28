# Phone web app at http://beosound.home — design

## Why
snapweb is clunky on a phone and looks nothing like the BS5c. The owner wants a phone page with the BS5c look for the things he actually does from the sofa: room volumes, sources, radio, system status.

## Goals
- `http://beosound.home/` opens the phone app on any phone on the home LAN.
- Tabs: **Volume** (per-room slider + mute, live), **Sources** (BS5 source: Spotify / Radio; and which stream each room plays: BeoSound 1/2/3, AirPlay), **Radio** (browse + tap to play), **System** (status, restart services, reboot — with confirm).
- BS5c look: black, thin light type, uppercase letter-spaced labels, Phosphor icons. Portrait, big tap targets.
- Add-to-home-screen icon, opens full-screen.

## Non-goals
- Cameras (SECURITY), SURF, signed TLS/HTTPS, any change to the on-screen pages, any change to snapserver/snapweb config (snapweb stays on :1780).

## Anti-goals
- Anything that costs the pi meaningful RAM (1 GB, kiosk Chromium already heavy). No Node/Python server for this, no framework, no build step, no service worker.
- Anything that can break the screen UI or make the upstream merge harder.

## Constraints
- pi1 fixed IP 192.168.1.130 (UCG reservation). Gateway: UniFi UCG — local DNS record `beosound.home` → 192.168.1.130.
- Plain HTTP on :80. Android "Private DNS" must be off/automatic for `.home` to resolve.
- Existing APIs only (all already listening on 0.0.0.0):
  - snapserver JSON-RPC WS `:1780/jsonrpc`
  - router `:8770` (`GET /router/status`)
  - sources `/command` with `{"action":"activate"}`: spotify `:8771`, radio `:8779`
  - radio `GET /browse?path=`, `GET /favicon?url=`, `POST /command {"command":"play_station","stationuuid":…}`
  - input webhook `:8767` `POST /webhook {"command":"status"}` → system info; `{"command":"restart","params":{"target":"all"|"system"}}`
  - player `:8766` `GET /player/status`

## Approach (picked: separate phone page)
1. **Separate `web/mobile/` app** — same look, touch-first, same backend APIs. Screen untouched. *Picked.*
2. Make existing screen pages responsive — rejected: risks the kiosk and collides with upstream merge files.

## Design
- **nginx** (`worker_processes 1`, ~5 MB) on :80, `allow 192.168.1.0/24; deny all;`. Serves `~/beosound5c/web/mobile/` at `/`, `/assets/` from `web/assets/`, and proxies:
  `/api/router/`→8770, `/api/spotify/`→8771, `/api/radio/`→8779, `/api/input/`→8767, `/api/player/`→8766, `/api/snap`→1780/jsonrpc (WebSocket upgrade).
  Same-origin, so no CORS or localhost problems.
- **App**: one `index.html`, one CSS file, small vanilla JS files (no modules, no build). Pure logic (snapcast state parsing, source list building) in files that also `module.exports` so `node --test` can cover them.
- **Install**: `install/modules/mobile.sh` → `sudo ./install/install.sh mobile` installs nginx, drops the site config, disables the default site, reloads.
- Branch `mobile-web` off `multiroom-volume`; merged by the owner once happy.

## Calls made by Claude
- Restart/reboot available from the phone behind a confirm. LAN-only via nginx allow list (the underlying :8767 webhook is already open on the LAN today).
- Room stream list = snapserver's own stream list; BS5 source list = sources the router reports as available, filtered to ones with a known proxy path (spotify, radio).

## Left to the builder
Exact spacing/typography values, icon choice per tab, error/empty-state copy.
