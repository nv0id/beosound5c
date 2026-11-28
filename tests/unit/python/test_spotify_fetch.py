"""fetch.py must use Spotify's Feb-2026 playlist API (/items, items[].item)."""
import io
import json
import sys
from pathlib import Path

import pytest

# fetch.py puts the spotify dir on sys.path and imports a module named
# `auth`, which clashes with other sources' auth modules — import it, then
# undo both so later tests (e.g. plex) get their own.
_SPOTIFY = str(Path(__file__).resolve().parents[3] / "services" / "sources" / "spotify")
_saved_path, _saved_auth = list(sys.path), sys.modules.pop("auth", None)
sys.path.insert(0, _SPOTIFY)
import fetch  # noqa: E402
sys.path[:] = _saved_path
sys.modules.pop("auth", None)
if _saved_auth is not None:
    sys.modules["auth"] = _saved_auth


def _track(i):
    return {"name": f"Song {i}", "id": f"t{i}", "uri": f"spotify:track:t{i}",
            "artists": [{"name": "Artist"}], "is_local": False,
            "external_urls": {"spotify": f"https://open.spotify.com/track/t{i}"},
            "album": {"images": [{"url": "https://i.scdn.co/x.jpg"}]}}


@pytest.fixture
def fake_api(monkeypatch):
    calls = []

    def urlopen(req, timeout=10):
        url = req.full_url
        calls.append(url)
        if "/tracks" in url and "/me/tracks" not in url:
            raise fetch.urllib.error.HTTPError(url, 403, "Forbidden", {}, None)
        body = {"items": [{"item": _track(1)}, {"item": _track(2)}, {"item": None}], "next": None}

        class R(io.BytesIO):
            def __enter__(self): return self
            def __exit__(self, *a): return False
        return R(json.dumps(body).encode())

    monkeypatch.setattr(fetch.urllib.request, "urlopen", urlopen)
    return calls


def test_playlist_tracks_use_items_endpoint(fake_api):
    tracks = fetch.fetch_playlist_tracks("tok", "pl1")
    assert fake_api[0].startswith("https://api.spotify.com/v1/playlists/pl1/items")
    assert [t["id"] for t in tracks] == ["t1", "t2"]


def test_playlist_track_fields(fake_api):
    t = fetch.fetch_playlist_tracks("tok", "pl1")[0]
    assert t == {"name": "Song 1", "artist": "Artist", "id": "t1", "uri": "spotify:track:t1",
                 "url": "https://open.spotify.com/track/t1", "image": "https://i.scdn.co/x.jpg"}
