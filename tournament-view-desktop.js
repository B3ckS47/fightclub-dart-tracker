// ── TOURNAMENT VIEW, DESKTOP ──
// From 1024px tournament-view.html shows:
//  - Swiss: the open games as large cards with "Spiel starten", the table
//    (wins, losses, the run of results, pool) and the latest results
//  - K.O.: the bracket with avatars and lines, the game that is up as a
//    dark card with "Spiel starten", and every player with their state
// Phones and tablets (mobile.css) get the same parts one below the other;
// on a phone the bracket shows one round at a time with a round switch and
// the Swiss table becomes a list. Bounty Hunter keeps the page's own layout. The page loads and
// pairs as before; this file only draws its state (tournament, participants,
// matches) after every render() of the page.
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const mqPhone = window.matchMedia('(max-width: 767px)');
    let koRound = null, koFor = null;   // the round shown on a phone
    const $ = id => document.getElementById(id);
    const esc = FcTn.esc;

    let playerOf = new Map();   // participant id → player row (avatar)
    let legs = new Map();       // match id → { w, l } legs of winner and loser
    let legsFor = '';
    let det = new Map();        // match id → saved game details { id, darts } (FcTn.details)
    let extraFor = null;
    let showAllResults = false;

    const T = () => (typeof tournament !== 'undefined' ? tournament : null);
    const P = () => (typeof participants !== 'undefined' ? participants : []);
    const M = () => (typeof matches !== 'undefined' ? matches : []);
    const part = id => P().find(p => p.id === id) || null;
    const nameOf = (m, id) => (typeof matchTeamName === 'function' ? matchTeamName(m, id) : (part(id) || {}).name || '?');
    const isAdmin = () => typeof user !== 'undefined' && user && user.role === 'admin';

    function avatar(id, cls, label) {
        return FcTn.face({ name: label || (part(id) || {}).name || '', player: playerOf.get(id), cls });
    }
    const startLink = (m, cls, text) => {
        const joker = typeof jokerSideOf === 'function' && jokerSideOf(m);
        const attrs = typeof matchLinkAttrs === 'function' ? matchLinkAttrs(m) : 'href="#"';
        return `<a class="tn-btn ${cls}" ${attrs}>${joker ? 'Partner losen und starten' : (text || 'Spiel starten')}</a>`;
    };
    const ago = iso => {
        const t = Date.parse(iso);
        if (!t) return '';
        const min = Math.round((Date.now() - t) / 60000);
        if (min < 2) return 'eben';
        if (min < 60) return `vor ${min} Min.`;
        if (min < 24 * 60) return `vor ${Math.round(min / 60)} Std.`;
        return new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
    };
    const fmtSpecs = t => [
        t.game_type === 'doubles' ? 'Doppel' : 'Einzel',
        `${t.start_score || 501} ${t.checkout === 'single' ? 'Single Out' : 'Double Out'}`,
        t.legs ? `First to ${t.legs} ${t.legs === 1 ? 'Leg' : 'Legs'}` : null
    ].filter(Boolean).join(', ');
    const played = () => M().filter(m => m.status === 'done' && m.p1_id && m.p2_id);
    const openOnes = list => list.filter(m => m.status !== 'done' && m.p1_id && m.p2_id)
        .sort((a, b) => (b.status === 'active') - (a.status === 'active') || (a.bracket === 'final') - (b.bracket === 'final') || a.round - b.round || a.match_number - b.match_number);

    // ── EXTRA DATA: avatars and leg results ──
    async function loadExtra() {
        const t = T();
        if (!t || typeof supa === 'undefined') return;
        if (extraFor !== t.id) {
            extraFor = t.id;
            const [{ data: tp }] = await Promise.all([
                supa.from('tournament_participants').select('id, player_id').eq('tournament_id', t.id),
                FcTn.load(supa)
            ]);
            playerOf = new Map((tp || []).filter(p => p.player_id != null).map(p => [p.id, FcTn.player(p.player_id)]).filter(e => e[1]));
        }
        const ids = played().map(m => m.id);
        const key = ids.join(',');
        if (ids.length && key !== legsFor && t.game_type !== 'doubles') {
            legsFor = key;
            FcTn.details(supa, ids).then(found => { det = found; if (found.size) draw(); });
            try {
                const { data: gh } = await supa.from('game_history').select('tournament_match_id, player_name, legs_won, legs_lost').in('tournament_match_id', ids);
                legs = new Map();
                played().forEach(m => {
                    const w = (part(m.winner_id) || {}).name;
                    const row = (gh || []).find(r => r.tournament_match_id === m.id && r.player_name === w);
                    if (row && row.legs_won != null) legs.set(m.id, { w: row.legs_won, l: row.legs_lost });
                });
            } catch (e) { /* no leg results, the bracket shows winners only */ }
        }
        draw();
    }

    // ── FRAME ──
    function ensure() {
        let el = document.querySelector('.tn-view');
        if (!el) {
            el = document.createElement('div');
            el.className = 'tn tn-view';
            el.addEventListener('click', e => {
                const a = e.target.closest('[data-act]');
                if (!a) {
                    // a played game with saved details opens them
                    const g = e.target.closest('[data-href]');
                    if (g && !e.target.closest('a')) location.href = g.dataset.href;
                    return;
                }
                const act = a.dataset.act;
                if (act === 'close' && typeof closeTournament === 'function') closeTournament();
                else if (act === 'delete' && typeof removeTournament === 'function') removeTournament();
                else if (act === 'results') { showAllResults = !showAllResults; draw(); }
                else if (act === 'round') { koRound = Number(a.dataset.r); draw(); const b = document.querySelector(`.tn-rounds [data-r="${koRound}"]`); if (b) b.focus(); }
            });
            document.querySelector('.app-wrapper').appendChild(el);
        }
        return el;
    }

    function header(t, right) {
        const running = t.status === 'active';
        return `<header class="tn-head">
            <div class="tn-head-text">
                <a class="fc-crumb" href="tournaments.html"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Turniere</span></a>
                <h1>${esc(t.name)}</h1>
                <div class="tn-line">
                    <span class="tn-chip ${running ? 'tn-chip--live' : ''}">${running ? 'Läuft' : 'Abgeschlossen'}</span>
                    <span class="tn-chip tn-chip--blue">${t.mode === 'swiss' ? 'Swiss' : 'K.O.'}</span>
                    ${t.is_official === false ? '<span class="tn-chip">Spaß</span>' : '<span class="tn-chip tn-chip--gold">Offiziell</span>'}
                    <span>${esc(rulesLine(t))}</span>
                </div>
            </div>
            ${right}
        </header>`;
    }
    const rulesLine = t => t.mode === 'swiss'
        ? `${t.pairing === 'instant' ? 'Sofortige Paarung' : 'In Runden'}, nach 2 Niederlagen raus, ${fmtSpecs(t)}`
        : fmtSpecs(t);

    function actions(t) {
        const b = [];
        if (t.status === 'finished' && !(typeof user !== 'undefined' && user && user.role === 'ipad')) b.push(`<a class="tn-btn tn-btn--solid" href="tournament-summary.html?id=${esc(t.id)}">Zur Auswertung</a>`);
        if (isAdmin() && t.status === 'active') b.push('<button type="button" class="tn-btn tn-btn--ghost" data-act="close">Turnier schließen</button>');
        if (isAdmin()) b.push('<button type="button" class="tn-btn tn-btn--danger" data-act="delete">Turnier löschen</button>');
        return b.length ? `<div class="tn-actions">${b.join('')}</div>` : '';
    }

    function winnerCard(t) {
        const w = part(t.winner_id);
        if (!w) return '';
        return `<section class="tn-hero" aria-label="Turniersieger">
            <span class="tn-kicker"><span>Turniersieger</span><span>${esc(new Date(t.finished_at || Date.now()).toLocaleDateString('de-DE'))}</span></span>
            <div class="tn-hero-who">${avatar(w.id, 'tn-av--lg')}<div><b>${esc(w.name)}</b>${part(t.runner_up_id) ? `<small>vor ${esc(part(t.runner_up_id).name)}</small>` : ''}</div></div>
        </section>`;
    }

    // ── SWISS ──
    function swiss(t) {
        const ps = P();
        const done = played();
        const open = openOnes(M());
        const inCount = ps.filter(p => (p.losses || 0) < 2).length;
        const rec = id => { const p = part(id) || {}; return `${p.wins || 0} : ${p.losses || 0}`; };
        const busy = new Set(); open.forEach(m => { busy.add(m.p1_id); busy.add(m.p2_id); });
        const waiting = t.status === 'active' && t.pairing === 'instant' ? ps.filter(p => (p.losses || 0) < 2 && !busy.has(p.id)) : [];
        const poolChip = m => m.bracket === 'final' ? '<span class="tn-chip tn-chip--gold">Finale</span>' : m.bracket === 'losers' ? '<span class="tn-chip tn-chip--lose">Loser-Pool</span>' : '<span class="tn-chip tn-chip--win">Winner-Pool</span>';

        const cards = open.map((m, i) => `<article class="tn-match${i === 0 ? ' is-first' : ''}">
            <div class="tn-match-top">${poolChip(m)}<span>${t.pairing === 'instant' ? '' : `Runde ${m.round}`}</span></div>
            <div class="tn-match-vs">
                <div>${avatar(m.p1_id, 'tn-av--md', nameOf(m, m.p1_id))}<span style="min-width:0"><b>${esc(nameOf(m, m.p1_id))}</b><small>${rec(m.p1_id)}</small></span></div>
                <span>vs</span>
                <div>${avatar(m.p2_id, 'tn-av--md', nameOf(m, m.p2_id))}<span style="min-width:0"><b>${esc(nameOf(m, m.p2_id))}</b><small>${rec(m.p2_id)}</small></span></div>
            </div>
            ${startLink(m, i === 0 ? 'tn-btn--start' : '')}
        </article>`).join('');
        const waitText = waiting.length ? `${waiting.map(p => esc(p.name)).join(', ').replace(/, ([^,]*)$/, ' und $1')} ${waiting.length === 1 ? 'wartet' : 'warten'} auf einen Gegner` : '';

        // run of results per player in play order
        const key = m => t.pairing === 'instant' && m.finished_at ? Date.parse(m.finished_at) : m.round * 1e6 + ({ winners: 0, losers: 1, final: 2 }[m.bracket] || 0) * 1e3 + m.match_number;
        const history = M().filter(m => m.status === 'done' && m.p1_id).sort((a, b) => key(a) - key(b));
        const form = id => history.filter(m => m.p1_id === id || m.p2_id === id).map(m => !m.p2_id ? '<i class="is-b" title="Freilos">F</i>' : m.winner_id === id ? '<i class="is-w" title="Sieg">S</i>' : '<i title="Niederlage">N</i>').join('');
        const finalOpen = new Set(); open.filter(m => m.bracket === 'final').forEach(m => { finalOpen.add(m.p1_id); finalOpen.add(m.p2_id); });
        const sorted = ps.slice().sort((a, b) => (t.winner_id === b.id) - (t.winner_id === a.id) || (b.wins || 0) - (a.wins || 0) || (a.losses || 0) - (b.losses || 0) || (a.seed || 0) - (b.seed || 0));
        const pool = p => t.winner_id === p.id ? '<span class="tn-chip tn-chip--gold">Turniersieger</span>'
            : finalOpen.has(p.id) ? '<span class="tn-chip tn-chip--gold">Finale</span>'
            : (p.losses || 0) >= 2 ? '<span class="tn-chip">Ausgeschieden</span>'
            : (p.losses || 0) === 1 ? '<span class="tn-chip tn-chip--lose">Loser-Pool</span>' : '<span class="tn-chip tn-chip--win">Winner-Pool</span>';
        const table = `<table class="tn-table tn-table--rank">
            <thead><tr><th scope="col" style="width:7%">Platz</th><th scope="col" style="width:31%">Spieler</th><th scope="col" style="width:10%;text-align:center">Siege</th><th scope="col" style="width:14%;text-align:center">Niederlagen</th><th scope="col" style="width:18%">Verlauf</th><th scope="col" style="width:20%;text-align:right">Pool</th></tr></thead>
            <tbody>${sorted.map((p, i) => `<tr class="${(p.losses || 0) >= 2 && t.winner_id !== p.id ? 'is-out' : ''}">
                <td class="tn-pl">${i + 1}</td>
                <td style="font-weight:600"><span class="tn-who">${avatar(p.id)}<span>${esc(p.name)}</span></span></td>
                <td class="num">${p.wins || 0}</td><td class="num">${p.losses || 0}</td>
                <td><span class="tn-form">${form(p.id)}</span></td>
                <td style="text-align:right">${pool(p)}</td></tr>`).join('')}</tbody></table>`;

        const list = `<ul class="tn-rank-list">${sorted.map((p, i) => `<li class="${(p.losses || 0) >= 2 && t.winner_id !== p.id ? 'is-out' : ''}">
                <span class="tn-pl">${i + 1}</span>${avatar(p.id)}
                <span class="tn-rl-name"><b>${esc(p.name)}</b><span class="tn-form">${form(p.id)}</span></span>
                <span class="tn-rl-right"><b>${p.wins || 0} : ${p.losses || 0}</b>${pool(p)}</span></li>`).join('')}</ul>`;

        const newest = done.slice().sort((a, b) => (Date.parse(b.finished_at) || 0) - (Date.parse(a.finished_at) || 0) || b.round - a.round || b.match_number - a.match_number);
        const shown = showAllResults ? newest : newest.slice(0, 5);
        const feed = shown.map(m => {
            const lg = legs.get(m.id);
            const where = m.bracket === 'final' ? 'Finale' : m.bracket === 'losers' ? 'Loser-Pool' : 'Winner-Pool';
            const when = t.pairing === 'instant' ? ago(m.finished_at) : `Runde ${m.round}`;
            const d = det.get(String(m.id));
            const href = d ? FcTn.detailHref(d, (part(m.winner_id) || {}).player_id, t.id, true) : '';
            return `<li${d ? ` data-href="${esc(href)}"` : ''}><div>${avatar(m.winner_id, 'tn-av--sm', nameOf(m, m.winner_id))}<b>${esc(nameOf(m, m.winner_id))}</b><span class="tn-mute">schlägt</span>${avatar(m.loser_id, 'tn-av--sm', nameOf(m, m.loser_id))}<span>${esc(nameOf(m, m.loser_id))}</span>${lg ? `<b style="margin-left:auto">${lg.w} : ${lg.l}</b>` : ''}</div><small>${[where, when].filter(Boolean).join(', ')}${d ? ` <a class="tn-gd-link" href="${esc(href)}">${d.darts ? '<span class="st-adi" style="width:18px;height:18px;border-radius:5px;margin-right:4px">' + FcTn.AD_ICON + '</span>' : ''}Details</a>` : ''}</small></li>`;
        }).join('');

        const right = `<div class="tn-stats">${t.status === 'finished'
            ? `<div><small>${t.game_type === 'doubles' ? 'Teams' : 'Spieler'}</small><b>${ps.length}</b></div>`
            : `<div><small>Noch dabei</small><b>${inCount} von ${ps.length}</b></div>`}<div><small>Gespielt</small><b>${done.length}</b></div></div>`;
        const upper = t.status === 'finished'
            ? ''
            : `<section style="display:flex;flex-direction:column;gap:12px" aria-labelledby="tn-now-h">
                <div class="tn-card-head"><h2 id="tn-now-h">Jetzt dran</h2><span class="tn-wait">${waitText}</span></div>
                ${open.length ? `<div class="tn-open">${cards}</div>` : `<p class="tn-empty">${waiting.length > 1 ? 'Die nächste Partie wird gleich gepaart.' : 'Gerade ist keine Partie offen.'}</p>`}
            </section>`;
        return header(t, right) + upper + `<div class="tn-grid">
            <section class="tn-card" aria-labelledby="tn-table-h" style="padding:20px 12px 10px">
                <div class="tn-card-head" style="padding:0 12px"><h2 id="tn-table-h">Tabelle</h2><span>${mqPhone.matches ? 'Siege : Niederlagen' : 'S = Sieg, N = Niederlage, F = Freilos'}</span></div>
                ${mqPhone.matches ? list : `<div style="overflow-x:auto">${table}</div>`}
            </section>
            <aside class="tn-side">
                ${t.status === 'finished' ? winnerCard(t) : ''}
                <section class="tn-card" aria-labelledby="tn-res-h">
                    <h2 id="tn-res-h" style="font-size:17px">Letzte Ergebnisse</h2>
                    ${feed ? `<ul class="tn-feed">${feed}</ul>` : '<div class="fc-empty"><img src="img/empty/games.png" alt="" loading="lazy"><p>Noch keine Partie gespielt.</p></div>'}
                    ${newest.length > 5 ? `<button type="button" class="tn-link" data-act="results" style="border:0;background:none;padding:0;cursor:pointer;align-self:flex-start">${showAllResults ? 'Weniger anzeigen' : `Alle ${newest.length} Partien`}</button>` : ''}
                </section>
                ${actions(t)}
            </aside>
        </div>`;
    }

    // ── K.O. ──
    function ko(t) {
        const list = M().filter(m => m.bracket === 'winners' || m.bracket === 'final');
        const rounds = [...new Set(list.map(m => m.round))].sort((a, b) => a - b);
        const byRound = rounds.map(r => list.filter(m => m.round === r).sort((a, b) => a.match_number - b.match_number));
        const maxR = rounds.length ? rounds[rounds.length - 1] : 1;
        const rName = r => { const d = maxR - r; return d === 0 ? 'Finale' : d === 1 ? 'Halbfinale' : d === 2 ? 'Viertelfinale' : d === 3 ? 'Achtelfinale' : `Runde ${r}`; };
        const out = r => { const n = rName(r); return n.startsWith('Runde') ? `raus in ${n}` : `raus im ${n}`; };
        const open = openOnes(list);
        const now = open[0] || null;
        const where = m => { const ri = rounds.indexOf(m.round); return { ri, i: byRound[ri].indexOf(m) }; };
        const short = id => { const n = (part(id) || {}).name || '?'; return n.length > 12 ? n.slice(0, 11) + '…' : n; };
        // placeholder for an empty slot: the winner of the game that feeds it
        const feeder = (m, slot) => {
            const { ri, i } = where(m);
            if (ri <= 0) return null;
            const f = byRound[ri - 1][i * 2 + (slot === 2 ? 1 : 0)];
            return f && f.status !== 'done' ? (f.p1_id && f.p2_id ? `Sieger ${short(f.p1_id)} / ${short(f.p2_id)}` : 'offen') : null;
        };

        const regular = byRound.every((ms, k) => k === 0 || ms.length === Math.ceil(byRound[k - 1].length / 2));
        const small = !mq.matches;       // tablets: narrower boxes so three rounds fit
        const bmW = small ? 180 : 200, gap = small ? 32 : 48;
        const unit = 108, colW = bmW + gap;
        const center = (ri, i) => regular ? (i + 0.5) * unit * Math.pow(2, ri) : (i + 0.5) * unit;
        let height = 84;
        let html = '';
        const boxes = [];
        byRound.forEach((ms, ri) => ms.forEach((m, i) => {
            const top = center(ri, i) - 42, left = ri * colW;
            height = Math.max(height, top + 84);
            const lg = legs.get(m.id);
            const row = slot => {
                const id = slot === 1 ? m.p1_id : m.p2_id;
                if (!id) {
                    const ph = m.status === 'done' ? 'Freilos' : (feeder(m, slot) || 'offen');
                    return `<div class="tn-bm-row"><span class="tn-av tn-av--sm tn-av--open"></span><span class="tn-ph">${esc(ph)}</span><b></b></div>`;
                }
                const done = m.status === 'done' && m.p2_id;
                const win = done && m.winner_id === id;
                const score = lg ? (win ? lg.w : lg.l) : '';
                return `<div class="tn-bm-row${done ? (win ? ' is-win' : ' is-lose') : ''}">${avatar(id, 'tn-av--sm', nameOf(m, id))}<span>${esc(nameOf(m, id))}</span><b>${score}</b></div>`;
            };
            const isNow = now && m.id === now.id && t.status === 'active';
            const d = m.status === 'done' && det.get(String(m.id));
            const dl = d ? ` data-href="${esc(FcTn.detailHref(d, (part(m.winner_id) || {}).player_id, t.id, true))}" title="Spieldetails ansehen"` : '';
            const box = `<div class="tn-bm${isNow ? ' is-now' : ''}${m.bracket === 'final' ? ' is-final' : ''}${d ? ' tn-bm--link' : ''}"${dl} style="top:${top}px;left:${left}px;width:${bmW}px">${isNow ? '<span class="tn-bm-tag">Jetzt dran</span>' : ''}${d ? `<span class="tn-bm-det">${d.darts ? FcTn.AD_ICON : ''}Details</span>` : ''}${row(1)}${row(2)}</div>`;
            html += box;
            (boxes[ri] = boxes[ri] || []).push(box);
        }));
        if (regular) byRound.forEach((ms, ri) => {
            if (ri === byRound.length - 1) return;
            for (let k = 0; k * 2 + 1 < ms.length; k++) {
                const a = center(ri, k * 2), b = center(ri, k * 2 + 1), x = ri * colW + bmW;
                html += `<span class="tn-link-v" style="top:${a}px;left:${x}px;height:${b - a}px;width:${gap / 2}px"></span><span class="tn-link-h" style="top:${(a + b) / 2 - 1}px;left:${x + gap / 2}px;width:${gap / 2}px"></span>`;
            }
        });
        const width = Math.max(1, byRound.length) * colW - gap;
        const labels = `<div class="tn-bracket-labels" style="width:${width}px;gap:${gap}px;grid-template-columns:repeat(${byRound.length}, ${bmW}px)">${rounds.map(r => `<span class="${r === maxR ? 'is-final' : ''}">${rName(r)}</span>`).join('')}</div>`;

        // the game that is up, and what comes after it
        let hero = '';
        if (t.status === 'finished') hero = winnerCard(t);
        else if (now) {
            const { ri, i } = where(now);
            let next = 'Turniersieg';
            if (ri < byRound.length - 1) {
                const nm = byRound[ri + 1][Math.floor(i / 2)];
                const other = nm ? (i % 2 === 0 ? nm.p2_id : nm.p1_id) : null;
                const nr = rName(rounds[ri + 1]);
                next = other ? `${nr} gegen ${(part(other) || {}).name || '?'}` : nm ? `${nr} gegen ${feeder(nm, i % 2 === 0 ? 2 : 1) || 'offen'}` : nr;
            }
            hero = `<section class="tn-hero" aria-label="Jetzt dran">
                <span class="tn-kicker"><span>Jetzt dran</span><span>${esc(rName(now.round))}</span></span>
                <div class="tn-vs">
                    <div>${avatar(now.p1_id, 'tn-av--lg', nameOf(now, now.p1_id))}<b>${esc(nameOf(now, now.p1_id))}</b></div>
                    <span>vs</span>
                    <div>${avatar(now.p2_id, 'tn-av--lg', nameOf(now, now.p2_id))}<b>${esc(nameOf(now, now.p2_id))}</b></div>
                </div>
                <dl class="tn-rows">
                    <div><dt>Modus</dt><dd>${esc(`${t.start_score || 501}, ${t.checkout === 'single' ? 'Single Out' : 'Double Out'}`)}</dd></div>
                    <div><dt>Länge</dt><dd>${t.legs ? `First to ${t.legs} ${t.legs === 1 ? 'Leg' : 'Legs'}` : '–'}</dd></div>
                    <div><dt>Danach</dt><dd>${esc(next)}</dd></div>
                </dl>
                ${startLink(now, 'tn-btn--start')}
            </section>`;
        }
        const more = open.slice(1);
        const moreCard = more.length ? `<section class="tn-card"><h2 style="font-size:17px">Weitere offene Partien</h2>
            <ul class="tn-people">${more.map(m => `<li>${avatar(m.p1_id, 'tn-av--sm')}<span>${esc(nameOf(m, m.p1_id))} gegen ${esc(nameOf(m, m.p2_id))}</span>${startLink(m, 'tn-btn--small', 'Starten')}</li>`).join('')}</ul></section>` : '';

        // every player and how far they got
        const doneM = list.filter(m => m.status === 'done' && m.p1_id && m.p2_id);
        const lostIn = new Map(); doneM.forEach(m => lostIn.set(m.loser_id || (m.winner_id === m.p1_id ? m.p2_id : m.p1_id), m.round));
        const state = p => {
            if (t.winner_id === p.id) return ['Turniersieger', 'is-in'];
            if (lostIn.has(p.id)) return [out(lostIn.get(p.id)), ''];
            const o = list.find(m => m.status !== 'done' && (m.p1_id === p.id || m.p2_id === p.id));
            if (o && o.p1_id && o.p2_id) return [`${rName(o.round)} ${o.status === 'active' || (now && o.id === now.id) ? 'läuft' : 'offen'}`, 'is-now'];
            if (o) return [rName(o.round) === 'Finale' ? 'im Finale' : `wartet im ${rName(o.round)}`, 'is-in'];
            return ['weiter', 'is-in'];
        };
        const people = P().slice().sort((a, b) => (t.winner_id === b.id) - (t.winner_id === a.id) || (lostIn.has(a.id) ? 1 : 0) - (lostIn.has(b.id) ? 1 : 0) || (lostIn.get(b.id) || 0) - (lostIn.get(a.id) || 0) || (a.seed || 0) - (b.seed || 0));
        const still = P().filter(p => !lostIn.has(p.id)).length;
        const peopleCard = `<section class="tn-card" aria-labelledby="tn-people-h">
            <div class="tn-card-head"><h2 id="tn-people-h" style="font-size:17px">Teilnehmer</h2><span>${t.status === 'active' ? `${still} noch dabei` : `${P().length} Spieler`}</span></div>
            <ul class="tn-people">${people.map(p => { const [s, c] = state(p); return `<li>${avatar(p.id)}<span>${esc(p.name)}</span><small class="${c}">${esc(s)}</small></li>`; }).join('')}</ul>
        </section>`;

        // phone: one round at a time; the running round is chosen first
        let plan = `<div class="tn-bracket-wrap">${labels}<div class="tn-bracket" style="width:${width}px;height:${height}px">${html}</div></div>`;
        if (mqPhone.matches && rounds.length) {
            const stateOf = ms => ms.every(m => m.status === 'done') ? 'done' : ms.some(m => m.p1_id && m.p2_id && m.status !== 'done') ? 'now' : 'open';
            const auto = now ? now.round : (rounds.find((r, k) => stateOf(byRound[k]) !== 'done') || rounds[rounds.length - 1]);
            if (koFor !== t.id || !rounds.includes(koRound)) { koFor = t.id; koRound = auto; }
            const k = rounds.indexOf(koRound);
            const seg = `<div class="tn-rounds" role="group" aria-label="Runde">${rounds.map((r, j) => `<button type="button" data-act="round" data-r="${r}" aria-pressed="${r === koRound}"><i class="is-${stateOf(byRound[j])}" aria-hidden="true"></i>${esc(rName(r))}</button>`).join('')}</div>`;
            plan = seg + `<div class="tn-round-list">${(boxes[k] || []).join('')}</div>`;
        }

        const total = Math.max(list.filter(m => m.p1_id && m.p2_id || m.status !== 'done').length, doneM.length);
        const right = `<div class="tn-progress"><div><span>Fortschritt</span><b>${doneM.length} von ${total} Partien</b></div><span class="tn-bar"><i style="width:${total ? Math.round(doneM.length / total * 100) : 0}%"></i></span></div>`;
        return header(t, right) + `<div class="tn-grid">
            <section class="tn-card" aria-labelledby="tn-plan-h">
                <div class="tn-card-head"><h2 id="tn-plan-h">Turnierplan</h2><span>${mqPhone.matches ? (legs.size ? 'Ergebnis in Legs' : '') : legs.size ? 'Sieger rücken nach rechts, Ergebnis in Legs' : 'Sieger rücken nach rechts'}</span></div>
                ${plan}
            </section>
            <aside class="tn-side">${hero}${moreCard}${peopleCard}${actions(t)}</aside>
        </div>`;
    }

    // placeholder until the tournament is loaded (the phone page is hidden by desktop.css from the start)
    function skeleton(el) {
        el.innerHTML = '<header class="tn-head"><div class="tn-head-text"><h1>&nbsp;</h1><div class="tn-line"><span class="tn-mute">Lade Turnier…</span></div></div></header>'
            + '<div class="tn-grid"><section class="tn-card st-skel" style="height:420px"></section><aside class="tn-side"><section class="tn-card st-skel" style="height:300px"></section></aside></div>';
    }
    // ── DRAW ──
    function draw() {
        const t = T();
        // Bounty Hunter keeps the page's own layout
        const legacy = !!t && t.mode !== 'swiss' && t.mode !== 'ko';
        document.documentElement.classList.toggle('fc-tv-legacy', legacy);
        const on = !legacy;
        document.documentElement.classList.toggle('fc-tv', on);
        if (!on) { const v = document.querySelector('.tn-view'); if (v) v.remove(); return; }
        if (!t) { skeleton(ensure()); return; }
        document.title = `FlightClub · ${t.name}`;
        ensure().innerHTML = t.mode === 'swiss' ? swiss(t) : ko(t);
    }

    function hook() {
        if (typeof window.render !== 'function' || window.render.__tv) return;
        const orig = window.render;
        const wrapped = function () {
            const r = orig.apply(this, arguments);
            try { draw(); loadExtra(); } catch (e) { console.error('Turnieransicht (Desktop):', e); }
            return r;
        };
        wrapped.__tv = true;
        window.render = wrapped;
    }

    function init() {
        hook();
        mq.addEventListener('change', () => draw());
        mqPhone.addEventListener('change', () => draw());
        draw();
        if (T()) loadExtra();
    }
    hook();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
