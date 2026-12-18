// ── PANZERKNACKER (party-vault.html) ──
// Five codes, one clock. The darts of one visit have to add up to the code
// exactly; going over ends the visit. Darts left after a cracked code carry
// on to the next code.
//  - Gemeinsam: one vault and one clock for the whole crew, turn by turn
//  - Gegeneinander: the same five codes for everyone, each with an own clock
//    that only runs during the own visits; fastest in wins, otherwise most codes
// Input: Autodarts (darts + take-out) or tapping the input board (FcParty).
(function () {
    'use strict';
    const P = window.FcParty;
    if (!P) return;
    const { esc, avatar } = P;
    const $ = id => document.getElementById(id);
    const root = $('pv');

    const LEVELS = {
        easy:   { label: 'Leicht', min: 20, max: 60, locks: 1 },
        medium: { label: 'Mittel', min: 40, max: 100, locks: 2 },
        hard:   { label: 'Schwer', min: 60, max: 140, locks: 3 }
    };
    const MINUTES = [3, 5, 8];
    const MAX_CREW = 6;

    let cfg = { mode: 'team', level: 'easy', minutes: 5, crew: [] };
    try { Object.assign(cfg, JSON.parse(localStorage.getItem('fc47_vault_cfg') || '{}'), { crew: [] }); } catch (e) {}
    let members = [];
    let guestNo = 0;
    let rows = null;      // party_results of this game, null: table missing

    let g = null;         // running game
    let undo = [];
    let board = null;
    let linked = false;
    let timer = null, last = 0;
    let flashT = null;

    const LOCK = open => `<svg viewBox="0 0 24 24" aria-hidden="true" class="pv-lock"><path d="${open ? 'M7 11V8a5 5 0 0 1 9.6-2' : 'M7 11V8a5 5 0 0 1 10 0v3'}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/></svg>`;

    // ── SETUP ──
    function renderSetup() {
        stopClock();
        g = null;
        if (window.BoardCast) BoardCast.poke();
        document.documentElement.classList.remove('pv-playing');
        const lv = LEVELS[cfg.level];
        root.innerHTML = `
            <section class="pv-setup">
                <header class="pv-hero">
                    <div class="pv-mark" aria-hidden="true">${doorSvg(true)}<div class="pv-mark-wheel">${wheelSvg()}</div></div>
                    <div>
                        <h1 class="pv-word">Panzerknacker</h1>
                        <p>Fünf Codes, ${cfg.minutes} Minuten. Werft genau die Zahl, die das Schloss verlangt, bevor die Uhr abläuft.</p>
                    </div>
                </header>
                <div class="pv-setup-grid">
                    <div class="pv-form">
                        <section class="pv-panel" aria-labelledby="pv-job-h">
                            <h2 id="pv-job-h">Der Auftrag</h2>
                            <div class="pv-cards pv-cards--2" id="pv-modes">
                                <button type="button" data-mode="team" aria-pressed="${cfg.mode === 'team'}"><strong>Gemeinsam</strong><span>Ein Tresor, eine Uhr. Die Crew wirft abwechselnd und knackt ihn zusammen.</span></button>
                                <button type="button" data-mode="battle" aria-pressed="${cfg.mode === 'battle'}"><strong>Gegeneinander</strong><span>Jeder knackt dieselben Codes mit seiner eigenen Uhr. Wer zuerst drin ist, gewinnt.</span></button>
                            </div>
                        </section>
                        <section class="pv-panel" aria-labelledby="pv-lv-h">
                            <div class="pv-panel-head"><h2 id="pv-lv-h">Sicherheitsstufe</h2><span>Der Balken zeigt, wo die Codes liegen, von 0 bis 180</span></div>
                            <div class="pv-cards pv-cards--3" id="pv-levels">
                                ${Object.entries(LEVELS).map(([k, l]) => `<button type="button" data-level="${k}" aria-pressed="${cfg.level === k}"><strong>${l.label}</strong><span>Codes ${l.min} bis ${l.max}</span><span class="pv-range" aria-hidden="true"><i style="left:${(l.min / 180 * 100).toFixed(1)}%;width:${((l.max - l.min) / 180 * 100).toFixed(1)}%"></i></span></button>`).join('')}
                            </div>
                        </section>
                        <section class="pv-panel pv-panel--row" aria-labelledby="pv-min-h">
                            <h2 id="pv-min-h">Zeit auf der Uhr</h2>
                            <div class="pv-seg" id="pv-mins">${MINUTES.map(m => `<button type="button" data-min="${m}" aria-pressed="${cfg.minutes === m}">${m} Minuten</button>`).join('')}</div>
                        </section>
                        <section class="pv-panel" aria-labelledby="pv-crew-h">
                            <div class="pv-panel-head"><h2 id="pv-crew-h">Die Crew</h2><span id="pv-crew-note"></span></div>
                            <div class="pv-crew-pick" id="pv-crew"></div>
                            <form class="pv-guest" id="pv-guest">
                                <input type="text" id="pv-guest-name" maxlength="18" placeholder="Name eines Gastes" aria-label="Name eines Gastes">
                                <button type="submit">Gast dazu</button>
                            </form>
                        </section>
                        <button type="button" class="pv-go" id="pv-go">Tresor knacken</button>
                    </div>
                    <aside class="pv-side">
                        <section class="pv-panel" aria-labelledby="pv-how-h">
                            <h2 id="pv-how-h">So geht's</h2>
                            <div class="pv-how">
                                <div class="pv-how-row"><span class="pv-code-mini">32</span><span class="pv-d">20</span><span class="pv-d">12</span><b class="is-ok">geknackt</b></div>
                                <div class="pv-how-row"><span class="pv-code-mini">32</span><span class="pv-d">20</span><span class="pv-d">15</span><b class="is-bad">drüber, Aufnahme vorbei</b></div>
                            </div>
                            <p>Bis zu drei Darts pro Aufnahme. Bleiben nach einem geknackten Code Darts übrig, geht es damit gleich am nächsten Code weiter.</p>
                        </section>
                        <section class="pv-panel" aria-labelledby="pv-lb-h">
                            <h2 id="pv-lb-h">Schnellste Knacker, ${lv.label}</h2>
                            <ol class="pv-lb" id="pv-lb"><li class="pv-muted">Lade …</li></ol>
                        </section>
                    </aside>
                </div>
            </section>`;

        $('pv-modes').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) { cfg.mode = b.dataset.mode; saveCfg(); renderSetup(); } });
        $('pv-levels').addEventListener('click', e => { const b = e.target.closest('[data-level]'); if (b) { cfg.level = b.dataset.level; saveCfg(); renderSetup(); } });
        $('pv-mins').addEventListener('click', e => { const b = e.target.closest('[data-min]'); if (b) { cfg.minutes = Number(b.dataset.min); saveCfg(); renderSetup(); } });
        $('pv-crew').addEventListener('click', e => {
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
        $('pv-guest').addEventListener('submit', e => {
            e.preventDefault();
            const name = $('pv-guest-name').value.trim();
            if (!name || cfg.crew.length >= MAX_CREW) return;
            cfg.crew.push({ key: 'g' + (++guestNo), id: null, name, avatar: null, guest: true });
            $('pv-guest-name').value = '';
            renderCrew();
        });
        $('pv-go').addEventListener('click', start);
        renderCrew();
        renderBoardOfFame();
    }

    function saveCfg() {
        try { localStorage.setItem('fc47_vault_cfg', JSON.stringify({ mode: cfg.mode, level: cfg.level, minutes: cfg.minutes })); } catch (e) {}
    }

    function renderCrew() {
        const el = $('pv-crew');
        if (!el) return;
        const guests = cfg.crew.filter(c => c.guest);
        const chip = (key, name, url) => {
            const at = cfg.crew.findIndex(c => c.key === key);
            return `<button type="button" class="pv-pick" data-pick="${esc(key)}" aria-pressed="${at >= 0}">${avatar(url, name)}<strong>${esc(name)}</strong>${at >= 0 ? `<b class="pv-order">${at + 1}</b>` : ''}</button>`;
        };
        el.innerHTML = members.length || guests.length
            ? members.map(m => chip('m' + m.id, m.name, m.avatar_url)).join('') + guests.map(gst => chip(gst.key, gst.name + ' (Gast)', null)).join('')
            : '<p class="pv-muted">Mitglieder werden geladen …</p>';
        const n = cfg.crew.length;
        $('pv-crew-note').textContent = n
            ? `${n} ${n === 1 ? 'Person' : 'Personen'}, die Zahl ist die Reihenfolge am Board`
            : 'Wer wirft mit? Tippe die Namen in der Reihenfolge am Board an.';
        const go = $('pv-go');
        const ok = n >= (cfg.mode === 'battle' ? 2 : 1);
        go.disabled = !ok;
        go.textContent = !n ? 'Erst die Crew wählen' : cfg.mode === 'battle' && n < 2 ? 'Gegeneinander braucht zwei' : 'Tresor knacken';
    }

    async function renderBoardOfFame() {
        if (rows === null) rows = await P.results('vault');
        const el = $('pv-lb');
        if (!el) return;
        if (rows === null) { el.innerHTML = '<li class="pv-muted">Die Bestenliste startet, sobald die Datenbank eingerichtet ist.</li>'; return; }
        const best = {};
        rows.filter(r => r.won && r.level === cfg.level && r.time_ms).forEach(r => {
            const k = String(r.player_id);
            if (!best[k] || r.time_ms < best[k].time_ms) best[k] = r;
        });
        const list = Object.values(best).sort((a, b) => a.time_ms - b.time_ms).slice(0, 8);
        const name = id => (members.find(m => String(m.id) === String(id)) || {}).name || '?';
        const lbAv = id => { const m = members.find(x => String(x.id) === String(id)) || {}; return avatar(m.avatar_url, m.name || '?', 'pk-av--lb'); };
        const mode = r => r.mode === 'battle' ? 'im Duell' : r.mode === 'solo' ? 'allein' : 'als Crew';
        el.innerHTML = list.length
            ? list.map((r, i) => `<li><b class="pv-rank">${i + 1}</b>${lbAv(r.player_id)}<span>${esc(name(r.player_id))}<small>${mode(r)}</small></span><b>${P.clock(r.time_ms)}</b></li>`).join('')
            : '<li class="pv-muted">Noch kein Tresor auf dieser Stufe geknackt. Ihr könnt die Ersten sein.</li>';
    }

    // ── GAME ──
    function codes(level) {
        const l = LEVELS[level], out = [];
        while (out.length < 5) {
            const c = l.min + Math.floor(Math.random() * (l.max - l.min + 1));
            if (!out.includes(c)) out.push(c);
        }
        return out;
    }

    function start() {
        if (!cfg.crew.length) return;
        const ms = cfg.minutes * 60000;
        g = {
            mode: cfg.mode, level: cfg.level, minutes: cfg.minutes,
            codes: codes(cfg.level),
            time: ms,                       // team clock
            cracked: 0,                     // team progress
            players: cfg.crew.map(c => ({ ...c, cracked: 0, time: ms, done: false, out: false, darts: 0, hits: 0, busts: 0 })),
            cur: 0,
            turn: { darts: [], sum: 0 },
            phase: 'throw',                 // 'throw' | 'takeout' | 'over'
            note: null,                     // last event, for the status line
            paused: false,
            result: null
        };
        undo = [];
        document.documentElement.classList.add('pv-playing');
        renderGame();
        P.sound('click');
        startClock();
    }

    const player = () => g.players[g.cur];
    const progress = () => g.mode === 'team' ? g.cracked : player().cracked;
    const codeNow = () => g.codes[progress()];
    const timeNow = () => g.mode === 'team' ? g.time : player().time;

    function renderGame() {
        root.innerHTML = `
            <section class="pv-game" aria-label="Panzerknacker">
                <header class="pv-top">
                    <span class="pv-word pv-word--small">Panzerknacker</span>
                    <span class="pv-tag">${g.mode === 'team' ? (g.players.length === 1 ? 'Allein' : 'Gemeinsam') : 'Gegeneinander'}, ${LEVELS[g.level].label}</span>
                    <div class="pv-top-actions">
                        <button type="button" id="pv-sound" aria-pressed="${P.soundOn()}">Ton</button>
                        <button type="button" id="pv-pause">Pause</button>
                        <button type="button" id="pv-full">Vollbild</button>
                        <button type="button" id="pv-quit">Beenden</button>
                    </div>
                </header>
                <div class="pv-stage">
                    <aside class="pv-left">
                        <ul class="pv-crew" id="pv-crew-list"></ul>
                        <div class="pv-input">
                            <div class="pv-board" id="pv-board"></div>
                            <p class="pv-input-note" id="pv-input-note"></p>
                            <div class="pv-input-btns">
                                <button type="button" id="pv-miss">Daneben</button>
                                <button type="button" id="pv-undo">Dart korrigieren</button>
                            </div>
                        </div>
                    </aside>
                    <div class="pv-center">
                        <div class="pv-vault" id="pv-vault">
                            <div class="pv-gold" aria-hidden="true"></div>
                            <div class="pv-door" id="pv-door">
                                ${doorSvg(false)}
                                <div class="pv-plates" id="pv-plates"></div>
                                <div class="pv-hub" id="pv-hub"><div class="pv-wheel" id="pv-wheel" aria-hidden="true">${wheelSvg()}</div><div class="pv-hub-text"><small id="pv-hub-label"></small><b id="pv-hub-code"></b></div></div>
                            </div>
                            <div class="pv-flash" id="pv-flash" aria-live="assertive"></div>
                        </div>
                    </div>
                    <aside class="pv-right">
                        <section class="pv-clock" id="pv-clock-box">
                            <small id="pv-clock-label">Zeit</small>
                            <b id="pv-clock">0:00</b>
                            <span class="pv-clock-bar"><i id="pv-clock-bar"></i></span>
                        </section>
                        <section class="pv-turn" aria-live="polite">
                            <div class="pv-turn-who" id="pv-turn-who"></div>
                            <div class="pv-turn-darts" id="pv-turn-darts"></div>
                            <div class="pv-turn-sum"><div><small>Summe</small><b id="pv-sum">0</b></div><div><small id="pv-need-label">Fehlt</small><b id="pv-need" class="is-need">0</b></div></div>
                        </section>
                    </aside>
                </div>
                <footer class="pv-status" id="pv-status"></footer>
                <div class="pv-over" id="pv-over" hidden></div>
            </section>`;

        board = P.board($('pv-board'), { onDart: d => dart(d) });
        $('pv-miss').addEventListener('click', () => dart({ name: 'Miss', number: 0, multiplier: 0, points: 0 }));
        $('pv-undo').addEventListener('click', undoDart);
        $('pv-quit').addEventListener('click', quit);
        $('pv-pause').addEventListener('click', togglePause);
        $('pv-full').addEventListener('click', () => P.fullscreen());
        $('pv-sound').addEventListener('click', e => { P.setSound(!P.soundOn()); e.currentTarget.setAttribute('aria-pressed', String(P.soundOn())); });
        $('pv-status').addEventListener('click', e => { if (e.target.closest('[data-next]')) next(); });
        render();
    }

    function doorSvg(small) {
        let rivets = '';
        for (let i = 0; i < 24; i++) {
            const a = i * 15 * Math.PI / 180;
            rivets += `<circle cx="${(178 * Math.sin(a)).toFixed(1)}" cy="${(-178 * Math.cos(a)).toFixed(1)}" r="4.5" class="pv-rivet"></circle>`;
        }
        let ticks = '';
        for (let i = 0; i < 60; i++) {
            const a = i * 6 * Math.PI / 180, r0 = i % 5 ? 148 : 142;
            ticks += `<line x1="${(r0 * Math.sin(a)).toFixed(1)}" y1="${(-r0 * Math.cos(a)).toFixed(1)}" x2="${(154 * Math.sin(a)).toFixed(1)}" y2="${(-154 * Math.cos(a)).toFixed(1)}"></line>`;
        }
        return `<svg class="pv-door-svg${small ? ' is-small' : ''}" viewBox="-200 -200 400 400" aria-hidden="true">
            <defs>
                <radialGradient id="pvSteel${small ? 's' : ''}" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#5A616B"/><stop offset=".55" stop-color="#2B3038"/><stop offset="1" stop-color="#15181D"/></radialGradient>
                <linearGradient id="pvRim${small ? 's' : ''}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9A7A3E"/><stop offset=".5" stop-color="#5B4320"/><stop offset="1" stop-color="#C9A055"/></linearGradient>
            </defs>
            <circle r="196" fill="url(#pvRim${small ? 's' : ''})"></circle>
            <circle r="188" fill="url(#pvSteel${small ? 's' : ''})" stroke="#0B0D10" stroke-width="3"></circle>
            ${rivets}
            <circle r="160" fill="none" stroke="#0B0D10" stroke-width="6" opacity=".55"></circle>
            <g class="pv-ticks">${ticks}</g>
            <circle r="120" fill="none" stroke="#C9A055" stroke-width="1.5" opacity=".35"></circle>
        </svg>`;
    }
    function wheelSvg() {
        let spokes = '';
        for (let i = 0; i < 6; i++) {
            const a = i * 60 * Math.PI / 180;
            spokes += `<line x1="0" y1="0" x2="${(86 * Math.sin(a)).toFixed(1)}" y2="${(-86 * Math.cos(a)).toFixed(1)}"></line><circle cx="${(92 * Math.sin(a)).toFixed(1)}" cy="${(-92 * Math.cos(a)).toFixed(1)}" r="9"></circle>`;
        }
        return `<svg viewBox="-100 -100 200 200"><g class="pv-spokes">${spokes}</g><circle r="78" class="pv-wheel-ring"></circle></svg>`;
    }

    function render() {
        if (!g || !$('pv-hub-code')) return;
        const p = player();
        const team = g.mode === 'team';
        const prog = progress();

        // crew
        $('pv-crew-list').innerHTML = g.players.map((pl, i) => {
            const now = i === g.cur && g.phase !== 'over';
            const right = team
                ? `<span class="pv-crew-meta">${pl.darts} Darts${pl.hits ? `, ${pl.hits} ${pl.hits === 1 ? 'Code' : 'Codes'}` : ''}</span>`
                : `<span class="pv-crew-meta"><b>${pl.cracked}/5</b> ${pl.done ? (pl.out ? 'Zeit um' : 'drin') : P.clock(pl.time)}</span>`;
            return `<li class="${now ? 'is-now' : ''}${pl.done ? ' is-done' : ''}">${avatar(pl.avatar, pl.name)}<div><strong>${esc(pl.name)}</strong>${now ? `<small>${g.phase === 'takeout' ? 'Darts ziehen' : 'am Board'}</small>` : ''}</div>${right}</li>`;
        }).join('');

        // vault
        $('pv-plates').innerHTML = g.codes.map((c, i) => {
            const state = i < prog ? 'is-open' : i === prog ? 'is-now' : '';
            // an arc of five locks around the wheel, from lower left over the top to lower right
            const rad = (-120 + i * 60) * Math.PI / 180;
            const x = 50 + 37 * Math.sin(rad), y = 50 - 37 * Math.cos(rad);
            return `<div class="pv-plate ${state}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%"><b>${c}</b>${LOCK(i < prog)}<small>Code ${i + 1}</small></div>`;
        }).join('');
        const allIn = prog >= 5;
        $('pv-hub-label').textContent = allIn ? 'Alle Codes' : `Code ${prog + 1} von 5`;
        $('pv-hub-code').textContent = allIn ? 'Offen' : codeNow();
        $('pv-hub').classList.toggle('is-open', allIn);

        // clock
        const t = timeNow(), total = g.minutes * 60000;
        $('pv-clock-label').textContent = team ? 'Zeit für die Crew' : `Uhr von ${p.name}`;
        $('pv-clock').textContent = P.clock(t);
        $('pv-clock-bar').style.width = (t / total * 100).toFixed(2) + '%';
        $('pv-clock-box').classList.toggle('is-low', t <= 30000);
        $('pv-clock-box').classList.toggle('is-paused', g.paused);

        // visit
        const code = codeNow();
        $('pv-turn-who').innerHTML = `${avatar(p.avatar, p.name)}<div><strong>${esc(p.name)}</strong><small>${g.phase === 'takeout' ? 'Aufnahme vorbei' : `knackt Code ${Math.min(prog + 1, 5)}`}</small></div>`;
        $('pv-turn-darts').innerHTML = P.slots(g.turn.darts.map(slotOf), g.phase === 'throw' ? g.turn.darts.length : -1);
        $('pv-sum').textContent = g.turn.sum;
        const need = code == null ? 0 : code - g.turn.sum;
        const over = code != null && need < 0;
        $('pv-need').textContent = code == null ? '–' : over ? '+' + (-need) : need;
        $('pv-need').classList.toggle('is-over', over);
        $('pv-need-label').textContent = over ? 'Drüber' : 'Fehlt';

        // input
        const canThrow = g.phase === 'throw' && !g.paused;
        if (board) board.enable(canThrow);
        $('pv-miss').disabled = !canThrow;
        $('pv-undo').disabled = !undo.length || g.phase === 'over';
        $('pv-input-note').textContent = linked
            ? 'Autodarts ist verbunden, die Darts kommen von selbst. Antippen geht trotzdem.'
            : 'Tippe auf die Stelle, an der der Dart steckt.';

        // status
        const st = $('pv-status');
        st.className = 'pv-status';
        if (g.paused) st.innerHTML = '<span>Pause. Die Uhr steht.</span><button type="button" class="pv-next" id="pv-resume">Weiter spielen</button>';
        else if (g.phase === 'takeout') {
            const why = g.note === 'bust' ? 'Drüber. ' : g.note === 'time' ? 'Die Uhr ist abgelaufen. ' : '';
            st.classList.add(g.note === 'bust' || g.note === 'time' ? 'is-bad' : 'is-wait');
            st.innerHTML = `<span>${why}${esc(p.name)}, Darts ziehen.${linked ? ' Es geht von selbst weiter.' : ''}</span><button type="button" class="pv-next" data-next>Nächste Aufnahme <kbd>Leertaste</kbd></button>`;
        } else if (g.phase === 'throw') {
            st.innerHTML = `<span><strong>${esc(p.name)}</strong>, wirf genau <strong>${code}</strong>${g.turn.sum ? `, es fehlen noch ${need}` : ''}.</span><span class="pv-keys"><kbd>Strg</kbd>+<kbd>Z</kbd> korrigieren, <kbd>0</kbd> daneben, <kbd>P</kbd> Pause</span>`;
        } else st.innerHTML = '';
        const resume = $('pv-resume');
        if (resume) resume.addEventListener('click', togglePause);
        if (window.BoardCast) BoardCast.poke();
    }

    function flash(text, kind) {
        const f = $('pv-flash');
        if (!f) return;
        f.className = 'pv-flash is-' + kind;
        f.textContent = text;
        clearTimeout(flashT);
        flashT = setTimeout(() => { f.className = 'pv-flash'; }, 1500);
    }

    function snapshot() {
        undo.push({ g: JSON.parse(JSON.stringify(g)), marks: board ? board.get() : [] });
        if (undo.length > 40) undo.shift();
    }

    // one dart: from a tap, the Daneben button or Autodarts
    // dart box: the field small, the points big
    function slotOf(d) {
        return { field: d.pts ? d.label : 'Daneben', word: String(d.pts), state: d.res === 'crack' ? 'good' : d.res === 'bust' ? 'bad' : d.pts ? 'plain' : 'miss' };
    }

    function dart(d) {
        if (!g || g.paused) return;
        if (g.phase === 'takeout') next();      // the next player threw before the take-out was seen
        if (g.phase !== 'throw') return;
        snapshot();
        const p = player();
        const pts = d.points != null ? d.points : (d.number || 0) * (d.multiplier || 0);
        // short labels so they fit the slots: 0 for a miss, 20 / D20 / T20, 25 / Bull
        const label = !pts ? '0' : d.number === 25 ? (d.multiplier === 2 ? 'Bull' : '25')
            : (d.multiplier === 3 ? 'T' : d.multiplier === 2 ? 'D' : '') + d.number;
        const code = codeNow();
        const entry = { label, pts, res: 'add' };
        g.turn.darts.push(entry);
        g.turn.sum += pts;
        p.darts++;
        if (board) board.mark(d, g.turn.darts.length);
        g.note = null;

        if (g.turn.sum === code) {
            entry.res = 'crack';
            if (g.mode === 'team') g.cracked++; else p.cracked++;
            p.hits++;
            g.turn.sum = 0;
            const prog = progress();
            if (prog >= 5) {
                P.sound('win');
                if (g.mode === 'team') return finish('open');
                p.done = true;
                p.usedMs = g.minutes * 60000 - p.time;
                flash(`${p.name} ist drin!`, 'ok');
                return endTurn('open');
            }
            P.sound('crack');
            flash(`Code ${prog} geknackt`, 'ok');
            const w = $('pv-wheel');
            if (w) w.style.setProperty('--spin', (prog * 120) + 'deg');
        } else if (g.turn.sum > code) {
            entry.res = 'bust';
            p.busts++;
            P.sound('bust');
            flash('Drüber', 'bad');
            return endTurn('bust');
        } else P.sound('dart');

        if (g.turn.darts.length >= 3) return endTurn('darts');
        render();
    }

    function endTurn(note) {
        g.phase = 'takeout';
        g.note = note;
        render();
    }

    function next() {
        if (!g || g.phase !== 'takeout') return;
        if (board) board.clear();
        g.turn = { darts: [], sum: 0 };
        g.note = null;
        const n = g.players.length;
        if (g.mode === 'team') g.cur = (g.cur + 1) % n;
        else {
            let k = g.cur;
            for (let i = 0; i < n; i++) {
                k = (k + 1) % n;
                if (!g.players[k].done) break;
            }
            if (g.players[k].done) return finish('battle');
            g.cur = k;
        }
        g.phase = 'throw';
        undo = [];      // a new visit starts clean, darts already pulled
        P.sound('click');
        render();
    }

    function undoDart() {
        if (!undo.length || !g || g.phase === 'over') return;
        const snap = undo.pop();
        // the clocks keep running: keep the current times
        const team = g.time, times = g.players.map(p => p.time);
        g = snap.g;
        g.time = team;
        g.players.forEach((p, i) => { p.time = times[i]; });
        g.paused = false;
        if (board) board.set(snap.marks);
        render();
    }

    function togglePause() {
        if (!g || g.phase === 'over') return;
        g.paused = !g.paused;
        const b = $('pv-pause');
        if (b) b.textContent = g.paused ? 'Weiter' : 'Pause';
        render();
    }

    async function quit() {
        if (!g || g.phase === 'over') { renderSetup(); return; }
        const ok = window.showConfirm ? await showConfirm('Beenden', 'Den Einbruch abbrechen? Es wird nichts gespeichert.', '🔒') : confirm('Den Einbruch abbrechen?');
        if (!ok) return;
        g = null;
        renderSetup();
    }

    // ── CLOCK ──
    function startClock() {
        stopClock();
        last = performance.now();
        let lastSec = null;
        timer = setInterval(() => {
            const now = performance.now(), dt = now - last;
            last = now;
            if (!g || g.paused || g.phase === 'over') return;
            if (g.mode === 'team') g.time -= dt; else player().time -= dt;
            const t = timeNow();
            const sec = Math.ceil(t / 1000);
            if (t <= 10000 && sec !== lastSec && t > 0) P.sound('tick');
            lastSec = sec;
            if (t <= 0) {
                if (g.mode === 'team') { g.time = 0; return finish('busted'); }
                const p = player();
                p.time = 0; p.done = true; p.out = true;
                p.usedMs = g.minutes * 60000;
                P.sound('alarm');
                flash(`Zeit um für ${p.name}`, 'bad');
                if (g.phase === 'throw') endTurn('time'); else render();
                return;
            }
            const c = $('pv-clock');
            if (c) {
                c.textContent = P.clock(t);
                $('pv-clock-bar').style.width = (t / (g.minutes * 60000) * 100).toFixed(2) + '%';
                $('pv-clock-box').classList.toggle('is-low', t <= 30000);
                if (g.mode === 'battle') {
                    const li = $('pv-crew-list').children[g.cur];
                    const meta = li && li.querySelector('.pv-crew-meta');
                    if (meta) meta.innerHTML = `<b>${player().cracked}/5</b> ${P.clock(t)}`;
                }
            }
        }, 200);
    }
    function stopClock() { if (timer) clearInterval(timer); timer = null; }

    // ── END ──
    function ranking() {
        const total = g.minutes * 60000;
        return g.players.map(p => ({ p, used: p.usedMs != null ? p.usedMs : total - p.time }))
            .sort((a, b) => (b.p.cracked - a.p.cracked) || (a.used - b.used));
    }

    function finish(kind) {
        g.phase = 'over';
        stopClock();
        const total = g.minutes * 60000;
        const used = total - g.time;
        const over = $('pv-over');
        let html = '';
        if (kind === 'open') {
            g.result = { kind, small: 'Tresor geknackt', title: g.players.length === 1 ? 'Du bist drin!' : 'Ihr seid drin!', text: `Alle fünf Codes in ${P.clock(used)}, ${P.clock(g.time)} übrig.` };
            $('pv-vault').classList.add('is-open');
            const best = g.players.slice().sort((a, b) => b.hits - a.hits)[0];
            html = `<div class="pv-over-card is-win">
                <small>Tresor geknackt</small>
                <h2>Ihr seid drin!</h2>
                <p>${g.players.length === 1 ? 'Alle fünf Codes' : 'Die Crew hat alle fünf Codes'} in <b>${P.clock(used)}</b> geknackt, mit ${P.clock(g.time)} auf der Uhr.</p>
                ${g.players.length > 1 ? `<ul class="pv-over-list">${g.players.map(p => `<li>${avatar(p.avatar, p.name)}<strong>${esc(p.name)}</strong><span>${p.hits} ${p.hits === 1 ? 'Code' : 'Codes'}, ${p.darts} Darts</span>${p === best && p.hits ? '<b class="pv-star">Meisterknacker</b>' : ''}</li>`).join('')}</ul>` : ''}
                ${overButtons()}</div>`;
            P.sound('win');
        } else if (kind === 'busted') {
            g.result = { kind, small: 'Die Zeit ist um', title: 'Erwischt!', text: `${g.cracked} von 5 Codes geknackt.` };
            P.sound('alarm');
            html = `<div class="pv-over-card is-bust">
                <small>Die Zeit ist um</small>
                <h2>Erwischt!</h2>
                <p>Die Alarmanlage geht los. ${g.cracked} von 5 Codes waren geknackt.</p>
                <div class="pv-over-codes">${g.codes.map((c, i) => `<span class="${i < g.cracked ? 'is-open' : ''}">${c}</span>`).join('')}</div>
                ${overButtons()}</div>`;
            root.querySelector('.pv-game').classList.add('is-busted');
        } else {
            const list = ranking();
            const win = list[0];
            const someoneIn = win.p.cracked >= 5;
            g.result = {
                kind: someoneIn ? 'open' : 'busted', small: someoneIn ? 'Tresor geknackt' : 'Keiner ist reingekommen', title: `${win.p.name} gewinnt`,
                text: someoneIn ? `Alle fünf Codes in ${P.clock(win.used)}.` : `Mit ${win.p.cracked} ${win.p.cracked === 1 ? 'Code' : 'Codes'} am weitesten gekommen.`,
                ranking: list.map((r, i) => ({ name: `${i + 1}. ${r.p.name}`, text: `${r.p.cracked}/5${r.p.cracked >= 5 ? ', ' + P.clock(r.used) : ''}` }))
            };
            html = `<div class="pv-over-card ${someoneIn ? 'is-win' : 'is-bust'}">
                <small>${someoneIn ? 'Tresor geknackt' : 'Keiner ist reingekommen'}</small>
                <h2>${esc(win.p.name)} gewinnt</h2>
                <p>${someoneIn ? `Alle fünf Codes in ${P.clock(win.used)}.` : `Mit ${win.p.cracked} ${win.p.cracked === 1 ? 'Code' : 'Codes'} am weitesten gekommen.`}</p>
                <ol class="pv-over-list">${list.map((r, i) => `<li><b class="pv-rank">${i + 1}</b>${avatar(r.p.avatar, r.p.name)}<strong>${esc(r.p.name)}</strong><span>${r.p.cracked}/5 Codes, ${r.p.cracked >= 5 ? 'drin nach ' + P.clock(r.used) : 'Zeit um'}</span></li>`).join('')}</ol>
                ${overButtons()}</div>`;
        }
        over.innerHTML = html;
        over.hidden = false;
        over.classList.add(kind === 'busted' || (kind === 'battle' && !g.result.small.startsWith('Tresor')) ? 'is-busted' : 'is-open');
        setTimeout(() => over.classList.add('is-shown'), kind === 'open' ? 900 : 50);
        over.querySelector('[data-again]').addEventListener('click', () => start());
        over.querySelector('[data-setup]').addEventListener('click', () => renderSetup());
        render();
        store(kind);
    }
    const overButtons = () => `<div class="pv-over-btns"><button type="button" class="pv-go" data-again>Noch ein Tresor</button><button type="button" class="pv-ghost" data-setup>Crew und Stufe ändern</button><a class="pv-ghost" href="party.html">Zur Party-Übersicht</a></div>`;

    async function store(kind) {
        const total = g.minutes * 60000;
        const crew = g.players.map(p => p.name);
        let out;
        if (g.mode === 'team') {
            const won = kind === 'open';
            out = g.players.map(p => ({
                player_id: p.id, game: 'vault', mode: g.players.length === 1 ? 'solo' : 'team', level: g.level,
                score: g.cracked, time_ms: won ? Math.round(total - g.time) : null, won,
                meta: { minutes: g.minutes, crew, darts: p.darts, cracks: p.hits, busts: p.busts }
            }));
        } else {
            const list = ranking();
            out = list.map((r, i) => ({
                player_id: r.p.id, game: 'vault', mode: 'battle', level: g.level,
                score: r.p.cracked, time_ms: r.p.cracked >= 5 ? Math.round(r.used) : null, won: r.p.cracked >= 5,
                meta: { minutes: g.minutes, crew, darts: r.p.darts, busts: r.p.busts, rank: i + 1, first: i === 0 }
            }));
        }
        const ok = await P.save(out);
        if (ok) rows = null;
    }

    // ── KEYS ──
    document.addEventListener('keydown', e => {
        if (!g || e.target.closest('input, textarea')) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoDart(); return; }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if ((e.key === ' ' || e.key === 'Enter') && g.phase === 'takeout') { e.preventDefault(); next(); }
        else if ((e.key === '0' || e.key.toLowerCase() === 'm') && g.phase === 'throw') { e.preventDefault(); dart({ name: 'Miss', number: 0, multiplier: 0, points: 0 }); }
        else if (e.key.toLowerCase() === 'p' && g.phase !== 'over') { e.preventDefault(); togglePause(); }
    });

    // ── BOARD DISPLAY (anzeige.html via board-cast.js, drawn by party-display.js) ──
    function castState() {
        if (!g) return null;
        const p = player();
        const prog = Math.min(progress(), 5);
        const code = prog >= 5 ? null : g.codes[prog];
        const t = Math.round(timeNow() / 1000) * 1000;   // whole seconds: fewer messages, the display counts down itself
        return {
            title: 'PANZERKNACKER',
            party: {
                game: 'vault',
                mode: g.mode === 'team' ? (g.players.length === 1 ? 'Allein' : 'Gemeinsam') : 'Gegeneinander',
                level: LEVELS[g.level].label,
                codes: g.codes, prog, code,
                time: t, running: g.phase !== 'over' && !g.paused, paused: g.paused,
                player: { name: p.name },
                phase: g.phase, note: g.note,
                darts: g.turn.darts.map(d => ({ label: d.label, res: d.res, ...slotOf(d) })),
                sum: g.turn.sum, need: code == null ? 0 : code - g.turn.sum,
                players: g.players.map((pl, i) => ({ name: pl.name, cracked: pl.cracked, hits: pl.hits, time: Math.round(pl.time / 1000) * 1000, done: pl.done, out: pl.out, active: i === g.cur && g.phase !== 'over' })),
                result: g.phase === 'over' ? g.result : null
            }
        };
    }
    if (window.BoardCast) BoardCast.source(castState);
    window.FcVaultGame = { dart: d => dart(d), state: () => g };

    // for the board display and tests: the same entry points as the buttons
    window.FcVault = { dart: d => dart(d), next: () => next(), state: () => g };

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
