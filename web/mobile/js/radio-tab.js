// RADIO — browse the radio service's categories and tap a station to play.
(function () {
    'use strict';
    const Beo = window.Beo;
    let root = null, stack = [{ path: '', name: 'RADIO' }], items = [], playing = null, loaded = false;

    function row(it, i) {
        const art = it.image
            ? `<img src="${Beo.esc(it.image)}" alt="" loading="lazy">`
            : `<i class="ph ${Beo.esc(it.icon)}"></i>`;
        const on = it.kind === 'station' && it.stationuuid === playing;
        return `<button class="row ${on ? 'active' : ''}" data-i="${i}">${art}
            <span class="label">${Beo.esc(it.name)}<span class="sub">${Beo.esc(on ? 'PLAYING' : it.subtitle)}</span></span>
            ${it.kind === 'category' ? '<i class="ph ph-caret-right"></i>' : ''}</button>`;
    }

    function render() {
        const here = stack[stack.length - 1];
        const back = stack.length > 1
            ? `<button class="row back"><i class="ph ph-caret-left"></i><span class="label">${Beo.esc(stack[stack.length - 2].name)}</span></button>` : '';
        root.innerHTML = `<h2>${Beo.esc(here.name.toUpperCase())}</h2>${back}` +
            (items.length ? items.map(row).join('') : '<div class="empty">NOTHING HERE</div>');
    }

    async function load() {
        const here = stack[stack.length - 1];
        root.innerHTML = `<h2>${Beo.esc(here.name.toUpperCase())}</h2><div class="empty">LOADING…</div>`;
        try {
            const data = await Beo.getJson('/api/radio/browse?path=' + encodeURIComponent(here.path));
            items = (data.items || []).map(Beo.mapRadioItem);
            loaded = true;
            render();
        } catch (e) {
            loaded = false;      // next visit to the tab tries again
            const back = stack.length > 1
                ? `<button class="row back"><i class="ph ph-caret-left"></i><span class="label">${Beo.esc(stack[stack.length - 2].name)}</span></button>` : '';
            root.innerHTML = `<h2>${Beo.esc(here.name.toUpperCase())}</h2>${back}` +
                '<button class="row retry"><i class="ph ph-arrows-clockwise"></i><span class="label">RADIO UNAVAILABLE — TAP TO RETRY</span></button>';
        }
    }

    Beo.registerTab('radio', {
        mount(el) {
            root = el;
            el.addEventListener('click', async (e) => {
                const btn = e.target.closest('.row'); if (!btn) return;
                if (btn.classList.contains('back')) { stack.pop(); load(); return; }
                if (btn.classList.contains('retry')) { load(); return; }
                const it = items[+btn.dataset.i]; if (!it) return;
                if (it.kind === 'category') { stack.push({ path: it.path, name: it.name }); load(); window.scrollTo(0, 0); return; }
                playing = it.stationuuid;
                render();
                try {
                    // The radio service resolves play_station against the list it
                    // browsed last (the kiosk may have browsed since) — re-browse ours first.
                    const here = stack[stack.length - 1];
                    await Beo.getJson('/api/radio/browse?path=' + encodeURIComponent(here.path));
                    const res = await Beo.postJson('/api/radio/command', { command: 'play_station', stationuuid: it.stationuuid });
                    if (res.status === 'error') throw new Error(res.message || 'error');
                } catch (err) { playing = null; render(); Beo.setStatus('COULD NOT PLAY STATION', true); }
            });
        },
        show() { if (!loaded) load(); },
    });
})();
