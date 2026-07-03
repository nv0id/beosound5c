#!/usr/bin/env python3
"""Camera proxy server — stdlib only.

Serves camera snapshots to softarc/security.html, keeping credentials
out of the browser. Two providers:

UniFi Protect (preferred when PROTECT_HOST is set):
    Uses the official Protect Integration API (UniFi OS 4+ / Protect 5+)
    with an API key. Create the key in Protect -> Settings -> Control
    Plane -> Integrations -> API keys.

    Env (from /etc/beosound5c/secrets.env):
      PROTECT_HOST     e.g. https://uck.remote.example  (or IP / VPN addr)
      PROTECT_API_KEY  the API key
      PROTECT_VERIFY_TLS  "1" to verify TLS (default off — self-signed cert)

Home Assistant (legacy fallback):
      HA_URL, HA_TOKEN — proxies /api/camera_proxy/<entity>

Endpoints:
    /camera/list                      → JSON [{id, name}] (Protect only)
    /camera/snapshot?id=<camera-id>   → JPEG via Protect
    /camera/snapshot?entity=<entity>  → JPEG via Home Assistant
"""
import json
import os
import ssl
import urllib.request
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, quote

HA_URL = os.getenv('HA_URL', 'http://homeassistant.local:8123')
HA_TOKEN = os.getenv('HA_TOKEN', '')
PROTECT_HOST = os.getenv('PROTECT_HOST', '').rstrip('/')
PROTECT_API_KEY = os.getenv('PROTECT_API_KEY', '')
PROTECT_VERIFY_TLS = os.getenv('PROTECT_VERIFY_TLS', '0') == '1'
TIMEOUT = 10

if PROTECT_VERIFY_TLS:
    SSL_CTX = ssl.create_default_context()
else:
    SSL_CTX = ssl._create_unverified_context()


def protect_request(path):
    """GET a Protect Integration API path, return (bytes, content_type)."""
    url = f'{PROTECT_HOST}/proxy/protect/integration/v1{path}'
    req = urllib.request.Request(url)
    req.add_header('X-API-KEY', PROTECT_API_KEY)
    req.add_header('Accept', '*/*')
    with urllib.request.urlopen(req, timeout=TIMEOUT, context=SSL_CTX) as resp:
        return resp.read(), resp.headers.get('Content-Type', 'application/octet-stream')


class CameraProxyHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        print(f"[CAMERA] {args[0]}")

    def _send(self, code, content, content_type='application/json'):
        self.send_response(code)
        self.send_header('Content-Type', content_type)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Cache-Control', 'no-cache')
        self.end_headers()
        self.wfile.write(content)

    def _send_error_json(self, e):
        self._send(500, json.dumps({'error': str(e)}).encode())

    def do_GET(self):
        parsed = urlparse(self.path)
        params = parse_qs(parsed.query)

        if parsed.path == '/camera/list':
            self.camera_list()
        elif parsed.path in ('/camera/snapshot', '/camera/stream'):
            # /camera/stream: MJPEG not implemented — serves a snapshot
            cam_id = params.get('id', [None])[0]
            entity = params.get('entity', [None])[0]
            if cam_id and PROTECT_HOST:
                self.protect_snapshot(cam_id)
            elif entity:
                self.ha_snapshot(entity)
            else:
                self._send(400, b'{"error": "need id= (protect) or entity= (HA)"}')
        else:
            self.send_error(404, 'Not Found')

    def camera_list(self):
        """List cameras. Protect: live from the API. HA: not supported."""
        if not PROTECT_HOST:
            self._send(200, b'[]')
            return
        try:
            raw, _ = protect_request('/cameras')
            cameras = json.loads(raw)
            out = [{
                'id': c.get('id'),
                'name': c.get('name') or c.get('id'),
                'state': c.get('state', 'UNKNOWN'),
            } for c in cameras]
            self._send(200, json.dumps(out).encode())
        except Exception as e:
            print(f"[ERROR] camera_list: {e}")
            self._send_error_json(e)

    def protect_snapshot(self, cam_id):
        try:
            content, ctype = protect_request(
                f'/cameras/{quote(cam_id)}/snapshot?highQuality=false')
            self._send(200, content, ctype or 'image/jpeg')
        except Exception as e:
            print(f"[ERROR] protect_snapshot {cam_id}: {e}")
            self._send_error_json(e)

    def ha_snapshot(self, entity):
        try:
            req = urllib.request.Request(f'{HA_URL}/api/camera_proxy/{quote(entity)}')
            if HA_TOKEN:
                req.add_header('Authorization', f'Bearer {HA_TOKEN}')
            with urllib.request.urlopen(req, timeout=TIMEOUT) as response:
                self._send(200, response.read(),
                           response.headers.get('Content-Type', 'image/jpeg'))
        except Exception as e:
            print(f"[ERROR] ha_snapshot {entity}: {e}")
            self._send_error_json(e)


if __name__ == '__main__':
    port = 8767
    print(f'Camera proxy starting on http://0.0.0.0:{port}')
    if PROTECT_HOST:
        print(f'Provider: UniFi Protect @ {PROTECT_HOST} '
              f'(API key {"set" if PROTECT_API_KEY else "NOT SET"}, '
              f'TLS verify {"on" if PROTECT_VERIFY_TLS else "off"})')
    else:
        print(f'Provider: Home Assistant @ {HA_URL} '
              f'(token {"set" if HA_TOKEN else "NOT SET"})')

    server = ThreadingHTTPServer(('0.0.0.0', port), CameraProxyHandler)
    server.serve_forever()
