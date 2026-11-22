// Camera Overlay Manager for BeoSound 5c
// Fullscreen live camera view (GO on the SECURITY page, or HA-triggered).
//
// Cameras are discovered from beo-input's /camera/list (UniFi Protect).
// Each camera plays live video: beo-input remuxes the camera's RTSPS
// stream to HLS (ffmpeg -c copy) and hls.min.js plays it. If video fails
// (ffmpeg missing, stream error), the feed falls back to 1s snapshot
// polling. Legacy HA entity cameras (AppConfig.cameras) still work.

const CameraOverlayManager = {
    isActive: false,
    overlayElement: null,
    timeoutId: null,
    refreshIntervalId: null,
    currentData: null,
    cameras: [],
    players: {},          // cam id -> Hls instance
    hlsRetries: {},       // cam id -> retry count
    // Bumped on every show()/hide(). Async work (camera discovery, HLS
    // retry timers) captures it and bails if it no longer matches, so a
    // quick dismiss/re-show can't leave an orphaned Hls player decoding
    // into a detached <video> (each one holds a decoder + buffers).
    session: 0,

    // Configuration
    config: {
        autoTimeoutMs: 60000,     // auto-dismiss (video: give it a minute)
        fadeTransitionMs: 300,
        refreshIntervalMs: 1000,  // snapshot fallback refresh
        hlsMaxRetries: 10,        // playlist warm-up / error retries
        get base() {
            return `http://${location.hostname || 'localhost'}:8767`;
        }
    },

    // Legacy fallback cameras (HA entities) if Protect discovery is empty
    get defaultCameras() {
        return window.AppConfig?.cameras || [];
    },

    // Button action definitions - matches physical BeoSound 5 button bar
    actions: {
        left: { label: 'Open door', icon: '«', action: 'open_door' },
        right: { label: 'Open/Close gate', icon: '»', action: 'toggle_gate' },
        go: { label: 'Dismiss', icon: 'GO', action: 'dismiss' }
    },

    init() {
        this.createOverlayElement();
    },

    createOverlayElement() {
        this.overlayElement = document.createElement('div');
        this.overlayElement.id = 'camera-overlay';
        this.overlayElement.innerHTML = `
            <div class="camera-overlay-content">
                <div class="camera-header">
                    <div class="camera-live-indicator">
                        <span class="camera-live-dot"></span>
                        <span class="camera-live-text">LIVE</span>
                    </div>
                </div>
                <div class="camera-feeds-dual" id="camera-feeds"></div>
                <div class="camera-nav-hint">
                    <span><span class="camera-key">GO</span> Dismiss</span>
                </div>
            </div>
        `;
        document.body.appendChild(this.overlayElement);
    },

    async show(data = {}) {
        if (!this.overlayElement) {
            this.init();
        }

        // Re-show while already open (HA trigger + GO press): tear down the
        // current players first, buildFeeds() would otherwise overwrite
        // this.players[id] and leak the old instances.
        if (this.isActive) this.teardownPlayers();

        const session = ++this.session;
        this.currentData = data;
        this.isActive = true;

        // Cameras: explicit > UniFi Protect discovery > legacy AppConfig
        const cameras = data.cameras ? data.cameras : await this.discoverCameras();
        if (session !== this.session || !this.isActive) return;  // dismissed/re-shown meanwhile
        this.cameras = cameras;

        this.buildFeeds(session);
        this.overlayElement.classList.add('visible');
        this.startTimeout();

        console.log(`[CAMERA] Overlay shown with ${this.cameras.length} cameras`);
        if (window.uiStore?.logWebsocketMessage) {
            window.uiStore.logWebsocketMessage(
                `Camera overlay: ${this.cameras.map(c => c.title).join(', ')}`);
        }
    },

    async discoverCameras() {
        try {
            const resp = await fetch(`${this.config.base}/camera/list`);
            const list = await resp.json();
            if (Array.isArray(list) && list.length) {
                return list.map(c => ({ id: c.id, title: c.name }));
            }
        } catch (e) {
            console.warn('[CAMERA] Protect discovery failed:', e);
        }
        return this.defaultCameras;
    },

    buildFeeds(session) {
        const feeds = this.overlayElement.querySelector('#camera-feeds');
        feeds.innerHTML = this.cameras.map((cam, i) => `
            <div class="camera-feed-wrapper">
                <div class="camera-feed-label">${this.escapeHtml(cam.title || '')}</div>
                <div class="camera-feed-container" data-camera="${i}">
                    <video class="camera-feed" muted autoplay playsinline
                           style="display:none;width:100%;height:100%;object-fit:cover;"></video>
                    <img class="camera-feed" style="display:none;" alt="">
                    <div class="camera-loading">Loading...</div>
                </div>
            </div>
        `).join('');

        this.cameras.forEach((cam, i) => {
            const container = feeds.querySelector(`[data-camera="${i}"]`);
            // Protect cameras (have an id) get live video; HA entities get snapshots
            if (cam.id && window.Hls && !window.EmulatorModeManager?.isActive) {
                this.hlsRetries[cam.id] = 0;
                this.startVideo(container, cam, session);
            } else {
                this.startSnapshots(container, cam);
            }
        });
    },

    // ── Live video via HLS ──

    startVideo(container, cam, session) {
        if (!this.isActive || session !== this.session) return;
        const video = container.querySelector('video');
        const loading = container.querySelector('.camera-loading');
        const url = `${this.config.base}/camera/hls/${encodeURIComponent(cam.id)}/playlist.m3u8`;

        const hls = new Hls({
            liveSyncDurationCount: 2,     // stay close to the live edge
            maxBufferLength: 10,
            maxMaxBufferLength: 20,
            backBufferLength: 4,          // default is Infinity on live
                                          // streams — unbounded RAM growth
            manifestLoadingMaxRetry: 0,   // we do our own retrying
        });
        this.players[cam.id] = hls;

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
            loading.style.display = 'none';
            video.style.display = 'block';
            video.play().catch(() => {});
        });
        hls.on(Hls.Events.ERROR, (evt, errData) => {
            if (!errData.fatal) return;
            hls.destroy();
            if (this.players[cam.id] === hls) delete this.players[cam.id];
            const tries = ++this.hlsRetries[cam.id];
            if (tries <= this.config.hlsMaxRetries && this.isActive && session === this.session) {
                // ffmpeg warming up (503s) — retry shortly
                loading.textContent = 'Connecting…';
                loading.style.display = 'flex';
                setTimeout(() => this.startVideo(container, cam, session), 1500);
            } else {
                console.warn(`[CAMERA] HLS failed for ${cam.title} — snapshot fallback`);
                video.style.display = 'none';
                this.startSnapshots(container, cam);
            }
        });

        hls.loadSource(url);
        hls.attachMedia(video);
    },

    // ── Snapshot fallback / legacy HA path ──

    startSnapshots(container, cam) {
        this.loadCameraSnapshot(container, cam);
        if (!this.refreshIntervalId) {
            this.refreshIntervalId = setInterval(() => {
                if (!this.isActive) return;
                const feeds = this.overlayElement.querySelectorAll('.camera-feed-container');
                this.cameras.forEach((c, i) => {
                    // only refresh containers in snapshot mode (no live player)
                    const cont = feeds[i];
                    if (cont && !this.players[c.id] &&
                        cont.querySelector('video').style.display === 'none') {
                        this.loadCameraSnapshot(cont, c);
                    }
                });
            }, this.config.refreshIntervalMs);
        }
    },

    loadCameraSnapshot(container, cam) {
        const img = container.querySelector('img.camera-feed');
        const loading = container.querySelector('.camera-loading');

        // Emulator mode: mock images
        if (window.EmulatorModeManager?.isActive) {
            img.src = window.EmulatorModeManager.getMockCameraUrl(cam.title);
            loading.style.display = 'none';
            img.style.display = 'block';
            return;
        }

        let url = `${this.config.base}/camera/snapshot`;
        url += cam.id ? `?id=${encodeURIComponent(cam.id)}`
                      : `?entity=${encodeURIComponent(cam.entity || '')}`;
        url += `&t=${Date.now()}`;

        const newImg = new Image();
        newImg.onload = () => {
            img.src = newImg.src;
            loading.style.display = 'none';
            img.style.display = 'block';
        };
        newImg.onerror = () => {
            if (window.AppConfig?.demo?.autoDetect && window.EmulatorModeManager &&
                !window.EmulatorModeManager.isActive) {
                window.EmulatorModeManager.activate('camera unavailable');
                img.src = window.EmulatorModeManager.getMockCameraUrl(cam.title);
                loading.style.display = 'none';
                img.style.display = 'block';
                return;
            }
            loading.textContent = 'Unavailable';
            loading.style.display = 'flex';
            img.style.display = 'none';
        };
        newImg.src = url;
    },

    stopCameraRefresh() {
        if (this.refreshIntervalId) {
            clearInterval(this.refreshIntervalId);
            this.refreshIntervalId = null;
        }
    },

    hide() {
        if (!this.isActive) return;

        this.isActive = false;
        this.session++;           // invalidate pending retries/discovery
        this.clearTimeout();
        this.teardownPlayers();

        this.overlayElement.classList.remove('visible');
        this.overlayElement.querySelectorAll('img.camera-feed').forEach(img => {
            img.src = '';
        });
        this.overlayElement.querySelectorAll('video.camera-feed').forEach(v => {
            v.pause();
            v.removeAttribute('src');
        });

        console.log('[CAMERA] Overlay hidden');
        if (window.uiStore?.logWebsocketMessage) {
            window.uiStore.logWebsocketMessage('Camera overlay dismissed');
        }
    },

    // Destroy players + snapshot timer and tell beo-input to stop the
    // remuxes (frees VPN bandwidth now instead of waiting for the reaper).
    teardownPlayers() {
        this.stopCameraRefresh();
        for (const [id, hls] of Object.entries(this.players)) {
            try { hls.destroy(); } catch (e) { /* ignore */ }
            fetch(`${this.config.base}/camera/hls/${encodeURIComponent(id)}/stop`)
                .catch(() => {});
        }
        this.players = {};
        this.hlsRetries = {};
    },

    startTimeout() {
        this.clearTimeout();
        this.timeoutId = setTimeout(() => {
            console.log('[CAMERA] Auto-timeout reached');
            this.handleAction('timeout');
        }, this.config.autoTimeoutMs);
    },

    clearTimeout() {
        if (this.timeoutId) {
            clearTimeout(this.timeoutId);
            this.timeoutId = null;
        }
    },

    handleAction(button) {
        if (!this.isActive) return false;

        const actionDef = this.actions[button];
        if (!actionDef && button !== 'timeout') {
            return false;
        }

        console.log(`[CAMERA] Action: ${button}`);

        // GO and timeout dismiss the overlay
        // Left/right send webhook but keep overlay open
        if (button === 'go' || button === 'timeout') {
            this.hide();
        } else {
            this.sendWebhook(button);
        }

        return true;
    },

    sendWebhook(button) {
        const webhookUrl = AppConfig.webhookUrl;
        const payload = {
            device_type: 'Panel',
            panel_context: 'camera_overlay',
            button: button,
            id: '1'
        };

        console.log(`[CAMERA] Sending webhook: ${button}`);
        fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        })
        .then(response => {
            console.log(response.ok
                ? `[CAMERA] Webhook sent successfully: ${button}`
                : `[CAMERA] Webhook failed: HTTP ${response.status}`);
        })
        .catch(error => {
            console.log(`[CAMERA] Webhook error: ${error.message}`);
        });
    },

    escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        }[c]));
    }
};

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    CameraOverlayManager.init();
});

// Make available globally
window.CameraOverlayManager = CameraOverlayManager;
