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

    // Leading + trailing throttle: fires at once, then at most every `ms`
    // while calls keep coming, and always delivers the last value.
    function makeThrottle(fn, ms) {
        let last = -Infinity, timer = null, latest;
        return function (v) {
            latest = v;
            const wait = ms - (Date.now() - last);
            if (wait <= 0 && !timer) { last = Date.now(); fn(v); return; }
            if (!timer) timer = setTimeout(() => { timer = null; last = Date.now(); fn(latest); }, Math.max(wait, 0));
        };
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
            if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
                if (ws.readyState === WebSocket.OPEN) status('');
                return;
            }
            status('CONNECTING…');
            for (const k of Object.keys(pending)) delete pending[k];
            let sock;
            try { sock = new WebSocket(url); } catch (e) { return schedule(); }
            ws = sock;
            // Handlers ignore events from a socket we've already replaced
            sock.onopen = () => { if (sock === ws) probe(); };
            sock.onclose = () => { if (sock === ws) schedule(); };
            sock.onerror = () => { try { sock.close(); } catch (e) {} };
            sock.onmessage = (ev) => {
                if (sock !== ws) return;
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

        // Ask for status and only call the link healthy once snapserver answers.
        // No answer within 2.5 s (e.g. a socket left half-dead after the phone
        // slept) → drop it and go round the reconnect loop.
        function probe() {
            const sock = ws;
            const watchdog = setTimeout(() => {
                if (ws !== sock) return;
                ws = null;
                try { sock.close(); } catch (e) {}
                schedule();
            }, 2500);
            call('Server.GetStatus', {}, (res) => {
                clearTimeout(watchdog);
                if (ws !== sock) return;
                status('');
                client.state = parseServer(res.server); emit();
            });
        }
        function checkAlive() {
            if (ws && ws.readyState === WebSocket.OPEN) { probe(); return; }
            clearTimeout(retry); retry = null; connect();
        }

        function sendVolume(room) {
            call('Client.SetVolume', { id: room.id,
                volume: { percent: Math.round(room.percent), muted: room.muted } });
        }
        client.setVolume = (room) => {
            (timers[room.id] = timers[room.id] || makeThrottle(sendVolume, 50))(room);
        };
        client.setMute = (room, muted) => { room.muted = muted; sendVolume(room); };
        client.setStream = (groupId, streamId) => {
            client.state = applyNotification(client.state,
                { method: 'Group.OnStreamChanged', params: { id: groupId, stream_id: streamId } }).state;
            emit();
            call('Group.SetStream', { id: groupId, stream_id: streamId });
        };

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') checkAlive();
        });

        connect();
        return client;
    }

    const api = { parseServer, applyNotification, streamLabel, makeThrottle, createSnapClient };
    if (typeof module !== 'undefined') module.exports = api;
    if (typeof window !== 'undefined') window.Beo = Object.assign(window.Beo || {}, api);
})();
