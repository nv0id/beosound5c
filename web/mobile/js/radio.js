// Radio browse item → what the phone list needs. Mirrors mapRadioItem in
// web/softarc/radio.html, but with proxy-relative favicon URLs.
(function () {
    'use strict';

    function mapRadioItem(item) {
        const kind = item.type === 'station' ? 'station' : 'category';
        let image = null, icon = null;
        if (kind === 'station') {
            if (item.favicon) image = '/api/radio/favicon?url=' + encodeURIComponent(item.favicon);
            else icon = 'ph-radio';
        } else if (item.image) {
            image = item.image;
        } else {
            icon = 'ph-' + (item.icon || 'folder');
        }
        return {
            key: item.path || item.id || item.stationuuid || item.name,
            name: item.name || '',
            subtitle: item.subtitle || (item.count ? `${item.count} stations` : ''),
            kind,
            path: item.path || item.id || '',
            stationuuid: item.stationuuid || null,
            image,
            icon,
        };
    }

    const api = { mapRadioItem };
    if (typeof module !== 'undefined') module.exports = api;
    if (typeof window !== 'undefined') window.Beo = Object.assign(window.Beo || {}, api);
})();
