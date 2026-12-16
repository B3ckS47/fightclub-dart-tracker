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

    // Minigolf: the lane with the balls on the left, hole, player and score card on the right
    let golfHole = -1;
    function golf(el, v) {
        const G = window.FcGolf;
        if (!G) { el.innerHTML = ''; return; }
        const h = G.HOLES[v.holeIndex];
        const active = v.balls.find(b => b.active);
        if (!el.querySelector('.bdp-golf') || golfHole !== v.holeIndex) {
            golfHole = v.holeIndex;
            el.innerHTML = `<div class="bdp-golf"><section class="bdp-lane">${G.svg(h, { id: 'bd' })}</section><section class="bdp-gside" data-side></section></div><div data-extra></div>`;
        }
        const svg = el.querySelector('.pg-svg');
        svg.querySelector('[data-layer="aim"]').innerHTML = active && v.phase === 'throw' && !active.holed && !v.rolling ? G.aimRose(active.x, active.y, { hint: v.hint }) : '';
        svg.querySelector('[data-layer="balls"]').innerHTML = v.balls.filter(b => !b.holed).sort((a, b) => a.active - b.active).map(b => G.ball(b.x, b.y, b.color, { dim: !b.active, r: 11 })).join('');
        const slot = d => d ? `<div class="bdp-dart is-${esc(d.res)}"><b>${esc(d.label)}</b><small>${esc(d.how)}</small></div>` : '<div class="bdp-dart is-empty"><b>–</b></div>';
        const parAll = v.pars.reduce((a, b) => a + b, 0);
        el.querySelector('[data-side]').innerHTML = `
            <div class="bdp-hole"><small>Bahn ${v.hi + 1} von ${v.holes}</small><b>${esc(v.name)}</b><span>Par ${v.par}</span></div>
            <div class="bdp-who"><small>Am Abschlag, Schlag ${v.player.darts + 1}</small><b style="color:${esc(v.player.color)}">${esc(v.player.name)}</b></div>
            <div class="bdp-darts">${[0, 1, 2].map(i => slot(v.darts[i])).join('')}</div>
            <table class="bdp-score"><tbody>${v.players.map(p => `<tr class="${p.active ? 'is-now' : ''}"><th><i style="background:${esc(p.color)}"></i>${esc(p.name)}</th><td>${p.strokes[v.hi] != null ? p.strokes[v.hi] : p.now || ''}</td><td><b>${p.total}</b></td></tr>`).join('')}</tbody></table>`;
        const banner = v.phase === 'takeout' ? (v.note === 'in' ? ['Eingelocht! Darts ziehen', 'is-ok'] : v.note === 'max' ? ['Bahn zählt 10. Darts ziehen', 'is-bad'] : ['Darts ziehen', 'is-wait'])
            : v.phase === 'holeEnd' ? [`Bahn ${v.hi + 1} gespielt`, 'is-ok'] : null;
        el.querySelector('[data-extra]').innerHTML = (banner ? `<div class="bdp-banner ${banner[1]}">${esc(banner[0])}</div>` : '')
            + (v.result ? `<div class="bdp-result is-golf"><small>Runde vorbei, Par ${parAll}</small><b>${esc(v.result.title)}</b><p>${esc(v.result.text)}</p>${(v.result.ranking || []).length > 1 ? `<ol>${v.result.ranking.map(r => `<li><b>${esc(r.name)}</b><span>${esc(r.text)}</span></li>`).join('')}</ol>` : ''}</div>` : '');
    }

    function render(el, party) {
        const cls = 'bd-party bdp--' + (party.game || 'x');
        if (el.className !== cls) { el.className = cls; el.innerHTML = ''; golfHole = -1; }
        if (party.game === 'vault') vault(el, party);
        else if (party.game === 'golf') golf(el, party);
        else el.innerHTML = '';
    }

    window.FcPartyDisplay = { render };
})();
