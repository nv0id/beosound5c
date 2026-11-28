// SOURCES — what the BS5 itself plays (Spotify / Radio), and which stream
// each room listens to (BeoSound 1/2/3, AirPlay).
(function () {
    'use strict';
    const Beo = window.Beo;
    const ICONS = { spotify: 'ph-spotify-logo', radio: 'ph-radio' };
    let bsEl = null, roomsEl = null, poll = null, list = [], nowPlaying = '';

    function renderBs() {
        if (!list.length) { bsEl.innerHTML = '<div class="empty">BEOSOUND 5 UNAVAILABLE</div>'; return; }
        bsEl.innerHTML = list.map(s => `
            <button class="row ${s.active ? 'active' : ''}" data-src="${Beo.esc(s.id)}">
                <i class="ph ${ICONS[s.id] || 'ph-music-notes'}"></i>
                <span class="label">${Beo.esc(s.name.toUpperCase())}
                    <span class="sub">${s.active ? Beo.esc(nowPlaying || s.state.toUpperCase()) : ''}</span></span>
            </button>`).join('');
    }

    async function refreshBs() {
        try {
            const st = await Beo.getJson('/api/router/status');
            list = Beo.buildSourceList(st);
            const m = st.media || {};
            nowPlaying = [m.artist, m.title].filter(Boolean).join(' — ');
        } catch (e) { list = []; }
        renderBs();
    }

    function renderRooms(state) {
        if (!roomsEl) return;
        if (!state.rooms.length) { roomsEl.innerHTML = '<div class="empty">NO ROOMS FOUND</div>'; return; }
        roomsEl.innerHTML = state.rooms.map(r => `
            <div class="card room-src" data-group="${Beo.esc(r.groupId)}">
                <div class="label">${Beo.esc(r.name)}</div>
                <div class="chips">${state.streams.map(s => `
                    <button class="chip ${s === r.stream ? 'on' : ''}" data-stream="${Beo.esc(s)}">${Beo.esc(Beo.streamLabel(s))}</button>`).join('')}
                </div>
            </div>`).join('');
    }

    Beo.registerTab('sources', {
        mount(el) {
            el.innerHTML = '<h2>BEOSOUND 5 SOURCE</h2><div class="bs"></div><h2>ROOMS</h2><div class="rooms"></div>';
            bsEl = el.querySelector('.bs');
            roomsEl = el.querySelector('.rooms');
            bsEl.addEventListener('click', async (e) => {
                const row = e.target.closest('[data-src]'); if (!row) return;
                const id = row.dataset.src;
                list = list.map(s => ({ ...s, active: s.id === id }));   // optimistic
                renderBs();
                try { await Beo.postJson(Beo.SOURCE_PATHS[id] + '/command', { action: 'activate' }); }
                catch (err) { Beo.setStatus('COULD NOT SWITCH SOURCE', true); }
                setTimeout(refreshBs, 800);
            });
            roomsEl.addEventListener('click', (e) => {
                const chip = e.target.closest('.chip'); if (!chip) return;
                Beo.snap.setStream(chip.closest('[data-group]').dataset.group, chip.dataset.stream);
            });
            Beo.onSnap(renderRooms);
        },
        show() { refreshBs(); poll = setInterval(refreshBs, 5000); },
        hide() { clearInterval(poll); poll = null; },
    });
})();
