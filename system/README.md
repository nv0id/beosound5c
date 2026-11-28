# F's BeoSound 5c multi-room setup (raspberrypi1)

Snapshot of the working system as of 2026-07-03. The upstream beosound5c
installer knows nothing about snapcast — everything below was done by hand
on top of a stock v0.6.1 install. This document is the restore recipe.

## Architecture

```
BeoSound 5c UI (screen + wheel/laser)          raspberrypi1 (kitchen, gutted BeoMaster)
        |
  beosound5c services
        |  mpv / librespot play to ALSA "default"
        v
  ALSA loopback  hw:Loopback,0,0   (snd-aloop kernel module)
        |
        v  hw:Loopback,1,0
  snapserver ──────────────┬─────────────────┬──────────────────
        |                  |                 |
  snapclient (local)   snapclient        snapclient
  hostID raspberrypi1  raspberrypi2      raspberrypi3
        |              (room 2)          (room 3)
        v
  DAC HAT hw:CARD=Pro,DEV=0 → amp/speakers (kitchen)
```

- Volume ring on the screen → beosound5c router → volume adapter
  (`services/lib/volume_adapters/hdmi.py`, hijacked) → TCP JSON-RPC
  `Client.SetVolume` for client `raspberrypi1` on `127.0.0.1:1705`.
  Only the kitchen client volume changes; other rooms via snapweb.
- snapweb served by snapserver on port 1780 (doc_root /usr/share/snapweb,
  installed from `snapweb_0.9.3-1_all.deb`).
- Config `volume.type` is `"hdmi"` — a lie; the hdmi adapter was rewritten
  to be a snapcast adapter. See git diff of hdmi.py vs upstream.

## Local code changes vs upstream v0.6.1 (86ce7ea)

- `services/lib/volume_adapters/hdmi.py` — rewritten: sends snapcast
  Client.SetVolume instead of amixer. get_volume() hardcoded to 50,
  mute/unmute are no-ops.
- `services/players/local.py` — mpv `--ao=pulse` → `--ao=alsa
  --audio-device=default --volume=100` so playback lands on the loopback.

## Manual system changes (not done by installer)

1. `apt install snapserver snapclient`
2. snapweb: `dpkg -i snapweb_0.9.3-1_all.deb` (deb kept in ~/Downloads on the pi)
3. `/etc/snapserver.conf` — http enabled, doc_root, alsa loopback source
   → captured in `system/etc/snapserver.conf`
4. `/etc/default/snapclient` — local client to 127.0.0.1, DAC HAT output,
   hostID raspberrypi1, software mixer
   → captured in `system/etc/default/snapclient`
5. `/etc/asound.conf` — ALSA default routed to hw:Loopback,0,0
   → captured in `system/etc/asound.conf`
6. `snd-aloop` added to `/etc/modules` (duplicated twice on the live box;
   use `system/etc/modules-load.d/snd-aloop.conf` instead)
7. `/etc/beosound5c/config.json` — volume.type=hdmi + alsa Loopback/Master,
   player local with output_device default
   → captured in `system/etc/beosound5c/config.json`
8. `/etc/beosound5c/librespot/config.yml` — alsa backend, device default,
   external_volume → captured in `system/etc/beosound5c/librespot/config.yml`

NOT in this repo (secrets, regenerate on reinstall):
`/etc/beosound5c/secrets.env`, `spotify_tokens.json`, `ssl/*.pem`,
librespot `state.json`.

## Other rooms

raspberrypi2 and raspberrypi3 are stock Raspberry Pi OS + snapclient
pointed at raspberrypi1. Their volume is controlled through snapserver
JSON-RPC (snapweb, and — on the multiroom-volume branch — the BeoSound
screen itself).

## Multiple Spotify streams (BeoSound 1/2/3)

Three go-librespot instances run on raspberrypi1, each a separate
Spotify Connect endpoint feeding its own snapserver stream via ALSA
loopback subdevices:

- BeoSound 1 — main instance (/etc/beosound5c/librespot, plays ALSA
  "default" -> hw:Loopback,0,0 -> stream `BeoSound1`). This is the one
  integrated with the BS5 screen (SPOTIFY view, PLAYING artwork, ring).
- BeoSound 2 — /etc/beosound5c/librespot2 -> plughw:Loopback,0,1 ->
  stream `BeoSound2` (beo-librespot2.service). Phone-controlled only.
- BeoSound 3 — likewise, subdevice 2, stream `BeoSound3`.

Instances 2/3 need the main instance's stored Spotify credentials
grafted into their state.json (the installer's snapcast step does
this) — apps only reliably show cloud-registered devices, so a purely
zeroconf endpoint stays invisible even though its mDNS is correct.

Rooms choose a stream in snapweb (client menu -> group -> stream) or
via JSON-RPC Group.SetStream. Different rooms on different streams =
different music simultaneously. Instances 2/3 use software volume so
the phone slider works; per-room level is still the snapclient volume.

## AirPlay

snapserver runs shairport-sync as a fifth stream, "AirPlay". It shows up
on iPhone/iPad/Mac as an AirPlay speaker called **BeoSound**; pick the
rooms with the VOLUME page (left/right switches a room's stream) or
snapweb. The distro `shairport-sync.service` stays disabled; snapserver
owns the process.

Limits (Trixie ships shairport-sync 4.3.x = AirPlay 1 only):
- one sender at a time; it appears as a plain AirPlay speaker, not an
  AirPlay 2 one, so it can't be grouped with HomePods in the iOS picker
- Apple TV: tvOS has had problems sending to AirPlay 1 receivers on
  wired networks since tvOS 17. And for TV/video audio, Snapcast adds
  its own ~1s buffer on top of AirPlay's latency, so lips won't match.
  Fine for music from the Apple TV, not for watching things.
- AirPlay 2 would need shairport-sync 5.x + nqptp (Debian testing,
  not Trixie) and isn't verified with snapserver's airplay source.

## Memory (1GB pi)

Chromium renders all UI pages in one long-lived renderer; video pages
(SURF, camera overlay) software-decode H.264 (no HW decode on Pi 5).
Defences:

- capped hls.js buffers (backBufferLength — default is unbounded on live)
- pages stop streaming/polling 20s after you navigate away. Detection
  goes through `web/softarc/page-visibility.js`: parked iframes keep a
  1024x768 viewport, so in-frame size checks can't tell. Before Nov 2026
  the check always said "visible" and SURF/SECURITY ran in the
  background indefinitely.
- SURF and SECURITY return to PLAYING after `idle_return_s` (config.json,
  600s) without physical input; surf also pauses itself after 30 min as
  a backstop
- `beo-ui-watchdog` probes the UI renderer over DevTools (:9222) every
  15s and restarts Chromium on an Aw-snap or hang. Check how often:
  `journalctl -u beo-ui-watchdog | grep -E "not answering|restarting"`
  (each line logs MemAvailable)
- nightly full reboot at 04:00 UK time (`beo-reboot.timer`; replaced the
  04:30 beo-ui-only restart)
- zram swap only, no SD-card swap. Trixie manages swap with rpi-swap
  (not dphys-swapfile or zram-tools; don't install zram-tools, it
  fights rpi-swap over /dev/zram0). Drop-in
  /etc/rpi/swap.conf.d/bs5c-swap.conf:

      [Main]
      Mechanism=zram

  Check with `swapon --show`: only /dev/zram0. Until Nov 2026 this
  drop-in said Mechanism=swapfile with a 2GB /var/swap, which had
  ~700MB of Chromium paged out to the SD card after 10 days' uptime.

## DAC HAT

Shows as ALSA card `Pro`. No dtoverlay in /boot/firmware/config.txt —
detected via HAT EEPROM auto-detection on the Pi 5.

---

# multiroom-volume branch

This branch replaces the hand-hacked setup with first-class support:

- `services/lib/volume_adapters/snapcast.py` — proper snapcast volume
  adapter (`volume.type: "snapcast"`). Real get_volume, optional
  mute-on-standby (`volume.mute_on_standby`, default off = old behaviour).
  hdmi.py restored to stock.
- `web/softarc/volume.html` — VOLUME menu page. Nav wheel selects a room,
  the volume ring adjusts that room's snapclient, GO toggles mute. Talks
  straight to snapserver's WebSocket JSON-RPC on :1780 and live-updates
  when volumes change elsewhere (e.g. snapweb). Rooms are discovered
  dynamically — no configuration needed when adding a pi.
- Menu webpage entries support `iframe_input` (wheel/buttons forwarded
  into the iframe) and `volume_ring` (ring events forwarded) flags —
  see the VOLUME entry in `system/etc/beosound5c/config.json`.
- `sudo ./install/install.sh snapcast` — one-shot module that installs
  snapserver/snapclient/snapweb, sets up the loopback + asound.conf,
  writes /etc/default/snapclient, and updates config.json. A fresh pi is
  now: full install → snapcast subcommand → done.

## Deploying this branch to raspberrypi1

```
# on the pi (backup first!)
cd ~/beosound5c
git remote add backup <this repo>   # or rsync the tree over
git fetch backup && git checkout multiroom-volume
sudo cp system/etc/beosound5c/config.json /etc/beosound5c/config.json
sudo ./install/install.sh update    # reinstall services + pip
sudo systemctl restart beo-router beo-ui
```

The ring behaviour outside the VOLUME page is unchanged (kitchen client).
raspberrypi2/3 need nothing — they're discovered via snapserver.

## Phone app (http://beosound.home/)

A touch-first page for phones: room volumes, sources (BS5 Spotify/Radio and
which stream each room plays), radio browser and system status/restart.
Lives in `web/mobile/`; plain HTML/CSS/JS, no build step.

nginx on :80 (one worker, LAN-only `192.168.0.0/24`) serves it and proxies
`/api/*` to the local services, so the phone only talks to one origin:

| Path | Goes to |
|------|---------|
| `/api/snap` (WebSocket) | snapserver JSON-RPC `:1780/jsonrpc` (snapserver itself untouched) |
| `/api/router/` | router `:8770/router/` |
| `/api/spotify/` | spotify source `:8771` |
| `/api/radio/` | radio source `:8779` |
| `/api/input/` | input webhook `:8767` |
| `/api/player/` | player `:8766/player/` |

Install / update: `sudo ./install/install.sh mobile` (re-run after changing
`system/etc/nginx/beosound-mobile.conf`; changes under `web/mobile/` need
nothing — nginx serves them straight from the repo).

DNS: on the UniFi gateway add a local DNS host record
`beosound.home` → `192.168.0.130`. First visit type `http://beosound.home/`
in full (browsers treat a bare `.home` as a search), then Add to Home Screen.
Android: Settings → Private DNS must be Off/Automatic or `.home` won't resolve.
