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

## DAC HAT

Shows as ALSA card `Pro`. No dtoverlay in /boot/firmware/config.txt —
detected via HAT EEPROM auto-detection on the Pi 5.
