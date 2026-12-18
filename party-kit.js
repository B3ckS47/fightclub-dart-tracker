// ── PARTY KIT ──
// Shared parts of the party games (party.html, party-vault.html, ...):
//  - login check, Supabase client, club members
//  - an input dartboard to tap darts on when Autodarts is not linked; the
//    rings are drawn wider than on a real board so they are easy to hit, and
//    Autodarts darts (real coordinates) are mapped onto the same rings
//  - Autodarts as input (darts and take-out), sounds, results and leaderboard
(function () {
    'use strict';

    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const ini = n => esc(String(n || '?').replace(/^[^A-Za-zÄÖÜäöü0-9]+/, '').slice(0, 2).toUpperCase() || '?');

    // ── USER ──
    let user = null;
    try { user = JSON.parse((window.fcGetUser && window.fcGetUser()) || sessionStorage.getItem('fc47_user') || 'null'); } catch (e) { user = null; }
    if (!user) { location.href = 'index.html'; return; }
    const supa = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_KEY);
    // board-cast.js (board display) looks for the page's client under this name
    if (typeof window.supa === 'undefined') window.supa = supa;

    async function loadMembers() {
        const [playersRes, usersRes] = await Promise.all([
            supa.from('players').select('id, name, avatar_url').order('name'),
            supa.from('app_users').select('player_id').in('role', ['admin', 'member'])
        ]);
        const ids = new Set((usersRes.data || []).map(u => String(u.player_id)).filter(Boolean));
        return (playersRes.data || []).filter(p => ids.has(String(p.id)));
    }

    const avatar = (url, name, cls) => `<span class="pk-av${cls ? ' ' + cls : ''}">${url ? `<img src="${esc(url)}" alt="" loading="lazy">` : ini(name)}</span>`;

    // ── BOARD ──
    const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
    // input board, units of the viewBox (outer edge of the doubles = 100)
    const IN = { bull: 5, outerBull: 12, trpIn: 46, trpOut: 62, dblIn: 82, dblOut: 100, rim: 116 };
    // real board relative to the outer edge of the double ring
    const REAL = { bull: 3.74, outerBull: 9.35, trpIn: 58.2, trpOut: 62.9, dblIn: 95.3, dblOut: 100 };
    const STOPS = ['bull', 'outerBull', 'trpIn', 'trpOut', 'dblIn', 'dblOut'];

    const pt = (r, deg) => { const a = deg * Math.PI / 180; return [r * Math.sin(a), -r * Math.cos(a)]; };
    function ringPath(r0, r1, a0, a1) {
        const f = v => v.toFixed(2);
        const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
        return `M${f(x0)} ${f(y0)}A${r1} ${r1} 0 0 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${r0} ${r0} 0 0 0 ${f(x3)} ${f(y3)}Z`;
    }

    // a real radius (relative, 1 = outer double) onto the input board
    function mapRadius(r) {
        const rr = r * 100;
        let prev = 0, prevIn = 0;
        for (const k of STOPS) {
            if (rr <= REAL[k]) return prevIn + (rr - prev) / (REAL[k] - prev) * (IN[k] - prevIn);
            prev = REAL[k]; prevIn = IN[k];
        }
        return Math.min(IN.rim - 4, IN.dblOut + (rr - 100) * 0.6);
    }

    function segmentAt(x, y) {   // input board units, y down
        const r = Math.hypot(x, y);
        if (r > IN.dblOut) return { name: 'Miss', number: 0, multiplier: 0, points: 0 };
        if (r <= IN.bull) return { name: 'Bull', number: 25, multiplier: 2, points: 50 };
        if (r <= IN.outerBull) return { name: '25', number: 25, multiplier: 1, points: 25 };
        let deg = Math.atan2(x, -y) * 180 / Math.PI;
        if (deg < 0) deg += 360;
        const n = ORDER[Math.floor(((deg + 9) % 360) / 18)];
        const m = r >= IN.dblIn ? 2 : (r >= IN.trpIn && r <= IN.trpOut) ? 3 : 1;
        return { name: (m === 3 ? 'T' : m === 2 ? 'D' : '') + n, number: n, multiplier: m, points: n * m };
    }

    // center of a segment, used when Autodarts sends no coordinates
    function centerOf(d) {
        if (!d || !d.number) return null;
        if (d.number === 25) return d.multiplier === 2 ? [0, 0] : [0, -(IN.bull + IN.outerBull) / 2];
        const r = d.multiplier === 3 ? (IN.trpIn + IN.trpOut) / 2 : d.multiplier === 2 ? (IN.dblIn + IN.dblOut) / 2 : (IN.trpOut + IN.dblIn) / 2;
        return pt(r, ORDER.indexOf(d.number) * 18);
    }

    function board(el, opts = {}) {
        let marks = [];
        let enabled = true;
        let s = `<circle r="${IN.rim}" class="pk-rim"></circle>`;
        ORDER.forEach((n, i) => {
            const a0 = i * 18 - 9, a1 = i * 18 + 9, dark = i % 2 === 0;
            const c = dark ? 'pk-d' : 'pk-l', r = dark ? 'pk-r' : 'pk-g';
            s += `<path d="${ringPath(IN.outerBull, IN.trpIn, a0, a1)}" class="${c}"></path>`;
            s += `<path d="${ringPath(IN.trpIn, IN.trpOut, a0, a1)}" class="${r}"></path>`;
            s += `<path d="${ringPath(IN.trpOut, IN.dblIn, a0, a1)}" class="${c}"></path>`;
            s += `<path d="${ringPath(IN.dblIn, IN.dblOut, a0, a1)}" class="${r}"></path>`;
            const [tx, ty] = pt(IN.dblOut + 8, i * 18);
            s += `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" class="pk-num">${n}</text>`;
        });
        s += `<circle r="${IN.outerBull}" class="pk-g"></circle><circle r="${IN.bull}" class="pk-r"></circle>`;
        el.innerHTML = `<svg class="pk-board" viewBox="-${IN.rim + 2} -${IN.rim + 2} ${2 * IN.rim + 4} ${2 * IN.rim + 4}" role="img" aria-label="Dartscheibe zum Antippen">${s}<g class="pk-marks"></g><g class="pk-flash"></g></svg>`;
        const svg = el.querySelector('svg');

        function draw() {
            svg.querySelector('.pk-marks').innerHTML = marks.map((m, i) => `<g class="pk-mark${m.old ? ' is-old' : ''}" transform="translate(${m.x.toFixed(1)} ${m.y.toFixed(1)})"><circle r="6.5"></circle><text>${m.n}</text></g>`).join('');
        }
        svg.addEventListener('pointerdown', e => {
            if (!enabled || e.button > 0) return;
            const p = svg.createSVGPoint();
            p.x = e.clientX; p.y = e.clientY;
            const q = p.matrixTransform(svg.getScreenCTM().inverse());
            const d = segmentAt(q.x, q.y);
            d.bx = q.x; d.by = q.y;
            const f = svg.querySelector('.pk-flash');
            f.innerHTML = `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="10"></circle>`;
            setTimeout(() => { f.innerHTML = ''; }, 260);
            if (opts.onDart) opts.onDart(d, 'tap');
        });
        draw();
        return {
            // dart from a tap (bx/by) or from Autodarts (x/y, 1 = outer double, y up)
            mark(d, n) {
                let x = d.bx, y = d.by;
                if (typeof x !== 'number') {
                    if (typeof d.x === 'number' && typeof d.y === 'number') {
                        const r = Math.hypot(d.x, d.y), a = Math.atan2(d.x, d.y);
                        const rr = mapRadius(r);
                        x = rr * Math.sin(a); y = -rr * Math.cos(a);
                    } else {
                        const c = centerOf(d);
                        if (!c) return;     // a miss without a position: nothing to show on the board
                        x = c[0]; y = c[1];
                    }
                }
                marks = marks.filter(m => !m.old);
                marks.push({ x, y, n });
                draw();
            },
            pop() { marks.pop(); draw(); },
            fade() { marks.forEach(m => { m.old = true; }); draw(); },
            clear() { marks = []; draw(); },
            set(list) { marks = list.slice(); draw(); },
            get() { return marks.slice(); },
            enable(on) { enabled = on; svg.classList.toggle('is-off', !on); }
        };
    }

    // ── AUTODARTS ──
    async function autodarts({ onDart, onTakeout }) {
        if (!window.AutodartsInput || !user.player_id) return false;
        try {
            const res = await AutodartsInput.init({ supa, playerId: user.player_id, onDart, onTakeout });
            return !!res;
        } catch (e) { return false; }
    }

    // ── SOUND (small synthesized cues, no files) ──
    let ctx = null;
    let soundOn = true;
    try { soundOn = localStorage.getItem('fc47_party_sound') !== '0'; } catch (e) {}
    function tone(freq, start, dur, type = 'sine', gain = 0.12) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, ctx.currentTime + start);
        g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + start + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + start); o.stop(ctx.currentTime + start + dur + 0.05);
    }
    const CUES = {
        dart:  () => tone(520, 0, 0.07, 'triangle', 0.08),
        tick:  () => tone(1200, 0, 0.03, 'square', 0.03),
        click: () => { tone(180, 0, 0.08, 'square', 0.06); tone(90, 0.06, 0.12, 'square', 0.05); },
        crack: () => { [523, 659, 784].forEach((f, i) => tone(f, i * 0.08, 0.22, 'triangle', 0.1)); },
        bust:  () => { tone(220, 0, 0.18, 'sawtooth', 0.07); tone(160, 0.16, 0.28, 'sawtooth', 0.07); },
        win:   () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.1, 0.4, 'triangle', 0.1)); },
        alarm: () => { for (let i = 0; i < 4; i++) { tone(880, i * 0.32, 0.16, 'square', 0.06); tone(660, i * 0.32 + 0.16, 0.16, 'square', 0.06); } }
    };
    function sound(kind) {
        if (!soundOn || !CUES[kind]) return;
        try {
            ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
            if (ctx.state === 'suspended') ctx.resume();
            CUES[kind]();
        } catch (e) {}
    }
    function setSound(on) {
        soundOn = on;
        try { localStorage.setItem('fc47_party_sound', on ? '1' : '0'); } catch (e) {}
    }

    // ── RESULTS ──
    async function save(rows) {
        const list = rows.filter(r => r.player_id);
        if (!list.length) return true;
        const { error } = await fcDb.from('party_results').insert(list);
        if (error) { console.error('Party: Speichern fehlgeschlagen', error); return false; }
        return true;
    }
    async function results(game) {
        const { data, error } = await supa.from('party_results').select('*').eq('game', game).order('created_at', { ascending: false }).limit(1000);
        if (error) return null;   // table missing (SQL not run yet)
        return data || [];
    }

    const clock = ms => {
        const s = Math.max(0, Math.ceil(ms / 1000));
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    };

    async function fullscreen() {
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await document.documentElement.requestFullscreen();
        } catch (e) {}
    }

    // the three dart boxes of a visit, the same in every game:
    // small line = the field that was hit, big line = one short word (or the points),
    // state = plain, good, bad or miss
    function slots(list, next) {
        return [0, 1, 2].map(i => {
            const d = list[i];
            if (!d) return `<div class="pv-slot${i === next ? ' is-next' : ''}"><small>Dart ${i + 1}</small><b>–</b></div>`;
            const num = /^\d+$/.test(String(d.word));
            return `<div class="pv-slot is-${d.state || 'plain'}"><small>${esc(d.field)}</small><b class="${num ? 'is-num' : ''}">${d.dot ? `<i class="pv-dot" style="background:${esc(d.dot)}"></i>` : ''}${esc(d.word)}</b></div>`;
        }).join('');
    }

    window.FcParty = { user, supa, esc, avatar, loadMembers, board, autodarts, sound, setSound, soundOn: () => soundOn, save, results, clock, fullscreen, slots };
})();
