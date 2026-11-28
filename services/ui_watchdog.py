#!/usr/bin/env python3
"""BeoSound 5c UI watchdog — catches "Aw, Snap!" and hung renderers.

Why this exists: ui.sh restarts Chromium when the *browser process* exits.
An Aw-snap is a *renderer* crash: the browser process stays up showing the
sad-face page, so ui.sh never notices and the screen stays dead until
someone power-cycles it. A frozen renderer (JS stuck, GC thrash at the
memory ceiling) looks the same from outside.

How: Chromium is already started with --remote-debugging-port=9222
(localhost only). Every CHECK_INTERVAL_S we ask the main UI page to
evaluate "1+1" over the DevTools protocol. A crashed or hung renderer
can't answer. After FAILS_BEFORE_RESTART consecutive misses we close the
browser (Browser.close, falling back to SIGTERM); ui.sh's loop starts a
fresh one. MemAvailable is logged with every failure so the journal shows
whether crashes line up with memory pressure.

Boundaries / what this deliberately does NOT do:
  * DevTools port unreachable -> Chromium is starting or gone. That's
    ui.sh's job (process exit loop + window check); we don't fight it.
  * No main-UI page target -> same, skip.
  * Single-threaded, one probe in flight at a time, cooldown after a
    restart, so it can't stack restarts.
"""

import json
import logging
import os
import signal
import subprocess
import sys
import time
import urllib.request

import websocket  # websocket-client (install/requirements.txt)

DEVTOOLS = os.environ.get("BEO_DEVTOOLS", "http://127.0.0.1:9222")
UI_URL_PREFIX = os.environ.get("BEO_UI_URL", "http://localhost:8000")
CHECK_INTERVAL_S = 15
PROBE_TIMEOUT_S = 5
FAILS_BEFORE_RESTART = 2          # ~30s of no answer before acting
RESTART_COOLDOWN_S = 90           # let ui.sh bring Chromium back up

log = logging.getLogger("beo-ui-watchdog")


# ── DevTools helpers ──

def _get_json(path):
    with urllib.request.urlopen(f"{DEVTOOLS}{path}", timeout=PROBE_TIMEOUT_S) as r:
        return json.loads(r.read().decode())


def _cdp_call(ws_url, method, params=None):
    """One request/response over a fresh DevTools websocket.

    suppress_origin: Chromium 111+ rejects DevTools websockets that send
    an Origin header unless --remote-allow-origins is set. We don't send
    one, so no need to widen the browser's flags.
    """
    ws = websocket.create_connection(ws_url, timeout=PROBE_TIMEOUT_S, suppress_origin=True)
    try:
        ws.send(json.dumps({"id": 1, "method": method, "params": params or {}}))
        deadline = time.monotonic() + PROBE_TIMEOUT_S
        while time.monotonic() < deadline:
            msg = json.loads(ws.recv())
            if msg.get("method") == "Inspector.targetCrashed":
                raise RuntimeError("target crashed")
            if msg.get("id") == 1:
                return msg
        raise TimeoutError(f"{method}: no reply in {PROBE_TIMEOUT_S}s")
    finally:
        ws.close()


def find_ui_target():
    """Return the main UI page target, or None (no DevTools / no page)."""
    try:
        targets = _get_json("/json/list")
    except OSError:
        return None
    for t in targets:
        if t.get("type") == "page" and t.get("url", "").startswith(UI_URL_PREFIX):
            return t
    return None


def renderer_alive(target):
    """True if the page's renderer answers a trivial evaluate."""
    try:
        resp = _cdp_call(target["webSocketDebuggerUrl"], "Runtime.evaluate",
                         {"expression": "1+1", "returnByValue": True})
    except Exception as e:  # timeout, crash event, socket error
        log.debug("probe failed: %s", e)
        return False
    return resp.get("result", {}).get("result", {}).get("value") == 2


def mem_available_mb():
    try:
        with open("/proc/meminfo") as f:
            for line in f:
                if line.startswith("MemAvailable:"):
                    return int(line.split()[1]) // 1024
    except OSError:
        pass
    return -1


def restart_browser():
    """Close Chromium so ui.sh's loop restarts it clean."""
    try:
        browser_ws = _get_json("/json/version")["webSocketDebuggerUrl"]
        _cdp_call(browser_ws, "Browser.close")
        log.warning("Browser.close sent")
        return
    except Exception as e:
        log.warning("Browser.close failed (%s), falling back to SIGTERM", e)
    # Browser main process is the one carrying --app=; renderers don't.
    # Pattern has no leading "--" so pkill doesn't parse it as an option.
    subprocess.run(["pkill", "-TERM", "-f", f"app={UI_URL_PREFIX}"], check=False)


# ── Decision logic (pure, unit-tested) ──

class Watchdog:
    def __init__(self, find=find_ui_target, alive=renderer_alive,
                 restart=restart_browser, clock=time.monotonic):
        self.find, self.alive, self.restart, self.clock = find, alive, restart, clock
        self.fails = 0
        self.cooldown_until = 0.0
        self.restarts = 0

    def check(self):
        """One tick. Returns 'cooldown' | 'absent' | 'ok' | 'fail' | 'restart'."""
        if self.clock() < self.cooldown_until:
            return "cooldown"
        target = self.find()
        if target is None:
            self.fails = 0          # starting/exited: ui.sh owns this case
            return "absent"
        if self.alive(target):
            if self.fails:
                log.info("renderer answering again after %d miss(es)", self.fails)
            self.fails = 0
            return "ok"
        self.fails += 1
        log.warning("UI renderer not answering (%d/%d), MemAvailable=%dMB",
                    self.fails, FAILS_BEFORE_RESTART, mem_available_mb())
        if self.fails < FAILS_BEFORE_RESTART:
            return "fail"
        self.restarts += 1
        log.error("UI renderer dead (Aw-snap or hung) - restarting Chromium "
                  "(restart #%d since watchdog start)", self.restarts)
        self.restart()
        self.fails = 0
        self.cooldown_until = self.clock() + RESTART_COOLDOWN_S
        return "restart"


def main():
    logging.basicConfig(
        level=os.environ.get("BEO_LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S", stream=sys.stdout,
    )
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    wd = Watchdog()
    log.info("watching %s via %s every %ds", UI_URL_PREFIX, DEVTOOLS, CHECK_INTERVAL_S)
    time.sleep(60)  # first boot: give Chromium time to come up
    while True:
        try:
            wd.check()
        except Exception:
            log.exception("watchdog tick failed")  # never die on one bad tick
        time.sleep(CHECK_INTERVAL_S)


if __name__ == "__main__":
    main()
