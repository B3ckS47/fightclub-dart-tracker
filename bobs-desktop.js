// ── BOB'S 27, DESKTOP ──
// Its own setup and game view for training-bobs27.html from 1024px, in the
// same style as Around the Clock (clock-desktop.js, shared ck-* styles).
// Setup: mode cards, opponent cards, the scoring rules with an example and
// a board with your hit rate per double so far. Game: the board with the
// current double lit up, the double and your score in large type, four
// buttons that show what 0 to 3 hits do to the score, and per player a track
// of all 20 doubles with the hits of each round and the score curve.
// Reads the page's state (players, activeIdx, bobsMode, ...) and calls its
// functions (recordRound, undoLast, setBobsMode, startBobsGame).
(function () {
    'use strict';

    const mq = window.matchMedia('all');   // PC, tablet and phone alike (mobile.css adapts it below 1024px)
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const ini = n => esc(String(n || '?').replace(/^[^A-Za-zÄÖÜäöü0-9]+/, '').slice(0, 2).toUpperCase() || '?');
    const avatar = (url, name) => `<span class="ck-av">${url ? `<img src="${esc(url)}" alt="" loading="lazy">` : ini(name)}</span>`;
    const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v);

    let built = false;

    // ── SETUP ──
    function buildSetup() {
        const view = $('bobs-setup-view');
        const box = document.createElement('div');
        box.className = 'ck-setup';
        box.innerHTML = `
            <section class="ck-block" aria-labelledby="bb-mode-h">
                <h3 id="bb-mode-h">Wie willst du spielen?</h3>
                <div class="ck-modes" id="bb-modes">
                    <button type="button" data-mode="solo"><strong>Allein</strong><span>20 Runden, D1 bis D20. Am Ende zählt dein Punktestand, auch unter null spielst du weiter.</span></button>
                    <button type="button" data-mode="vs"><strong>Gegeneinander</strong><span>Abwechselnd je eine Runde. Wer zuerst unter null fällt, verliert. Sonst gewinnt der höhere Punktestand.</span></button>
                </div>
            </section>
            <section class="ck-block" id="bb-opp-block" aria-labelledby="bb-opp-h" hidden>
                <h3 id="bb-opp-h">Gegner</h3>
                <div class="ck-opps" id="bb-opps"></div>
            </section>
            <section class="ck-block" aria-labelledby="bb-rule-h">
                <h3 id="bb-rule-h">So wird gezählt</h3>
                <div class="bb-rules">
                    <div>
                        <p class="bb-rule-text">Du startest mit 27 Punkten. Jede Runde gehören drei Darts einem Doppel, von D1 bis D20. Jeder Treffer bringt den Wert des Doppels, ohne Treffer wird er einmal abgezogen.</p>
                        <div class="bb-example" role="table" aria-label="Beispiel D16, Doppelwert 32">
                            <div role="row" class="bb-ex-head"><span role="columnheader">Beispiel D16</span><span role="columnheader">0 Treffer</span><span role="columnheader">1</span><span role="columnheader">2</span><span role="columnheader">3</span></div>
                            <div role="row"><span role="cell">Punkte</span><span role="cell" class="is-bad">−32</span><span role="cell">+32</span><span role="cell">+64</span><span role="cell">+96</span></div>
                        </div>
                        <p class="ck-range-note" id="bb-history"></p>
                    </div>
                    <figure class="bb-mini" id="bb-mini"></figure>
                </div>
            </section>
            <button type="button" class="ck-start" id="bb-start">Start</button>`;
        view.insertBefore(box, view.firstChild);

        $('bb-modes').addEventListener('click', e => {
            const b = e.target.closest('[data-mode]');
            if (b) { setBobsMode(b.dataset.mode); renderSetup(); }
        });
        $('bb-opps').addEventListener('click', e => {
            const b = e.target.closest('[data-opp]');
            if (!b) return;
            $('bobs-opponent-select').value = b.dataset.opp;
            renderSetup();
        });
        $('bb-start').addEventListener('click', () => startBobsGame());
        new MutationObserver(renderSetup).observe($('bobs-opponent-select'), { childList: true });
    }

    // your doubles so far, from the rows training-page-desktop.js loaded
    function renderHistory() {
        const K = window.FcTraining, rows = window.FcTrainingRows;
        if (!K || !rows) return false;
        const fig = $('bb-mini'), note = $('bb-history');
        const bobs = rows.filter(r => r.game === 'bobs27');
        const sc = K.scale(K.doubles(bobs, ['bobs27']), false);
        if (!sc) {
            fig.innerHTML = '';
            note.textContent = 'Nach deiner ersten Runde siehst du hier, welche Doppel bei dir sitzen.';
            return true;
        }
        fig.innerHTML = K.board(sc.cells, 'ring', K.pct(sc.overall * 100), 'Schnitt', 'Deine Trefferquote je Doppel in Bob\'s 27', 'bb-mini-board') +
            `<figcaption>Deine Doppel bisher</figcaption>`;
        const dn = k => k === 'Bull' ? 'Bull' : 'D' + k;
        const scores = bobs.map(r => r.score);
        const last = scores.slice(-10);
        let txt = `Am sichersten: <strong>${dn(sc.best)}</strong> (${K.pct(sc.raw[sc.best] * 100)}), am wackligsten: <strong>${dn(sc.worst)}</strong> (${K.pct(sc.raw[sc.worst] * 100)}). `;
        txt += `Dein Bestwert: <strong>${Math.max(...scores)}</strong>, Schnitt der letzten ${last.length}: <strong>${Math.round(last.reduce((a, b) => a + b, 0) / last.length)}</strong>.`;
        note.innerHTML = txt;
        return true;
    }

    function renderSetup() {
        if (!built) return;
        const mode = typeof bobsMode !== 'undefined' ? bobsMode : 'solo';
        $('bb-modes').querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
        $('bb-opp-block').hidden = mode !== 'vs';
        const members = (typeof allMembers !== 'undefined' ? allMembers : []).filter(m => !myPlayer || m.id !== myPlayer.id);
        const sel = $('bobs-opponent-select').value;
        $('bb-opps').innerHTML = members.length
            ? members.map(m => `<button type="button" class="ck-opp" data-opp="${esc(m.id)}" aria-pressed="${String(m.id) === sel}">${avatar(m.avatar_url, m.name)}<strong>${esc(m.name)}</strong></button>`).join('')
            : '<p class="ck-range-note">Mitglieder werden geladen …</p>';
        $('bb-start').textContent = mode === 'vs' ? 'Duell starten' : 'Start';
    }

    // ── GAME ──
    function buildPlay() {
        const card = $('play-view');
        const box = document.createElement('div');
        box.className = 'ck-play';
        box.innerHTML = `
            <section class="ck-target" aria-label="Aktuelle Runde">
                <div class="ck-board" data-liveboard data-liveboard-always data-ring="D" id="bb-board"></div>
                <div class="ck-center">
                    <div class="ck-who" id="bb-who"></div>
                    <div class="ck-num" id="bb-num" aria-live="polite"></div>
                    <div class="bb-score"><span>Punktestand</span><strong id="bb-score"></strong><em id="bb-dv"></em></div>
                    <div class="ck-next" id="bb-next"></div>
                </div>
                <div class="ck-actions">
                    <p class="bb-ask">Wie viele der drei Darts saßen?</p>
                    <div class="bb-hits" id="bb-hits"></div>
                    <p class="ck-keys">Tastatur: <kbd>0</kbd> bis <kbd>3</kbd> eintragen, <kbd>Strg</kbd>+<kbd>Z</kbd> zurück</p>
                </div>
            </section>
            <div class="ck-players" id="bb-players"></div>`;
        card.insertBefore(box, card.firstChild);
        $('bb-hits').addEventListener('click', e => {
            const b = e.target.closest('[data-hits]');
            if (b) recordRound(Number(b.dataset.hits));
        });
        document.addEventListener('keydown', e => {
            if (!mq.matches || $('play-view').style.display === 'none') return;
            if (e.target.closest('input, textarea, select')) return;
            if (/^[0-3]$/.test(e.key)) { e.preventDefault(); recordRound(Number(e.key)); }
            else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoLast(); }
        });
    }

    // score after each round, worked out from the hits of each round
    function curve(pl) {
        const pts = [27];
        let s = 27;
        for (let r = 1; r <= 20; r++) {
            if (pl.perRound[r] === undefined) break;
            const h = pl.perRound[r];
            s += h > 0 ? h * r * 2 : -r * 2;
            pts.push(s);
        }
        if (pts.length < 2) return '';
        const lo = Math.min(0, ...pts), hi = Math.max(...pts, 27), span = hi - lo || 1;
        const W = 220, H = 56;
        const x = i => (i / 20 * W).toFixed(1), y = v => (H - (v - lo) / span * H).toFixed(1);
        const zero = `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" class="bb-zero"></line>`;
        return `<svg class="bb-curve" viewBox="0 -3 ${W} ${H + 6}" role="img" aria-label="Punkteverlauf, aktuell ${pts[pts.length - 1]} Punkte">
                    ${zero}<polyline points="${pts.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"></polyline>
                    <circle cx="${x(pts.length - 1)}" cy="${y(pts[pts.length - 1])}" r="3.5"></circle></svg>`;
    }

    function renderPlay() {
        if (!built || typeof players === 'undefined' || !players.length) return;
        const p = players[activeIdx];
        const vs = players.length > 1;
        const round = Math.min(p.round, 20);
        const dv = round * 2;
        $('bb-num').textContent = `D${round}`;
        $('bb-who').textContent = vs ? `${p.name} ist dran, Runde ${round} von 20` : `Runde ${round} von 20`;
        $('bb-score').textContent = p.score;
        $('bb-score').classList.toggle('is-low', p.score - dv < 0);
        $('bb-dv').textContent = `Doppelwert ${dv}`;
        const next = [round + 1, round + 2, round + 3].filter(r => r <= 20).map(r => 'D' + r);
        $('bb-next').textContent = next.length ? `Danach ${next.join(', ')}` : 'Letzte Runde';
        $('bb-hits').innerHTML = [0, 1, 2, 3].map(h => {
            const delta = h > 0 ? h * dv : -dv;
            const after = p.score + delta;
            const danger = h === 0 && after < 0;
            return `<button type="button" data-hits="${h}" class="bb-hit bb-hit--${h}${danger ? ' is-danger' : ''}" aria-label="${h} ${h === 1 ? 'Treffer' : 'Treffer'}, ${signed(delta)} Punkte, danach ${after}">
                        <strong>${h}</strong><span>${signed(delta)}</span><small>${danger ? (vs ? 'verloren' : 'unter null') : `danach ${after}`}</small></button>`;
        }).join('');
        $('bb-board').dataset.target = String(round);
        if (window.FcLiveBoard) FcLiveBoard.refresh();

        $('bb-players').innerHTML = players.map((pl, i) => {
            const active = i === activeIdx && !pl.finished && !pl.busted;
            const rounds = Object.keys(pl.perRound).length;
            const hits = Object.values(pl.perRound).reduce((a, h) => a + h, 0);
            const rate = rounds ? Math.round(hits / (rounds * 3) * 100) : 0;
            const steps = Array.from({ length: 20 }, (_, k) => {
                const r = k + 1, h = pl.perRound[r];
                const cur = active && r === pl.round;
                const done = h !== undefined;
                const dots = done ? `<i>${[0, 1, 2].map(d => `<b class="${d < h ? 'on' : ''}"></b>`).join('')}</i>` : '';
                return `<span class="ck-step bb-step${done ? ' bb-h' + h : ''}${cur ? ' is-cur' : ''}${pl.busted && r === pl.round ? ' is-bust' : ''}" title="D${r}${done ? `: ${h} von 3` : ''}">D${r}${dots}</span>`;
            }).join('');
            const badge = pl.busted ? '<span class="ck-badge bb-badge--bust">Unter null</span>'
                : pl.finished ? '<span class="ck-badge">Durch</span>'
                : active && vs ? '<span class="ck-badge ck-badge--up">Am Wurf</span>' : '';
            return `
                <section class="ck-pl${active ? ' is-active' : ''}" aria-label="${esc(pl.name)}">
                    <div class="ck-pl-head">
                        ${avatar(pl.avatarUrl, pl.name)}<strong>${esc(pl.name)}</strong>${badge}
                        <span class="ck-pl-meta"><b>${pl.score}</b> Punkte<b>${rate} %</b> Treffer<b>${rounds}</b> von 20</span>
                    </div>
                    <div class="bb-row">
                        <div class="ck-track bb-track">${steps}</div>
                        ${curve(pl)}
                    </div>
                </section>`;
        }).join('');
    }

    function wrap(name, after) {
        const orig = window[name];
        if (typeof orig !== 'function' || orig.__bb) return;
        const w = function () { const r = orig.apply(this, arguments); try { after(); } catch (e) { console.error(e); } return r; };
        w.__bb = true;
        window[name] = w;
    }

    function apply() {
        // shares the Around the Clock layout rules (fc-ck)
        document.documentElement.classList.toggle('fc-ck', mq.matches);
        if (mq.matches && !built) {
            built = true;
            buildSetup();
            buildPlay();
            // the history arrives a moment later from training-page-desktop.js
            let n = 0;
            const t = setInterval(() => { if (renderHistory() || ++n > 40) clearInterval(t); }, 250);
        }
        renderSetup();
        renderPlay();
    }

    function init() {
        if (!$('bobs-setup-view')) return;
        wrap('updateDisplay', renderPlay);
        wrap('setBobsMode', renderSetup);
        mq.addEventListener('change', apply);
        apply();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
