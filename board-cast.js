// ── BOARD DISPLAY: SENDER ──
// Sends the current score of a game or training to anzeige.html, e.g. on a
// laptop next to the board while the game itself runs on another device.
// Uses a Supabase Realtime broadcast channel per player ("board-<player_id>"):
// no table, nothing stored — the display only sees what is sent while it is open.
//
// Usage on a game page:
//   BoardCast.source(() => state | null);   // null = no game running
//   BoardCast.poke();                        // after the page redrew its score
//   BoardCast.hook('updateDisplay');         // …or: poke after each call of these global functions
//   BoardCast.setVisit(darts, extra);        // darts of the current visit (Autodarts)
//
// State: {
//   title:   'AROUND THE CLOCK',
//   target:  { label: 'ZIEL', value: '14', sub: 'Wurf 2/3' },   // optional
//   stats:   [{ label: 'DARTS', value: 35 }, …],                 // optional (solo)
//   players: [{ name, value, meta, hint, history, active, done }],
//   banner:  '🏆 …'                                               // optional
// }
// The display asks for the current state when it opens ("hello"), so it can
// be started at any time during a game.

(function () {
    'use strict';

    let channel  = null;
    let ready    = false;
    let getState = null;
    let visit    = null;
    let lastJson = '';
    let timer    = null;
    // several FlightClub tabs may be open; the display only lets the tab that
    // showed the game switch it back to "idle"
    const senderId = Math.random().toString(36).slice(2, 10);

    function playerId() {
        try {
            const raw = (window.fcGetUser ? window.fcGetUser() : null) || sessionStorage.getItem('fc47_user');
            const u = raw ? JSON.parse(raw) : null;
            return u && u.player_id ? String(u.player_id) : null;
        } catch (e) { return null; }
    }

    function connect() {
        if (channel) return;
        const id = playerId();
        // the page's Supabase client ("supa", a global const of every page)
        if (!id || typeof supa === 'undefined') return;
        channel = supa.channel('board-' + id, { config: { broadcast: { self: false } } });
        channel
            .on('broadcast', { event: 'hello' }, () => send(true))
            .subscribe(status => {
                ready = status === 'SUBSCRIBED';
                if (ready) send(true);
            });
    }

    function build() {
        let state = null;
        try { state = getState ? getState() : null; } catch (e) { state = null; }
        if (!state) return { idle: true, from: senderId };
        return Object.assign({}, state, { visit: visit, from: senderId });
    }

    function send(force) {
        if (!channel || !ready) return;
        const payload = build();
        const json = JSON.stringify(payload);
        // a tab without a running game stays quiet (also when the display says
        // hello) — it only reports "idle" right after its own game ended
        if (payload.idle && (lastJson === '' || lastJson === json)) return;
        if (!force && json === lastJson) return;
        lastJson = json;
        channel.send({ type: 'broadcast', event: 'state', payload: payload });
    }

    function poke() {
        clearTimeout(timer);
        timer = setTimeout(() => send(false), 30); // collect several redraws into one message
    }

    function source(fn) {
        getState = fn;
        connect();
        poke();
        // safety net for changes that don't redraw through a hooked function
        setInterval(() => send(false), 1500);
    }

    // darts: [{name:'T20', points:60, …}], extra: short text such as "2 Treffer"
    function setVisit(darts, extra) {
        if (!darts || darts.length === 0) visit = null;
        else visit = {
            darts: darts.map(d => d.name === 'Miss' ? '0' : d.name),
            total: darts.reduce((s, d) => s + (d.points || 0), 0),
            extra: extra || null
        };
        poke();
    }

    // Wraps global functions (function declarations of the page) so every
    // redraw of the score is sent right away.
    function hook() {
        Array.from(arguments).forEach(name => {
            const orig = window[name];
            if (typeof orig !== 'function') return;
            window[name] = function () {
                const result = orig.apply(this, arguments);
                poke();
                return result;
            };
        });
    }

    window.addEventListener('pagehide', () => {
        if (channel && ready && lastJson && !build().idle) channel.send({ type: 'broadcast', event: 'state', payload: { idle: true, from: senderId } });
    });

    window.BoardCast = { source, poke, hook, setVisit };
})();
