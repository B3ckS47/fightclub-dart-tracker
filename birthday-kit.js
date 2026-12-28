// ── BIRTHDAYS ──
// Members keep their birthday (day and month, no year) in the settings; admins
// can set it in the administration. It is not an appointment: the start page
// shows a banner on the day (push-invite.js), the appointments list and the
// calendar show a row of its own, and at 9 o'clock the members get a push
// (sql/geburtstage.sql). Read and written only through the database
// functions; without sql/geburtstage.sql everything simply shows nothing.
(function () {
    'use strict';

    const KEY = 'fc47_bd_cache';
    const TTL = 5 * 60 * 1000;
    let mem = null;           // { at, list }
    let pending = null;

    const token = () => (window.fcToken ? window.fcToken() : null);
    const isLeap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    const daysIn = m => [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
    const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
    const MON_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

    function readCache() {
        if (mem && Date.now() - mem.at < TTL) return mem.list;
        try {
            const c = JSON.parse(sessionStorage.getItem(KEY) || 'null');
            if (c && Date.now() - c.at < TTL && Array.isArray(c.list)) { mem = c; return c.list; }
        } catch (e) { /* none */ }
        return null;
    }
    function writeCache(list) {
        mem = { at: Date.now(), list };
        try { sessionStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* full */ }
    }
    function drop() {
        mem = null;
        try { sessionStorage.removeItem(KEY); } catch (e) { /* none */ }
    }

    // every player with a birthday: { pid, name, avatar, m, d }
    async function list(force) {
        if (!force) { const c = readCache(); if (c) return c; }
        if (pending) return pending;
        if (typeof supa === 'undefined' || !token()) return [];
        pending = (async () => {
            try {
                const { data, error } = await supa.rpc('fc_bd_list', { p_token: token() });
                const l = !error && Array.isArray(data) ? data.map(r => ({ pid: String(r.player_id), name: r.name, avatar: r.avatar_url || null, m: +r.month, d: +r.day })) : [];
                if (!error) writeCache(l);
                return l;
            } catch (e) { return []; } finally { pending = null; }
        })();
        return pending;
    }

    // the day of the birthday in a given year (29 February: 28 February in other years)
    function dateIn(b, year) {
        const d = b.m === 2 && b.d === 29 && !isLeap(year) ? 28 : b.d;
        return new Date(year, b.m - 1, d);
    }
    const sameDay = (x, y) => x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
    function today(l, now) {
        const n = now || new Date();
        return (l || []).filter(b => sameDay(dateIn(b, n.getFullYear()), n));
    }
    // birthdays between two dates (both included), sorted: [{ date, b }]
    function between(l, from, to) {
        const out = [];
        const f = new Date(from.getFullYear(), from.getMonth(), from.getDate());
        for (let y = f.getFullYear(); y <= to.getFullYear(); y++) {
            (l || []).forEach(b => { const d = dateIn(b, y); if (d >= f && d <= to) out.push({ date: d, b }); });
        }
        return out.sort((p, q) => p.date - q.date || p.b.name.localeCompare(q.b.name, 'de'));
    }
    // "Marco", "Marco und Lena", "Marco, Lena und Tim"
    function names(l) {
        const n = l.map(b => b.name);
        return n.length < 2 ? (n[0] || '') : `${n.slice(0, -1).join(', ')} und ${n[n.length - 1]}`;
    }
    const label = (m, d) => m && d ? `${d}. ${MONTHS[m - 1]}` : '';

    // set or clear (month and day null) a birthday; own player or admin
    async function set(pid, m, d) {
        const { error } = await supa.rpc('fc_bd_set', { p_token: token(), p_player: String(pid), p_month: m || null, p_day: d || null });
        if (error) throw error;
        drop();
    }
    // push on birthdays (per login, default on)
    async function pref() {
        const { data, error } = await supa.rpc('fc_bd_pref', { p_token: token() });
        if (error) throw error;
        return data !== false;
    }
    async function setPref(on) {
        const { error } = await supa.rpc('fc_bd_pref_set', { p_token: token(), p_on: !!on });
        if (error) throw error;
    }

    // two selects (day, month); onChange(m, d) with both set or both empty
    function pickerHtml(id, m, d, opts) {
        const o = opts || {};
        const days = Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}"${i + 1 === d ? ' selected' : ''}>${i + 1}.</option>`).join('');
        const months = (o.short ? MON_SHORT : MONTHS).map((t, i) => `<option value="${i + 1}"${i + 1 === m ? ' selected' : ''}>${t}</option>`).join('');
        const who = o.who ? ` von ${o.who}` : '';
        return `<span class="bd-pick${o.short ? ' bd-pick--sm' : ''}" data-bd-pick="${id}"><select class="st-input" data-bd="d" aria-label="Geburtstag${who}, Tag"><option value="">${o.short ? '–' : 'Tag'}</option>${days}</select><select class="st-input" data-bd="m" aria-label="Geburtstag${who}, Monat"><option value="">${o.short ? '–' : 'Monat'}</option>${months}</select></span>`;
    }
    // reads a picker after a change: { ok, m, d } or { ok: false, msg }
    function readPicker(el) {
        const d = +el.querySelector('[data-bd="d"]').value || null;
        const m = +el.querySelector('[data-bd="m"]').value || null;
        if (!d && !m) return { ok: true, m: null, d: null };
        if (!d || !m) return { ok: false, wait: true };
        if (d > daysIn(m)) return { ok: false, msg: `Den ${d}. ${MONTHS[m - 1]} gibt es nicht.` };
        return { ok: true, m, d };
    }

    window.FcBirthday = { list, today, between, names, label, dateIn, set, pref, setPref, pickerHtml, readPicker, drop };
})();
