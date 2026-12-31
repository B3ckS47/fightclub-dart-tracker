// ── TOURNAMENT SUMMARY, DESKTOP ──
// From 1024px tournament-summary.html shows a finished tournament as:
//  - a podium with the faces of the first three (or the final standing when
//    the tournament was closed early)
//  - the highlights (best average, best finish, most 180s) when games were saved
//  - every game in play order, grouped by round, with legs and averages
//  - on the side every player's record and the way to the bracket
// Phones and tablets (mobile.css) get it one below the other; on a phone
// the games are a list instead of the table.
// The page loads and links the saved games as before; this file draws its state
// (T, parts, ms and linkGames()) after every render() of the page.
(function () {
    'use strict';

    const mq = window.matchMedia('(max-width: 767px)');   // phone: the games as a list
    const esc = FcTn.esc;
    const fmt = n => Number(n).toFixed(2).replace('.', ',');

    let playerOf = new Map();
    let loadedFor = null;
    let det = new Map(), detFor = null;   // saved game details per match (FcTn.details)

    const P = () => (typeof parts !== 'undefined' ? parts : []);
    const M = () => (typeof ms !== 'undefined' ? ms : []);
    const pt = id => (typeof part === 'function' ? part(id) : null);
    const face = (p, cls, label) => FcTn.face({ name: label || (p ? p.name : ''), player: p ? playerOf.get(p.id) || FcTn.player(p.player_id) : null, cls });

    function ensure() {
        let el = document.querySelector('.tn-sum');
        if (!el) {
            el = document.createElement('div');
            el.className = 'tn tn-sum';
            el.addEventListener('click', e => {
                if (e.target.closest('[data-act="delete"]') && typeof removeTournament === 'function') { removeTournament(); return; }
                // a game with saved details opens them (the whole row is the link)
                const row = e.target.closest('[data-href]');
                if (row && !e.target.closest('a')) location.href = row.dataset.href;
            });
            document.querySelector('.app-wrapper').appendChild(el);
        }
        return el;
    }

    const specs = t => [
        t.mode === 'swiss' ? (tournIsInstant(t) ? 'Sofortige Paarung' : 'In Runden') : null,
        t.game_type === 'doubles' ? 'Doppel' : 'Einzel',
        `${t.start_score || 501} ${t.checkout === 'single' ? 'Single Out' : 'Double Out'}`,
        t.legs ? `First to ${t.legs} ${t.legs === 1 ? 'Leg' : 'Legs'}` : null
    ].filter(Boolean).join(', ');
    const MODE = { swiss: 'Swiss', ko: 'K.O.', bounty: 'Bounty Hunter' };

    // placeholder until the tournament is loaded (the phone page is hidden by desktop.css from the start)
    function skeleton(el) {
        el.innerHTML = '<header class="tn-head"><div class="tn-head-text"><h1>&nbsp;</h1><div class="tn-line"><span class="tn-mute">Lade Turnier…</span></div></div></header>'
            + '<div class="tn-grid"><section class="tn-card st-skel" style="height:420px"></section><aside class="tn-side"><section class="tn-card st-skel" style="height:300px"></section></aside></div>';
    }
    function draw() {
        const t = typeof T !== 'undefined' ? T : null;
        document.documentElement.classList.add('fc-ts');
        if (!t) { skeleton(ensure()); return; }
        document.title = `FlightClub · ${t.name}`;

        const link = typeof linkGames === 'function' ? linkGames() : new Map();
        const played = typeof playedMatches === 'function' ? playedMatches() : [];
        const byes = M().filter(m => m.status === 'done' && m.p1_id && !m.p2_id);
        const early = t.status === 'finished' && t.closed_by && !M().some(m => m.bracket === 'final' && m.status === 'done');
        const pod = typeof derivePodium === 'function' ? derivePodium() : { first: null, second: null, thirds: [] };
        const teams = t.game_type === 'doubles';
        const real = P().filter(p => !p.is_bye);
        const hasLegs = [...link.values()].some(g => g.w && g.w.legs_won != null);
        const when = new Date(t.finished_at || t.created_at).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

        // record of everybody from the games
        const rec = new Map(real.map(p => [p.id, { p, w: 0, l: 0, avgs: [], out: null }]));
        played.forEach(m => {
            const loser = m.loser_id || (m.p1_id === m.winner_id ? m.p2_id : m.p1_id);
            const w = rec.get((pt(m.winner_id) || {}).id), l = rec.get((pt(loser) || {}).id);
            if (w) w.w++;
            if (l) { l.l++; l.out = m; }
            const g = link.get(m.id);
            if (g && g.w && w) w.avgs.push(+g.w.avg_game);
            if (g && g.l && l) l.avgs.push(+g.l.avg_game);
        });
        const place = new Map();
        [pod.first, pod.second, ...(pod.thirds || [])].forEach((p, i) => { if (p && !place.has(p.id)) place.set(p.id, i < 2 ? i + 1 : 3); });
        const order = [...rec.values()].sort((a, b) => (place.get(a.p.id) || 99) - (place.get(b.p.id) || 99)
            || (t.mode === 'ko' ? ((b.out ? b.out.round : 99) - (a.out ? a.out.round : 99)) : 0)
            || b.w - a.w || a.l - b.l || (a.p.seed || 0) - (b.p.seed || 0));

        // ── header ──
        const head = `<header class="tn-head">
            <div class="tn-head-text">
                <a class="fc-crumb" href="tournaments.html"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Turniere</span></a>
                <h1>${esc(t.name)}</h1>
                <div class="tn-line">
                    <span class="tn-chip${t.status === 'active' ? ' tn-chip--live' : ''}">${t.status === 'active' ? 'Läuft' : early ? 'Vorzeitig geschlossen' : 'Abgeschlossen'}</span>
                    <span class="tn-chip tn-chip--blue">${esc(MODE[t.mode] || t.mode)}</span>
                    ${t.is_official === false ? '<span class="tn-chip">Spaß</span>' : '<span class="tn-chip tn-chip--gold">Offiziell</span>'}
                    <span>${esc(when)}, ${esc(specs(t))}</span>
                </div>
            </div>
            <div class="tn-stats"><div><small>${teams ? 'Teams' : 'Spieler'}</small><b>${real.length}</b></div><div><small>Partien</small><b>${played.length}</b></div></div>
        </header>`;

        // ── podium ──
        let podium;
        if (pod.first) {
            const step = (p, n, note) => p ? `<div class="tn-pod tn-pod--${n}">
                    <div class="tn-pod-who">${face(p, n === 1 ? 'tn-av--lg' : 'tn-av--md')}<b>${esc(p.name)}</b><small>${esc(note)}</small></div>
                    <div class="tn-pod-step" aria-label="Platz ${n}"><span class="tn-pod-medal tn-medal tn-medal--${n}"></span></div>
                </div>` : `<div class="tn-pod tn-pod--${n} is-empty"><div class="tn-pod-who"></div><div class="tn-pod-step" aria-label="Platz ${n}"><span class="tn-pod-medal tn-medal tn-medal--${n}"></span></div></div>`;
            const r1 = rec.get(pod.first.id);
            const thirds = pod.thirds || [];
            podium = `<section class="tn-card tn-podium-card tn-podium-card--stage" aria-label="Podium">
                <div class="tn-podium">
                    ${step(pod.second, 2, pod.hasFinal ? 'Finale verloren' : 'Zweiter')}
                    ${step(pod.first, 1, r1 ? `Turniersieger, ${r1.w} ${r1.w === 1 ? 'Sieg' : 'Siege'}${r1.l ? `, ${r1.l} ${r1.l === 1 ? 'Niederlage' : 'Niederlagen'}` : ''}` : 'Turniersieger')}
                    ${thirds.length > 1
                        ? `<div class="tn-pod tn-pod--3"><div class="tn-pod-who tn-pod-two">${thirds.map(p => `<div>${face(p, 'tn-av--md')}<b>${esc(p.name)}</b></div>`).join('')}<small>Halbfinale verloren</small></div><div class="tn-pod-step" aria-label="Platz 3"><span class="tn-pod-medal tn-medal tn-medal--3"></span></div></div>`
                        : step(thirds[0], 3, t.mode === 'ko' ? 'Halbfinale verloren' : 'Dritter')}
                </div>
            </section>`;
        } else {
            podium = `<section class="tn-card" aria-labelledby="tn-end-h">
                <div class="tn-card-head"><h2 id="tn-end-h">Endstand</h2><span>${early ? `Geschlossen von ${esc(t.closed_by)}, ohne Finale` : ''}</span></div>
                <table class="tn-table tn-table--rank"><thead><tr><th scope="col" style="width:10%">Platz</th><th scope="col">Spieler</th><th scope="col" style="width:16%;text-align:center">Siege</th><th scope="col" style="width:18%;text-align:center">Niederlagen</th></tr></thead>
                <tbody>${order.map((r, i) => `<tr><td class="tn-pl">${i + 1}</td><td><span class="tn-who">${face(r.p)}<span>${esc(r.p.name)}</span></span></td><td class="num">${r.w}</td><td class="num">${r.l}</td></tr>`).join('')}</tbody></table>
            </section>`;
        }

        // ── highlights ──
        const rows = []; link.forEach(({ w, l }) => { if (w) rows.push(w); if (l) rows.push(l); });
        const tiles = [];
        const bestAvg = rows.reduce((a, r) => (+r.avg_game > (a ? +a.avg_game : 0) ? r : a), null);
        if (bestAvg) tiles.push(['Höchster Average', fmt(bestAvg.avg_game), `${bestAvg.player_name} gegen ${bestAvg.opponent_name}`]);
        const bestFin = rows.reduce((a, r) => (r.highest_finish > (a ? a.highest_finish : 0) ? r : a), null);
        if (bestFin) tiles.push(['Höchstes Finish', String(bestFin.highest_finish), `${bestFin.player_name} gegen ${bestFin.opponent_name}`]);
        const e180 = {}; rows.forEach(r => { if (r.one_eighties > 0) e180[r.player_name] = (e180[r.player_name] || 0) + r.one_eighties; });
        const max180 = Math.max(0, ...Object.values(e180));
        if (max180) tiles.push(['Meiste 180er', String(max180), Object.keys(e180).filter(n => e180[n] === max180).join(', ')]);
        const why = teams ? 'Doppel werden nicht in der Einzelstatistik gespeichert, deshalb gibt es hier keine Averages.'
            : t.is_official === false ? 'Spaßturniere werden nicht in der Statistik gespeichert, deshalb gibt es hier keine Averages.'
            : 'Zu den Partien dieses Turniers wurde keine Statistik gefunden.';
        const highlights = tiles.length
            ? `<section class="tn-tiles" aria-label="Highlights">${tiles.map(([label, value, who]) => `<div class="tn-tile"><small>${label}</small><b>${esc(value)}</b><span>${esc(who)}</span></div>`).join('')}</section>`
            : `<p class="tn-note">${why}</p>`;

        // ── games ──
        const maxR = Math.max(0, ...M().filter(m => m.bracket !== 'losers').map(m => m.round));
        const rName = r => { const d = maxR - r; return d === 0 ? 'Finale' : d === 1 ? 'Halbfinale' : d === 2 ? 'Viertelfinale' : d === 3 ? 'Achtelfinale' : `Runde ${r}`; };
        const tag = m => t.mode === 'ko' ? '' : m.bracket === 'final' ? '<span class="tn-chip tn-chip--gold">Finale</span>' : m.bracket === 'losers' ? '<span class="tn-chip tn-chip--lose">Loser-Pool</span>' : t.mode === 'swiss' ? '<span class="tn-chip tn-chip--win">Winner-Pool</span>' : '';
        const side = (m, id, win) => { const p = pt(id); const label = typeof teamLabel === 'function' ? teamLabel(m, id) : (p || {}).name; return `<span class="tn-who${win ? '' : ' is-lose'}">${face(p, 'tn-av--sm', label)}<span>${esc(label)}</span></span>`; };
        const gameRow = (m, no) => {
            const g = link.get(m.id);
            const loser = m.loser_id || (m.p1_id === m.winner_id ? m.p2_id : m.p1_id);
            const d = det.get(String(m.id));
            const href = d ? FcTn.detailHref(d, (pt(m.winner_id) || {}).player_id, t.id) : '';
            return `<tr class="${[m.bracket === 'final' ? 'is-final' : '', d ? 'st-row-link' : ''].filter(Boolean).join(' ')}"${d ? ` data-href="${esc(href)}"` : ''}>
                <td class="tn-pl">${no}</td>
                <td>${side(m, m.winner_id, true)}</td>
                ${hasLegs ? `<td class="tn-score">${g && g.w ? `${g.w.legs_won} : ${g.w.legs_lost}` : '–'}</td>` : '<td class="tn-mute tn-score">schlägt</td>'}
                <td>${side(m, loser, false)}</td>
                ${hasLegs ? `<td class="tn-avg">${g && g.w ? fmt(g.w.avg_game) : '–'}</td><td class="tn-avg">${g && g.l ? fmt(g.l.avg_game) : '–'}</td>` : ''}
                <td style="text-align:right"><span class="tn-gd">${tag(m)}${d ? `<a class="tn-gd-link" href="${esc(href)}" title="Spieldetails${d.darts ? ' mit Heatmap' : ''}" aria-label="Spieldetails ansehen">${d.darts ? `<span class="st-adi">${FcTn.AD_ICON}</span>` : 'Details'}</a>` : ''}</span></td>
            </tr>`;
        };
        const byeRow = m => `<tr class="is-bye"><td></td><td colspan="${hasLegs ? 6 : 4}"><span class="tn-who">${face(pt(m.p1_id), 'tn-av--sm')}<span>${esc(typeof pName === 'function' ? pName(m.p1_id) : '')}</span><span class="tn-mute">hat ein Freilos</span></span></td></tr>`;
        let body;
        const instant = t.mode === 'swiss' && tournIsInstant(t);
        if (instant || t.mode === 'bounty') {
            body = byes.map(byeRow).join('') + played.map((m, i) => gameRow(m, i + 1)).join('');
        } else {
            const rounds = [...new Set([...played.map(m => m.round), ...byes.map(m => m.round)])].sort((a, b) => a - b);
            let n = 0;
            body = rounds.map(r => `<tr class="tn-round"><th colspan="${hasLegs ? 7 : 5}" scope="colgroup">${t.mode === 'ko' ? rName(r) : `Runde ${r}`}</th></tr>`
                + played.filter(m => m.round === r).map(m => gameRow(m, ++n)).join('')
                + byes.filter(m => m.round === r).map(byeRow).join('')).join('');
        }
        let phoneGames = '';
        // phone: winner left, legs in the middle, loser right, averages below the names
        if (mq.matches && (played.length || byes.length)) {
            const pside = (m, id, win, g) => { const p = pt(id); const label = typeof teamLabel === 'function' ? teamLabel(m, id) : (p || {}).name; return `<span class="tn-gl-side${win ? '' : ' is-lose'}">${face(p, 'tn-av--sm', label)}<span><b>${esc(label)}</b>${g ? `<small>Ø ${fmt(g.avg_game)}</small>` : ''}</span></span>`; };
            const gl = (m, no) => {
                const g = link.get(m.id) || {};
                const loser = m.loser_id || (m.p1_id === m.winner_id ? m.p2_id : m.p1_id);
                const d = det.get(String(m.id));
                const href = d ? FcTn.detailHref(d, (pt(m.winner_id) || {}).player_id, t.id) : '';
                return `<li class="tn-gl${teams ? ' tn-gl--team' : ''}${m.bracket === 'final' ? ' is-final' : ''}${d ? ' tn-gl--link' : ''}"${d ? ` data-href="${esc(href)}"` : ''}><span class="tn-pl">${no}</span>${pside(m, m.winner_id, true, g.w)}<b class="tn-gl-score">${hasLegs && g.w ? `${g.w.legs_won} : ${g.w.legs_lost}` : teams ? '<span class="tn-gl-won" role="img" aria-label="Sieger">✓</span>' : '<span class="tn-mute">schlägt</span>'}${d ? `<a class="tn-gl-det" href="${esc(href)}">${d.darts ? `<span class="st-adi">${FcTn.AD_ICON}</span>` : ''}Details</a>` : ''}</b>${pside(m, loser, false, g.l)}</li>`;
            };
            const glBye = m => `<li class="tn-gl is-bye"><span class="tn-pl"></span><span class="tn-who">${face(pt(m.p1_id), 'tn-av--sm')}<span><b>${esc(typeof pName === 'function' ? pName(m.p1_id) : '')}</b> <span class="tn-mute">hat ein Freilos</span></span></span></li>`;
            let items;
            if (instant || t.mode === 'bounty') items = byes.map(glBye).join('') + played.map((m, i) => gl(m, i + 1)).join('');
            else {
                const rounds = [...new Set([...played.map(m => m.round), ...byes.map(m => m.round)])].sort((a, b) => a - b);
                let n = 0;
                items = rounds.map(r => `<li class="tn-gl-round">${t.mode === 'ko' ? rName(r) : `Runde ${r}`}</li>`
                    + played.filter(m => m.round === r).map(m => gl(m, ++n)).join('')
                    + byes.filter(m => m.round === r).map(glBye).join('')).join('');
            }
            phoneGames = `<ul class="tn-glist">${items}</ul>`;
        }
        const guessed = [...link.values()].some(x => !x.exact);
        const games = `<section class="tn-card" aria-labelledby="tn-games-h" style="padding:20px 12px 10px">
            <div class="tn-card-head" style="padding:0 12px"><h2 id="tn-games-h">Spielverlauf</h2><span>${played.length} ${played.length === 1 ? 'Partie' : 'Partien'}${mq.matches ? '' : ' in Spielreihenfolge'}</span></div>
            ${phoneGames ? phoneGames : ( played.length || byes.length ? `<div style="overflow-x:auto"><table class="tn-table tn-table--games">
                <thead><tr><th scope="col" style="width:6%">Nr.</th><th scope="col">Sieger</th><th scope="col" style="width:${hasLegs ? 11 : 10}%;text-align:center">${hasLegs ? 'Legs' : ''}</th><th scope="col">Verlierer</th>${hasLegs ? '<th scope="col" style="width:9%;text-align:right">Ø Sieger</th><th scope="col" style="width:11%;text-align:right">Ø Verlierer</th>' : ''}<th scope="col" style="width:14%"></th></tr></thead>
                <tbody>${body}</tbody></table></div>` : '<p class="tn-empty" style="padding:0 12px">Es wurden keine Partien gespielt.</p>')}
            ${guessed ? '<p class="tn-note" style="padding:0 12px">Die Averages älterer Turniere sind den Partien nach Zeitraum und Spielern zugeordnet.</p>' : ''}
        </section>`;

        // ── side: record of everybody ──
        const anyAvg = order.some(r => r.avgs.length);
        const placeTxt = r => place.get(r.p.id) === 1 ? 'Sieger' : place.get(r.p.id) === 2 ? 'Zweiter' : place.get(r.p.id) === 3 ? 'Dritter'
            : t.mode === 'ko' && r.out ? (rName(r.out.round).startsWith('Runde') ? `raus in ${rName(r.out.round)}` : `raus im ${rName(r.out.round)}`) : '';
        const record = `<section class="tn-card" aria-labelledby="tn-rec-h">
            <div class="tn-card-head"><h2 id="tn-rec-h" style="font-size:17px">Bilanz</h2><span>${anyAvg ? 'Siege : Niederlagen, Ø' : 'Siege : Niederlagen'}</span></div>
            <ul class="tn-people tn-record">${order.map(r => {
                const avg = r.avgs.length ? fmt(r.avgs.reduce((a, b) => a + b, 0) / r.avgs.length) : '';
                const pl = placeTxt(r);
                return `<li>${face(r.p)}<span>${esc(r.p.name)}${pl ? `<small class="${place.get(r.p.id) ? 'is-in' : ''}">${esc(pl)}</small>` : ''}</span><b>${r.w} : ${r.l}</b>${anyAvg ? `<em>${avg || '–'}</em>` : ''}</li>`;
            }).join('')}</ul>
        </section>`;
        const admin = typeof user !== 'undefined' && user && user.role === 'admin';
        const actions = `<div class="tn-actions"><a class="tn-btn tn-btn--ghost" href="tournament-view.html?id=${esc(t.id)}">Turnierplan ansehen</a>${admin ? '<button type="button" class="tn-btn tn-btn--danger" data-act="delete">Turnier löschen</button>' : ''}</div>`;

        // the podium plays its entrance once; later redraws keep the same node
        const host = ensure();
        const oldPod = host.querySelector('.tn-podium-card');
        const podKey = pod.first ? [pod.first, pod.second, ...(pod.thirds || [])].map(p => p ? p.id : '').join(',') : '';
        host.innerHTML = head + `<div class="tn-grid">
            <div class="tn-main">${podium}${highlights}${games}</div>
            <aside class="tn-side">${record}${actions}</aside>
        </div>`;
        const newPod = host.querySelector('.tn-podium-card');
        if (newPod && podKey) {
            if (oldPod && oldPod.dataset.key === podKey) {
                // keep the running entrance, but take over what changed inside (the
                // profile pictures arrive after the first draw)
                const fresh = newPod.querySelectorAll('.tn-pod-who');
                oldPod.querySelectorAll('.tn-pod-who').forEach((w, i) => { if (fresh[i] && w.innerHTML !== fresh[i].innerHTML) w.innerHTML = fresh[i].innerHTML; });
                newPod.replaceWith(oldPod);
            }
            else { newPod.dataset.key = podKey; newPod.classList.add('is-anim'); }
        }
        // the saved game details of the played matches (links above)
        const key = t.game_type === 'doubles' ? '' : played.map(m => m.id).join(',');
        if (key && key !== detFor && typeof supa !== 'undefined') {
            detFor = key;
            FcTn.details(supa, played.map(m => m.id)).then(found => { det = found; if (found.size) draw(); });
        }
    }

    async function loadExtra() {
        const t = typeof T !== 'undefined' ? T : null;
        if (!t || loadedFor === t.id || typeof supa === 'undefined') return;
        loadedFor = t.id;
        await FcTn.load(supa);
        playerOf = new Map(P().filter(p => p.player_id != null).map(p => [p.id, FcTn.player(p.player_id)]).filter(e => e[1]));
        draw();
    }

    function hook() {
        if (typeof window.render !== 'function' || window.render.__ts) return;
        const orig = window.render;
        const wrapped = function () {
            const r = orig.apply(this, arguments);
            try { draw(); loadExtra(); } catch (e) { console.error('Turnierauswertung (Desktop):', e); }
            return r;
        };
        wrapped.__ts = true;
        window.render = wrapped;
    }
    hook();
    mq.addEventListener('change', () => { try { draw(); } catch (e) {} });
    // the page may have drawn already before this file ran
    try { draw(); if (typeof T !== 'undefined' && T) loadExtra(); } catch (e) { console.error('Turnierauswertung (Desktop):', e); }
})();
