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

    // SYSTEM info runs several blocking subprocesses inside beo-input (which
    // also drives the BS5 wheel), so it's fetched on open and once a minute only.
    let systemHtml = null, systemAt = 0;
    async function systemCard() {
        if (!systemHtml || Date.now() - systemAt > 60000) {
            systemAt = Date.now();
            systemHtml = await section('SYSTEM', async () => {
                const s = await Beo.postJson('/api/input/webhook', { command: 'status' });
                return dl(SYSTEM_KEYS.map(([k, label]) => [label, s[k]]));
            });
        }
        return systemHtml;
    }

    // Each card renders as soon as its own request settles, so one slow
    // service doesn't hold the others on LOADING.
    const CARDS = [
        () => systemCard(),
        () => section('AUDIO', async () => {
            const r = await Beo.getJson('/api/router/status');
            const m = r.media || {};
            return dl([['SOURCE', r.active_source_name || r.active_source || 'NONE'],
                       ['NOW PLAYING', [m.artist, m.title].filter(Boolean).join(' — ')],
                       ['VOLUME', r.volume], ['OUTPUT', r.output_device]]);
        }),
        () => section('PLAYER', async () => dl(scalars(await Beo.getJson('/api/player/status')))),
        () => section('SPOTIFY', async () => dl(scalars(await Beo.getJson('/api/spotify/status')))),
    ];

    function refresh() {
        if (!cardsEl) return Promise.resolve();
        if (cardsEl.children.length !== CARDS.length) {
            cardsEl.innerHTML = ['SYSTEM', 'AUDIO', 'PLAYER', 'SPOTIFY']
                .map(t => `<div>${card(t, '<div class="empty">LOADING…</div>')}</div>`).join('');
        }
        return Promise.all(CARDS.map((fn, i) => fn().then(html => {
            if (cardsEl.children[i]) cardsEl.children[i].innerHTML = html;
        })));
    }

    function restart(target, btn) {
        Beo.postJson('/api/input/webhook', { command: 'restart', params: { target } })
            .then(() => { btn.textContent = target === 'system' ? 'REBOOTING…' : 'RESTARTING…'; })
            .catch(() => Beo.setStatus('RESTART FAILED', true));
    }

    Beo.registerTab('system', {
        mount(el) {
            el.innerHTML = '<div class="cards"></div>' +
                '<h2>ACTIONS</h2><button class="btn" data-t="all"></button><button class="btn" data-t="system"></button>';
            cardsEl = el.querySelector('.cards');
            const [svc, boot] = el.querySelectorAll('.btn');
            Beo.confirmTap(svc, 'RESTART SERVICES', () => restart('all', svc));
            Beo.confirmTap(boot, 'REBOOT', () => restart('system', boot));
        },
        show() { systemHtml = null; if (poll) poll(); poll = Beo.poller(refresh, 10000); },
        hide() { if (poll) poll(); poll = null; },
    });
})();
