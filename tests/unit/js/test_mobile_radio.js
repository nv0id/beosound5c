/**
 * Tests for web/mobile/js/radio.js
 * Run with: node --test tests/unit/js/test_mobile_radio.js
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { mapRadioItem } = require('../../../web/mobile/js/radio.js');

describe('mapRadioItem', () => {
    it('maps a station with a favicon to the proxied favicon URL', () => {
        const m = mapRadioItem({ type: 'station', name: 'BBC 6 Music', stationuuid: 'u1',
                                 favicon: 'https://x.com/a b.png', subtitle: 'alt · MP3 128k' });
        assert.equal(m.kind, 'station');
        assert.equal(m.stationuuid, 'u1');
        assert.equal(m.image, '/api/radio/favicon?url=' + encodeURIComponent('https://x.com/a b.png'));
        assert.equal(m.subtitle, 'alt · MP3 128k');
    });
    it('gives a station without favicon no image and the radio icon', () => {
        const m = mapRadioItem({ type: 'station', name: 'X', stationuuid: 'u2', favicon: '' });
        assert.equal(m.image, null);
        assert.equal(m.icon, 'ph-radio');
    });
    it('shows a station count for categories', () => {
        const m = mapRadioItem({ type: 'category', name: 'UK', path: 'countries/uk', count: 12 });
        assert.equal(m.kind, 'category');
        assert.equal(m.path, 'countries/uk');
        assert.equal(m.subtitle, '12 stations');
    });
    it('turns a category icon name into a Phosphor class', () => {
        assert.equal(mapRadioItem({ type: 'category', name: 'Popular', path: 'popular', icon: 'star' }).icon, 'ph-star');
    });
    it('keeps a category image', () => {
        assert.equal(mapRadioItem({ type: 'category', name: 'BBC', path: 'bbc', image: 'data:image/png;base64,AA' }).image,
                     'data:image/png;base64,AA');
    });
    it('falls back to path/id for the key', () => {
        assert.equal(mapRadioItem({ type: 'category', name: 'A', id: 'a' }).key, 'a');
    });
});
