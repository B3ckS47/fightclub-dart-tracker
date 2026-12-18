// ── START PAGE, DESKTOP ──
// Fills the desktop start page (.dh in index.html, styled in desktop.css):
// quick start, your form, club ranking and what's next. Phones and tablets
// keep the tile menu; from 1024px the tiles are hidden and the sidebar
// (shell.js) takes over the navigation.
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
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
        if (mq.matches && currentUser) {
            document.documentElement.classList.add('fc-home');
            if (wrapper.parentElement !== slot) slot.appendChild(wrapper);
        } else {
            document.documentElement.classList.remove('fc-home');
            const page = $('menu-page');
            if (wrapper.parentElement !== page) page.appendChild(wrapper);
        }
    }

    function greet(user) {
        const now = new Date();
        const h = now.getHours();
        const hello = h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend';
        $('dh-date').textContent = now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
        $('dh-title').textContent = `${hello}, ${user.username}`;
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
            box.innerHTML = '<p class="dh-empty">Noch keine Spiele. Nach deinem ersten offiziellen Spiel steht hier deine Form.</p>';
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
            box.innerHTML = '<p class="dh-empty">Keine Termine geplant. Neue Termine siehst du hier, sobald sie angelegt sind.</p>';
            return;
        }
        const { data: votes } = await supa.from('appointment_votes')
            .select('appointment_id, user_id, vote, is_guest').in('appointment_id', list.map(a => a.id));
        const canVote = user.role !== 'ipad';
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
        el.innerHTML = balance > 0
            ? `<span>Offen in der Strafenkasse</span><strong style="color:var(--red)">${val}</strong>`
            : `<span>Strafenkasse</span><strong style="color:var(--green)">Alles bezahlt</strong>`;
    }

    async function autodarts(user) {
        const { data, error } = await supa.rpc('autodarts_link_status', { p_player_id: String(user.player_id) });
        const el = $('dh-ad');
        if (error || !data || data.length === 0) return;
        el.classList.add('is-on');
        el.querySelector('span').textContent = 'Autodarts verknüpft';
    }

    function load() {
        if (started || !mq.matches || !currentUser) return;
        started = true;
        const user = currentUser;
        greet(user);
        quickStart();
        const isIpad = user.role === 'ipad';
        document.querySelectorAll('.dh-member-only').forEach(el => { el.hidden = isIpad || !user.player_id; });
        upcoming(user);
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
            if (first) mq.addEventListener('change', () => { placeMenu(); load(); });
            load();
        }
    };
})();
