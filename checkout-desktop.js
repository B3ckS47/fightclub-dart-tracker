// ── CHECKOUT TRAINING, DESKTOP ──
// Its own setup and game view for training-checkout.html from 1024px, in
// the style of Around the Clock and Bob's 27 (shared ck-* styles).
// Setup: random or ladder as cards, the range on a bar from 2 to 170 with
// quick choices, darts per attempt as buttons and your doubles so far.
// Game: the board with the checkout path lit up, the rest in large type with
// the path as chips, big buttons, and this session's attempts and doubles.
// Reads the page's state (currentTarget, attempts, hits, perDoubleTally,
// checkoutMode, ...) and calls its functions (recordAttempt, undoLast,
// finishSession, setCheckoutMode, startSession).
(function () {
    'use strict';

    const mq = window.matchMedia('all');   // PC, tablet and phone alike (mobile.css adapts it below 1024px)
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const PRESETS = [['2', '40', 'Ein Dart'], ['41', '100', 'Zwei Darts'], ['101', '170', 'Drei Darts'], ['2', '170', 'Alles']];

    let built = false;
    let log = [];        // attempts of this session: { target, success }

    // T20 → T20, Bull → D25, 25 → S25, 18 → S18
    const seg = t => t === 'Bull' ? 'D25' : /^\d+$/.test(t) ? 'S' + t : t;
    const pathOf = n => (typeof checkouts !== 'undefined' && checkouts[n] ? checkouts[n].trim().split(/\s+/) : []);

    // ── SETUP ──
    function buildSetup() {
        const view = $('checkout-setup-view');
        const box = document.createElement('div');
        box.className = 'ck-setup';
        box.innerHTML = `
            <section class="ck-block" aria-labelledby="co-mode-h">
                <h3 id="co-mode-h">Wie willst du trainieren?</h3>
                <div class="ck-modes" id="co-modes">
                    <button type="button" data-mode="random"><strong>Zufällig</strong><span>Jeder Versuch eine neue Zahl aus deinem Bereich. Wie im Spiel, wo der Rest nie vorher feststeht.</span></button>
                    <button type="button" data-mode="ladder"><strong>Leiter</strong><span>Von unten nach oben. Geschafft heißt nächste Zahl, daneben heißt dieselbe noch einmal. Oben angekommen ist die Runde vorbei.</span></button>
                </div>
            </section>
            <section class="ck-block" aria-labelledby="co-range-h">
                <div class="ck-range-head">
                    <h3 id="co-range-h">Bereich</h3>
                    <div class="ck-presets" id="co-presets" role="group" aria-label="Schnellauswahl">
                        ${PRESETS.map(([f, t, l]) => `<button type="button" data-from="${f}" data-to="${t}">${f} bis ${t}<span>${l}</span></button>`).join('')}
                    </div>
                </div>
                <div class="co-bar" id="co-bar" aria-hidden="true"></div>
                <div class="co-fromto">
                    <label>Von <select id="co-from" class="select-field"></select></label>
                    <label>Bis <select id="co-to" class="select-field"></select></label>
                    <p class="ck-range-note" id="co-note"></p>
                </div>
            </section>
            <section class="ck-block" aria-labelledby="co-darts-h">
                <div class="ck-range-head">
                    <h3 id="co-darts-h">Pfeile je Versuch</h3>
                    <p class="ck-range-note co-darts-note" id="co-darts-note"></p>
                </div>
                <div class="gd-seg co-darts" id="co-darts" role="group" aria-labelledby="co-darts-h"></div>
            </section>
            <section class="ck-block" id="co-hist-block" aria-labelledby="co-hist-h" hidden>
                <h3 id="co-hist-h">Deine Doppel beim Auschecken</h3>
                <div class="bb-rules"><p class="ck-range-note" id="co-hist"></p><figure class="bb-mini" id="co-mini"></figure></div>
            </section>
            <button type="button" class="ck-start" id="co-start">Start</button>`;
        view.insertBefore(box, view.firstChild);

        // copies of the page's selects, so they can sit side by side
        const from = $('checkout-from-select'), to = $('checkout-to-select');
        $('co-from').innerHTML = from.innerHTML; $('co-to').innerHTML = to.innerHTML;
        $('co-from').addEventListener('change', e => { from.value = e.target.value; renderSetup(); });
        $('co-to').addEventListener('change', e => { to.value = e.target.value; renderSetup(); });

        $('co-modes').addEventListener('click', e => {
            const b = e.target.closest('[data-mode]');
            if (b) { setCheckoutMode(b.dataset.mode); renderSetup(); }
        });
        $('co-presets').addEventListener('click', e => {
            const b = e.target.closest('[data-from]');
            if (!b) return;
            from.value = b.dataset.from; to.value = b.dataset.to;
            renderSetup();
        });
        $('co-darts').addEventListener('click', e => {
            const b = e.target.closest('[data-darts]');
            if (!b) return;
            $('checkout-darts-select').value = b.dataset.darts;
            renderSetup();
        });
        $('co-start').addEventListener('click', () => { log = []; startSession(); });
    }

    function renderSetup() {
        if (!built) return;
        const mode = typeof checkoutMode !== 'undefined' ? checkoutMode : 'random';
        $('co-modes').querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
        const f = parseInt($('checkout-from-select').value, 10), t = parseInt($('checkout-to-select').value, 10);
        $('co-from').value = String(f); $('co-to').value = String(t);
        $('co-presets').querySelectorAll('[data-from]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.from === f && +b.dataset.to === t)));
        const all = typeof ALL_NUMBERS !== 'undefined' ? ALL_NUMBERS : [];
        const n = all.filter(x => x >= f && x <= t).length;
        // bar 2–170 with the three zones and the chosen part
        const pos = v => ((v - 2) / 168 * 100).toFixed(2);
        $('co-bar').innerHTML = `
            <span class="co-zone" style="left:0;width:${pos(40)}%">Ein Dart</span>
            <span class="co-zone" style="left:${pos(41)}%;width:${(+pos(100) - +pos(41)).toFixed(2)}%">Zwei Darts</span>
            <span class="co-zone" style="left:${pos(101)}%;width:${(100 - +pos(101)).toFixed(2)}%">Drei Darts</span>
            ${f <= t ? `<span class="co-sel" style="left:${pos(f)}%;width:${Math.max(0.8, +pos(t) - +pos(f)).toFixed(2)}%"></span>` : ''}
            <span class="co-tick" style="left:0">2</span><span class="co-tick" style="left:${pos(40)}%">40</span><span class="co-tick" style="left:${pos(100)}%">100</span><span class="co-tick" style="left:100%">170</span>`;
        $('co-note').textContent = f > t ? '„Von“ ist größer als „Bis“. Bitte den Bereich anpassen.'
            : `${n} Checkouts von ${f} bis ${t}${mode === 'ladder' ? `, die Leiter hat ${n} Stufen` : ''}.`;
        $('co-note').classList.toggle('is-bad', f > t);
        $('co-start').disabled = f > t;
        const d = $('checkout-darts-select').value;
        $('co-darts').innerHTML = Array.from({ length: 9 }, (_, i) => String(i + 1)).map(v => `<button type="button" data-darts="${v}" aria-pressed="${v === d}">${v}</button>`).join('');
        $('co-darts-note').textContent = d === '3' ? 'Eine Aufnahme wie im Spiel' : +d > 3 ? `${Math.ceil(+d / 3)} Aufnahmen je Versuch` : 'Weniger Pfeile als eine Aufnahme';
    }

    function renderHistory() {
        const K = window.FcTraining, rows = window.FcTrainingRows;
        if (!K || !rows) return false;
        const sc = K.scale(K.doubles(rows.filter(r => r.game === 'checkout'), ['checkout']), false);
        if (!sc) return true;
        const dn = k => k === 'Bull' ? 'Bull' : 'D' + k;
        $('co-hist-block').hidden = false;
        $('co-mini').innerHTML = K.board(sc.cells, 'ring', K.pct(sc.overall * 100), 'Schnitt', 'Deine Trefferquote je Doppel beim Auschecken', 'bb-mini-board') + '<figcaption>Trefferquote je Doppel</figcaption>';
        const top = sc.sorted.filter(k => sc.n[k] >= 3).slice(0, 3), low = sc.sorted.filter(k => sc.n[k] >= 3).slice(-3).reverse();
        $('co-hist').innerHTML = `Auf welchem Doppel ein Checkout endet, hängt von der Zahl ab. Bisher sitzen bei dir am besten <strong>${top.map(dn).join(', ') || '–'}</strong>, am wenigsten <strong>${low.map(dn).join(', ') || '–'}</strong>.`;
        return true;
    }

    // ── GAME ──
    function buildPlay() {
        const card = $('play-view');
        const box = document.createElement('div');
        box.className = 'ck-play';
        box.innerHTML = `
            <section class="ck-target" aria-label="Aktueller Checkout">
                <div class="ck-board" data-liveboard data-liveboard-always id="co-board"></div>
                <div class="ck-center">
                    <div class="ck-who" id="co-who"></div>
                    <div class="ck-num" id="co-num" aria-live="polite"></div>
                    <div class="co-path" id="co-path"></div>
                    <div class="ck-pace" id="co-status" aria-live="polite"></div>
                </div>
                <div class="ck-actions">
                    <button type="button" class="ck-hit" id="co-yes">Geschafft</button>
                    <button type="button" class="ck-miss" id="co-no">Nicht geschafft</button>
                    <p class="ck-keys">Tastatur: <kbd>Leertaste</kbd> geschafft, <kbd>X</kbd> nicht geschafft, <kbd>Strg</kbd>+<kbd>Z</kbd> zurück</p>
                    <button type="button" class="co-end" id="co-end">Runde beenden und auswerten</button>
                </div>
            </section>
            <section class="ck-pl co-session" aria-labelledby="co-ses-h">
                <div class="ck-pl-head"><strong id="co-ses-h">Diese Runde</strong><span class="ck-pl-meta" id="co-meta"></span></div>
                <div class="co-ladder" id="co-ladder"></div>
                <div class="co-log" id="co-log"></div>
                <div class="co-dbls" id="co-dbls"></div>
            </section>`;
        card.insertBefore(box, card.firstChild);
        $('co-yes').addEventListener('click', () => recordAttempt(true));
        $('co-no').addEventListener('click', () => recordAttempt(false));
        $('co-end').addEventListener('click', () => finishSession());
        document.addEventListener('keydown', e => {
            if (!mq.matches || $('play-view').style.display === 'none') return;
            if (e.target.closest('input, textarea, select')) return;
            if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); recordAttempt(true); }
            else if (e.key === 'x' || e.key === 'X') { e.preventDefault(); recordAttempt(false); }
            else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoLast(); }
        });
        // what Autodarts says about the visit (rest, bust, pull the darts)
        new MutationObserver(() => {
            const line = $('ad-visit-line');
            $('co-status').textContent = line && line.style.display !== 'none' ? line.textContent : '';
        }).observe(card, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style'] });
    }

    function renderPlay() {
        if (!built || typeof currentTarget === 'undefined' || currentTarget == null) return;
        const path = pathOf(currentTarget);
        $('co-num').textContent = currentTarget;
        $('co-path').innerHTML = path.length
            ? path.map((t, i) => `<span class="gd-chip co-chip${i === path.length - 1 ? ' is-finish' : ''}">${esc(t)}</span>`).join('') + `<span class="co-darts-info">${dartsPerAttempt} ${dartsPerAttempt === 1 ? 'Pfeil' : 'Pfeile'} je Versuch</span>`
            : '';
        $('co-who').textContent = checkoutMode === 'ladder'
            ? `Stufe ${ladderIdx + 1} von ${sessionNumbers.length}`
            : `Versuch ${attempts + 1}`;
        $('co-board').dataset.exact = path.map(seg).join(',');
        if (window.FcLiveBoard) FcLiveBoard.refresh();

        const rate = attempts ? Math.round(hits / attempts * 100) : 0;
        $('co-meta').innerHTML = `<b>${attempts}</b> Versuche<b>${hits}</b> geschafft<b>${rate} %</b> Quote`;
        $('co-ladder').hidden = checkoutMode !== 'ladder';
        if (checkoutMode === 'ladder') {
            const pct = sessionNumbers.length > 1 ? ladderIdx / (sessionNumbers.length - 1) * 100 : 0;
            const next = sessionNumbers.slice(ladderIdx + 1, ladderIdx + 6);
            $('co-ladder').innerHTML = `<div class="co-lbar"><i style="width:${pct.toFixed(1)}%"></i></div>
                <span>${sessionNumbers[0]}</span><span class="co-lnext">${next.length ? 'Danach ' + next.join(', ') : 'Letzte Stufe'}</span><span>${sessionNumbers[sessionNumbers.length - 1]}</span>`;
        }
        $('co-log').innerHTML = log.length
            ? log.map(a => `<span class="co-try ${a.success ? 'is-yes' : 'is-no'}" title="${a.target}: ${a.success ? 'geschafft' : 'nicht geschafft'}">${a.target}</span>`).join('')
            : '<span class="ck-range-note">Deine Versuche erscheinen hier, grün geschafft, rot daneben.</span>';
        const d = Object.entries(perDoubleTally || {}).sort((a, b) => b[1].attempts - a[1].attempts);
        $('co-dbls').innerHTML = d.length
            ? '<span class="co-dbl-l">Doppel heute</span>' + d.map(([k, v]) => `<span class="co-dbl"><b>${k === 'Bull' ? 'Bull' : 'D' + k}</b> ${v.hits}/${v.attempts}</span>`).join('')
            : '';
    }

    function wrap(name, before, after) {
        const orig = window[name];
        if (typeof orig !== 'function' || orig.__co) return;
        const w = function () {
            try { if (before) before.apply(this, arguments); } catch (e) {}
            const r = orig.apply(this, arguments);
            try { after(); } catch (e) { console.error(e); }
            return r;
        };
        w.__co = true;
        window[name] = w;
    }

    function apply() {
        document.documentElement.classList.toggle('fc-ck', mq.matches);
        if (mq.matches && !built) {
            built = true;
            buildSetup();
            buildPlay();
            let n = 0;
            const t = setInterval(() => { if (renderHistory() || ++n > 40) clearInterval(t); }, 250);
        }
        renderSetup();
        renderPlay();
    }

    function init() {
        if (!$('checkout-setup-view')) return;
        // remember each attempt for the session strip; undo takes it back
        wrap('recordAttempt', s => log.push({ target: currentTarget, success: !!s }), renderPlay);
        wrap('undoLast', () => { if (undoStack.length) log.pop(); }, renderPlay);
        wrap('renderTarget', null, renderPlay);
        wrap('setCheckoutMode', null, renderSetup);
        mq.addEventListener('change', apply);
        apply();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
