#!/bin/bash
# =============================================================================
# BeoSound 5c Installer — Snapcast multi-room audio module
# =============================================================================
# Reproduces the manual multi-room setup:
#   - snapserver + snapclient packages
#   - ALSA loopback (snd-aloop) so beosound5c's "default" output is captured
#     by snapserver and streamed to snapclients in every room
#   - local snapclient playing to the DAC HAT
#   - snapweb (phone UI) if a .deb is available
#   - AirPlay receiver (shairport-sync, launched by snapserver)
#
# Run via:  sudo ./install/install.sh snapcast
#
# See system/README.md for the full architecture.
# =============================================================================

install_snapcast() {
    log_section "Installing Snapcast Multi-Room Audio"

    # ── Packages ──
    log_info "Installing snapserver and snapclient..."
    apt-get install -y snapserver snapclient shairport-sync
    # snapserver launches shairport-sync itself for the AirPlay stream.
    # The package's own service would take port 5000 and advertise a
    # second, separate "BeoSound" receiver — keep it off.
    systemctl disable --now shairport-sync 2>/dev/null || true

    # ── ALSA loopback module ──
    log_info "Configuring ALSA loopback (snd-aloop)..."
    cat > /etc/modules-load.d/snd-aloop.conf <<'EOF'
# Load the ALSA loopback driver at boot (beosound5c -> snapserver bridge)
snd-aloop
EOF
    modprobe snd-aloop || log_warn "Could not load snd-aloop now (reboot will)"

    # ── Route ALSA default output to the loopback ──
    if [ -f /etc/asound.conf ] && ! grep -q "Loopback" /etc/asound.conf; then
        log_warn "Existing /etc/asound.conf found — backing up to /etc/asound.conf.bak"
        cp /etc/asound.conf /etc/asound.conf.bak
    fi
    cp "$INSTALL_DIR/system/etc/asound.conf" /etc/asound.conf
    log_success "ALSA default output routed to hw:Loopback,0,0"

    # ── snapserver config ──
    if [ -f /etc/snapserver.conf ]; then
        cp /etc/snapserver.conf /etc/snapserver.conf.bak
    fi
    cp "$INSTALL_DIR/system/etc/snapserver.conf" /etc/snapserver.conf
    log_success "snapserver capturing hw:Loopback,1,0 (stream 'BeoSound')"

    # ── local snapclient (this room's output) ──
    local DEFAULT_DAC="hw:CARD=Pro,DEV=0"
    local SNAP_DAC="$DEFAULT_DAC"
    local SNAP_HOSTID
    SNAP_HOSTID=$(hostname)
    if [ -t 0 ]; then
        echo ""
        echo "Available ALSA playback devices:"
        aplay -l 2>/dev/null | grep '^card' || true
        echo ""
        read -p "Local snapclient output device [$DEFAULT_DAC]: " SNAP_DAC
        SNAP_DAC="${SNAP_DAC:-$DEFAULT_DAC}"
        read -p "Local snapclient hostID [$SNAP_HOSTID]: " input_hostid
        SNAP_HOSTID="${input_hostid:-$SNAP_HOSTID}"
    fi
    cat > /etc/default/snapclient <<EOF
SNAPCLIENT_OPTS="-h 127.0.0.1 -s $SNAP_DAC --hostID $SNAP_HOSTID --mixer software"
EOF
    log_success "Local snapclient -> $SNAP_DAC (hostID $SNAP_HOSTID)"

    # ── snapweb (optional phone UI served by snapserver on :1780) ──
    if [ ! -d /usr/share/snapweb ]; then
        local SNAPWEB_DEB
        SNAPWEB_DEB=$(ls "$INSTALL_DIR"/install/files/snapweb_*.deb 2>/dev/null | head -1)
        if [ -n "$SNAPWEB_DEB" ]; then
            dpkg -i "$SNAPWEB_DEB" && log_success "snapweb installed from $SNAPWEB_DEB"
        else
            log_info "Downloading snapweb 0.9.3..."
            local TMP_DEB=/tmp/snapweb.deb
            if wget -q -O "$TMP_DEB" \
                "https://github.com/badaix/snapweb/releases/download/v0.9.3/snapweb_0.9.3-1_all.deb"; then
                dpkg -i "$TMP_DEB" && log_success "snapweb installed"
                rm -f "$TMP_DEB"
            else
                log_warn "Could not download snapweb — phone UI unavailable"
                log_warn "(the on-device VOLUME view does not need it)"
            fi
        fi
    else
        log_info "snapweb already installed"
    fi

    # ── Write config.json volume section if not already snapcast ──
    if [ -f "$CONFIG_FILE" ]; then
        local cur_type
        cur_type=$(cfg_read '.volume.type')
        if [ "$cur_type" != "snapcast" ]; then
            local tmp
            tmp=$(mktemp)
            if jq --arg client "$SNAP_HOSTID" '
                .volume.type = "snapcast" |
                .volume.host = "127.0.0.1" |
                .volume.client = $client |
                .volume.max = (.volume.max // 100) |
                .player.type = "local" |
                .player.local.output_device = "default" |
                .player.local.mixer_control = "none"
                ' "$CONFIG_FILE" > "$tmp"; then
                mv "$tmp" "$CONFIG_FILE"; chmod 644 "$CONFIG_FILE"
                log_success "config.json: volume.type=snapcast (client $SNAP_HOSTID)"
            else
                rm -f "$tmp"; log_warn "Could not update config.json — set volume manually"
            fi
        fi
        # Add VOLUME menu entry (multi-room page) if missing
        if ! jq -e '.menu.VOLUME' "$CONFIG_FILE" >/dev/null 2>&1; then
            local tmp2
            tmp2=$(mktemp)
            if jq '.menu.VOLUME = {"url": "softarc/volume.html", "iframe_input": true, "volume_ring": true}' \
                "$CONFIG_FILE" > "$tmp2"; then
                mv "$tmp2" "$CONFIG_FILE"; chmod 644 "$CONFIG_FILE"
                log_success "config.json: VOLUME menu entry added"
            else
                rm -f "$tmp2"
            fi
        fi
    else
        log_warn "No $CONFIG_FILE yet — run the full install first, then re-run snapcast"
    fi

    # ── Extra Spotify Connect endpoints (BeoSound 2/3 -> streams 2/3) ──
    for n in 2 3; do
        local LR_DIR="/etc/beosound5c/librespot$n"
        if [ ! -f "$LR_DIR/config.yml" ]; then
            mkdir -p "$LR_DIR"
            cp "$INSTALL_DIR/system/etc/beosound5c/librespot$n/config.yml" "$LR_DIR/"
            chown -R "$INSTALL_USER":"$INSTALL_USER" "$LR_DIR"
            log_success "librespot$n config installed (BeoSound $n)"
        fi
    done
    # Graft the main instance's stored Spotify credentials into 2/3 —
    # Spotify apps only reliably list devices registered with the cloud,
    # and that requires a login. Each instance keeps its own device_id.
    local MAIN_STATE="/etc/beosound5c/librespot/state.json"
    if [ -f "$MAIN_STATE" ] && jq -e '.credentials' "$MAIN_STATE" >/dev/null 2>&1; then
        for n in 2 3; do
            local ST="/etc/beosound5c/librespot$n/state.json"
            [ -f "$ST" ] || echo '{}' > "$ST"
            if ! jq -e '.credentials' "$ST" >/dev/null 2>&1; then
                jq --slurpfile m "$MAIN_STATE" '.credentials = $m[0].credentials' \
                    "$ST" > "$ST.new" && mv "$ST.new" "$ST"
                chown "$INSTALL_USER":"$INSTALL_USER" "$ST"
                log_success "librespot$n: credentials grafted from main instance"
            fi
        done
    else
        log_warn "Main librespot has no stored credentials yet — pair BeoSound 1"
        log_warn "in the Spotify app first, then re-run 'install.sh snapcast'"
    fi

    systemctl enable beo-librespot2 beo-librespot3 2>/dev/null || true
    systemctl restart beo-librespot2 beo-librespot3 2>/dev/null || \
        log_warn "beo-librespot2/3 need 'install.sh services' first to install units"

    # ── Enable + start services ──
    systemctl enable snapserver snapclient
    systemctl restart snapserver snapclient || log_warn "snapcast services need a reboot (snd-aloop)"

    log_success "Snapcast multi-room setup complete"
    log_info "Other rooms: install snapclient and point it at this host:"
    log_info "  SNAPCLIENT_OPTS=\"-h $(hostname -I 2>/dev/null | awk '{print $1}') --hostID <room-name>\""
}
