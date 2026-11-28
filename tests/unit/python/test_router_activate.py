"""POST /router/activate picks a source by its id. It must NOT go through
the IR source-button map: config has spotify.source = "radio" (the remote's
RADIO button starts Spotify), so sending action "radio" as a button event
activated Spotify — which was already playing, so nothing happened."""
import asyncio

from router import EventRouter


def _router():
    r = EventRouter()
    for sid, state in (("spotify", "playing"), ("radio", "available")):
        s = r.registry.create_from_config(sid, set())
        s.state = state
        s.command_url = f"http://localhost/{sid}/command"
    r.registry._active_id = "spotify"
    r._source_buttons = {"radio": "spotify", "spotify": "beo6"}
    sent = []

    async def fwd(source, payload): sent.append((source.id, payload["action"]))
    async def noop(*a, **k): pass
    r._forward_to_source = fwd
    r._wake_screen = noop
    r._volume = None
    return r, sent


def test_activate_uses_source_id_not_button_map():
    r, sent = _router()
    assert asyncio.run(r.activate_source("radio")) is True
    assert sent == [("radio", "activate")]


def test_activate_stamps_action_ts():
    r, _ = _router()
    before = r._latest_action_ts
    asyncio.run(r.activate_source("radio"))
    assert r._latest_action_ts > before


def test_activate_already_playing_is_a_no_op():
    r, sent = _router()
    assert asyncio.run(r.activate_source("spotify")) is True
    assert sent == []


def test_activate_unknown_source():
    r, sent = _router()
    assert asyncio.run(r.activate_source("cd")) is False
    assert sent == []
