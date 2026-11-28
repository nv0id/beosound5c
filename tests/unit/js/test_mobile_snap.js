/**
 * Tests for web/mobile/js/snap.js (pure snapcast state helpers).
 * Run with: node --test tests/unit/js/test_mobile_snap.js
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { parseServer, applyNotification, streamLabel } = require('../../../web/mobile/js/snap.js');

const fixture = {
    streams: [{ id: 'BeoSound1' }, { id: 'BeoSound2' }, { id: 'AirPlay' }],
    groups: [
        { id: 'g1', stream_id: 'BeoSound1', clients: [
            { id: 'b', connected: true, config: { name: 'Kitchen', volume: { percent: 30, muted: false } } },
            { id: 'c', connected: true, host: { name: 'Bedroom' }, config: { name: '', volume: { percent: 55, muted: false } } },
        ] },
        { id: 'g2', stream_id: 'BeoSound2', clients: [
            { id: 'a', connected: true, config: { name: 'Lounge', volume: { percent: 70, muted: true } } },
            { id: 'z', connected: false, config: { name: 'Garage', volume: { percent: 10, muted: false } } },
        ] },
    ],
};

describe('parseServer', () => {
    it('drops offline clients and sorts rooms by name', () => {
        const { rooms } = parseServer(fixture);
        assert.deepEqual(rooms.map(r => r.name), ['Bedroom', 'Kitchen', 'Lounge']);
    });
    it('carries group, stream, volume and mute', () => {
        const lounge = parseServer(fixture).rooms.find(r => r.id === 'a');
        assert.deepEqual(lounge, { id: 'a', name: 'Lounge', percent: 70, muted: true, groupId: 'g2', stream: 'BeoSound2' });
    });
    it('lists stream ids in server order', () => {
        assert.deepEqual(parseServer(fixture).streams, ['BeoSound1', 'BeoSound2', 'AirPlay']);
    });
    it('copes with an empty server', () => {
        assert.deepEqual(parseServer({}), { rooms: [], streams: [] });
    });
});

describe('applyNotification', () => {
    const base = () => parseServer(fixture);

    it('updates one room on Client.OnVolumeChanged', () => {
        const { state, refetch } = applyNotification(base(), {
            method: 'Client.OnVolumeChanged', params: { id: 'b', volume: { percent: 40, muted: true } } });
        const k = state.rooms.find(r => r.id === 'b');
        assert.equal(k.percent, 40);
        assert.equal(k.muted, true);
        assert.equal(refetch, false);
    });
    it('moves every room in the group on Group.OnStreamChanged', () => {
        const { state } = applyNotification(base(), {
            method: 'Group.OnStreamChanged', params: { id: 'g1', stream_id: 'AirPlay' } });
        assert.equal(state.rooms.find(r => r.id === 'b').stream, 'AirPlay');
        assert.equal(state.rooms.find(r => r.id === 'c').stream, 'AirPlay');
        assert.equal(state.rooms.find(r => r.id === 'a').stream, 'BeoSound2');
    });
    for (const m of ['Client.OnConnect', 'Client.OnDisconnect', 'Client.OnNameChanged', 'Server.OnUpdate']) {
        it(`asks for a refetch on ${m}`, () => {
            assert.equal(applyNotification(base(), { method: m, params: {} }).refetch, true);
        });
    }
    it('ignores unknown methods', () => {
        const s = base();
        const out = applyNotification(s, { method: 'Stream.OnProperties', params: {} });
        assert.deepEqual(out.state, s);
        assert.equal(out.refetch, false);
    });
});

describe('streamLabel', () => {
    it('spaces out BeoSound numbers', () => assert.equal(streamLabel('BeoSound3'), 'BEOSOUND 3'));
    it('uppercases others', () => assert.equal(streamLabel('AirPlay'), 'AIRPLAY'));
    it('handles empty', () => assert.equal(streamLabel(''), ''));
});

describe('makeThrottle', () => {
    const { makeThrottle } = require('../../../web/mobile/js/snap.js');
    const { mock } = require('node:test');

    it('sends at most once per window during a continuous drag, then the last value', () => {
        mock.timers.enable({ apis: ['setTimeout', 'Date'] });
        const sent = [];
        const t = makeThrottle(v => sent.push(v), 50);
        for (let v = 1; v <= 30; v++) { t(v); mock.timers.tick(16); }   // ~480 ms drag
        mock.timers.tick(100);
        mock.timers.reset();
        assert.ok(sent.length >= 8 && sent.length <= 12, `sent ${sent.length}`);
        assert.equal(sent[0], 1);                 // leading edge: room reacts immediately
        assert.equal(sent[sent.length - 1], 30);  // trailing edge: final value lands
    });
    it('sends a single isolated call straight away', () => {
        mock.timers.enable({ apis: ['setTimeout', 'Date'] });
        const sent = [];
        makeThrottle(v => sent.push(v), 50)(7);
        assert.deepEqual(sent, [7]);
        mock.timers.tick(100);
        assert.deepEqual(sent, [7]);
        mock.timers.reset();
    });
});
