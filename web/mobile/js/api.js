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
    Beo.getJson = (path) => fetch(path, { cache: 'no-store' }).then(json);
    Beo.postJson = (path, body) => fetch(path, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}) }).then(json);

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
