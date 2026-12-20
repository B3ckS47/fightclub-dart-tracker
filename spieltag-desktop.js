// ── LEAGUE, DESKTOP ("Liga") ──
// From 1024px spieltag.html shows the next match day large (answers, how many
// of the 15 places are filled, who has not answered yet), the coming and the
// played match days with their results, the league statistics of the squad,
// the league table and how often each member played this season.
// League data (results, table, squad) comes from the 3K Darts portal via
// sql/3k-liga.sql: "Ergebnisse abrufen" runs the sync step by step, the
// database also runs it every night. Members are linked to the squad by their
// NWDV player number ("3K-Kader zuordnen").
// Everyone sees the league; only admins see and plan the lineups of coming
// match days (members get their own answer and the opponent instead).
// It loads its own data. Below 1024px the same page; on phones a switch
// (Spiele / Tabelle / Spieler) keeps it short, and the tables become lists.
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const mqPhone = window.matchMedia('(max-width: 767px)');
    let tab = 'spiele', upAll = false;
    const html = document.documentElement;
    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const SLOTS = 15;            // 6 singles, 3 doubles, 6 singles (Kreisliga, NWDV LSO §33)
    const pad = n => String(n).padStart(2, '0');
    const L = window.FcLeague;

    const me = (() => { try { return JSON.parse(sessionStorage.getItem('fc47_user') || '{}'); } catch (e) { return {}; } })();
    const isAdmin = me.role === 'admin';
    // guests with a login (sql/rollen.sql) see the league, but match days are not open to them
    const isGuestMe = me.role === 'guest' || me.membership === 'guest';

    let data = null, failed = false, root = null, pastShown = 6, syncing = '', showMap = false;

    function seasonStart() { const n = new Date(); const s = new Date(n.getFullYear(), 7, 1); return n >= s ? s : new Date(n.getFullYear() - 1, 7, 1); }
    const startOf = a => new Date(a.start_time || a.date);
    const isPast = a => (a.end_time ? new Date(a.end_time) : new Date(startOf(a).getTime() + 6 * 3600000)) < new Date();
    const wd = d => d.toLocaleDateString('de-DE', { weekday: 'short' }).replace(/\.?$/, '.');
    const tile = (d, big) => `<span class="tm-tile${big ? ' tm-tile--lg' : ''}" aria-hidden="true"><small>${wd(d)}</small><b>${d.getDate()}</b><small>${d.toLocaleDateString('de-DE', { month: 'short' })}</small></span>`;
    const ago = t => { const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : m < 1440 ? `vor ${Math.round(m / 60)} Std.` : `am ${new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}`; };

    function avatar(p, size, label) {
        const s = size || 28;
        const name = (p && p.name) || label || '?';
        return `<span class="st-av" style="width:${s}px;height:${s}px;font-size:${Math.max(9, Math.round(s * 0.36))}px" title="${esc(name)}">${p && p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="">` : esc(String(name).slice(0, 2).toUpperCase())}</span>`;
    }

    // league tables are optional: before sql/3k-liga.sql ran, the queries fail and league stays null
    async function loadLeague() {
        try {
            const [cfg, matches, table, squad, games, perf] = await Promise.all([
                supa.from('threek_config').select('*').maybeSingle(),
                supa.from('league_matches').select('*').order('date_planned'),
                supa.from('league_table').select('*').order('position'),
                supa.from('league_squad').select('*').order('name'),
                fetchAllRows(() => supa.from('league_games').select('*').order('match_id').order('game_nr')),
                supa.from('league_performances').select('*')
            ]);
            if (cfg.error || matches.error) return null;
            return { cfg: cfg.data || {}, matches: matches.data || [], table: table.data || [], squad: squad.data || [], games: games || [], perf: perf.data || [] };
        } catch (e) { return null; }
    }

    async function load() {
        try {
            const [apptRes, usersRes, league] = await Promise.all([
                supa.from('appointments').select('id, title, type, date, start_time, end_time, place').eq('type', 'Gameday').order('date'),
                (async () => {
                    const r = await supa.from('app_users').select('id, player_id, role, membership').in('role', ['member', 'admin']);
                    return r.error ? await supa.from('app_users').select('id, player_id, role').in('role', ['member', 'admin']) : r;
                })(),
                loadLeague()
            ]);
            if (apptRes.error) throw apptRes.error;
            // nwdv_pass_nr only exists once sql/3k-liga.sql ran
            let playersRes = await supa.from('players').select('id, name, avatar_url, nwdv_pass_nr');
            if (playersRes.error) playersRes = await supa.from('players').select('id, name, avatar_url');
            const appts = apptRes.data || [];
            const ids = appts.map(a => a.id);
            const [votes, lineups] = ids.length ? await Promise.all([
                fetchAllRows(() => supa.from('appointment_votes').select('appointment_id, user_id, vote, is_guest').in('appointment_id', ids).order('appointment_id').order('user_id')),
                fetchAllRows(() => supa.from('gameday_lineups').select('appointment_id, bracket, slot, player1_id, player2_id').in('appointment_id', ids).order('appointment_id').order('bracket').order('slot'))
            ]) : [[], []];
            // match days are for active members only (passive members: sql/rollen.sql)
            data = { appts, users: (usersRes.data || []).filter(u => u.player_id && u.membership !== 'passive'), players: playersRes.data || [], votes, lineups, league };
            failed = false;
        } catch (e) {
            console.error('Spieltagsplanung (Desktop):', e);
            failed = true;
        }
        draw();
    }

    // ── 3K sync, one step per call (each one stays below the database's time limit) ──
    async function sync() {
        if (syncing) return;
        const step = async (p_step, p_match_id) => {
            const { data: r, error } = await supa.rpc('threek_sync_step', { p_step, p_match_id: p_match_id || null });
            if (error) throw new Error(error.message);
            if (r && r.error) throw new Error(r.error);
            return r || {};
        };
        try {
            syncing = 'Mannschaften…'; draw();
            const first = await step('teams');
            if (first.skipped) { syncing = ''; await load(); showToast('Gerade erst abgerufen, die Daten sind aktuell.', 'info'); return; }
            syncing = 'Spielplan…'; draw();
            const m = await step('matches');
            syncing = 'Tabelle…'; draw();
            await step('table');
            await step('performances');
            const pending = (m && m.pending) || [];
            for (let i = 0; i < pending.length; i++) {
                syncing = `Spielbericht ${i + 1} von ${pending.length}…`; draw();
                await step('report', pending[i]);
            }
            syncing = '';
            await load();
            const parts = [];
            if (m.created) parts.push(`${m.created} ${m.created === 1 ? 'Spieltag' : 'Spieltage'} neu im Kalender`);
            if (pending.length) parts.push(`${pending.length} ${pending.length === 1 ? 'Spielbericht' : 'Spielberichte'} geladen`);
            showToast(parts.length ? `Abgerufen: ${parts.join(', ')}.` : 'Abgerufen, alles ist aktuell.', 'success');
        } catch (e) {
            syncing = '';
            await load();
            showToast('Abruf fehlgeschlagen: ' + e.message, 'error');
        }
    }

    async function setPass(playerId, pass) {
        const { error } = await supa.rpc('league_set_pass_nr', { p_player_id: String(playerId), p_pass_nr: pass });
        if (error) { showToast('Fehler: ' + error.message, 'error'); return false; }
        data.players.forEach(p => {
            if (pass != null && p.nwdv_pass_nr === pass) p.nwdv_pass_nr = null;
            if (String(p.id) === String(playerId)) p.nwdv_pass_nr = pass;
        });
        return true;
    }

    function ensure() {
        if (root && root.isConnected) return root;
        root = document.createElement('div');
        root.className = 'st tm sp';
        root.addEventListener('click', async e => {
            const act = e.target.closest('[data-act]');
            if (act) {
                const a = act.dataset.act;
                if (a === 'more') { pastShown += 10; draw(); }
                else if (a === 'tab') { tab = act.dataset.tab; draw(); }
                else if (a === 'up-all') { upAll = !upAll; draw(); }
                else if (a === 'sync') sync();
                else if (a === 'map') {
                    showMap = !showMap; draw();
                    const h = root.querySelector('#sp-map-h');
                    if (h) h.scrollIntoView({ block: 'center', behavior: 'smooth' });
                }
                else if (a === 'suggest') {
                    const list = JSON.parse(act.dataset.list || '[]');
                    let ok = 0;
                    for (const [pid, pass] of list) if (await setPass(pid, pass)) ok++;
                    draw();
                    if (ok) showToast(`${ok} ${ok === 1 ? 'Vorschlag' : 'Vorschläge'} übernommen.`, 'success');
                }
                return;
            }
            const tr = e.target.closest('tr[data-href]');
            if (tr && !e.target.closest('a')) location.href = tr.dataset.href;
        });
        root.addEventListener('change', async e => {
            const sel = e.target.closest('select[data-pass]');
            if (!sel) return;
            const pass = Number(sel.dataset.pass);
            const prev = data.players.find(p => p.nwdv_pass_nr === pass);
            if (prev && String(prev.id) !== sel.value) await setPass(prev.id, null);
            if (sel.value) await setPass(sel.value, pass);
            draw();
        });
        document.querySelector('.app-wrapper').appendChild(root);
        return root;
    }

    function draw() {
        html.classList.add('fc-sp-d', 'fc-vr');
        const el = ensure();
        if (!data) {
            el.innerHTML = `<header class="st-head"><div class="st-head-text"><h1>Liga</h1><p>${failed ? 'Fehler beim Laden. Bitte Seite neu laden.' : 'Lade Spieltage…'}</p></div></header>
                <div class="st-grid"><div class="st-main"><section class="st-card st-skel" style="height:300px"></section><section class="st-card st-skel" style="height:320px"></section></div><aside class="st-side"><section class="st-card st-skel" style="height:480px"></section></aside></div>`;
            return;
        }
        const lg = data.league;
        const pById = new Map(data.players.map(p => [String(p.id), p]));
        const pByPass = new Map(data.players.filter(p => p.nwdv_pass_nr != null).map(p => [p.nwdv_pass_nr, p]));
        const uToP = new Map(data.users.map(u => [String(u.id), String(u.player_id)]));
        const members = data.users.length;
        const memberPlayers = data.users.map(u => pById.get(String(u.player_id))).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'de'));
        const matchOf = a => lg ? lg.matches.find(m => String(m.appointment_id) === String(a.id)) || null : null;
        const gamesOf = m => m && lg ? lg.games.filter(g => g.match_id === m.id) : [];
        const tableRow = id => lg ? lg.table.find(t => String(t.team_id) === String(id)) : null;
        const yesOf = a => data.votes.filter(v => v.appointment_id === a.id && v.vote === 'yes' && !v.is_guest && uToP.has(String(v.user_id)));
        const slotsOf = a => data.lineups.filter(l => l.appointment_id === a.id);
        // a slot counts as filled when every seat in it is taken
        const placesFilled = a => slotsOf(a).filter(l => l.player1_id && (l.bracket !== 2 || l.player2_id)).length;
        const lineupChip = a => { const n = placesFilled(a); return n >= SLOTS ? '<span class="st-chip st-chip--win">vollständig</span>' : n ? `<span class="st-chip st-chip--gold">${n} von ${SLOTS}</span>` : '<span class="st-chip">noch keine</span>'; };
        const timeOf = (a, d) => a.start_time ? `${pad(d.getHours())}:${pad(d.getMinutes())} Uhr` : '';
        const subline = (a, d, m) => [m ? m.round_name : '', timeOf(a, d), m ? L.where(m) : ''].filter(Boolean).join(', ');

        // who played on a match day: from the 3K report if there is one, else from the saved lineup
        function appearances(a) {
            const m = matchOf(a);
            const games = gamesOf(m);
            const out = new Map(); // key → {p, singles, doubles}
            if (games.length) {
                games.forEach(g => (g.our_pass_nrs || []).forEach(pass => {
                    const key = 'n' + pass;
                    const c = out.get(key) || { pass, p: pByPass.get(pass) || null, singles: 0, doubles: 0 };
                    if (g.kind === 'DP') c.doubles++; else c.singles++;
                    out.set(key, c);
                }));
                return { from: '3k', list: [...out.values()] };
            }
            slotsOf(a).forEach(l => [l.player1_id, l.player2_id].filter(Boolean).map(String).forEach(pid => {
                const c = out.get(pid) || { p: pById.get(pid) || null, singles: 0, doubles: 0 };
                if (l.bracket === 2) c.doubles++; else c.singles++;
                out.set(pid, c);
            }));
            return { from: out.size ? 'lineup' : '', list: [...out.values()] };
        }

        const upcoming = data.appts.filter(a => !isPast(a));
        const past = data.appts.filter(isPast).reverse();
        const next = upcoming[0];

        let hero = '';
        if (next) {
            const yes = yesOf(next);
            const answered = new Set(data.votes.filter(v => v.appointment_id === next.id).map(v => String(v.user_id)));
            const open = data.users.filter(u => !answered.has(String(u.id))).map(u => pById.get(String(u.player_id))).filter(Boolean).sort((x, y) => x.name.localeCompare(y.name, 'de'));
            const days = Math.round((new Date(startOf(next).toDateString()) - new Date(new Date().toDateString())) / 86400000);
            const n = placesFilled(next);
            const d = startOf(next);
            const m = matchOf(next);
            const opp = m ? tableRow(m.opponent_id) : null;
            // members: their own answer and what we know about the opponent
            function memberStats(a, lm, o, yesList) {
                const mine = data.votes.find(v => v.appointment_id === a.id && String(v.user_id) === String(me.id));
                const ans = mine ? (mine.vote === 'yes' ? '<b class="sp-ans is-yes">Zugesagt</b>' : '<b class="sp-ans is-no">Abgesagt</b>') : '<b class="sp-ans">Noch offen</b>';
                const first = lm && lg ? lg.matches.find(x => x.opponent_id === lm.opponent_id && x.id !== lm.id && L.outcome(x)) : null;
                return `<div class="sp-stats">
                    <div><small>Zusagen</small><b>${yesList.length} <span>von ${members}</span></b><span class="tm-faces">${yesList.map(v => avatar(pById.get(uToP.get(String(v.user_id))), 28)).join('')}</span></div>
                    ${isGuestMe ? `<div><small>Spielort</small><b class="sp-ans">${lm && lm.is_home ? 'Heimspiel' : 'Auswärts'}</b><span class="st-note">${esc(a.place || '')}</span></div>` : `<div><small>Deine Antwort</small>${ans}<a class="st-link" href="schedule.html?id=${esc(a.id)}">${mine ? 'Antwort ändern' : 'Jetzt zu- oder absagen'}</a></div>`}
                    <div><small>Gegner</small>${o ? `<b>Platz ${o.position} <span>${Number(o.points_for)}:${Number(o.points_against)} Punkte</span></b>` : '<b>–</b>'}<span class="st-note">${first ? `Hinspiel ${first.sets_for}:${first.sets_against} (${first.sets_for > first.sets_against ? 'gewonnen' : first.sets_for < first.sets_against ? 'verloren' : 'unentschieden'})` : 'Erstes Spiel gegen dieses Team'}</span></div>
                </div>`;
            }
            hero = `<section class="st-card tm-hero" aria-labelledby="sp-next-h">
                <div class="tm-hero-top">${tile(d, true)}
                    <div class="tm-hero-text"><span class="tm-kicker">Nächster Spieltag, ${days === 0 ? 'heute' : days === 1 ? 'morgen' : `in ${days} Tagen`}${m ? `, ${esc(m.round_name)}` : ''}</span>
                        <h2 id="sp-next-h">${esc(next.title)}</h2>
                        <span class="tm-meta">${m ? `<span class="st-chip ${m.is_home ? 'st-chip--blue' : ''}">${m.is_home ? 'Heimspiel' : 'Auswärtsspiel'}</span> ` : ''}${d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}${next.start_time ? `, ${timeOf(next, d)}` : ''}${opp ? `, Gegner auf Platz ${opp.position}` : ''}</span>
                        ${next.place ? `<span class="sp-addr">${esc(next.place)}</span>` : ''}</div>
                    ${isAdmin ? `<a class="st-btn st-btn--solid" href="spieltag-detail.html?id=${esc(next.id)}">Aufstellung bearbeiten</a>` : isGuestMe ? '' : `<a class="st-btn st-btn--solid" href="schedule.html?id=${esc(next.id)}">Zum Termin</a>`}</div>
                ${isAdmin ? `<div class="sp-stats">
                    <div><small>Zusagen</small><b>${yes.length} <span>von ${members}</span></b><span class="tm-faces">${yes.map(v => avatar(pById.get(uToP.get(String(v.user_id))), 28)).join('')}</span></div>
                    <div><small>Aufstellung</small><b>${n} <span>von ${SLOTS} Plätzen</span></b><span class="sp-prog"><i style="width:${(n / SLOTS * 100).toFixed(0)}%"></i></span></div>
                    <div><small>Noch offen</small><b>${open.length} <span>ohne Antwort</span></b><span class="st-note">${esc(open.length > 6 ? open.slice(0, 5).map(p => p.name).join(', ') + ` und ${open.length - 5} weitere` : open.map(p => p.name).join(', ') || 'Alle haben geantwortet')}</span></div>
                </div>` : memberStats(next, m, opp, yes)}</section>`;
        } else {
            hero = `<section class="st-card"><h2>Kein Spieltag geplant</h2><p class="st-note">${lg ? 'Mit „Ergebnisse abrufen“ kommt der Spielplan aus 3K Darts in den Kalender.' : 'Spieltage legst du unter Termine mit der Art „Spieltag“ an.'}</p></section>`;
        }

        const city = a => { const t = String(a.place || '').split(',').pop().trim(); return t.replace(/^\d{5}\s*/, '') || '–'; };
        const myAnswer = a => { const v = data.votes.find(x => x.appointment_id === a.id && String(x.user_id) === String(me.id)); return v ? (v.vote === 'yes' ? '<span class="st-chip st-chip--win">Zugesagt</span>' : '<span class="st-chip st-chip--lose">Abgesagt</span>') : '<span class="st-chip">Offen</span>'; };
        const upRows = upcoming.map(a => { const d = startOf(a); const href = isAdmin ? `spieltag-detail.html?id=${esc(a.id)}` : isGuestMe ? '' : `schedule.html?id=${esc(a.id)}`; return `<tr${href ? ` data-href="${href}"` : ''}><td class="sp-tile-cell">${tile(d)}</td>
            <td>${href ? `<a class="sp-link" href="${href}">${esc(a.title)}</a>` : `<b>${esc(a.title)}</b>`}<small class="sp-sub">${esc(subline(a, d, matchOf(a)))}</small></td>
            ${isAdmin ? '' : `<td class="fn-mute">${esc(city(a))}</td>`}
            <td class="num"><b>${yesOf(a).length}</b> <span class="fn-mute">von ${members}</span></td>${isGuestMe ? '' : `<td>${isAdmin ? lineupChip(a) : myAnswer(a)}</td>`}</tr>`; }).join('');
        const upCard = `<section class="st-card st-card--table" aria-labelledby="sp-up-h"><div class="st-card-head"><h2 id="sp-up-h">Kommende Spieltage</h2><span>${upcoming.length}</span></div>
            ${upcoming.length ? `<div class="st-scroll"><table class="st-table st-table--rank"><thead><tr><th scope="col"><span class="sr-only">Datum</span></th><th scope="col">Gegner</th>${isAdmin ? '' : '<th scope="col">Ort</th>'}<th scope="col" class="num">Zusagen</th>${isGuestMe ? '' : `<th scope="col">${isAdmin ? 'Aufstellung' : 'Du'}</th>`}</tr></thead><tbody>${upRows}</tbody></table></div>` : '<p class="st-note">Keine kommenden Spieltage.</p>'}</section>`;

        const pastRows = past.slice(0, pastShown).map(a => {
            const d = startOf(a); const m = matchOf(a); const ap = appearances(a);
            const result = m ? (L.resultChip(m) || '<span class="st-chip">noch offen</span>') : lineupChip(a);
            return `<tr data-href="spieltag-detail.html?id=${esc(a.id)}"><td class="fn-mute">${wd(d)} ${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() : ''}</td>
            <td><a class="sp-link" href="spieltag-detail.html?id=${esc(a.id)}">${esc(a.title)}</a>${m ? `<small class="sp-sub">${esc(m.round_name)}, ${L.where(m)}</small>` : ''}</td>
            <td>${result}</td>
            <td class="num">${ap.list.length ? `<span class="tm-faces sp-faces">${ap.list.slice(0, 8).map(c => avatar(c.p, 24, c.p ? '' : (lg && (lg.squad.find(s => s.pass_nr === c.pass) || {}).name))).join('')}</span>` : '<span class="fn-mute">–</span>'}</td></tr>`; }).join('');
        const pastCard = `<section class="st-card st-card--table" aria-labelledby="sp-past-h"><div class="st-card-head"><h2 id="sp-past-h">Gespielt</h2><span>${past.length} ${past.length === 1 ? 'Spieltag' : 'Spieltage'}</span></div>
            ${past.length ? `<div class="st-scroll"><table class="st-table st-table--rank"><thead><tr><th scope="col">Datum</th><th scope="col">Gegner</th><th scope="col">${lg ? 'Ergebnis' : 'Aufstellung'}</th><th scope="col" class="num">Gespielt haben</th></tr></thead><tbody>${pastRows}</tbody></table></div>
            ${past.length > pastShown ? `<button type="button" class="tm-more" data-act="more">Weitere anzeigen (${past.length - pastShown})</button>` : ''}` : '<p class="st-note">Noch keine gespielten Spieltage.</p>'}</section>`;

        let statsCard = '', mapCard = '', tableCard = '';
        if (lg) {
            // league statistics of the squad
            const st = L.playerStats(lg.games, lg.perf);
            const rows = lg.squad.map(s => ({ s, x: st.get(s.pass_nr) }))
                .filter(r => r.x && (r.x.sP || r.x.dP))
                .sort((a, b) => (b.x.avg || 0) - (a.x.avg || 0) || b.x.sW - a.x.sW);
            const unused = lg.squad.length - rows.length;
            const statRows = rows.map(({ s, x }) => { const p = pByPass.get(s.pass_nr); return `<tr><td><span class="st-who">${avatar(p, 30, s.name)}<span>${esc(p ? p.name : s.name)}${p && p.name !== s.name ? ` <em>${esc(s.name)}</em>` : ''}</span></span></td>
                <td class="num">${x.sP ? `${x.sW}–${x.sP - x.sW}` : '–'}</td><td class="num fn-mute">${x.sP ? `${x.lF}:${x.lA}` : '–'}</td><td class="num"><b>${L.fmt1(x.avg)}</b></td>
                <td class="num">${x.dP ? `${x.dW}–${x.dP - x.dW}` : '–'}</td><td class="num">${x.t80 || '–'}</td><td class="num">${x.hf || '–'}</td></tr>`; }).join('');
            statsCard = `<section class="st-card st-card--table" aria-labelledby="sp-st-h"><div class="st-card-head"><h2 id="sp-st-h">Liga-Statistik</h2><span>${esc(lg.cfg.league_name || 'Liga')}, laut 3K Darts</span></div>
                ${rows.length ? `<div class="st-scroll"><table class="st-table sp-stat"><thead><tr><th scope="col">Spieler</th><th scope="col" class="num">Einzel</th><th scope="col" class="num">Legs</th><th scope="col" class="num">Ø Einzel</th><th scope="col" class="num">Doppel</th><th scope="col" class="num">180er</th><th scope="col" class="num">Bestes Finish</th></tr></thead><tbody>${statRows}</tbody></table></div>
                <p class="st-note">Einzel und Doppel als Siege–Niederlagen. Der Ø zählt nur Spiele, für die 3K Darts die geworfenen Punkte gespeichert hat.${unused ? ` ${unused} ${unused === 1 ? 'Spieler aus dem Kader hat' : 'Spieler aus dem Kader haben'} noch nicht gespielt.` : ''}</p>` : '<p class="st-note">Noch keine Spielberichte geladen. Klick auf „Ergebnisse abrufen“.</p>'}</section>`;

            // squad ↔ members, with suggestions by name
            const norm = t => String(t || '').toLowerCase().replace(/[^a-zäöüß]/g, '');
            const linked = lg.squad.filter(s => pByPass.has(s.pass_nr)).length;
            const suggestions = [];
            lg.squad.forEach(s => {
                if (pByPass.has(s.pass_nr)) return;
                const free = memberPlayers.filter(p => p.nwdv_pass_nr == null && !suggestions.some(x => String(x[0]) === String(p.id)));
                const first = norm(s.firstname);
                let hit = free.filter(p => norm(p.name) === norm(s.name) || norm(p.name) === norm((s.firstname || '') + (s.lastname || '')));
                if (!hit.length && first.length > 2 && lg.squad.filter(o => norm(o.firstname) === first).length === 1) hit = free.filter(p => norm(p.name) === first || norm(p.name.split(' ')[0]) === first);
                if (hit.length === 1) suggestions.push([hit[0].id, s.pass_nr]);
            });
            const mapRows = lg.squad.map(s => {
                const cur = pByPass.get(s.pass_nr);
                const sug = suggestions.find(x => x[1] === s.pass_nr);
                const opts = `<option value="">nicht zugeordnet</option>` + memberPlayers.map(p => `<option value="${esc(p.id)}"${cur && String(cur.id) === String(p.id) ? ' selected' : ''}>${esc(p.name)}${p.nwdv_pass_nr != null && p.nwdv_pass_nr !== s.pass_nr ? ' (schon zugeordnet)' : ''}</option>`).join('');
                return `<tr class="${cur ? '' : 'is-open'}"><td><b>${esc(s.name)}</b></td><td class="num fn-mute">${s.pass_nr}</td>
                    <td><span class="sp-mapcell"><select class="sp-select" data-pass="${s.pass_nr}" aria-label="FlightClub-Profil für ${esc(s.name)}">${opts}</select>${!cur && sug ? `<span class="st-chip st-chip--gold">Vorschlag: ${esc(pById.get(String(sug[0])).name)}</span>` : ''}</span></td></tr>`;
            }).join('');
            mapCard = showMap && isAdmin ? `<section class="st-card st-card--table sp-mapcard" aria-labelledby="sp-map-h"><div class="st-card-head"><h2 id="sp-map-h">3K-Kader zuordnen</h2><span>${linked} von ${lg.squad.length} zugeordnet</span></div>
                <p class="st-note">Wähle zu jedem Spieler aus dem 3K-Kader sein FlightClub-Profil. Dabei wird die NWDV-Spielernummer am Profil gespeichert, Änderungen gelten sofort.</p>
                ${suggestions.length ? `<div class="sp-sugg"><span>${suggestions.length} ${suggestions.length === 1 ? 'Vorschlag' : 'Vorschläge'} anhand der Namen</span><button type="button" class="st-btn st-btn--ghost tm-nb" data-act="suggest" data-list="${esc(JSON.stringify(suggestions))}">Vorschläge übernehmen</button></div>` : ''}
                <div class="st-scroll"><table class="st-table sp-map"><thead><tr><th scope="col">Name in 3K</th><th scope="col" class="num">Spielernr.</th><th scope="col">FlightClub-Profil</th></tr></thead><tbody>${mapRows}</tbody></table></div></section>` : '';

            tableCard = lg.table.length ? `<section class="st-card st-card--table" aria-labelledby="sp-tb-h"><div class="st-card-head"><h2 id="sp-tb-h" class="st-h3">Tabelle</h2><span>${esc(lg.cfg.league_name || '')}</span></div>
                <div class="st-scroll"><table class="st-table st-table--rank sp-table"><thead><tr><th scope="col"><span class="sr-only">Platz</span></th><th scope="col">Team</th><th scope="col" class="num">Sp.</th><th scope="col" class="num">Pkt.</th></tr></thead><tbody>
                ${lg.table.map(t => `<tr class="${String(t.team_id) === String(lg.cfg.participant_id) ? 'is-me' : ''}"><td class="st-rank">${t.position}</td><td class="sp-tname" title="${esc(t.name)}">${esc(t.name)}</td><td class="num fn-mute" title="Sets ${t.sets_for}:${t.sets_against}">${t.played}</td><td class="num"><b>${Number(t.points_for)}:${Number(t.points_against)}</b></td></tr>`).join('')}</tbody></table></div></section>` : '';
        }

        // appearances this season (match days already played)
        const from = seasonStart();
        const seasonPast = past.filter(a => startOf(a) >= from);
        const count = new Map();
        let counted = 0, from3k = 0;
        seasonPast.forEach(a => {
            const ap = appearances(a);
            if (!ap.list.length) return;
            counted++; if (ap.from === '3k') from3k++;
            ap.list.forEach(c => {
                if (!c.p) return;
                const k = String(c.p.id);
                const t = count.get(k) || { days: 0, singles: 0, doubles: 0 };
                t.days++; t.singles += c.singles; t.doubles += c.doubles;
                count.set(k, t);
            });
        });
        const rows = memberPlayers.map(p => ({ p, c: count.get(String(p.id)) || { days: 0, singles: 0, doubles: 0 } }))
            .sort((x, y) => y.c.days - x.c.days || (y.c.singles + y.c.doubles) - (x.c.singles + x.c.doubles) || x.p.name.localeCompare(y.p.name, 'de'));
        const sy = from.getFullYear();
        const season = `${sy}/${String(sy + 1).slice(2)}`;
        const srcNote = from3k === counted ? 'Aus den Spielberichten von 3K Darts.' : from3k ? 'Aus den Spielberichten von 3K Darts, sonst aus den gespeicherten Aufstellungen.' : 'Aus den gespeicherten Aufstellungen.';
        const apps = `<section class="st-card" aria-labelledby="sp-app-h"><div class="st-card-head"><h2 id="sp-app-h" class="st-h3">Einsätze diese Saison</h2><span>${counted} ${counted === 1 ? 'Spieltag' : 'Spieltage'}</span></div>
            ${counted ? `<div class="st-rows sp-apps">${rows.map(({ p, c }) => `<div>${avatar(p, 28)}<span class="sp-app"><span class="sp-app-line"><b>${esc(p.name)}</b><span><b>${c.days}</b> von ${counted}</span></span><span class="sp-prog sp-prog--sm"><i style="width:${(c.days / counted * 100).toFixed(0)}%"></i></span><small>${c.singles} Einzel, ${c.doubles} Doppel</small></span></div>`).join('')}</div>
            <p class="st-note">${srcNote}${lg && from3k && lg.squad.some(s => !pByPass.has(s.pass_nr)) ? ' Zählt nur Spieler, die dem 3K-Kader zugeordnet sind.' : ''} ${isAdmin ? 'Das hilft, die Einsätze fair zu verteilen.' : ''}</p>` : `<p class="st-note">In der Saison ${season} wurde noch kein Spieltag gespielt.</p>`}</section>`;

        const setupCard = lg ? '' : `<section class="st-card"><h2 class="st-h3">Ergebnisse aus 3K Darts</h2><p class="st-note">Sobald das Skript sql/3k-liga.sql in Supabase ausgeführt ist, erscheinen hier Tabelle, Ergebnisse und Liga-Statistik.</p></section>`;
        const syncInfo = lg ? (lg.cfg.last_error ? `<span class="sp-sync-info is-err" title="${esc(lg.cfg.last_error)}">Letzter Abruf fehlgeschlagen</span>` : lg.cfg.last_sync ? `<span class="sp-sync-info">Stand aus 3K ${ago(lg.cfg.last_sync)}</span>` : '<span class="sp-sync-info">Noch nicht abgerufen</span>') : '';
        const actions = lg ? `<div class="st-head-actions">${syncInfo}${isAdmin ? `<button type="button" class="st-btn st-btn--ghost" data-act="map" aria-expanded="${showMap}">${showMap ? 'Zuordnung schließen' : '3K-Kader zuordnen'}</button>` : ''}<button type="button" class="st-btn st-btn--solid sp-sync" data-act="sync"${syncing ? ' disabled aria-busy="true"' : ''}>${syncing ? esc(syncing) : 'Ergebnisse abrufen'}</button></div>` : '';
        const sub = lg && lg.cfg.team_name ? `${esc(lg.cfg.team_name)}, ${esc(lg.cfg.league_name || '')}, Saison ${season}` : `Ligaspieltage, Saison ${season}`;

        document.title = 'FlightClub · Liga';
        if (!mq.matches) {
            // phones and tablets: the match days as lists instead of tables
            const UP = 3;
            const upList = upcoming.slice(next ? 1 : 0);
            const upShown = upAll ? upList : upList.slice(0, UP);
            const upItems = upShown.map(a => {
                const d = startOf(a); const href = isAdmin ? `spieltag-detail.html?id=${esc(a.id)}` : isGuestMe ? '' : `schedule.html?id=${esc(a.id)}`;
                const inner = `${tile(d)}<span class="sp-mname"><b>${esc(a.title)}</b><small>${esc(subline(a, d, matchOf(a)))}</small>${isGuestMe ? '' : isAdmin ? lineupChip(a) : myAnswer(a)}</span><span class="sp-mval"><b>${yesOf(a).length}/${members}</b><small>Zusagen</small></span>`;
                return `<li>${href ? `<a href="${href}">${inner}</a>` : `<div>${inner}</div>`}</li>`;
            }).join('');
            const upPhone = `<section class="st-card" aria-labelledby="sp-up-h"><div class="st-card-head"><h2 id="sp-up-h">Kommende Spieltage</h2><span>${upList.length}</span></div>
                ${upList.length ? `<ul class="sp-mlist">${upItems}</ul>${upList.length > UP ? `<button type="button" class="st-link sp-mmore" data-act="up-all">${upAll ? 'Weniger anzeigen' : `Alle ${upList.length} anzeigen`}</button>` : ''}` : '<p class="st-note">Keine weiteren Spieltage geplant.</p>'}</section>`;
            const pastShownP = Math.min(pastShown, past.length);
            const pastPhone = `<section class="st-card" aria-labelledby="sp-past-h"><div class="st-card-head"><h2 id="sp-past-h">Gespielt</h2><span>${past.length} ${past.length === 1 ? 'Spieltag' : 'Spieltage'}</span></div>
                ${past.length ? `<ul class="sp-mlist">${past.slice(0, pastShownP).map(a => {
                    const d = startOf(a); const m = matchOf(a);
                    const result = m ? (L.resultChip(m) || '<span class="st-chip">noch offen</span>') : lineupChip(a);
                    return `<li><a href="spieltag-detail.html?id=${esc(a.id)}"><span class="sp-mname"><b>${esc(a.title)}</b><small>${wd(d)} ${d.getDate()}.${d.getMonth() + 1}.${m ? `, ${esc(m.round_name)}, ${L.where(m)}` : ''}</small></span><span class="sp-mres">${result}</span></a></li>`;
                }).join('')}</ul>${past.length > pastShownP ? `<button type="button" class="st-link sp-mmore" data-act="more">Weitere anzeigen (${past.length - pastShownP})</button>` : ''}` : '<p class="st-note">Noch keine gespielten Spieltage.</p>'}</section>`;
            if (!mqPhone.matches) {
                // upright tablets: everything on one page, the lists in the narrow column
                el.innerHTML = `<header class="st-head"><div class="st-head-text"><h1>Liga</h1><p>${sub}</p></div>${actions}</header>
                    <div class="st-grid"><div class="st-main">${mapCard}${hero}${upPhone}${pastPhone}${statsCard}</div><aside class="st-side">${tableCard}${apps}${setupCard}</aside></div>`;
                return;
            }
            let statsPhone = '';
            if (lg) {
                const st = L.playerStats(lg.games, lg.perf);
                const rows = lg.squad.map(s => ({ s, x: st.get(s.pass_nr) })).filter(r => r.x && (r.x.sP || r.x.dP))
                    .sort((a, b) => (b.x.avg || 0) - (a.x.avg || 0) || b.x.sW - a.x.sW);
                statsPhone = `<section class="st-card" aria-labelledby="sp-st-h"><div class="st-card-head"><h2 id="sp-st-h">Liga-Statistik</h2><span>laut 3K Darts</span></div>
                    ${rows.length ? `<ul class="sp-mlist">${rows.map(({ s, x }) => { const p = pByPass.get(s.pass_nr); const bits = [x.sP ? `Einzel ${x.sW}–${x.sP - x.sW}` : '', x.dP ? `Doppel ${x.dW}–${x.dP - x.dW}` : '', x.t80 ? `${x.t80}× 180` : '', x.hf ? `Finish ${x.hf}` : ''].filter(Boolean).join(', ');
                        return `<li><div>${avatar(p, 30, s.name)}<span class="sp-mname"><b>${esc(p ? p.name : s.name)}${p && p.name !== s.name ? ` <em>${esc(s.name)}</em>` : ''}</b><small>${bits}</small></span><span class="sp-mval"><b>${L.fmt1(x.avg)}</b><small>Ø Einzel</small></span></div></li>`; }).join('')}</ul>
                    <p class="st-note">Der Ø zählt nur Spiele, für die 3K Darts die geworfenen Punkte gespeichert hat.</p>` : '<p class="st-note">Noch keine Spielberichte.</p>'}</section>`;
            }
            const tabs = `<div class="st-seg sp-tabs" role="group" aria-label="Ansicht">${[['spiele', 'Spiele'], ['tabelle', 'Tabelle'], ['spieler', 'Spieler']].map(([k, l]) => `<button type="button" data-act="tab" data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`).join('')}</div>`;
            const body = tab === 'tabelle' ? (tableCard || setupCard || '<section class="st-card"><p class="st-note">Noch keine Tabelle.</p></section>')
                : tab === 'spieler' ? `${apps}${statsPhone}` : `${upPhone}${pastPhone}${setupCard}`;
            el.innerHTML = `<header class="st-head"><div class="st-head-text"><h1>Liga</h1><p>${sub}</p></div>${actions}</header>
                <div class="sp-phone">${mapCard}${hero}${tabs}${body}</div>`;
            return;
        }
        el.innerHTML = `<header class="st-head"><div class="st-head-text"><h1>Liga</h1><p>${sub}</p></div>${actions}</header>
            <div class="st-grid"><div class="st-main">${mapCard}${hero}${upCard}${pastCard}${statsCard}</div><aside class="st-side">${tableCard}${apps}${setupCard}</aside></div>`;
    }

    mq.addEventListener('change', draw);
    mqPhone.addEventListener('change', draw);
    draw();
    if (typeof supa !== 'undefined' && typeof fetchAllRows === 'function') load();
})();
