// ── TRAINING PAGES, DESKTOP ──
// Shared desktop layout for the training pages (Around the Clock, Bob's 27,
// Checkout, JDC, Aim, Rechnen). Before the start: settings on the left, your
// own values and the club's best list on the right. While playing: the
// target in large type, the live dartboard (with Autodarts, live-board.js)
// on the left and the buttons on the right, players and figures below.
// The pages' own logic is untouched: this only places and styles their
// elements. Phones and tablets keep the existing layout.
(function () {
    'use strict';

    const mq = window.matchMedia('all');   // PC, tablet and phone alike (mobile.css adapts it below 1024px)
    const $ = id => document.getElementById(id);
    const PAGE = (location.pathname.split('/').pop() || '').replace('.html', '');
    const CONF = {
        'training-clock':    { key: 'clock',    prefix: 'clock' },
        'training-bobs27':   { key: 'bobs27',   prefix: 'bobs' },
        'training-checkout': { key: 'checkout', prefix: 'checkout' },
        'training-jdc':      { key: 'jdc',      prefix: 'jdc' },
        'training-aim':      { key: 'aim',      prefix: 'aim' },
        'training-calc':     { key: 'calc',     prefix: 'calc', play: 'calc-play-view', result: 'calc-result-view' }
    }[PAGE];
    if (!CONF) return;

    const setupEl = () => $(CONF.prefix + '-setup-view');
    const playEl = () => $(CONF.play || 'play-view');
    const resultEl = () => $(CONF.result || 'result-view');
    // inline style only: the desktop CSS itself hides views depending on these classes
    const shown = el => !!el && el.style.display !== 'none';

    let built = false;
    let side = null, board = null, lbHome = null;

    function build() {
        if (built) return;
        built = true;
        const wrap = document.querySelector('.app-wrapper');
        side = document.createElement('aside');
        side.className = 'tp-side';
        side.innerHTML = '<section class="tp-card tp-mine" id="tp-mine" aria-live="polite"><h3>Deine Werte</h3><p class="td-empty">Lädt …</p></section>';
        wrap.appendChild(side);

        // live dartboard in the target card (only visible with Autodarts)
        const card = document.querySelector('#play-view.training-target-card');
        if (card) {
            board = document.createElement('div');
            board.className = 'tp-board';
            board.setAttribute('data-liveboard', '');
            card.insertBefore(board, card.firstChild);
            if (window.FcLiveBoard) FcLiveBoard.refresh();
        }

        const mo = new MutationObserver(state);
        [setupEl(), playEl(), resultEl()].forEach(el => { if (el) mo.observe(el, { attributes: true, attributeFilter: ['style', 'class'] }); });
        loadMine();
    }

    // the club's best list moves into the right column on desktop
    function placeLeaderboard() {
        const lb = $(CONF.prefix + '-leaderboard-card');
        if (!lb) return;
        if (mq.matches) {
            if (!lbHome) { lbHome = document.createComment('leaderboard'); lb.parentNode.insertBefore(lbHome, lb); }
            if (lb.parentNode !== side) side.appendChild(lb);
        } else if (lbHome && lb.parentNode !== lbHome.parentNode) {
            lbHome.parentNode.insertBefore(lb, lbHome);
        }
    }

    // "Rückgängig" sits next to the page title on desktop, like in the game
    let undoHome = null;
    function placeUndo() {
        const btn = document.querySelector('#play-view .training-undo-btn, .training-undo-btn');
        const actions = document.querySelector('.fc-page-head-actions');
        if (!btn || !actions) return;
        if (mq.matches) {
            if (!undoHome) { undoHome = document.createComment('undo'); btn.parentNode.insertBefore(undoHome, btn); }
            if (btn.parentNode !== actions) actions.appendChild(btn);
        } else if (undoHome && btn.parentNode !== undoHome.parentNode) {
            undoHome.parentNode.insertBefore(btn, undoHome);
        }
    }

    function state() {
        const html = document.documentElement;
        html.classList.toggle('tp-setup', shown(setupEl()));
        html.classList.toggle('tp-playing', shown(playEl()));
        html.classList.toggle('tp-result', shown(resultEl()));
    }

    async function loadMine() {
        const box = $('tp-mine');
        const K = window.FcTraining;
        let user = null;
        try { user = JSON.parse(sessionStorage.getItem('fc47_user') || localStorage.getItem('fc47_user')); } catch (e) {}
        if (!K || !user || !user.player_id || typeof supa === 'undefined') { box.hidden = true; return; }
        const form = K.FORMS.find(f => f.key === CONF.key);
        const rows = await K.load(supa, user.player_id);
        window.FcTrainingRows = rows.filter(r => r.game === CONF.key);   // history for the round review (session-review.js)
        const s = K.of(form, rows);
        const { esc, de, avgOf } = K;
        if (!s.all.length) {
            box.innerHTML = `<h3>Deine Werte</h3><p class="td-empty">Noch keine Runde gespielt. Nach deiner ersten Runde stehen hier Bestwert, Schnitt und Verlauf.</p>`;
            return;
        }
        const last10 = s.vals.slice(-10);
        const pts = s.vals.slice(-20);
        let spark = '';
        if (pts.length > 1) {
            const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
            const xy = pts.map((v, i) => { let t = (v - min) / span; if (!form.higher) t = 1 - t; return `${(i / (pts.length - 1) * 300).toFixed(1)},${(60 - t * 52).toFixed(1)}`; });
            spark = `<svg class="tp-spark" viewBox="0 -4 300 68" preserveAspectRatio="none" role="img" aria-label="Verlauf der letzten ${pts.length} Runden"><polyline points="${xy.join(' ')}"></polyline></svg>`;
        }
        box.innerHTML = `
            <h3>Deine Werte</h3>
            <div class="tp-kpis">
                <div><strong>${s.best == null ? '–' : esc(form.fmt(s.best))}</strong><span>Bestwert</span></div>
                <div><strong>${last10.length ? esc(form.fmt(avgOf(last10))) : '–'}</strong><span>Schnitt letzte 10</span></div>
                <div><strong>${de(s.all.length)}</strong><span>${form.unit}, zuletzt ${K.since(s.last)}</span></div>
            </div>
            ${spark}
            <a class="td-more" href="training-stats.html#${CONF.key}">Alle Statistiken</a>`;
    }

    function apply() {
        document.documentElement.classList.toggle('fc-tp', mq.matches);
        if (mq.matches) build();
        if (built) { placeLeaderboard(); placeUndo(); state(); }
    }
    function init() {
        mq.addEventListener('change', apply);
        apply();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
