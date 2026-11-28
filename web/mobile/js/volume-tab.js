// VOLUME — one card per room: slider, %, mute. Live from snapserver.
(function () {
    'use strict';
    const Beo = window.Beo;
    let root = null;
    let dragging = null;   // room id whose slider is under the user's finger

    function card(r) {
        return `<div class="card room ${r.muted ? 'muted' : ''}" data-id="${Beo.esc(r.id)}">
            <div class="top">
                <span class="name">${Beo.esc(r.name)}</span>
                <span class="stream">${Beo.esc(r.muted ? 'MUTED' : Beo.streamLabel(r.stream))}</span>
            </div>
            <div class="controls">
                <button class="mute" aria-label="Mute"><i class="ph ${r.muted ? 'ph-speaker-slash' : 'ph-speaker-high'}"></i></button>
                <input type="range" min="0" max="100" step="1" value="${Math.round(r.percent)}"
                       style="--pct:${Math.round(r.percent)}%" aria-label="${Beo.esc(r.name)} volume">
                <span class="pct">${Math.round(r.percent)}</span>
            </div>
        </div>`;
    }

    function render(state) {
        if (!root) return;
        if (!state.rooms.length) {
            root.innerHTML = '<div class="empty">NO ROOMS FOUND</div>';
            root.dataset.sig = '';
            return;
        }
        // Rebuild when rooms come/go or get renamed; otherwise patch in place
        const sig = state.rooms.map(r => r.id + '\u0000' + r.name).join('\u0001');
        if (root.dataset.sig !== sig) {
            root.innerHTML = state.rooms.map(card).join('');
            root.dataset.sig = sig;
            return;
        }
        for (const r of state.rooms) {            // same rooms — patch in place
            if (r.id === dragging) continue;      // don't yank a slider mid-drag
            const el = root.querySelector(`.room[data-id="${CSS.escape(r.id)}"]`);
            if (!el) continue;
            const pct = Math.round(r.percent);
            el.classList.toggle('muted', r.muted);
            el.querySelector('.stream').textContent = r.muted ? 'MUTED' : Beo.streamLabel(r.stream);
            el.querySelector('.mute i').className = `ph ${r.muted ? 'ph-speaker-slash' : 'ph-speaker-high'}`;
            const s = el.querySelector('input');
            s.value = pct; s.style.setProperty('--pct', pct + '%');
            el.querySelector('.pct').textContent = pct;
        }
    }

    function roomFor(el) {
        const id = el.closest('.room')?.dataset.id;
        return Beo.snap.state.rooms.find(r => r.id === id);
    }

    Beo.registerTab('volume', {
        mount(el) {
            root = el;
            el.addEventListener('input', (e) => {
                if (e.target.type !== 'range') return;
                const room = roomFor(e.target); if (!room) return;
                dragging = room.id;
                room.percent = +e.target.value;
                e.target.style.setProperty('--pct', room.percent + '%');
                e.target.closest('.room').querySelector('.pct').textContent = room.percent;
                Beo.snap.setVolume(room);
            });
            const release = () => { dragging = null; };
            el.addEventListener('change', release);
            el.addEventListener('pointerup', release);
            el.addEventListener('touchend', release);
            el.addEventListener('click', (e) => {
                const btn = e.target.closest('.mute'); if (!btn) return;
                const room = roomFor(btn); if (!room) return;
                Beo.snap.setMute(room, !room.muted);
                render(Beo.snap.state);
            });
            Beo.onSnap(render);
        },
    });
})();
