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

    // one dart box: the field small, one word or the points big (sent by the game as field/word/state)
    function dartBox(d) {
        if (!d) return '<div class="bdp-dart is-empty"><b>–</b></div>';
        const num = /^\d+$/.test(String(d.word));
        return `<div class="bdp-dart is-${esc(d.state || 'plain')}"><small>${esc(d.field)}</small><b class="${num ? 'is-num' : ''}">${d.dot ? `<i class="bdp-dot" style="background:${esc(d.dot)}"></i>` : ''}${esc(d.word)}</b></div>`;
    }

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
        const slot = dartBox;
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
        const slot = dartBox;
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
    // the film of the last hit (or of three misses) runs once over the whole display
    let shipClip = null;
    function shipsClip(v) {
        const S = window.FcShips;
        if (!S || !S.playClip) return;
        S.preloadClips();
        if (!v.clip || v.clip.id === shipClip) return;
        shipClip = v.clip.id;
        // opened the display later: an old film is not played again
        if (v.clip.at && Math.abs(Date.now() - v.clip.at) > 8000) return;
        S.playClip(document.body, v.clip.name, v.clip.label, { cls: 'is-tv' });
    }

    function ships(el, v) {
        const S = window.FcShips;
        shipsClip(v);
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
            return `<g opacity="${m.old ? 0.35 : 1}" transform="translate(${X(m.x)} ${Y(m.y)})">${m.ping ? `<circle r="${m.ping === 'hot' ? 9 : m.ping === 'warm' ? 15 : 22}" fill="none" stroke="${c}" stroke-width="1" stroke-dasharray="2 2"/>` : ''}${m.owner ? `<circle r="3.2" fill="${esc(m.owner)}" stroke="#05172A" stroke-width="1"/>` : cross(c)}</g>`;
        }).join('');
        const shipsSvg = S ? v.ships.map(s => `<g transform="translate(${X(s.x)} ${Y(s.y)}) rotate(${s.rot}) scale(1.5)">${S.shipShape(s.kind, s.color, { sunk: s.sunk })}</g>${s.sunk ? '' : `<circle cx="${X(s.x)}" cy="${Y(s.y)}" r="${(s.r * 100).toFixed(1)}" fill="none" stroke="${s.late ? '#FFFFFF' : s.color}" stroke-width="${s.late ? 1.1 : 0.8}" stroke-dasharray="3 2"/>`}`).join('') : '';
        const now = v.darts.map((d, i) => d.x == null ? '' : `<g transform="translate(${X(d.x)} ${Y(d.y)})">${d.dot ? `<circle r="6.6" fill="none" stroke="${esc(d.dot)}" stroke-width="2.2"/>` : ''}<circle r="4.4" fill="${d.color && (d.res === 'hit' || d.res === 'sunk' || d.res === 'own') ? esc(d.color) : d.res === 'hit' || d.res === 'sunk' ? '#FF5A6A' : d.res === 'own' ? '#F2B34B' : '#E6F6FF'}" stroke="#05172A" stroke-width="1"/><text class="ps-dart-no">${i + 1}</text></g>`).join('');
        const slot = dartBox;
        const hidden = v.ships.filter(s => s.late).length;
        const banner = v.phase === 'takeout' ? (v.note === 'out' ? [`${v.player.name} ist raus! Darts ziehen`, 'is-bad'] : ['Darts ziehen', 'is-wait'])
            : v.phase === 'over' && !v.result ? ['Hier lagen alle Schiffe', 'is-wait'] : null;
        el.innerHTML = `<div class="bdp-ships">
                <section class="bdp-radar"><svg class="ps-svg" viewBox="-122 -122 244 244"><circle r="104" fill="#082339" stroke="#3FB6E8" stroke-width="1.4"/><g class="ps-grid"><circle r="100"/><circle r="95.3"/><circle r="62.9"/><circle r="58.2"/><circle r="9.35"/><circle r="3.74"/>${grid}</g>${marks}${shipsSvg}${now}</svg></section>
                <section class="bdp-gside">
                    ${v.phase === 'over' ? `<div class="bdp-who"><small>${v.aborted ? 'Abgebrochen' : 'Seeschlacht vorbei'}${hidden ? `, ${hidden} ${hidden === 1 ? 'Schiff' : 'Schiffe'} unentdeckt` : ''}</small><b>Auflösung</b></div>`
                        : `<div class="bdp-who"><small>${v.solo ? 'Allein, Runde ' + v.round : 'Runde ' + v.round + ', am Board'}</small><b style="color:${esc(v.player.color)}">${esc(v.player.name)}</b></div>`}
                    <div class="bdp-darts">${[0, 1, 2].map(i => slot(v.darts[i])).join('')}</div>
                    ${v.solo ? `<div class="bdp-hole"><small>Feindliche Flotte</small><b>${v.enemyLeft} übrig</b><span>${v.players[0].darts} Darts geworfen</span></div>`
                        : `<table class="bdp-score"><tbody>${v.players.map(p => `<tr class="${p.active ? 'is-now' : ''}${p.out ? ' is-out' : ''}"><th><i style="background:${esc(p.color)}"></i>${esc(p.name)}</th><td>${p.out ? 'raus' : p.left + ' Schiffe'}</td><td><b>${p.points}</b></td></tr>`).join('')}</tbody></table>`}
                </section>
            </div>
            ${banner ? `<div class="bdp-banner ${banner[1]}">${esc(banner[0])}</div>` : ''}
            ${v.result ? `<div class="bdp-result is-ships"><small>${v.solo ? 'Mission erfüllt' : 'Seeschlacht vorbei'}</small><b>${esc(v.result.title)}</b><p>${esc(v.result.text)}</p>${(v.result.ranking || []).length ? `<ol>${v.result.ranking.map(r => `<li><b>${esc(r.name)}</b><span>${esc(r.text)}</span></li>`).join('')}</ol>` : ''}</div>` : ''}`;
    }

    // Earth Invader: the board with the Earth and every enemy, defence on the right
    function meteor(el, v) {
        const M = window.FcMeteor;
        if (!M) { el.innerHTML = ''; return; }
        const X = n => (n * 100).toFixed(2), Y = n => (-n * 100).toFixed(2);
        const foes = v.enemies.map(e => {
            const s = e.r * 100 * 0.72;
            const arrow = e.type === 'ufo' ? `<path d="M${(e.dir * e.r * 95).toFixed(1)} ${(-e.r * 15).toFixed(1)} l${(e.dir * 3.5).toFixed(1)} ${(e.r * 15).toFixed(1)} l${(-e.dir * 3.5).toFixed(1)} ${(e.r * 15).toFixed(1)}" fill="none" stroke="#7DF9E4" stroke-width="1.1" stroke-linecap="round"/>` : '';
            return `<g transform="translate(${X(e.x)} ${Y(e.y)})"><circle r="${(e.r * 100).toFixed(1)}" class="pm-reach pm-reach--${e.type}"/>${M.sprite(e.type, s, e.seg * 18, e.type === 'boss' ? e.hp : null)}${arrow}</g>`;
        }).join('');
        const booms = v.booms.map(b => { const w = Math.max(12, b.s * 2.4); return `<image href="img/party/meteor-boom.jpg" x="${(b.x * 100 - w / 2).toFixed(1)}" y="${(-b.y * 100 - w / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${w.toFixed(1)}" style="mix-blend-mode:screen"/>`; }).join('');
        const hitRes = r => r === 'kill' || r === 'hit' || r === 'shot' || r === 'charge';
        const now = v.turn.map((d, i) => d.x == null ? '' : `<g transform="translate(${X(d.x)} ${Y(d.y)})"><circle r="4.2" fill="${hitRes(d.res) ? '#FFB547' : '#E9E4FF'}" stroke="#0D0A26" stroke-width="1"/><text class="pm-dart-no">${i + 1}</text></g>`).join('');
        const slot = dartBox;
        const near = v.enemies.some(e => e.type !== 'boss' && e.step >= 3);
        const banner = v.phase === 'takeout' ? (v.note === 'wave' ? [`Welle ${v.wave} geschafft! Darts ziehen`, 'is-ok'] : v.note === 'bonus' ? ['Schild-Aufnahme vorbei. Darts ziehen', 'is-ok'] : ['Darts ziehen', 'is-wait'])
            : v.bonus && v.phase === 'throw' ? [`Schild-Aufnahme: ${v.bonusText} lädt ein Schild auf`, 'is-ok']
            : near && v.phase === 'throw' ? ['Ein Gegner ist kurz vor der Erde!', 'is-bad'] : null;
        const charge = v.bonus && v.phase === 'throw' ? M.chargeRing(v.bonusText !== 'das Bullseye') : '';
        const left = v.bonus ? 'Treffer aufs Bull laden auf' : v.final ? (v.bossHp ? `Mutterschiff noch ${v.bossHp} Treffer` : v.left ? `noch ${v.left} Gegner` : 'Himmel frei') : v.left ? `noch ${v.left} Gegner` : 'Welle geschafft';
        el.innerHTML = `<div class="bdp-meteor">
                <section class="bdp-space"><svg class="pm-svg" viewBox="-122 -122 244 244">${M.board('bd')}${foes}${M.earth(9.35, v.shields)}${charge}${booms}${now}</svg></section>
                <section class="bdp-gside">
                    <div class="bdp-hole"><small>${v.final ? 'Finale, ' : ''}Welle ${v.wave} von ${v.waves}</small><b>${esc(v.waveName)}</b><span>${esc(left)}</span></div>
                    <div class="bdp-shields"><small>Schilde der Erde</small><div>${Array.from({ length: v.maxShields }, (_, i) => `<i class="${i < v.shields ? 'is-on' : ''}"></i>`).join('')}</div></div>
                    <div class="bdp-who"><small>${v.solo ? 'Allein, ' + v.darts + ' Darts' : 'Am Board, ' + v.darts + ' Darts zusammen'}</small><b style="color:${esc(v.player.color)}">${esc(v.player.name)}</b></div>
                    <div class="bdp-darts">${[0, 1, 2].map(i => slot(v.turn[i])).join('')}</div>
                    ${v.solo ? '' : `<table class="bdp-score"><tbody>${v.players.map(p => `<tr class="${p.active ? 'is-now' : ''}"><th><i style="background:${esc(p.color)}"></i>${esc(p.name)}</th><td>${p.kills} ${p.kills === 1 ? 'Abschuss' : 'Abschüsse'}</td><td><b>${p.points}</b></td></tr>`).join('')}</tbody></table>`}
                </section>
            </div>
            ${banner ? `<div class="bdp-banner ${banner[1]}">${esc(banner[0])}</div>` : ''}
            ${v.result ? `<div class="bdp-result is-${v.result.won ? 'meteor' : 'lose'}"><small>${v.result.won ? 'Alle drei Wellen abgewehrt' : 'Invasion geglückt'}</small><b>${esc(v.result.title)}</b><p>${esc(v.result.text)}</p>${(v.result.ranking || []).length ? `<ol>${v.result.ranking.map(r => `<li><b>${esc(r.name)}</b><span>${esc(r.text)}</span></li>`).join('')}</ol>` : ''}</div>` : ''}`;
    }

    function render(el, party) {
        const cls = 'bd-party bdp--' + (party.game || 'x');
        if (el.className !== cls) { el.className = cls; el.innerHTML = ''; golfHole = -1; }
        if (party.game === 'vault') vault(el, party);
        else if (party.game === 'golf') golf(el, party);
        else if (party.game === 'ships') ships(el, party);
        else if (party.game === 'meteor') meteor(el, party);
        else el.innerHTML = '';
    }

    window.FcPartyDisplay = { render };
})();
