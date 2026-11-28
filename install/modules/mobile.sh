#!/bin/bash
# =============================================================================
# BeoSound 5c Installer — phone web app (http://beosound.home/)
# =============================================================================
# nginx on :80 serving web/mobile/ and proxying /api/* to local services.
# Leaves snapserver/snapweb (:1780) untouched.
#
# Run via:  sudo ./install/install.sh mobile
# Then add a DNS host record on the router: beosound.home -> this pi's IP.
# =============================================================================

install_mobile() {
    log_section "Installing phone web app (nginx)"

    if ! command -v nginx >/dev/null 2>&1; then
        apt-get update
        apt-get install -y nginx-light 2>/dev/null || apt-get install -y nginx
    fi

    local SITE=/etc/nginx/sites-available/beosound-mobile
    sed "s#__INSTALL_DIR__#$INSTALL_DIR#g" \
        "$INSTALL_DIR/system/etc/nginx/beosound-mobile.conf" > "$SITE"
    ln -sf "$SITE" /etc/nginx/sites-enabled/beosound-mobile
    rm -f /etc/nginx/sites-enabled/default

    # 1GB pi: one worker is plenty for a handful of phones
    sed -i 's/^\s*worker_processes\s\+[^;]*;/worker_processes 1;/' /etc/nginx/nginx.conf

    # nginx runs as www-data and must be able to walk into the repo
    local d="$INSTALL_DIR"
    while [ "$d" != "/" ]; do
        if ! sudo -u www-data test -x "$d"; then
            chmod o+x "$d" && log_info "chmod o+x $d (so nginx can read web/mobile)"
        fi
        d=$(dirname "$d")
    done

    if nginx -t; then
        systemctl enable nginx >/dev/null 2>&1
        systemctl restart nginx
        log_success "Phone app on http://$(hostname -I 2>/dev/null | awk '{print $1}')/"
        log_info "Add a router DNS record: beosound.home -> $(hostname -I 2>/dev/null | awk '{print $1}')"
    else
        log_error "nginx config test failed — site not enabled"
        rm -f /etc/nginx/sites-enabled/beosound-mobile
        return 1
    fi
}
