// ==UserScript==
// @name         FlightClub ⇄ Autodarts Bridge
// @namespace    https://b3cks47.github.io/fightclub-dart-tracker/
// @version      1.2.0
// @description  Sends the darts detected by Autodarts to FlightClub, so they can be used as input for FlightClub games. Listens on the local Autodarts board page (port 3180), so no Autodarts match has to be running. Tells FlightClub when the board has stopped.
// @match        https://play.autodarts.com/*
// @match        https://play.autodarts.io/*
// @match        http://*/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      daejfzypbnwtucwftkzn.supabase.co
// @downloadURL  https://b3cks47.github.io/fightclub-dart-tracker/autodarts/flightclub-bridge.user.js
// @updateURL    https://b3cks47.github.io/fightclub-dart-tracker/autodarts/flightclub-bridge.user.js
// ==/UserScript==

(function () {
    'use strict';

    // Runs on two kinds of pages:
    //  - the local Autodarts board page (http://<board-ip>:3180) — the main
    //    source: it reports every dart, even when no Autodarts match is running
    //  - play.autodarts.com — only shows a hint there, so darts are never sent twice
    const IS_BOARD_PAGE = location.protocol === 'http:' && location.port === '3180';
    const IS_PLAY_PAGE  = /^play\.autodarts\.(com|io)$/.test(location.hostname);
    if (!IS_BOARD_PAGE && !IS_PLAY_PAGE) return;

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
    function ingest(payload, onDone, quiet) {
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
            if (quiet) return; // e.g. the board status before sql/autodarts-status.sql ran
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

    // ── AUTODARTS MESSAGES (local board page) ──
    // {type: 'state', data: {event: 'throwDetected', status, throws: [
    //     {coordsX, coordsY, segmentName, bouncer, failed, ...}, ...]}}
    // `throws` holds all darts of the current visit, so only the new ones are sent.
    let sentCount = 0;
    function handleMessage(raw) {
        if (typeof raw !== 'string' || raw.indexOf('"state"') === -1) return;
        let msg;
        try { msg = JSON.parse(raw); } catch (e) { return; }
        if (!msg || msg.type !== 'state' || !msg.data) return;

        boardStatus(msg.data);
        const throws = Array.isArray(msg.data.throws) ? msg.data.throws : [];
        const event  = String(msg.data.event || '').toLowerCase();

        if (throws.length < sentCount) {
            // darts were pulled (or the board was reset)
            if (sentCount > 0 && throws.length === 0) {
                ingest({ p_kind: 'takeout' }, () => setBadge('Takeout gesendet', 'ok'));
            }
            sentCount = throws.length;
            return;
        }
        if (event.indexOf('takeout') !== -1 && event.indexOf('finish') !== -1 && sentCount > 0 && throws.length === 0) {
            ingest({ p_kind: 'takeout' }, () => setBadge('Takeout gesendet', 'ok'));
            sentCount = 0;
            return;
        }

        for (let i = sentCount; i < throws.length; i++) {
            const t = throws[i] || {};
            const x = typeof t.coordsX === 'number' && !t.bouncer && !t.failed ? t.coordsX : null;
            const y = typeof t.coordsY === 'number' && !t.bouncer && !t.failed ? t.coordsY : null;
            const adName = t.segmentName || null;
            const ours = segmentFromCoords(x, y);
            const mismatch = adName && adName !== ours;
            ingest(
                { p_kind: 'dart', p_x: x, p_y: y, p_ad_name: adName, p_ad_match_id: 'board' },
                () => setBadge(mismatch ? `${ours} gesendet · Autodarts sagt ${adName}` : `${ours} gesendet`, mismatch ? 'warn' : 'ok')
            );
        }
        sentCount = throws.length;
    }

    // ── BOARD STARTED / STOPPED ──
    // After a while without darts Autodarts stops the detection ("Stopped").
    // FlightClub shows a warning then, so nobody throws into the void. The
    // state carries running / status / event; whichever is there counts.
    // Only changes are sent.
    let lastStatus = null;
    function boardStatus(d) {
        if (!d || typeof d !== 'object') return;
        let status = null;
        if (d.connected === false) status = 'offline';
        else if (typeof d.running === 'boolean') status = d.running ? 'running' : 'stopped';
        else if (typeof d.status === 'string' && d.status) status = /stop/i.test(d.status) ? 'stopped' : 'running';
        else if (typeof d.event === 'string' && /^(started|stopped)$/i.test(d.event)) status = /stopped/i.test(d.event) ? 'stopped' : 'running';
        if (!status || status === lastStatus) return;
        lastStatus = status;
        ingest({ p_kind: 'status', p_ad_name: status }, null, true);
        if (status === 'running') setBadge('Verknüpft – warte auf Darts', 'idle');
        else setBadge(status === 'offline' ? 'Board nicht verbunden' : 'Board gestoppt – bitte starten', 'warn', true);
    }
    // safety net: ask the board itself every 20 seconds (same page, so allowed)
    if (IS_BOARD_PAGE) {
        setInterval(() => {
            if (!getToken()) return;
            fetch('/api/state').then(r => r.ok ? r.json() : null).then(boardStatus).catch(() => {});
        }, 20000);
    }

    // ── HOOK INTO THE PAGE'S WEBSOCKET ──
    const NativeWS = pageWindow.WebSocket;
    function PatchedWebSocket(url, protocols) {
        const ws = protocols !== undefined ? new NativeWS(url, protocols) : new NativeWS(url);
        if (IS_BOARD_PAGE) {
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
    function setBadge(text, state, keep) {
        if (!badgeEl) return;
        badgeEl.textContent = '🎯 FlightClub: ' + text;
        badgeEl.style.background = COLORS[state] || COLORS.idle;
        clearTimeout(badgeTimer);
        if (!keep && (state === 'ok' || state === 'warn')) {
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
        if (IS_PLAY_PAGE) {
            badgeEl.removeEventListener('click', askForToken);
            badgeEl.title = 'Die Würfe kommen über die lokale Board-Seite (http://<Laptop-IP>:3180) – dort muss ein Tab offen sein.';
            badgeEl.textContent = '🎯 FlightClub: Würfe laufen über die Board-Seite (:3180)';
            badgeEl.style.background = COLORS.off;
            return;
        }
        setBadge(getToken() ? 'Verknüpft – warte auf Darts' : 'Nicht verknüpft – klicken', getToken() ? 'idle' : 'off');
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountBadge);
    else mountBadge();
})();
