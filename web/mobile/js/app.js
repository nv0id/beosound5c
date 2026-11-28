// Tab switching + the one shared snapcast connection.
(function () {
    'use strict';
    const Beo = window.Beo;
    const tabs = {};
    const snapListeners = [];
    let current = null;

    Beo.registerTab = (name, tab) => { tabs[name] = tab; };
    Beo.onSnap = (fn) => { snapListeners.push(fn); if (Beo.snap) fn(Beo.snap.state); };

    Beo.setStatus = (text, isError) => {
        const el = document.getElementById('status');
        el.textContent = text || '';
        el.className = isError ? 'error' : '';
    };

    function show(name) {
        if (!tabs[name] || name === current) return;
        if (current) { tabs[current].hide && tabs[current].hide(); }
        for (const el of document.querySelectorAll('.tab')) el.hidden = el.id !== `tab-${name}`;
        for (const b of document.querySelectorAll('#tabbar button')) b.classList.toggle('on', b.dataset.tab === name);
        current = name;
        try { localStorage.setItem('beo-tab', name); } catch (e) {}
        tabs[name].show && tabs[name].show();
        window.scrollTo(0, 0);
    }
    Beo.currentTab = () => current;

    Beo.start = () => {
        for (const [name, tab] of Object.entries(tabs)) tab.mount(document.getElementById(`tab-${name}`));
        for (const b of document.querySelectorAll('#tabbar button')) {
            if (!tabs[b.dataset.tab]) { b.hidden = true; continue; }
            b.addEventListener('click', () => show(b.dataset.tab));
        }
        Beo.snap = Beo.createSnapClient({
            url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/snap`,
            onState: (s) => snapListeners.forEach(fn => fn(s)),
            onStatus: Beo.setStatus,
        });
        let saved = null;
        try { saved = localStorage.getItem('beo-tab'); } catch (e) {}
        show(tabs[saved] ? saved : 'volume');
        // Stop tab polling while the phone is locked / app in background
        document.addEventListener('visibilitychange', () => {
            const t = tabs[current]; if (!t) return;
            if (document.hidden) { t.hide && t.hide(); } else { t.show && t.show(); }
        });
    };
})();
