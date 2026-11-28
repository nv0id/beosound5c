// SYSTEM — status cards plus restart / reboot (tap twice to confirm).
(function () {
    'use strict';
    const Beo = window.Beo;
    let cardsEl = null, poll = null;

    const SYSTEM_KEYS = [['hostname', 'HOST'], ['ip_address', 'IP'], ['uptime', 'UPTIME'],
                         ['cpu_temp', 'CPU TEMP'], ['memory', 'MEMORY'], ['git_tag', 'VERSION'], ['screen', 'SCREEN']];

    // [[label, value]] → <dl>. Skips empty values.
    function dl(pairs) {
        const rows = pairs.filter(([, v]) => v !== null && v !== undefined && v !== '')
            .map(([k, v]) => `<dt>${Beo.esc(k)}</dt><dd>${Beo.esc(v)}</dd>`).join('');
        return rows ? `<dl>${rows}</dl>` : '<div class="empty">NO DATA</div>';
    }
    // Every scalar at the top level of an object, labelled from its key.
    function scalars(obj) {
        return Object.entries(obj || {})
            .filter(([, v]) => v === null || ['string', 'number', 'boolean'].includes(typeof v))
            .map(([k, v]) => [k.replace(/_/g, ' ').toUpperCase(), typeof v === 'boolean' ? (v ? 'YES' : 'NO') : v]);
    }
    function card(title, body) { return `<h2>${Beo.esc(title)}</h2><div class="card">${body}</div>`; }
    const unavailable = '<div class="empty">UNAVAILABLE</div>';

    async function section(title, fn) {
        try { return card(title, await fn()); } catch (e) { return card(title, unavailable); }
    }

    async function refresh() {
        const parts = await Promise.all([
            section('SYSTEM', async () => {
                const s = await Beo.postJson('/api/input/webhook', { command: 'status' });
                return dl(SYSTEM_KEYS.map(([k, label]) => [label, s[k]]));
            }),
            section('AUDIO', async () => {
                const r = await Beo.getJson('/api/router/status');
                const m = r.media || {};
                return dl([['SOURCE', r.active_source_name || r.active_source || 'NONE'],
                           ['NOW PLAYING', [m.artist, m.title].filter(Boolean).join(' — ')],
                           ['VOLUME', r.volume], ['OUTPUT', r.output_device]]);
            }),
            section('PLAYER', async () => dl(scalars(await Beo.getJson('/api/player/status')))),
            section('SPOTIFY', async () => dl(scalars(await Beo.getJson('/api/spotify/status')))),
        ]);
        if (cardsEl) cardsEl.innerHTML = parts.join('');
    }

    function restart(target, btn) {
        Beo.postJson('/api/input/webhook', { command: 'restart', params: { target } })
            .then(() => { btn.textContent = target === 'system' ? 'REBOOTING…' : 'RESTARTING…'; })
            .catch(() => Beo.setStatus('RESTART FAILED', true));
    }

    Beo.registerTab('system', {
        mount(el) {
            el.innerHTML = '<div class="cards"><div class="empty">LOADING…</div></div>' +
                '<h2>ACTIONS</h2><button class="btn" data-t="all"></button><button class="btn" data-t="system"></button>';
            cardsEl = el.querySelector('.cards');
            const [svc, boot] = el.querySelectorAll('.btn');
            Beo.confirmTap(svc, 'RESTART SERVICES', () => restart('all', svc));
            Beo.confirmTap(boot, 'REBOOT', () => restart('system', boot));
        },
        show() { refresh(); poll = setInterval(refresh, 10000); },
        hide() { clearInterval(poll); poll = null; },
    });
})();
