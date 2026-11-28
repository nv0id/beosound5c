// Small fetch/render helpers shared by every tab. All paths are relative
// (/api/...) — nginx proxies them to the local services.
(function () {
    'use strict';
    const Beo = window.Beo = window.Beo || {};

    Beo.esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    async function json(resp) {
        if (!resp.ok) throw new Error(`${resp.status} ${resp.url}`);
        const t = await resp.text();
        return t ? JSON.parse(t) : {};
    }
    // Every request gives up after 6 s so one hung service can't tie up
    // the browser's handful of connections and stall the other tabs.
    const TIMEOUT_MS = 6000;
    function timedFetch(path, opts) {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
        return fetch(path, { ...opts, signal: ctl.signal }).then(json).finally(() => clearTimeout(t));
    }
    Beo.getJson = (path) => timedFetch(path, { cache: 'no-store' });
    Beo.postJson = (path, body) => timedFetch(path, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}) });

    // setInterval that never overlaps itself: skips a tick while the last run is still going.
    Beo.poller = (fn, ms) => {
        let busy = false;
        const tick = async () => { if (busy) return; busy = true; try { await fn(); } finally { busy = false; } };
        tick();
        const id = setInterval(tick, ms);
        return () => clearInterval(id);
    };

    // First tap arms the button for 3s, second tap runs fn.
    Beo.confirmTap = (el, label, fn) => {
        let armed = null;
        el.textContent = label;
        el.addEventListener('click', () => {
            if (armed) { clearTimeout(armed); armed = null; el.textContent = label;
                         el.classList.remove('armed'); fn(); return; }
            el.textContent = 'TAP AGAIN TO CONFIRM';
            el.classList.add('armed');
            armed = setTimeout(() => { armed = null; el.textContent = label;
                                       el.classList.remove('armed'); }, 3000);
        });
    };
})();
