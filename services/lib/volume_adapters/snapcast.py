"""
Snapcast volume adapter — multi-room audio via snapserver JSON-RPC.

Setup this adapter is designed for:
  beosound5c plays to an ALSA loopback (asound.conf routes "default" to
  hw:Loopback,0,0), snapserver captures hw:Loopback,1,0 and streams to
  snapclients in each room.  The volume ring controls the *local* room's
  snapclient (identified by ``volume.client`` in config.json, matching the
  snapclient --hostID).  Other rooms are controlled via snapweb or the
  VOLUME view (softarc/volume.html).

Uses snapserver's TCP JSON-RPC control interface (default port 1705).
https://github.com/badaix/snapcast/blob/master/doc/json_rpc_api/control.md

Config (config.json "volume" section):
  type    – "snapcast"
  host    – snapserver host (default 127.0.0.1)
  port    – snapserver TCP JSON-RPC port (default 1705)
  client  – snapcast client id / hostID to control (default: this hostname)
  max     – max volume percentage
  mute_on_standby – mute the local client on power off (default false,
            matching the original hacked setup where standby was a no-op)
"""

import asyncio
import json
import logging
import socket

from .base import VolumeAdapter

logger = logging.getLogger("beo-router.volume.snapcast")

RPC_TIMEOUT = 1.0


class SnapcastVolume(VolumeAdapter):
    """Volume control of a single snapcast client via snapserver JSON-RPC."""

    def __init__(self, max_volume: int, host: str = "127.0.0.1",
                 port: int = 1705, client_id: str | None = None,
                 mute_on_standby: bool = False):
        super().__init__(max_volume, debounce_ms=50)
        self._host = host
        self._port = port
        self._client_id = client_id or socket.gethostname()
        self._mute_on_standby = mute_on_standby
        self._req_id = 0
        self._muted = False

    async def _rpc(self, method: str, params: dict) -> dict | None:
        """One-shot JSON-RPC request over TCP. Returns the result or None."""
        self._req_id += 1
        msg = json.dumps({
            "id": self._req_id,
            "jsonrpc": "2.0",
            "method": method,
            "params": params,
        }) + "\r\n"
        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(self._host, self._port), RPC_TIMEOUT)
            try:
                writer.write(msg.encode())
                await asyncio.wait_for(writer.drain(), RPC_TIMEOUT)
                # snapserver may push notifications on the same socket;
                # read lines until we see our response id
                while True:
                    line = await asyncio.wait_for(reader.readline(), RPC_TIMEOUT)
                    if not line:
                        return None
                    try:
                        resp = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    if resp.get("id") == self._req_id:
                        if "error" in resp:
                            logger.warning("snapserver error for %s: %s",
                                           method, resp["error"])
                            return None
                        return resp.get("result")
            finally:
                writer.close()
                try:
                    await writer.wait_closed()
                except Exception:
                    pass
        except Exception as e:
            logger.warning("snapserver RPC %s failed: %s", method, e)
            return None

    async def _apply_volume(self, volume: float) -> None:
        v = max(0, min(100, int(round(volume))))
        result = await self._rpc("Client.SetVolume", {
            "id": self._client_id,
            "volume": {"percent": v, "muted": False},
        })
        if result is not None:
            self._muted = False
            logger.info("-> snapcast client %s volume: %d%%", self._client_id, v)

    async def get_volume(self) -> float | None:
        result = await self._rpc("Client.GetStatus", {"id": self._client_id})
        if not result:
            return None
        try:
            vol = result["client"]["config"]["volume"]
            self._muted = bool(vol.get("muted", False))
            return float(vol.get("percent", 0))
        except (KeyError, TypeError):
            logger.warning("Unexpected Client.GetStatus shape: %s", result)
            return None

    async def _set_muted(self, muted: bool) -> None:
        current = await self.get_volume()
        await self._rpc("Client.SetVolume", {
            "id": self._client_id,
            "volume": {"percent": int(current if current is not None else 0),
                       "muted": muted},
        })
        self._muted = muted
        logger.info("-> snapcast client %s %s", self._client_id,
                    "muted" if muted else "unmuted")

    async def power_on(self) -> None:
        if self._mute_on_standby:
            await self._set_muted(False)

    async def power_off(self) -> None:
        # Optionally mute the local room on standby; snapserver keeps
        # streaming to other rooms, which are controlled independently.
        if self._mute_on_standby:
            await self._set_muted(True)

    async def is_on(self) -> bool:
        return not self._muted

    def is_on_cached(self) -> bool | None:
        return not self._muted
