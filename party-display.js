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

    // Schiffe versenken: the radar with every dart and revealed ship, fleets on the right
    function ships(el, v) {
        const S = window.FcShips;
        const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
        const X = n => (n * 100).toFixed(2), Y = n => (-n * 100).toFixed(2);
        let grid = '';
        ORDER.forEach((n, i) => {
            const a = (i * 18 - 9) * Math.PI / 180, b = i * 18 * Math.PI / 180;
            grid += `<line x1="${(9.35 * Math.sin(a)).toFixed(2)}" y1="${(-9.35 * Math.cos(a)).toFixed(2)}" x2="${(100 * Math.sin(a)).toFixed(2)}" y2="${(-100 * Math.cos(a)).toFixed(2)}"/>`;
            grid += `<text x="${(110 * Math.sin(b)).toFixed(1)}" y="${(-110 * Math.cos(b)).toFixed(1)}" class="ps-num">${n}</text>`;
        });
        const cross = c => `<path d="M-2.4 -2.4 L2.4 2.4 M2.4 -2.4 L-2.4 2.4" stroke="${c}" stroke-width="1.3"/>`;
        const marks = v.marks.map(m => {
            if (m.res === 'hit') return '';
            const c = m.ping === 'hot' ? '#FF5A6A' : m.ping === 'warm' ? '#F2B34B' : m.ping ? '#3FB6E8' : '#8FB3C8';
            return `<g opacity="${m.old ? 0.35 : 1}" transform="translate(${X(m.x)} ${Y(m.y)})">${m.ping ? `<circle r="${m.ping === 'hot' ? 9 : m.ping === 'warm' ? 15 : 22}" fill="none" stroke="${c}" stroke-width="1" stroke-dasharray="2 2"/>` : ''}${cross(c)}</g>`;
        }).join('');
        const shipsSvg = S ? v.ships.map(s => `<g transform="translate(${X(s.x)} ${Y(s.y)}) rotate(${s.rot}) scale(1.5)">${S.shipShape(s.kind, s.color, { sunk: s.sunk })}</g>${s.sunk ? '' : `<circle cx="${X(s.x)}" cy="${Y(s.y)}" r="${(s.r * 100).toFixed(1)}" fill="none" stroke="${s.color}" stroke-width=".8" stroke-dasharray="3 2"/>`}`).join('') : '';
        const now = v.darts.map((d, i) => d.x == null ? '' : `<g transform="translate(${X(d.x)} ${Y(d.y)})"><circle r="4.4" fill="${d.res === 'hit' || d.res === 'sunk' ? '#FF5A6A' : d.res === 'own' ? '#F2B34B' : '#E6F6FF'}" stroke="#05172A" stroke-width="1"/><text class="ps-dart-no">${i + 1}</text></g>`).join('');
        const RES = { hit: 'Treffer', sunk: 'Versenkt', own: 'Eigenes!', water: 'Wasser', ping: 'Wasser', out: 'Daneben' };
        const slot = d => d ? `<div class="bdp-dart is-${d.res === 'hit' || d.res === 'sunk' ? 'crack' : d.res === 'own' ? 'bust' : 'add'}"><b>${RES[d.res]}</b><small>${esc(d.ping === 'hot' ? 'heiß' : d.ping === 'warm' ? 'warm' : d.ping === 'cold' ? 'kalt' : d.ship || d.label)}</small></div>` : '<div class="bdp-dart is-empty"><b>–</b></div>';
        const banner = v.phase === 'takeout' ? (v.note === 'out' ? [`${v.player.name} ist raus! Darts ziehen`, 'is-bad'] : ['Darts ziehen', 'is-wait']) : null;
        el.innerHTML = `<div class="bdp-ships">
                <section class="bdp-radar"><svg class="ps-svg" viewBox="-122 -122 244 244"><circle r="104" fill="#082339" stroke="#3FB6E8" stroke-width="1.4"/><g class="ps-grid"><circle r="100"/><circle r="95.3"/><circle r="62.9"/><circle r="58.2"/><circle r="9.35"/><circle r="3.74"/>${grid}</g>${marks}${shipsSvg}${now}</svg></section>
                <section class="bdp-gside">
                    <div class="bdp-who"><small>${v.solo ? 'Allein, Runde ' + v.round : 'Runde ' + v.round + ', am Board'}</small><b style="color:${esc(v.player.color)}">${esc(v.player.name)}</b></div>
                    <div class="bdp-darts">${[0, 1, 2].map(i => slot(v.darts[i])).join('')}</div>
                    ${v.solo ? `<div class="bdp-hole"><small>Feindliche Flotte</small><b>${v.enemyLeft} übrig</b><span>${v.players[0].darts} Darts geworfen</span></div>`
                        : `<table class="bdp-score"><tbody>${v.players.map(p => `<tr class="${p.active ? 'is-now' : ''}${p.out ? ' is-out' : ''}"><th><i style="background:${esc(p.color)}"></i>${esc(p.name)}</th><td>${p.out ? 'raus' : p.left + ' Schiffe'}</td><td><b>${p.points}</b></td></tr>`).join('')}</tbody></table>`}
                </section>
            </div>
            ${banner ? `<div class="bdp-banner ${banner[1]}">${esc(banner[0])}</div>` : ''}
            ${v.result ? `<div class="bdp-result is-ships"><small>${v.solo ? 'Mission erfüllt' : 'Seeschlacht vorbei'}</small><b>${esc(v.result.title)}</b><p>${esc(v.result.text)}</p>${(v.result.ranking || []).length ? `<ol>${v.result.ranking.map(r => `<li><b>${esc(r.name)}</b><span>${esc(r.text)}</span></li>`).join('')}</ol>` : ''}</div>` : ''}`;
    }

    function render(el, party) {
        const cls = 'bd-party bdp--' + (party.game || 'x');
        if (el.className !== cls) { el.className = cls; el.innerHTML = ''; golfHole = -1; }
        if (party.game === 'vault') vault(el, party);
        else if (party.game === 'golf') golf(el, party);
        else if (party.game === 'ships') ships(el, party);
        else el.innerHTML = '';
    }

    window.FcPartyDisplay = { render };
})();
