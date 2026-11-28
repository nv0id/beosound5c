/**
 * Tests for web/mobile/js/sources.js
 * Run with: node --test tests/unit/js/test_mobile_sources.js
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { buildSourceList, SOURCE_PATHS } = require('../../../web/mobile/js/sources.js');

describe('buildSourceList', () => {
    const status = {
        active_source: 'spotify',
        sources: {
            radio: { state: 'available', name: 'Radio' },
            cd: { state: 'available', name: 'CD' },
            spotify: { state: 'playing', name: 'Spotify' },
        },
    };

    it('keeps only proxied sources, spotify first', () => {
        assert.deepEqual(buildSourceList(status).map(s => s.id), ['spotify', 'radio']);
    });
    it('marks the active source', () => {
        assert.deepEqual(buildSourceList(status).map(s => s.active), [true, false]);
    });
    it('carries name and state', () => {
        assert.deepEqual(buildSourceList(status)[1], { id: 'radio', name: 'Radio', active: false, state: 'available' });
    });
    it('falls back to the id uppercased for a missing name', () => {
        const out = buildSourceList({ sources: { radio: { state: 'available' } } });
        assert.equal(out[0].name, 'RADIO');
    });
    it('returns [] with no sources', () => {
        assert.deepEqual(buildSourceList({}), []);
        assert.deepEqual(buildSourceList(null), []);
    });
    it('exposes proxy paths', () => {
        assert.deepEqual(SOURCE_PATHS, { spotify: '/api/spotify', radio: '/api/radio' });
    });
});
