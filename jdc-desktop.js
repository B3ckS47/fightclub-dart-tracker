// ── JDC CHALLENGE, DESKTOP ──
// Its own setup and game view for training-jdc.html from 1024px, in the
// style of the other trainings (shared ck-* styles).
// Setup: mode and opponent cards, the three sections explained as cards and
// the shirt levels as a scale with your best and average on it.
// Game: the board with the target lit up, the target with the darts of this
// number and the bonus still possible, the score with the shirt, buttons
// that show their points, and per player a track of all 18 steps.
// Reads the page's state (players, activeIdx, UNITS, ...) and calls its
// functions (recordDart, undoLast, setJdcMode, startJdcGame).
(function () {
    'use strict';

    const mq = window.matchMedia('all');   // PC, tablet and phone alike (mobile.css adapts it below 1024px)
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const ini = n => esc(String(n || '?').replace(/^[^A-Za-zÄÖÜäöü0-9]+/, '').slice(0, 2).toUpperCase() || '?');
    const avatar = (url, name) => `<span class="ck-av">${url ? `<img src="${esc(url)}" alt="" loading="lazy">` : ini(name)}</span>`;
    const SHIRTS = [
        { from: 0, name: 'Weiß', color: '#F2F2F0' }, { from: 150, name: 'Lila', color: '#7B4FD6' },
        { from: 300, name: 'Gelb', color: '#FFC531' }, { from: 450, name: 'Grün', color: '#1E8A50' },
        { from: 600, name: 'Blau', color: '#2546D9' }, { from: 700, name: 'Rot', color: '#C8323A' },
        { from: 850, name: 'Schwarz', color: '#111318' }
    ];
    const SCALE_MAX = 1000;
    const shirtOf = s => SHIRTS.slice().reverse().find(x => s >= x.from) || SHIRTS[0];
    const nextShirt = s => SHIRTS.find(x => x.from > s);
    const dn = t => t === 'Bull' ? 'Bull' : 'D' + t;
    const KIND = { single: 'S', double: 'D', triple: 'T', miss: '–' };

    let built = false;

    // ── SETUP ──
    function buildSetup() {
        const view = $('jdc-setup-view');
        const box = document.createElement('div');
        box.className = 'ck-setup';
        box.innerHTML = `
            <section class="ck-block" aria-labelledby="jd-mode-h">
                <h3 id="jd-mode-h">Wie willst du spielen?</h3>
                <div class="ck-modes" id="jd-modes">
                    <button type="button" data-mode="solo"><strong>Allein</strong><span>Alle drei Abschnitte, am Ende zählt dein Punktestand und das Shirt, das du dir erspielst.</span></button>
                    <button type="button" data-mode="vs"><strong>Gegeneinander</strong><span>Abwechselnd je eine Zahl oder eine Doppel-Runde. Am Ende gewinnt, wer mehr Punkte hat.</span></button>
                </div>
            </section>
            <section class="ck-block" id="jd-opp-block" aria-labelledby="jd-opp-h" hidden>
                <h3 id="jd-opp-h">Gegner</h3>
                <div class="ck-opps" id="jd-opps"></div>
            </section>
            <section class="ck-block" aria-labelledby="jd-flow-h">
                <h3 id="jd-flow-h">Der Ablauf</h3>
                <ol class="jd-flow">
                    <li><span class="jd-flow-n">1</span><strong>Triples 10 bis 14</strong><p>Drei Darts je Zahl. Single, Double und Triple zählen ihren Wert. Alle drei an einer Zahl bringen +100.</p></li>
                    <li><span class="jd-flow-n">2</span><strong>Doppel 1 bis 20 und Bull</strong><p>Ein Dart je Doppel, drei Doppel pro Runde. Jeder Treffer bringt +50.</p></li>
                    <li><span class="jd-flow-n">3</span><strong>Triples 15 bis 20</strong><p>Wie Abschnitt 1, nur mit den großen Zahlen. Hier fallen die meisten Punkte.</p></li>
                </ol>
            </section>
            <section class="ck-block" aria-labelledby="jd-shirt-h">
                <h3 id="jd-shirt-h">Shirt-Stufen</h3>
                <div class="jd-scale" id="jd-scale"></div>
                <p class="ck-range-note" id="jd-scale-note">Je mehr Punkte, desto dunkler das Shirt, wie bei der Junior Darts Corporation.</p>
            </section>
            <button type="button" class="ck-start" id="jd-start">Start</button>`;
        view.insertBefore(box, view.firstChild);

        $('jd-modes').addEventListener('click', e => {
            const b = e.target.closest('[data-mode]');
            if (b) { setJdcMode(b.dataset.mode); renderSetup(); }
        });
        $('jd-opps').addEventListener('click', e => {
            const b = e.target.closest('[data-opp]');
            if (!b) return;
            $('jdc-opponent-select').value = b.dataset.opp;
            renderSetup();
        });
        $('jd-start').addEventListener('click', () => startJdcGame());
        new MutationObserver(renderSetup).observe($('jdc-opponent-select'), { childList: true });
        renderScale(null, null);
    }

    // the shirt levels as one bar, with markers for best and average
    function scaleHtml(markers) {
        const pos = v => Math.min(100, v / SCALE_MAX * 100).toFixed(2);
        const parts = SHIRTS.map((s, i) => {
            const to = SHIRTS[i + 1] ? SHIRTS[i + 1].from : SCALE_MAX;
            return `<span class="jd-band" style="left:${pos(s.from)}%;width:${(+pos(to) - +pos(s.from)).toFixed(2)}%;--c:${s.color}"><b>${s.name}</b><small>${s.from}</small></span>`;
        }).join('');
        return `<div class="jd-bar">${parts}${markers.map(m => `<span class="jd-mark${m.cls ? ' ' + m.cls : ''}" style="left:${pos(m.v)}%"><i></i><em>${esc(m.label)}</em></span>`).join('')}</div>`;
    }

    function renderScale(best, avg) {
        const m = [];
        if (best != null) m.push({ v: best, label: `Bestwert ${best}` });
        if (avg != null) m.push({ v: avg, label: `Schnitt ${avg}`, cls: 'is-avg' });
        $('jd-scale').innerHTML = scaleHtml(m);
    }

    function renderHistory() {
        const rows = window.FcTrainingRows;
        if (!rows) return false;
        const s = rows.filter(r => r.game === 'jdc').map(r => r.score);
        if (!s.length) return true;
        const best = Math.max(...s), last = s.slice(-10), avg = Math.round(last.reduce((a, b) => a + b, 0) / last.length);
        renderScale(best, avg);
        const nx = nextShirt(best);
        $('jd-scale-note').innerHTML = `Dein bestes Shirt bisher: <strong>${shirtOf(best).name}</strong> mit ${best} Punkten.${nx ? ` Bis ${nx.name} fehlen dir ${nx.from - best} Punkte.` : ' Höher geht es nicht.'}`;
        return true;
    }

    function renderSetup() {
        if (!built) return;
        const mode = typeof jdcMode !== 'undefined' ? jdcMode : 'solo';
        $('jd-modes').querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
        $('jd-opp-block').hidden = mode !== 'vs';
        const members = (typeof allMembers !== 'undefined' ? allMembers : []).filter(m => !myPlayer || m.id !== myPlayer.id);
        const sel = $('jdc-opponent-select').value;
        $('jd-opps').innerHTML = members.length
            ? members.map(m => `<button type="button" class="ck-opp" data-opp="${esc(m.id)}" aria-pressed="${String(m.id) === sel}">${avatar(m.avatar_url, m.name)}<strong>${esc(m.name)}</strong></button>`).join('')
            : '<p class="ck-range-note">Mitglieder werden geladen …</p>';
        $('jd-start').textContent = mode === 'vs' ? 'Duell starten' : 'Start';
    }

    // ── GAME ──
    function buildPlay() {
        const card = $('play-view');
        const box = document.createElement('div');
        box.className = 'ck-play';
        box.innerHTML = `
            <section class="ck-target" aria-label="Aktuelles Ziel">
                <div class="ck-board" data-liveboard data-liveboard-always id="jd-board"></div>
                <div class="ck-center">
                    <div class="ck-who" id="jd-who"></div>
                    <div class="ck-num" id="jd-num" aria-live="polite"></div>
                    <div class="jd-darts" id="jd-darts"></div>
                    <div class="ck-pace" id="jd-hint"></div>
                    <div class="bb-score"><span>Punkte</span><strong id="jd-total"></strong><em id="jd-shirt"></em></div>
                </div>
                <div class="ck-actions">
                    <div class="jd-btns" id="jd-btns"></div>
                    <p class="ck-keys" id="jd-keys"></p>
                </div>
            </section>
            <div class="ck-players" id="jd-players"></div>`;
        card.insertBefore(box, card.firstChild);
        $('jd-btns').addEventListener('click', e => {
            const b = e.target.closest('[data-in]');
            if (!b) return;
            const v = b.dataset.in;
            recordDart(v === 'true' ? true : v === 'false' ? false : v);
        });
        document.addEventListener('keydown', e => {
            if (!mq.matches || $('play-view').style.display === 'none') return;
            if (e.target.closest('input, textarea, select')) return;
            const p = players[activeIdx], u = p && currentUnit(p);
            if (!u) return;
            const k = e.key.toLowerCase();
            if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); undoLast(); return; }
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (u.kind === 'triple') {
                const map = { s: 'single', '1': 'single', d: 'double', '2': 'double', t: 'triple', '3': 'triple', m: 'miss', x: 'miss', '0': 'miss' };
                if (map[k]) { e.preventDefault(); recordDart(map[k]); }
            } else {
                if (k === ' ' || k === 'enter') { e.preventDefault(); recordDart(true); }
                else if (k === 'x' || k === '0') { e.preventDefault(); recordDart(false); }
            }
        });
    }

    function unitPoints(pl, u) {
        if (u.kind === 'doubles') return u.targets.reduce((a, t) => a + (pl.section2.perDouble[String(t)] === true ? 50 : 0), 0);
        const b = u.section === 1 ? pl.section1 : pl.section3;
        const e = b.perNumber[String(u.targets[0])];
        return e ? e.score : null;
    }

    function renderPlay() {
        if (!built || typeof players === 'undefined' || !players.length) return;
        const p = players[activeIdx];
        const u = currentUnit(p);
        if (!u) return;
        const vs = players.length > 1;
        const who = vs ? `${p.name} ist dran, ` : '';
        const board = $('jd-board');
        if (u.kind === 'triple') {
            const n = u.targets[0];
            $('jd-who').textContent = `${who}Abschnitt ${u.section} von 3, Triples, Dart ${p.dartInUnit + 1} von 3`;
            $('jd-num').textContent = n;
            const got = p.currentDarts;
            $('jd-darts').innerHTML = [0, 1, 2].map(i => got[i] ? `<span class="jd-dart jd-dart--${got[i]}">${KIND[got[i]]}</span>` : `<span class="jd-dart is-empty">${i === got.length ? '?' : ''}</span>`).join('');
            const sofar = got.reduce((a, t) => a + (t === 'single' ? n : t === 'double' ? 2 * n : t === 'triple' ? 3 * n : 0), 0);
            const kinds = new Set(got.filter(t => t !== 'miss'));
            const bonusPossible = got.length === kinds.size && got.every(t => t !== 'miss');
            const missing = ['single', 'double', 'triple'].filter(t => !kinds.has(t)).map(t => KIND[t]);
            $('jd-hint').innerHTML = got.length === 0
                ? `Single ${n}, Double ${2 * n}, Triple ${3 * n}. Alle drei bringen <strong>+100</strong>.`
                : bonusPossible
                    ? `Bisher ${sofar} Punkte. Für den Bonus fehlt noch <strong>${missing.join(' und ')}</strong>.`
                    : `Bisher ${sofar} Punkte an der ${n}.`;
            board.dataset.target = String(n);
            board.dataset.ring = '';
            $('jd-btns').className = 'jd-btns jd-btns--four';
            $('jd-btns').innerHTML = [['single', 'Single', n], ['double', 'Double', 2 * n], ['triple', 'Triple', 3 * n], ['miss', 'Daneben', 0]]
                .map(([v, l, pts]) => `<button type="button" data-in="${v}" class="jd-btn jd-btn--${v}"><strong>${l}</strong><span>${pts ? '+' + pts : '0'}</span></button>`).join('');
            $('jd-keys').innerHTML = 'Tastatur: <kbd>S</kbd> <kbd>D</kbd> <kbd>T</kbd> oder <kbd>1</kbd> bis <kbd>3</kbd>, <kbd>M</kbd> daneben, <kbd>Strg</kbd>+<kbd>Z</kbd> zurück';
        } else {
            const t = u.targets[p.dartInUnit];
            $('jd-who').textContent = `${who}Abschnitt 2 von 3, Doppel-Runde ${u.roundNum} von 7`;
            $('jd-num').textContent = dn(t);
            $('jd-darts').innerHTML = u.targets.map((x, i) => {
                const done = i < p.dartInUnit, hit = p.section2.perDouble[String(x)] === true;
                return `<span class="jd-dart jd-dart--dbl${done ? (hit ? ' is-hit' : ' is-miss') : i === p.dartInUnit ? ' is-now' : ' is-empty'}">${dn(x)}</span>`;
            }).join('');
            $('jd-hint').innerHTML = 'Ein Dart auf jedes Doppel, jeder Treffer <strong>+50</strong>.';
            board.dataset.target = t === 'Bull' ? '25' : String(t);
            board.dataset.ring = 'D';
            $('jd-btns').className = 'jd-btns';
            $('jd-btns').innerHTML = `<button type="button" data-in="true" class="ck-hit"><strong>Getroffen</strong> <span>+50</span></button><button type="button" data-in="false" class="ck-miss">Verfehlt</button>`;
            $('jd-keys').innerHTML = 'Tastatur: <kbd>Leertaste</kbd> getroffen, <kbd>X</kbd> verfehlt, <kbd>Strg</kbd>+<kbd>Z</kbd> zurück';
        }
        $('jd-num').classList.toggle('is-bull', u.kind === 'doubles');
        const total = totalScore(p);
        const sh = shirtOf(total), nx = nextShirt(total);
        $('jd-total').textContent = total;
        $('jd-shirt').innerHTML = `<span class="jd-shirt" style="--c:${sh.color}"></span>${sh.name}${nx ? `, noch ${nx.from - total} bis ${nx.name}` : ''}`;
        if (window.FcLiveBoard) FcLiveBoard.refresh();

        $('jd-players').innerHTML = players.map((pl, i) => {
            const active = i === activeIdx && !pl.finished;
            const tot = totalScore(pl), s = shirtOf(tot);
            const steps = UNITS.map((x, k) => {
                const done = k < pl.unitIndex, cur = active && k === pl.unitIndex;
                const label = x.kind === 'doubles' ? `${dn(x.targets[0])}–${dn(x.targets[2]).replace('D', '')}` : String(x.targets[0]);
                const pts = done ? unitPoints(pl, x) : null;
                const bonus = done && x.kind === 'triple' && (x.section === 1 ? pl.section1 : pl.section3).perNumber[String(x.targets[0])]?.bonus;
                const sep = k === 5 || k === 12 ? ' jd-sep' : '';
                return `<span class="ck-step jd-step${done ? (pts > 0 ? ' is-done' : ' is-zero') : ''}${cur ? ' is-cur' : ''}${bonus ? ' is-bonus' : ''}${x.kind === 'doubles' ? ' jd-step--dbl' : ''}${sep}" title="${label}${done ? `: ${pts} Punkte${bonus ? ', mit Bonus' : ''}` : ''}">${label}${done ? `<small>${pts}</small>` : ''}</span>`;
            }).join('');
            return `
                <section class="ck-pl${active ? ' is-active' : ''}" aria-label="${esc(pl.name)}">
                    <div class="ck-pl-head">
                        ${avatar(pl.avatarUrl, pl.name)}<strong>${esc(pl.name)}</strong>
                        ${pl.finished ? '<span class="ck-badge">Fertig</span>' : active && vs ? '<span class="ck-badge ck-badge--up">Am Wurf</span>' : ''}
                        <span class="ck-pl-meta"><b>${tot}</b> Punkte<span class="jd-shirt" style="--c:${s.color}"></span><b>${s.name}</b><b>${pl.section1.total}</b> Abschn. 1<b>${pl.section2.total}</b> Doppel<b>${pl.section3.total}</b> Abschn. 3</span>
                    </div>
                    <div class="ck-track jd-track">${steps}</div>
                </section>`;
        }).join('');
    }

    function wrap(name, after) {
        const orig = window[name];
        if (typeof orig !== 'function' || orig.__jd) return;
        const w = function () { const r = orig.apply(this, arguments); try { after(); } catch (e) { console.error(e); } return r; };
        w.__jd = true;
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
        if (!$('jdc-setup-view')) return;
        wrap('updateDisplay', renderPlay);
        wrap('setJdcMode', renderSetup);
        mq.addEventListener('change', apply);
        apply();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
