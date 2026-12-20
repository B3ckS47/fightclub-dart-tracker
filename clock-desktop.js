// ── AROUND THE CLOCK, DESKTOP ──
// Its own setup and game view for training-clock.html from 1024px.
// Setup: mode as two large cards, the opponent as player cards, the number
// range on a track from 1 to Bull plus a board that shows the chosen range.
// Game: dartboard with the target segment lit up (and the darts from
// Autodarts), the target in large type with the next numbers, big buttons
// with keyboard keys, and per player a track of all numbers with the darts
// each one needed. Everything reads the page's own state (players, sequence,
// activeIdx, ...) and calls its functions (recordThrow, undoLast,
// setClockMode, startClockGame); the page logic stays as it is.
(function () {
    'use strict';

    const mq = window.matchMedia('all');   // PC, tablet and phone alike (mobile.css adapts it below 1024px)
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const NUMS = [...Array.from({ length: 20 }, (_, i) => String(i + 1)), 'bull'];
    const label = v => (v === 'bull' || v === 'Bull') ? 'Bull' : String(v);
    const ini = n => esc(String(n || '?').replace(/^[^A-Za-zÄÖÜäöü0-9]+/, '').slice(0, 2).toUpperCase() || '?');
    const avatar = (url, name, cls) => `<span class="ck-av ${cls || ''}">${url ? `<img src="${esc(url)}" alt="" loading="lazy">` : ini(name)}</span>`;

    let built = false;
    let rangePick = null;   // first click on the track, waiting for the second

    // ── SETUP ──
    function buildSetup() {
        const view = $('clock-setup-view');
        const box = document.createElement('div');
        box.className = 'ck-setup';
        box.innerHTML = `
            <section class="ck-block" aria-labelledby="ck-mode-h">
                <h3 id="ck-mode-h">Wie willst du spielen?</h3>
                <div class="ck-modes" id="ck-modes">
                    <button type="button" data-mode="solo"><strong>Allein</strong><span>Gegen deine eigene Bestmarke. Jeder Dart zählt, weniger ist besser.</span></button>
                    <button type="button" data-mode="vs"><strong>Gegeneinander</strong><span>Zwei Spieler am selben Board, abwechselnd je drei Darts. Wer zuerst durch ist, gewinnt.</span></button>
                </div>
            </section>
            <section class="ck-block" id="ck-opp-block" aria-labelledby="ck-opp-h" hidden>
                <h3 id="ck-opp-h">Gegner</h3>
                <div class="ck-opps" id="ck-opps"></div>
            </section>
            <section class="ck-block" aria-labelledby="ck-range-h">
                <div class="ck-range-head">
                    <h3 id="ck-range-h">Zahlenbereich</h3>
                    <div class="ck-presets" id="ck-presets" role="group" aria-label="Schnellauswahl">
                        <button type="button" data-from="1" data-to="bull">1 bis Bull</button>
                        <button type="button" data-from="1" data-to="20">1 bis 20</button>
                        <button type="button" data-from="1" data-to="10">1 bis 10</button>
                        <button type="button" data-from="11" data-to="bull">11 bis Bull</button>
                    </div>
                </div>
                <div class="ck-range">
                    <div>
                        <div class="ck-track ck-track--pick" id="ck-track" role="group" aria-label="Bereich wählen: erst Startzahl, dann Endzahl anklicken"></div>
                        <p class="ck-range-note" id="ck-range-note"></p>
                    </div>
                    <div class="ck-mini" data-liveboard data-liveboard-always data-nocap id="ck-mini"></div>
                </div>
            </section>
            <button type="button" class="ck-start" id="ck-start">Start</button>`;
        view.insertBefore(box, view.firstChild);

        $('ck-modes').addEventListener('click', e => {
            const b = e.target.closest('[data-mode]');
            if (b) { setClockMode(b.dataset.mode); renderSetup(); }
        });
        $('ck-opps').addEventListener('click', e => {
            const b = e.target.closest('[data-opp]');
            if (!b) return;
            $('clock-opponent-select').value = b.dataset.opp;
            renderSetup();
        });
        $('ck-presets').addEventListener('click', e => {
            const b = e.target.closest('[data-from]');
            if (b) { setRange(b.dataset.from, b.dataset.to); rangePick = null; renderSetup(); }
        });
        $('ck-track').addEventListener('click', e => {
            const b = e.target.closest('[data-n]');
            if (!b) return;
            const n = b.dataset.n;
            if (rangePick === null) {
                if (n === 'bull') { setRange('1', 'bull'); }
                else { rangePick = n; setRange(n, 'bull'); }
            } else {
                const a = rangePick === 'bull' ? 21 : +rangePick, z = n === 'bull' ? 21 : +n;
                const lo = Math.min(a, z), hi = Math.max(a, z);
                if (lo === hi) { rangePick = null; renderSetup(); return; }
                setRange(String(lo === 21 ? 20 : lo), hi === 21 ? 'bull' : String(hi));
                rangePick = null;
            }
            renderSetup();
        });
        $('ck-start').addEventListener('click', () => startClockGame());
        // members arrive after the page loaded them
        new MutationObserver(renderSetup).observe($('clock-opponent-select'), { childList: true });
    }

    function setRange(from, to) {
        $('clock-from-select').value = from;
        $('clock-to-select').value = to;
    }

    function range() {
        const from = parseInt($('clock-from-select').value, 10), to = $('clock-to-select').value;
        const upper = to === 'bull' ? 21 : parseInt(to, 10);
        return { from, to, upper, list: NUMS.slice(from - 1, upper) };
    }

    function renderSetup() {
        if (!built) return;
        const mode = typeof clockMode !== 'undefined' ? clockMode : 'solo';
        $('ck-modes').querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
        $('ck-opp-block').hidden = mode !== 'vs';
        const members = (typeof allMembers !== 'undefined' ? allMembers : []).filter(m => !myPlayer || m.id !== myPlayer.id);
        const sel = $('clock-opponent-select').value;
        $('ck-opps').innerHTML = members.length
            ? members.map(m => `<button type="button" class="ck-opp" data-opp="${esc(m.id)}" aria-pressed="${String(m.id) === sel}">${avatar(m.avatar_url, m.name)}<strong>${esc(m.name)}</strong></button>`).join('')
            : '<p class="ck-range-note">Mitglieder werden geladen …</p>';

        const r = range();
        const inRange = new Set(r.list);
        $('ck-track').innerHTML = NUMS.map(n => {
            const on = inRange.has(n), edge = n === r.list[0] || n === r.list[r.list.length - 1];
            return `<button type="button" data-n="${n}" class="ck-step${on ? ' is-on' : ''}${edge ? ' is-edge' : ''}${rangePick === n ? ' is-pick' : ''}" aria-pressed="${on}" aria-label="${label(n)}">${label(n)}</button>`;
        }).join('');
        const full = r.from === 1 && r.to === 'bull';
        $('ck-range-note').innerHTML = rangePick !== null
            ? `Startzahl ${label(rangePick)} gewählt. Jetzt die Endzahl anklicken.`
            : `${r.list.length} Ziele von ${label(r.list[0])} bis ${label(r.list[r.list.length - 1])}. ${full ? 'Zählt für deine Bestmarke und die Bestenliste.' : 'Nur der komplette Bereich 1 bis Bull zählt für Bestmarke und Bestenliste.'}`;
        $('ck-presets').querySelectorAll('[data-from]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.from === String(r.from) && b.dataset.to === r.to)));
        $('ck-mini').dataset.target = r.list.map(label).join(',');
        if (window.FcLiveBoard) FcLiveBoard.refresh();
        $('ck-start').textContent = mode === 'vs' ? 'Duell starten' : 'Start';
    }

    // ── GAME ──
    function buildPlay() {
        const card = $('play-view');
        const box = document.createElement('div');
        box.className = 'ck-play';
        box.innerHTML = `
            <section class="ck-target" aria-label="Aktuelles Ziel">
                <div class="ck-board" data-liveboard data-liveboard-always id="ck-board"></div>
                <div class="ck-center">
                    <div class="ck-who" id="ck-who"></div>
                    <div class="ck-num" id="ck-num" aria-live="polite"></div>
                    <div class="ck-next" id="ck-next"></div>
                    <div class="ck-pace" id="ck-pace"></div>
                </div>
                <div class="ck-actions">
                    <button type="button" class="ck-hit" id="ck-hit">Getroffen</button>
                    <button type="button" class="ck-miss" id="ck-miss">Verfehlt</button>
                    <p class="ck-keys">Tastatur: <kbd>Leertaste</kbd> getroffen, <kbd>X</kbd> verfehlt, <kbd>Strg</kbd>+<kbd>Z</kbd> zurück</p>
                </div>
            </section>
            <div class="ck-players" id="ck-players"></div>`;
        card.insertBefore(box, card.firstChild);
        $('ck-hit').addEventListener('click', () => recordThrow(true));
        $('ck-miss').addEventListener('click', () => recordThrow(false));
        document.addEventListener('keydown', e => {
            if (!mq.matches || $('play-view').style.display === 'none') return;
            if (e.target.closest('input, textarea, select')) return;
            if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); recordThrow(true); }
            else if (e.key === 'x' || e.key === 'X' || e.key === '0') { e.preventDefault(); recordThrow(false); }
            else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoLast(); }
        });
    }

    function renderPlay() {
        if (!built || typeof players === 'undefined' || !players.length) return;
        const p = players[activeIdx];
        const vs = players.length > 1;
        const target = p.finished ? null : sequence[p.seqIndex];
        $('ck-num').textContent = target == null ? '✓' : label(target);
        $('ck-num').classList.toggle('is-bull', target === 'Bull');
        const nextList = target == null ? [] : sequence.slice(p.seqIndex + 1, p.seqIndex + 4).map(label);
        $('ck-next').textContent = nextList.length ? `Danach ${nextList.join(', ')}` : (target == null ? '' : 'Letztes Ziel');
        const dartOnNumber = (p.numberDarts || 0) + 1;
        $('ck-who').textContent = vs
            ? (winnerIdx !== null ? `${p.name} wirft aus` : `${p.name} wirft, Dart ${dartInVisit} von 3`)
            : `Dart ${dartOnNumber} auf diese Zahl`;

        // pace: where this run is heading, compared with your best (full range only)
        const full = sequence.length === 21 && sequence[0] === 1;
        const me = players[0];
        let pace = '';
        if (!vs && me.hits >= 3) {
            const projected = Math.round(me.darts / me.hits * sequence.length);
            pace = full && personalBest
                ? `Hochrechnung <strong>${projected} Darts</strong>, deine Bestmarke ${personalBest}${projected < personalBest ? '<span class="ck-good"> auf Rekordkurs</span>' : ''}`
                : `Hochrechnung <strong>${projected} Darts</strong> für den ganzen Bereich`;
        } else if (!vs && full && personalBest) pace = `Deine Bestmarke: <strong>${personalBest} Darts</strong>`;
        $('ck-pace').innerHTML = pace;

        $('ck-board').dataset.target = target == null ? '' : label(target);
        if (window.FcLiveBoard) FcLiveBoard.refresh();

        $('ck-players').innerHTML = players.map((pl, i) => {
            const active = i === activeIdx && !pl.finished;
            const rate = pl.darts ? Math.round(pl.hits / pl.darts * 100) : 0;
            const steps = sequence.map((n, k) => {
                const done = k < pl.seqIndex || (pl.finished && k <= pl.seqIndex);
                const cur = !pl.finished && k === pl.seqIndex;
                const d = pl.perNumber ? pl.perNumber[String(n)] : null;
                return `<span class="ck-step${done ? ' is-done' : ''}${cur ? ' is-cur' : ''}${done && d >= 4 ? ' is-slow' : ''}" title="${label(n)}${done && d ? `: ${d} ${d === 1 ? 'Dart' : 'Darts'}` : ''}">${label(n)}${done && d ? `<small>${d}</small>` : ''}</span>`;
            }).join('');
            const left = sequence.length - pl.seqIndex - (pl.finished ? 1 : 0);
            return `
                <section class="ck-pl${active ? ' is-active' : ''}${pl.finished ? ' is-finished' : ''}" aria-label="${esc(pl.name)}">
                    <div class="ck-pl-head">
                        ${avatar(pl.avatarUrl, pl.name)}
                        <strong>${esc(pl.name)}</strong>
                        ${pl.finished ? `<span class="ck-badge">${winnerIdx === i ? 'Gewonnen' : 'Durch'}</span>` : active && vs ? '<span class="ck-badge ck-badge--up">Am Wurf</span>' : ''}
                        <span class="ck-pl-meta"><b>${pl.darts}</b> Darts<b>${rate} %</b> Treffer<b>${left}</b> offen</span>
                    </div>
                    <div class="ck-track">${steps}</div>
                </section>`;
        }).join('');
    }

    function wrap(name, after) {
        const orig = window[name];
        if (typeof orig !== 'function' || orig.__ck) return;
        const w = function () { const r = orig.apply(this, arguments); try { after(); } catch (e) { console.error(e); } return r; };
        w.__ck = true;
        window[name] = w;
    }

    function apply() {
        document.documentElement.classList.toggle('fc-ck', mq.matches);
        if (mq.matches && !built) {
            built = true;
            buildSetup();
            buildPlay();
        }
        renderSetup();
        renderPlay();
    }

    function init() {
        if (!$('clock-setup-view')) return;
        wrap('updateDisplay', renderPlay);
        wrap('setClockMode', renderSetup);
        mq.addEventListener('change', apply);
        apply();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
