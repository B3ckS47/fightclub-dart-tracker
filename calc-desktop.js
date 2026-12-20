// ── RECHNEN, DESKTOP ──
// Its own setup and game view for training-calc.html from 1024px, in the
// style of the other trainings (shared ck-* styles).
// Setup: an example visit that explains the game, start score as cards,
// bot strength with presets and a plain description, your legs so far.
// Game: the bot's darts land on a board one by one, the three darts in large
// tiles, your sum in large type, the rest with a keypad on the right, and
// below every visit of this leg as a chip (right, wrong, time).
// Reads the page's state (visit, phase, inputStr, rest, st, ...) and calls
// its functions (pressKey, backspace, clearInput, submitAnswer,
// afterFeedback, quitGame, setStartScore, syncAvg, startGame).
(function () {
    'use strict';

    const mq = window.matchMedia('all');   // PC, tablet and phone alike (mobile.css adapts it below 1024px)
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const BOARD_MM = 170;   // outer edge of the double ring
    const PRESETS = [30, 45, 60, 75, 90];

    let built = false;
    let shown = 0;          // darts of the current visit already on screen
    let fresh = -1;         // the dart that just landed, the only tile that animates
    let log = [];           // visits of this leg: { sum, entered, ok, ms, bust, finished, text }
    // 'fields': each dart also as a tile (T20), 'board': read the hits off the board yourself
    let view = 'fields';
    try { if (localStorage.getItem('fc47_calc_view') === 'board') view = 'board'; } catch (e) {}

    function level(avg) {
        if (avg < 36) return 'Einsteiger: viele Singles und Daneben, die Summen bleiben klein.';
        if (avg < 56) return 'Vereinsspieler: gemischte Aufnahmen mit Triples, Singles und ab und zu einem Bust.';
        if (avg < 76) return 'Ligaspieler: viele Triples, die 100er kommen öfter und das Finish wird schneller ein Thema.';
        return 'Profi: fast nur T20 und T19, große Summen und saubere Finish-Wege aufs Double.';
    }

    // ── SETUP ──
    function buildSetup() {
        const setupCard = $('calc-setup-view');
        const box = document.createElement('div');
        box.className = 'ck-setup';
        box.innerHTML = `
            <section class="ck-block" aria-labelledby="cc-how-h">
                <h3 id="cc-how-h">Du bist der Schreiber</h3>
                <div class="cc-how">
                    <div class="cc-example" aria-label="Beispiel: T20, 5 und 20 ergeben 85">
                        <span class="cc-tile">T20</span><span class="cc-tile">5</span><span class="cc-tile">20</span>
                        <span class="cc-eq">=</span><span class="cc-tile cc-tile--sum">85</span>
                    </div>
                    <p>Der Bot wirft auf ein echtes Board, Dart für Dart. Du tippst die Summe der Aufnahme ein und drückst Enter. Überwirft er sich, zählt die Aufnahme 0.</p>
                </div>
            </section>
            <section class="ck-block" aria-labelledby="cc-view-h">
                <h3 id="cc-view-h">Was siehst du?</h3>
                <div class="ck-modes" id="cc-views">
                    <button type="button" data-view="fields"><strong>Felder und Scheibe</strong><span>Jeder Dart steht zusätzlich als Feld da, z. B. T20. Du rechnest nur die Summe.</span></button>
                    <button type="button" data-view="board"><strong>Nur die Scheibe</strong><span>Du liest die Treffer selbst von der Dartscheibe ab, wie am Board. Die Felder siehst du erst nach deiner Eingabe.</span></button>
                </div>
            </section>
            <section class="ck-block" aria-labelledby="cc-start-h">
                <h3 id="cc-start-h">Startpunkte</h3>
                <div class="ck-modes" id="cc-starts">
                    <button type="button" data-start="501"><strong>501</strong><span>Ein langes Leg mit vielen Aufnahmen zum Rechnen.</span></button>
                    <button type="button" data-start="301"><strong>301</strong><span>Kürzer, dafür früher im Finish mit mehr Busts.</span></button>
                </div>
            </section>
            <section class="ck-block" aria-labelledby="cc-bot-h">
                <div class="ck-range-head">
                    <h3 id="cc-bot-h">Wie gut wirft der Bot?</h3>
                    <div class="ck-presets" id="cc-presets"></div>
                </div>
                <div class="cc-strength">
                    <div class="cc-avg"><span>Ø</span><b id="cc-avg">45</b></div>
                    <div class="cc-slider">
                        <input type="range" id="cc-range" min="20" max="100" step="1" aria-labelledby="cc-bot-h">
                        <div class="cc-scale"><span>20</span><span>60</span><span>100</span></div>
                    </div>
                </div>
                <p class="ck-range-note" id="cc-level"></p>
            </section>
            <section class="ck-block" id="cc-hist-block" aria-labelledby="cc-hist-h" hidden>
                <h3 id="cc-hist-h">Deine Legs</h3>
                <div class="cc-hist-top" id="cc-hist-top"></div>
                <ul class="cc-legs" id="cc-legs"></ul>
            </section>
            <button type="button" class="ck-start" id="cc-go">Start</button>`;
        setupCard.insertBefore(box, setupCard.firstChild);

        $('cc-starts').addEventListener('click', e => {
            const b = e.target.closest('[data-start]');
            if (b) { setStartScore(Number(b.dataset.start)); renderSetup(); }
        });
        $('cc-views').addEventListener('click', e => {
            const b = e.target.closest('[data-view]');
            if (!b) return;
            view = b.dataset.view;
            try { localStorage.setItem('fc47_calc_view', view); } catch (err) {}
            renderSetup();
        });
        $('cc-presets').addEventListener('click', e => {
            const b = e.target.closest('[data-avg]');
            if (b) { syncAvg(b.dataset.avg); renderSetup(); }
        });
        $('cc-range').addEventListener('input', e => { syncAvg(e.target.value); renderSetup(); });
        $('cc-go').addEventListener('click', () => { log = []; startGame(); });
    }

    function renderSetup() {
        if (!built) return;
        $('cc-views').querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
        $('cc-starts').querySelectorAll('[data-start]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.start) === startScore)));
        const avg = parseInt($('bot-target-avg-input').value, 10) || 45;
        $('cc-avg').textContent = avg;
        $('cc-range').value = avg;
        $('cc-range').style.setProperty('--p', ((avg - 20) / 80 * 100).toFixed(1) + '%');
        $('cc-presets').innerHTML = PRESETS.map(v => `<button type="button" data-avg="${v}" aria-pressed="${v === avg}">Ø ${v}</button>`).join('');
        $('cc-level').textContent = level(avg);
        $('cc-go').textContent = `${startScore} starten`;
    }

    function renderHistory() {
        const rows = window.FcTrainingRows;
        if (!rows) return false;
        const legs = rows.filter(r => r.game === 'calc' && r.meta && r.meta.visits);
        if (!legs.length) return true;
        let visits = 0, correct = 0, ms = 0, streak = 0;
        legs.forEach(r => { visits += r.meta.visits; correct += r.meta.correct || 0; ms += (r.meta.avgMs || 0) * r.meta.visits; streak = Math.max(streak, r.meta.bestStreak || 0); });
        $('cc-hist-block').hidden = false;
        $('cc-hist-top').innerHTML = `
            <div><b>${Math.round(correct / visits * 100)} %</b><span>richtig, ${correct} von ${visits} Aufnahmen</span></div>
            <div><b>${(ms / visits / 1000).toFixed(1).replace('.', ',')} s</b><span>im Schnitt je Aufnahme</span></div>
            <div><b>${streak}</b><span>längste Serie ohne Fehler</span></div>`;
        const last = legs.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 5);
        $('cc-legs').innerHTML = last.map(r => {
            const m = r.meta;
            const d = new Date(r.created_at);
            return `<li><span>${isNaN(d) ? '' : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</span><span>${m.startScore || 501}, Bot Ø ${m.botAvg || '–'}</span>
                <span class="sd-bar"><i style="width:${Math.max(2, r.score)}%"></i></span><b>${r.score} %</b><span>${m.avgMs ? (m.avgMs / 1000).toFixed(1).replace('.', ',') + ' s' : ''}</span></li>`;
        }).join('');
        return true;
    }

    // ── GAME ──
    function buildPlay() {
        const card = $('calc-play-view');
        const box = document.createElement('div');
        box.className = 'ck-play';
        box.innerHTML = `
            <section class="ck-target cc-target" aria-label="Aktuelle Aufnahme">
                <figure class="cc-boardfig">
                    <div class="ck-board" data-liveboard data-liveboard-always data-nocap id="cc-board"></div>
                    <figcaption>Hier landen die Darts des Bots</figcaption>
                </figure>
                <div class="ck-center">
                    <div class="ck-who" id="cc-who"></div>
                    <div class="cc-darts" id="cc-darts"></div>
                    <div class="cc-sum" id="cc-sum" aria-live="polite"></div>
                    <div class="cc-msg" id="cc-msg" aria-live="polite"></div>
                </div>
                <div class="ck-actions">
                    <div class="cc-rest"><span>Rest</span><b id="cc-rest"></b><small id="cc-rest-sub"></small></div>
                    <div class="cc-pad" id="cc-pad">
                        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-k="${n}">${n}</button>`).join('')}
                        <button type="button" data-k="C" aria-label="Eingabe löschen">C</button>
                        <button type="button" data-k="0">0</button>
                        <button type="button" data-k="B" aria-label="Letzte Ziffer löschen">⌫</button>
                        <button type="button" data-k="E" class="cc-enter" id="cc-enter">Eingabe</button>
                    </div>
                    <p class="ck-keys">Tastatur: Zahlen tippen, <kbd>Enter</kbd> bestätigen, <kbd>⌫</kbd> korrigieren</p>
                    <button type="button" class="co-end" id="cc-end">Leg beenden und auswerten</button>
                </div>
            </section>
            <section class="ck-pl cc-session" aria-labelledby="cc-ses-h">
                <div class="ck-pl-head"><strong id="cc-ses-h">Dieses Leg</strong><span class="ck-pl-meta" id="cc-meta"></span></div>
                <div class="cc-log" id="cc-log"></div>
            </section>`;
        card.insertBefore(box, card.firstChild);
        // keep the focus off the pad, so Enter on the keyboard is not also a click
        $('cc-pad').addEventListener('mousedown', e => e.preventDefault());
        $('cc-pad').addEventListener('click', e => {
            const b = e.target.closest('[data-k]');
            if (!b) return;
            const k = b.dataset.k;
            if (k === 'C') clearInput();
            else if (k === 'B') backspace();
            else if (k === 'E') { phase === 'feedback' ? afterFeedback() : submitAnswer(); }
            else pressKey(k);
        });
        $('cc-end').addEventListener('click', () => quitGame());
        $('cc-msg').addEventListener('click', e => { if (e.target.closest('[data-next]')) afterFeedback(); });
    }

    const fmtS = ms => (ms / 1000).toFixed(1).replace('.', ',') + ' s';

    function renderPlay() {
        if (!built || !st || !visit) return;
        const n = visit.darts.length;
        const hide = view === 'board' && phase !== 'feedback';
        document.querySelector('.cc-target').classList.toggle('cc-target--board', view === 'board');
        $('cc-who').textContent = `Aufnahme ${visitNo}, der Bot wirft mit Ø ${botAvg}`;
        $('cc-darts').innerHTML = [0, 1, 2].map(i => {
            const d = visit.darts[i];
            if (i < shown && d && hide) {
                return `<div class="cc-dart cc-dart--hidden${i === fresh ? ' is-new' : ''}"><small>Dart ${i + 1}</small><b>Auf der Scheibe</b></div>`;
            }
            if (i < shown && d) {
                const h = d.hit, kind = h.mult === 3 ? 't' : h.mult === 2 ? 'd' : h.score === 0 ? 'miss' : 's';
                return `<div class="cc-dart cc-dart--${kind}${i === fresh ? ' is-new' : ''}"><small>Dart ${i + 1}</small><b>${esc(h.label)}</b></div>`;
            }
            const empty = phase !== 'throwing' && i >= n;
            return `<div class="cc-dart ${empty ? 'cc-dart--none' : 'cc-dart--wait'}"><small>Dart ${i + 1}</small><b>${empty ? '–' : ''}</b></div>`;
        }).join('');

        const sum = $('cc-sum'), msg = $('cc-msg');
        const lastLog = log[log.length - 1];
        sum.className = 'cc-sum';
        if (phase === 'feedback' && lastLog) {
            sum.classList.add(lastLog.ok ? 'is-ok' : 'is-bad');
            sum.innerHTML = lastLog.ok ? String(lastLog.sum) : `<s>${lastLog.entered}</s>${lastLog.sum}`;
            msg.className = 'cc-msg ' + (lastLog.ok ? 'is-ok' : 'is-bad');
            msg.innerHTML = lastLog.ok
                ? (lastLog.finished ? 'Richtig, Game Shot!' : lastLog.bust ? 'Richtig, Bust zählt 0' : 'Richtig')
                : `<span>Richtig wäre <b>${lastLog.sum}</b>. ${esc(lastLog.text)}</span><button type="button" class="cc-next" data-next>Weiter</button>`;
        } else {
            const typed = phase === 'input' && inputStr !== '';
            if (!typed) sum.classList.add('is-empty');
            sum.textContent = typed ? inputStr : '?';
            msg.className = 'cc-msg';
            msg.textContent = phase === 'throwing' ? 'Der Bot wirft …'
                : view === 'board' ? 'Lies die Treffer von der Scheibe ab: Wie viel hat der Bot geworfen?' : 'Wie viel hat der Bot geworfen?';
        }
        $('cc-pad').classList.toggle('is-off', phase !== 'input' && !(phase === 'feedback' && lastLog && !lastLog.ok));
        $('cc-pad').querySelectorAll('button').forEach(b => { b.disabled = phase === 'feedback' ? b.dataset.k !== 'E' || (lastLog && lastLog.ok) : phase !== 'input'; });
        $('cc-enter').textContent = phase === 'feedback' ? 'Weiter' : 'Eingabe';

        $('cc-rest').textContent = rest;
        $('cc-rest-sub').textContent = phase === 'feedback' && lastLog
            ? (lastLog.bust ? 'Bust, der Rest bleibt' : lastLog.finished ? 'Ausgemacht' : `${lastLog.sum} geworfen`)
            : st.visits ? `Bot bisher Ø ${(st.botScored / st.visits).toFixed(1).replace('.', ',')}` : `Start bei ${startScore}`;

        const rate = st.visits ? Math.round(st.correct / st.visits * 100) + ' %' : '–';
        const avgMs = st.times.length ? st.times.reduce((a, b) => a + b, 0) / st.times.length : 0;
        $('cc-meta').innerHTML = `<span><b>${rate}</b>richtig</span><span><b>${st.correct}</b>von ${st.visits}</span><span><b>${avgMs ? fmtS(avgMs) : '–'}</b>je Aufnahme</span><span><b>${st.streak}</b>Serie, beste ${st.bestStreak}</span>`;
        $('cc-log').innerHTML = log.length
            ? log.map((x, i) => `<span class="cc-chip ${x.ok ? 'is-ok' : 'is-bad'}" title="${esc(x.text)}"><small>${i + 1}</small><b>${x.bust ? 'Bust' : x.sum}</b>${x.ok ? '' : `<em>${x.entered}</em>`}<i>${fmtS(x.ms)}</i></span>`).join('')
            : '<span class="ck-range-note">Jede Aufnahme erscheint hier: grün richtig, rot falsch mit deiner Eingabe, dazu deine Zeit.</span>';
    }

    function wrap(name, before, after) {
        const orig = window[name];
        if (typeof orig !== 'function' || orig.__cc) return;
        const w = function () {
            let ctx;
            try { if (before) ctx = before.apply(this, arguments); } catch (e) {}
            const r = orig.apply(this, arguments);
            try { if (after) after(ctx); } catch (e) { console.error(e); }
            return r;
        };
        w.__cc = true;
        window[name] = w;
    }

    function apply() {
        document.documentElement.classList.toggle('fc-ck', mq.matches);
        if (mq.matches && !built) {
            built = true;
            buildSetup();
            buildPlay();
            if (window.FcLiveBoard) FcLiveBoard.refresh();
            let n = 0;
            const t = setInterval(() => { if (renderHistory() || ++n > 40) clearInterval(t); }, 250);
        }
        renderSetup();
        renderPlay();
    }

    function init() {
        if (!$('calc-setup-view')) return;
        wrap('nextVisit', null, () => {
            shown = 0;
            if (window.FcLiveBoard) FcLiveBoard.takeout();
            renderPlay();
        });
        wrap('revealDart', null, () => {
            shown = Math.min(3, shown + 1);
            fresh = shown - 1;
            const h = visit.darts[shown - 1].hit;
            if (window.FcLiveBoard && typeof h.x === 'number') {
                FcLiveBoard.dart({ x: h.x / BOARD_MM, y: h.y / BOARD_MM, number: h.num, multiplier: h.mult, name: h.label });
            }
            renderPlay();
            fresh = -1;
        });
        // the input becomes possible in a timer of nextVisit; setPadEnabled marks that moment
        wrap('setPadEnabled', null, renderPlay);
        wrap('renderInput', null, renderPlay);
        wrap('submitAnswer', () => ({ phase, entered: inputStr, restBefore: rest }), ctx => {
            if (!ctx || ctx.phase !== 'input' || phase !== 'feedback') return;
            const v = visit, thrown = v.darts.reduce((s, d) => s + d.hit.score, 0);
            const parts = v.darts.map(d => d.hit.score);
            const calc = parts.length === 1 ? String(parts[0]) : `${parts.join(' + ')} = ${thrown}`;
            const text = v.bust ? `Bust (${v.bustReason}): ${calc} bei Rest ${ctx.restBefore}, die Aufnahme zählt 0.`
                : v.finished ? `Game Shot: ${calc}.` : `${calc}.`;
            log.push({ sum: v.sum, entered: parseInt(ctx.entered, 10), ok: parseInt(ctx.entered, 10) === v.sum, ms: st.times[st.times.length - 1] || 0, bust: v.bust, finished: v.finished, text });
            renderPlay();
        });
        wrap('setStartScore', null, renderSetup);
        wrap('syncAvg', null, renderSetup);
        wrap('startGame', () => { log = []; shown = 0; if (window.FcLiveBoard) FcLiveBoard.clear(); }, null);
        mq.addEventListener('change', apply);
        apply();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
