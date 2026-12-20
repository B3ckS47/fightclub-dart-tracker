// ── AIM TRAINING, DESKTOP ──
// Its own setup and game view for training-aim.html from 1024px, in the
// style of the other trainings (shared ck-* styles).
// Setup: mode and opponent cards, rounds as buttons, the number pool as two
// cards with a board showing which fields can come up, and your hit rate per
// type so far. Game: the board with the exact target field lit up, the
// target in large type with the three targets of the round, big buttons,
// and per player the hit rate per type and every round as a row of targets.
// Reads the page's state (players, currentRoundTargets, roundNum, ...) and
// calls its functions (recordAimThrow, undoLast, finishAimGame, setAimMode,
// setAimPool, startAimGame).
(function () {
    'use strict';

    const mq = window.matchMedia('all');   // PC, tablet and phone alike (mobile.css adapts it below 1024px)
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const ini = n => esc(String(n || '?').replace(/^[^A-Za-zÄÖÜäöü0-9]+/, '').slice(0, 2).toUpperCase() || '?');
    const avatar = (url, name) => `<span class="ck-av">${url ? `<img src="${esc(url)}" alt="" loading="lazy">` : ini(name)}</span>`;
    const SHORT = { single: 'S', double: 'D', triple: 'T' };
    const WORD = { single: 'Single', double: 'Double', triple: 'Triple', bull: 'Bull' };
    const short = t => t.type === 'bull' ? 'Bull' : SHORT[t.type] + t.number;
    const fields = t => t.type === 'bull' ? ['S25', 'D25'] : [SHORT[t.type] + t.number];
    const ROUNDS = [['5', '5'], ['10', '10'], ['15', '15'], ['20', '20'], ['endless', 'Endlos']];

    let built = false;
    let log = [];      // every dart: { pi, round, label, hit }

    // ── SETUP ──
    function buildSetup() {
        const view = $('aim-setup-view');
        const box = document.createElement('div');
        box.className = 'ck-setup';
        box.innerHTML = `
            <section class="ck-block" aria-labelledby="am-mode-h">
                <h3 id="am-mode-h">Wie willst du spielen?</h3>
                <div class="ck-modes" id="am-modes">
                    <button type="button" data-mode="solo"><strong>Allein</strong><span>Jede Runde drei zufällige Ziele, ein Dart je Ziel. Deine Trefferquote zählt.</span></button>
                    <button type="button" data-mode="vs"><strong>Gegeneinander</strong><span>Beide werfen in jeder Runde auf dieselben drei Ziele. Die höhere Quote gewinnt.</span></button>
                </div>
            </section>
            <section class="ck-block" id="am-opp-block" aria-labelledby="am-opp-h" hidden>
                <h3 id="am-opp-h">Gegner</h3>
                <div class="ck-opps" id="am-opps"></div>
            </section>
            <section class="ck-block" aria-labelledby="am-rounds-h">
                <div class="ck-range-head"><h3 id="am-rounds-h">Runden</h3><p class="ck-range-note co-darts-note" id="am-rounds-note"></p></div>
                <div class="gd-seg co-darts" id="am-rounds" role="group" aria-labelledby="am-rounds-h"></div>
            </section>
            <section class="ck-block" aria-labelledby="am-pool-h">
                <h3 id="am-pool-h">Welche Ziele?</h3>
                <div class="bb-rules">
                    <div class="ck-modes am-pools" id="am-pools">
                        <button type="button" data-clever="0"><strong>Alle Felder</strong><span>Single, Double und Triple von 1 bis 20 und Bull.</span></button>
                        <button type="button" data-clever="1"><strong>Clever</strong><span>Ohne Triple 1 bis 6. Die wirft im Spiel niemand mit Absicht.</span></button>
                    </div>
                    <figure class="bb-mini"><div class="ck-mini am-pool-board" data-liveboard data-liveboard-always data-nocap id="am-pool-board"></div><figcaption id="am-pool-cap"></figcaption></figure>
                </div>
            </section>
            <section class="ck-block" id="am-hist-block" aria-labelledby="am-hist-h" hidden>
                <h3 id="am-hist-h">Deine Quote je Wurfart</h3>
                <ul class="sd-bars sd-bars--wide" id="am-hist"></ul>
                <p class="ck-range-note" id="am-hist-note"></p>
            </section>
            <button type="button" class="ck-start" id="am-start">Start</button>`;
        view.insertBefore(box, view.firstChild);

        $('am-modes').addEventListener('click', e => {
            const b = e.target.closest('[data-mode]');
            if (!b) return;
            setAimMode(b.dataset.mode);
            if (b.dataset.mode === 'vs' && $('aim-rounds-select').value === 'endless') $('aim-rounds-select').value = '10';
            renderSetup();
        });
        $('am-opps').addEventListener('click', e => {
            const b = e.target.closest('[data-opp]');
            if (!b) return;
            $('aim-opponent-select').value = b.dataset.opp;
            renderSetup();
        });
        $('am-rounds').addEventListener('click', e => {
            const b = e.target.closest('[data-rounds]');
            if (!b || b.disabled) return;
            $('aim-rounds-select').value = b.dataset.rounds;
            renderSetup();
        });
        $('am-pools').addEventListener('click', e => {
            const b = e.target.closest('[data-clever]');
            if (b) { setAimPool(b.dataset.clever === '1'); renderSetup(); }
        });
        $('am-start').addEventListener('click', () => { log = []; startAimGame(); });
        new MutationObserver(renderSetup).observe($('aim-opponent-select'), { childList: true });
    }

    function renderSetup() {
        if (!built) return;
        const mode = typeof aimMode !== 'undefined' ? aimMode : 'solo';
        const clever = typeof cleverMode !== 'undefined' && cleverMode;
        $('am-modes').querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
        $('am-opp-block').hidden = mode !== 'vs';
        const members = (typeof allMembers !== 'undefined' ? allMembers : []).filter(m => !myPlayer || m.id !== myPlayer.id);
        const sel = $('aim-opponent-select').value;
        $('am-opps').innerHTML = members.length
            ? members.map(m => `<button type="button" class="ck-opp" data-opp="${esc(m.id)}" aria-pressed="${String(m.id) === sel}">${avatar(m.avatar_url, m.name)}<strong>${esc(m.name)}</strong></button>`).join('')
            : '<p class="ck-range-note">Mitglieder werden geladen …</p>';
        const r = $('aim-rounds-select').value;
        $('am-rounds').innerHTML = ROUNDS.map(([v, l]) => {
            const off = v === 'endless' && mode === 'vs';
            return `<button type="button" data-rounds="${v}" aria-pressed="${v === r}"${off ? ' disabled title="Endlos geht nur allein"' : ''}>${l}</button>`;
        }).join('');
        $('am-rounds-note').textContent = r === 'endless' ? 'Du beendest, wann du willst' : `${Number(r) * 3} Darts`;
        $('am-pools').querySelectorAll('[data-clever]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.clever === '1') === clever)));
        const pool = typeof buildTargetPool === 'function' ? buildTargetPool(clever) : [];
        const all = buildTargetPool(false);
        const left = all.filter(t => !pool.some(x => x.type === t.type && x.number === t.number));
        $('am-pool-board').dataset.off = left.flatMap(fields).join(',');
        $('am-pool-cap').textContent = left.length
            ? `${pool.length} Ziele, Triple 1 bis 6 fallen weg`
            : `Alle ${pool.length} Ziele sind möglich`;
        if (window.FcLiveBoard) FcLiveBoard.refresh();
        $('am-start').textContent = mode === 'vs' ? 'Duell starten' : 'Start';
    }

    function renderHistory() {
        const rows = window.FcTrainingRows;
        if (!rows) return false;
        const acc = { single: [0, 0], double: [0, 0], triple: [0, 0], bull: [0, 0] };
        const num = {};
        rows.filter(r => r.game === 'aim').forEach(r => {
            const m = r.meta || {};
            Object.entries(m.perType || {}).forEach(([k, d]) => { if (acc[k] && d) { acc[k][0] += d.hits; acc[k][1] += d.attempts; } });
            Object.entries(m.perNumber || {}).forEach(([k, d]) => { if (!d) return; num[k] = num[k] || [0, 0]; num[k][0] += d.hits; num[k][1] += d.attempts; });
        });
        const items = Object.entries(acc).filter(([, v]) => v[1] > 0);
        if (!items.length) return true;
        $('am-hist-block').hidden = false;
        $('am-hist').innerHTML = items.map(([k, v]) => {
            const p = v[0] / v[1] * 100;
            return `<li><span class="sd-bl">${WORD[k]}</span><span class="sd-bar"><i style="width:${Math.max(2, p).toFixed(1)}%"></i></span><span class="sd-bv">${Math.round(p)} %</span><span class="sd-bn">${v[1]} Würfe</span></li>`;
        }).join('');
        const nums = Object.entries(num).filter(([, v]) => v[1] >= 4).sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1]);
        if (nums.length >= 4) {
            const lbl = k => /^(25|bull)$/i.test(k) ? 'Bull' : k;
            $('am-hist-note').innerHTML = `Am sichersten auf <strong>${nums.slice(0, 3).map(x => lbl(x[0])).join(', ')}</strong>, am wenigsten auf <strong>${nums.slice(-3).reverse().map(x => lbl(x[0])).join(', ')}</strong>.`;
        }
        return true;
    }

    // ── GAME ──
    function buildPlay() {
        const card = $('play-view');
        const box = document.createElement('div');
        box.className = 'ck-play';
        box.innerHTML = `
            <section class="ck-target" aria-label="Aktuelles Ziel">
                <div class="ck-board" data-liveboard data-liveboard-always id="am-board"></div>
                <div class="ck-center">
                    <div class="ck-who" id="am-who"></div>
                    <div class="ck-num" id="am-num" aria-live="polite"></div>
                    <div class="ck-next" id="am-word"></div>
                    <div class="jd-darts" id="am-round"></div>
                </div>
                <div class="ck-actions">
                    <button type="button" class="ck-hit" id="am-yes">Getroffen</button>
                    <button type="button" class="ck-miss" id="am-no">Verfehlt</button>
                    <p class="ck-keys">Tastatur: <kbd>Leertaste</kbd> getroffen, <kbd>X</kbd> verfehlt, <kbd>Strg</kbd>+<kbd>Z</kbd> zurück</p>
                    <button type="button" class="co-end" id="am-end">Training beenden und auswerten</button>
                </div>
            </section>
            <div class="ck-players" id="am-players"></div>`;
        card.insertBefore(box, card.firstChild);
        $('am-yes').addEventListener('click', () => recordAimThrow(true));
        $('am-no').addEventListener('click', () => recordAimThrow(false));
        $('am-end').addEventListener('click', () => finishAimGame());
        document.addEventListener('keydown', e => {
            if (!mq.matches || $('play-view').style.display === 'none') return;
            if (e.target.closest('input, textarea, select')) return;
            if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); recordAimThrow(true); }
            else if (e.key === 'x' || e.key === 'X' || e.key === '0') { e.preventDefault(); recordAimThrow(false); }
            else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoLast(); }
        });
    }

    function renderPlay() {
        if (!built || typeof players === 'undefined' || !players.length || !currentRoundTargets.length) return;
        const p = players[activeIdx];
        const t = currentRoundTargets[p.dartInRound];
        if (!t) return;
        const vs = players.length > 1;
        const rounds = totalRounds === 'endless' ? `Runde ${roundNum}` : `Runde ${roundNum} von ${totalRounds}`;
        $('am-who').textContent = `${vs ? p.name + ' ist dran, ' : ''}${rounds}, Dart ${p.dartInRound + 1} von 3`;
        $('am-num').textContent = short(t);
        $('am-num').classList.toggle('is-bull', t.type === 'bull');
        $('am-word').textContent = t.type === 'bull' ? 'Bull und Single-Bull zählen' : `${WORD[t.type]} ${t.number}`;
        const mine = log.filter(x => x.pi === activeIdx && x.round === roundNum);
        $('am-round').innerHTML = currentRoundTargets.map((x, i) => {
            const done = mine[i];
            const cls = done ? (done.hit ? ' is-hit' : ' is-miss') : i === p.dartInRound ? ' is-now' : ' is-empty';
            return `<span class="jd-dart jd-dart--dbl${cls}">${short(x)}</span>`;
        }).join('');
        $('am-board').dataset.exact = fields(t).join(',');
        if (window.FcLiveBoard) FcLiveBoard.refresh();

        $('am-players').innerHTML = players.map((pl, i) => {
            const active = i === activeIdx && !pl.finished;
            const rate = pl.attempts ? Math.round(pl.hits / pl.attempts * 100) : 0;
            const types = ['single', 'double', 'triple', 'bull'].map(k => {
                const d = pl.perType[k];
                const q = d.attempts ? Math.round(d.hits / d.attempts * 100) : null;
                return `<div class="am-type"><span>${WORD[k]}</span><span class="sd-bar"><i style="width:${q == null ? 0 : Math.max(2, q)}%"></i></span><b>${q == null ? '–' : q + ' %'}</b><small>${d.hits}/${d.attempts}</small></div>`;
            }).join('');
            const mineAll = log.filter(x => x.pi === i);
            const byRound = {};
            mineAll.forEach(x => { (byRound[x.round] = byRound[x.round] || []).push(x); });
            const keys = Object.keys(byRound).map(Number).sort((a, b) => a - b).slice(-12);
            const hist = keys.map(r => `<div class="am-r"><small>${r}</small>${byRound[r].map(x => `<span class="${x.hit ? 'is-hit' : 'is-miss'}">${esc(x.label)}</span>`).join('')}</div>`).join('');
            return `
                <section class="ck-pl${active ? ' is-active' : ''}" aria-label="${esc(pl.name)}">
                    <div class="ck-pl-head">
                        ${avatar(pl.avatarUrl, pl.name)}<strong>${esc(pl.name)}</strong>
                        ${pl.finished ? '<span class="ck-badge">Fertig</span>' : active && vs ? '<span class="ck-badge ck-badge--up">Am Wurf</span>' : ''}
                        <span class="ck-pl-meta"><b>${rate} %</b> Treffer<b>${pl.hits}</b> von ${pl.attempts}<b>${pl.roundsDone}</b> Runden</span>
                    </div>
                    <div class="am-row">
                        <div class="am-types">${types}</div>
                        <div class="am-hist">${hist || '<span class="ck-range-note">Deine Runden erscheinen hier, jede Zeile drei Ziele.</span>'}</div>
                    </div>
                </section>`;
        }).join('');
    }

    function wrap(name, before, after) {
        const orig = window[name];
        if (typeof orig !== 'function' || orig.__am) return;
        const w = function () {
            try { if (before) before.apply(this, arguments); } catch (e) {}
            const r = orig.apply(this, arguments);
            try { if (after) after(); } catch (e) { console.error(e); }
            return r;
        };
        w.__am = true;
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
        if (!$('aim-setup-view')) return;
        // keep each dart with its target, so the rounds can be shown later
        wrap('recordAimThrow', hit => {
            const pl = players[activeIdx], t = currentRoundTargets[pl.dartInRound];
            log.push({ pi: activeIdx, round: roundNum, label: short(t), hit: !!hit });
        }, null);
        wrap('undoLast', () => { if (undoStack.length) log.pop(); }, null);
        wrap('updateAimDisplay', null, renderPlay);
        wrap('setAimMode', null, renderSetup);
        wrap('setAimPool', null, renderSetup);
        mq.addEventListener('change', apply);
        apply();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
