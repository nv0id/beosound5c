// Which BS5 sources the phone can switch between, and how to reach them.
(function () {
    'use strict';
    const SOURCE_PATHS = { spotify: '/api/spotify', radio: '/api/radio' };

    function buildSourceList(status) {
        const sources = (status && status.sources) || {};
        return Object.keys(SOURCE_PATHS)
            .filter(id => sources[id])
            .map(id => ({
                id,
                name: sources[id].name || id.toUpperCase(),
                active: id === status.active_source,
                state: sources[id].state,
            }));
    }

    const api = { SOURCE_PATHS, buildSourceList };
    if (typeof module !== 'undefined') module.exports = api;
    if (typeof window !== 'undefined') window.Beo = Object.assign(window.Beo || {}, api);
})();
