// ==UserScript==
// @name         FlightClub ⇄ Autodarts Bridge
// @namespace    https://b3cks47.github.io/fightclub-dart-tracker/
// @version      1.0.0
// @description  Sends the darts detected by Autodarts to FlightClub, so they can be used as input for FlightClub games. Shows a warning when Autodarts labels a dart differently than its own coordinates say.
// @match        https://play.autodarts.com/*
// @match        https://play.autodarts.io/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      daejfzypbnwtucwftkzn.supabase.co
// @downloadURL  https://b3cks47.github.io/fightclub-dart-tracker/autodarts/flightclub-bridge.user.js
// @updateURL    https://b3cks47.github.io/fightclub-dart-tracker/autodarts/flightclub-bridge.user.js
// ==/UserScript==

(function () {
    'use strict';

    const SUPABASE_URL = 'https://daejfzypbnwtucwftkzn.supabase.co';
    const SUPABASE_KEY = 'sb_publishable_xajv6XFl28cNrdMSohDhjg_aDyMT3Bl';
    const TOKEN_KEY    = 'fc47_autodarts_token';

    const pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

    // ── SEGMENT FROM COORDINATES ──
    // Same geometry as public.autodarts_segment() in sql/autodarts-integration.sql:
    // x right, y up, 1.0 = outer edge of the double ring (170 mm).
    const ORDER = [6, 13, 4, 18, 1, 20, 5, 12, 9, 14, 11, 8, 16, 7, 19, 3, 17, 2, 15, 10];
    function segmentFromCoords(x, y) {
        if (typeof x !== 'number' || typeof y !== 'number') return 'Miss';
        const r = Math.hypot(x, y);
        if (r > 1) return 'Miss';
        if (r <= 6.35 / 170) return 'DB';
        if (r <= 15.9 / 170) return '25';
        const deg = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
        const n = ORDER[Math.round(deg / 18) % 20];
        if (r >= 162 / 170) return 'D' + n;
        if (r >= 99 / 170 && r <= 107 / 170) return 'T' + n;
        return 'S' + n;
    }

    // ── TOKEN ──
    const getToken = () => localStorage.getItem(TOKEN_KEY) || '';
    function askForToken() {
        const current = getToken();
        const value = prompt(
            'FlightClub-Verknüpfungscode einfügen\n(FlightClub → Einstellungen → Autodarts).\nLeer lassen, um die Verknüpfung auf diesem Gerät zu entfernen.',
            current
        );
        if (value === null) return;
        const token = value.trim();
        if (token) localStorage.setItem(TOKEN_KEY, token);
        else localStorage.removeItem(TOKEN_KEY);
        setBadge(token ? 'Verknüpft – warte auf Darts' : 'Nicht verknüpft – klicken', token ? 'idle' : 'off');
    }

    // ── SEND TO FLIGHTCLUB ──
    function ingest(payload, onDone) {
        const token = getToken();
        if (!token) { setBadge('Nicht verknüpft – klicken', 'off'); return; }
        const body = JSON.stringify({ p_token: token, ...payload });
        const headers = {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_KEY,
            'Authorization': 'Bearer ' + SUPABASE_KEY
        };
        const url = SUPABASE_URL + '/rest/v1/rpc/autodarts_ingest';
        const handle = (status, text) => {
            if (status >= 200 && status < 300) { onDone && onDone(); return; }
            if (text && text.includes('invalid token')) setBadge('Code ungültig – klicken', 'error');
            else setBadge('Senden fehlgeschlagen (' + status + ')', 'error');
        };
        if (typeof GM_xmlhttpRequest === 'function') {
            GM_xmlhttpRequest({
                method: 'POST', url, headers, data: body,
                onload: res => handle(res.status, res.responseText),
                onerror: () => setBadge('Keine Verbindung zu FlightClub', 'error')
            });
        } else {
            fetch(url, { method: 'POST', headers, body })
                .then(res => res.text().then(t => handle(res.status, t)))
                .catch(() => setBadge('Keine Verbindung zu FlightClub', 'error'));
        }
    }

    // ── AUTODARTS MESSAGES ──
    const recent = new Map(); // de-duplicates the same throw arriving twice
    function handleMessage(raw) {
        if (typeof raw !== 'string' || raw.indexOf('autodarts.') === -1) return;
        let msg;
        try { msg = JSON.parse(raw); } catch (e) { return; }
        if (!msg || !msg.data || typeof msg.topic !== 'string') return;

        // A dart: {channel: 'autodarts.matches', topic: '<match>.game-events', data: {event: 'throw', body: {coords, segment}}}
        if (msg.channel === 'autodarts.matches' && msg.topic.endsWith('.game-events') && msg.data.event === 'throw') {
            const b = msg.data.body || {};
            const x = b.coords && typeof b.coords.x === 'number' ? b.coords.x : null;
            const y = b.coords && typeof b.coords.y === 'number' ? b.coords.y : null;
            const adName = b.segment && b.segment.name ? b.segment.name : null;
            if (x === null && !adName) return;

            const key = `${msg.data.matchId}|${x}|${y}`;
            const now = Date.now();
            if (recent.has(key) && now - recent.get(key) < 5000) return;
            recent.set(key, now);
            for (const [k, t] of recent) if (now - t > 60000) recent.delete(k);

            const ours = segmentFromCoords(x, y);
            const mismatch = adName && adName !== ours && !(adName === 'Bull' && ours === 'DB') && !(adName === 'Outer Bull' && ours === '25');
            ingest(
                { p_kind: 'dart', p_x: x, p_y: y, p_ad_name: adName, p_ad_match_id: msg.data.matchId || null },
                () => setBadge(mismatch ? `${ours} gesendet · Autodarts sagt ${adName}` : `${ours} gesendet`, mismatch ? 'warn' : 'ok')
            );
            return;
        }

        // Darts pulled: {channel: 'autodarts.boards', topic: '<board>.state', data: {event: 'Takeout finished'}}
        if (msg.channel === 'autodarts.boards' && msg.topic.endsWith('.state') && msg.data.event === 'Takeout finished') {
            ingest({ p_kind: 'takeout' }, () => setBadge('Takeout gesendet', 'ok'));
        }
    }

    // ── HOOK INTO THE PAGE'S WEBSOCKET ──
    const NativeWS = pageWindow.WebSocket;
    function PatchedWebSocket(url, protocols) {
        const ws = protocols !== undefined ? new NativeWS(url, protocols) : new NativeWS(url);
        if (String(url).indexOf('autodarts') !== -1) {
            ws.addEventListener('message', ev => {
                try { handleMessage(ev.data); } catch (e) { console.warn('[FlightClub]', e); }
            });
        }
        return ws;
    }
    PatchedWebSocket.prototype = NativeWS.prototype;
    ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(k => {
        Object.defineProperty(PatchedWebSocket, k, { value: NativeWS[k] });
    });
    pageWindow.WebSocket = PatchedWebSocket;

    // ── STATUS BADGE ──
    let badgeEl = null;
    let badgeTimer = null;
    const COLORS = { ok: '#1d9e75', warn: '#d85a30', error: '#a32d2d', idle: '#3c3489', off: '#5f5e5a' };
    function setBadge(text, state) {
        if (!badgeEl) return;
        badgeEl.textContent = '🎯 FlightClub: ' + text;
        badgeEl.style.background = COLORS[state] || COLORS.idle;
        clearTimeout(badgeTimer);
        if (state === 'ok' || state === 'warn') {
            badgeTimer = setTimeout(() => setBadge('Verknüpft – warte auf Darts', 'idle'), state === 'warn' ? 8000 : 3000);
        }
    }
    function mountBadge() {
        if (badgeEl || !document.body) return;
        badgeEl = document.createElement('div');
        badgeEl.title = 'Klicken, um den FlightClub-Verknüpfungscode einzugeben oder zu ändern';
        Object.assign(badgeEl.style, {
            position: 'fixed', left: '12px', bottom: '12px', zIndex: 2147483647,
            padding: '6px 12px', borderRadius: '8px', color: '#fff',
            font: '600 13px system-ui, sans-serif', cursor: 'pointer',
            boxShadow: '0 2px 8px rgba(0,0,0,.35)', opacity: '0.92'
        });
        badgeEl.addEventListener('click', askForToken);
        document.body.appendChild(badgeEl);
        setBadge(getToken() ? 'Verknüpft – warte auf Darts' : 'Nicht verknüpft – klicken', getToken() ? 'idle' : 'off');
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountBadge);
    else mountBadge();
})();
