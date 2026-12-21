// ── SCHIFFE VERSENKEN (party-ships.html) ──
// Every player has a fleet hidden somewhere on the board: small boats sink
// after one hit, submarines after two, carriers after three. Nobody knows
// where the ships are, not even their own. Three darts per visit:
//  - a dart close enough to a ship hits it (how close depends on the level)
//  - a hit on someone else's ship scores a point, sinking it one more
//  - a hit on your own ship hurts your own fleet (friendly fire)
//  - a miss sends a sonar ping: how close the nearest ship is
// Alone: sink the whole fleet with as few darts as possible.
// Together: lose your fleet and you're out, the last fleet afloat wins.
// The radar is the dartboard: tap where the dart is, or let Autodarts send it.
(function () {
    'use strict';
    const P = window.FcParty;
    if (!P || !window.FcShips) return;
    const { esc, avatar } = P;
    const $ = id => document.getElementById(id);
    const root = $('ps');

    const LEVELS = {
        easy:   { label: 'Leicht', text: 'Auch ein knapper Fehlwurf trifft noch. Das Sonar sagt heiß, warm oder kalt.', hit: 0.13, ping: 3 },
        medium: { label: 'Mittel', text: 'Der Dart muss näher ans Schiff. Das Sonar sagt nur noch warm oder kalt.', hit: 0.095, ping: 2 },
        hard:   { label: 'Schwer', text: 'Nur ein Volltreffer zählt, und das Sonar schweigt.', hit: 0.065, ping: 0 }
    };
    const FLEETS = {
        3: ['s', 'm', 'l'],
        5: ['s', 's', 'm', 'm', 'l'],
        7: ['s', 's', 's', 'm', 'm', 'l', 'l']
    };
    const { KIND, shipShape } = window.FcShips;
    const C = window.FcShips;
    const COLORS = ['#3FB6F5', '#FF5A6A', '#F2B34B', '#B48CFF', '#3FE0A0', '#FF8AD8'];
    const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
    const RING = { bull: 0.0374, outer: 0.0935, trpIn: 0.582, trpOut: 0.629, dblIn: 0.953 };
    const MAX_CREW = 6;

    let cfg = { level: 'easy', ships: 5, owner: true, clips: true, crew: [] };
    try { Object.assign(cfg, JSON.parse(localStorage.getItem('fc47_ships_cfg') || '{}'), { crew: [] }); } catch (e) {}
    let members = [];
    let guestNo = 0;
    let rows = null;
    let g = null;
    let undo = [];
    let linked = false;
    let flashT = null;

    // ── SETUP ──
    function renderSetup() {
        g = null;
        C.stopClip();
        document.documentElement.classList.remove('pv-playing');
        if (window.BoardCast) BoardCast.poke();
        const lv = LEVELS[cfg.level];
        root.innerHTML = `
            <section class="pv-setup">
                <header class="pv-hero">
                    <div class="pv-mark ps-mark" aria-hidden="true">${radarMark()}</div>
                    <div>
                        <h1 class="pv-word ps-word">Schiffe versenken</h1>
                        <p>Auf der Scheibe liegen versteckte Schiffe, auch eure eigenen. Trefft die der anderen und haltet eure Flotte über Wasser.</p>
                    </div>
                </header>
                <div class="pv-setup-grid">
                    <div class="pv-form">
                        <section class="pv-panel" aria-labelledby="ps-fleet-h">
                            <h2 id="ps-fleet-h">Flotte pro Spieler</h2>
                            <div class="pv-cards pv-cards--3" id="ps-fleets">
                                ${Object.keys(FLEETS).map(n => `<button type="button" data-ships="${n}" aria-pressed="${cfg.ships === Number(n)}"><strong>${n} Schiffe</strong><span class="ps-fleet">${FLEETS[n].map(k => shipIcon(k)).join('')}</span><span>${fleetText(n)}</span></button>`).join('')}
                            </div>
                        </section>
                        <section class="pv-panel" aria-labelledby="ps-lv-h">
                            <h2 id="ps-lv-h">Radar</h2>
                            <div class="pv-cards pv-cards--3" id="ps-levels">
                                ${Object.entries(LEVELS).map(([k, l]) => `<button type="button" data-level="${k}" aria-pressed="${cfg.level === k}"><strong>${l.label}</strong><span>${l.text}</span></button>`).join('')}
                            </div>
                        </section>
                        <section class="pv-panel" aria-labelledby="ps-own-h">
                            <div class="pv-panel-head"><h2 id="ps-own-h">Sonar</h2><span>${cfg.level === 'hard' ? 'Bei Schwer ist das Sonar aus.' : 'Gilt, wenn mehrere spielen.'}</span></div>
                            <div class="pv-cards pv-cards--2" id="ps-owner">
                                <button type="button" data-owner="1" aria-pressed="${cfg.owner}"><strong>Mit Besitzer</strong><span class="ps-own-demo">${COLORS.slice(0, 3).map(c => `<i style="background:${c}"></i>`).join('')}</span><span>Der Ping zeigt in Spielerfarbe, wem das nächste Schiff gehört. So lassen sich eigene Schiffe meiden.</span></button>
                                <button type="button" data-owner="0" aria-pressed="${!cfg.owner}"><strong>Nur Entfernung</strong><span class="ps-own-demo"><i></i><i></i><i></i></span><span>Der Ping sagt nur, wie nah das nächste Schiff liegt. Wem es gehört, bleibt geheim.</span></button>
                            </div>
                        </section>
                        <section class="pv-panel" aria-labelledby="ps-crew-h">
                            <div class="pv-panel-head"><h2 id="ps-crew-h">Wer spielt mit?</h2><span id="ps-crew-note"></span></div>
                            <div class="pv-crew-pick" id="ps-crew"></div>
                            <form class="pv-guest" id="ps-guest">
                                <input type="text" id="ps-guest-name" maxlength="18" placeholder="Name eines Gastes" aria-label="Name eines Gastes">
                                <button type="submit">Gast dazu</button>
                            </form>
                        </section>
                        <button type="button" class="pv-go" id="ps-go">Flotte auslaufen lassen</button>
                    </div>
                    <aside class="pv-side">
                        <section class="pv-panel" aria-labelledby="ps-how-h">
                            <h2 id="ps-how-h">So geht's</h2>
                            <ul class="pg-how-list ps-how-list">
                                <li><b>Treffer</b> auf ein fremdes Schiff gibt einen Punkt, versenken noch einen.</li>
                                <li><b>Eigenes Schiff</b> getroffen? Das kostet deine Flotte, Punkte gibt es keine.</li>
                                <li><b>Daneben</b> pingt das Sonar und sagt, wie nah das nächste Schiff liegt${cfg.owner ? ', mit Besitzer auch wem es gehört' : ''}.</li>
                                <li><b>Allein</b> versenkst du eine ganze Flotte mit möglichst wenigen Darts.</li>
                                <li><b>Zu mehreren</b> fliegt raus, wer keine Schiffe mehr hat. Die letzte Flotte gewinnt.</li>
                            </ul>
                        </section>
                        <section class="pv-panel" aria-labelledby="ps-lb-h">
                            <h2 id="ps-lb-h">Bestenliste allein, ${cfg.ships} Schiffe, ${lv.label}</h2>
                            <ol class="pv-lb" id="ps-lb"><li class="pv-muted">Lade …</li></ol>
                        </section>
                    </aside>
                </div>
            </section>`;
        $('ps-fleets').addEventListener('click', e => { const b = e.target.closest('[data-ships]'); if (b) { cfg.ships = Number(b.dataset.ships); saveCfg(); renderSetup(); } });
        $('ps-owner').addEventListener('click', e => { const b = e.target.closest('[data-owner]'); if (b) { cfg.owner = b.dataset.owner === '1'; saveCfg(); renderSetup(); } });
        $('ps-levels').addEventListener('click', e => { const b = e.target.closest('[data-level]'); if (b) { cfg.level = b.dataset.level; saveCfg(); renderSetup(); } });
        $('ps-crew').addEventListener('click', e => {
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
        $('ps-guest').addEventListener('submit', e => {
            e.preventDefault();
            const name = $('ps-guest-name').value.trim();
            if (!name || cfg.crew.length >= MAX_CREW) return;
            cfg.crew.push({ key: 'g' + (++guestNo), id: null, name, avatar: null, guest: true });
            $('ps-guest-name').value = '';
            renderCrew();
        });
        $('ps-go').addEventListener('click', start);
        renderCrew();
        renderBoardOfFame();
    }

    function fleetText(n) {
        const c = { s: 0, m: 0, l: 0 };
        FLEETS[n].forEach(k => c[k]++);
        return [c.s && `${c.s} Schnellboot${c.s > 1 ? 'e' : ''}`, c.m && `${c.m} U-Boot${c.m > 1 ? 'e' : ''}`, c.l && `${c.l} Träger`].filter(Boolean).join(', ');
    }

    function saveCfg() {
        try { localStorage.setItem('fc47_ships_cfg', JSON.stringify({ level: cfg.level, ships: cfg.ships, owner: cfg.owner, clips: cfg.clips })); } catch (e) {}
    }

    function renderCrew() {
        const el = $('ps-crew');
        if (!el) return;
        const guests = cfg.crew.filter(c => c.guest);
        const chip = (key, name, url) => {
            const at = cfg.crew.findIndex(c => c.key === key);
            return `<button type="button" class="pv-pick" data-pick="${esc(key)}" aria-pressed="${at >= 0}">${avatar(url, name)}<strong>${esc(name)}</strong>${at >= 0 ? `<b class="pv-order" style="background:${COLORS[at]}">${at + 1}</b>` : ''}</button>`;
        };
        el.innerHTML = members.length || guests.length
            ? members.map(m => chip('m' + m.id, m.name, m.avatar_url)).join('') + guests.map(gst => chip(gst.key, gst.name + ' (Gast)', null)).join('')
            : '<p class="pv-muted">Mitglieder werden geladen …</p>';
        const n = cfg.crew.length;
        $('ps-crew-note').textContent = n === 1 ? 'Allein: du jagst eine fremde Flotte' : n ? `${n} Flotten, die Zahl ist die Reihenfolge und die Farbe` : 'Tippe die Namen in der Reihenfolge am Board an.';
        const go = $('ps-go');
        go.disabled = !n;
        go.textContent = n ? 'Flotte auslaufen lassen' : 'Erst die Mitspieler wählen';
    }

    async function renderBoardOfFame() {
        if (rows === null) rows = await P.results('ships');
        const el = $('ps-lb');
        if (!el) return;
        if (rows === null) { el.innerHTML = '<li class="pv-muted">Die Bestenliste startet, sobald die Datenbank eingerichtet ist.</li>'; return; }
        const best = {};
        rows.filter(r => r.mode === 'solo' && r.won && r.level === cfg.level && r.meta && r.meta.ships === cfg.ships).forEach(r => {
            const k = String(r.player_id);
            if (!best[k] || r.score < best[k].score) best[k] = r;
        });
        const list = Object.values(best).sort((a, b) => a.score - b.score).slice(0, 8);
        const name = id => (members.find(m => String(m.id) === String(id)) || {}).name || '?';
        const lbAv = id => { const m = members.find(x => String(x.id) === String(id)) || {}; return avatar(m.avatar_url, m.name || '?', 'pk-av--lb'); };
        el.innerHTML = list.length
            ? list.map((r, i) => `<li><b class="pv-rank">${i + 1}</b>${lbAv(r.player_id)}<span>${esc(name(r.player_id))}</span><b>${r.score} Darts</b></li>`).join('')
            : '<li class="pv-muted">Noch niemand hat diese Flotte allein versenkt.</li>';
    }

    // ── SHIPS AND GEOMETRY ──
    // board coordinates: x right, y up, 1 = outer edge of the doubles
    function placeFleet(kinds, taken, hitR, gap) {
        const ships = [];
        for (const kind of kinds) {
            const r0 = hitR + KIND[kind].extra;
            let placed = false;
            for (let tries = 0; tries < 300 && !placed; tries++) {
                const rad = 0.16 + Math.random() * (0.92 - r0 - 0.16);
                const a = Math.random() * Math.PI * 2;
                const x = rad * Math.sin(a), y = rad * Math.cos(a);
                if (taken.every(s => Math.hypot(s.x - x, s.y - y) > s.r + r0 + gap)) {
                    const s = { kind, x, y, r: r0, rot: Math.random() * 180, hits: 0, sunk: false, seen: false };
                    ships.push(s); taken.push(s);
                    placed = true;
                }
            }
            if (!placed) return null;
        }
        return ships;
    }

    // every fleet complete: with many players the ships get a little smaller, and
    // if the board is crowded the spacing shrinks until everything fits
    function placeAll(count, kinds, levelHit) {
        const total = count * kinds.length;
        const fit = Math.sqrt(1.1 / (total * Math.PI)) - 0.024;
        const hit = Math.max(0.05, Math.min(levelHit, fit));
        for (let attempt = 0; attempt < 60; attempt++) {
            const gap = Math.max(0, 0.035 - attempt * 0.002);
            const taken = [];
            const fleets = [];
            for (let i = 0; i < count; i++) {
                const f = placeFleet(kinds, taken, hit, gap);
                if (!f) break;
                fleets.push(f);
            }
            if (fleets.length === count) return fleets;
        }
        return null;
    }

    // a dart → board position and the field it landed in
    function where(d) {
        if (typeof d.rx === 'number') return { x: d.rx, y: d.ry };
        if (typeof d.x === 'number' && typeof d.y === 'number') return { x: d.x, y: d.y };
        if (!d.number) return null;
        // no position: middle of the field
        if (d.number === 25) return d.multiplier === 2 ? { x: 0, y: 0 } : { x: 0, y: 0.065 };
        const r = d.multiplier === 3 ? 0.605 : d.multiplier === 2 ? 0.976 : 0.78;
        const a = ORDER.indexOf(d.number) * 18 * Math.PI / 180;
        return { x: r * Math.sin(a), y: r * Math.cos(a) };
    }
    function fieldAt(x, y) {
        const r = Math.hypot(x, y);
        if (r > 1) return { name: '0', number: 0, multiplier: 0 };
        if (r <= RING.bull) return { name: 'Bull', number: 25, multiplier: 2 };
        if (r <= RING.outer) return { name: '25', number: 25, multiplier: 1 };
        let deg = Math.atan2(x, y) * 180 / Math.PI; if (deg < 0) deg += 360;
        const n = ORDER[Math.floor(((deg + 9) % 360) / 18)];
        const m = r >= RING.dblIn ? 2 : (r >= RING.trpIn && r <= RING.trpOut) ? 3 : 1;
        return { name: (m === 3 ? 'T' : m === 2 ? 'D' : '') + n, number: n, multiplier: m };
    }

    // ── GAME ──
    function start() {
        if (!cfg.crew.length) return;
        C.stopClip();
        if (cfg.clips) C.preloadClips();
        const lv = LEVELS[cfg.level];
        const solo = cfg.crew.length === 1;
        const players = cfg.crew.map((c, i) => ({ ...c, color: COLORS[i % COLORS.length], points: 0, darts: 0, hits: 0, own: 0, out: false }));
        const placed = placeAll(solo ? 1 : players.length, FLEETS[cfg.ships], lv.hit);
        if (!placed) { flash('Die Flotten passen nicht auf die Scheibe, bitte weniger Schiffe wählen.', 'bad'); return; }
        const fleets = solo
            ? [{ owner: -1, color: '#9FB7C9', ships: placed[0] }]
            : players.map((p, i) => ({ owner: i, color: p.color, ships: placed[i] }));
        g = {
            level: cfg.level, ships: cfg.ships, solo, players, fleets, owner: cfg.owner && !solo,
            cur: 0, round: 1,
            turn: { darts: [] },
            marks: [],              // every dart so far: { x, y, res, pi, round }
            phase: 'throw', note: null, result: null
        };
        undo = [];
        document.documentElement.classList.add('pv-playing');
        renderGame();
        P.sound('click');
    }

    const player = () => g.players[g.cur];
    const afloat = f => f.ships.some(s => !s.sunk);

    function renderGame() {
        root.innerHTML = `
            <section class="pv-game ps-game" aria-label="Schiffe versenken">
                <header class="pv-top">
                    <span class="pv-word pv-word--small ps-word">Schiffe versenken</span>
                    <span class="pv-tag" id="ps-tag"></span>
                    <div class="pv-top-actions">
                        <button type="button" id="ps-clips" aria-pressed="${cfg.clips}">Filme</button>
                        <button type="button" id="ps-sound" aria-pressed="${P.soundOn()}">Ton</button>
                        <button type="button" id="ps-full">Vollbild</button>
                        <button type="button" id="ps-quit">Beenden</button>
                    </div>
                </header>
                <div class="pv-stage ps-stage">
                    <aside class="pv-left">
                        <ul class="pv-crew ps-fleets" id="ps-fleet-list"></ul>
                        <section class="ps-legend" aria-label="Schiffe">
                            ${['s', 'm', 'l'].map(k => `<div>${shipIcon(k)}<span>${KIND[k].name}</span><b>${KIND[k].hits} ${KIND[k].hits === 1 ? 'Treffer' : 'Treffer'}</b></div>`).join('')}
                        </section>
                    </aside>
                    <div class="ps-center">
                        <div class="ps-radar" id="ps-radar"></div>
                        <div class="pv-flash" id="ps-flash" aria-live="assertive"></div>
                    </div>
                    <aside class="pv-right">
                        <section class="pv-turn" aria-live="polite">
                            <div class="pv-turn-who" id="ps-who"></div>
                            <div class="pv-turn-darts" id="ps-darts"></div>
                            <div class="pv-input-btns">
                                <button type="button" id="ps-miss">Daneben</button>
                                <button type="button" id="ps-undo">Dart korrigieren</button>
                            </div>
                            <p class="pv-input-note" id="ps-input-note"></p>
                        </section>
                        <section class="ps-info" id="ps-info"></section>
                    </aside>
                </div>
                <footer class="pv-status" id="ps-status"></footer>
                <div class="pv-over" id="ps-over" hidden></div>
            </section>`;
        $('ps-radar').innerHTML = radarSvg();
        const svg = $('ps-radar').querySelector('svg');
        svg.addEventListener('pointerdown', e => {
            if (e.button > 0 || !g || g.phase !== 'throw') return;
            const p = svg.createSVGPoint();
            p.x = e.clientX; p.y = e.clientY;
            const q = p.matrixTransform(svg.getScreenCTM().inverse());
            const x = q.x / 100, y = -q.y / 100;
            if (Math.hypot(x, y) > 1.12) return;
            const f = fieldAt(x, y);
            dart({ ...f, rx: x, ry: y, points: f.number * f.multiplier });
        });
        $('ps-miss').addEventListener('click', () => dart({ name: 'Miss', number: 0, multiplier: 0, points: 0 }));
        $('ps-undo').addEventListener('click', undoDart);
        $('ps-quit').addEventListener('click', quit);
        $('ps-full').addEventListener('click', () => P.fullscreen());
        $('ps-sound').addEventListener('click', e => { P.setSound(!P.soundOn()); e.currentTarget.setAttribute('aria-pressed', String(P.soundOn())); });
        $('ps-clips').addEventListener('click', e => { cfg.clips = !cfg.clips; saveCfg(); if (!cfg.clips) C.stopClip(); e.currentTarget.setAttribute('aria-pressed', String(cfg.clips)); });
        $('ps-status').addEventListener('click', e => {
            if (e.target.closest('[data-next]')) next();
            else if (e.target.closest('[data-result]')) showResult();
            else if (e.target.closest('[data-again]')) start();
            else if (e.target.closest('[data-setup]')) renderSetup();
        });
        render();
    }

    // the radar is the dartboard drawn in real proportions, 100 units = outer double
    function radarSvg() {
        let grid = '';
        ORDER.forEach((n, i) => {
            const a = (i * 18 - 9) * Math.PI / 180;
            grid += `<line x1="${(9.35 * Math.sin(a)).toFixed(2)}" y1="${(-9.35 * Math.cos(a)).toFixed(2)}" x2="${(100 * Math.sin(a)).toFixed(2)}" y2="${(-100 * Math.cos(a)).toFixed(2)}"/>`;
            const b = i * 18 * Math.PI / 180;
            grid += `<text x="${(110 * Math.sin(b)).toFixed(1)}" y="${(-110 * Math.cos(b)).toFixed(1)}" class="ps-num">${n}</text>`;
        });
        return `<svg class="ps-svg" viewBox="-122 -122 244 244" role="img" aria-label="Radar, die Dartscheibe">
            <defs>
                <radialGradient id="ps-sea" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#0E3A57"/><stop offset=".75" stop-color="#082339"/><stop offset="1" stop-color="#05172A"/></radialGradient>
                <linearGradient id="ps-beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="rgba(63,224,176,0)"/><stop offset="1" stop-color="rgba(63,224,176,.35)"/></linearGradient>
            </defs>
            <circle r="104" fill="url(#ps-sea)" stroke="#3FB6E8" stroke-width="1.4"/>
            <g class="ps-grid">
                <circle r="100"/><circle r="95.3"/><circle r="62.9"/><circle r="58.2"/><circle r="9.35"/><circle r="3.74"/>
                ${grid}
            </g>
            <g class="ps-sweep"><path d="M0 0 L0 -100 A100 100 0 0 1 58.8 -80.9 Z" fill="url(#ps-beam)"/><line x1="0" y1="0" x2="0" y2="-100" stroke="rgba(63,224,176,.8)" stroke-width="1"/></g>
            <g data-layer="marks"></g>
            <g data-layer="ships"></g>
            <g data-layer="now"></g>
        </svg>`;
    }

    // small ship for the lists; in a fleet it carries the owner's colour
    function shipIcon(kind, color) {
        return `<svg class="ps-icon ps-icon--${kind}" viewBox="-10 -4 20 8" aria-hidden="true">${shipShape(kind, color || '#3FB6F5')}</svg>`;
    }

    function drawRadar() {
        const svg = root.querySelector('.ps-svg');
        if (!svg) return;
        const X = v => (v * 100).toFixed(2), Y = v => (-v * 100).toFixed(2);
        svg.querySelector('[data-layer="marks"]').innerHTML = g.marks.map(m => {
            const old = m.round < g.round && g.phase !== 'over';
            if (m.res === 'ping') {
                const c = m.ping === 'hot' ? '#FF5A6A' : m.ping === 'warm' ? '#F2B34B' : '#3FB6E8';
                return `<g class="${old ? 'is-old' : ''}" transform="translate(${X(m.x)} ${Y(m.y)})"><circle r="${m.ping === 'hot' ? 9 : m.ping === 'warm' ? 15 : 22}" fill="none" stroke="${c}" stroke-width="1" stroke-dasharray="2 2" opacity=".8"/>${m.owner != null ? `<circle r="3.2" fill="${g.players[m.owner].color}" stroke="#05172A" stroke-width="1"/>` : `<path d="M-2.4 -2.4 L2.4 2.4 M2.4 -2.4 L-2.4 2.4" stroke="${c}" stroke-width="1.3"/>`}</g>`;
            }
            if (m.res === 'water') return `<g class="${old ? 'is-old' : ''}" transform="translate(${X(m.x)} ${Y(m.y)})"><path d="M-2.4 -2.4 L2.4 2.4 M2.4 -2.4 L-2.4 2.4" stroke="#8FB3C8" stroke-width="1.2"/></g>`;
            return '';
        }).join('');
        const since = g.revealAt ? (Date.now() - g.revealAt) / 1000 : 0;
        let late = 0;
        svg.querySelector('[data-layer="ships"]').innerHTML = g.fleets.flatMap(f => f.ships.filter(s => s.seen).map(s =>
            (s.late ? `<g class="ps-late" style="animation-delay:${(0.5 + 0.35 * late++ - since).toFixed(2)}s">` : '')
            + `<g transform="translate(${X(s.x)} ${Y(s.y)}) rotate(${s.rot.toFixed(0)}) scale(1.5)">${shipShape(s.kind, f.color, { sunk: s.sunk })}${Array.from({ length: KIND[s.kind].hits }, (_, i) => `<circle cx="${(i - (KIND[s.kind].hits - 1) / 2) * 4.2}" cy="0" r="${i < s.hits ? 1.5 : 1.3}" fill="${i < s.hits ? f.color : 'rgba(255,255,255,.85)'}"${i < s.hits ? ' stroke="#FFFFFF" stroke-width=".7"' : ''}/>`).join('')}</g>`
            + (s.sunk ? '' : `<circle cx="${X(s.x)}" cy="${Y(s.y)}" r="${(s.r * 100).toFixed(1)}" fill="none" stroke="${s.late ? '#FFFFFF' : f.color}" stroke-width="${s.late ? 1.1 : 0.8}" stroke-dasharray="3 2" opacity="${s.late ? 0.9 : 0.75}"/>`)
            + (s.late ? '</g>' : '')
        )).join('');
        svg.querySelector('[data-layer="now"]').innerHTML = g.turn.darts.map((d, i) => d.x == null ? '' :
            `<g transform="translate(${X(d.x)} ${Y(d.y)})">${d.owner != null ? `<circle r="6.6" fill="none" stroke="${g.players[d.owner].color}" stroke-width="2.2"/>` : ''}<circle r="4.4" fill="${d.color && (d.res === 'hit' || d.res === 'sunk' || d.res === 'own') ? d.color : d.res === 'hit' || d.res === 'sunk' ? '#FF5A6A' : d.res === 'own' ? '#F2B34B' : '#E6F6FF'}" stroke="#05172A" stroke-width="1"/><text class="ps-dart-no">${i + 1}</text></g>`).join('');
    }

    // dart box: the field small, one word big (a sonar ping says how close)
    const resText = { hit: 'Treffer', sunk: 'Versenkt', own: 'Eigenes', water: 'Wasser', out: 'Daneben' };
    const PING = { hot: 'Heiß', warm: 'Warm', cold: 'Kalt' };
    function slotOf(d) {
        return {
            field: d.res === 'out' ? '–' : d.label,
            word: d.res === 'ping' ? PING[d.ping] : resText[d.res],
            dot: d.owner != null ? g.players[d.owner].color : null,
            state: d.res === 'hit' || d.res === 'sunk' ? 'good' : d.res === 'own' ? 'bad' : d.res === 'out' ? 'miss' : 'plain'
        };
    }

    function render() {
        if (!g || !$('ps-radar')) return;
        const p = player();
        const lv = LEVELS[g.level];
        $('ps-tag').textContent = `${g.solo ? 'Allein' : g.players.length + ' Flotten'}, ${g.ships} Schiffe, Radar ${lv.label}, Runde ${g.round}`;
        $('ps-fleet-list').innerHTML = g.solo
            ? (() => { const f = g.fleets[0]; return `<li class="is-now"><span class="pg-dot" style="background:${p.color}"></span>${avatar(p.avatar, p.name)}<div><strong>${esc(p.name)}</strong><small>${g.phase === 'takeout' ? 'Darts ziehen' : 'am Board'}</small></div><span class="pv-crew-meta"><b>${p.darts}</b> Darts</span></li><li class="ps-enemy"><div><strong>Feindliche Flotte</strong><small>${f.ships.filter(s => s.sunk).length} von ${f.ships.length} versenkt</small></div><span class="ps-hulls">${f.ships.map(s => shipIcon(s.kind).replace('class="ps-icon', `class="ps-icon${s.sunk ? ' is-sunk' : s.hits ? ' is-hit' : ''}`)).join('')}</span></li>`; })()
            : g.players.map((pl, i) => {
                const f = g.fleets[i];
                const now = i === g.cur && g.phase !== 'over';
                return `<li class="${now ? 'is-now' : ''}${pl.out ? ' is-done' : ''}"><span class="pg-dot" style="background:${pl.color}"></span>${avatar(pl.avatar, pl.name)}<div><strong>${esc(pl.name)}</strong><small>${pl.out ? 'Flotte versenkt' : now ? (g.phase === 'takeout' ? 'Darts ziehen' : 'am Board') : `${f.ships.filter(s => !s.sunk).length} Schiffe übrig`}</small></div><span class="pv-crew-meta"><b>${pl.points}</b> Pkt.</span><span class="ps-hulls">${f.ships.map(s => shipIcon(s.kind, pl.color).replace('class="ps-icon', `class="ps-icon${s.sunk ? ' is-sunk' : s.hits ? ' is-hit' : ''}`)).join('')}</span></li>`;
            }).join('');
        $('ps-who').innerHTML = `${avatar(p.avatar, p.name)}<div><strong style="color:${p.color}">${esc(p.name)}</strong><small>${g.phase === 'over' ? 'Spiel vorbei' : g.phase === 'takeout' ? 'Aufnahme vorbei' : `Dart ${g.turn.darts.length + 1} von 3`}</small></div>`;
        $('ps-darts').innerHTML = P.slots(g.turn.darts.map(slotOf), g.phase === 'throw' ? g.turn.darts.length : -1);
        const canThrow = g.phase === 'throw';
        $('ps-miss').disabled = !canThrow;
        $('ps-undo').disabled = !undo.length || g.phase === 'over';
        $('ps-input-note').textContent = linked ? 'Autodarts ist verbunden, die Darts kommen von selbst. Antippen geht trotzdem.' : 'Tippe auf dem Radar an, wo der Dart steckt.';
        const sonar = lv.ping === 3 ? '<span><i style="border-color:#FF5A6A"></i>heiß</span><span><i style="border-color:#F2B34B"></i>warm</span><span><i style="border-color:#3FB6E8"></i>kalt</span>' : lv.ping === 2 ? '<span><i style="border-color:#F2B34B"></i>warm</span><span><i style="border-color:#3FB6E8"></i>kalt</span>' : '<span>Das Sonar ist aus.</span>';
        $('ps-info').innerHTML = `<h3>Sonar</h3><div class="ps-sonar">${sonar}</div>${g.owner && lv.ping ? '<p>Der Punkt in der Mitte hat die Farbe des Spielers, dem das nächste Schiff gehört.</p>' : ''}<p>Fehlwürfe aus älteren Runden werden blasser.</p>`;

        const st = $('ps-status');
        st.className = 'pv-status';
        if (g.phase === 'takeout') {
            st.classList.add(g.note === 'out' ? 'is-bad' : 'is-wait');
            st.innerHTML = `<span>${g.note === 'out' ? 'Deine Flotte ist versenkt. ' : ''}${esc(p.name)}, Darts ziehen.${linked ? ' Es geht von selbst weiter.' : ''}</span><button type="button" class="pv-next" data-next>Weiter <kbd>Leertaste</kbd></button>`;
        } else if (g.phase === 'throw') {
            st.innerHTML = `<span><strong>${esc(p.name)}</strong> feuert. ${g.solo ? 'Finde und versenke die Flotte.' : 'Triff fremde Schiffe, schone deine eigenen.'}</span><span class="pv-keys"><kbd>Strg</kbd>+<kbd>Z</kbd> korrigieren, <kbd>0</kbd> daneben</span>`;
        } else if (g.phase === 'over' && g.peek) {
            const hidden = g.fleets.reduce((n, f) => n + f.ships.filter(s => s.late).length, 0);
            st.innerHTML = `<span>${g.aborted ? 'Abgebrochen. ' : ''}${hidden ? `Hier lagen alle Schiffe, ${hidden === 1 ? 'eins war' : hidden + ' waren'} noch unentdeckt.` : 'Hier lagen alle Schiffe.'}</span>`
                + (g.aborted ? '' : '<button type="button" class="pv-next" data-result>Ergebnis zeigen</button>')
                + `<button type="button" class="pv-next" data-again>Noch eine Schlacht</button><button type="button" class="pv-ghost" data-setup>Zur Aufstellung</button>`;
        } else st.innerHTML = '';
        drawRadar();
        if (window.BoardCast) BoardCast.poke();
    }
    const pingText = p => p === 'hot' ? 'heiß, ganz nah' : p === 'warm' ? 'warm' : p === 'cold' ? 'kalt' : '';

    function flash(text, kind) {
        const f = $('ps-flash');
        if (!f) return;
        f.className = 'pv-flash is-' + kind;
        f.textContent = text;
        clearTimeout(flashT);
        flashT = setTimeout(() => { f.className = 'pv-flash'; }, 1500);
    }

    function snapshot() {
        undo.push(JSON.parse(JSON.stringify(g)));
        if (undo.length > 40) undo.shift();
    }

    // ── DARTS ──
    // a short film over the radar; the board display plays the same one (castState)
    function showClip(name, label) {
        g.clip = { name, label, at: Date.now(), id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5) };
        if (!cfg.clips) return;
        C.playClip(root.querySelector('.ps-center'), name, label, { sound: P.soundOn(), hint: 'Tippen oder Leertaste: weiter', onSkip: () => C.stopClip() });
    }

    function dart(d) {
        if (!g) return;
        C.stopClip();
        if (g.phase === 'takeout') next();
        if (g.phase !== 'throw') return;
        snapshot();
        const p = player();
        const lv = LEVELS[g.level];
        const pos = d.number || d.rx != null ? where(d) : null;
        const label = !d.number ? 'Daneben' : d.number === 25 ? (d.multiplier === 2 ? 'Bull' : '25') : (d.multiplier === 3 ? 'T' : d.multiplier === 2 ? 'D' : '') + d.number;
        const entry = { label, res: 'out', x: pos ? pos.x : null, y: pos ? pos.y : null };
        let clip = null;
        p.darts++;
        g.note = null;
        g.clip = null;
        if (pos && Math.hypot(pos.x, pos.y) <= 1.0) {
            // the closest ship within reach
            let best = null, bestD = Infinity, bestF = null;
            g.fleets.forEach(f => f.ships.forEach(s => {
                if (s.sunk) return;
                const dd = Math.hypot(s.x - pos.x, s.y - pos.y);
                if (dd <= s.r && dd < bestD) { best = s; bestD = dd; bestF = f; }
            }));
            if (best) {
                best.hits++; best.seen = true;
                const own = bestF.owner === g.cur;
                entry.ship = KIND[best.kind].name;
                entry.color = bestF.color; // the dart dot takes the colour of the fleet it hit
                if (best.hits >= KIND[best.kind].hits) best.sunk = true;
                clip = [`ships-${best.kind}-${best.sunk ? 'sunk' : 'hit'}`, own ? (best.sunk ? 'Eigenes Schiff versenkt!' : 'Eigenes Schiff getroffen!') : `${KIND[best.kind].name} ${best.sunk ? 'versenkt' : 'getroffen'}!`];
                if (own) {
                    entry.res = 'own';
                    p.own++;
                    P.sound('bust');
                    flash(best.sunk ? 'Eigenes Schiff versenkt!' : 'Eigenes Schiff getroffen!', 'bad');
                } else {
                    entry.res = best.sunk ? 'sunk' : 'hit';
                    p.hits++;
                    p.points += best.sunk ? 2 : 1;
                    P.sound(best.sunk ? 'crack' : 'dart');
                    flash(best.sunk ? `${KIND[best.kind].name} versenkt!` : 'Treffer!', 'ok');
                }
                g.marks.push({ x: pos.x, y: pos.y, res: 'hit', round: g.round });
            } else {
                // sonar: distance to the nearest ship still afloat
                let near = Infinity, nearF = null;
                g.fleets.forEach(f => f.ships.forEach(s => {
                    if (s.sunk) return;
                    const dd = Math.hypot(s.x - pos.x, s.y - pos.y) - s.r;
                    if (dd < near) { near = dd; nearF = f; }
                }));
                if (lv.ping) {
                    entry.res = 'ping';
                    entry.ping = lv.ping === 3 && near < 0.1 ? 'hot' : near < 0.24 ? 'warm' : 'cold';
                    // with the owner setting: whose ship is the nearest one
                    if (g.owner && nearF) entry.owner = nearF.owner;
                } else entry.res = 'water';
                P.sound('tick');
                g.marks.push({ x: pos.x, y: pos.y, res: entry.res, ping: entry.ping, owner: entry.owner, round: g.round });
            }
        } else P.sound('bust');
        g.turn.darts.push(entry);
        // three darts and not one ship touched
        if (!clip && g.turn.darts.length >= 3 && g.turn.darts.every(t => t.res !== 'hit' && t.res !== 'sunk' && t.res !== 'own')) clip = ['ships-miss', 'Alle drei daneben!'];
        if (clip) showClip(clip[0], clip[1]);

        // fleets gone?
        if (g.solo) {
            if (!afloat(g.fleets[0])) return finish();
        } else {
            g.players.forEach((pl, i) => {
                if (!pl.out && !afloat(g.fleets[i])) { pl.out = true; if (i !== g.cur) flash(`${pl.name} ist raus!`, 'bad'); }
            });
            if (g.players.filter(pl => !pl.out).length <= 1) return finish();
            if (p.out) { g.phase = 'takeout'; g.note = 'out'; render(); return; }
        }
        if (g.turn.darts.length >= 3) { g.phase = 'takeout'; g.note = 'darts'; }
        render();
    }

    function next() {
        if (!g || g.phase !== 'takeout') return;
        g.turn = { darts: [] };
        g.note = null;
        undo = [];
        const n = g.players.length;
        let k = g.cur;
        for (let i = 0; i < n; i++) {
            k = (k + 1) % n;
            if (k === 0) g.round++;
            if (!g.players[k].out) break;
        }
        g.cur = k;
        g.phase = 'throw';
        P.sound('click');
        render();
    }

    function undoDart() {
        if (!undo.length || !g || g.phase === 'over') return;
        C.stopClip();
        g = undo.pop();
        render();
    }

    async function quit() {
        if (!g || g.phase === 'over') { renderSetup(); return; }
        const ok = window.showConfirm ? await showConfirm('Beenden', 'Die Seeschlacht abbrechen? Es wird nichts gespeichert. Danach siehst du, wo alle Schiffe lagen.', '⚓') : confirm('Die Seeschlacht abbrechen?');
        if (!ok || !g) return;
        reveal();
        g.phase = 'over';
        g.aborted = true;
        g.turn = { darts: [] };
        undo = [];
        render();
    }

    // every ship nobody found yet comes up on the radar, so everyone sees how close they were
    function reveal() {
        g.fleets.forEach(f => f.ships.forEach(s => { if (!s.seen) { s.seen = true; s.late = true; } }));
        g.revealAt = Date.now();
        g.peek = true;
    }

    // ── END ──
    function finish() {
        g.phase = 'over';
        reveal();
        let list;
        if (g.solo) {
            const p = g.players[0];
            g.result = { title: 'Flotte versenkt', text: `${p.darts} Darts für ${g.ships} Schiffe, ${p.hits} Treffer.` };
        } else {
            list = g.players.slice().sort((a, b) => (a.out - b.out) || (b.points - a.points));
            const win = list[0];
            g.result = {
                title: `${win.name} gewinnt`, text: 'Die letzte Flotte über Wasser.',
                ranking: list.map((p, i) => ({ name: `${i + 1}. ${p.name}`, text: `${p.points} Punkte, ${g.fleets[g.players.indexOf(p)].ships.filter(s => !s.sunk).length} Schiffe übrig` }))
            };
        }
        const over = $('ps-over');
        over.className = 'pv-over ps-over';
        over.innerHTML = `<div class="pv-over-card is-win">
            <small>${g.solo ? 'Mission erfüllt' : 'Seeschlacht vorbei'}</small>
            <h2>${esc(g.result.title)}</h2>
            <p>${esc(g.result.text)}</p>
            ${list ? `<ol class="pv-over-list">${list.map((p, i) => `<li><b class="pv-rank">${i + 1}</b><span class="pg-dot" style="background:${p.color}"></span>${avatar(p.avatar, p.name)}<strong>${esc(p.name)}</strong><span>${p.points} Punkte, ${g.fleets[g.players.indexOf(p)].ships.filter(s => !s.sunk).length} Schiffe übrig</span></li>`).join('')}</ol>` : ''}
            <div class="pv-over-btns"><button type="button" class="pv-go" data-again>Noch eine Schlacht</button><button type="button" class="pv-ghost" data-peek>Alle Schiffe ansehen</button><button type="button" class="pv-ghost" data-setup>Flotte und Spieler ändern</button><a class="pv-ghost" href="party.html">Zur Party-Übersicht</a></div></div>`;
        over.querySelector('[data-again]').addEventListener('click', () => start());
        over.querySelector('[data-setup]').addEventListener('click', () => renderSetup());
        over.querySelector('[data-peek]').addEventListener('click', () => {
            g.peek = true;
            over.classList.remove('is-shown');
            setTimeout(() => { if (g && g.peek) over.hidden = true; }, 400);
            render();
        });
        P.sound('win');
        render();
        store(list);
        // first the radar with every ship, then the result
        const mine = g;
        const hidden = g.fleets.some(f => f.ships.some(s => s.late));
        // the last sinking film plays out first
        setTimeout(() => { if (g === mine && g.peek) showResult(); }, (hidden ? 3800 : 900) + (C.clipShowing() ? 2600 : 0));
    }

    function showResult() {
        const over = $('ps-over');
        if (!g || !over || g.aborted) return;
        g.peek = false;
        over.hidden = false;
        requestAnimationFrame(() => over.classList.add('is-shown'));
        render();
    }

    async function store(list) {
        const crew = g.players.map(p => p.name);
        const out = g.solo
            ? [{ player_id: g.players[0].id, game: 'ships', mode: 'solo', level: g.level, score: g.players[0].darts, time_ms: null, won: true, meta: { ships: g.ships, hits: g.players[0].hits, crew } }]
            : list.map((p, i) => ({ player_id: p.id, game: 'ships', mode: 'group', level: g.level, score: p.points, time_ms: null, won: i === 0, meta: { ships: g.ships, rank: i + 1, hits: p.hits, own: p.own, darts: p.darts, owner: g.owner, crew } }));
        const ok = await P.save(out);
        if (ok) rows = null;
    }

    // ── BOARD DISPLAY (anzeige.html via board-cast.js, drawn by party-display.js) ──
    function castState() {
        if (!g) return null;
        const p = player();
        return {
            title: 'SCHIFFE VERSENKEN',
            party: {
                game: 'ships', solo: g.solo, round: g.round, level: LEVELS[g.level].label, phase: g.phase, note: g.note,
                player: { name: p.name, color: p.color },
                darts: g.turn.darts.map(d => ({ label: d.label, res: d.res, ping: d.ping || null, ship: d.ship || null, color: d.color || null, x: d.x, y: d.y, ...slotOf(d) })),
                marks: g.marks.map(m => ({ x: +m.x.toFixed(3), y: +m.y.toFixed(3), res: m.res, ping: m.ping || null, owner: m.owner != null ? g.players[m.owner].color : null, old: m.round < g.round - 1 && g.phase !== 'over' })),
                ships: g.fleets.flatMap(f => f.ships.filter(s => s.seen).map(s => ({ kind: s.kind, x: +s.x.toFixed(3), y: +s.y.toFixed(3), r: s.r, rot: Math.round(s.rot), hits: s.hits, sunk: s.sunk, late: !!s.late, color: f.color }))),
                players: g.players.map((pl, i) => ({ name: pl.name, color: pl.color, points: pl.points, darts: pl.darts, out: pl.out, active: i === g.cur, left: g.solo ? null : g.fleets[i].ships.filter(s => !s.sunk).length })),
                enemyLeft: g.solo ? g.fleets[0].ships.filter(s => !s.sunk).length : null,
                result: g.phase === 'over' && !g.peek ? g.result : null, aborted: !!g.aborted,
                clip: g.clip || null
            }
        };
    }
    if (window.BoardCast) BoardCast.source(castState);

    window.FcShipsGame = { dart: d => dart(d), next: () => next(), state: () => g, cast: () => castState() };

    // little logo next to the title: a radar with two blips
    function radarMark() {
        return `<svg viewBox="-60 -60 120 120">
            <circle r="56" fill="#082339" stroke="#3FB6E8" stroke-width="3"/>
            <g fill="none" stroke="rgba(63,182,232,.55)" stroke-width="1.5"><circle r="38"/><circle r="20"/><line x1="-56" y1="0" x2="56" y2="0"/><line x1="0" y1="-56" x2="0" y2="56"/></g>
            <path d="M0 0 L0 -56 A56 56 0 0 1 40 -39 Z" fill="rgba(63,224,176,.35)"/>
            <line x1="0" y1="0" x2="0" y2="-56" stroke="#3FE0B0" stroke-width="2"/>
            <g transform="translate(22 -14) rotate(-20)">${shipShape('m', '#FF5A6A').replace(/stroke-width="\.6"/, 'stroke-width="1"')}</g>
            <g transform="translate(-24 22) rotate(30)">${shipShape('s', '#3FB6F5')}</g>
        </svg>`;
    }

    // ── KEYS ──
    document.addEventListener('keydown', e => {
        if (!g || e.target.closest('input, textarea')) return;
        // first key press only ends a running film
        if (C.clipShowing() && (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); C.stopClip(); return; }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoDart(); return; }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if ((e.key === ' ' || e.key === 'Enter') && g.phase === 'takeout') { e.preventDefault(); next(); }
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
