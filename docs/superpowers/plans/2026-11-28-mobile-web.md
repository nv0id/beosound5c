# Phone Web App (beosound.home) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A touch-first phone app at `http://beosound.home/` for room volume, sources, radio and system, in the BS5c look.

**Architecture:** nginx on :80 serves static files from `web/mobile/` and reverse-proxies `/api/*` to the existing local services and snapserver's JSON-RPC WebSocket, so the browser only ever talks to one origin. The app is plain HTML/CSS/vanilla JS split into one file per tab plus two pure-logic files that Node unit-tests.

**Tech Stack:** nginx (Debian 13 package), vanilla JS (ES2020, classic scripts), `node --test`, bash installer module.

**Spec:** `docs/superpowers/specs/2026-11-28-mobile-web-design.md`

## Global Constraints

- No framework, no bundler, no npm deps, no service worker. Whole `web/mobile/` under 60 KB excluding icons.
- No new long-running process on the pi except nginx with `worker_processes 1;`.
- Do not modify `/etc/snapserver.conf`, `web/softarc/*`, `web/js/*`, `web/index.html` or any `services/*` file.
- All API calls use relative paths under `/api/` (never `localhost`, never a port).
- nginx: `allow 192.168.0.0/24; deny all;` on the server block.
- Pure-logic files end with `if (typeof module !== 'undefined') module.exports = {...};` and attach to `window.Beo` in the browser.
- Every string from an API rendered into HTML goes through `Beo.esc()`.
- Branch: `mobile-web`. Commit trailer lines per repo convention.

## Review Focus

1. snapserver restarts / phone wakes from background → WS must reconnect (3 s retry, and immediately on `visibilitychange` to visible) and re-fetch `Server.GetStatus`.
2. Dragging a slider fires dozens of events → `Client.SetVolume` debounced to one call per 50 ms per client.
3. A room joins/leaves while open → `Client.OnConnect`/`OnDisconnect` re-fetch; offline clients hidden.
4. Changing the stream of a room in a multi-client group → every room in that group shows the new stream.
5. Station/room names containing `<`, `&`, quotes → rendered escaped.

---

### Task 1: nginx site + installer module

**Files:**
- Create: `system/etc/nginx/beosound-mobile.conf`
- Create: `install/modules/mobile.sh`
- Modify: `install/install.sh` (source module, add `mobile` to the arg case at line ~52, usage line near 123, dispatch near 335 — mirror `snapcast`)
- Create: `web/mobile/index.html` (placeholder `<h1>BEOSOUND</h1>`, replaced in Task 3)

**Interfaces:**
- Produces: URL map used by every later task —
  `/` and `/manifest.webmanifest` → `__HOME__/beosound5c/web/mobile/`
  `/assets/` → `__HOME__/beosound5c/web/assets/`
  `/api/router/` → `127.0.0.1:8770/router/`
  `/api/spotify/` → `127.0.0.1:8771/`
  `/api/radio/` → `127.0.0.1:8779/`
  `/api/input/` → `127.0.0.1:8767/`
  `/api/player/` → `127.0.0.1:8766/player/`
  `/api/snap` → `127.0.0.1:1780/jsonrpc` with `Upgrade`/`Connection` headers, `proxy_read_timeout 1h`

- [ ] **Step 1:** Write the site config. `listen 80 default_server;`, `server_name beosound.home _;`, allow/deny from Global Constraints, `access_log off;`, `gzip on;` for text types, `Cache-Control: no-cache` on `/` so updates show without clearing cache. `__HOME__` placeholder like the service units.
- [ ] **Step 2:** Write `install_mobile()` in `install/modules/mobile.sh`: `apt-get install -y nginx-light` (fall back to `nginx` if absent), `sed "s#__HOME__#$INSTALL_HOME#"` into `/etc/nginx/sites-available/beosound-mobile`, symlink into `sites-enabled`, remove `sites-enabled/default`, set `worker_processes 1;` in `/etc/nginx/nginx.conf`, `nginx -t && systemctl enable --now nginx && systemctl reload nginx`. Use the existing `log_*` helpers and `$INSTALL_HOME`/`$INSTALL_USER` vars the other modules use. Make sure nginx (www-data) can traverse `$INSTALL_HOME` (`chmod o+x` on home if needed; log it).
- [ ] **Step 3:** Wire `mobile` into `install/install.sh`.
- [ ] **Step 4:** Verify syntax locally: `bash -n install/modules/mobile.sh install/install.sh` → no output.
- [ ] **Step 5:** Commit `feat(mobile): nginx site on :80 and installer module`.

(On-pi verification happens in Task 7.)

### Task 2: Shared API helpers + snapcast model (pure, tested)

**Files:**
- Create: `web/mobile/js/api.js`
- Create: `web/mobile/js/snap.js`
- Test: `tests/unit/js/test_mobile_snap.js`

**Interfaces:**
- Produces (`api.js`, browser only): `Beo.esc(s) -> string`, `Beo.getJson(path) -> Promise<object>`, `Beo.postJson(path, body) -> Promise<object>` (throw on non-2xx), `Beo.confirmTap(el, label, fn)` (first tap turns button into "TAP AGAIN TO CONFIRM" for 3 s, second tap runs `fn`).
- Produces (`snap.js`, pure + node-exported):
  - `parseServer(server) -> {rooms: Room[], streams: string[]}` where `Room = {id, name, percent, muted, groupId, stream}`; skips `connected === false`; sorted by name.
  - `applyNotification(state, msg) -> {state, refetch: boolean}` handling `Client.OnVolumeChanged`, `Group.OnStreamChanged` (all rooms with that groupId), and `refetch:true` for `Client.OnConnect`, `Client.OnDisconnect`, `Client.OnNameChanged`, `Server.OnUpdate`.
  - `streamLabel(id) -> string` (`BeoSound2` → `BEOSOUND 2`, `AirPlay` → `AIRPLAY`).
  - `createSnapClient({url, onState, onStatus})` (browser): JSON-RPC over WS to `/api/snap`, reconnect after 3000 ms and on `visibilitychange`→visible, exposes `setVolume(room)` (50 ms debounce keyed by client id), `setMute(room, muted)`, `setStream(groupId, streamId)`. Not unit-tested.
- Reuse the logic in `web/softarc/volume.html` (lines ~140-300) — copy, don't import.

- [ ] **Step 1: Write failing tests** in `tests/unit/js/test_mobile_snap.js`:
  - `parseServer` on a fixture with 2 groups / 3 clients (one `connected:false`) → 2 rooms, alphabetical, correct `groupId`/`stream`/`percent`; `streams` equals fixture stream ids in order.
  - `applyNotification` `Client.OnVolumeChanged {id:'b', volume:{percent:40, muted:true}}` → room b percent 40 muted true, `refetch:false`.
  - `applyNotification` `Group.OnStreamChanged {id:'g1', stream_id:'AirPlay'}` → both rooms in g1 have `stream:'AirPlay'`, room in g2 unchanged.
  - `applyNotification` `Client.OnConnect` → `refetch:true`; unknown method → state unchanged, `refetch:false`.
  - `streamLabel('BeoSound3') === 'BEOSOUND 3'`, `streamLabel('AirPlay') === 'AIRPLAY'`.
- [ ] **Step 2:** `node --test tests/unit/js/test_mobile_snap.js` → FAIL (module not found).
- [ ] **Step 3:** Implement `snap.js` and `api.js`. `esc` maps `& < > " '`.
- [ ] **Step 4:** `node --test tests/unit/js/test_mobile_snap.js` → PASS. Also `./tests/run-unit-tests.sh` still green.
- [ ] **Step 5:** Commit `feat(mobile): snapcast model and api helpers`.

### Task 3: App shell, look, Volume tab

**Files:**
- Modify: `web/mobile/index.html`
- Create: `web/mobile/mobile.css`, `web/mobile/js/app.js`, `web/mobile/js/volume-tab.js`, `web/mobile/manifest.webmanifest`

**Interfaces:**
- Consumes: Task 2 `Beo.*`, `createSnapClient`.
- Produces: `Beo.registerTab(name, {mount(el), show(), hide()})` in `app.js`; tab names `volume`, `sources`, `radio`, `system`. One shared snap client instance at `Beo.snap` with `Beo.snap.state` and a `Beo.onSnap(fn)` subscriber list (Sources tab uses it too).

- [ ] **Step 1:** `index.html`: viewport `width=device-width, initial-scale=1, viewport-fit=cover`, `apple-mobile-web-app-capable`, `theme-color #000`, apple-touch-icon `/assets/favicons/apple-touch-icon.png`, Phosphor font `/assets/phosphor/phosphor.css`, one `<main>` per tab, fixed bottom tab bar (4 buttons, icon + label) honouring `env(safe-area-inset-bottom)`. Scripts at end: api, snap, app, then tabs.
- [ ] **Step 2:** `mobile.css`: copy the feel from `web/softarc/volume.html` styles — `#000` bg, system font weight 300, uppercase labels with `letter-spacing: 2px`, selected/active white, inactive ~45% opacity, thin bars. Tap targets ≥ 44px. No right-hand bezel padding (that's screen-only).
- [ ] **Step 3:** `manifest.webmanifest`: name "BeoSound", `display: standalone`, black theme/background, icons from `/assets/favicons/android-chrome-*`.
- [ ] **Step 4:** `volume-tab.js`: a card per room — name, current stream label, `<input type=range>` 0-100 styled as the thin bar, % readout, mute button. `input` event → `setVolume` (debounced in client); remote changes re-render without stealing a slider the user is dragging (skip re-render of the room whose slider has focus/pointer down). Status line shows "CONNECTING…" / "SNAPSERVER UNREACHABLE — RETRYING…".
- [ ] **Step 5: Manual check** (Mac): `python3 -m http.server -d web 8000` and open `/mobile/` in Safari responsive mode at 390×844 — shell, tabs and empty Volume state render, no console errors. (Live data is checked on the pi in Task 7.)
- [ ] **Step 6:** Commit `feat(mobile): app shell, BS5c styling and volume tab`.

### Task 4: Sources tab

**Files:**
- Create: `web/mobile/js/sources.js` (pure), `web/mobile/js/sources-tab.js`
- Test: `tests/unit/js/test_mobile_sources.js`

**Interfaces:**
- Consumes: `Beo.snap`, `Beo.onSnap`, `streamLabel`, `Beo.getJson`, `Beo.postJson`.
- Produces: `SOURCE_PATHS = {spotify: '/api/spotify', radio: '/api/radio'}`; `buildSourceList(routerStatus) -> [{id, name, active: boolean, state}]` — only ids in `SOURCE_PATHS`, ordered spotify then radio, `active` = `id === routerStatus.active_source`, name falls back to id uppercased.

- [ ] **Step 1: Failing tests:** status with sources `{spotify:{state:'playing',name:'Spotify'}, radio:{state:'available',name:'Radio'}, cd:{…}}` and `active_source:'spotify'` → 2 entries, cd dropped, spotify active; empty/missing `sources` → `[]`; missing name → `'RADIO'`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement `sources.js`. **Step 4:** Run → PASS.
- [ ] **Step 5:** `sources-tab.js`, two sections:
  - **BEOSOUND 5** — rows from `buildSourceList(await getJson('/api/router/status'))`; tap → `postJson(SOURCE_PATHS[id] + '/command', {action:'activate'})`, then re-poll status after 800 ms. Poll `/api/router/status` every 5 s only while the tab is visible.
  - **ROOMS** — per room, a row of stream chips from `Beo.snap.state.streams` (labels via `streamLabel`), current one highlighted; tap → `setStream(room.groupId, streamId)`.
- [ ] **Step 6:** Commit `feat(mobile): sources tab (BS5 source + per-room stream)`.

### Task 5: Radio tab

**Files:**
- Create: `web/mobile/js/radio.js` (pure), `web/mobile/js/radio-tab.js`
- Test: `tests/unit/js/test_mobile_radio.js`

**Interfaces:**
- Produces: `mapRadioItem(item) -> {key, name, subtitle, kind: 'category'|'station', path, stationuuid, image}` — `image` = `/api/radio/favicon?url=<encoded>` when `favicon` set, `item.image` for categories, else `null`; `subtitle` = `item.subtitle` or `"<count> stations"` for categories. Mirrors `mapRadioItem` in `web/softarc/radio.html`.

- [ ] **Step 1: Failing tests:** station with favicon → encoded proxy URL and `kind:'station'`; category with `count:12` → `subtitle:'12 stations'`; station without favicon → `image:null`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** `radio-tab.js`: list view of `GET /api/radio/browse?path=<path>` (root `''`); categories drill in, a back row at top when not at root (keep a path stack); station tap → `postJson('/api/radio/command', {command:'play_station', stationuuid})` and mark it playing. Images `loading="lazy"`, 40px.
- [ ] **Step 6:** Commit `feat(mobile): radio browser`.

### Task 6: System tab

**Files:**
- Create: `web/mobile/js/system-tab.js`

**Interfaces:**
- Consumes: `Beo.postJson`, `Beo.getJson`, `Beo.confirmTap`.

- [ ] **Step 1:** Cards, fetched on show and every 10 s while visible:
  - **SYSTEM** from `postJson('/api/input/webhook', {command:'status'})` — hostname, IP, uptime, CPU temp, memory, git tag, screen.
  - **AUDIO** from `getJson('/api/router/status')` (active source, volume, output) and `getJson('/api/player/status')` (state, track).
  - **SPOTIFY** from `getJson('/api/spotify/status')` — show whatever top-level scalars it returns as label/value pairs (escaped).
  A failed card shows "UNAVAILABLE", others keep working.
- [ ] **Step 2:** Two buttons using `confirmTap`: **RESTART SERVICES** → `{command:'restart', params:{target:'all'}}`; **REBOOT** → `{command:'restart', params:{target:'system'}}`. After either, show "RESTARTING…" and let the snap client's reconnect bring things back.
- [ ] **Step 3:** Commit `feat(mobile): system tab`.

### Task 7: Deploy, DNS, verify on the pi

**Files:**
- Modify: `system/README.md` (new "Phone app (beosound.home)" section: URL, nginx map, install command, UCG DNS step, Android Private DNS gotcha)

- [ ] **Step 1:** Check :80 is free on the pi: `ssh pi1@192.168.0.130 'sudo ss -ltnp | grep ":80 "'` → no output.
- [ ] **Step 2:** Deploy: `git push pi mobile-web`, then on the pi `git -C ~/beosound5c checkout mobile-web` (the pi worktree tracks the pushed branch; switch back to `multiroom-volume` to roll back) and `sudo ./install/install.sh mobile`.
- [ ] **Step 3:** On the pi: `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1/` → `200`; `curl -s http://127.0.0.1/api/router/status | head -c 80` → JSON; `free -m` → nginx RSS under 10 MB (`ps -o rss= -C nginx`).
- [ ] **Step 4 (owner):** UCG → Network → Settings → Routing/DNS (Policy Table on newer firmware) → add host record `beosound.home` → `192.168.0.130`. From the Mac: `dig +short beosound.home` → `192.168.0.130`.
- [ ] **Step 5 (owner, phones):** iPhone Safari and Android Chrome: open `http://beosound.home/`, check each tab — move a room's volume and watch the BS5 VOLUME page follow; switch a room to AirPlay; activate Spotify then Radio; play a station; open System. Add to home screen on both.
- [ ] **Step 6:** Check the screen UI is unaffected (menu, VOLUME page, radio on the BS5).
- [ ] **Step 7:** Update README, commit `docs: phone app setup`, push `mobile-web` to origin when the owner is happy.
