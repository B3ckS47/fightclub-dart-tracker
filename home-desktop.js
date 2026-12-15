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
        img.src = 'img/start.jpg';
    }

    async function form(user) {
        const box = $('dh-form-body');
        const { data, error } = await supa.from('game_history')
            .select('avg_game, is_win, one_eighties, highest_finish, created_at')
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
            </div>`;
    }

    // Same order as the dashboard: win rate first, then average
    async function ranking(user) {
        const box = $('dh-rank');
        try {
            const [pRes, hist, uRes] = await Promise.all([
                supa.from('players').select('id, name'),
                fetchAllRows(() => supa.from('game_history').select('player_id, avg_game, is_win').order('id')),
                supa.from('app_users').select('player_id').not('player_id', 'is', null)
            ]);
            const members = new Set((uRes.data || []).map(u => u.player_id));
            const rows = (pRes.data || []).filter(p => members.has(p.id)).map(p => {
                const h = hist.filter(r => r.player_id === p.id);
                const n = h.length;
                return {
                    id: p.id, name: p.name, n,
                    win: n ? Math.round(h.filter(r => r.is_win).length / n * 100) : 0,
                    avg: n ? h.reduce((s, r) => s + (r.avg_game || 0), 0) / n : 0
                };
            }).filter(r => r.n > 0)
              .sort((a, b) => b.win - a.win || b.avg - a.avg)
              .slice(0, 5);
            if (rows.length === 0) { box.innerHTML = '<p class="dh-empty">Noch keine Spiele im Verein.</p>'; return; }
            box.innerHTML = rows.map((r, i) => `
                <a href="player-profile.html?id=${encodeURIComponent(r.id)}"${String(r.id) === String(user.player_id) ? ' class="is-me"' : ''}>
                    <b>${i + 1}</b><span>${esc(r.name)}</span><em>${r.win} %</em>
                </a>`).join('');
        } catch (e) {
            box.innerHTML = '<p class="dh-empty">Rangliste konnte nicht geladen werden.</p>';
        }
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
        if (!isIpad && user.player_id) {
            form(user); ranking(user); fines(user); autodarts(user);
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
