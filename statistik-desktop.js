// ── STATISTICS, DESKTOP ──
// From 1024px dashboard.html (ranking) and player-profile.html (one player)
// get their own layout. Both read what database.js loads anyway: every player
// (players) and every saved game (rawHistory). A period switch (all, season,
// 3 months, 30 days) applies to everything on the page and is remembered for
// both pages.
//  - Ranking: top values, the ranking table (sortable), "your standing" and
//    the latest games of the club
//  - Profile: key figures, average over the last games, points per visit,
//    the games, the record against every opponent, more values, attendance
// Values counted from the visit totals (First 9, checkout quote, 60+/100+/140+,
// best leg) exist from December 2026 on; older games show none of them.
// Phones and tablets (mobile.css) get the same parts one below the other;
// on a phone the ranking and the games are lists instead of tables.
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const mqPhone = window.matchMedia('(max-width: 767px)');
    let rankAll = false;   // phone: the ranking shows the first eight until asked for all
    const html = document.documentElement;
    const PAGE = html.classList.contains('fc-p-player-profile') || /player-profile/.test(location.pathname) ? 'profile' : 'ranking';
    const CLS = PAGE === 'profile' ? 'fc-sp' : 'fc-sd';

    // the columns of game_history these pages show (database.js loads only these)
    window.FC_HISTORY_COLUMNS = 'id,created_at,player_id,player_name,opponent_name,is_win,avg_game,avg_pre_170,one_eighties,twenty_sixes,legs_won,legs_lost,high_finishes,highest_finish,scores_60,scores_100,scores_140,first9_avg,best_leg_visits,checkout_chances';

    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const de = (n, d = 2) => Number(n).toFixed(d).replace('.', ',');
    const pct = n => `${Math.round(n)} %`;
    const dayDe = iso => {
        const d = new Date(iso), now = new Date();
        const days = Math.floor((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
        if (days === 0) return 'heute';
        if (days === 1) return 'gestern';
        return d.toLocaleDateString('de-DE', days < 7 ? { weekday: 'short', day: 'numeric', month: 'numeric' } : { day: 'numeric', month: 'numeric', year: '2-digit' });
    };
    const user = () => window.loggedInUser || (() => { try { return JSON.parse(sessionStorage.getItem('fc47_user')); } catch (e) { return null; } })();
    const isAdmin = () => (user() || {}).role === 'admin';
    const P = () => (typeof players !== 'undefined' ? players : []);
    const H = () => (typeof rawHistory !== 'undefined' ? rawHistory : []);
    const byName = n => P().find(p => p.name === n) || null;

    function avatar(p, size, ring) {
        const name = p ? p.name : '?';
        const s = size || 28;
        const style = `width:${s}px;height:${s}px;font-size:${Math.max(9, Math.round(s * 0.36))}px${ring ? `;box-shadow:0 0 0 2px var(--bg-card),0 0 0 4px ${ring}` : ''}`;
        return `<span class="st-av" style="${style}">${p && p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="">` : esc(String(name).slice(0, 2).toUpperCase())}</span>`;
    }

    // ── PERIOD ──
    const PERIODS = [['all', 'Gesamt'], ['season', 'Saison'], ['3m', '3 Monate'], ['30d', '30 Tage']];
    let period = 'all';
    try { period = localStorage.getItem('fc47_statistik_period') || 'all'; } catch (e) {}
    if (!PERIODS.some(p => p[0] === period)) period = 'all';
    function fromDate(p) {
        const now = new Date();
        if (p === '30d') { const d = new Date(now); d.setDate(d.getDate() - 30); return d; }
        if (p === '3m') { const d = new Date(now); d.setMonth(d.getMonth() - 3); return d; }
        if (p === 'season') { const sept = new Date(now.getFullYear(), 8, 1); return now >= sept ? sept : new Date(now.getFullYear() - 1, 8, 1); }
        return null;
    }
    const inPeriod = rows => { const f = fromDate(period); return f ? rows.filter(h => new Date(h.created_at) >= f) : rows; };
    const periodText = () => ({ all: 'insgesamt', season: 'in dieser Saison', '3m': 'in den letzten 3 Monaten', '30d': 'in den letzten 30 Tagen' })[period];
    const seg = () => `<span class="st-seg" role="group" aria-label="Zeitraum">${PERIODS.map(([k, l]) => `<button type="button" data-period="${k}" aria-pressed="${k === period}">${l}</button>`).join('')}</span>`;

    // ── FIGURES OF A SET OF GAMES ──
    const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    function figures(rows) {
        const n = rows.length;
        const won = rows.filter(h => h.is_win).length;
        const withNew = rows.filter(h => h.checkout_chances != null);
        const chances = withNew.reduce((a, h) => a + (h.checkout_chances || 0), 0);
        const outs = withNew.reduce((a, h) => a + (h.legs_won || 0), 0);
        const f9 = rows.filter(h => h.first9_avg != null).map(h => +h.first9_avg);
        const legs = rows.filter(h => h.best_leg_visits);
        const sum = k => rows.reduce((a, h) => a + (+h[k] || 0), 0);
        return {
            n, won, lost: n - won,
            quote: n ? won / n * 100 : 0,
            avg: mean(rows.map(h => +h.avg_game || 0)),
            best: n ? Math.max(...rows.map(h => +h.avg_game || 0)) : null,
            pre170: mean(rows.filter(h => h.avg_pre_170).map(h => +h.avg_pre_170)),
            e180: sum('one_eighties'), e26: sum('twenty_sixes'),
            hf: sum('high_finishes'), finish: n ? Math.max(0, ...rows.map(h => +h.highest_finish || 0)) : 0,
            legsW: sum('legs_won'), legsL: sum('legs_lost'),
            newN: withNew.length,
            f9: mean(f9),
            coQuote: chances ? outs / chances * 100 : null, coOut: outs, coChances: chances,
            bestLeg: legs.length ? Math.min(...legs.map(h => +h.best_leg_visits)) : null,
            s60: withNew.reduce((a, h) => a + (h.scores_60 || 0), 0),
            s100: withNew.reduce((a, h) => a + (h.scores_100 || 0), 0),
            s140: withNew.reduce((a, h) => a + (h.scores_140 || 0), 0),
            s180new: withNew.reduce((a, h) => a + (h.one_eighties || 0), 0)
        };
    }
    const newest = rows => rows.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    const NEW_SINCE = 'Wird seit Dezember 2026 gezählt.';

    // ── FRAME ──
    let root = null;
    function ensure() {
        if (root && root.isConnected) return root;
        root = document.createElement('div');
        root.className = 'st';
        root.addEventListener('click', onClick);
        root.addEventListener('submit', onSubmit);
        root.addEventListener('change', e => { if (e.target.id === 'st-heat-pid') { heatPid = e.target.value; draw(); } });
        const cross = e => {
            const pt = e.target.closest && e.target.closest('.st-pt');
            const plot = pt && pt.closest('.st-plot');
            root.querySelectorAll('.st-plot.is-hover').forEach(p => { if (p !== plot) p.classList.remove('is-hover'); });
            if (plot) { plot.style.setProperty('--cx', pt.dataset.x + '%'); plot.classList.add('is-hover'); }
        };
        root.addEventListener('mouseover', cross);
        root.addEventListener('focusin', cross);
        root.addEventListener('mouseleave', () => root.querySelectorAll('.st-plot.is-hover').forEach(p => p.classList.remove('is-hover')), true);
        document.querySelector('.app-wrapper').appendChild(root);
        return root;
    }
    function onClick(e) {
        const b = e.target.closest('button, [data-href]');
        if (!b) return;
        if (b.dataset.period) {
            period = b.dataset.period;
            try { localStorage.setItem('fc47_statistik_period', period); } catch (x) {}
            draw();
        } else if (b.dataset.tab) { tab = b.dataset.tab; rankAll = false; draw(); }
        else if (b.dataset.view) { view = b.dataset.view; try { localStorage.setItem('fc47_statistik_view', view); } catch (x) {} draw(); }
        else if (b.dataset.kind) { heatKinds[b.dataset.kind] = !heatKinds[b.dataset.kind]; draw(); }
        else if (b.dataset.sort) {
            // phone chips pick a column, they don't flip it
            sortDir = sortKey === b.dataset.sort && !b.dataset.chip ? -sortDir : -1;
            sortKey = b.dataset.sort;
            draw();
        } else if (b.dataset.act === 'add') { adding = !adding; draw(); if (adding) { const i = root.querySelector('#st-new-name'); if (i) i.focus(); } }
        else if (b.dataset.act === 'all-games') { allGames = !allGames; draw(); }
        else if (b.dataset.act === 'rank-all') { rankAll = !rankAll; draw(); }
        else if (b.dataset.chartn) { chartN = b.dataset.chartn; try { localStorage.setItem('fc47_statistik_chart', chartN); } catch (x) {} draw(); }
        else if (b.dataset.act === 'del-game' && typeof deleteMatch === 'function') deleteMatch(b.dataset.id, b.dataset.pid);
        else if (b.dataset.act === 'del-player' && typeof deletePlayer === 'function') { const pl = current(); if (pl) deletePlayer(pl.id, pl.name); }
        else if (b.dataset.href && !e.target.closest('a')) location.href = b.dataset.href;
    }
    async function onSubmit(e) {
        e.preventDefault();
        const input = root.querySelector('#st-new-name');
        const reg = document.getElementById('reg-name');
        if (!input || !reg || typeof registerPlayer !== 'function' || !input.value.trim()) return;
        reg.value = input.value.trim();
        adding = false;
        await registerPlayer();
    }

    // ════════ RANKING ════════
    let tab = 'members', sortKey = 'rank', sortDir = -1, adding = false;

    function rankRows(list, rows) {
        return list.map(p => {
            const mine = rows.filter(h => h.player_id === p.id);
            const f = figures(mine);
            const form = newest(mine).slice(0, 5).reverse().map(h => h.is_win);
            return { p, f, form };
        });
    }
    const byRank = (a, b) => (b.f.n > 0) - (a.f.n > 0) || b.f.quote - a.f.quote || (b.f.avg || 0) - (a.f.avg || 0);

    // ── RANKING OR HEATMAP ──
    // The heatmap shows where one player's darts landed, from the game details
    // (game_details, sql/spieldetails.sql; heatmap.js draws it): every game
    // played with Autodarts, filtered by period and kind of game.
    let view = 'rank';
    try { const v = localStorage.getItem('fc47_statistik_view'); view = v === 'heat' || v === 'doubles' ? v : 'rank'; } catch (e) {}
    const viewSwitch = () => {
        const views = [['rank', 'Rangliste']].concat(window.FcHeat ? [['heat', 'Heatmap']] : [], [['doubles', 'Doppel']]);
        return `<span class="st-seg st-view" role="group" aria-label="Ansicht">${views.map(([k, l]) => `<button type="button" data-view="${k}" aria-pressed="${view === k}">${l}</button>`).join('')}</span>`;
    };
    let heatPid = null;
    const heatKinds = { official: true, fun: true, bot: true };
    let heatCache = { pid: null, rows: null };
    async function loadHeat(pid) {
        if (heatCache.pid === pid || typeof supa === 'undefined') return;
        heatCache = { pid, rows: null };
        try {
            const { data, error } = await supa.from('game_details').select('created_at,kind,data')
                .contains('player_ids', [String(pid)]).eq('has_darts', true)
                .order('created_at', { ascending: false }).limit(400);
            if (heatCache.pid !== pid) return;
            heatCache.rows = error ? [] : (data || []);
        } catch (e) { heatCache.rows = []; }
        draw();
    }
    const dartPts = n => n === 'DB' ? 50 : n === 'SB' || n === 'S25' ? 25 : /^[SDT]\d+$/.test(n) ? +n.slice(1) * ({ S: 1, D: 2, T: 3 })[n[0]] : 0;
    // darts thrown at a double: the rest before the dart was a double (or the bull)
    function doubleTries(data, side, acc) {
        if (data.mode === 'single') return;
        const rest = {};
        (data.visits || []).forEach(v => {
            if (v[1] !== side) return;
            let r = rest[v[0]] != null ? rest[v[0]] : (data.start || 501);
            if (Array.isArray(v[4])) {
                for (const d of v[4]) {
                    const name = String(d[2] || '');
                    if ((r > 1 && r <= 40 && r % 2 === 0) || r === 50) {
                        const t = r === 50 ? 'DB' : 'D' + (r / 2);
                        const a = acc[t] || (acc[t] = { h: 0, t: 0 });
                        a.t++;
                        if (name === t) a.h++;
                    }
                    r -= dartPts(name);
                    if (r <= 1) break;
                }
            }
            rest[v[0]] = v[3];
        });
    }
    function heatView() {
        const me = user() && user().player_id;
        const list = P().slice().sort((a, b) => (b.isMember - a.isMember) || String(a.name).localeCompare(String(b.name), 'de'));
        if (!heatPid || !list.some(p => String(p.id) === String(heatPid))) heatPid = String(me && list.some(p => String(p.id) === String(me)) ? me : (list[0] || {}).id || '');
        const pl = list.find(p => String(p.id) === String(heatPid)) || null;
        if (heatPid) loadHeat(heatPid);
        const rows = heatCache.pid === heatPid ? heatCache.rows : null;
        const from = fromDate(period);
        const use = (rows || []).filter(r => heatKinds[r.kind] && (!from || new Date(r.created_at) >= from));
        const pts = [], dbl = {};
        let miss = 0, games = 0;
        use.forEach(r => {
            const side = ((r.data && r.data.pids) || []).indexOf(String(heatPid));
            if (side < 0) return;
            const p = FcHeat.points(r.data, side);
            if (!p.length) return;
            games++;
            pts.push(...p);
            miss += FcHeat.missing(r.data, side);
            doubleTries(r.data, side, dbl);
        });
        const nm = pl ? pl.name : '';
        const kinds = [['official', 'Offizielle'], ['fun', 'Spaßspiele'], ['bot', 'Training (Bot)']];
        const filter = `<section class="st-hfilter" aria-label="Auswahl">
                <div class="st-hf"><label for="st-heat-pid">Spieler</label><span class="st-hpick">${pl ? avatar(pl, 30) : ''}<select id="st-heat-pid">${list.map(p => `<option value="${esc(p.id)}"${String(p.id) === String(heatPid) ? ' selected' : ''}>${esc(p.name)}${p.isMember ? '' : ' (Gast)'}</option>`).join('')}</select></span></div>
                <div class="st-hf"><span class="st-hl">Zeitraum</span>${seg()}</div>
                <div class="st-hf"><span class="st-hl">Spiele</span><span class="fh-chips" role="group" aria-label="Spielarten">${kinds.map(([k, l]) => `<button type="button" data-kind="${k}" aria-pressed="${!!heatKinds[k]}">${l}</button>`).join('')}</span></div>
            </section>`;
        const head = `<header class="st-head">
                <div class="st-head-text"><h1>Statistik</h1><p>Wohin die Darts gehen, aus allen Partien mit Autodarts</p></div>
                <div class="st-head-actions">${viewSwitch()}</div>
            </header>`;
        let body;
        if (rows === null) body = '<p class="st-empty">Lade Würfe…</p>';
        else if (!pts.length) body = `<section class="st-card"><div class="fc-empty"><img src="img/empty/board.png" alt="" loading="lazy"><p>${esc(nm)} hat ${periodText()} noch keine Partie mit Autodarts in diesen Spielarten. Ab jetzt entsteht bei jeder Partie mit Autodarts eine Heatmap.</p></div></section>`;
        else {
            const up = pts.filter(d => [20, 1, 5].includes(d.n)), n20 = up.filter(d => d.n === 20).length, n1 = up.filter(d => d.n === 1).length, n5 = up.filter(d => d.n === 5).length;
            const share = (a) => up.length ? Math.round(a * 100 / up.length) + ' %' : '–';
            const top = FcHeat.top(pts, 6), max = top.length ? top[0][1] : 1;
            const dl = Object.entries(dbl).sort((a, b) => b[1].t - a[1].t).slice(0, 5);
            body = `<div class="st-hgrid">
                <section class="st-card st-hboard" aria-labelledby="st-heat-h">
                    <div class="st-card-head"><h2 id="st-heat-h">${esc(nm)}, ${periodText()}</h2><span>${games} ${games === 1 ? 'Partie' : 'Partien'}, ${pts.length.toLocaleString('de-DE')} Darts</span></div>
                    <div id="st-heat-board" class="st-heat-board"></div>
                    ${FcHeat.legend(pts.length, miss)}
                </section>
                <div class="st-main">
                    <section class="st-card" aria-labelledby="st-up-h"><div class="st-card-head"><h2 id="st-up-h" class="st-h3">Oben am Board</h2><span>${up.length} Darts in 20, 1 und 5</span></div>
                        <div class="st-hsplit"><div><b>${share(n1)}</b><small>links in die 1</small></div><div class="is-mid"><b>${share(n20)}</b><small>in die 20</small></div><div><b>${share(n5)}</b><small>rechts in die 5</small></div></div>
                        ${up.length && n1 !== n5 ? `<p class="st-note">Daneben gehen die Würfe auf die 20 eher nach ${n1 > n5 ? 'links' : 'rechts'}.</p>` : ''}</section>
                    <section class="st-card" aria-labelledby="st-top-h"><div class="st-card-head"><h2 id="st-top-h" class="st-h3">Häufigste Felder</h2><span>Anzahl Darts</span></div>
                        <div class="st-hbars">${top.map(([n, c]) => `<div><b>${esc(n)}</b><span class="st-bar"><i style="width:${c / max * 100}%"></i></span><span>${c}</span></div>`).join('')}</div></section>
                    <section class="st-card" aria-labelledby="st-dbl-h"><div class="st-card-head"><h2 id="st-dbl-h" class="st-h3">Doppel beim Checkout</h2><span>Treffer / Versuche</span></div>
                        ${dl.length ? `<div class="st-hbars">${dl.map(([n, a]) => `<div><b>${n === 'DB' ? 'Bull' : esc(n)}</b><span class="st-bar"><i style="width:${a.t ? a.h / a.t * 100 : 0}%"></i></span><span>${a.h}/${a.t}</span></div>`).join('')}</div>` : '<p class="st-empty">Noch keine Würfe auf ein Doppel.</p>'}</section>
                </div>
            </div>`;
        }
        ensure().innerHTML = head + filter + body;
        const el = root.querySelector('#st-heat-board');
        if (el) FcHeat.mount(el, pts, { label: `Heatmap von ${nm}: ${pts.length} Darts` });
    }

    // ════════ DOUBLES ════════
    // One row per player and doubles match (doubles_history, sql/doppel-statistik.sql),
    // kept apart from the singles games so those figures stay as they are.
    let dbl = { rows: null, loading: false, error: false };
    async function loadDoubles() {
        if (dbl.loading || dbl.rows || typeof supa === 'undefined') return;
        dbl.loading = true;
        try {
            dbl.rows = await fetchAllRows(() => supa.from('doubles_history').select('*').order('created_at').order('id'));
        } catch (e) { dbl.rows = []; dbl.error = true; }
        dbl.loading = false;
        draw();
    }

    function doublesFigures(rows) {
        const n = rows.length, won = rows.filter(r => r.is_win).length;
        const darts = rows.reduce((a, r) => a + (r.darts || 0), 0), points = rows.reduce((a, r) => a + (r.points || 0), 0);
        const f9 = rows.filter(r => r.first9_avg != null).map(r => +r.first9_avg);
        const partners = {};
        rows.forEach(r => { const p = partners[r.partner_name] || (partners[r.partner_name] = { n: 0, won: 0 }); p.n++; if (r.is_win) p.won++; });
        const partner = Object.entries(partners).sort((a, b) => b[1].won - a[1].won || b[1].n - a[1].n)[0];
        return {
            n, won, lost: n - won, quote: n ? won / n * 100 : 0,
            avg: darts ? points / (darts / 3) : null,
            f9: mean(f9),
            e180: rows.reduce((a, r) => a + (r.one_eighties || 0), 0),
            finish: n ? Math.max(0, ...rows.map(r => r.highest_finish || 0)) : 0,
            partner: partner ? partner[0] : ''
        };
    }

    function doublesView() {
        const head = (sub) => `<header class="st-head">
                <div class="st-head-text"><h1>Statistik</h1><p>${sub}</p></div>
                <div class="st-head-actions">${viewSwitch()}${seg()}</div>
            </header>`;
        if (dbl.rows === null) {
            loadDoubles();
            ensure().innerHTML = head('Lade Doppelspiele …') + '<section class="st-card st-skel" style="height:320px"></section>';
            return;
        }
        const all = inPeriod(dbl.rows);
        const matches = new Set(all.map(r => r.match_id)).size;
        const empty = dbl.error ? (isAdmin() ? 'Die Doppel-Statistik ist noch nicht eingerichtet (sql/doppel-statistik.sql).' : 'Die Doppel-Statistik ist noch nicht eingerichtet.')
            : 'Noch keine Doppelspiele in diesem Zeitraum. Gezählt werden offizielle Doppel.';
        if (!all.length) {
            ensure().innerHTML = head('Doppel') + `<section class="st-card"><div class="fc-empty"><img src="img/empty/games.png" alt="" loading="lazy"><p>${empty}</p></div></section>`;
            return;
        }
        const members = P().filter(p => p.isMember), guests = P().filter(p => !p.isMember);
        const list = tab === 'guests' ? guests : members;
        const ranked = list.map(p => ({ p, f: doublesFigures(all.filter(r => r.player_name === p.name)) })).filter(r => r.f.n)
            .sort((a, b) => b.f.quote - a.f.quote || b.f.n - a.f.n || (b.f.avg || 0) - (a.f.avg || 0));
        ranked.forEach((r, i) => { r.rank = i + 1; });

        // every pair once: the row of the partner whose name sorts first
        const pairs = {};
        all.filter(r => r.player_name.localeCompare(r.partner_name, 'de') < 0).forEach(r => {
            const key = `${r.player_name} & ${r.partner_name}`;
            const t = pairs[key] || (pairs[key] = { a: r.player_name, b: r.partner_name, n: 0, won: 0 });
            t.n++; if (r.is_win) t.won++;
        });
        const teams = Object.values(pairs).sort((x, y) => y.won / y.n - x.won / x.n || y.won - x.won);

        const enough = ranked.filter(r => r.f.n >= 3);
        const bestQ = (enough.length ? enough : ranked)[0];
        const bestA = (enough.length ? enough : ranked).slice().sort((a, b) => (b.f.avg || 0) - (a.f.avg || 0))[0];
        const most180 = ranked.filter(r => r.f.e180).sort((a, b) => b.f.e180 - a.f.e180)[0];
        const bestTeam = teams.filter(t => t.n >= 2)[0] || teams[0];
        const tile = (label, value, who, note) => `<div class="st-tile"><small>${label}</small><b>${value}</b>${who ? `<span class="st-who">${who}</span><em class="st-tile-note">${esc(note)}</em>` : '<span class="st-mute">noch keine Spiele</span>'}</div>`;
        const who = p => `${avatar(p, 24)}<span>${esc(p.name)}</span>`;
        const games = n => `${n} ${n === 1 ? 'Spiel' : 'Spielen'}`;
        const tiles = [
            tile('Beste Siegquote', bestQ ? pct(bestQ.f.quote) : '–', bestQ && who(bestQ.p), bestQ ? `in ${games(bestQ.f.n)}` : ''),
            tile('Bester Average', bestA && bestA.f.avg != null ? de(bestA.f.avg) : '–', bestA && who(bestA.p), bestA ? `in ${games(bestA.f.n)}` : ''),
            tile('Meiste 180er', most180 ? most180.f.e180 : '–', most180 && who(most180.p), most180 ? `in ${games(most180.f.n)}` : ''),
            tile('Bestes Team', bestTeam ? pct(bestTeam.won / bestTeam.n * 100) : '–', bestTeam && `<span>${esc(bestTeam.a)} &amp; ${esc(bestTeam.b)}</span>`, bestTeam ? `${bestTeam.won} von ${games(bestTeam.n)} gewonnen` : '')
        ].join('');

        const med = { 1: '#E3B23C', 2: '#A7B1C2', 3: '#C27A47' };
        const me = user() && user().player_id;
        const link = p => `player-profile.html?id=${esc(p.id)}`;
        let body;
        if (!ranked.length) body = `<p class="st-empty">Keine ${tab === 'guests' ? 'Gäste' : 'Mitglieder'} mit Doppelspielen in diesem Zeitraum.</p>`;
        else if (mqPhone.matches) body = `<ul class="st-rlist">${ranked.map(r => `<li class="${String(r.p.id) === String(me) ? 'is-me' : ''}"><a href="${link(r.p)}">
                <b class="st-rank">${r.rank}</b>${avatar(r.p, 34, med[r.rank])}<span class="st-rname"><b>${esc(r.p.name)}</b><small>Ø ${r.f.avg != null ? de(r.f.avg) : '–'}, ${r.f.won}–${r.f.lost}, mit ${esc(r.f.partner)}</small></span><span class="st-rval"><b>${pct(r.f.quote)}</b><small>Siege</small></span></a></li>`).join('')}</ul>`;
        else body = `<div class="st-scroll"><table class="st-table st-table--rank">
                <thead><tr><th scope="col">Platz</th><th scope="col">Spieler</th><th scope="col">Siegquote</th><th scope="col" class="num">Ø</th><th scope="col" class="num">First 9</th><th scope="col" class="num">S – N</th><th scope="col" class="num">180er</th><th scope="col" class="num">Finish</th><th scope="col">Stärkster Partner</th></tr></thead>
                <tbody>${ranked.map(r => `<tr data-href="${link(r.p)}" class="${String(r.p.id) === String(me) ? 'is-me' : ''}">
                    <td class="st-rank">${r.rank}</td>
                    <td><a class="st-who" href="${link(r.p)}">${avatar(r.p, 34, med[r.rank])}<span>${esc(r.p.name)}</span></a></td>
                    <td><span class="st-q"><b>${pct(r.f.quote)}</b><span class="st-bar"><i style="width:${r.f.quote}%"></i></span></span></td>
                    <td class="num"><b>${r.f.avg != null ? de(r.f.avg) : '–'}</b></td>
                    <td class="num">${r.f.f9 != null ? de(r.f.f9) : '–'}</td>
                    <td class="num">${r.f.won} – ${r.f.lost}</td>
                    <td class="num">${r.f.e180}</td>
                    <td class="num">${r.f.finish || '–'}</td>
                    <td><span class="st-who">${avatar(byName(r.f.partner), 24)}<span>${esc(r.f.partner)}</span></span></td>
                </tr>`).join('')}</tbody></table></div>`;

        const teamList = `<ul class="st-feed">${teams.slice(0, 8).map(t => `<li><div><span class="st-who">${avatar(byName(t.a), 24)}${avatar(byName(t.b), 24)}<b>${esc(t.a)} &amp; ${esc(t.b)}</b></span><small>${t.won} von ${games(t.n)} gewonnen</small></div><b>${pct(t.won / t.n * 100)}</b></li>`).join('')}</ul>`;

        ensure().innerHTML = `${head(`Doppel, ${matches} ${matches === 1 ? 'Spiel' : 'Spiele'} ${periodText()}`)}
            <section class="st-tiles" aria-label="Spitzenwerte im Doppel ${periodText()}">${tiles}</section>
            <div class="st-grid">
                <section class="st-card st-card--table" aria-labelledby="st-dbl-h">
                    <div class="st-card-head"><h2 id="st-dbl-h">Spieler im Doppel</h2><span class="st-seg st-seg--sm" role="group" aria-label="Spieler"><button type="button" data-tab="members" aria-pressed="${tab === 'members'}">Mitglieder</button><button type="button" data-tab="guests" aria-pressed="${tab === 'guests'}">Gäste</button></span></div>
                    ${body}
                </section>
                <aside class="st-side st-side--dbl"><section class="st-card" aria-labelledby="st-team-h"><div class="st-card-head"><h2 id="st-team-h" class="st-h3">Teams</h2><span>Siegquote</span></div>${teamList}</section></aside>
            </div>`;
    }

    function ranking() {
        if (view === 'doubles') { doublesView(); return; }
        if (view === 'heat' && window.FcHeat) { FcHeat.css(); heatView(); return; }
        const all = inPeriod(H());
        const members = P().filter(p => p.isMember), guests = P().filter(p => !p.isMember);
        const list = tab === 'guests' ? guests : members;
        const ids = new Set(list.map(p => p.id));
        const rows = all.filter(h => ids.has(h.player_id));
        const ranked = rankRows(list, rows).sort(byRank);
        ranked.forEach((r, i) => { r.rank = r.f.n ? i + 1 : null; });
        const KEY = { quote: r => r.f.quote, avg: r => r.f.avg || 0, f9: r => r.f.f9 || 0, n: r => r.f.n, e180: r => r.f.e180 };
        const shown = sortKey === 'rank' ? ranked : ranked.slice().sort((a, b) => (b.f.n > 0) - (a.f.n > 0) || sortDir * (KEY[sortKey](a) - KEY[sortKey](b)) || byRank(a, b));
        const games = Math.round(all.length / 2);

        // top values
        const eligible = ranked.filter(r => r.f.n >= 5);
        const bestAvg = (eligible.length ? eligible : ranked.filter(r => r.f.n)).sort((a, b) => b.f.avg - a.f.avg)[0];
        const bestGame = rows.slice().sort((a, b) => b.avg_game - a.avg_game)[0];
        const most180 = ranked.filter(r => r.f.e180 > 0).sort((a, b) => b.f.e180 - a.f.e180 || a.f.n - b.f.n)[0];
        const bestFin = rows.filter(h => h.highest_finish > 0).sort((a, b) => b.highest_finish - a.highest_finish)[0];
        const tile = (label, value, p, note) => `<div class="st-tile"><small>${label}</small><b>${value}</b>${p ? `<span class="st-who">${avatar(p, 24)}<span>${esc(p.name)}</span></span><em class="st-tile-note">${esc(note)}</em>` : '<span class="st-mute">noch keine Spiele</span>'}</div>`;
        const tiles = [
            tile('Bester Average', bestAvg ? de(bestAvg.f.avg) : '–', bestAvg && bestAvg.p, bestAvg ? `über ${bestAvg.f.n} ${bestAvg.f.n === 1 ? 'Spiel' : 'Spiele'}` : ''),
            tile('Bestes Spiel', bestGame ? de(bestGame.avg_game) : '–', bestGame && byName(bestGame.player_name), bestGame ? `gegen ${bestGame.opponent_name}, ${dayDe(bestGame.created_at)}` : ''),
            tile('Meiste 180er', most180 ? most180.f.e180 : '–', most180 && most180.p, most180 ? `in ${most180.f.n} ${most180.f.n === 1 ? 'Spiel' : 'Spielen'}` : ''),
            tile('Höchstes Finish', bestFin ? bestFin.highest_finish : '–', bestFin && byName(bestFin.player_name), bestFin ? `gegen ${bestFin.opponent_name}, ${dayDe(bestFin.created_at)}` : '')
        ].join('');

        // table
        const med = { 1: '#E3B23C', 2: '#A7B1C2', 3: '#C27A47' };
        const me = user() && user().player_id;
        const th = (key, label, cls) => `<th scope="col" class="${cls || ''}"${sortKey === key ? ` aria-sort="${sortDir < 0 ? 'descending' : 'ascending'}"` : ''}><button type="button" class="st-sort" data-sort="${key}">${label}${sortKey === key ? (sortDir < 0 ? ' ▾' : ' ▴') : ''}</button></th>`;
        const body = shown.map(r => {
            const f = r.f, none = !f.n;
            return `<tr data-href="player-profile.html?id=${esc(r.p.id)}" class="${String(r.p.id) === String(me) ? 'is-me' : ''}${none ? ' is-none' : ''}">
                <td class="st-rank">${r.rank || '–'}</td>
                <td><a class="st-who" href="player-profile.html?id=${esc(r.p.id)}">${avatar(r.p, 34, med[r.rank])}<span>${esc(r.p.name)}</span></a></td>
                <td>${none ? '<span class="st-mute">–</span>' : `<span class="st-q"><b>${pct(f.quote)}</b><span class="st-bar"><i style="width:${f.quote}%"></i></span></span>`}</td>
                <td class="num"><b>${none ? '–' : de(f.avg)}</b></td>
                <td class="num">${f.f9 != null ? de(f.f9) : '–'}</td>
                <td class="num">${f.n}</td>
                <td class="num">${none ? '–' : `${f.won} – ${f.lost}`}</td>
                <td class="num">${none ? '–' : f.e180}</td>
                <td><span class="st-form" aria-label="Letzte Spiele">${r.form.map(w => `<i class="${w ? 'is-w' : ''}">${w ? 'S' : 'N'}</i>`).join('')}</span></td>
            </tr>`;
        }).join('');
        const table = list.length ? `<div class="st-scroll"><table class="st-table st-table--rank">
            <thead><tr><th scope="col">Platz</th><th scope="col">Spieler</th>${th('quote', 'Siegquote')}${th('avg', 'Ø', 'num')}${th('f9', 'First 9', 'num')}${th('n', 'Spiele', 'num')}<th scope="col" class="num">S – N</th>${th('e180', '180er', 'num')}<th scope="col">Letzte 5</th></tr></thead>
            <tbody>${body}</tbody></table></div>
            <p class="st-note">${sortKey === 'rank' ? 'Sortiert nach Siegquote, bei Gleichstand nach Average. ' : ''}Ein Klick auf eine Spalte sortiert danach, ein Klick auf eine Zeile öffnet das Profil.</p>`
            : `<p class="st-empty">Keine ${tab === 'guests' ? 'Gäste' : 'Mitglieder'} vorhanden.</p>`;

        // phone: the ranking as a list, sorted by chips
        let phoneList = '';
        if (mqPhone.matches && list.length) {
            const SORTS = [['rank', 'Siegquote'], ['avg', 'Average'], ['f9', 'First 9'], ['e180', '180er']];
            const chipsHtml = `<div class="st-sortchips" role="group" aria-label="Sortieren nach">${SORTS.map(([k, l]) => `<button type="button" data-sort="${k}" data-chip="1" aria-pressed="${sortKey === k || (k === 'rank' && sortKey === 'quote')}">${l}</button>`).join('')}</div>`;
            const sub = r => r.f.n ? `Ø ${de(r.f.avg)}, ${r.f.won}–${r.f.lost} ${r.f.n === 1 ? 'Spiel' : 'Spiele'}` : 'keine Spiele';
            const right = r => {
                if (!r.f.n) return '<b class="st-mute">–</b>';
                if (sortKey === 'avg') return `<b>${de(r.f.avg)}</b><small>Average</small>`;
                if (sortKey === 'f9') return `<b>${r.f.f9 != null ? de(r.f.f9) : '–'}</b><small>First 9</small>`;
                if (sortKey === 'e180') return `<b>${r.f.e180}</b><small>180er</small>`;
                return `<b>${pct(r.f.quote)}</b><small>Siege</small>`;
            };
            const rowsShown = rankAll ? shown : shown.slice(0, 8);
            phoneList = `<div class="st-sortwrap"><span>Sortiert nach</span>${chipsHtml}</div>
                <ul class="st-rlist">${rowsShown.map(r => `<li class="${String(r.p.id) === String(me) ? 'is-me' : ''}${r.f.n ? '' : ' is-none'}"><a href="player-profile.html?id=${esc(r.p.id)}">
                    <b class="st-rank">${r.rank || '–'}</b>${avatar(r.p, 34, med[r.rank])}<span class="st-rname"><b>${esc(r.p.name)}</b><small>${sub(r)}</small></span><span class="st-rval">${right(r)}</span></a></li>`).join('')}</ul>
                ${shown.length > 8 ? `<button type="button" class="st-link" data-act="rank-all">${rankAll ? 'Weniger anzeigen' : `Alle ${shown.length} ${tab === 'guests' ? 'Gäste' : 'Mitglieder'}`}</button>` : ''}`;
        }

        // your standing
        let mine = '';
        const meRow = ranked.find(r => String(r.p.id) === String(me));
        const meP = P().find(p => String(p.id) === String(me));
        // phones and tablets: the gap to the place before (or after) you
        let gapText = '';
        if (meRow && meRow.rank) {
            const placed = ranked.filter(r => r.rank);
            const i = placed.indexOf(meRow);
            const other = i > 0 ? placed[i - 1] : placed[1];
            if (other) {
                const dq = Math.abs(other.f.quote - meRow.f.quote);
                gapText = i > 0
                    ? (dq >= 0.5 ? `${pct(dq)} Siegquote hinter ${other.p.name}` : `gleiche Siegquote wie ${other.p.name}, Ø entscheidet`)
                    : (dq >= 0.5 ? `${pct(dq)} Siegquote vor ${other.p.name}` : `vor ${other.p.name}, gleiche Siegquote`);
            }
        }
        if (meP) {
            const mineAll = H().filter(h => String(h.player_id) === String(me));
            const now = Date.now();
            const last = figures(mineAll.filter(h => now - new Date(h.created_at) <= 30 * 864e5));
            const prev = figures(mineAll.filter(h => { const t = now - new Date(h.created_at); return t > 30 * 864e5 && t <= 60 * 864e5; }));
            const delta = (a, b, d) => a == null || b == null || !prev.n ? '' : `<em class="${a - b >= 0 ? 'is-up' : 'is-down'}">${a - b >= 0 ? '+' : '−'}${de(Math.abs(a - b), d)}</em>`;
            mine = `<section class="st-hero" aria-label="Dein Stand">
                <span class="st-kicker">Dein Stand</span>
                <div class="st-hero-who">${avatar(meP, 56)}<div><b>${meRow && meRow.rank ? `Platz ${meRow.rank}` : 'Noch ohne Platz'}</b><span>${meRow && meRow.rank ? `von ${ranked.filter(r => r.rank).length} ${tab === 'guests' ? 'Gästen' : 'Mitgliedern'}, ${periodText()}` : `keine Spiele ${periodText()}`}</span>${gapText ? `<span class="st-hero-gap">${esc(gapText)}</span>` : ''}</div></div>
                <div class="st-hero-grid">
                    <div><small>Ø letzte 30 Tage</small><b>${last.n ? de(last.avg) : '–'}</b>${last.n ? delta(last.avg, prev.avg, 2) : ''}</div>
                    <div><small>Siegquote 30 Tage</small><b>${last.n ? pct(last.quote) : '–'}</b>${last.n ? delta(last.quote, prev.quote, 0) : ''}</div>
                </div>
                ${prev.n && last.n ? '<p class="st-hero-note">Veränderung gegenüber den 30 Tagen davor</p>' : ''}
                <a class="st-btn st-btn--start" href="player-profile.html?id=${esc(meP.id)}">Mein Profil</a>
            </section>`;
        }

        // latest games: the winner's row with the loser's row next to it
        const pairs = [];
        const used = new Set();
        newest(all).forEach(h => {
            if (!h.is_win || used.has(h.id) || pairs.length >= 6) return;
            const l = all.find(x => !used.has(x.id) && x.player_name === h.opponent_name && x.opponent_name === h.player_name && !x.is_win && Math.abs(new Date(x.created_at) - new Date(h.created_at)) < 120000);
            used.add(h.id); if (l) used.add(l.id);
            pairs.push({ w: h, l });
        });
        const feed = pairs.length ? `<ul class="st-feed">${pairs.map(({ w, l }) => `<li><div><span class="st-who">${avatar(byName(w.player_name), 24)}<b>${esc(w.player_name)}</b><em>schlägt</em>${avatar(byName(w.opponent_name), 24)}<span>${esc(w.opponent_name)}</span></span><small>${dayDe(w.created_at)}, Ø ${de(w.avg_game)}${l ? ` : ${de(l.avg_game)}` : ''}</small></div><b>${w.legs_won != null ? `${w.legs_won} : ${w.legs_lost}` : ''}</b></li>`).join('')}</ul>` : '<div class="fc-empty"><img src="img/empty/games.png" alt="" loading="lazy"><p>Noch keine Spiele in diesem Zeitraum.</p></div>';

        const add = adding ? `<form class="st-add" autocomplete="off"><label for="st-new-name">Name des neuen Spielers</label><input id="st-new-name" class="st-input" placeholder="Nickname" maxlength="40"><button type="submit" class="st-btn st-btn--solid">Hinzufügen</button><button type="button" class="st-btn st-btn--ghost" data-act="add">Abbrechen</button></form>` : '';
        ensure().innerHTML = `<header class="st-head">
                <div class="st-head-text"><h1>Statistik</h1><p>${members.length} Mitglieder, ${games} ${games === 1 ? 'Spiel' : 'Spiele'} ${periodText()}</p></div>
                <div class="st-head-actions">${viewSwitch()}${seg()}<button type="button" class="st-btn st-btn--solid st-add-btn" data-act="add" aria-expanded="${adding}" aria-label="Spieler hinzufügen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Spieler hinzufügen</span></button></div>
            </header>
            ${add}
            <section class="st-tiles" aria-label="Spitzenwerte ${periodText()}">${tiles}</section>
            <div class="st-grid">
                <section class="st-card st-card--table" aria-labelledby="st-rank-h">
                    <div class="st-card-head"><h2 id="st-rank-h">Rangliste</h2><span class="st-seg st-seg--sm" role="group" aria-label="Spieler"><button type="button" data-tab="members" aria-pressed="${tab === 'members'}">Mitglieder ${members.length}</button><button type="button" data-tab="guests" aria-pressed="${tab === 'guests'}">Gäste ${guests.length}</button></span></div>
                    ${phoneList || table}
                </section>
                <aside class="st-side">${mine}<section class="st-card" aria-labelledby="st-feed-h"><div class="st-card-head"><h2 id="st-feed-h" class="st-h3">Zuletzt gespielt</h2><span>Legs</span></div>${feed}</section></aside>
            </div>`;
    }

    // ════════ PROFILE ════════
    let allGames = false;
    let extra = { pid: null, attended: null, total: 0 };
    const current = () => { const id = new URLSearchParams(location.search).get('id'); return P().find(p => String(p.id) === String(id)) || null; };

    // which games have game details (sql/spieldetails.sql): game_history id → has a heatmap
    let det = { pid: null, map: new Map() };
    async function loadDetails(pl) {
        if (det.pid === pl.id || typeof supa === 'undefined') return;
        det = { pid: pl.id, map: new Map() };
        try {
            const { data, error } = await supa.from('game_details').select('id,history_ids,has_darts').contains('player_ids', [String(pl.id)]);
            if (error) return;
            (data || []).forEach(d => (d.history_ids || []).forEach(h => det.map.set(String(h), !!d.has_darts)));
        } catch (e) { return; }
        draw();
    }
    const AD_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>';

    async function loadAttendance(pl) {
        if (extra.pid === pl.id || typeof supa === 'undefined') return;
        extra = { pid: pl.id, attended: null, total: 0 };
        try {
            const { data: u } = await supa.from('app_users').select('id').eq('player_id', pl.id).maybeSingle();
            const voteUser = u ? u.id : pl.id;
            const [{ data: votes }, { data: appts }] = await Promise.all([
                supa.from('appointment_votes').select('appointment_id').eq('user_id', voteUser).eq('vote', 'yes'),
                supa.from('appointments').select('*').lt('date', new Date().toISOString()).order('date', { ascending: false }).limit(20)
            ]);
            const yes = new Set((votes || []).map(v => v.appointment_id));
            const past = appts || [];
            extra.attended = past.filter(a => yes.has(a.id));
            extra.total = past.length;
        } catch (e) { extra.attended = []; }
        draw();
    }

    // ── AVERAGE CHART ──
    // Line with a soft area, filled points for wins, open ones for losses,
    // First 9 as a dashed line, own and club average, months as dividers.
    // Every point is a button: hover or focus shows the game in a card.
    let chartN = '20';
    try { chartN = localStorage.getItem('fc47_statistik_chart') || '20'; } catch (e) {}
    function chartCard(rows, own, club, pl) {
        const all = newest(rows).reverse();
        const pts = chartN === 'all' ? all : all.slice(-Number(chartN));
        const seg = `<span class="st-seg st-seg--sm" role="group" aria-label="Anzahl Spiele">${[['20', '20 Spiele'], ['50', '50'], ['all', 'Alle']].map(([k, l]) => `<button type="button" data-chartn="${k}" aria-pressed="${k === chartN}">${l}</button>`).join('')}</span>`;
        const hasF9 = pts.some(h => h.first9_avg != null);
        const key = `<span class="st-key"><span><i class="st-key-line"></i>Average</span>${hasF9 ? '<span><i class="st-key-line st-key-line--f9"></i>First 9</span>' : ''}<span><i class="st-dot is-w"></i>Sieg</span><span><i class="st-dot is-l"></i>Niederlage</span></span>`;
        const head = `<div class="st-card-head"><h2 id="st-chart-h">Average-Verlauf</h2><span class="st-chart-tools">${key}${seg}</span></div>`;
        if (pts.length < 2) return `<section class="st-card" aria-labelledby="st-chart-h">${head}<p class="st-empty">Für den Verlauf braucht es mindestens zwei Spiele in diesem Zeitraum.</p></section>`;

        // short summary of the games shown
        const avgs = pts.map(h => +h.avg_game || 0);
        const sAvg = mean(avgs);
        const f9s = pts.filter(h => h.first9_avg != null).map(h => +h.first9_avg);
        const best = pts.reduce((a, h) => (+h.avg_game > +a.avg_game ? h : a));
        const won = pts.filter(h => h.is_win).length;
        const diff = sAvg - own;
        const mini = (label, value, note, cls) => `<div class="st-mini"><small>${label}</small><b>${value}</b><span class="${cls || ''}">${note}</span></div>`;
        const minis = `<div class="st-minis">
            ${mini(`Ø letzte ${pts.length}`, de(sAvg), Math.abs(diff) < 0.005 ? 'wie dein Schnitt' : `${diff > 0 ? '+' : '−'}${de(Math.abs(diff))} zu deinem Schnitt`, diff > 0.005 ? 'is-up' : diff < -0.005 ? 'is-down' : '')}
            ${mini('Ø First 9', f9s.length ? de(mean(f9s)) : '–', f9s.length ? `${de(mean(f9s) - mean(pts.filter(h => h.first9_avg != null).map(h => +h.avg_game || 0)))} über dem Average` : 'wird ab jetzt gezählt')}
            ${mini('Bestes Spiel', de(best.avg_game), `gegen ${esc(best.opponent_name || '?')}, ${dayDe(best.created_at)}`)}
            ${mini('Siege', `${won} von ${pts.length}`, pct(won / pts.length * 100))}
        </div>`;

        // geometry
        const narrow = !window.matchMedia('(min-width: 1024px)').matches;
        const W = mqPhone.matches ? 360 : narrow ? 680 : 900, Hh = mqPhone.matches ? 230 : 300, l = mqPhone.matches ? 30 : 44, r = mqPhone.matches ? 6 : 14, t = 22, b = 30;
        const allVals = avgs.concat(f9s, [own], club != null ? [club] : []);
        const lo = Math.floor((Math.min(...allVals) - 3) / 5) * 5, hi = Math.ceil((Math.max(...allVals) + 3) / 5) * 5;
        const X = i => l + i * (W - l - r) / (pts.length - 1);
        const Y = v => t + (Hh - t - b) * (1 - (v - lo) / (hi - lo));
        let svg = '';
        for (let v = lo; v <= hi; v += 5) svg += `<line x1="${l}" x2="${W - r}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="st-ch-grid"/><text x="${l - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" class="st-ch-axis">${v}</text>`;
        // months as dividers
        let lastLabel = -999;
        pts.forEach((h, i) => {
            const m = new Date(h.created_at).getMonth();
            if (i > 0 && m === new Date(pts[i - 1].created_at).getMonth()) return;
            const x = i === 0 ? l : (X(i) + X(i - 1)) / 2;
            if (i > 0) svg += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${t - 10}" y2="${Hh - b}" class="st-ch-month"/>`;
            if (x - lastLabel > 70) { svg += `<text x="${(x + 6).toFixed(1)}" y="${t - 8}" class="st-ch-mtext">${new Date(h.created_at).toLocaleDateString('de-DE', { month: 'long' })}</text>`; lastLabel = x; }
        });
        if (club != null) svg += `<line x1="${l}" x2="${W - r}" y1="${Y(club).toFixed(1)}" y2="${Y(club).toFixed(1)}" class="st-ch-club"/><text x="${W - r}" y="${(Y(club) + 15).toFixed(1)}" text-anchor="end" class="st-ch-club-t">Vereinsschnitt ${de(club)}</text>`;
        svg += `<line x1="${l}" x2="${W - r}" y1="${Y(own).toFixed(1)}" y2="${Y(own).toFixed(1)}" class="st-ch-own"/><text x="${W - r}" y="${(Y(own) - 6).toFixed(1)}" text-anchor="end" class="st-ch-own-t">Schnitt ${de(own)}</text>`;
        const line = pts.map((h, i) => `${X(i).toFixed(1)},${Y(avgs[i]).toFixed(1)}`);
        svg += `<path d="M${line.join(' L')} L${X(pts.length - 1).toFixed(1)},${Hh - b} L${l},${Hh - b} Z" class="st-ch-area"/>`;
        if (hasF9) {
            // First 9 only where it was counted
            let seg9 = [];
            const flush = () => { if (seg9.length > 1) svg += `<polyline points="${seg9.join(' ')}" class="st-ch-f9"/>`; seg9 = []; };
            pts.forEach((h, i) => { if (h.first9_avg != null) seg9.push(`${X(i).toFixed(1)},${Y(+h.first9_avg).toFixed(1)}`); else flush(); });
            flush();
        }
        svg += `<polyline points="${line.join(' ')}" class="st-ch-line"/>`;
        const r0 = pts.length > 60 ? 2.5 : pts.length > 30 ? 3.5 : 4.5;
        svg += pts.map((h, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(avgs[i]).toFixed(1)}" r="${r0}" class="${h.is_win ? 'is-w' : 'is-l'}"/>`).join('');
        // dates along the axis, about six of them
        const every = Math.max(1, Math.ceil(pts.length / (mqPhone.matches ? 4 : 6)));
        pts.forEach((h, i) => { if ((i % every === 0 && pts.length - 1 - i >= every * 0.75) || i === pts.length - 1) svg += `<text x="${X(i).toFixed(1)}" y="${Hh - 8}" text-anchor="${i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}" class="st-ch-axis">${i === pts.length - 1 ? dayDe(h.created_at) : new Date(h.created_at).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' })}</text>`; });

        // the points as buttons with their game card
        const buttons = pts.map((h, i) => {
            const opp = byName(h.opponent_name) || { name: h.opponent_name || '?' };
            const d = (+h.avg_game || 0) - own;
            const x = X(i) / W * 100, y = Y(avgs[i]) / Hh * 100;
            const co = h.checkout_chances != null ? `${h.legs_won ?? 0} von ${h.checkout_chances}` : '–';
            return `<button type="button" class="st-pt${x > 62 ? ' is-left' : ''}${y > 55 ? ' is-up' : ''}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%" data-x="${x.toFixed(2)}" aria-label="${dayDe(h.created_at)} gegen ${esc(opp.name)}: Average ${de(h.avg_game || 0)}, ${h.is_win ? 'Sieg' : 'Niederlage'}">
                <span class="st-tip" role="tooltip">
                    <span class="st-tip-h">${avatar(opp, 28)}<span><b>gegen ${esc(opp.name)}</b><small>${new Date(h.created_at).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' })}</small></span><em class="${h.is_win ? 'is-w' : 'is-l'}">${h.is_win ? 'Sieg' : 'Niederlage'}${h.legs_won != null ? ` ${h.legs_won} : ${h.legs_lost}` : ''}</em></span>
                    <span class="st-tip-grid">
                        <span>Average</span><b>${de(h.avg_game || 0)}</b>
                        <span>First 9</span><b>${h.first9_avg != null ? de(h.first9_avg) : '–'}</b>
                        <span>180er</span><b>${h.one_eighties || '–'}</b>
                        <span>Finish</span><b>${h.highest_finish || '–'}</b>
                        <span>Checkout</span><b>${co}</b>
                        <span>zum Schnitt</span><b class="${d >= 0 ? 'is-up' : 'is-down'}">${d >= 0 ? '+' : '−'}${de(Math.abs(d))}</b>
                    </span>
                </span>
            </button>`;
        }).join('');

        return `<section class="st-card" aria-labelledby="st-chart-h">${head}${minis}
            <div class="st-plot"><svg viewBox="0 0 ${W} ${Hh}" class="st-chart" aria-hidden="true">${svg}</svg><span class="st-cross" aria-hidden="true"></span>${buttons}</div>
            <p class="st-note">${narrow && matchMedia('(hover: none)').matches ? 'Auf einen Punkt tippen: alle Werte dieses Spiels.' : 'Mit der Maus auf einen Punkt zeigen oder mit der Tabulatortaste hinspringen: alle Werte dieses Spiels.'}</p>
        </section>`;
    }

    function profile() {
        const pl = current();
        if (!pl) return;
        loadAttendance(pl);
        loadDetails(pl);
        const allMine = H().filter(h => String(h.player_id) === String(pl.id));
        const rows = inPeriod(allMine);
        const f = figures(rows);
        const clubRows = inPeriod(H());
        const club = clubRows.length ? mean(clubRows.map(h => +h.avg_game || 0)) : null;

        // place in the ranking of the period
        let place = null;
        if (pl.isMember) {
            const members = P().filter(p => p.isMember);
            const ids = new Set(members.map(p => p.id));
            const ranked = rankRows(members, clubRows.filter(h => ids.has(h.player_id))).sort(byRank).filter(r => r.f.n);
            const i = ranked.findIndex(r => r.p.id === pl.id);
            if (i >= 0) place = i + 1;
        }
        const lp = typeof loadPlayerProfile === 'function' ? loadPlayerProfile : {};
        const tw = lp._playerId === pl.id ? lp._tournWins || 0 : 0, ts = lp._playerId === pl.id ? lp._tournSec || 0 : 0;
        const first = allMine.length ? allMine.reduce((a, h) => new Date(h.created_at) < new Date(a.created_at) ? h : a) : null;
        const chips = [
            `<span class="st-chip st-chip--blue">${pl.isMember ? 'Mitglied' : 'Gast'}</span>`,
            place ? `<span class="st-chip st-chip--gold">Platz ${place} der Rangliste</span>` : '',
            tw || ts ? `<span class="st-chip st-chip--gold">${[tw ? `${tw} ${tw === 1 ? 'Turniersieg' : 'Turniersiege'}` : '', ts ? `${ts}× Finale` : ''].filter(Boolean).join(', ')}</span>` : '',
            first ? `<span class="st-line-text">erstes Spiel am ${new Date(first.created_at).toLocaleDateString('de-DE')}</span>` : ''
        ].join('');

        const kpi = (label, value, note) => `<div class="st-tile st-tile--kpi"><small>${label}</small><b>${value}</b><span>${note}</span></div>`;
        const kpis = [
            kpi('Siegquote', f.n ? pct(f.quote) : '–', f.n ? `${f.won} ${f.won === 1 ? 'Sieg' : 'Siege'}, ${f.lost} ${f.lost === 1 ? 'Niederlage' : 'Niederlagen'}` : `keine Spiele ${periodText()}`),
            kpi('Ø Average', f.n ? de(f.avg) : '–', f.n ? `bestes Spiel ${de(f.best)}` : ''),
            kpi('First 9', f.f9 != null ? de(f.f9) : '–', f.f9 != null ? 'Ø der ersten 3 Aufnahmen' : 'wird ab jetzt gezählt'),
            kpi('Checkout-Quote', f.coQuote != null ? pct(f.coQuote) : '–', f.coQuote != null ? `${f.coOut} von ${f.coChances} Chancen` : 'wird ab jetzt gezählt'),
            kpi('180er', f.e180, f.n ? `dazu ${f.e26}× die 26` : ''),
            kpi('Höchstes Finish', f.finish || '–', f.hf ? `${f.hf} High ${f.hf === 1 ? 'Finish' : 'Finishes'} ab 100` : '')
        ].join('');

        // points per visit (games with the new values only)
        const perGame = v => f.newN ? de(v / f.newN, 1) : '–';
        const maxBand = Math.max(1, f.s60, f.s100, f.s140, f.s180new);
        const band = (label, v) => `<div class="st-band"><span>${label}</span><span class="st-bar st-bar--lg"><i style="width:${v / maxBand * 100}%"></i></span><b>${v}</b><em>${perGame(v)} pro Spiel</em></div>`;
        const bands = f.newN ? `${band('60 bis 99', f.s60)}${band('100 bis 139', f.s100)}${band('140 bis 179', f.s140)}${band('180', f.s180new)}<p class="st-note">Aus ${f.newN} ${f.newN === 1 ? 'Spiel' : 'Spielen'}. ${NEW_SINCE}</p>` : `<p class="st-empty">Noch keine Spiele mit diesen Werten. ${NEW_SINCE}</p>`;

        // games
        const list = newest(rows);
        const shown = allGames ? list : list.slice(0, 10);
        const admin = isAdmin();
        const games = list.length ? `<div class="st-scroll"><table class="st-table st-table--games">
            <thead><tr><th scope="col">Datum</th><th scope="col">Gegner</th><th scope="col">Ergebnis</th><th scope="col" class="num">Legs</th><th scope="col" class="num">Ø</th><th scope="col" class="num">First 9</th><th scope="col" class="num">180er</th><th scope="col" class="num">Finish</th><th scope="col" class="st-ad-h">Autodarts</th>${admin ? '<th scope="col"><span class="st-sr">Löschen</span></th>' : ''}</tr></thead>
            <tbody>${shown.map(h => `<tr class="st-row-link" data-href="game-detail.html?h=${encodeURIComponent(h.id)}&p=${encodeURIComponent(pl.id)}">
                <td class="st-mute"><a class="st-glink" href="game-detail.html?h=${encodeURIComponent(h.id)}&p=${encodeURIComponent(pl.id)}" aria-label="Spieldetails gegen ${esc(h.opponent_name)} vom ${dayDe(h.created_at)}">${dayDe(h.created_at)}</a></td>
                <td><a class="st-who" href="${byName(h.opponent_name) ? `player-profile.html?id=${esc(byName(h.opponent_name).id)}` : '#'}">${avatar(byName(h.opponent_name) || { name: h.opponent_name }, 28)}<span>${esc(h.opponent_name || '?')}</span></a></td>
                <td>${h.is_win ? '<span class="st-chip st-chip--win">Sieg</span>' : '<span class="st-chip st-chip--lose">Niederlage</span>'}</td>
                <td class="num"><b>${h.legs_won ?? '–'} : ${h.legs_lost ?? '–'}</b></td>
                <td class="num">${de(h.avg_game || 0)}</td>
                <td class="num">${h.first9_avg != null ? de(h.first9_avg) : '–'}</td>
                <td class="num">${h.one_eighties || '–'}</td>
                <td class="num">${h.highest_finish || '–'}</td>
                <td class="st-ad">${det.map.get(String(h.id)) ? `<span class="st-adi" title="Mit Autodarts gespielt: Heatmap vorhanden">${AD_ICON}<span class="st-sr">Heatmap vorhanden</span></span>` : '<span class="st-mute">–</span>'}</td>
                ${admin ? `<td class="num"><button type="button" class="st-x" data-act="del-game" data-id="${esc(h.id)}" data-pid="${esc(pl.id)}" aria-label="Spiel gegen ${esc(h.opponent_name)} vom ${dayDe(h.created_at)} löschen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></td>` : ''}
            </tr>`).join('')}</tbody></table></div>`
            : `<p class="st-empty">Keine Spiele ${periodText()}.</p>`;

        // phone: the games as a list
        const gamesPhone = list.length ? `<ul class="st-glist">${shown.map(h => {
            const o = byName(h.opponent_name) || { name: h.opponent_name || '?' };
            return `<li class="st-row-link" data-href="game-detail.html?h=${encodeURIComponent(h.id)}&p=${encodeURIComponent(pl.id)}"><span class="st-gdot ${h.is_win ? 'is-w' : 'is-l'}" aria-label="${h.is_win ? 'Sieg' : 'Niederlage'}"></span>${avatar(o, 30)}<span class="st-gname"><b><a class="st-glink" href="game-detail.html?h=${encodeURIComponent(h.id)}&p=${encodeURIComponent(pl.id)}">gegen ${esc(o.name)}</a>${det.map.get(String(h.id)) ? ` <span class="st-adi" title="Heatmap vorhanden">${AD_ICON}<span class="st-sr">Heatmap vorhanden</span></span>` : ''}</b><small>${dayDe(h.created_at)}${h.one_eighties ? `, ${h.one_eighties}× 180` : ''}${h.highest_finish ? `, Finish ${h.highest_finish}` : ''}</small></span><span class="st-gval"><b>${h.legs_won ?? '–'} : ${h.legs_lost ?? '–'}</b><small>Ø ${de(h.avg_game || 0)}</small></span>${admin ? `<button type="button" class="st-x" data-act="del-game" data-id="${esc(h.id)}" data-pid="${esc(pl.id)}" aria-label="Spiel gegen ${esc(h.opponent_name)} vom ${dayDe(h.created_at)} löschen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ''}</li>`;
        }).join('')}</ul>` : '';

        // record against every opponent
        const me = user() && user().player_id;
        const meName = (P().find(p => String(p.id) === String(me)) || {}).name;
        const opp = new Map();
        rows.forEach(h => { const o = opp.get(h.opponent_name) || { w: 0, l: 0 }; h.is_win ? o.w++ : o.l++; opp.set(h.opponent_name, o); });
        const oppRows = [...opp.entries()].sort((a, b) => (b[0] === meName && String(me) !== String(pl.id)) - (a[0] === meName && String(me) !== String(pl.id)) || (b[1].w + b[1].l) - (a[1].w + a[1].l));
        const h2h = oppRows.length ? `<div class="st-rows">${oppRows.slice(0, 8).map(([n, o]) => `<div>${avatar(byName(n) || { name: n }, 28)}<div class="st-h2h"><p><b>${esc(n)}${n === meName && String(me) !== String(pl.id) ? ' <span class="st-chip st-chip--blue">Du</span>' : ''}</b><span><b class="is-w">${o.w}</b> : <b class="is-l">${o.l}</b></span></p><span class="st-bar st-bar--h2h"><i style="width:${o.w / (o.w + o.l) * 100}%"></i></span></div></div>`).join('')}</div>${oppRows.length > 8 ? `<p class="st-note">und ${oppRows.length - 8} weitere Gegner</p>` : ''}` : `<p class="st-empty">Keine Spiele ${periodText()}.</p>`;

        const val = (label, v, hint) => `<div><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><b>${v}</b></div>`;
        const more = `<div class="st-rows st-vals">
            ${val('Spiele', f.n)}
            ${val('Legs gewonnen / verloren', f.n ? `${f.legsW} / ${f.legsL}` : '–')}
            ${val('Ø bis 170 Rest', f.pre170 != null ? de(f.pre170) : '–')}
            ${val('Bestes Leg', f.bestLeg ? `${f.bestLeg} Aufnahmen` : '–', f.bestLeg ? `${f.bestLeg * 3 - 2} bis ${f.bestLeg * 3} Darts` : 'wird ab jetzt gezählt')}
            ${val('Aufnahmen pro Checkout', f.coOut ? de(f.coChances / f.coOut, 1) : '–', 'ab einem checkbaren Rest')}
            ${val('High Finishes (ab 100)', f.hf)}
            ${val('26er', f.e26)}
        </div>`;

        const att = extra.pid !== pl.id || extra.attended === null ? '<p class="st-empty">Lade Termine…</p>'
            : extra.attended.length ? `<div class="st-rows">${extra.attended.slice(0, 5).map(a => { const t = { Training: ['Training', 'blue'], Tournament: ['Turnier', 'gold'], Gameday: ['Spieltag', 'win'], Event: ['Event', ''] }[a.type] || ['Termin', '']; return `<div><span class="st-chip st-chip--${t[1]} st-chip--w">${t[0]}</span><span class="st-grow">${esc(a.title)}</span><span class="st-mute st-small">${new Date(a.date).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })}</span></div>`; }).join('')}</div>`
            : '<p class="st-empty">Keine bestätigten Termine.</p>';

        ensure().innerHTML = `<header class="st-head">
                <div class="st-prof">${avatar(pl, 88)}<div class="st-head-text"><a class="fc-crumb" href="dashboard.html"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Statistik</span></a><h1>${esc(pl.name)}</h1><div class="st-line">${chips}</div></div></div>
                <div class="st-head-actions">${seg()}</div>
            </header>
            <section class="st-tiles st-tiles--6" aria-label="Kennzahlen ${periodText()}">${kpis}</section>
            <div class="st-grid">
                <div class="st-main">
                    ${chartCard(rows, f.avg || 0, club, pl)}
                    <section class="st-card" aria-labelledby="st-band-h"><div class="st-card-head"><h2 id="st-band-h">Punkte pro Aufnahme</h2><span>Anzahl Aufnahmen</span></div>${bands}</section>
                    <section class="st-card st-card--table" aria-labelledby="st-games-h"><div class="st-card-head"><h2 id="st-games-h">${allGames ? 'Alle Spiele' : 'Letzte Spiele'}</h2>${list.length > 10 ? `<button type="button" class="st-link" data-act="all-games">${allGames ? 'Weniger anzeigen' : `Alle ${list.length} Spiele`}</button>` : ''}</div>${!mq.matches && gamesPhone ? gamesPhone : games}</section>
                </div>
                <aside class="st-side">
                    <section class="st-card" aria-labelledby="st-h2h-h"><div class="st-card-head"><h2 id="st-h2h-h" class="st-h3">Gegen wen?</h2><span>Siege : Niederlagen</span></div>${h2h}</section>
                    <section class="st-card" aria-labelledby="st-more-h"><h2 id="st-more-h" class="st-h3">Weitere Werte</h2>${more}</section>
                    <section class="st-card" aria-labelledby="st-att-h"><div class="st-card-head"><h2 id="st-att-h" class="st-h3">Dabei gewesen</h2>${extra.pid === pl.id && extra.attended ? `<span>${extra.attended.length} der letzten ${extra.total} Termine</span>` : ''}</div>${att}</section>
                    ${admin ? '<button type="button" class="st-btn st-btn--danger" data-act="del-player">Spielerprofil löschen</button>' : ''}
                </aside>
            </div>`;
        document.title = `FlightClub · ${pl.name}`;
    }

    // ── DRAW ──
    // The layout switches on at once (desktop.css hides the phone page by its
    // page class already), with empty placeholders until the data is there.
    function skeleton() {
        const tiles = n => Array.from({ length: n }, () => '<div class="st-tile st-skel"><small>&nbsp;</small><b>&nbsp;</b><span>&nbsp;</span></div>').join('');
        ensure().innerHTML = `<header class="st-head"><div class="st-head-text"><h1>${PAGE === 'profile' ? '&nbsp;' : 'Statistik'}</h1><p>Lade Daten…</p></div><div class="st-head-actions">${seg()}</div></header>
            <section class="st-tiles${PAGE === 'profile' ? ' st-tiles--6' : ''}">${tiles(PAGE === 'profile' ? 6 : 4)}</section>
            <div class="st-grid"><div class="st-main"><section class="st-card st-skel" style="height:420px"></section></div><aside class="st-side"><section class="st-card st-skel" style="height:260px"></section><section class="st-card st-skel" style="height:220px"></section></aside></div>`;
    }
    function draw() {
        html.classList.add(CLS);
        if (!P().length || (PAGE === 'profile' && !current())) { skeleton(); return; }
        try { PAGE === 'profile' ? profile() : ranking(); } catch (e) { console.error('Statistik (Desktop):', e); }
    }

    // the pages draw after loading; draw this layout right after them
    function wrap(name) {
        const orig = window[name];
        if (typeof orig !== 'function' || orig.__st) return;
        const w = function () {
            const r = orig.apply(this, arguments);
            if (r && typeof r.then === 'function') r.then(() => draw(), () => draw()); else draw();
            return r;
        };
        w.__st = true;
        window[name] = w;
    }
    if (PAGE === 'profile') wrap('loadPlayerProfile'); else wrap('updateStatsUI');
    window.addEventListener('fc-players', draw);
    mq.addEventListener('change', draw);
    mqPhone.addEventListener('change', draw);
    if (document.querySelector('.app-wrapper')) draw();
    else document.addEventListener('DOMContentLoaded', draw);
})();
