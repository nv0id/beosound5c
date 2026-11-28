// Snapcast state + JSON-RPC client for the phone app.
// The pure helpers at the top are shared with node tests; the client at the
// bottom only runs in the browser. Logic mirrors web/softarc/volume.html.
(function () {
    'use strict';

    function parseServer(server) {
        server = server || {};
        const streams = (server.streams || []).map(s => s.id);
        const rooms = [];
        for (const group of server.groups || []) {
            for (const c of group.clients || []) {
                if (c.connected === false) continue;
                rooms.push({
                    id: c.id,
                    name: c.config?.name || c.host?.name || c.id,
                    percent: c.config?.volume?.percent ?? 0,
                    muted: c.config?.volume?.muted ?? false,
                    groupId: group.id,
                    stream: group.stream_id,
                });
            }
        }
        rooms.sort((a, b) => a.name.localeCompare(b.name));
        return { rooms, streams };
    }

    const REFETCH = new Set(['Client.OnConnect', 'Client.OnDisconnect',
                             'Client.OnNameChanged', 'Server.OnUpdate']);

    function applyNotification(state, msg) {
        const p = msg.params || {};
        if (msg.method === 'Client.OnVolumeChanged') {
            const rooms = state.rooms.map(r => r.id === p.id
                ? { ...r, percent: p.volume.percent, muted: p.volume.muted } : r);
            return { state: { ...state, rooms }, refetch: false };
        }
        if (msg.method === 'Group.OnStreamChanged') {
            const rooms = state.rooms.map(r => r.groupId === p.id
                ? { ...r, stream: p.stream_id } : r);
            return { state: { ...state, rooms }, refetch: false };
        }
        return { state, refetch: REFETCH.has(msg.method) };
    }

    function streamLabel(id) {
        return String(id || '').replace(/^BeoSound\s*(\d+)/i, 'BeoSound $1').toUpperCase();
    }

    // ── Browser client ──
    function createSnapClient({ url, onState, onStatus }) {
        const RECONNECT_MS = 3000;
        let ws = null, rpcId = 0, retry = null;
        const pending = {}, timers = {};
        const client = { state: { rooms: [], streams: [] } };

        function emit() { onState && onState(client.state); }
        function status(text, isError) { onStatus && onStatus(text, !!isError); }

        function call(method, params, onResult) {
            if (!ws || ws.readyState !== WebSocket.OPEN) return;
            const id = ++rpcId;
            if (onResult) pending[id] = onResult;
            ws.send(JSON.stringify({ id, jsonrpc: '2.0', method, params }));
        }
        function refresh() {
            call('Server.GetStatus', {}, (res) => { client.state = parseServer(res.server); emit(); });
        }
        function schedule() {
            if (retry) return;
            status('SNAPSERVER UNREACHABLE — RETRYING…', true);
            retry = setTimeout(() => { retry = null; connect(); }, RECONNECT_MS);
        }
        function connect() {
            if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
            status('CONNECTING…');
            try { ws = new WebSocket(url); } catch (e) { return schedule(); }
            ws.onopen = () => { status(''); refresh(); };
            ws.onclose = schedule;
            ws.onerror = () => { try { ws.close(); } catch (e) {} };
            ws.onmessage = (ev) => {
                let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
                if (msg.id != null && pending[msg.id]) {
                    const h = pending[msg.id]; delete pending[msg.id];
                    if (msg.result) h(msg.result);
                    return;
                }
                if (!msg.method) return;
                const out = applyNotification(client.state, msg);
                client.state = out.state;
                if (out.refetch) refresh(); else emit();
            };
        }

        function sendVolume(room) {
            call('Client.SetVolume', { id: room.id,
                volume: { percent: Math.round(room.percent), muted: room.muted } });
        }
        client.setVolume = (room) => {
            clearTimeout(timers[room.id]);
            timers[room.id] = setTimeout(() => { delete timers[room.id]; sendVolume(room); }, 50);
        };
        client.setMute = (room, muted) => { room.muted = muted; sendVolume(room); };
        client.setStream = (groupId, streamId) => {
            client.state = applyNotification(client.state,
                { method: 'Group.OnStreamChanged', params: { id: groupId, stream_id: streamId } }).state;
            emit();
            call('Group.SetStream', { id: groupId, stream_id: streamId });
        };

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState !== 'visible') return;
            if (ws && ws.readyState === WebSocket.OPEN) refresh();
            else { clearTimeout(retry); retry = null; connect(); }
        });

        connect();
        return client;
    }

    const api = { parseServer, applyNotification, streamLabel, createSnapClient };
    if (typeof module !== 'undefined') module.exports = api;
    if (typeof window !== 'undefined') window.Beo = Object.assign(window.Beo || {}, api);
})();
