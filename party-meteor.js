// ── EARTH INVADER (party-meteor.html) ──
// Played together: everyone defends the Earth in the bull. Enemies start at the
// doubles and come one step closer after every visit (doubles, outer single,
// triples, inner single, then they hit the Earth).
//  - Meteor: flies straight in along its field
//  - Ufo: zigzags in, one field left or right and one ring closer per visit
//    (four moves to the Earth, like a meteor)
//  - Mutterschiff (final wave): never attacks itself; beams to a random double
//    or outer single field every visit and sends out an ufo each time. It is as
//    small as an ufo. After a hit it vanishes until the next visit, so it takes
//    one hit per visit at most, three in all. Meteors come at random on top.
//    The final is won when the mothership is gone and the sky is empty.
// Clear the sky and the next enemies come right away, so a good crew needs fewer darts.
// A dart hits an enemy if it lands in the enemy's area. On Leicht the enemies
// grow the closer they get, on Mittel a little, on Schwer they stay small.
// Bull fires the Earth's defence: 25 destroys the enemy closest to the Earth,
// the bullseye two (the mothership is out of its reach). Three shields: every
// impact costs one. Between the waves the next player throws a shield visit:
// on Leicht every 25 and bullseye gives a shield back, on Mittel only the
// bullseye, on Schwer there is none. Three waves, then the Earth is safe.
// The board is the dartboard: tap where the dart is, or let Autodarts send it.
(function () {
    'use strict';
    const P = window.FcParty;
    const M = window.FcMeteor;
    if (!P || !M) return;
    const { esc, avatar } = P;
    const $ = id => document.getElementById(id);
    const root = $('pm');

    const LEVELS = {
        easy:   { label: 'Leicht', text: 'Die Gegner wachsen, je näher sie der Erde kommen. Knapp daneben trifft oft noch.', r: [0.12, 0.15, 0.18, 0.21] },
        medium: { label: 'Mittel', text: 'Die Gegner wachsen nur ein wenig. Der Dart muss schon gut sitzen.', r: [0.1, 0.105, 0.11, 0.12] },
        hard:   { label: 'Schwer', text: 'Kleine Ziele bis zum Schluss, nur ein genauer Dart trifft.', r: [0.07, 0.07, 0.07, 0.07] }
    };
    // m = meteor, u = ufo, b = mothership; one group spawns after every visit
    const WAVES = [
        { name: 'Meteoritenschauer', groups: [['m'], ['m'], [], ['m', 'm'], [], ['m'], ['m']] },
        { name: 'Ufos im Anflug', groups: [['u'], ['m'], ['m', 'u'], [], ['m'], ['u', 'm'], [], ['m']] },
        { name: 'Das Mutterschiff', final: true }
    ];
    // final wave: chance per visit that a meteor joins the mothership's ufo
    const FINAL_METEOR = 0.5;
    // shield visit between the waves: which bull hits give a shield back
    const RECHARGE = { easy: d => d.number === 25, medium: d => d.number === 25 && d.multiplier === 2, hard: null };
    const RECHARGE_TEXT = { easy: 'Bull oder Bullseye', medium: 'das Bullseye' };
    const KIND = { m: 'meteor', u: 'ufo', b: 'boss' };
    const COLORS = ['#FFB547', '#7DF9E4', '#FF5A8A', '#B48CFF', '#8BE36B', '#5AB4FF'];
    const RING = { bull: 0.0374, outer: 0.0935, trpIn: 0.582, trpOut: 0.629, dblIn: 0.953 };
    const SHIELDS = 3;
    const MAX_CREW = 6;

    let cfg = { level: 'easy', crew: [] };
    try { Object.assign(cfg, JSON.parse(localStorage.getItem('fc47_meteor_cfg') || '{}'), { crew: [] }); } catch (e) {}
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
        document.documentElement.classList.remove('pv-playing');
        if (window.BoardCast) BoardCast.poke();
        root.innerHTML = `
            <section class="pv-setup">
                <header class="pv-hero">
                    <div class="pv-mark pm-mark" aria-hidden="true">${logoMark()}</div>
                    <div>
                        <h1 class="pv-word pm-word">Earth Invader</h1>
                        <p>Meteore, Ufos und am Ende ein Mutterschiff halten auf die Erde zu. Ihr verteidigt sie gemeinsam, Dart für Dart.</p>
                    </div>
                </header>
                <div class="pv-setup-grid">
                    <div class="pv-form">
                        <section class="pv-panel" aria-labelledby="pm-lv-h">
                            <h2 id="pm-lv-h">Schwierigkeit</h2>
                            <div class="pv-cards pv-cards--3" id="pm-levels">
                                ${Object.entries(LEVELS).map(([k, l]) => `<button type="button" data-level="${k}" aria-pressed="${cfg.level === k}"><strong>${l.label}</strong><span class="pm-grow">${growIcon(k)}</span><span>${l.text}</span></button>`).join('')}
                            </div>
                        </section>
                        <section class="pv-panel" aria-labelledby="pm-crew-h">
                            <div class="pv-panel-head"><h2 id="pm-crew-h">Wer verteidigt die Erde?</h2><span id="pm-crew-note"></span></div>
                            <div class="pv-crew-pick" id="pm-crew"></div>
                            <form class="pv-guest" id="pm-guest">
                                <input type="text" id="pm-guest-name" maxlength="18" placeholder="Name eines Gastes" aria-label="Name eines Gastes">
                                <button type="submit">Gast dazu</button>
                            </form>
                        </section>
                        <button type="button" class="pv-go" id="pm-go">Abwehr starten</button>
                    </div>
                    <aside class="pv-side">
                        <section class="pv-panel" aria-labelledby="pm-how-h">
                            <h2 id="pm-how-h">So geht's</h2>
                            <ul class="pm-foes">
                                <li><svg viewBox="-14 -14 28 28" aria-hidden="true">${M.sprite('meteor', 8, 0)}</svg><div><b>Meteor</b><span>Fliegt gerade in seinem Feld auf die Erde zu.</span></div></li>
                                <li><svg viewBox="-14 -14 28 28" aria-hidden="true">${M.sprite('ufo', 10, 0)}</svg><div><b>Ufo</b><span>Fliegt im Zickzack auf die Erde zu: jede Runde ein Feld zur Seite und einen Ring näher.</span></div></li>
                                <li><svg viewBox="-14 -14 28 28" aria-hidden="true">${M.sprite('boss', 10, 0)}</svg><div><b>Mutterschiff</b><span>Das Finale. Beamt sich jede Runde auf ein zufälliges Doppel oder äußeres Zahlenfeld und schickt ein Ufo los. Nach einem Treffer taucht es bis zur nächsten Aufnahme ab, drei Treffer braucht es.</span></div></li>
                            </ul>
                            <ul class="pg-how-list pm-how-list">
                                <li><b>Nach jeder Aufnahme</b> rücken alle Gegner einen Ring näher.</li>
                                <li><b>Bull</b> feuert die Abwehr der Erde: 25 zerstört den nächsten Gegner, das Bullseye zwei.</li>
                                <li><b>Drei Schilde</b> hat die Erde, jeder Einschlag kostet eins.</li>
                                <li><b>Zwischen den Wellen</b> wirft der Nächste eine Schild-Aufnahme. Auf Leicht gibt jedes Bull ein Schild zurück, auf Mittel nur das Bullseye, auf Schwer gibt es keine.</li>
                                <li><b>Im Finale</b> muss das Mutterschiff fallen und der Himmel leer sein, dann ist die Erde gerettet.</li>
                            </ul>
                        </section>
                        <section class="pv-panel" aria-labelledby="pm-lb-h">
                            <h2 id="pm-lb-h">Bestenliste ${LEVELS[cfg.level].label}, wenigste Darts</h2>
                            <ol class="pv-lb" id="pm-lb"><li class="pv-muted">Lade …</li></ol>
                        </section>
                    </aside>
                </div>
            </section>`;
        $('pm-levels').addEventListener('click', e => { const b = e.target.closest('[data-level]'); if (b) { cfg.level = b.dataset.level; saveCfg(); renderSetup(); } });
        $('pm-crew').addEventListener('click', e => {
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
        $('pm-guest').addEventListener('submit', e => {
            e.preventDefault();
            const name = $('pm-guest-name').value.trim();
            if (!name || cfg.crew.length >= MAX_CREW) return;
            cfg.crew.push({ key: 'g' + (++guestNo), id: null, name, avatar: null, guest: true });
            $('pm-guest-name').value = '';
            renderCrew();
        });
        $('pm-go').addEventListener('click', start);
        renderCrew();
        renderBoardOfFame();
    }

    // three meteors getting closer, drawn as big as their hit area on that level
    function growIcon(level) {
        const r = LEVELS[level].r;
        return `<svg viewBox="0 0 118 30" aria-hidden="true">${r.map((v, i) => `<g transform="translate(${12 + i * 27} 15)"><circle r="${(v * 54).toFixed(1)}" fill="none" stroke="currentColor" stroke-width=".8" stroke-dasharray="2 1.5" opacity=".6"/>${M.sprite('meteor', v * 38, 270)}</g>`).join('')}<g transform="translate(112 15)">${M.earth(5)}</g></svg>`;
    }

    function saveCfg() {
        try { localStorage.setItem('fc47_meteor_cfg', JSON.stringify({ level: cfg.level })); } catch (e) {}
    }

    function renderCrew() {
        const el = $('pm-crew');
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
        $('pm-crew-note').textContent = n === 1 ? 'Allein gegen die Invasion' : n ? `${n} Verteidiger, die Zahl ist die Reihenfolge` : 'Tippe die Namen in der Reihenfolge am Board an.';
        const go = $('pm-go');
        go.disabled = !n;
        go.textContent = n ? 'Abwehr starten' : 'Erst die Mitspieler wählen';
    }

    // one entry per game (all players of a game share the run id)
    async function renderBoardOfFame() {
        if (rows === null) rows = await P.results('meteor');
        const el = $('pm-lb');
        if (!el) return;
        if (rows === null) { el.innerHTML = '<li class="pv-muted">Die Bestenliste startet, sobald die Datenbank eingerichtet ist.</li>'; return; }
        const runs = {}, crewOf = {};
        rows.filter(r => r.won && r.level === cfg.level && r.meta).forEach(r => {
            const k = r.meta.run || r.id;
            if (!runs[k]) runs[k] = r;
            (crewOf[k] = crewOf[k] || []).push(r.player_id);
        });
        // the crew's pictures, overlapping, at most three
        const lbAvs = r => {
            const ids = [...new Set(crewOf[r.meta.run || r.id] || [r.player_id])].slice(0, 3);
            return `<span class="pk-avs">${ids.map(id => { const m = members.find(x => String(x.id) === String(id)) || {}; return avatar(m.avatar_url, m.name || '?', 'pk-av--lb'); }).join('')}</span>`;
        };
        const list = Object.values(runs).sort((a, b) => a.score - b.score || (b.meta.shields || 0) - (a.meta.shields || 0)).slice(0, 8);
        el.innerHTML = list.length
            ? list.map((r, i) => `<li><b class="pv-rank">${i + 1}</b>${lbAvs(r)}<span>${esc((r.meta.crew || []).join(', '))}</span><b>${r.score} Darts</b></li>`).join('')
            : '<li class="pv-muted">Noch hat niemand die Erde auf dieser Stufe gerettet.</li>';
    }

    // ── GEOMETRY ──
    // board coordinates: x right, y up, 1 = outer edge of the doubles
    function where(d) {
        if (typeof d.rx === 'number') return { x: d.rx, y: d.ry };
        if (typeof d.x === 'number' && typeof d.y === 'number') return { x: d.x, y: d.y };
        if (!d.number) return null;
        if (d.number === 25) return d.multiplier === 2 ? { x: 0, y: 0 } : { x: 0, y: 0.065 };
        const r = d.multiplier === 3 ? 0.605 : d.multiplier === 2 ? 0.976 : 0.78;
        const a = M.ORDER.indexOf(d.number) * 18 * Math.PI / 180;
        return { x: r * Math.sin(a), y: r * Math.cos(a) };
    }
    function fieldAt(x, y) {
        const r = Math.hypot(x, y);
        if (r > 1) return { name: '0', number: 0, multiplier: 0 };
        if (r <= RING.bull) return { name: 'Bull', number: 25, multiplier: 2 };
        if (r <= RING.outer) return { name: '25', number: 25, multiplier: 1 };
        let deg = Math.atan2(x, y) * 180 / Math.PI; if (deg < 0) deg += 360;
        const n = M.ORDER[Math.floor(((deg + 9) % 360) / 18)];
        const m = r >= RING.dblIn ? 2 : (r >= RING.trpIn && r <= RING.trpOut) ? 3 : 1;
        return { name: (m === 3 ? 'T' : m === 2 ? 'D' : '') + n, number: n, multiplier: m };
    }
    const segOf = e => ((e.base + (e.off || 0)) % 20 + 20) % 20;
    const segDist = (a, b) => { const d = Math.abs(a - b) % 20; return Math.min(d, 20 - d); };
    function hitR(e) {
        return LEVELS[g.level].r[Math.min(e.step, 3)] * M.TYPES[e.type].size;
    }
    function enemyPos(e) { return M.pos(segOf(e), e.step); }

    // ── GAME ──
    function start() {
        if (!cfg.crew.length) return;
        const players = cfg.crew.map((c, i) => ({ ...c, color: COLORS[i % COLORS.length], points: 0, darts: 0, kills: 0 }));
        g = {
            level: cfg.level, solo: players.length === 1, players,
            run: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            cur: 0, round: 1, visits: 0, darts: 0,
            wave: 0, group: 0, shields: SHIELDS, nextId: 1, bonus: false,
            enemies: [],
            turn: { darts: [], booms: [] },
            phase: 'throw', note: null, events: [], result: null
        };
        undo = [];
        fxSeen = 0;
        startWave();
        document.documentElement.classList.add('pv-playing');
        renderGame();
        P.sound('click');
        flash(`Welle 1: ${WAVES[0].name}`, 'ok');
    }

    const player = () => g.players[g.cur];

    // free spot at the doubles: no other enemy close by in the outer two rings
    function freeSeg(span, avoid) {
        const busy = g.enemies.filter(e => e.step <= 1).map(segOf);
        const options = [];
        for (let s = 0; s < 20; s++) {
            if (avoid != null && segDist(s, avoid) < 5) continue;
            if (busy.every(b => segDist(b, s) > 1 + span)) options.push(s);
        }
        if (!options.length) for (let s = 0; s < 20; s++) if (avoid == null || segDist(s, avoid) >= 5) options.push(s);
        return options[Math.floor(Math.random() * options.length)];
    }

    // a double or outer single field nobody else is on, for the mothership's next jump
    function bossSpot(boss) {
        const others = g.enemies.filter(e => e !== boss);
        const here = boss ? segOf(boss) * 4 + boss.step : -1;
        const spots = [];
        for (let s = 0; s < 20; s++) for (let st = 0; st < 2; st++) {
            if (s * 4 + st === here) continue;
            const p = M.pos(s, st);
            const r = LEVELS[g.level].r[st] * M.TYPES.boss.size;
            if (others.every(e => { const q = enemyPos(e); return Math.hypot(q.x - p.x, q.y - p.y) > r + hitR(e); })) spots.push([s, st]);
        }
        if (!spots.length) for (let s = 0; s < 20; s++) for (let st = 0; st < 2; st++) if (s * 4 + st !== here) spots.push([s, st]);
        return spots[Math.floor(Math.random() * spots.length)];
    }
    const bossOf = () => g.enemies.find(e => e.type === 'boss');
    function addEnemy(type, base, extra) {
        const e = { id: g.nextId++, type, step: 0, hp: M.TYPES[type].hp, base, off: 0, dir: Math.random() < 0.5 ? -1 : 1, ...extra };
        g.enemies.push(e);
        return e;
    }
    // final wave, every visit: the mothership sends an ufo from the doubles of
    // its number, sometimes a meteor comes along
    function finalSpawn() {
        const boss = bossOf();
        if (!boss) return;
        // the doubles of its own number, or the closest one next to it that is free
        const s0 = segOf(boss), side = Math.random() < 0.5 ? 1 : -1;
        const r0 = LEVELS[g.level].r[0] * M.TYPES.ufo.size;
        const seg = [0, side, -side, 2 * side, -2 * side].map(k => (s0 + k + 20) % 20).find(s => {
            const p = M.pos(s, 0);
            return g.enemies.every(e => { const q = enemyPos(e); return Math.hypot(q.x - p.x, q.y - p.y) > r0 + hitR(e); });
        });
        addEnemy('ufo', seg != null ? seg : freeSeg(1));
        if (Math.random() < FINAL_METEOR) addEnemy('meteor', freeSeg(0));
    }
    function startWave() {
        g.group = 0;
        if (WAVES[g.wave].final) {
            const [s, st] = bossSpot(null);
            addEnemy('boss', s, { step: st });
            finalSpawn();
        } else spawnGroup();
    }

    function spawnGroup() {
        const w = WAVES[g.wave];
        if (!w.groups) return;
        const group = w.groups[g.group];
        if (!group) return;
        g.group++;
        group.forEach(k => {
            const type = KIND[k];
            const e = { id: g.nextId++, type, step: 0, hp: M.TYPES[type].hp, base: freeSeg(type === 'ufo' ? 1 : 0), off: 0, dir: Math.random() < 0.5 ? -1 : 1 };
            g.enemies.push(e);
        });
    }

    const groupsLeft = () => { const w = WAVES[g.wave]; return w.groups ? w.groups.length - g.group : 0; };
    const waveCleared = () => !g.enemies.length && groupsLeft() <= 0;
    const canRecharge = () => !!RECHARGE[g.level] && g.wave < WAVES.length - 1 && g.shields < SHIELDS;

    function renderGame() {
        root.innerHTML = `
            <section class="pv-game pm-game" aria-label="Earth Invader">
                <header class="pv-top">
                    <span class="pv-word pv-word--small pm-word">Earth Invader</span>
                    <span class="pv-tag" id="pm-tag"></span>
                    <div class="pv-top-actions">
                        <button type="button" id="pm-sound" aria-pressed="${P.soundOn()}">Ton</button>
                        <button type="button" id="pm-full">Vollbild</button>
                        <button type="button" id="pm-quit">Beenden</button>
                    </div>
                </header>
                <div class="pv-stage pm-stage">
                    <aside class="pv-left">
                        <section class="pm-defence" id="pm-defence"></section>
                        <ul class="pv-crew" id="pm-crew-list"></ul>
                    </aside>
                    <div class="pm-center">
                        <div class="pm-space" id="pm-space"></div>
                        <div class="pv-flash" id="pm-flash" aria-live="assertive"></div>
                    </div>
                    <aside class="pv-right">
                        <section class="pv-turn" aria-live="polite">
                            <div class="pv-turn-who" id="pm-who"></div>
                            <div class="pv-turn-darts" id="pm-darts"></div>
                            <div class="pv-input-btns">
                                <button type="button" id="pm-miss">Daneben</button>
                                <button type="button" id="pm-undo">Dart korrigieren</button>
                            </div>
                            <p class="pv-input-note" id="pm-input-note"></p>
                        </section>
                        <section class="pm-legend" aria-label="Gegner">
                            <div><svg viewBox="-14 -14 28 28" aria-hidden="true">${M.sprite('meteor', 8, 0)}</svg><span>Meteor</span><b>1 Treffer</b></div>
                            <div><svg viewBox="-14 -14 28 28" aria-hidden="true">${M.sprite('ufo', 10, 0)}</svg><span>Ufo</span><b>1 Treffer</b></div>
                            <div><svg viewBox="-14 -14 28 28" aria-hidden="true">${M.sprite('boss', 10, 0)}</svg><span>Mutterschiff</span><b>3, einer je Aufnahme</b></div>
                            <div><svg viewBox="-14 -14 28 28" aria-hidden="true">${M.earth(9)}</svg><span>Bull</span><b>Abwehrschuss</b></div>
                        </section>
                    </aside>
                </div>
                <footer class="pv-status" id="pm-status"></footer>
                <div class="pv-over" id="pm-over" hidden></div>
            </section>`;
        $('pm-space').innerHTML = `<svg class="pm-svg" viewBox="-122 -122 244 244" role="img" aria-label="Die Dartscheibe als Weltraum, die Erde im Bull">
            ${M.board('pmb')}
            <g data-layer="enemies"></g>
            <g data-layer="earth"></g>
            <g data-layer="now"></g>
        </svg><div class="pm-fx" aria-hidden="true"></div>`;
        const svg = $('pm-space').querySelector('svg');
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
        $('pm-miss').addEventListener('click', () => dart({ name: 'Miss', number: 0, multiplier: 0, points: 0 }));
        $('pm-undo').addEventListener('click', undoDart);
        $('pm-quit').addEventListener('click', quit);
        $('pm-full').addEventListener('click', () => P.fullscreen());
        $('pm-sound').addEventListener('click', e => { P.setSound(!P.soundOn()); e.currentTarget.setAttribute('aria-pressed', String(P.soundOn())); });
        $('pm-status').addEventListener('click', e => { if (e.target.closest('[data-next]')) next(); });
        render();
    }

    const X = v => (v * 100).toFixed(2), Y = v => (-v * 100).toFixed(2);

    function enemiesSvg(list, hpShown) {
        return list.map(e => {
            const p = e.x != null ? e : enemyPos(e);
            const r = e.r != null ? e.r : hitR(e);
            const deg = (e.seg != null ? e.seg : segOf(e)) * 18;
            const s = r * 100 * 0.72;
            const dir = e.off != null && Math.abs(e.off + e.dir) > 1 ? -e.dir : e.dir;
            const arrow = e.type === 'ufo' && e.step < 4
                ? `<path d="M${(dir * r * 100 * 0.95).toFixed(1)} ${(-r * 100 * 0.15).toFixed(1)} l${(dir * 3.5).toFixed(1)} ${(r * 100 * 0.15).toFixed(1)} l${(-dir * 3.5).toFixed(1)} ${(r * 100 * 0.15).toFixed(1)}" fill="none" stroke="#7DF9E4" stroke-width="1.1" stroke-linecap="round"/>` : '';
            return `<g transform="translate(${X(p.x)} ${Y(p.y)})">
                <circle r="${(r * 100).toFixed(1)}" class="pm-reach pm-reach--${e.type}"/>
                ${M.sprite(e.type, s, deg, hpShown ? e.hp : null)}${arrow}
            </g>`;
        }).join('');
    }

    function drawSpace() {
        const svg = root.querySelector('.pm-svg');
        if (!svg) return;
        svg.querySelector('[data-layer="enemies"]').innerHTML = enemiesSvg(g.enemies.filter(e => !e.hidden), true);
        // shield visit: the fields that count glow around the Earth
        const ring = g.bonus && g.phase === 'throw' ? M.chargeRing(g.level === 'easy') : '';
        svg.querySelector('[data-layer="earth"]').innerHTML = M.earth(9.35, g.shields) + ring;
        playBooms(svg);
        svg.querySelector('[data-layer="now"]').innerHTML =
            g.turn.darts.map((d, i) => d.x == null ? '' :
                `<g transform="translate(${X(d.x)} ${Y(d.y)})"><circle r="4.2" fill="${good(d.res) ? '#FFB547' : '#E9E4FF'}" stroke="#0D0A26" stroke-width="1"/><text class="pm-dart-no">${i + 1}</text></g>`).join('');
    }

    // explosions: a short sprite animation over the board, only for new hits
    let fxSeen = 0;
    function playBooms(svg) {
        const booms = g.turn.booms;
        if (booms.length < fxSeen) fxSeen = booms.length;
        const fx = root.querySelector('.pm-fx');
        if (!fx) { fxSeen = booms.length; return; }
        const box = svg.getBoundingClientRect(), host = fx.getBoundingClientRect();
        const unit = box.width / 244;
        booms.slice(fxSeen).forEach(b => {
            const size = Math.max(34, b.s * 2.9 * unit);
            const el = document.createElement('i');
            el.className = 'pm-boom';
            el.style.cssText = `left:${box.left - host.left + (b.x * 100 + 122) * unit - size / 2}px;top:${box.top - host.top + (-b.y * 100 + 122) * unit - size / 2}px;width:${size}px;height:${size}px`;
            fx.appendChild(el);
            const end = () => el.remove();
            el.addEventListener('animationend', end);
            setTimeout(end, 2000);
        });
        fxSeen = booms.length;
    }

    // dart box: the field small, one word big
    const resText = { kill: 'Zerstört', hit: 'Treffer', shot: 'Abwehr', miss: 'Vorbei', out: 'Daneben', idle: 'Abwehr', charge: 'Schild' };
    const good = res => res === 'kill' || res === 'hit' || res === 'shot' || res === 'charge';
    function slotOf(d) {
        return { field: d.res === 'out' ? '–' : d.label, word: resText[d.res], state: good(d.res) ? 'good' : 'miss' };
    }
    const enemiesLeft = () => g.enemies.length + (WAVES[g.wave].groups || []).slice(g.group).reduce((a, gr) => a + gr.length, 0);

    function render() {
        if (!g || !$('pm-space')) return;
        const p = player();
        const lv = LEVELS[g.level];
        const w = WAVES[g.wave];
        $('pm-tag').textContent = `${g.solo ? 'Allein' : g.players.length + ' Verteidiger'}, ${lv.label}, ${g.bonus ? 'Schild-Aufnahme' : w.final ? 'Finale' : `Welle ${g.wave + 1} von ${WAVES.length}`}`;
        const left = enemiesLeft();
        const boss = bossOf();
        const waveText = g.bonus ? `Treffer auf ${RECHARGE_TEXT[g.level]} laden auf`
            : w.final && boss ? `Mutterschiff noch ${boss.hp} Treffer${boss.hidden ? ', gerade abgetaucht' : ''}, ${left - 1} Gegner unterwegs`
            : left ? `noch ${left} Gegner` : 'Welle geschafft';
        $('pm-defence').innerHTML = `
            <div class="pm-shields"><small>Schilde der Erde</small><div>${Array.from({ length: SHIELDS }, (_, i) => `<i class="${i < g.shields ? 'is-on' : ''}"></i>`).join('')}</div></div>
            <div class="pm-wave"><small>${g.bonus ? `Vor ${WAVES[g.wave + 1].final ? 'dem Finale' : `Welle ${g.wave + 2}`}` : w.final ? `Finale, Welle ${g.wave + 1} von ${WAVES.length}` : `Welle ${g.wave + 1} von ${WAVES.length}`}</small><b>${g.bonus ? 'Schild-Aufnahme' : esc(w.name)}</b><span>${waveText}</span>
                <div class="pm-wave-bar">${WAVES.map((_, i) => `<i class="${i < g.wave ? 'is-done' : i === g.wave ? 'is-now' : ''}"></i>`).join('')}</div></div>
            <div class="pm-total"><small>Darts zusammen</small><b>${g.darts}</b></div>`;
        $('pm-crew-list').innerHTML = g.players.map((pl, i) => {
            const now = i === g.cur && g.phase !== 'over';
            return `<li class="${now ? 'is-now' : ''}"><span class="pg-dot" style="background:${pl.color}"></span>${avatar(pl.avatar, pl.name)}<div><strong>${esc(pl.name)}</strong><small>${now ? (g.phase === 'takeout' ? 'Darts ziehen' : 'am Board') : `${pl.kills} ${pl.kills === 1 ? 'Abschuss' : 'Abschüsse'}`}</small></div><span class="pv-crew-meta"><b>${pl.points}</b> Pkt.</span></li>`;
        }).join('');
        $('pm-who').innerHTML = `${avatar(p.avatar, p.name)}<div><strong style="color:${p.color}">${esc(p.name)}</strong><small>${g.phase === 'takeout' ? 'Aufnahme vorbei' : `${g.bonus ? 'Schild-Aufnahme, ' : ''}Dart ${g.turn.darts.length + 1} von 3`}</small></div>`;
        $('pm-darts').innerHTML = P.slots(g.turn.darts.map(slotOf), g.phase === 'throw' ? g.turn.darts.length : -1);
        const canThrow = g.phase === 'throw';
        $('pm-miss').disabled = !canThrow;
        $('pm-undo').disabled = !undo.length || g.phase === 'over';
        $('pm-input-note').textContent = linked ? 'Autodarts ist verbunden, die Darts kommen von selbst. Antippen geht trotzdem.' : 'Tippe auf der Scheibe an, wo der Dart steckt.';

        const st = $('pm-status');
        st.className = 'pv-status';
        if (g.phase === 'takeout') {
            const wave = g.note === 'wave', bonus = g.note === 'bonus';
            const after = bonus ? (WAVES[g.wave + 1].final ? 'Danach kommt das Finale.' : `Danach kommt Welle ${g.wave + 2}.`)
                : wave ? (canRecharge() ? 'Danach kommt die Schild-Aufnahme.' : '') : 'Danach rücken die Gegner näher.';
            st.classList.add(wave || bonus ? 'is-ok' : 'is-wait');
            st.innerHTML = `<span>${wave ? `Welle ${g.wave + 1} geschafft! ` : bonus ? `Schild-Aufnahme vorbei, ${g.shields} von ${SHIELDS} Schilden. ` : ''}${esc(p.name)}, Darts ziehen. ${after}${linked ? ' Es geht von selbst weiter.' : ''}</span><button type="button" class="pv-next" data-next>Weiter <kbd>Leertaste</kbd></button>`;
        } else if (g.phase === 'throw' && g.bonus) {
            st.classList.add('is-ok');
            st.innerHTML = `<span><strong>${esc(p.name)}</strong>: Schild-Aufnahme! Jeder Treffer auf ${RECHARGE_TEXT[g.level]} gibt der Erde ein Schild zurück.</span><span class="pv-keys"><kbd>Strg</kbd>+<kbd>Z</kbd> korrigieren, <kbd>0</kbd> daneben</span>`;
        } else if (g.phase === 'throw') {
            const near = g.enemies.some(e => e.type !== 'boss' && e.step >= 3);
            st.innerHTML = `<span><strong>${esc(p.name)}</strong> ist dran. ${near ? 'Achtung, ein Gegner ist kurz vor der Erde!' : 'Holt sie vom Himmel, bevor sie die Erde erreichen.'}</span><span class="pv-keys"><kbd>Strg</kbd>+<kbd>Z</kbd> korrigieren, <kbd>0</kbd> daneben</span>`;
            if (near) st.classList.add('is-bad');
        } else st.innerHTML = '';
        drawSpace();
        if (window.BoardCast) BoardCast.poke();
    }

    function flash(text, kind) {
        const f = $('pm-flash');
        if (!f) return;
        f.className = 'pv-flash is-' + kind;
        f.textContent = text;
        clearTimeout(flashT);
        flashT = setTimeout(() => { f.className = 'pv-flash'; }, 1600);
    }

    function snapshot() {
        undo.push(JSON.parse(JSON.stringify(g)));
        if (undo.length > 40) undo.shift();
    }

    // damage one enemy; returns true when it is destroyed
    function damage(e, n, p, pos) {
        e.hp -= n;
        const s = hitR(e) * 100;
        g.turn.booms.push({ x: pos.x, y: pos.y, s: Math.max(6, s * 0.9) });
        if (e.hp > 0) { p.points += n; return false; }
        g.enemies = g.enemies.filter(x => x !== e);
        p.points += M.TYPES[e.type].points;
        p.kills++;
        return true;
    }

    // ── DARTS ──
    function dart(d) {
        if (!g) return;
        if (g.phase === 'takeout') next();
        if (g.phase !== 'throw') return;
        snapshot();
        const p = player();
        const pos = d.number || d.rx != null ? where(d) : null;
        const label = !d.number ? 'Daneben' : d.number === 25 ? (d.multiplier === 2 ? 'Bull' : '25') : (d.multiplier === 3 ? 'T' : d.multiplier === 2 ? 'D' : '') + d.number;
        const entry = { label, res: 'out', x: pos ? pos.x : null, y: pos ? pos.y : null };
        p.darts++;
        g.darts++;
        if (g.bonus) return shieldDart(d, entry);
        const dist = pos ? Math.hypot(pos.x, pos.y) : 9;
        if (pos && dist <= 1.0) {
            // the enemy whose area the dart is deepest in
            let best = null, bestQ = Infinity;
            g.enemies.forEach(e => {
                if (e.hidden) return;
                const ep = enemyPos(e);
                const q = Math.hypot(ep.x - pos.x, ep.y - pos.y) / hitR(e);
                if (q <= 1 && q < bestQ) { best = e; bestQ = q; }
            });
            if (best) {
                const name = M.TYPES[best.type].name;
                const dead = damage(best, 1, p, enemyPos(best));
                // the mothership dives away after a hit, back with the next visit
                if (!dead && best.type === 'boss') best.hidden = true;
                entry.res = dead ? 'kill' : 'hit';
                entry.what = dead ? name : `${name}, noch ${best.hp}`;
                P.sound(dead ? 'crack' : 'dart');
                flash(dead ? (best.type === 'boss' ? 'Mutterschiff zerstört!' : `${name} zerstört!`) : best.type === 'boss' ? `Treffer! Das Mutterschiff taucht ab, noch ${best.hp}` : `Treffer! Noch ${best.hp}`, 'ok');
            } else if (dist <= RING.outer) {
                // the Earth's defence: closest enemies first
                const shots = dist <= RING.bull ? 2 : 1;
                const targets = g.enemies.filter(e => e.type !== 'boss').sort((a, b) => b.step - a.step || a.id - b.id);
                let done = 0, killed = 0;
                for (const e of targets) {
                    if (done >= shots) break;
                    const left = shots - done;
                    const n = Math.min(left, e.hp);
                    if (damage(e, n, p, enemyPos(e))) killed++;
                    done += n;
                }
                entry.res = done ? 'shot' : 'idle';
                entry.what = done ? (killed ? `${killed} zerstört` : 'Treffer') : 'nichts in Reichweite';
                P.sound(done ? 'crack' : 'tick');
                if (done) flash(shots === 2 ? 'Bullseye! Doppelte Abwehr' : 'Abwehrschuss!', 'ok');
            } else {
                entry.res = 'miss';
                P.sound('tick');
            }
        } else P.sound('bust');
        g.turn.darts.push(entry);

        // sky empty but the wave isn't over: the next group comes right away
        if (!g.enemies.length && groupsLeft() > 0) {
            while (!g.enemies.length && groupsLeft() > 0) spawnGroup();
            if (g.enemies.length) flash('Nachschub im Anflug!', 'bad');
        }
        if (waveCleared()) {
            if (g.wave >= WAVES.length - 1) return finish(true);
            g.phase = 'takeout'; g.note = 'wave';
            P.sound('win');
            flash(`Welle ${g.wave + 1} geschafft!`, 'ok');
        } else if (g.turn.darts.length >= 3) { g.phase = 'takeout'; g.note = 'darts'; }
        render();
    }

    // shield visit between two waves: only the bull counts, nothing else happens
    function shieldDart(d, entry) {
        const ok = RECHARGE[g.level] && d.number && RECHARGE[g.level](d) && g.shields < SHIELDS;
        if (ok) {
            g.shields++;
            entry.res = 'charge';
            entry.what = `Schild ${g.shields} von ${SHIELDS}`;
            P.sound('crack');
            flash(g.shields >= SHIELDS ? 'Alle Schilde wieder da!' : `Schild aufgeladen! ${g.shields} von ${SHIELDS}`, 'ok');
        } else {
            entry.res = d.number ? 'miss' : 'out';
            P.sound(d.number ? 'tick' : 'bust');
        }
        g.turn.darts.push(entry);
        if (g.turn.darts.length >= 3 || g.shields >= SHIELDS) { g.phase = 'takeout'; g.note = 'bonus'; }
        render();
    }

    function beginWave() {
        g.wave++;
        g.note = null;
        startWave();
        g.phase = 'throw';
        P.sound('alarm');
        render();
        flash(WAVES[g.wave].final ? `Finale: ${WAVES[g.wave].name}` : `Welle ${g.wave + 1}: ${WAVES[g.wave].name}`, 'bad');
    }

    // after a visit: next player, enemies move, new ones arrive
    function next() {
        if (!g || g.phase !== 'takeout') return;
        g.turn = { darts: [], booms: [] };
        undo = [];
        g.cur = (g.cur + 1) % g.players.length;
        if (g.cur === 0) g.round++;
        g.visits++;
        if (g.note === 'wave' && canRecharge()) {
            g.bonus = true;
            g.note = null;
            g.phase = 'throw';
            P.sound('click');
            render();
            flash('Schild-Aufnahme!', 'ok');
            return;
        }
        if (g.note === 'wave' || g.note === 'bonus') {
            g.bonus = false;
            return beginWave();
        }
        g.note = null;
        let impacts = 0;
        g.enemies.forEach(e => {
            if (e.type === 'meteor') e.step++;
            else if (e.type === 'ufo') {
                if (Math.abs(e.off + e.dir) > 1) e.dir = -e.dir;
                e.off += e.dir;
                e.step++;
            }
        });
        g.enemies = g.enemies.filter(e => {
            if (e.type === 'boss' || e.step <= 3) return true;
            impacts++;
            return false;
        });
        g.shields = Math.max(0, g.shields - impacts);
        if (g.shields <= 0) {
            g.phase = 'takeout';
            return finish(false, 'shields');
        }
        const boss = bossOf();
        if (boss) {
            const [s, st] = bossSpot(boss);
            boss.base = s; boss.off = 0; boss.step = st; boss.hidden = false;
            finalSpawn();
        } else spawnGroup();
        g.phase = 'throw';
        if (impacts) { P.sound('bust'); flash(impacts > 1 ? `${impacts} Einschläge! Noch ${g.shields} ${g.shields === 1 ? 'Schild' : 'Schilde'}` : `Einschlag! Noch ${g.shields} ${g.shields === 1 ? 'Schild' : 'Schilde'}`, 'bad'); }
        else P.sound('click');
        render();
    }

    function undoDart() {
        if (!undo.length || !g || g.phase === 'over') return;
        g = undo.pop();
        render();
    }

    async function quit() {
        if (!g || g.phase === 'over') { renderSetup(); return; }
        const ok = window.showConfirm ? await showConfirm('Beenden', 'Die Abwehr abbrechen? Es wird nichts gespeichert.', '☄️') : confirm('Die Abwehr abbrechen?');
        if (!ok) return;
        renderSetup();
    }

    // ── END ──
    function finish(won, why) {
        g.phase = 'over';
        g.won = won;
        const list = g.players.slice().sort((a, b) => b.points - a.points || b.kills - a.kills);
        const text = won
            ? `${g.darts} Darts, ${g.shields} von ${SHIELDS} Schilden übrig.`
            : WAVES[g.wave].final ? 'Alle Schilde sind weg. Ihr habt bis ins Finale durchgehalten.' : `Alle Schilde sind weg. Ihr habt bis Welle ${g.wave + 1} durchgehalten.`;
        g.result = {
            won, title: won ? 'Die Erde ist gerettet' : 'Die Erde ist gefallen', text,
            ranking: g.solo ? [] : list.map((p, i) => ({ name: `${i + 1}. ${p.name}`, text: `${p.points} ${p.points === 1 ? 'Punkt' : 'Punkte'}, ${p.kills} ${p.kills === 1 ? 'Abschuss' : 'Abschüsse'}` }))
        };
        const over = $('pm-over');
        over.className = `pv-over pm-over ${won ? 'is-saved' : 'is-lost'}`;
        over.innerHTML = `<div class="pv-over-card ${won ? 'is-win' : 'is-lose'}">
            <small>${won ? 'Alle drei Wellen abgewehrt' : 'Invasion geglückt'}</small>
            <h2>${esc(g.result.title)}</h2>
            <p>${esc(text)}</p>
            ${g.solo ? `<p class="pm-solo-sum">${g.players[0].kills} ${g.players[0].kills === 1 ? 'Abschuss' : 'Abschüsse'}, ${g.players[0].points} ${g.players[0].points === 1 ? 'Punkt' : 'Punkte'}</p>` : `<ol class="pv-over-list">${list.map((p, i) => `<li><b class="pv-rank">${i + 1}</b><span class="pg-dot" style="background:${p.color}"></span>${avatar(p.avatar, p.name)}<strong>${esc(p.name)}</strong><span>${p.points} ${p.points === 1 ? 'Punkt' : 'Punkte'}, ${p.kills} ${p.kills === 1 ? 'Abschuss' : 'Abschüsse'}</span></li>`).join('')}</ol>`}
            <div class="pv-over-btns"><button type="button" class="pv-go" data-again>Noch einmal verteidigen</button><button type="button" class="pv-ghost" data-setup>Stufe und Spieler ändern</button><a class="pv-ghost" href="party.html">Zur Party-Übersicht</a></div></div>`;
        over.hidden = false;
        setTimeout(() => over.classList.add('is-shown'), 900);
        over.querySelector('[data-again]').addEventListener('click', () => start());
        over.querySelector('[data-setup]').addEventListener('click', () => renderSetup());
        P.sound(won ? 'win' : 'alarm');
        render();
        store(list);
    }

    async function store(list) {
        const crew = g.players.map(p => p.name);
        const out = list.map((p, i) => ({
            player_id: p.id, game: 'meteor', mode: g.solo ? 'solo' : 'group', level: g.level,
            score: g.darts, time_ms: null, won: !!g.won,
            meta: { run: g.run, crew, shields: g.shields, wave: g.wave + 1, points: p.points, kills: p.kills, rank: i + 1, darts: p.darts }
        }));
        const ok = await P.save(out);
        if (ok) rows = null;
    }

    // ── BOARD DISPLAY (anzeige.html via board-cast.js, drawn by party-display.js) ──
    function castState() {
        if (!g) return null;
        const p = player();
        const w = WAVES[g.wave];
        return {
            title: 'EARTH INVADER',
            party: {
                game: 'meteor', solo: g.solo, level: LEVELS[g.level].label, phase: g.phase, note: g.note,
                wave: g.wave + 1, waves: WAVES.length, waveName: g.bonus ? 'Schild-Aufnahme' : w.name, final: !!w.final, bonus: g.bonus,
                bonusText: g.bonus ? RECHARGE_TEXT[g.level] : null, shields: g.shields, maxShields: SHIELDS, darts: g.darts,
                left: enemiesLeft(),
                player: { name: p.name, color: p.color },
                turn: g.turn.darts.map(d => ({ label: d.label, res: d.res, what: d.what || '', x: d.x, y: d.y, ...slotOf(d) })),
                booms: g.turn.booms.map(b => ({ x: +b.x.toFixed(3), y: +b.y.toFixed(3), s: +b.s.toFixed(1) })),
                bossHp: (bossOf() || {}).hp || 0,
                enemies: g.enemies.filter(e => !e.hidden).map(e => { const ep = enemyPos(e); return { type: e.type, x: +ep.x.toFixed(3), y: +ep.y.toFixed(3), r: +hitR(e).toFixed(3), seg: segOf(e), step: e.step, hp: e.hp, dir: Math.abs(e.off + e.dir) > 1 ? -e.dir : e.dir }; }),
                players: g.players.map((pl, i) => ({ name: pl.name, color: pl.color, points: pl.points, kills: pl.kills, active: i === g.cur })),
                result: g.phase === 'over' ? g.result : null
            }
        };
    }
    if (window.BoardCast) BoardCast.source(castState);

    window.FcMeteorGame = { dart: d => dart(d), next: () => next(), state: () => g, render: () => render(), cast: () => castState(), enemiesSvg: (l, hp) => enemiesSvg(l, hp) };

    // little logo next to the title: just the globe
    function logoMark() {
        return `<svg viewBox="-60 -60 120 120">${M.earth(58)}</svg>`;
    }

    // ── KEYS ──
    document.addEventListener('keydown', e => {
        if (!g || e.target.closest('input, textarea')) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoDart(); return; }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if ((e.key === ' ' || e.key === 'Enter') && g.phase === 'takeout') { e.preventDefault(); next(); }
        else if ((e.key === '0' || e.key.toLowerCase() === 'm') && g.phase === 'throw') { e.preventDefault(); dart({ name: 'Miss', number: 0, multiplier: 0, points: 0 }); }
    });

    // pictures loaded after the first drawing: draw again
    window.addEventListener('fc-meteor-art', () => { if (g) renderGame(); else if (root.querySelector('.pv-setup')) renderSetup(); });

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
