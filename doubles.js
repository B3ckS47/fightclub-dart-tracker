// ── DOPPEL: AUSLOSUNG UND WURFFOLGE (game.html) ──
// Vor einem Doppel wird gelost, wer aus jedem Team ans Bull geht. Wer näher dran
// war, ist "Sieger am Bull". Es beginnt aber dessen Partner, dann der Partner des
// anderen Teams, dann der Sieger, dann der Verlierer:
//   Anna gewinnt gegen Nase  →  Wäms, Commander, Anna, Nase
// Jedes weitere Leg beginnt eine Stelle später (Commander, Anna, Nase, Wäms).
//
// bull = { players: [Spieler aus Team 0, Spieler aus Team 1], winner: Team }
const FcDoubles = (() => {
    // [[Team, Spieler im Team] × 4] in der Reihenfolge, in der im Leg geworfen wird
    function legOrder(bull, legNo) {
        const w = bull.winner, l = 1 - w;
        const base = [[w, 1 - bull.players[w]], [l, 1 - bull.players[l]], [w, bull.players[w]], [l, bull.players[l]]];
        return base.map((_, i) => base[(i + legNo) % 4]);
    }

    // Stellt gameState auf den Anfang des Legs (0 = erstes Leg)
    function applyOrder(state, legNo) {
        const order = legOrder(state.bull, legNo);
        state.legOrder   = order;
        state.legStarter = order[0][0];
        state.currentIdx = order[0][0];
        state.teamPlayerIdx[order[0][0]] = order[0][1];
        state.teamPlayerIdx[order[1][0]] = order[1][1];
    }

    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // Die Auslosung als Vollbild. Liefert bull, sobald "Spiel starten" getippt ist.
    // opts: { teams: [[a, b], [c, d]], photo: name => url|undefined, subtitle: '501 · …' }
    function draw(opts) {
        const teams = opts.teams;
        const calm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const face = name => {
            const url = opts.photo && opts.photo(name);
            return url ? `<img src="${esc(url)}" alt="">` : esc(String(name).slice(0, 2).toUpperCase());
        };

        const el = document.createElement('div');
        el.className = 'bd';
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-modal', 'true');
        el.setAttribute('aria-labelledby', 'bd-h');
        el.innerHTML = `
            <div class="bd-inner">
                <p class="bd-sub">${esc(opts.subtitle || '')}</p>
                <h2 id="bd-h">Wer geht ans Bull?</h2>
                ${teams.map((names, t) => `
                <div class="bd-team">
                    <span class="bd-team-l">Team ${t + 1}</span>
                    <div class="bd-players">${names.map((n, i) => `
                        <div class="bd-p" data-t="${t}" data-i="${i}"><span class="bd-av">${face(n)}</span><span class="bd-n">${esc(n)}</span></div>`).join('')}
                    </div>
                </div>`).join('')}
                <div class="bd-foot" aria-live="polite"></div>
                <button type="button" class="bd-again" data-act="again">Neu auslosen</button>
            </div>`;
        document.body.appendChild(el);

        const foot  = el.querySelector('.bd-foot');
        const again = el.querySelector('.bd-again');
        let pick = [0, 0], winner = 0, timer = null;

        const light = (l, settled) => el.querySelectorAll('.bd-p').forEach(p => {
            const on = l[+p.dataset.t] === +p.dataset.i;
            p.classList.toggle('is-on', on);
            p.classList.toggle('is-landed', on && !!settled);
        });
        const name = t => teams[t][pick[t]];

        function ask() {
            light(pick, true);
            again.hidden = false;
            again.disabled = false;
            foot.innerHTML = `
                <p>Beide werfen aufs Bull. Wer war näher dran?</p>
                <div class="bd-two">
                    <button type="button" data-win="0">${esc(name(0))}</button>
                    <button type="button" data-win="1">${esc(name(1))}</button>
                </div>`;
        }

        function result() {
            const order = legOrder({ players: pick, winner }, 0).map(([t, p]) => teams[t][p]);
            again.hidden = true;
            foot.innerHTML = `
                <p class="bd-won">${esc(name(winner))} war näher dran</p>
                <p class="bd-starts">${esc(order[0])} beginnt</p>
                <ol class="bd-order">${order.map((n, i) => `<li><span>${i + 1}.</span>${esc(n)}</li>`).join('')}</ol>
                <button type="button" class="bd-go" data-act="go">Spiel starten</button>
                <button type="button" class="bd-change" data-act="change">Doch ${esc(name(1 - winner))} näher dran?</button>`;
        }

        function run() {
            clearTimeout(timer);
            pick = [Math.random() < 0.5 ? 0 : 1, Math.random() < 0.5 ? 0 : 1];
            if (calm()) { ask(); return; }
            again.disabled = true;
            foot.innerHTML = '<p class="bd-running">Es wird ausgelost …</p>';
            const total = 17;
            let step = 0;
            const tick = () => {
                step++;
                if (step >= total) { ask(); return; }
                light([(pick[0] + total - step) % 2, (pick[1] + total - step + 1) % 2]);
                timer = setTimeout(tick, 70 + Math.pow(step / total, 3) * 330);
            };
            light([0, 1]);
            timer = setTimeout(tick, 350);
        }

        return new Promise(resolve => {
            el.addEventListener('click', e => {
                const b = e.target.closest('button');
                if (!b || b.disabled) return;
                if (b.dataset.win !== undefined) { winner = +b.dataset.win; result(); }
                else if (b.dataset.act === 'again') run();
                else if (b.dataset.act === 'change') { winner = 1 - winner; result(); }
                else if (b.dataset.act === 'go') {
                    clearTimeout(timer);
                    el.classList.add('is-out');
                    setTimeout(() => el.remove(), calm() ? 0 : 300);
                    resolve({ players: pick.slice(), winner });
                }
            });
            run();
        });
    }

    return { legOrder, applyOrder, draw };
})();

if (typeof window !== 'undefined') window.FcDoubles = FcDoubles;
if (typeof module !== 'undefined') module.exports = FcDoubles;
