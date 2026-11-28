"""When the local player switches from Spotify (go-librespot) to a radio
stream (mpv), it must not keep handing out the old Spotify track as
'current media' — the radio source re-posts /player/media on every router
resync, which put the Spotify album back on the PLAYING screen."""
import asyncio
import json

import players.local as local_mod
from players.local import LocalPlayer


class _FakeProc:
    def poll(self): return None
    stderr = None


def _media(player):
    resp = asyncio.run(player._handle_media(None))
    return json.loads(resp.body)


def test_radio_stream_clears_cached_spotify_media(monkeypatch):
    p = LocalPlayer()
    monkeypatch.setattr(local_mod.subprocess, "Popen", lambda *a, **k: _FakeProc())

    async def noop(*a, **k): return True
    monkeypatch.setattr(p, "trigger_output_on", noop)
    monkeypatch.setattr(p, "_kill_mpv", noop)
    monkeypatch.setattr(p._librespot, "pause", noop)

    # Spotify was playing and its track got cached
    p._active_backend = "librespot"
    p._current_playback_state = "playing"
    p._cached_media_data = {"title": "Personal", "artist": "Jaden Thompson"}
    assert _media(p).get("title") == "Personal"

    async def go():
        ok = await p.play(url="http://example.com/bbc_radio_fourfm.m3u8")
        if p._watcher_task:
            p._watcher_task.cancel()
        return ok
    assert asyncio.run(go())

    assert _media(p) == {}
