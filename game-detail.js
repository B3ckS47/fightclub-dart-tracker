// ── GAME DETAILS ──
// One finished game side by side: both players with their values and their
// heatmap, the result with the winner of every leg, and every visit of every
// leg with its three darts. Reads one row of game_details
// (sql/spieldetails.sql, written by saveGameDetails() in game-logic.js).
//   game-detail.html?h=<game_history id>&p=<player id>   from a profile
//   game-detail.html?id=<game_details id>
// Without details (games before the update) it says so and shows the result
// from game_history. heatmap.js draws the boards.
var players = [];   // for FcHeat.avatar()
(function () {
    'use strict';

    const supa = supabase.createClient(window.SUPABASE_URL, window.SUPABASE_KEY);
    const q = new URLSearchParams(location.search);
    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const de = (n, d = 2) => Number(n).toFixed(d).replace('.', ',');
    const mqWide = window.matchMedia('(min-width: 1024px)');
    const BOGEY = new Set([169, 168, 166, 165, 163, 162, 159]);

    let row = null, hist = null, leg = 0, phoneSide = 0, verlaufLeg = 1;
    let tourn = null;   // opened from a tournament page (?t=): the way back goes there
    const root = document.getElementById('gdt-root');

    // ── values of one side, for all legs or one ──
    function values(d, side, onlyLeg) {
        if (!onlyLeg && d.stats && d.stats[side]) {
            const s = d.stats[side];
            return { avg: s.avg, f9: s.f9, coHit: s.coHit, coTry: s.coTry, hf: s.hf, t100: s.t100, t180: s.t180, darts: s.darts };
        }
        const legs = {};
        (d.visits || []).forEach(v => { if (v[1] === side && (!onlyLeg || v[0] === onlyLeg)) (legs[v[0]] = legs[v[0]] || []).push(v); });
        let pts = 0, visits = 0, f9p = 0, f9v = 0, coHit = 0, coTry = 0, hf = 0, t100 = 0, t180 = 0;
        Object.values(legs).forEach(list => {
            let rest = d.start || 501;
            list.forEach((v, k) => {
                const p = v[2] === 'B' ? 0 : +v[2];
                if (rest <= 170 && !BOGEY.has(rest) && (d.mode === 'single' || rest > 1)) coTry++;
                visits++; pts += p;
                if (k < 3) { f9p += p; f9v++; }
                if (p >= 100) t100++;
                if (p === 180) t180++;
                if (v[3] === 0) { coHit++; hf = Math.max(hf, p); }
                rest = v[3];
            });
        });
        return { avg: visits ? pts / visits : 0, f9: f9v ? f9p / f9v : null, coHit, coTry, hf, t100, t180, darts: visits * 3 };
    }

    const kindText = k => ({ official: 'offizielles Spiel', fun: 'Spaßspiel', bot: 'Training gegen den Bot' })[k] || '';
    const dayText = iso => new Date(iso).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', year: '2-digit' });
    const shortName = n => String(n || '').replace(/^🤖\s*/, '');
    function backLink() {
        if (q.get('t')) {
            const href = `${q.get('tv') ? 'tournament-view' : 'tournament-summary'}.html?id=${encodeURIComponent(q.get('t'))}`;
            return `<a class="fc-crumb" href="${href}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${tourn ? esc(tourn.name) : 'Turnier'}</span></a>`;
        }
        const pid = q.get('p');
        const p = pid && players.find(x => String(x.id) === String(pid));
        const href = p ? `player-profile.html?id=${encodeURIComponent(p.id)}` : 'dashboard.html';
        return `<a class="fc-crumb" href="${href}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${p ? esc(p.name) : 'Statistik'}</span></a>`;
    }

    function legChips() {
        const n = row.data.legWinners ? row.data.legWinners.length : 0;
        if (n < 2) return '';
        return `<span class="fh-chips" role="group" aria-label="Legs"><button type="button" data-leg="0" aria-pressed="${leg === 0}">Alle Legs</button>${Array.from({ length: n }, (_, k) => `<button type="button" data-leg="${k + 1}" aria-pressed="${leg === k + 1}">Leg ${k + 1}</button>`).join('')}</span>`;
    }

    function valueRows(d, side) {
        const a = values(d, 0, leg), b = values(d, 1, leg);
        const me = side === 0 ? a : b, other = side === 0 ? b : a;
        const best = (x, y, hi) => x != null && y != null && x !== y && (hi ? x > y : x < y);
        const rows = [
            ['Average', de(me.avg), best(me.avg, other.avg, true)],
            ['First 9', me.f9 != null ? de(me.f9) : '–', best(me.f9, other.f9, true)],
            ['Checkout-Quote', me.coTry ? `${me.coHit} von ${me.coTry}` : '–', best(me.coTry ? me.coHit / me.coTry : null, other.coTry ? other.coHit / other.coTry : null, true)],
            ['Höchstes Finish', me.hf || '–', best(me.hf || 0, other.hf || 0, true)],
            ['100+ Aufnahmen', me.t100, best(me.t100, other.t100, true)],
            ['180er', me.t180, best(me.t180, other.t180, true)],
            ['Darts', me.darts, false]
        ];
        return `<div class="gdt-vals">${rows.map(r => `<div><span>${r[0]}</span><b class="${r[2] ? 'is-best' : ''}">${r[1]}</b></div>`).join('')}</div>`;
    }

    function heatBlock(d, side, id) {
        const pts = FcHeat.points(d, side, leg);
        if (!pts.length) return `<div class="gdt-noheat"><img src="img/empty/board.png" alt="" loading="lazy">Keine Dartpositionen${d.names ? ` für ${esc(shortName(d.names[side]))}` : ''}${leg ? ' in diesem Leg' : ''}.<br>Die Heatmap gibt es nur für Würfe mit Autodarts.</div>`;
        return `<div class="fh-board gdt-board" id="${id}" data-side="${side}"></div>${FcHeat.legend(pts.length, FcHeat.missing(d, side, leg))}${FcHeat.facts(pts)}`;
    }

    function playerCard(d, side) {
        const won = d.winner === side;
        const legsWon = (d.legs || [0, 0])[side];
        return `<section class="st-card gdt-pc" aria-label="${esc(shortName(d.names[side]))}">
            <div class="gdt-ph ${side ? 'is-r' : ''}">${FcHeat.avatar(d.names[side], 64)}<div><b>${esc(shortName(d.names[side]))}</b>${won ? '<span class="st-chip st-chip--win">Sieger</span>' : `<span class="st-chip">${legsWon} ${legsWon === 1 ? 'Leg' : 'Legs'} gewonnen</span>`}</div></div>
            ${valueRows(d, side)}
            ${heatBlock(d, side, 'gdt-heat-' + side)}
        </section>`;
    }

    // every visit of one leg, both sides next to each other
    function visitTable(d) {
        const L = verlaufLeg;
        const a = (d.visits || []).filter(v => v[0] === L && v[1] === 0), b = (d.visits || []).filter(v => v[0] === L && v[1] === 1);
        const n = Math.max(a.length, b.length);
        const darts = v => Array.isArray(v[4]) && v[4].length ? v[4].map(x => esc(x[2] || '–')).join(' ') : '';
        const ptsCell = v => v ? `<td class="p ${v[2] === 'B' ? 'is-bust' : v[3] === 0 ? 'is-out' : +v[2] >= 100 ? 'is-ton' : ''}">${v[2] === 'B' ? 'Bust' : v[2]}</td>` : '<td class="p"></td>';
        let rows = '';
        for (let k = 0; k < n; k++) {
            rows += `<tr><td class="n">${k + 1}</td><td class="d">${a[k] ? darts(a[k]) : ''}</td>${ptsCell(a[k])}<td class="r">${a[k] ? a[k][3] : ''}</td><td class="d sep">${b[k] ? darts(b[k]) : ''}</td>${ptsCell(b[k])}<td class="r">${b[k] ? b[k][3] : ''}</td></tr>`;
        }
        const out = (d.visits || []).find(v => v[0] === L && v[3] === 0);
        let note = '';
        if (out) {
            const list = (d.visits || []).filter(v => v[0] === L && v[1] === out[1]);
            const last = Array.isArray(out[4]) && out[4].length ? out[4] : null;
            const nDarts = (list.length - 1) * 3 + (last ? last.length : 3);
            note = `${esc(shortName(d.names[out[1]]))} checkt ${out[2]}${last ? ` mit ${esc(last[last.length - 1][2])}` : ''} im ${list.length}. Wurf, ${nDarts} Darts. `;
        }
        const legs = d.legWinners ? d.legWinners.length : 0;
        const tabs = legs > 1 ? `<div class="gdt-tabs" role="group" aria-label="Leg">${Array.from({ length: legs }, (_, k) => `<button type="button" data-vleg="${k + 1}" aria-pressed="${verlaufLeg === k + 1}">Leg ${k + 1}</button>`).join('')}</div>` : '';
        return `${tabs}<div class="gdt-scroll"><table class="gdt-visits"><thead><tr><th>Nr.</th><th>${esc(shortName(d.names[0]))}</th><th></th><th class="r">Rest</th><th class="sep">${esc(shortName(d.names[1]))}</th><th></th><th class="r">Rest</th></tr></thead><tbody>${rows}</tbody></table></div>
            <p class="st-note">${note}Gold: 100 und mehr, Rot: überworfen, Grün: Checkout.</p>`;
    }

    function mountBoards() {
        root.querySelectorAll('.gdt-board').forEach(el => {
            const side = +el.dataset.side;
            FcHeat.mount(el, FcHeat.points(row.data, side, leg), { label: `Heatmap von ${shortName(row.data.names[side])}` });
        });
    }

    function drawWide() {
        const d = row.data;
        const lw = d.legWinners || [];
        root.innerHTML = `<header class="st-head">
                <div class="st-head-text">${backLink()}<h1>${esc(shortName(d.names[0]))} gegen ${esc(shortName(d.names[1]))}</h1><p>${dayText(row.created_at)}, ${d.start} ${d.mode === 'single' ? 'Single Out' : 'Double Out'}, First to ${d.legsTarget} ${d.legsTarget === 1 ? 'Leg' : 'Legs'}, ${d.tm ? (row.kind === "fun" ? "Spiel im Spaßturnier" : "Turnierspiel") : kindText(row.kind)}${row.has_darts ? ', mit Autodarts' : ''}</p></div>
                <div class="st-head-actions">${lw.length > 1 ? '<span class="st-mute st-small">Werte und Heatmaps für</span>' : ''}${legChips()}</div>
            </header>
            <div class="gdt-vs">
                ${playerCard(d, 0)}
                <div class="gdt-mid"><strong>${(d.legs || [0, 0])[0]} : ${(d.legs || [0, 0])[1]}</strong><small>Legs</small>
                    <div class="gdt-legs">${lw.map((w, k) => `<div><i class="${w === 0 ? 'w' : ''}"></i>Leg ${k + 1}<i class="${w === 1 ? 'w' : ''}"></i></div>`).join('')}</div>
                    ${lw.length ? '<small class="gdt-mnote">Grüner Punkt: wer das Leg gewonnen hat</small>' : ''}</div>
                ${playerCard(d, 1)}
            </div>
            <section class="st-card" aria-labelledby="gdt-v-h"><div class="st-card-head"><h2 id="gdt-v-h">Verlauf</h2><span>jede Aufnahme mit den drei Darts</span></div>${visitTable(d)}</section>`;
        mountBoards();
    }

    function drawPhone() {
        const d = row.data;
        const a = values(d, 0, leg), b = values(d, 1, leg);
        const sides = [0, 1];
        root.innerHTML = `<div class="gdt-m">
            <div>${backLink()}<h1>${esc(shortName(d.names[0]))} gegen ${esc(shortName(d.names[1]))}</h1><p class="gdt-sub">${dayText(row.created_at)}, ${d.start} ${d.mode === 'single' ? 'Single Out' : 'Double Out'}, ${d.tm ? (row.kind === "fun" ? "Spiel im Spaßturnier" : "Turnierspiel") : kindText(row.kind)}${row.has_darts ? ', mit Autodarts' : ''}</p></div>
            <div class="gdt-mscore">${sides.map(i => `<div>${FcHeat.avatar(d.names[i], 48)}<span>${esc(shortName(d.names[i]))}</span><small>Ø ${de(values(d, i, 0).avg)}</small></div>`).join(`<strong>${(d.legs || [0, 0])[0]} : ${(d.legs || [0, 0])[1]}</strong>`)}</div>
            <section class="st-card" aria-labelledby="gdt-h-h">
                <div class="st-card-head"><h2 id="gdt-h-h">Heatmap</h2></div>
                <div class="fh-seg" role="group" aria-label="Spieler">${sides.map(i => `<button type="button" data-pside="${i}" aria-pressed="${phoneSide === i}">${FcHeat.avatar(d.names[i], 22)}${esc(shortName(d.names[i]))}</button>`).join('')}</div>
                ${legChips().replace('Alle Legs', 'Alle')}
                ${heatBlock(d, phoneSide, 'gdt-heat-m')}
            </section>
            <section class="st-card" aria-labelledby="gdt-v-h"><div class="st-card-head"><h2 id="gdt-v-h">Verlauf</h2></div>${visitTable(d)}</section>
            <section class="st-card" aria-labelledby="gdt-w-h"><div class="st-card-head"><h2 id="gdt-w-h">Werte</h2><span>${esc(shortName(d.names[0]))} : ${esc(shortName(d.names[1]))}</span></div>
                <div class="gdt-mvals">${[['Average', de(a.avg), de(b.avg)], ['First 9', a.f9 != null ? de(a.f9) : '–', b.f9 != null ? de(b.f9) : '–'], ['Checkout', a.coTry ? `${a.coHit} / ${a.coTry}` : '–', b.coTry ? `${b.coHit} / ${b.coTry}` : '–'], ['Höchstes Finish', a.hf || '–', b.hf || '–'], ['100+ Aufnahmen', a.t100, b.t100], ['180er', a.t180, b.t180], ['Darts', a.darts, b.darts]].map(r => `<div><span>${r[0]}</span><b>${r[1]}</b><b>${r[2]}</b></div>`).join('')}</div></section>
        </div>`;
        mountBoards();
    }

    function drawNone() {
        root.innerHTML = `<header class="st-head"><div class="st-head-text">${backLink()}<h1>${hist ? `${esc(hist.player_name)} gegen ${esc(hist.opponent_name)}` : 'Spieldetails'}</h1>${hist ? `<p>${dayText(hist.created_at)}, ${hist.legs_won} : ${hist.legs_lost} Legs, Ø ${de(hist.avg_game || 0)}</p>` : ''}</div></header>
            <section class="st-card"><p class="st-empty">${hist ? 'Für dieses Spiel gibt es keine Spieldetails. Sie werden für Spiele ab Ende Dezember 2026 gespeichert, mit Autodarts auch mit Heatmap.' : 'Dieses Spiel wurde nicht gefunden.'}</p></section>`;
    }

    function draw() {
        if (!row) { drawNone(); return; }
        mqWide.matches ? drawWide() : drawPhone();
    }

    root.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.leg != null) { leg = +b.dataset.leg; if (leg) verlaufLeg = leg; }
        else if (b.dataset.vleg != null) verlaufLeg = +b.dataset.vleg;
        else if (b.dataset.pside != null) phoneSide = +b.dataset.pside;
        else return;
        draw();
    });
    mqWide.addEventListener('change', () => { if (row) draw(); });

    async function load() {
        FcHeat.css();
        root.innerHTML = '<p class="st-empty">Lade Spieldetails…</p>';
        const id = q.get('id'), h = q.get('h');
        try {
            const [{ data: pl }, res, tr] = await Promise.all([
                supa.from('players').select('id,name,avatar_url'),
                id ? supa.from('game_details').select('*').eq('id', id).maybeSingle()
                   : h ? supa.from('game_details').select('*').contains('history_ids', [String(h)]).limit(1).maybeSingle()
                       : Promise.resolve({ data: null }),
                q.get('t') ? supa.from('tournaments').select('id,name').eq('id', q.get('t')).maybeSingle() : Promise.resolve({ data: null })
            ]);
            tourn = tr && tr.data ? tr.data : null;
            players = pl || [];
            row = res && !res.error ? res.data : null;
            if (!row && h) {
                const { data } = await supa.from('game_history').select('id,created_at,player_name,opponent_name,legs_won,legs_lost,avg_game').eq('id', h).maybeSingle();
                hist = data || null;
            }
            if (row) {
                // the profile's player on the left
                const pid = q.get('p');
                const i = pid ? (row.data.pids || []).indexOf(String(pid)) : -1;
                if (i === 1) flip(row.data);
            }
        } catch (e) { console.error('Spieldetails:', e); }
        draw();
    }
    // swaps the two sides (the profile's player goes left)
    function flip(d) {
        const sw = a => Array.isArray(a) ? [a[1], a[0]] : a;
        d.names = sw(d.names); d.pids = sw(d.pids); d.legs = sw(d.legs); d.stats = sw(d.stats);
        if (typeof d.winner === 'number') d.winner = 1 - d.winner;
        if (Array.isArray(d.legWinners)) d.legWinners = d.legWinners.map(w => 1 - w);
        (d.visits || []).forEach(v => { v[1] = 1 - v[1]; });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
