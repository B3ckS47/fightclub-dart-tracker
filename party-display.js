// ── PARTY GAMES ON THE BOARD DISPLAY (anzeige.html) ──
// The party pages send their state through board-cast.js as
// { title, party: { game: 'vault', … } }; anzeige.html hands it to
// FcPartyDisplay.render() and shows the result instead of its own cards.
// Static layout without animations (the laptop at the board runs Autodarts);
// only the clock is counted down here between two messages.
(function () {
    'use strict';
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const clock = ms => {
        const s = Math.max(0, Math.ceil(ms / 1000));
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    };

    let tick = null;
    let base = null;   // { time, at, running }

    function startTick(el) {
        if (tick) return;
        tick = setInterval(() => {
            if (!base || !base.running) return;
            const t = base.time - (performance.now() - base.at);
            const c = el.querySelector('[data-clock]');
            if (c) c.textContent = clock(t);
            const box = el.querySelector('.bdp-clock');
            if (box) box.classList.toggle('is-low', t <= 30000);
        }, 250);
    }

    function vault(el, v) {
        base = { time: v.time, at: performance.now(), running: v.running };
        const team = v.mode !== 'Gegeneinander';
        const slot = d => d
            ? `<div class="bdp-dart is-${esc(d.res)}"><b>${esc(d.label)}</b></div>`
            : '<div class="bdp-dart is-empty"><b>–</b></div>';
        const banner = v.paused ? ['Pause', 'is-wait']
            : v.phase === 'takeout' ? (v.note === 'bust' ? ['Drüber! Darts ziehen', 'is-bad'] : v.note === 'time' ? ['Zeit um! Darts ziehen', 'is-bad'] : v.note === 'open' ? [`${v.player.name} ist drin! Darts ziehen`, 'is-ok'] : ['Darts ziehen', 'is-wait'])
            : null;
        const over = v.need < 0;
        el.innerHTML = `
            <div class="bdp-vault">
                <section class="bdp-code">
                    <div class="bdp-code-label">${v.code == null ? 'Alle Codes geknackt' : `Code ${v.prog + 1} von 5, wirf genau`}</div>
                    <div class="bdp-code-big">${v.code == null ? 'Offen' : v.code}</div>
                    <div class="bdp-plates">${v.codes.map((c, i) => `<div class="bdp-plate${i < v.prog ? ' is-open' : i === v.prog ? ' is-now' : ''}"><b>${c}</b><small>${i < v.prog ? 'geknackt' : 'Code ' + (i + 1)}</small></div>`).join('')}</div>
                </section>
                <section class="bdp-side">
                    <div class="bdp-clock${v.time <= 30000 ? ' is-low' : ''}"><small>${team ? 'Zeit für die Crew' : 'Uhr von ' + esc(v.player.name)}</small><b data-clock>${clock(v.time)}</b></div>
                    <div class="bdp-who"><small>Am Board</small><b>${esc(v.player.name)}</b></div>
                    <div class="bdp-darts">${[0, 1, 2].map(i => slot(v.darts[i])).join('')}</div>
                    <div class="bdp-sum">
                        <div><small>Summe</small><b>${v.sum}</b></div>
                        <div class="${over ? 'is-over' : 'is-need'}"><small>${over ? 'Drüber' : 'Fehlt'}</small><b>${v.code == null ? '–' : over ? '+' + (-v.need) : v.need}</b></div>
                    </div>
                </section>
            </div>
            ${v.players.length > 1 ? `<div class="bdp-crew">${v.players.map(p => `<span class="${p.active ? 'is-now' : ''}${p.done ? ' is-done' : ''}"><b>${esc(p.name)}</b>${team ? `${p.hits} ${p.hits === 1 ? 'Code' : 'Codes'}` : `${p.cracked}/5, ${p.done ? (p.out ? 'Zeit um' : 'drin') : clock(p.time)}`}</span>`).join('')}</div>` : ''}
            ${banner ? `<div class="bdp-banner ${banner[1]}">${esc(banner[0])}</div>` : ''}
            ${v.result ? `<div class="bdp-result is-${esc(v.result.kind)}"><small>${esc(v.result.small)}</small><b>${esc(v.result.title)}</b><p>${esc(v.result.text)}</p>${(v.result.ranking || []).length ? `<ol>${v.result.ranking.map(r => `<li><b>${esc(r.name)}</b><span>${esc(r.text)}</span></li>`).join('')}</ol>` : ''}</div>` : ''}`;
        startTick(el);
    }

    function render(el, party) {
        el.className = 'bd-party bdp--' + (party.game || 'x');
        if (party.game === 'vault') vault(el, party);
        else el.innerHTML = '';
    }

    window.FcPartyDisplay = { render };
})();
