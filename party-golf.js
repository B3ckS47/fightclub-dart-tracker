// ── MINIGOLF (party-golf.html) ──
// Every dart is a shot. The number decides the direction (20 = up on the
// screen, the numbers around the ball show where each one goes), the
// distance from the bull decides how hard: close to the bull a gentle tap,
// out at the doubles a full shot. Bull and single bull are a short putt
// straight at the cup. Up to 9 darts per hole, then the hole counts 10.
// Three darts per visit, then the next player; fewest strokes wins.
//  Leicht: the number gives the direction, help arrow, big cup
//  Mittel: half-segment steps, no help, normal cup
//  Schwer: the exact angle of the dart, small cup
// Input: Autodarts (darts + take-out) or tapping the input board (FcParty).
(function () {
    'use strict';
    const P = window.FcParty, G = window.FcGolf;
    if (!P || !G) return;
    const { esc, avatar } = P;
    const $ = id => document.getElementById(id);
    const root = $('pg');

    const LEVELS = {
        easy:   { label: 'Leicht', text: 'Die Zahl gibt die Richtung vor. Ein gelber Keil zeigt, welche Zahl aufs Loch zeigt, und das Loch fängt großzügig.', step: 'segment', cup: 20, speed: 520, hint: true },
        medium: { label: 'Mittel', text: 'Ob der Dart links oder rechts im Segment steckt, dreht den Schlag ein Stück. Keine Zielhilfe.', step: 'half', cup: 15, speed: 440, hint: false },
        hard:   { label: 'Schwer', text: 'Der genaue Winkel des Darts zählt. Das Loch ist klein und will mit Gefühl angespielt werden.', step: 'exact', cup: 12, speed: 380, hint: false }
    };
    const LENGTHS = [3, 6, 9];
    const MAX_DARTS = 9;
    const MAX_CREW = 6;
    const BALL_R = 10;
    const DECEL = 300;           // units/s² on the grass
    const WALL_E = 0.78;         // energy kept at a rail
    const BUMPER_E = 1.05;       // posts kick a little

    let cfg = { level: 'easy', holes: 9, crew: [] };
    try { Object.assign(cfg, JSON.parse(localStorage.getItem('fc47_golf_cfg') || '{}'), { crew: [] }); } catch (e) {}
    let members = [];
    let guestNo = 0;
    let rows = null;
    let g = null;
    let undo = [];
    let board = null;
    let linked = false;
    let roll = null;             // running ball animation
    let queue = [];              // darts that came in while the ball was rolling
    let flashT = null;

    // ── SETUP ──
    function renderSetup() {
        stopRoll();
        g = null;
        document.documentElement.classList.remove('pv-playing');
        if (window.BoardCast) BoardCast.poke();
        const lv = LEVELS[cfg.level];
        root.innerHTML = `
            <section class="pv-setup">
                <header class="pv-hero">
                    <div class="pv-mark pg-mark" aria-hidden="true">${markSvg()}</div>
                    <div>
                        <h1 class="pv-word pg-word">Minigolf</h1>
                        <p>Jeder Dart ist ein Schlag. Die Zahl gibt die Richtung vor, der Abstand zum Bull die Stärke. Wer die wenigsten Schläge braucht, gewinnt.</p>
                    </div>
                </header>
                <div class="pv-setup-grid">
                    <div class="pv-form">
                        <section class="pv-panel" aria-labelledby="pg-len-h">
                            <h2 id="pg-len-h">Wie viele Bahnen?</h2>
                            <div class="pv-cards pv-cards--3" id="pg-lens">
                                ${LENGTHS.map(n => `<button type="button" data-len="${n}" aria-pressed="${cfg.holes === n}"><strong>${n} Bahnen</strong><span>${n === 3 ? 'Kurz und knackig, etwa 10 Minuten' : n === 6 ? 'Eine gute Runde, etwa 20 Minuten' : 'Der ganze Platz, etwa 30 Minuten'}</span><span class="pg-minis">${G.HOLES.slice(0, n).map(h => `<i title="${esc(h.name)}">${h.par}</i>`).join('')}</span></button>`).join('')}
                            </div>
                        </section>
                        <section class="pv-panel" aria-labelledby="pg-lv-h">
                            <h2 id="pg-lv-h">Schwierigkeit</h2>
                            <div class="pv-cards pv-cards--3" id="pg-levels">
                                ${Object.entries(LEVELS).map(([k, l]) => `<button type="button" data-level="${k}" aria-pressed="${cfg.level === k}"><strong>${l.label}</strong><span>${l.text}</span></button>`).join('')}
                            </div>
                        </section>
                        <section class="pv-panel" aria-labelledby="pg-crew-h">
                            <div class="pv-panel-head"><h2 id="pg-crew-h">Wer spielt mit?</h2><span id="pg-crew-note"></span></div>
                            <div class="pv-crew-pick" id="pg-crew"></div>
                            <form class="pv-guest" id="pg-guest">
                                <input type="text" id="pg-guest-name" maxlength="18" placeholder="Name eines Gastes" aria-label="Name eines Gastes">
                                <button type="submit">Gast dazu</button>
                            </form>
                        </section>
                        <button type="button" class="pv-go" id="pg-go">Abschlag</button>
                    </div>
                    <aside class="pv-side">
                        <section class="pv-panel" aria-labelledby="pg-how-h">
                            <h2 id="pg-how-h">So geht's</h2>
                            <div class="pg-how">${howSvg()}</div>
                            <ul class="pg-how-list">
                                <li><b>Die Zahl</b> ist die Richtung. Die 20 schickt den Ball nach oben, die 6 nach rechts.</li>
                                <li><b>Innen</b> ein kurzer Putt, <b>Triple</b> mittel, <b>außen</b> lang, <b>Doppel</b> voll. Im Ring zählt, wie weit außen der Dart steckt.</li>
                                <li><b>Bull</b> ist ein kurzer Putt direkt aufs Loch.</li>
                                <li>Höchstens ${MAX_DARTS} Darts pro Bahn, sonst zählt sie 10.</li>
                            </ul>
                        </section>
                        <section class="pv-panel" aria-labelledby="pg-lb-h">
                            <h2 id="pg-lb-h">Bestenliste, ${cfg.holes} Bahnen, ${lv.label}</h2>
                            <ol class="pv-lb" id="pg-lb"><li class="pv-muted">Lade …</li></ol>
                        </section>
                    </aside>
                </div>
            </section>`;

        $('pg-lens').addEventListener('click', e => { const b = e.target.closest('[data-len]'); if (b) { cfg.holes = Number(b.dataset.len); saveCfg(); renderSetup(); } });
        $('pg-levels').addEventListener('click', e => { const b = e.target.closest('[data-level]'); if (b) { cfg.level = b.dataset.level; saveCfg(); renderSetup(); } });
        $('pg-crew').addEventListener('click', e => {
            const b = e.target.closest('[data-pick]');
            if (!b) return;
            const key = b.dataset.pick;
            const at = cfg.crew.findIndex(c => c.key === key);
            if (at >= 0) cfg.crew.splice(at, 1);
            else if (cfg.crew.length < MAX_CREW) {
                const m = members.find(x => 'm' + x.id === key);
                if (m) cfg.crew.push({ key, id: m.id, name: m.name, avatar: m.avatar_url });
            }
            renderCrew();
        });
        $('pg-guest').addEventListener('submit', e => {
            e.preventDefault();
            const name = $('pg-guest-name').value.trim();
            if (!name || cfg.crew.length >= MAX_CREW) return;
            cfg.crew.push({ key: 'g' + (++guestNo), id: null, name, avatar: null, guest: true });
            $('pg-guest-name').value = '';
            renderCrew();
        });
        $('pg-go').addEventListener('click', start);
        renderCrew();
        renderBoardOfFame();
    }

    // little logo next to the title: a golf ball in front of the flag on a round green
    function markSvg() {
        let dimples = '';
        [[-14, -14], [0, -19], [14, -14], [-19, 0], [-6, -5], [7, -4], [19, 1], [-13, 12], [0, 8], [13, 13], [-4, 20], [8, 21]].forEach(([x, y]) => {
            dimples += `<circle cx="${x}" cy="${y}" r="3.1" fill="#D5DEE6"/>`;
        });
        return `<svg viewBox="0 0 120 120">
            <ellipse cx="60" cy="98" rx="52" ry="16" fill="#3F8A2C"/>
            <ellipse cx="60" cy="94" rx="52" ry="16" fill="#5FBE45" stroke="#F7F3E8" stroke-width="3"/>
            <ellipse cx="84" cy="92" rx="9" ry="3.5" fill="#0E2410"/>
            <line x1="84" y1="92" x2="84" y2="14" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round"/>
            <path d="M84 14 L110 22 L84 30 Z" fill="#E5483C"/>
            <ellipse cx="48" cy="92" rx="22" ry="5" fill="rgba(0,0,0,.25)"/>
            <g transform="translate(46 64)">
                <circle r="27" fill="#FFFFFF" stroke="#C9D3DC" stroke-width="2"/>
                ${dimples}
                <path d="M-18 -16 A24 24 0 0 1 4 -24" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity=".9"/>
            </g>
        </svg>`;
    }

    // small picture: a ball with arrows, the 20 goes up, the 6 to the right
    function howSvg() {
        return `<svg viewBox="0 0 320 150" aria-hidden="true">
            <rect x="6" y="6" width="308" height="138" rx="18" fill="#5FBE45" stroke="#F7F3E8" stroke-width="6"/>
            <g transform="translate(100 78) scale(.48)">${G.aimRose(0, 0, { r: 92, hint: 6 })}</g>
            <circle cx="100" cy="78" r="7" fill="#fff" stroke="#2546D9" stroke-width="3"/>
            <path d="M160 78 H236" stroke="#FFFFFF" stroke-width="4" stroke-dasharray="7 7" stroke-linecap="round"/>
            <circle cx="262" cy="80" r="11" fill="#0E2410" stroke="#E9F5DF" stroke-width="2"/>
            <line x1="262" y1="80" x2="262" y2="38" stroke="#fff" stroke-width="3"/><path d="M262 38 L286 45 L262 52Z" fill="#E5483C"/>
            <text x="198" y="104" class="pg-how-txt" text-anchor="middle">6 = nach rechts</text>
        </svg>`;
    }

    function saveCfg() {
        try { localStorage.setItem('fc47_golf_cfg', JSON.stringify({ level: cfg.level, holes: cfg.holes })); } catch (e) {}
    }

    function renderCrew() {
        const el = $('pg-crew');
        if (!el) return;
        const guests = cfg.crew.filter(c => c.guest);
        const chip = (key, name, url) => {
            const at = cfg.crew.findIndex(c => c.key === key);
            return `<button type="button" class="pv-pick" data-pick="${esc(key)}" aria-pressed="${at >= 0}">${avatar(url, name)}<strong>${esc(name)}</strong>${at >= 0 ? `<b class="pv-order" style="background:${G.COLORS[at]}">${at + 1}</b>` : ''}</button>`;
        };
        el.innerHTML = members.length || guests.length
            ? members.map(m => chip('m' + m.id, m.name, m.avatar_url)).join('') + guests.map(gst => chip(gst.key, gst.name + ' (Gast)', null)).join('')
            : '<p class="pv-muted">Mitglieder werden geladen …</p>';
        const n = cfg.crew.length;
        $('pg-crew-note').textContent = n ? `${n} ${n === 1 ? 'Person' : 'Personen'}, die Zahl ist die Reihenfolge und die Ballfarbe` : 'Tippe die Namen in der Reihenfolge am Board an.';
        const go = $('pg-go');
        go.disabled = !n;
        go.textContent = n ? 'Abschlag' : 'Erst die Mitspieler wählen';
    }

    async function renderBoardOfFame() {
        if (rows === null) rows = await P.results('golf');
        const el = $('pg-lb');
        if (!el) return;
        if (rows === null) { el.innerHTML = '<li class="pv-muted">Die Bestenliste startet, sobald die Datenbank eingerichtet ist.</li>'; return; }
        const best = {};
        rows.filter(r => r.level === cfg.level && r.meta && r.meta.holes === cfg.holes && r.score).forEach(r => {
            const k = String(r.player_id);
            if (!best[k] || r.score < best[k].score) best[k] = r;
        });
        const list = Object.values(best).sort((a, b) => a.score - b.score).slice(0, 8);
        const name = id => (members.find(m => String(m.id) === String(id)) || {}).name || '?';
        const lbAv = id => { const m = members.find(x => String(x.id) === String(id)) || {}; return avatar(m.avatar_url, m.name || '?', 'pk-av--lb'); };
        const par = G.HOLES.slice(0, cfg.holes).reduce((s, h) => s + h.par, 0);
        el.innerHTML = list.length
            ? list.map((r, i) => `<li><b class="pv-rank">${i + 1}</b>${lbAv(r.player_id)}<span>${esc(name(r.player_id))}<small>${toPar(r.score - par)}</small></span><b>${r.score} Schläge</b></li>`).join('')
            : '<li class="pv-muted">Auf dieser Länge und Stufe hat noch niemand gespielt.</li>';
    }
    const toPar = d => d === 0 ? 'genau Par' : d > 0 ? `${d} über Par` : `${-d} unter Par`;

    // ── GAME ──
    function start() {
        if (!cfg.crew.length) return;
        const holes = G.HOLES.slice(0, cfg.holes);
        g = {
            level: cfg.level, holes, hi: 0,
            players: cfg.crew.map((c, i) => ({ ...c, color: G.COLORS[i % G.COLORS.length], strokes: holes.map(() => null), ball: null, holed: false, darts: 0 })),
            cur: 0,
            turn: { darts: [] },
            phase: 'throw',          // 'throw' | 'takeout' | 'holeEnd' | 'over'
            note: null, trail: null, result: null
        };
        startHole();
        undo = [];
        document.documentElement.classList.add('pv-playing');
        renderGame();
        P.sound('click');
    }

    function startHole() {
        const h = hole();
        g.players.forEach(p => { p.ball = { x: h.tee[0], y: h.tee[1] }; p.holed = false; p.darts = 0; });
        g.cur = 0;
        g.turn = { darts: [] };
        g.phase = 'throw';
        g.trail = null;
        g.note = null;
    }

    const hole = () => g.holes[g.hi];
    const player = () => g.players[g.cur];
    const total = p => p.strokes.reduce((s, v) => s + (v || 0), 0);
    const parSoFar = () => g.holes.slice(0, g.hi + 1).reduce((s, h) => s + h.par, 0);

    function renderGame() {
        root.innerHTML = `
            <section class="pv-game pg-game" aria-label="Minigolf">
                <header class="pv-top">
                    <span class="pv-word pv-word--small pg-word">Minigolf</span>
                    <span class="pv-tag" id="pg-tag"></span>
                    <div class="pv-top-actions">
                        <button type="button" id="pg-sound" aria-pressed="${P.soundOn()}">Ton</button>
                        <button type="button" id="pg-full">Vollbild</button>
                        <button type="button" id="pg-quit">Beenden</button>
                    </div>
                </header>
                <div class="pv-stage pg-stage">
                    <aside class="pv-left">
                        <ul class="pv-crew" id="pg-crew-list"></ul>
                        <div class="pv-input">
                            <div class="pv-board" id="pg-board"></div>
                            <p class="pv-input-note" id="pg-input-note"></p>
                            <div class="pv-input-btns">
                                <button type="button" id="pg-miss">Daneben</button>
                                <button type="button" id="pg-undo">Dart korrigieren</button>
                            </div>
                        </div>
                    </aside>
                    <div class="pg-center">
                        <div class="pg-course" id="pg-course"></div>
                        <div class="pv-flash" id="pg-flash" aria-live="assertive"></div>
                    </div>
                    <aside class="pv-right">
                        <section class="pv-turn" aria-live="polite">
                            <div class="pv-turn-who" id="pg-who"></div>
                            <div class="pg-strokes" id="pg-strokes"></div>
                            <div class="pv-turn-darts" id="pg-darts"></div>
                        </section>
                        <section class="pg-card" aria-label="Zwischenstand">
                            <table id="pg-card"></table>
                        </section>
                    </aside>
                </div>
                <footer class="pv-status" id="pg-status"></footer>
                <div class="pv-over" id="pg-over" hidden></div>
            </section>`;
        board = P.board($('pg-board'), { onDart: d => dart(d) });
        $('pg-miss').addEventListener('click', () => dart({ name: 'Miss', number: 0, multiplier: 0, points: 0 }));
        $('pg-undo').addEventListener('click', undoDart);
        $('pg-quit').addEventListener('click', quit);
        $('pg-full').addEventListener('click', () => P.fullscreen());
        $('pg-sound').addEventListener('click', e => { P.setSound(!P.soundOn()); e.currentTarget.setAttribute('aria-pressed', String(P.soundOn())); });
        $('pg-status').addEventListener('click', e => { if (e.target.closest('[data-next]')) next(); });
        drawCourse();
        render();
    }

    function drawCourse() {
        $('pg-course').innerHTML = G.svg(hole(), { id: 'pg' });
    }

    // balls, numbers around the active ball, the last path
    function drawLive(rolling) {
        const svg = root.querySelector('.pg-svg');
        if (!svg) return;
        const p = player();
        const lv = LEVELS[g.level];
        const aim = svg.querySelector('[data-layer="aim"]');
        aim.innerHTML = !rolling && g.phase === 'throw' && !p.holed
            ? (lv.hint ? reach(p.ball.x, p.ball.y) : '') + G.aimRose(p.ball.x, p.ball.y, { hint: lv.hint ? G.segmentTowards([p.ball.x, p.ball.y], hole().cup) : null })
            : '';
        svg.querySelector('[data-layer="trail"]').innerHTML = g.trail && g.trail.length > 1
            ? `<polyline points="${g.trail.map(q => q[0].toFixed(0) + ',' + q[1].toFixed(0)).join(' ')}" fill="none" stroke="rgba(255,255,255,.8)" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round"/>`
            : '';
        svg.querySelector('[data-layer="balls"]').innerHTML = g.players
            .map((pl, i) => ({ pl, i }))
            .filter(({ pl }) => !pl.holed)
            .sort((a, b) => (a.i === g.cur) - (b.i === g.cur))
            .map(({ pl, i }) => G.ball(pl.ball.x, pl.ball.y, pl.color, { dim: i !== g.cur, r: BALL_R }))
            .join('');
    }

    // "Leicht": how far the ball rolls from here, for the triple and the double (without rails)
    // only drawn on the lane itself, the label sits on the line towards the cup
    function reach(x, y) {
        const cup = hole().cup;
        const dx = cup[0] - x, dy = cup[1] - y, l = Math.hypot(dx, dy) || 1;
        return `<g clip-path="url(#pg-lane)">` + [['Triple', 320], ['Doppel', 730]].map(([t, d]) =>
            `<circle cx="${x}" cy="${y}" r="${d}" fill="none" stroke="rgba(255,255,255,.6)" stroke-width="2.5" stroke-dasharray="10 10"/>` +
            `<text x="${(x + dx / l * d).toFixed(0)}" y="${(y + dy / l * d - 8).toFixed(0)}" class="pg-reach">${t}</text>`).join('') + '</g>';
    }

    function render() {
        if (!g || !$('pg-course')) return;
        const p = player();
        const h = hole();
        $('pg-tag').textContent = `Bahn ${g.hi + 1} von ${g.holes.length}: ${h.name}, Par ${h.par}, ${LEVELS[g.level].label}`;

        $('pg-crew-list').innerHTML = g.players.map((pl, i) => {
            const now = i === g.cur && g.phase !== 'over' && g.phase !== 'holeEnd';
            const s = pl.strokes[g.hi];
            return `<li class="${now ? 'is-now' : ''}${pl.holed ? ' is-done' : ''}"><span class="pg-dot" style="background:${pl.color}"></span>${avatar(pl.avatar, pl.name)}<div><strong>${esc(pl.name)}</strong>${now ? `<small>${g.phase === 'takeout' ? 'Darts ziehen' : 'am Abschlag'}</small>` : pl.holed ? '<small>eingelocht</small>' : ''}</div><span class="pv-crew-meta"><b>${s == null ? pl.darts : s}</b> hier, <b>${total(pl) + (s == null ? pl.darts : 0)}</b> gesamt</span></li>`;
        }).join('');

        $('pg-who').innerHTML = `${avatar(p.avatar, p.name)}<div><strong>${esc(p.name)}</strong><small>${p.holed ? 'eingelocht' : g.phase === 'takeout' ? 'Aufnahme vorbei' : `Schlag ${p.darts + 1} auf Bahn ${g.hi + 1}`}</small></div>`;
        $('pg-strokes').innerHTML = Array.from({ length: MAX_DARTS }, (_, i) => `<i class="${i < p.darts ? 'is-used' : ''}${i === p.darts && !p.holed ? ' is-next' : ''}"></i>`).join('') + `<span>${p.darts} von ${MAX_DARTS} Darts</span>`;
        $('pg-darts').innerHTML = P.slots(g.turn.darts.map(slotOf), g.phase === 'throw' ? g.turn.darts.length : -1);

        // score card: holes across, players down
        const n = g.holes.length;
        $('pg-card').innerHTML = `<thead><tr><th></th>${g.holes.map((hh, i) => `<th class="${i === g.hi ? 'is-now' : ''}">${i + 1}</th>`).join('')}<th>Σ</th></tr><tr class="pg-par"><td>Par</td>${g.holes.map(hh => `<td>${hh.par}</td>`).join('')}<td>${g.holes.reduce((s, hh) => s + hh.par, 0)}</td></tr></thead>
            <tbody>${g.players.map(pl => `<tr><th><span class="pg-dot" style="background:${pl.color}"></span>${esc(pl.name)}</th>${pl.strokes.map((s, i) => `<td class="${s == null ? '' : s === 1 ? 'is-ace' : s < g.holes[i].par ? 'is-under' : s > g.holes[i].par ? 'is-over' : ''}">${s == null ? (i === g.hi && pl.darts ? `<em>${pl.darts}</em>` : '') : s}</td>`).join('')}<td><b>${total(pl) || ''}</b></td></tr>`).join('')}</tbody>`;
        $('pg-card').classList.toggle('is-long', n > 6);

        const canThrow = g.phase === 'throw' && !p.holed;
        if (board) board.enable(canThrow);
        $('pg-miss').disabled = !canThrow;
        $('pg-undo').disabled = !undo.length || g.phase === 'over' || g.phase === 'holeEnd';
        $('pg-input-note').textContent = linked ? 'Autodarts ist verbunden, die Darts kommen von selbst. Antippen geht trotzdem.' : 'Tippe auf die Stelle, an der der Dart steckt.';

        const st = $('pg-status');
        st.className = 'pv-status';
        if (g.phase === 'takeout') {
            st.classList.add(g.note === 'in' ? 'is-ok' : 'is-wait');
            const why = g.note === 'in' ? 'Eingelocht! ' : g.note === 'max' ? `${MAX_DARTS} Darts sind voll, die Bahn zählt 10. ` : '';
            st.innerHTML = `<span>${why}${esc(p.name)}, Darts ziehen.${linked ? ' Es geht von selbst weiter.' : ''}</span><button type="button" class="pv-next" data-next>Weiter <kbd>Leertaste</kbd></button>`;
        } else if (g.phase === 'holeEnd') {
            st.classList.add('is-ok');
            st.innerHTML = `<span>Bahn ${g.hi + 1} ist gespielt.</span><button type="button" class="pv-next" data-next>${g.hi + 1 < g.holes.length ? 'Nächste Bahn' : 'Zum Ergebnis'} <kbd>Leertaste</kbd></button>`;
        } else if (g.phase === 'throw') {
            st.innerHTML = `<span><strong>${esc(p.name)}</strong> ist dran. Zahl = Richtung, Abstand zum Bull = Stärke, Bull = kurzer Putt aufs Loch.</span><span class="pv-keys"><kbd>Strg</kbd>+<kbd>Z</kbd> korrigieren, <kbd>0</kbd> daneben</span>`;
        } else st.innerHTML = '';
        drawLive(!!roll);
        if (window.BoardCast) BoardCast.poke();
    }

    function flash(text, kind) {
        const f = $('pg-flash');
        if (!f) return;
        f.className = 'pv-flash is-' + kind;
        f.textContent = text;
        clearTimeout(flashT);
        flashT = setTimeout(() => { f.className = 'pv-flash'; }, 1600);
    }

    // ── SHOTS ──
    const REAL = [[0, 0], [3.74, 0], [9.35, 0], [58.2, 0], [62.9, 0], [95.3, 0], [100, 0]];
    const IN = [0, 5, 12, 46, 62, 82, 100];      // input board rings (party-kit.js)
    // tap position (input board) → real radius 0..1 and angle
    function geometry(d) {
        if (typeof d.bx === 'number') {
            const r = Math.hypot(d.bx, d.by);
            let rr = 1.05;
            for (let i = 1; i < IN.length; i++) if (r <= IN[i]) { rr = (REAL[i - 1][0] + (r - IN[i - 1]) / (IN[i] - IN[i - 1]) * (REAL[i][0] - REAL[i - 1][0])) / 100; break; }
            let a = Math.atan2(d.bx, -d.by) * 180 / Math.PI;
            return { r: rr, angle: a < 0 ? a + 360 : a };
        }
        if (typeof d.x === 'number' && typeof d.y === 'number') {
            let a = Math.atan2(d.x, d.y) * 180 / Math.PI;
            return { r: Math.hypot(d.x, d.y), angle: a < 0 ? a + 360 : a };
        }
        return null;
    }

    // what a dart does: { kind: 'miss' | 'putt' | 'shot', angle, dist, label, how }
    function shotOf(d) {
        const pts = d.points != null ? d.points : (d.number || 0) * (d.multiplier || 0);
        if (!pts || !d.number) return { kind: 'miss', label: '0', how: 'daneben, Schlag zählt' };
        const geo = geometry(d);
        const p = player();
        if (d.number === 25) {
            const cup = hole().cup;
            const dx = cup[0] - p.ball.x, dy = cup[1] - p.ball.y;
            const dist = Math.hypot(dx, dy);
            let a = Math.atan2(dx, -dy) * 180 / Math.PI; if (a < 0) a += 360;
            const max = d.multiplier === 2 ? 260 : 150;
            return { kind: 'shot', angle: a, dist: Math.max(50, Math.min(dist + 28, max)), label: d.multiplier === 2 ? 'Bull' : '25', how: 'Putt aufs Loch' };
        }
        const segAngle = G.ORDER.indexOf(d.number) * 18;
        let angle = segAngle;
        const step = LEVELS[g.level].step;
        if (geo && step !== 'segment') {
            let off = ((geo.angle - segAngle + 540) % 360) - 180;
            off = Math.max(-9, Math.min(9, off));
            angle = step === 'exact' ? segAngle + off : segAngle + (off < 0 ? -4.5 : 4.5);
        }
        // strength by ring, finer within the ring by the distance to the bull
        const { dist, how } = power(d.multiplier, geo ? geo.r : null);
        const label = (d.multiplier === 3 ? 'T' : d.multiplier === 2 ? 'D' : '') + d.number;
        return { kind: 'shot', angle: (angle + 360) % 360, dist, label, how };
    }

    // How far the ball rolls (without rails), by the ring the dart is in:
    //   inner single  60 to 260   short putts, the closer to the bull the softer
    //   triple        300 to 340  a medium shot
    //   outer single  380 to 620  long
    //   double        700 to 760  the full shot
    // Without a position (Autodarts sends none now and then) the middle of the ring.
    const RINGS = {
        inner:  { from: 0.094, to: 0.582, d0: 60,  d1: 260, how: 'kurz' },
        triple: { from: 0.582, to: 0.629, d0: 300, d1: 340, how: 'mittel' },
        outer:  { from: 0.629, to: 0.953, d0: 380, d1: 620, how: 'lang' },
        double: { from: 0.953, to: 1.0,   d0: 700, d1: 760, how: 'voll' }
    };
    function power(mult, r) {
        let ring;
        if (mult === 3) ring = RINGS.triple;
        else if (mult === 2) ring = RINGS.double;
        else ring = r != null && r < 0.582 ? RINGS.inner : RINGS.outer;
        const t = r == null ? 0.5 : Math.max(0, Math.min(1, (r - ring.from) / (ring.to - ring.from)));
        return { dist: ring.d0 + t * (ring.d1 - ring.d0), how: ring.how };
    }

    function snapshot() {
        undo.push({ g: JSON.parse(JSON.stringify(g)), marks: board ? board.get() : [] });
        if (undo.length > 40) undo.shift();
    }

    // dart box: the field small, how hard the shot was big
    const HOW = { kurz: 'Kurz', mittel: 'Mittel', lang: 'Lang', voll: 'Voll', 'Putt aufs Loch': 'Putt' };
    function slotOf(d) {
        const miss = d.res === 'bust';
        return { field: miss ? '–' : d.label, word: d.res === 'crack' ? 'Drin' : miss ? 'Daneben' : HOW[d.how] || d.how, state: d.res === 'crack' ? 'good' : miss ? 'miss' : 'plain' };
    }

    function dart(d) {
        if (!g) return;
        if (g.phase === 'takeout') next();
        if (g.phase !== 'throw') return;
        if (roll) { queue.push(d); return; }
        const p = player();
        if (p.holed) return;
        snapshot();
        const s = shotOf(d);
        g.turn.darts.push({ label: s.label, how: s.how, res: s.kind === 'miss' ? 'bust' : 'add' });
        p.darts++;
        if (board) board.mark(d, g.turn.darts.length);
        g.note = null;
        if (s.kind === 'miss') { P.sound('bust'); afterShot(false); return; }
        P.sound('dart');
        shoot(s);
    }

    // ── PHYSICS ──
    function shoot(s) {
        const p = player();
        const h = hole();
        const segs = G.segments(h);
        const lv = LEVELS[g.level];
        const v0 = Math.sqrt(2 * DECEL * s.dist);
        const a = s.angle * Math.PI / 180;
        const b = { x: p.ball.x, y: p.ball.y, vx: v0 * Math.sin(a), vy: -v0 * Math.cos(a) };
        const trail = [[b.x, b.y]];
        let last = performance.now(), holed = false, clack = 0;
        g.trail = trail;
        render();

        function step(dt) {
            const sp = Math.hypot(b.vx, b.vy);
            const n = Math.max(1, Math.ceil(sp * dt / 3));
            const h2 = dt / n;
            for (let k = 0; k < n; k++) {
                const speed = Math.hypot(b.vx, b.vy);
                if (speed <= 0.5) { b.vx = b.vy = 0; return true; }
                b.x += b.vx * h2; b.y += b.vy * h2;
                // rails
                for (const [x0, y0, x1, y1] of segs) {
                    const ex = x1 - x0, ey = y1 - y0, l2 = ex * ex + ey * ey;
                    let t = ((b.x - x0) * ex + (b.y - y0) * ey) / l2;
                    t = Math.max(0, Math.min(1, t));
                    const qx = x0 + t * ex, qy = y0 + t * ey;
                    const dx = b.x - qx, dy = b.y - qy, dd = Math.hypot(dx, dy);
                    if (dd < BALL_R && dd > 0) {
                        const nx = dx / dd, ny = dy / dd, vn = b.vx * nx + b.vy * ny;
                        if (vn < 0) { b.vx -= (1 + WALL_E) * vn * nx; b.vy -= (1 + WALL_E) * vn * ny; if (performance.now() - clack > 90) { P.sound('tick'); clack = performance.now(); } }
                        b.x = qx + nx * BALL_R; b.y = qy + ny * BALL_R;
                    }
                }
                // posts
                for (const bp of h.bumpers) {
                    const dx = b.x - bp.x, dy = b.y - bp.y, dd = Math.hypot(dx, dy), min = bp.r + BALL_R;
                    if (dd < min && dd > 0) {
                        const nx = dx / dd, ny = dy / dd, vn = b.vx * nx + b.vy * ny;
                        if (vn < 0) { b.vx -= (1 + BUMPER_E) * vn * nx; b.vy -= (1 + BUMPER_E) * vn * ny; P.sound('tick'); }
                        b.x = bp.x + nx * min; b.y = bp.y + ny * min;
                    }
                }
                // cup: slow enough over the hole and it drops
                const cx = b.x - h.cup[0], cy = b.y - h.cup[1];
                if (Math.hypot(cx, cy) < lv.cup && Math.hypot(b.vx, b.vy) < lv.speed) { b.x = h.cup[0]; b.y = h.cup[1]; holed = true; return true; }
                // grass slows the ball down
                const sp2 = Math.hypot(b.vx, b.vy), ns = Math.max(0, sp2 - DECEL * h2);
                if (sp2 > 0) { b.vx *= ns / sp2; b.vy *= ns / sp2; }
            }
            return false;
        }

        function frame(now) {
            if (!roll) return;
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            const done = step(dt);
            p.ball = { x: b.x, y: b.y };
            const lp = trail[trail.length - 1];
            if (Math.hypot(b.x - lp[0], b.y - lp[1]) > 14) trail.push([b.x, b.y]);
            drawLive(true);
            if (done) {
                trail.push([b.x, b.y]);
                roll = null;
                afterShot(holed);
                return;
            }
            roll.id = requestAnimationFrame(frame);
        }
        roll = { id: requestAnimationFrame(frame) };
    }

    function stopRoll() {
        if (roll) cancelAnimationFrame(roll.id);
        roll = null;
        queue = [];
    }

    function afterShot(holed) {
        const p = player();
        if (holed) {
            p.holed = true;
            p.strokes[g.hi] = p.darts;
            P.sound(p.darts === 1 ? 'win' : 'crack');
            const d = p.darts - hole().par;
            flash(p.darts === 1 ? 'Hole in One!' : d <= -2 ? 'Eagle!' : d === -1 ? 'Birdie!' : d === 0 ? 'Par, eingelocht' : 'Eingelocht', 'ok');
            const last = g.turn.darts[g.turn.darts.length - 1];
            if (last) last.res = 'crack';
            return endTurn('in');
        }
        if (p.darts >= MAX_DARTS) {
            p.holed = true;                 // done with this hole, it counts 10
            p.strokes[g.hi] = MAX_DARTS + 1;
            flash('Bahn zählt 10', 'bad');
            return endTurn('max');
        }
        if (g.turn.darts.length >= 3) return endTurn('darts');
        render();
        if (queue.length) { const d = queue.shift(); setTimeout(() => dart(d), 120); }
    }

    function endTurn(note) {
        queue = [];
        g.phase = 'takeout';
        g.note = note;
        render();
    }

    function next() {
        if (!g) return;
        if (g.phase === 'holeEnd') return nextHole();
        if (g.phase !== 'takeout') return;
        if (board) board.clear();
        g.turn = { darts: [] };
        g.note = null;
        g.trail = null;
        undo = [];
        const n = g.players.length;
        let k = g.cur;
        for (let i = 0; i < n; i++) {
            k = (k + 1) % n;
            if (!g.players[k].holed) break;
        }
        if (g.players[k].holed) {
            g.phase = 'holeEnd';
            P.sound('click');
            render();
            showHoleEnd();
            return;
        }
        g.cur = k;
        g.phase = 'throw';
        P.sound('click');
        render();
    }

    function showHoleEnd() {
        const over = $('pg-over');
        const h = hole();
        const list = g.players.slice().sort((a, b) => a.strokes[g.hi] - b.strokes[g.hi]);
        over.className = 'pv-over pg-over';
        over.innerHTML = `<div class="pv-over-card pg-hole-card">
            <small>Bahn ${g.hi + 1} von ${g.holes.length}, Par ${h.par}</small>
            <h2>${esc(h.name)}</h2>
            <ol class="pv-over-list">${list.map(pl => { const s = pl.strokes[g.hi]; return `<li><span class="pg-dot" style="background:${pl.color}"></span>${avatar(pl.avatar, pl.name)}<strong>${esc(pl.name)}</strong><span>${s} ${s === 1 ? 'Schlag' : 'Schläge'}${s === 1 ? ', Hole in One' : ''}, gesamt ${total(pl)}</span></li>`; }).join('')}</ol>
            <div class="pv-over-btns"><button type="button" class="pv-go" data-next>${g.hi + 1 < g.holes.length ? 'Nächste Bahn' : 'Zum Ergebnis'}</button></div></div>`;
        over.hidden = false;
        requestAnimationFrame(() => over.classList.add('is-shown'));
        over.querySelector('[data-next]').addEventListener('click', nextHole);
    }

    function nextHole() {
        if (!g || g.phase !== 'holeEnd') return;
        const over = $('pg-over');
        over.hidden = true; over.classList.remove('is-shown');
        if (g.hi + 1 >= g.holes.length) return finish();
        g.hi++;
        startHole();
        undo = [];
        if (board) board.clear();
        drawCourse();
        render();
        P.sound('click');
    }

    function undoDart() {
        if (!undo.length || !g || g.phase === 'over' || g.phase === 'holeEnd') return;
        stopRoll();
        const snap = undo.pop();
        g = snap.g;
        if (board) board.set(snap.marks);
        render();
    }

    async function quit() {
        if (!g || g.phase === 'over') { renderSetup(); return; }
        const ok = window.showConfirm ? await showConfirm('Beenden', 'Die Runde abbrechen? Es wird nichts gespeichert.', '⛳') : confirm('Die Runde abbrechen?');
        if (!ok) return;
        renderSetup();
    }

    // ── END ──
    function ranking() {
        return g.players.slice().sort((a, b) => total(a) - total(b));
    }

    function finish() {
        g.phase = 'over';
        const list = ranking();
        const par = g.holes.reduce((s, h) => s + h.par, 0);
        const best = total(list[0]);
        const winners = list.filter(p => total(p) === best);
        const solo = g.players.length === 1;
        g.result = {
            title: solo ? `${best} Schläge` : winners.length > 1 ? 'Unentschieden' : `${list[0].name} gewinnt`,
            text: solo ? `${toPar(best - par)} auf ${g.holes.length} Bahnen.` : `Mit ${best} Schlägen, ${toPar(best - par)}.`,
            ranking: list.map((p, i) => ({ name: `${list.findIndex(q => total(q) === total(p)) + 1}. ${p.name}`, text: `${total(p)} Schläge, ${toPar(total(p) - par)}` }))
        };
        const over = $('pg-over');
        over.className = 'pv-over pg-over is-final';
        over.innerHTML = `<div class="pv-over-card is-win">
            <small>Runde vorbei, Par ${par}</small>
            <h2>${esc(g.result.title)}</h2>
            <p>${esc(g.result.text)}</p>
            ${solo ? '' : `<ol class="pv-over-list">${list.map(p => `<li><b class="pv-rank">${list.findIndex(q => total(q) === total(p)) + 1}</b><span class="pg-dot" style="background:${p.color}"></span>${avatar(p.avatar, p.name)}<strong>${esc(p.name)}</strong><span>${total(p)} Schläge, ${toPar(total(p) - par)}</span></li>`).join('')}</ol>`}
            <div class="pv-over-btns"><button type="button" class="pv-go" data-again>Noch eine Runde</button><button type="button" class="pv-ghost" data-setup>Spieler und Bahnen ändern</button><a class="pv-ghost" href="party.html">Zur Party-Übersicht</a></div></div>`;
        over.hidden = false;
        requestAnimationFrame(() => over.classList.add('is-shown'));
        over.querySelector('[data-again]').addEventListener('click', () => start());
        over.querySelector('[data-setup]').addEventListener('click', () => renderSetup());
        P.sound('win');
        render();
        store(list, par);
    }

    async function store(list, par) {
        const crew = g.players.map(p => p.name);
        const out = list.map(p => ({
            player_id: p.id, game: 'golf', mode: g.players.length === 1 ? 'solo' : 'group', level: g.level,
            score: total(p), time_ms: null, won: g.players.length > 1 && total(p) === total(list[0]),
            meta: { holes: g.holes.length, par, perHole: p.strokes, crew, aces: p.strokes.filter(s => s === 1).length }
        }));
        const ok = await P.save(out);
        if (ok) rows = null;
    }

    // ── BOARD DISPLAY (anzeige.html via board-cast.js, drawn by party-display.js) ──
    function castState() {
        if (!g) return null;
        const p = player();
        return {
            title: 'MINIGOLF',
            party: {
                game: 'golf',
                hi: g.hi, holes: g.holes.length, holeIndex: G.HOLES.indexOf(hole()),
                name: hole().name, par: hole().par, level: LEVELS[g.level].label,
                phase: g.phase, note: g.note, rolling: !!roll,
                player: { name: p.name, color: p.color, darts: p.darts },
                darts: g.turn.darts.map(d => ({ label: d.label, how: d.how, res: d.res, ...slotOf(d) })),
                balls: g.players.map((pl, i) => ({ x: Math.round(pl.ball.x), y: Math.round(pl.ball.y), color: pl.color, holed: pl.holed, active: i === g.cur })),
                hint: LEVELS[g.level].hint && !p.holed ? G.segmentTowards([p.ball.x, p.ball.y], hole().cup) : null,
                pars: g.holes.map(h => h.par),
                players: g.players.map((pl, i) => ({ name: pl.name, color: pl.color, strokes: pl.strokes, now: pl.darts, total: total(pl), active: i === g.cur })),
                result: g.phase === 'over' ? g.result : null
            }
        };
    }
    if (window.BoardCast) BoardCast.source(castState);

    window.FcGolfGame = { dart: d => dart(d), next: () => next(), state: () => g };

    // ── KEYS ──
    document.addEventListener('keydown', e => {
        if (!g || e.target.closest('input, textarea')) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoDart(); return; }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if ((e.key === ' ' || e.key === 'Enter') && (g.phase === 'takeout' || g.phase === 'holeEnd')) { e.preventDefault(); next(); }
        else if ((e.key === '0' || e.key.toLowerCase() === 'm') && g.phase === 'throw') { e.preventDefault(); dart({ name: 'Miss', number: 0, multiplier: 0, points: 0 }); }
    });

    // ── START ──
    (async () => {
        renderSetup();
        members = await P.loadMembers();
        const me = members.find(m => String(m.id) === String(P.user.player_id));
        if (me && !cfg.crew.length) cfg.crew.push({ key: 'm' + me.id, id: me.id, name: me.name, avatar: me.avatar_url });
        renderCrew();
        renderBoardOfFame();
        linked = await P.autodarts({
            onDart: d => dart(d),
            onTakeout: () => { if (g && g.phase === 'takeout') next(); }
        });
        if (g) render();
    })();
})();
