// ── START PAGE ──
// Fills the start page (.dh in index.html): quick start, your form, club
// ranking and what's next. From 1024px it is styled by desktop.css next to
// the sidebar; below that mobile.css shows the same page for phones and
// tablets, with the menu bar of shell.js. Phones and tablets also get a
// league card, the fines as a card of their own and answer buttons for the
// next appointment.
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const mqTab = window.matchMedia('(min-width: 768px)');
    // no hover means touch: a tablet, also when held sideways (1024px and up)
    const mqTouch = window.matchMedia('(hover: none)');
    const isPc = () => mq.matches && !mqTouch.matches;
    let started = false;
    let currentUser = null;

    const $ = id => document.getElementById(id);
    const fmt1 = n => Number(n).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    // Profile picture, initials as fallback; podium places get a coloured ring
    const avatar = (name, url, i) => {
        const ring = i === 0 ? ' is-gold' : i === 1 ? ' is-silver' : i === 2 ? ' is-bronze' : '';
        const inner = url ? `<img src="${esc(url)}" alt="" loading="lazy">` : esc((name || '?').slice(0, 2).toUpperCase());
        return `<span class="dh-av${ring}">${inner}</span>`;
    };
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // The old menu (with its live/invite/appointment teasers, which other
    // scripts keep updating) moves into the "Als Nächstes" card on desktop
    // and back again below 1024px.
    function placeMenu() {
        const wrapper = document.querySelector('#menu-page .menu-wrapper');
        const slot = $('dh-next-slot');
        if (!wrapper || !slot) return;
        if (currentUser) {
            document.documentElement.classList.add('fc-home');
            if (wrapper.parentElement !== slot) slot.appendChild(wrapper);
        } else {
            document.documentElement.classList.remove('fc-home');
            const page = $('menu-page');
            if (wrapper.parentElement !== page) page.appendChild(wrapper);
        }
    }

    // Order of the cards. PC: form, ranking, next (as before), the fines at
    // the bottom of "Als Nächstes". Phone: one column, the order comes from
    // mobile.css. Tablet, upright or sideways: two columns, next + league +
    // fines on the left, form + ranking on the right (the club iPad: next on
    // the left, its quick starts on the right).
    function arrange() {
        const grid = document.querySelector('.dh-grid');
        const c = id => $('dh-card-' + id);
        const fines = $('dh-fines');
        if (!grid || !c('next')) return;
        const mode = isPc() ? 'desk' : mqTab.matches ? 'tab' : 'phone';
        grid.querySelectorAll('.dh-col').forEach(col => { while (col.firstChild) grid.appendChild(col.firstChild); col.remove(); });
        if (mode === 'tab') {
            const a = document.createElement('div'); a.className = 'dh-col';
            const b = document.createElement('div'); b.className = 'dh-col';
            ['next', 'liga', 'fines'].forEach(k => a.appendChild(c(k)));
            ['form', 'rank', 'ipad'].forEach(k => b.appendChild(c(k)));
            grid.append(a, b);
        } else {
            ['form', 'rank', 'next', 'liga', 'fines', 'ipad'].forEach(k => grid.appendChild(c(k)));
        }
        grid.classList.toggle('is-cols', mode === 'tab');
        if (fines) (mode === 'desk' ? c('next') : c('fines')).appendChild(fines);
    }

    function greet(user) {
        const now = new Date();
        const h = now.getHours();
        const hello = h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend';
        $('dh-date').textContent = now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
        // the club iPad greets the room, not its account (not on a PC)
        $('dh-title').textContent = user.role === 'ipad' && !isPc() ? `${hello} im Vereinsheim` : `${hello}, ${user.username}`;
    }

    // Quick start: preselects the opponent on game.html
    function quickStart() {
        let pick = 'member';
        const buttons = document.querySelectorAll('#dh-opp button');
        buttons.forEach(b => b.addEventListener('click', () => {
            pick = b.dataset.opp;
            buttons.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        }));
        $('dh-start').addEventListener('click', () => {
            location.href = pick === 'doubles' ? 'game.html?game_type=doubles' : `game.html?opponent=${pick}`;
        });
        // Photo from Gemini, shown only once the file exists
        const img = new Image();
        img.onload = () => { const el = $('dh-photo'); el.style.setProperty('--dh-photo', `url("${img.src}")`); el.hidden = false; };
        img.src = 'img/start.jpg?v=2';
    }

    async function form(user) {
        const box = $('dh-form-body');
        const { data, error } = await supa.from('game_history')
            .select('avg_game, is_win, one_eighties, highest_finish, created_at, opponent_name, legs_won, legs_lost')
            .eq('player_id', user.player_id)
            .order('created_at', { ascending: false })
            .limit(500);
        if (error || !data || data.length === 0) {
            box.innerHTML = '<div class="fc-empty"><img src="img/empty/games.png" alt="" loading="lazy"><p>Noch keine Spiele. Nach deinem ersten offiziellen Spiel steht hier deine Form.</p></div>';
            return;
        }
        const avg = data.reduce((s, r) => s + (r.avg_game || 0), 0) / data.length;
        const wins = data.filter(r => r.is_win).length;
        const t80 = data.reduce((s, r) => s + (r.one_eighties || 0), 0);
        const best = data.reduce((m, r) => Math.max(m, r.highest_finish || 0), 0);
        const last = data.slice(0, 10).reverse().map(r => r.avg_game || 0);
        let spark = '';
        if (last.length > 1) {
            const min = Math.min(...last) - 2, max = Math.max(...last) + 2;
            const pts = last.map((v, i) => [Math.round(i / (last.length - 1) * 240), Math.round(52 - (v - min) / (max - min) * 48)]);
            const end = pts[pts.length - 1];
            spark = `<svg class="dh-spark" viewBox="0 0 240 56" preserveAspectRatio="none" role="img" aria-label="Average der letzten ${last.length} Spiele">
                <polyline points="${pts.map(p => p.join(',')).join(' ')}"></polyline><circle cx="${end[0]}" cy="${end[1]}" r="4"></circle></svg>`;
        }
        box.innerHTML = `
            <div class="dh-avg"><strong>${fmt1(avg)}</strong><span>3-Dart-Average, ${data.length} Spiele</span></div>
            ${spark}
            <div class="dh-kpis">
                <div><strong>${Math.round(wins / data.length * 100)} %</strong><span>Siege</span></div>
                <div><strong>${t80}</strong><span>180er</span></div>
                <div><strong>${best || '–'}</strong><span>Höchstes Finish</span></div>
            </div>
            ${lastGames(data.slice(0, 3))}`;
    }

    // The three most recent official games: result, legs, opponent, average, day
    function lastGames(list) {
        const today = new Date();
        const yday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
        const dayOf = iso => {
            const d = new Date(iso);
            return d.toDateString() === today.toDateString() ? 'heute'
                : d.toDateString() === yday.toDateString() ? 'gestern'
                : d.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });
        };
        const row = g => {
            const legs = g.legs_won != null && g.legs_lost != null ? `${g.legs_won}:${g.legs_lost}` : '';
            const res = g.is_win ? 'Sieg' : 'Niederlage';
            // colour says win or loss, the legs say by how much
            return `<li>
                    <span class="dh-last-tag ${g.is_win ? 'is-win' : 'is-loss'}" title="${res}">${legs ? `<span class="dh-sr">${res} </span>${legs}` : res}</span>
                    <span class="dh-last-what">${g.opponent_name ? `gegen ${esc(g.opponent_name)}` : 'Offizielles Spiel'}</span>
                    <span class="dh-last-meta">Ø ${fmt1(g.avg_game || 0)}</span>
                    <span class="dh-last-day">${dayOf(g.created_at)}</span>
                </li>`;
        };
        return `<div class="dh-last">
                <div class="dh-last-head">Letzte Spiele</div>
                <ul class="dh-last-list">${list.map(row).join('')}</ul>
            </div>`;
    }

    // Same order as the dashboard: win rate first, then average
    async function ranking(user) {
        const box = $('dh-rank');
        try {
            const [pRes, hist, uRes] = await Promise.all([
                supa.from('players').select('id, name, avatar_url'),
                fetchAllRows(() => supa.from('game_history').select('player_id, avg_game, is_win').order('id')),
                supa.from('app_users').select('player_id, role').not('player_id', 'is', null)
            ]);
            // the club ranking lists members, guests with a login stay out of it
            const members = new Set((uRes.data || []).filter(u => u.role !== 'guest').map(u => u.player_id));
            const rows = (pRes.data || []).filter(p => members.has(p.id)).map(p => {
                const h = hist.filter(r => r.player_id === p.id);
                const n = h.length;
                return {
                    id: p.id, name: p.name, avatar: p.avatar_url, n,
                    win: n ? Math.round(h.filter(r => r.is_win).length / n * 100) : 0,
                    avg: n ? h.reduce((s, r) => s + (r.avg_game || 0), 0) / n : 0
                };
            }).filter(r => r.n > 0)
              .sort((a, b) => b.win - a.win || b.avg - a.avg);
            if (rows.length === 0) { box.innerHTML = '<p class="dh-empty">Noch keine Spiele im Verein.</p>'; return; }
            // Five places around your own: two above and two below, more on one
            // side at the top or bottom of the table. Without a place: the top five.
            const mine = rows.findIndex(r => String(r.id) === String(user.player_id));
            const from = mine < 0 ? 0 : Math.max(0, Math.min(mine - 2, rows.length - 5));
            box.innerHTML = rows.slice(from, from + 5).map((r, j) => ({ r, i: from + j })).map(({ r, i }) => `
                <a href="player-profile.html?id=${encodeURIComponent(r.id)}"${String(r.id) === String(user.player_id) ? ' class="is-me"' : ''}>
                    <b>${i + 1}</b>${avatar(r.name, r.avatar, i)}
                    <span><strong>${esc(r.name)}</strong><small>Ø ${fmt1(r.avg)} in ${r.n} Spielen</small></span>
                    <em>${r.win} %</em>
                </a>`).join('');
        } catch (e) {
            box.innerHTML = '<p class="dh-empty">Rangliste konnte nicht geladen werden.</p>';
        }
    }

    // "Als Nächstes": running tournament with your next match, then the next
    // three appointments with your vote. Live games and online invites from
    // index.html keep landing in #dh-next-slot above this list.
    const TYPES = {
        // same colours as on the Termine page (tm-t1 … tm-t4)
        Training:   { label: 'Training', tone: 't1' },
        Gameday:    { label: 'Spieltag', tone: 't2' },
        Tournament: { label: 'Turnier',  tone: 't3' },
        Event:      { label: 'Event',    tone: 't4' }
    };
    const startOf = a => new Date(a.start_time || a.date);
    const endOf = a => {
        if (a.end_time) return new Date(a.end_time);
        const d = startOf(a);
        return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    };
    const sameDay = (a, b) => a.toDateString() === b.toDateString();

    async function upcoming(user) {
        const box = $('dh-appts');
        const now = new Date();
        const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toISOString();
        const { data, error } = await supa.from('appointments')
            .select('*').gte('date', from).order('date', { ascending: true }).limit(20);
        if (error) { box.innerHTML = '<p class="dh-empty">Termine konnten nicht geladen werden.</p>'; return; }
        // memberships (sql/rollen.sql): guests see only appointments open to them,
        // passive members are not asked to answer
        const mem = user.role === 'ipad' ? null : user.membership || (user.role === 'guest' ? 'guest' : 'active');
        const list = (data || []).filter(a => endOf(a) > now && (mem !== 'guest' || a.guest_visible === true))
            .sort((a, b) => startOf(a) - startOf(b)).slice(0, 3);
        if (list.length === 0) {
            hero(user, null);
            box.innerHTML = '<p class="dh-empty">Keine Termine geplant. Neue Termine siehst du hier, sobald sie angelegt sind.</p>';
            return;
        }
        const { data: votes } = await supa.from('appointment_votes')
            .select('appointment_id, user_id, vote, is_guest').in('appointment_id', list.map(a => a.id));
        const canVote = user.role !== 'ipad';
        hero(user, list[0], votes || [], mem, canVote);
        box.innerHTML = list.map(a => {
            const t = TYPES[a.type] || TYPES.Event;
            const start = startOf(a);
            const v = (votes || []).filter(x => String(x.appointment_id) === String(a.id));
            const yes = v.filter(x => x.vote === 'yes').length;
            const mine = mem === 'guest'
                ? v.find(x => x.is_guest && String(x.user_id) === String(user.player_id))
                : v.find(x => x.user_id === user.id);
            const running = start <= now;
            const day = running ? 'Jetzt' : sameDay(start, now) ? 'Heute'
                : start.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '');
            const time = a.start_time ? start.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr' : 'ganztägig';
            const count = `${yes} ${yes === 1 ? 'Zusage' : 'Zusagen'}`;
            const sub = [time, a.place].filter(Boolean).map(esc).join(', ');
            let mark = '';
            if (canVote && !mine && mem === 'active') mark = '<span class="dh-pill dh-pill--signal">Abstimmen</span>';
            else if (mine && mine.vote === 'yes') mark = '<b class="dh-state--yes">Du bist dabei</b>';
            else if (mine) mark = '<b>Abgesagt</b>';
            const state = `<span class="dh-state">${mark}<small>${count}</small></span>`;
            return `
                <a class="dh-row" href="schedule.html">
                    <span class="dh-cal dh-cal--${t.tone}"><small>${esc(day)}</small><strong>${start.getDate()}</strong></span>
                    <span class="dh-row-main"><strong>${esc(a.title)}</strong><small>${sub}</small></span>
                    ${state}
                </a>`;
        }).join('');
    }

    // Phones and tablets: the first appointment large, with buttons to
    // answer right here (same rules as on the appointment page: not once it
    // has started, guests answer as guests). The desktop keeps the row.
    function hero(user, a, votes, mem, canVote) {
        const el = $('dh-appt-hero');
        const rows = $('dh-appts');
        if (!el) return;
        if (!a) { el.hidden = true; el.innerHTML = ''; rows.classList.remove('has-hero'); return; }
        const t = TYPES[a.type] || TYPES.Event;
        const start = startOf(a);
        const now = new Date();
        const v = votes.filter(x => String(x.appointment_id) === String(a.id));
        const yes = v.filter(x => x.vote === 'yes').length;
        const no = v.filter(x => x.vote === 'no').length;
        const guest = mem === 'guest';
        const mine = guest
            ? v.find(x => x.is_guest && String(x.user_id) === String(user.player_id))
            : v.find(x => x.user_id === user.id);
        const running = start <= now;
        const clock = d => d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
        let time = 'ganztägig';
        if (a.start_time) {
            const end = a.end_time ? new Date(a.end_time) : null;
            time = end && sameDay(start, end) ? `${clock(start)} bis ${clock(end)} Uhr` : `${clock(start)} Uhr`;
        }
        if (running) time = 'Läuft gerade';
        const weekday = start.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '');
        const month = start.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '');
        const counts = `${yes} dabei${no ? `, ${no} abgesagt` : ''}`;
        const vote = canVote && !running && (guest ? !!user.player_id : !!user.id);
        const open = vote && !mine && mem === 'active';
        const dayLong = start.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
        const tick = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        el.innerHTML = `
            <a class="dh-ah-main" href="schedule.html">
                <span class="dh-ah-cal dh-cal--${t.tone}"><small>${esc(weekday)}</small><strong>${start.getDate()}</strong><small>${esc(month)}</small></span>
                <span class="dh-ah-text">
                    <strong>${esc(a.title)}</strong>
                    <small>${[time, a.place].filter(Boolean).map(esc).join(', ')}</small>
                    <small>${esc(counts)}${open ? ' <span class="dh-pill dh-pill--signal">Abstimmen</span>' : ''}</small>
                </span>
            </a>
            ${vote ? `<div class="dh-ah-vote" role="group" aria-label="Deine Antwort für ${esc(a.title)} am ${esc(dayLong)}">
                <button type="button" class="dh-ah-yes${mine && mine.vote === 'yes' ? ' is-on' : !mine ? ' is-lead' : ''}" data-vote="yes" aria-pressed="${!!(mine && mine.vote === 'yes')}">${mine && mine.vote === 'yes' ? tick : ''}Dabei</button>
                <button type="button" class="dh-ah-no${mine && mine.vote === 'no' ? ' is-on' : ''}" data-vote="no" aria-pressed="${!!(mine && mine.vote === 'no')}">${mine && mine.vote === 'no' ? tick : ''}Absagen</button>
            </div>` : ''}`;
        el.hidden = false;
        rows.classList.add('has-hero');
        el.querySelectorAll('[data-vote]').forEach(b => b.addEventListener('click', () => castVote(user, a, b.dataset.vote, guest)));
    }

    async function castVote(user, a, vote, guest) {
        const btns = document.querySelectorAll('#dh-appt-hero [data-vote]');
        btns.forEach(b => { b.disabled = true; });
        // the database answers for the login (as a guest for guest logins)
        const { error } = await fcAppts.vote(a.id, vote);
        if (error) {
            btns.forEach(b => { b.disabled = false; });
            if (window.showToast) showToast('Antwort nicht gespeichert: ' + error.message, 'error');
            return;
        }
        if (window.showToast) showToast(vote === 'yes' ? 'Du bist dabei.' : 'Abgesagt.', 'success');
        await upcoming(user);
        if (window.fcRefreshTermineBadge) fcRefreshTermineBadge();
    }

    // Phones and tablets: place in the league and the teams around it
    async function league() {
        const card = $('dh-card-liga');
        if (!card || !currentUser || currentUser.role === 'ipad' || !currentUser.player_id) return;
        try {
            const [cfg, tab] = await Promise.all([
                supa.from('threek_config').select('*').maybeSingle(),
                supa.from('league_table').select('*').order('position')
            ]);
            const table = (tab && tab.data) || [];
            const me = cfg && cfg.data && cfg.data.participant_id;
            const us = table.find(t => String(t.team_id) === String(me));
            if (!us) return;
            const pts = t => `${Number(t.points_for)}:${Number(t.points_against)}`;
            const i = table.indexOf(us);
            const from = Math.max(0, Math.min(i - 2, table.length - 4));
            const shown = table.slice(from, from + 4);
            $('dh-liga-body').innerHTML = `
                <div class="dh-lg-place"><strong>Platz ${esc(us.position)}</strong><span>${esc(cfg.data.league_name || 'Liga')}, ${pts(us)} Punkte</span></div>
                <ol class="dh-lg-table" aria-label="Ausschnitt der Tabelle">${shown.map(t => `
                    <li${t === us ? ' class="is-us" aria-current="true"' : ''}><b>${esc(t.position)}</b><span>${esc(t.name)}</span><em>${pts(t)}</em></li>`).join('')}
                </ol>`;
            card.hidden = false;
        } catch (e) { /* league tables are optional */ }
    }

    async function tournamentNext(user) {
        const box = $('dh-tourn');
        const { data: ts } = await supa.from('tournaments').select('id, name').eq('status', 'active');
        if (!ts || ts.length === 0) return;
        const { data: ms } = await supa.from('tournament_matches')
            .select('tournament_id, round, status, p1_id, p2_id')
            .in('tournament_id', ts.map(t => t.id)).eq('status', 'pending');
        const me = String(user.player_id);
        const mine = (ms || []).filter(m => m.p1_id && m.p2_id && (String(m.p1_id) === me || String(m.p2_id) === me));
        const ids = new Set(mine.map(m => m.tournament_id));
        const show = ts.filter(t => ids.has(t.id)).slice(0, 1);
        if (show.length === 0) return;
        const t = show[0];
        const m = mine.find(x => x.tournament_id === t.id);
        const oppId = String(m.p1_id) === me ? m.p2_id : m.p1_id;
        const { data: opp } = await supa.from('players').select('name').eq('id', oppId).maybeSingle();
        box.innerHTML = `
            <a class="dh-row" href="tournament-view.html?id=${encodeURIComponent(t.id)}">
                <span class="dh-cal dh-cal--live"><small>Live</small><strong>R${esc(m.round || 1)}</strong></span>
                <span class="dh-row-main"><strong>${esc(t.name)}</strong><small>Turnier läuft, dein nächstes Spiel gegen ${esc(opp ? opp.name : 'offen')}</small></span>
            </a>`;
    }

    async function fines(user) {
        const el = $('dh-fines');
        const { data } = await supa.from('fines_ledger').select('amount').eq('player_id', user.player_id);
        const balance = (data || []).reduce((s, r) => s + parseFloat(r.amount), 0);
        const val = balance.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
        // the <em> is only shown on phones and tablets (mobile.css)
        el.innerHTML = balance > 0
            ? `<span>Offen in der Strafenkasse</span><strong style="color:var(--red)">${val}</strong><em class="dh-fines-amt is-open">${val}</em>`
            : `<span>Strafenkasse</span><strong style="color:var(--green)">Alles bezahlt</strong><em class="dh-fines-amt">${balance < 0 ? 'Guthaben ' + (-balance).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €' : val}</em>`;
    }

    async function autodarts(user) {
        const { data, error } = await supa.rpc('autodarts_link_status', { p_player_id: String(user.player_id) });
        const el = $('dh-ad');
        if (error || !data || data.length === 0) return;
        el.classList.add('is-on');
        el.querySelector('span').textContent = 'Autodarts verknüpft';
    }

    function load() {
        if (started || !currentUser) return;
        started = true;
        const user = currentUser;
        greet(user);
        quickStart();
        const isIpad = user.role === 'ipad';
        document.querySelectorAll('.dh-member-only').forEach(el => { el.hidden = isIpad || !user.player_id; });
        $('dh-card-ipad').hidden = !isIpad;
        upcoming(user);
        league();
        if (!isIpad && user.player_id) {
            form(user); ranking(user); fines(user); autodarts(user); tournamentNext(user);
        }
    }

    window.FcHome = {
        // called by index.html once the menu is shown
        init(user) {
            const first = !currentUser;
            currentUser = user;
            placeMenu();
            arrange();
            if (first) {
                mq.addEventListener('change', () => { placeMenu(); arrange(); load(); if (currentUser) greet(currentUser); });
                mqTab.addEventListener('change', arrange);
                mqTouch.addEventListener('change', arrange);
            }
            load();
        }
    };
})();
