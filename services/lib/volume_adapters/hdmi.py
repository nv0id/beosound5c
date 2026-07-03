"""
HDMI volume adapter — software volume on RPi HDMI1 audio output.

The RPi 5 has two micro-HDMI ports. HDMI0 drives the BS5 display (video only).
HDMI1 can be used as a digital audio output to an external DAC or receiver.

There is no hardware volume control on the HDMI output — this adapter uses
ALSA software volume via amixer.  The receiving device does the D/A conversion.

Requires ALSA config:  dtoverlay=vc4-kms-v3d in /boot/firmware/config.txt
                       (default on RPi OS Bookworm)

ALSA card name on RPi 5: "vc4hdmi1"
"""
"""

import os

from .local import LocalVolume


class HdmiVolume(LocalVolume):
    '''Volume control via ALSA software mixer on HDMI1.'''

    def __init__(self, max_volume: int, card: str | None = None,
                 control: str | None = None):
        super().__init__(
            max_volume,
            card=card or os.getenv("ALSA_CARD", "vc4hdmi1"),
            control=control or os.getenv("ALSA_CONTROL", "Playback"),
            label="HDMI1",
        )
"""

import socket
import json
import logging
from .local import LocalVolume

logger = logging.getLogger('beo-volume-hdmi')

class HdmiVolume(LocalVolume):
    def __init__(self, max_volume: int, card: str | None = None, control: str | None = None):
        super().__init__(max_volume, card="Loopback", control="Master", label="Snapcast")

    async def set_volume(self, volume: float):
        v = int(volume)
        # Using the ID 'raspberrypi1' which worked in your test
        msg = json.dumps({
            "id": 1,
            "jsonrpc": "2.0",
            "method": "Client.SetVolume",
            "params": {"id": "raspberrypi1", "volume": {"percent": v}}
        }) + "\n"
 
        try:
            # Connect to Snapcast's native control port
            with socket.create_connection(("127.0.0.1", 1705), timeout=0.2) as sock:
                sock.sendall(msg.encode())
            logger.info(f"Snapcast volume set to {v}%")
        except Exception as e:
            logger.error(f"Snapcast sync failed: {e}")

    async def get_volume(self) -> float:
        return 50.0

    async def unmute(self):
        pass

    async def mute(self):
        pass
